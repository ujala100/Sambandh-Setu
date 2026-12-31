/**
 * The one money guard (owner directive of 26 Dec 2026, Message 5: every live monetary transaction stays
 * disabled until it is explicitly authorised, enforced in the APIs and the gateway integrations).
 *
 * Every payment Sambandh starts with a provider goes through startPayment. It refuses, before the
 * provider is asked for anything, unless
 *  - the module asking is built: today only the membership. Events, gifts, handles, contributions,
 *    concierge, matchmaking plans and payouts are named so that code for them is refused by name until
 *    it is built, reviewed and marked built here;
 *  - the payments switch (membership_checkout, "Payments (the one switch)" in services/features.js) is
 *    on, read from the database on every call: turning it off stops new payments at once on every
 *    server, without waiting for the few seconds each server keeps the switches cached;
 *  - the provider is one of services/payments.js and can take payments here (the sandbox never in
 *    production, Razorpay only with a live key there); and
 *  - the person paying may buy (eligibility below), checked again here so that a module that forgets
 *    to check is still covered.
 *
 * Settling a payment that was already made never comes here: Razorpay Checkout's answer
 * (Membership.confirmPayment), the signed webhook (Membership.applyProviderEvents) and the look-up of
 * an unfinished order (Membership.refreshPending) still apply a payment or a refund after the switch is
 * off, so money already taken is always honoured or given back.
 */
const { getDb } = require("../db");
const ApiError = require("../utils/ApiError");
const Features = require("./features");
const Payments = require("./payments");
const { datingBlock } = require("./eligibility");

const SWITCH = "membership_checkout";

/** What can take money. Only a module marked built can start a payment. */
const MODULES = Object.freeze({
    membership: Object.freeze({ built: true, what: "The membership (services/membership.js)" }),
    events: Object.freeze({ built: false, what: "Paid events and tickets" }),
    gifts: Object.freeze({ built: false, what: "Gifts" }),
    handles: Object.freeze({ built: false, what: "Reserved or premium Pen handles" }),
    contributions: Object.freeze({ built: false, what: "Contributions to creators" }),
    concierge: Object.freeze({ built: false, what: "Concierge services" }),
    // Specialised matchmaking plans (services/matchmaking/pricing.js): quotes can be issued and accepted,
    // which records the member's intent and charges nothing; checkout for them is not built.
    matchmaking: Object.freeze({ built: false, what: "Specialised matchmaking plans" }),
    payouts: Object.freeze({ built: false, what: "Payouts to partners" })
});

const isBuilt = (module) => typeof module === "string" && Object.prototype.hasOwnProperty.call(MODULES, module) && MODULES[module].built === true;

/** Off when no setting is stored, as in services/features.js, so a new database never takes money. */
const SWITCH_DEFAULT = Boolean(Features.DEFS.find((d) => d.key === SWITCH)?.default);

/**
 * Whether payments are on, from the database (never the cache). A Super admin's switch is one switch
 * for everyone (services/features.js isOnFor), so only `enabled` counts, whatever share or roles a row
 * carries.
 */
const paymentsOn = async () => {
    const row = await getDb().prepare("SELECT enabled FROM feature_flags WHERE key = ?").get(SWITCH);
    return row ? Boolean(Number(row.enabled)) : SWITCH_DEFAULT;
};

// ---------------- Who may buy ----------------

/**
 * The sentence shown for each reason. They name the membership because it is the only module built;
 * a module added later says what it sells. A visibility hold is not named: it can come from a report,
 * and telling the reported member that a report is being reviewed could put the person who sent it at
 * risk (the reporter is never named, but the timing can tell).
 */
const REASONS = {
    account_inactive: "This account can't buy a membership right now.",
    sample_profile: "This is a sample profile, so it can't buy a membership.",
    EMAIL_VERIFICATION_REQUIRED: "Please confirm your email address before buying a membership.",
    ONBOARDING_REQUIRED: "Please finish setting up your profile, including your date of birth, before buying a membership.",
    AGE_REQUIREMENT: "Sambandh is only for adults aged 18 and over, so this account can't buy a membership.",
    visibility_hold: "This account can't buy a membership right now. If you think this is a mistake, write to us from Settings > Help & Support."
};

/**
 * May this account pay? Only an account that can use dating (services/eligibility.js: email confirmed
 * while email codes are on, onboarding finished, which team accounts without a dating profile have not,
 * and a date of birth on file that makes them 18 or over), whose profile is not on a visibility hold
 * (an under-18 report waiting for a moderator, or a moderator's own hold: services/safety.js), and that
 * is not a sample profile (users.is_seeded). Read fresh each time, so a hold placed a moment ago counts.
 * Returns { eligible, code, reason }; `reason` is the sentence the member sees, null when eligible.
 */
const eligibility = async (userId) => {
    const db = getDb();
    const refuse = (code) => ({ eligible: false, code, reason: REASONS[code] });
    const user = userId ? await db.prepare("SELECT id, status, email_verified, onboarding_completed, is_seeded FROM users WHERE id = ?").get(String(userId)) : null;
    // Signed-in requests are active accounts (middleware/requireAuth.js); a direct call may not be.
    if (!user || user.status !== "active") return refuse("account_inactive");
    if (Number(user.is_seeded) === 1) return refuse("sample_profile");
    const profile = await db.prepare("SELECT date_of_birth, visibility_hold FROM profiles WHERE user_id = ?").get(user.id);
    const block = datingBlock(user, profile?.date_of_birth);
    if (block) return refuse(block.code);
    if (profile?.visibility_hold) return refuse("visibility_hold");
    return { eligible: true, code: null, reason: null };
};

/** Throws 403 PURCHASE_NOT_ELIGIBLE, with the member's sentence, when the account may not pay. */
const assertEligible = async (userId) => {
    const e = await eligibility(userId);
    if (!e.eligible) throw new ApiError(403, "PURCHASE_NOT_ELIGIBLE", e.reason);
    return e;
};

// ---------------- Starting a payment ----------------

const closed = () => new ApiError(403, "CHECKOUT_UNAVAILABLE", "Payments are not open right now. Nothing was charged.");

/** A provider of services/payments.js itself, not an object that only looks like one. */
const registered = (provider) => Boolean(provider) && typeof provider.key === "string" && Payments.provider(provider.key) === provider;

/**
 * Starts a payment with the provider for `order` (its `user_id` is the person paying) on behalf of
 * `module`, or throws before the provider is asked: 403 PAYMENTS_NOT_OFFERED for a module that is not
 * built, 403 CHECKOUT_UNAVAILABLE while the switch is off or the provider cannot take payments, 403
 * PURCHASE_NOT_ELIGIBLE for an account that may not pay. Returns what the provider's createPayment
 * returns.
 */
const startPayment = async (module, provider, order) => {
    if (!isBuilt(module)) throw new ApiError(403, "PAYMENTS_NOT_OFFERED", "Sambandh does not offer payments for this.");
    if (!(await paymentsOn())) throw closed();
    if (!registered(provider) || typeof provider.createPayment !== "function" || !provider.available()) throw closed();
    await assertEligible(order?.user_id);
    return provider.createPayment(order);
};

module.exports = { MODULES, SWITCH, isBuilt, paymentsOn, eligibility, assertEligible, startPayment, REASONS };
