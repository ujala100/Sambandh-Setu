/**
 * The one Sambandh membership (owner directive 23 Dec 2026, sections 04–06).
 *
 * - Exactly one entitlement: a member has access while a row in `memberships` covers the moment.
 *   Durations (24 hours, 7 days, 1 calendar month, 3 calendar months) are billing options only; every
 *   duration gives the same complete product.
 * - Prices are fixed by the directive and computed on the server in integer minor units (rappen):
 *     price = standard − round((standard − minimum) × completion factor), kept within [minimum, standard].
 * - The completion factor is the share of the currently offered verification steps the member has
 *   completed, weighted by a configurable policy. Methods inside one step are equivalent and count
 *   once. A step that is not offered yet (for example mobile codes before SMS exists) is left out,
 *   so it never raises anyone's price. Nothing else (gender, religion, location, occupation, income,
 *   looks, popularity, matches, reports …) is read here.
 * - The factor is never shown as a number: members see their price, what each step is worth and what
 *   is left. Staff see it when they handle a price review.
 * - Checkout is off until payments are approved (flag `membership_checkout`, default off). Providers are
 *   in services/payments.js: Razorpay (live keys only in production) and the sandbox (never in production).
 *   Only accounts that can use dating, are not on a visibility hold and are not sample profiles can buy
 *   (services/commerce.js eligibility), and every order reaches its provider only through the one money
 *   guard, Commerce.startPayment.
 * - Free first month, then discovery, new interest and messages need a membership, only while checkout
 *   is open (see "Free first month" below; owner decision 25 Dec 2026).
 */
const { getDb, generateId, nowIso } = require("../db");
const ApiError = require("../utils/ApiError");
const { parseJson } = require("../utils/helpers");
const { background } = require("../utils/background");
const { isEmailConfigured } = require("./mailer");
const Features = require("./features");
const Payments = require("./payments");
const Commerce = require("./commerce");
const Mfa = require("./mfa");
const { notify } = require("./notify");
const { freeAccessDays } = require("./notificationText");

const CURRENCY = "CHF";
const POLICY_KEY = "membership.policy";

/** Fixed by the owner's directive (section 04). Changing them is a code change. */
const DURATIONS = [
    { key: "day", label: "24 hours", standard: 100, minimum: 10, hours: 24, months: 0 },
    { key: "week", label: "7 days", standard: 500, minimum: 25, hours: 168, months: 0 },
    { key: "month", label: "1 month", standard: 1400, minimum: 80, hours: 0, months: 1 },
    { key: "quarter", label: "3 months", standard: 3000, minimum: 120, hours: 0, months: 3 }
];
const DURATION_KEYS = DURATIONS.map((d) => d.key);
const durationOf = (key) => DURATIONS.find((d) => d.key === key);

/** Verification steps (section 05). Default weights; the policy can change them. */
const STEPS = [
    { key: "email", label: "Confirm your email address", weight: 20, howTo: "Settings > Account > Email address: confirm the code we send you." },
    { key: "security", label: "Turn on an authenticator app", weight: 25, howTo: "Settings > Password & Security > Authenticator app: add Google Authenticator, Microsoft Authenticator or another compatible app." },
    { key: "mobile", label: "Confirm your mobile number", weight: 15, howTo: "Settings > Account > Phone number: confirm the code we text you." },
    { key: "identity", label: "Verify your identity", weight: 40, howTo: "Settings > Verification: send an identity document for review. If you cannot use the documents listed, contact support: the team can accept an equivalent verification." }
];
const STEP_KEYS = STEPS.map((s) => s.key);

const clampInt = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

// ---------------- Policy ----------------

const normalisePolicy = (saved = {}) => ({
    version: clampInt(saved.version, 1, 1e9, 1),
    weights: Object.fromEntries(STEPS.map((s) => [s.key, clampInt(saved.weights?.[s.key], 0, 100, s.weight)])),
    validityDays: { identity: clampInt(saved.validityDays?.identity, 30, 1825, 365) },
    updatedAt: saved.updatedAt || null,
    updatedBy: saved.updatedBy || null
});

const loadPolicy = async () => {
    const row = await getDb().prepare("SELECT value FROM app_config WHERE key = ?").get(POLICY_KEY);
    return normalisePolicy(parseJson(row?.value, {}));
};

const savePolicy = async (policy, actorId) => {
    const at = nowIso();
    const value = JSON.stringify({ ...policy, updatedAt: at, updatedBy: actorId || null });
    await getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(POLICY_KEY, value, actorId || null, at);
    return loadPolicy();
};

const updatePolicy = async (input, actorId) => {
    const current = await loadPolicy();
    const weights = { ...current.weights };
    for (const [k, v] of Object.entries(input?.weights || {})) {
        if (!STEP_KEYS.includes(k)) throw ApiError.badRequest(`Unknown verification step: ${k}`, [{ field: `weights.${k}` }]);
        const n = Number(v);
        if (!Number.isInteger(n) || n < 0 || n > 100) throw ApiError.badRequest("Each weight is a whole number from 0 to 100", [{ field: `weights.${k}` }]);
        weights[k] = n;
    }
    if (!Object.values(weights).some((w) => w > 0)) throw ApiError.badRequest("At least one verification step needs a weight above 0");
    const validityDays = { ...current.validityDays };
    if (input?.validityDays?.identity !== undefined) {
        const n = Number(input.validityDays.identity);
        if (!Number.isInteger(n) || n < 30 || n > 1825) throw ApiError.badRequest("Identity verification validity is 30 to 1825 days", [{ field: "validityDays.identity" }]);
        validityDays.identity = n;
    }
    return savePolicy({ version: current.version + 1, weights, validityDays }, actorId);
};

// ---------------- Verification steps and price ----------------

const addDays = (iso, days) => new Date(new Date(iso).getTime() + days * 86400000).toISOString();

/** Which steps are offered and which this member has completed (with validity). */
const stepStates = async (userId, policy) => {
    const db = getDb();
    const now = nowIso();
    const user = await db.prepare("SELECT id, email_verified, phone_verified FROM users WHERE id = ?").get(userId);
    if (!user) throw ApiError.notFound();
    const doc = await db.prepare("SELECT id, updated_at FROM verifications WHERE user_id = ? AND type = 'identity' AND status = 'verified' ORDER BY updated_at DESC LIMIT 1").get(userId);
    const grant = await db.prepare(`SELECT id, expires_at, created_at FROM membership_grants
        WHERE user_id = ? AND action_group = 'identity' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)
        ORDER BY created_at DESC LIMIT 1`).get(userId, now);
    const docUntil = doc ? addDays(doc.updated_at, policy.validityDays.identity) : null;
    const docValid = Boolean(doc && docUntil > now);
    const strong = await Mfa.hasConfirmedFactor(userId);
    // No text-message sender exists yet (auth config smsCodes: false), so the mobile step is not
    // offered and never counts against anyone. Turn it on only together with phone codes.
    const smsAvailable = false;

    const state = {
        email: { available: isEmailConfigured(), done: Boolean(user.email_verified), method: user.email_verified ? "email_code" : null, validUntil: null, unavailableReason: "Email codes are not available yet." },
        security: { available: Mfa.available() || strong, done: strong, method: strong ? "authenticator_app" : null, validUntil: null, unavailableReason: "Authenticator apps are not available yet." },
        mobile: { available: smsAvailable, done: Boolean(user.phone_verified), method: user.phone_verified ? "sms_code" : null, validUntil: null, unavailableReason: "Mobile codes are not available yet." },
        identity: {
            available: true,
            done: docValid || Boolean(grant),
            method: docValid ? "document_review" : grant ? "equivalent_verification" : null,
            validUntil: docValid ? docUntil : grant ? grant.expires_at : null,
            expired: Boolean(doc && !docValid && !grant)
        }
    };
    return STEPS.map((s) => ({ ...s, weight: policy.weights[s.key], ...state[s.key] }));
};

/**
 * After paying, members are asked to verify their identity: highly recommended, never required
 * (owner decision, 25 Dec 2026). `recommended` once the member has paid at least once and the
 * identity step is not done; `inReview` while a document waits for a person.
 */
const idCheckAdvice = async (userId) => {
    const db = getDb();
    const paid = await db.prepare("SELECT 1 AS x FROM membership_orders WHERE user_id = ? AND status = 'paid' LIMIT 1").get(String(userId));
    if (!paid) return { recommended: false, inReview: false };
    const identity = (await stepStates(String(userId), await loadPolicy())).find((s) => s.key === "identity");
    if (identity?.done) return { recommended: false, inReview: false };
    const waiting = await db.prepare("SELECT 1 AS x FROM verifications WHERE user_id = ? AND type = 'identity' AND status = 'in_review' LIMIT 1").get(String(userId));
    return { recommended: !waiting, inReview: Boolean(waiting) };
};

const priceFor = (d, factorBp) => {
    const discount = Math.round(((d.standard - d.minimum) * factorBp) / 10000);
    return Math.min(d.standard, Math.max(d.minimum, d.standard - discount));
};

/** The member's prices. `factorBp` (0–10000) is internal and is not sent to members. */
const quote = async (userId) => {
    const policy = await loadPolicy();
    const steps = await stepStates(userId, policy);
    const offered = steps.filter((s) => s.available && s.weight > 0);
    const offeredWeight = offered.reduce((n, s) => n + s.weight, 0);
    const doneWeight = offered.filter((s) => s.done).reduce((n, s) => n + s.weight, 0);
    const factorBp = offeredWeight ? Math.round((doneWeight * 10000) / offeredWeight) : 0;
    const month = durationOf("month");
    return {
        currency: CURRENCY,
        policyVersion: policy.version,
        factorBp,
        durations: DURATIONS.map((d) => {
            const price = priceFor(d, factorBp);
            return {
                key: d.key, label: d.label, standard: d.standard, minimum: d.minimum, price,
                saved: d.standard - price, additional: price - d.minimum,
                // Shown next to the total, never instead of it: 3 months is billed as one payment.
                perMonthEquivalent: d.months > 1 ? Math.round(price / d.months) : null,
                billedFor: d.months > 1 ? `${d.months} months` : d.label
            };
        }),
        steps: steps.map((s) => ({
            key: s.key, label: s.label, howTo: s.howTo,
            status: s.done && s.available ? "done" : s.available ? (s.expired ? "expired" : "todo") : "unavailable",
            method: s.available ? s.method : null,
            validUntil: s.available && s.done ? s.validUntil : null,
            unavailableReason: s.available ? null : s.unavailableReason,
            // What this step is worth on the 1-month price, given the steps offered today.
            worthOnMonth: s.available && s.weight > 0 && offeredWeight ? Math.round(((month.standard - month.minimum) * s.weight) / offeredWeight) : 0
        })),
        explanation: "Your price is the standard price minus a share of the difference between the standard and the lowest price. "
            + "The share is how much of the available verification you have completed. Steps we don't offer yet are left out, so they never raise your price. "
            + "Only verification counts: nothing about who you are, where you live, your work, your looks or your activity on Sambandh."
    };
};

const publicQuote = (q) => {
    const { factorBp, ...rest } = q; // eslint-disable-line no-unused-vars
    return rest;
};

// ---------------- Entitlement ----------------

const addMonths = (date, n) => {
    const d = new Date(date.getTime());
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d;
};

const periodEnd = (startIso, durationKey) => {
    const d = durationOf(durationKey);
    const start = new Date(startIso);
    return (d.months ? addMonths(start, d.months) : new Date(start.getTime() + d.hours * 3600000)).toISOString();
};

const periodView = (m) => ({ id: m.id, duration: m.duration, source: m.source, startsAt: m.starts_at, endsAt: m.ends_at, status: m.status });

const entitlement = async (userId) => {
    const db = getDb();
    const now = nowIso();
    const active = await db.prepare("SELECT * FROM memberships WHERE user_id = ? AND status = 'active' AND starts_at <= ? AND ends_at > ? ORDER BY ends_at DESC LIMIT 1").get(userId, now, now);
    const upcoming = await db.prepare("SELECT * FROM memberships WHERE user_id = ? AND status = 'active' AND starts_at > ? ORDER BY starts_at LIMIT 10").all(userId, now);
    return { active: active ? periodView(active) : null, upcoming: upcoming.map(periodView) };
};

const hasAccess = async (userId) => Boolean((await entitlement(userId)).active);

// ---------------- Orders and payments ----------------

const orderView = (o) => ({
    id: o.id, duration: o.duration, amount: o.amount_minor, standard: o.standard_minor, currency: o.currency, status: o.status,
    provider: o.provider, policyVersion: o.policy_version, createdAt: o.created_at, paidAt: o.paid_at, refundedAt: o.refunded_at
});

const isUniqueViolation = (e) => Boolean(e) && (e.code === "23505" || /UNIQUE constraint failed/i.test(String(e.message || "")));

/**
 * Whether members can pay now. Payments is one switch for everyone (services/features.js), read as the
 * free access clock reads it (FreeAccess.paymentsOn), so the member asking never changes the answer.
 */
const checkoutState = async () => {
    const flag = await Features.isEnabled("membership_checkout", null);
    const provider = Payments.activeProvider();
    if (!flag || !provider) return { available: false, reason: "Membership payments are not open yet. Prices are shown so you can see what you would pay." };
    return { available: true, provider: provider.key, sandbox: provider.key === "sandbox", minimum: Number(provider.minimumMinor[CURRENCY] || 1) };
};

/**
 * Settles the member's unfinished orders that the provider can look up (Razorpay): a payment made in a
 * tab that closed before Checkout returned, or before the webhook arrived, is applied when the member
 * comes back. At most three orders from the last seven days, each looked up at most every 30 seconds;
 * a provider that does not answer changes nothing.
 */
const refreshPending = async (userId) => {
    const db = getDb();
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const rows = await db.prepare(`SELECT * FROM membership_orders WHERE user_id = ? AND status = 'pending' AND provider_ref IS NOT NULL AND created_at > ?
        ORDER BY created_at DESC LIMIT 3`).all(userId, since);
    for (const order of rows) {
        const provider = Payments.provider(order.provider);
        if (!provider || typeof provider.reconcile !== "function" || !provider.available()) continue;
        const now = nowIso();
        if (order.updated_at && Date.parse(order.updated_at) > Date.now() - 30000) continue;
        await db.prepare("UPDATE membership_orders SET updated_at = ? WHERE id = ? AND status = 'pending'").run(now, order.id);
        try {
            const event = await provider.reconcile(order);
            if (event) await applyEvent(order.provider, { ...event, orderId: order.id });
        } catch (error) {
            console.error("Order check failed: provider=%s code=%s", order.provider, error.code || error.name || "none");
        }
    }
};

// ---------------- Free first month, and what needs a membership ----------------

/**
 * Owner decision, 25 Dec 2026: every current member and every new member gets their first month free;
 * after that, discovering people, sending interest and sending messages need a membership. Safety,
 * reporting, blocking, privacy, account tools, reading existing chats, answering interest and the
 * journey with existing connections stay free.
 *
 * A membership is needed only while one can be bought (checkout open and a provider configured). While
 * checkout is off nobody is asked to pay and no free month starts, so switching checkout off never locks
 * anyone out. The free month starts the first time the member's access is looked at while checkout is
 * open: at sign-up for new members, and on their next visit for current members.
 */
const INTRO_SOURCE = "introductory";
const INTRO_DAYS = 30;
const MEMBERSHIP_REQUIRED_MESSAGE = "Discovering people, sending interest and sending messages need a membership. Your chats, answering interest, safety tools and your account stay free.";

/**
 * The member's free access (the free first month by default; its length is the Super admin's, in
 * services/freeAccess.js): created once per account, never again (unique index). `at` is when it
 * starts (while the clock is stopped, the moment it stopped, so it moves on with everyone else).
 */
const ensureIntro = async (userId, { at = null, days = INTRO_DAYS, notify: tell = true } = {}) => {
    const db = getDb();
    const find = () => db.prepare("SELECT * FROM memberships WHERE user_id = ? AND source = ?").get(userId, INTRO_SOURCE);
    const existing = await find();
    if (existing) return existing;
    const now = nowIso();
    const start = at || now;
    const id = generateId();
    try {
        await db.prepare(`INSERT INTO memberships (id, user_id, order_id, source, duration, starts_at, ends_at, status, note, created_by, created_at)
            VALUES (?, ?, NULL, ?, 'intro', ?, ?, 'active', 'Free first month', NULL, ?)`)
            .run(id, userId, INTRO_SOURCE, start, addDays(start, days), now);
    } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        return find();
    }
    // Told in the app (owner decision): what the free access is and what follows it.
    if (tell) await notify(userId, { type: "membership_intro", refId: id, payload: { days, paymentsOpen: Boolean((await checkoutState({ id: userId })).available) }, essential: true });
    return find();
};

/**
 * The member's access: whether a membership is needed now, whether they have one, and until when
 * (the end of the current period and any that follow it without a gap). `lastPeriodId` is the period
 * that ends at `until`; `introOnly` says whether that is the free month.
 */
const accessState = async (user, { use = false, readOnly = false } = {}) => {
    const FreeAccess = require("./freeAccess");
    // Scheduled extensions that are due run after the answer (utils/background.js).
    if (!readOnly) background(FreeAccess.runDue());
    const paymentsOpen = Boolean((await checkoutState(user)).available);
    const { running, policy } = await FreeAccess.now();
    // While the clock is stopped (payments off and free access not set to end, or paused), nobody's
    // access ends and no free access starts.
    if (!running) return { required: false, active: true, endedIntro: false, endedSource: null, neverStarted: false, until: null, source: null, intro: null, introOnly: false, lastPeriodId: null, paymentsOpen, paused: true, notStarted: false };
    const db = getDb();
    // Free access starts when sign-up is finished, or at the first use if the Super admin chose that.
    // A read-only look (a team member's view) never starts it.
    const starts = !readOnly && policy.enabled && (policy.startOn === "onboarding" || use);
    const intro = starts ? await ensureIntro(user.id, { days: policy.defaultDays }) : await db.prepare("SELECT * FROM memberships WHERE user_id = ? AND source = ?").get(user.id, INTRO_SOURCE);
    const now = nowIso();
    const rows = await db.prepare("SELECT * FROM memberships WHERE user_id = ? AND status = 'active' AND ends_at > ? ORDER BY starts_at, ends_at").all(user.id, now);
    const current = rows.filter((m) => m.starts_at <= now);
    let until = null;
    let last = null;
    if (current.length) {
        last = current.reduce((a, b) => (b.ends_at > a.ends_at ? b : a));
        until = last.ends_at;
        for (const m of rows) if (m.starts_at <= until && m.ends_at > until) { until = m.ends_at; last = m; }
    }
    // When nothing covers now: whether the period that ended last was the free month.
    const ended = current.length ? null : await db.prepare("SELECT source FROM memberships WHERE user_id = ? AND status = 'active' AND ends_at <= ? ORDER BY ends_at DESC LIMIT 1").get(user.id, now);
    // Free access that has not started yet (at the first use, or for a read-only look at the next
    // visit): nothing has ended.
    const notStarted = !intro && policy.enabled && (policy.startOn === "first_use" || readOnly) && !rows.length && !ended;
    return {
        required: true,
        paymentsOpen,
        paused: false,
        notStarted,
        // Never had any access: joined while "Give new members free access" was off.
        neverStarted: !intro && !notStarted && !rows.length && !ended,
        active: Boolean(current.length) || notStarted,
        endedIntro: Boolean(ended && ended.source === INTRO_SOURCE),
        endedSource: ended ? ended.source : null,
        until,
        source: last ? last.source : null,
        intro: intro ? { startsAt: intro.starts_at, endsAt: intro.ends_at } : null,
        introOnly: Boolean(last && last.source === INTRO_SOURCE),
        lastPeriodId: last ? last.id : null
    };
};

/**
 * Payments were switched off at `offSince` and are on again now: every free month and membership
 * that was still running then is moved on by the time payments were off, so nobody loses days they
 * could not use and nobody is asked to pay the moment payments come back. Periods that start after
 * `offSince` move too, so a renewal still follows its period without a gap. Returns how many moved.
 */
const resumeAfterPause = async (offSince, now = new Date().toISOString(), db = getDb()) => {
    const delta = Date.parse(now) - Date.parse(offSince);
    if (!Number.isFinite(delta) || delta <= 0) return { count: 0, days: 0 };
    const shift = (iso) => new Date(Date.parse(iso) + delta).toISOString();
    const rows = await db.prepare("SELECT id, starts_at, ends_at FROM memberships WHERE status = 'active' AND ends_at > ?").all(offSince);
    for (const m of rows) {
        // Lifetime access (ends in the year 9999) keeps its end.
        const lifetime = m.ends_at >= "9999-01-01";
        await db.prepare("UPDATE memberships SET starts_at = ?, ends_at = ? WHERE id = ? AND ends_at = ?")
            .run(m.starts_at > offSince ? shift(m.starts_at) : m.starts_at, lifetime ? m.ends_at : shift(m.ends_at), m.id, m.ends_at);
    }
    return { count: rows.length, days: Math.round((delta / 86400000) * 10) / 10 };
};

/** Throws 402 MEMBERSHIP_REQUIRED when a membership is needed and the member has none. */
const assertAccess = async (user) => {
    const state = await accessState(user, { use: true });
    // Payments not open: no paywall; the limits for members whose free access ended apply instead
    // (services/entitlements.js), and nobody is sent to a payment page.
    if (state.required && !state.active && state.paymentsOpen) {
        throw new ApiError(402, "MEMBERSHIP_REQUIRED", MEMBERSHIP_REQUIRED_MESSAGE, [{ introEndedAt: state.intro ? state.intro.endsAt : null }]);
    }
    return state;
};

const DAY_MS = 86400000;

/** The ref of a reminder: the period's id for the 3-day reminder (as it was first sent), "<id>:<days>" for the others. */
const reminderRef = (periodId, days) => (days === 3 ? periodId : `${periodId}:${days}`);

/** Claims one reminder for one member: true only for the caller whose insert made the row (membership_reminders' primary key). */
const claimReminder = async (userId, ref) => Boolean((await getDb()
    .prepare("INSERT INTO membership_reminders (user_id, ref, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, ref) DO NOTHING")
    .run(String(userId), ref, nowIso())).changes);

/**
 * Home and the daily sweep: a notification once when access is about to end (on the reminder days the
 * Super admin set), for the period that ends then. The reminder is claimed first (claimReminder) and sent
 * only by the caller that claimed it, so two callers at the same moment, on any servers, send it once. A
 * reminder sent before claims were kept (a membership_ending notification with the same ref) is claimed
 * and not sent again. A reminder whose sending fails is not tried again. Returns whether it sent one.
 * Never throws.
 */
const remindIfEnding = async (userId, state) => {
    try {
        if (!state || !state.required || !state.active || !state.until || !state.lastPeriodId) return false;
        if (state.until >= "9999-01-01") return false;
        const left = Date.parse(state.until) - Date.now();
        const { reminderDays, defaultDays } = await require("./freeAccess").loadPolicy();
        // The nearest reminder day not yet passed; each is sent once per period.
        const due = [...reminderDays].sort((a, b) => a - b).find((d) => left <= d * DAY_MS);
        if (!due) return false;
        const refId = reminderRef(state.lastPeriodId, due);
        if (!(await claimReminder(userId, refId))) return false;
        const sent = await getDb().prepare("SELECT 1 AS x FROM notifications WHERE recipient_id = ? AND type = 'membership_ending' AND ref_id = ?").get(userId, refId);
        if (sent) return false;
        // introDays: how long the free access lasts, so it is called a month only when it is one (services/notificationText.js).
        const introDays = state.introOnly ? freeAccessDays(state.intro, defaultDays) : null;
        await notify(userId, { type: "membership_ending", refId, payload: { intro: state.introOnly, introDays, complimentary: state.source === "complimentary", paymentsOpen: state.paymentsOpen, days: due }, essential: true });
        return true;
    } catch (error) {
        console.error("Membership reminder failed: code=%s", error.code || error.name || "none");
        return false;
    }
};

const REMINDER_BUDGET_MS = 15000;
const REMINDER_PAGE = 500;

/**
 * The daily sweep (routes/cron.js, member-retention): the reminder above for members who can use the app
 * (active, sign-up finished, not a demo profile, as MEMBER_BASE in services/freeAccess.js) and whose access
 * ends within the longest reminder day. Left out in SQL: periods that another period continues without a
 * gap (access does not end then), and members whose reminder due now is already claimed. The others are
 * checked soonest end first, a page at a time, until budgetMs has passed since the sweep started or limit
 * members were checked. The reminder is a notification in the app and a push to the member's devices
 * where push is turned on, so members who do not open Home get it too. Nothing is sent while the
 * countdown is stopped (stopped: true). Returns how many members it checked and sent a reminder to, and
 * whether it stopped before checking every member it found (stoppedEarly). `page` is how many members
 * are read at a time.
 */
const sweepReminders = async ({ budgetMs = REMINDER_BUDGET_MS, limit = 20000, page: pageSize = REMINDER_PAGE } = {}) => {
    const started = Date.now();
    const FreeAccess = require("./freeAccess");
    const { running } = await FreeAccess.now();
    if (!running) return { checked: 0, sent: 0, stopped: true, stoppedEarly: false };
    const days = [...(await FreeAccess.loadPolicy()).reminderDays].filter(Number.isInteger).sort((a, b) => a - b);
    if (!days.length) return { checked: 0, sent: 0, stopped: false, stoppedEarly: false };
    const at = (d) => new Date(started + d * DAY_MS).toISOString();
    // The ref of the reminder due now for period m: the nearest reminder day not yet passed (as in remindIfEnding).
    const dueRef = `CASE ${days.map((d) => `WHEN m.ends_at <= ? THEN ${d === 3 ? "m.id" : `m.id || ':${d}'`}`).join(" ")} END`;
    const select = `SELECT u.id, u.role, MIN(m.ends_at) AS ends_at FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.status = 'active' AND m.ends_at > ? AND m.ends_at <= ?
          AND u.status = 'active' AND u.onboarding_completed = 1 AND u.is_seeded = 0
          AND NOT EXISTS (SELECT 1 FROM memberships n WHERE n.user_id = m.user_id AND n.status = 'active' AND n.starts_at <= m.ends_at AND n.ends_at > m.ends_at)
          AND NOT EXISTS (SELECT 1 FROM membership_reminders r WHERE r.user_id = m.user_id AND r.ref = ${dueRef})
        GROUP BY u.id, u.role`;
    const params = [new Date(started).toISOString(), at(days[days.length - 1]), ...days.map(at)];
    const db = getDb();
    let checked = 0;
    let sent = 0;
    let after = null;
    let stoppedEarly = false;
    while (!stoppedEarly) {
        // The next page after the last member checked, in the same order.
        const page = await db.prepare(`${select}${after ? " HAVING MIN(m.ends_at) > ? OR (MIN(m.ends_at) = ? AND u.id > ?)" : ""}
            ORDER BY MIN(m.ends_at), u.id LIMIT ?`).all(...params, ...(after ? [after.endsAt, after.endsAt, after.id] : []), pageSize);
        for (const m of page) {
            if (Date.now() - started >= budgetMs || checked >= limit) { stoppedEarly = true; break; }
            checked += 1;
            if (await remindIfEnding(m.id, await accessState({ id: m.id, role: m.role }, { readOnly: true }))) sent += 1;
            after = { endsAt: m.ends_at, id: m.id };
        }
        if (page.length < pageSize) break;
    }
    return { checked, sent, stopped: false, stoppedEarly };
};

/** Download my data: the reminders claimed for the member (sent, or found already sent), oldest first. */
const remindersFor = async (userId) => (await getDb()
    .prepare("SELECT ref, created_at FROM membership_reminders WHERE user_id = ? ORDER BY created_at, ref").all(String(userId)))
    .map((r) => {
        const [periodId, days] = r.ref.split(":");
        return { periodId, daysBefore: days ? Number(days) : 3, at: r.created_at };
    });

/**
 * The retention sweep (services/retention.js): deletes reminder claims older than a year. A claim is made
 * at most 60 days before its period ends (the longest reminder day). Returns how many were deleted.
 */
const purgeReminderClaims = async () => Number((await getDb()
    .prepare("DELETE FROM membership_reminders WHERE created_at < ?").run(new Date(Date.now() - 365 * DAY_MS).toISOString())).changes || 0);

/**
 * Whether this member may buy, for Settings > Membership: { eligible, reason }, reason being the sentence
 * shown instead of Buy. Kept apart from checkoutState, which must give every member the same answer
 * (the free access clock reads it as paymentsOpen).
 */
const eligibility = async (userId) => {
    const e = await Commerce.eligibility(userId);
    return { eligible: e.eligible, reason: e.reason };
};

const checkout = async (user, { duration, idempotencyKey }) => {
    const state = await checkoutState(user);
    if (!state.available) throw new ApiError(403, "CHECKOUT_UNAVAILABLE", state.reason);
    // Who may buy (services/commerce.js), before anything is written: an account that cannot use dating,
    // is on a visibility hold or is a sample profile gets no free access row and no order.
    await Commerce.assertEligible(user.id);
    if (!DURATION_KEYS.includes(duration)) throw ApiError.badRequest(`duration must be one of: ${DURATION_KEYS.join(", ")}`, [{ field: "duration" }]);
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(String(idempotencyKey || ""))) throw ApiError.badRequest("idempotencyKey is required (8–80 letters, digits, - or _)", [{ field: "idempotencyKey" }]);
    // Free access (as the Super admin set it) exists before anything is bought, so a purchase always
    // starts after it ends; while the clock is stopped it is placed at the moment it stopped.
    const { at: base, policy } = await require("./freeAccess").now();
    if (policy.enabled) await ensureIntro(user.id, { at: base, days: policy.defaultDays });
    const db = getDb();
    const existing = await db.prepare("SELECT * FROM membership_orders WHERE user_id = ? AND idempotency_key = ?").get(user.id, idempotencyKey);
    if (existing) return repeatOrder(existing);

    const q = await quote(user.id);
    const d = q.durations.find((x) => x.key === duration);
    const provider = Payments.provider(state.provider);
    if (d.price < (provider.minimumMinor[CURRENCY] || 1)) throw new ApiError(409, "BELOW_PROVIDER_MINIMUM", "This amount is below what the payment provider can charge. Choose a longer duration.");
    const id = generateId();
    const at = nowIso();
    try {
        await db.prepare(`INSERT INTO membership_orders (id, user_id, duration, amount_minor, standard_minor, currency, factor_bp, policy_version, quote, provider, provider_ref, idempotency_key, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'pending', ?, ?)`)
            .run(id, user.id, duration, d.price, d.standard, CURRENCY, q.factorBp, q.policyVersion, JSON.stringify({ duration: d, steps: q.steps.map((s) => ({ key: s.key, status: s.status })) }), provider.key, idempotencyKey, at, at);
    } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const again = await db.prepare("SELECT * FROM membership_orders WHERE user_id = ? AND idempotency_key = ?").get(user.id, idempotencyKey);
        return repeatOrder(again);
    }
    const order = await db.prepare("SELECT * FROM membership_orders WHERE id = ?").get(id);
    const { providerRef, next } = await register(order, provider);
    return { order: orderView({ ...order, provider_ref: providerRef }), next, repeated: false };
};

/**
 * Registers the order with its provider, through the one money guard (services/commerce.js), which
 * checks the switch, the module and the member once more just before the provider is asked. If the
 * guard or the provider refuses, or the provider does not answer, the order is marked failed (nothing
 * can have been charged: the browser never received a payment reference), and the member starts again
 * with a new attempt.
 */
const register = async (order, provider) => {
    const db = getDb();
    try {
        const out = await Commerce.startPayment("membership", provider, order);
        await db.prepare("UPDATE membership_orders SET provider_ref = ?, updated_at = ? WHERE id = ?").run(out.providerRef, nowIso(), order.id);
        return out;
    } catch (error) {
        await db.prepare("UPDATE membership_orders SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'pending' AND provider_ref IS NULL").run(nowIso(), order.id);
        throw error;
    }
};

/** What to do next with an order the member already started (a repeated tap, or a reopened page). */
const nextStep = (order) => {
    if (!order || order.status !== "pending") return null;
    const provider = Payments.provider(order.provider);
    if (provider && typeof provider.next === "function") return provider.next(order);
    return { kind: order.provider, orderId: order.id };
};

const repeatOrder = (order) => ({ order: orderView(order), next: nextStep(order), repeated: true });

const EVENT_TYPES = ["payment.succeeded", "payment.failed", "payment.refunded"];

/**
 * Applies one provider event exactly once. The event row is claimed first inside the transaction, so
 * a repeated or concurrent delivery of the same event changes nothing.
 */
const applyEvent = async (providerKey, event) => {
    if (!event || typeof event.id !== "string" || !event.id || event.id.length > 200) throw ApiError.badRequest("Event id is missing");
    if (!EVENT_TYPES.includes(event.type)) throw ApiError.badRequest("Unsupported event type");
    if (!/^[0-9a-f]{24}$/.test(String(event.orderId || ""))) throw ApiError.badRequest("Event order id is missing");
    const db = getDb();
    // Where access is placed: now, or while the clock is stopped the moment it stopped, so that what is
    // bought or refunded meanwhile moves with everything else when the clock starts again.
    const { at: base } = await require("./freeAccess").now();
    try {
        return await db.transaction(async (tx) => {
            const now = nowIso();
            const eventRowId = generateId();
            await tx.prepare("INSERT INTO payment_events (id, provider, event_id, type, order_id, outcome, created_at) VALUES (?, ?, ?, ?, ?, '', ?)")
                .run(eventRowId, providerKey, event.id, event.type, event.orderId, now);
            const order = await tx.prepare("SELECT * FROM membership_orders WHERE id = ? AND provider = ?").get(event.orderId, providerKey);
            let outcome = "ignored";
            if (!order) outcome = "unknown_order";
            else if (event.type === "payment.succeeded") {
                if (order.status !== "pending") outcome = "not_pending";
                else if (Number(event.amountMinor) !== Number(order.amount_minor) || String(event.currency) !== order.currency) outcome = "amount_mismatch";
                else if (!order.user_id) outcome = "account_deleted";
                else {
                    const latest = await tx.prepare("SELECT MAX(ends_at) AS e FROM memberships WHERE user_id = ? AND status = 'active' AND ends_at > ?").get(order.user_id, base);
                    const start = latest?.e && latest.e > base ? latest.e : base;
                    await tx.prepare(`INSERT INTO memberships (id, user_id, order_id, source, duration, starts_at, ends_at, status, note, created_by, created_at)
                        VALUES (?, ?, ?, 'purchase', ?, ?, ?, 'active', '', NULL, ?)`)
                        .run(generateId(), order.user_id, order.id, order.duration, start, periodEnd(start, order.duration), now);
                    await tx.prepare("UPDATE membership_orders SET status = 'paid', paid_at = ?, updated_at = ? WHERE id = ?").run(now, now, order.id);
                    outcome = "applied";
                }
            } else if (event.type === "payment.failed") {
                if (order.status === "pending") {
                    await tx.prepare("UPDATE membership_orders SET status = 'failed', updated_at = ? WHERE id = ?").run(now, order.id);
                    outcome = "failed";
                } else outcome = "not_pending";
            } else if (event.type === "payment.refunded") {
                if (order.status !== "paid") outcome = "not_paid";
                else {
                    await tx.prepare("UPDATE membership_orders SET status = 'refunded', refunded_at = ?, updated_at = ? WHERE id = ?").run(now, now, order.id);
                    // Access bought with this payment ends now (or never starts, if it was scheduled).
                    await tx.prepare("UPDATE memberships SET status = 'cancelled' WHERE order_id = ? AND starts_at > ?").run(order.id, base);
                    await tx.prepare("UPDATE memberships SET ends_at = ? WHERE order_id = ? AND status = 'active' AND starts_at <= ? AND ends_at > ?").run(base, order.id, base, base);
                    outcome = "refunded";
                }
            }
            await tx.prepare("UPDATE payment_events SET outcome = ? WHERE id = ?").run(outcome, eventRowId);
            return { outcome, duplicate: false };
        });
    } catch (error) {
        if (isUniqueViolation(error)) return { outcome: "duplicate", duplicate: true };
        throw error;
    }
};

/**
 * Provider events (webhooks) for orders found by the provider's own reference. Events for payments this
 * service did not start are recorded nowhere and change nothing.
 */
const applyProviderEvents = async (providerKey, events) => {
    const out = [];
    for (const event of events) {
        let orderId = event.orderId;
        if (!orderId && event.providerRef) {
            const row = await getDb().prepare("SELECT id FROM membership_orders WHERE provider = ? AND provider_ref = ?").get(providerKey, String(event.providerRef));
            orderId = row ? row.id : null;
        }
        if (!orderId) { out.push({ outcome: "unknown_order", duplicate: false }); continue; }
        out.push(await applyEvent(providerKey, { ...event, orderId }));
    }
    return out;
};

/**
 * The member's browser reports a finished payment (Razorpay Checkout). The provider checks the signature
 * and reads the payment back from Razorpay before anything is applied; the member's own order only.
 */
const confirmPayment = async (userId, orderId, details) => {
    const db = getDb();
    const order = await db.prepare("SELECT * FROM membership_orders WHERE id = ? AND user_id = ?").get(String(orderId), userId);
    const provider = order ? Payments.provider(order.provider) : null;
    if (!order || !provider || typeof provider.confirm !== "function" || !provider.available()) throw ApiError.notFound();
    let outcome;
    if (order.status === "paid") outcome = "already_paid";
    else if (order.status !== "pending") throw new ApiError(409, "ORDER_CLOSED", "This order is closed. Start a new one from Membership.");
    else {
        const event = await provider.confirm(order, {
            providerOrderId: String(details?.providerOrderId || ""), paymentId: String(details?.paymentId || ""), signature: String(details?.signature || "")
        });
        outcome = event ? (await applyEvent(order.provider, { ...event, orderId: order.id })).outcome : "processing";
    }
    const fresh = await db.prepare("SELECT * FROM membership_orders WHERE id = ?").get(order.id);
    return { outcome, order: orderView(fresh) };
};

/** Sandbox only (never production): completes a pending sandbox order through the same event path. */
const sandboxPay = async (userId, orderId) => {
    const sandbox = Payments.provider("sandbox");
    if (!sandbox.available()) throw ApiError.notFound();
    const order = await getDb().prepare("SELECT * FROM membership_orders WHERE id = ? AND user_id = ?").get(String(orderId), userId);
    if (!order || order.provider !== "sandbox") throw ApiError.notFound();
    return applyEvent("sandbox", { id: `sbx_evt_${order.id}`, type: "payment.succeeded", orderId: order.id, amountMinor: order.amount_minor, currency: order.currency });
};

const orders = async (userId) => (await getDb()
    .prepare("SELECT * FROM membership_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").all(userId)).map(orderView);

const requestReview = async (user, message) => {
    const text = typeof message === "string" ? message.trim() : "";
    if (text.length < 10 || text.length > 2000) throw ApiError.badRequest("Tell us in 10 to 2000 characters what looks wrong with your price", [{ field: "message" }]);
    const q = await quote(user.id);
    const summary = q.steps.map((s) => `${s.key}: ${s.status}`).join(", ");
    const id = generateId();
    await getDb().prepare("INSERT INTO support_tickets (id, user_id, kind, category, subject, message, status, created_at) VALUES (?, ?, 'membership', 'price_review', ?, ?, 'open', ?)")
        .run(id, user.id, "Membership price review", `${text}\n\n[Steps when asked: ${summary}. Policy version ${q.policyVersion}.]`, nowIso());
    return { ticketId: id };
};

// ---------------- Staff ----------------

const grantView = (g) => ({ id: g.id, group: g.action_group, reason: g.reason, grantedBy: g.granted_by, expiresAt: g.expires_at, revokedAt: g.revoked_at, createdAt: g.created_at });

const grantEquivalent = async (userId, { group, reason, expiresAt }, actorId) => {
    const db = getDb();
    if (!(await db.prepare("SELECT id FROM users WHERE id = ?").get(userId))) throw ApiError.notFound();
    if (group !== "identity") throw ApiError.badRequest("An equivalent verification can be recorded for the identity step only", [{ field: "group" }]);
    const why = typeof reason === "string" ? reason.trim() : "";
    if (why.length < 10 || why.length > 500) throw ApiError.badRequest("Write the reason and what was checked (10–500 characters)", [{ field: "reason" }]);
    let until = null;
    if (expiresAt) {
        const t = Date.parse(expiresAt);
        if (!Number.isFinite(t) || t <= Date.now() || t > Date.now() + 5 * 365 * 86400000) throw ApiError.badRequest("expiresAt must be a future date within five years", [{ field: "expiresAt" }]);
        until = new Date(t).toISOString();
    }
    const id = generateId();
    await db.prepare("INSERT INTO membership_grants (id, user_id, action_group, reason, granted_by, expires_at, revoked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)")
        .run(id, userId, group, why, actorId || null, until, nowIso());
    return grantView(await db.prepare("SELECT * FROM membership_grants WHERE id = ?").get(id));
};

const revokeGrant = async (grantId) => {
    const done = await getDb().prepare("UPDATE membership_grants SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(nowIso(), String(grantId));
    if (!done.changes) throw ApiError.notFound();
};

const memberDetail = async (userId) => {
    const db = getDb();
    if (!(await db.prepare("SELECT id FROM users WHERE id = ?").get(userId))) throw ApiError.notFound();
    const grants = await db.prepare("SELECT * FROM membership_grants WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(userId);
    return { quote: await quote(userId), entitlement: await entitlement(userId), orders: await orders(userId), grants: grants.map(grantView) };
};

const overview = async () => {
    const db = getDb();
    const now = nowIso();
    const active = await db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM memberships WHERE status = 'active' AND starts_at <= ? AND ends_at > ?").get(now, now);
    const byStatus = await db.prepare("SELECT status, COUNT(*) AS n FROM membership_orders GROUP BY status").all();
    const provider = Payments.activeProvider();
    return {
        policy: await loadPolicy(),
        steps: STEPS.map(({ key, label, weight }) => ({ key, label, defaultWeight: weight })),
        durations: DURATIONS.map(({ key, label, standard, minimum }) => ({ key, label, standard, minimum })),
        currency: CURRENCY,
        provider: provider ? { key: provider.key, name: provider.name } : null,
        checkoutFlag: await Features.isEnabled("membership_checkout", null),
        activeMembers: Number(active?.n || 0),
        orders: Object.fromEntries(byStatus.map((r) => [r.status, Number(r.n)]))
    };
};

module.exports = {
    CURRENCY, DURATIONS, STEPS, INTRO_DAYS, resumeAfterPause, quote, publicQuote, entitlement, hasAccess, checkoutState, eligibility, accessState, assertAccess, ensureIntro, remindIfEnding, sweepReminders, remindersFor, purgeReminderClaims, checkout, applyEvent, applyProviderEvents, confirmPayment, refreshPending, sandboxPay,
    orders, requestReview, loadPolicy, updatePolicy, grantEquivalent, revokeGrant, memberDetail, overview, periodEnd, priceFor, idCheckAdvice
};
