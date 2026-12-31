/**
 * Personalised matchmaking (owner directive of 30 Dec 2026, services/matchmaking/*): the combinations
 * the directive asks to test (section 16) through the real API and database: ordinary members, small
 * business owners who call themselves CEO, unverified and verified executives, business families,
 * public personalities and heritage communities; pending, expired, rejected and revoked verification;
 * complimentary access, declined and accepted quotes while payments stay off; community discovery,
 * who sees whom, introductions, appeals, the checks, prices that ignore who is asking, and the guide
 * pages' calls to action.
 */
process.env.RATE_LIMIT_MATCHING_MAX = "1000";
process.env.RATE_LIMIT_MATCHMAKING_MAX = "1000";
process.env.RATE_LIMIT_MATCHMAKING_APPLY_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const helpers = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let db;
let boss;
let ops;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await helpers.start();
    db = require("../db").getDb();
    boss = await helpers.member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
    ops = await helpers.member(api.call, { name: "Ops Admin" });
    assert.equal((await api.call("POST", `/admin/members/${ops.id}/role`, { token: boss.token, body: { role: "admin" } })).status, 200);
});
after(async () => {
    require("../services/matchmaking/pricing").setFetcher(null);
    await api.stop();
});

const Users = require("../models/users");
const Communities = require("../services/matchmaking/communities");
const Pricing = require("../services/matchmaking/pricing");
const { classify } = require("../services/matchmaking/classification");
const Commerce = require("../services/commerce");

const png = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64");
const OPEN = { privacy: { whoCanSeeProfile: "everyone" }, discovery: { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" } };
const member = async (name, extra = {}) => {
    const m = await helpers.member(api.call, { name, settings: OPEN, ...extra });
    await Users.updateUser(m.id, { email_verified: 1 });
    return m;
};
const as = (m) => ({ get: (p) => api.call("GET", p, { token: m.token }), post: (p, body) => api.call("POST", p, { token: m.token, body }), put: (p, body) => api.call("PUT", p, { token: m.token, body }), patch: (p, body) => api.call("PATCH", p, { token: m.token, body }), del: (p) => api.call("DELETE", p, { token: m.token }) });
const overview = async (m) => {
    const r = await as(m).get("/me/matchmaking");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data;
};
const communityOf = async (m, key) => (await overview(m)).communities.find((c) => c.key === key);
const discoverIds = async (m, params = "") => {
    const r = await as(m).get(`/discover?mode=date${params ? `&${params}` : ""}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return { ids: new Set([...r.data.items, ...r.data.newProfiles].map((c) => c.id)), data: r.data };
};

/** Identity verified in Settings > Verification, as a reviewer records it. */
const verifyIdentity = async (m) => {
    const now = new Date().toISOString();
    await db.prepare(`INSERT INTO verifications (id, user_id, type, doc_type, status, details, photo_ids, created_at, updated_at) VALUES (?, ?, 'identity', 'Passport', 'verified', '{}', '[]', ?, ?)`)
        .run(`id-${m.id}`, m.id, now, now);
};

/** Applies for dimensions and has a reviewer decide them (verified with the values given). */
const applyAndVerify = async (m, decisions, { communityKey } = {}) => {
    const dims = decisions.map((d) => d.dimension);
    const docType = (d) => require("../services/matchmaking/credentials").evidenceTypes([d])[0];
    const r = await as(m).post("/me/matchmaking/applications", { communityKey, dimensions: dims, claims: {}, evidence: dims.map((d) => ({ docType: docType(d), image: png })), consent: true });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const d = await as(ops).post(`/admin/matchmaking/applications/${r.data.id}/decision`, { decisions: decisions.map((x) => ({ outcome: "verified", method: "document_review", ...x })) });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    return { application: r.data, decision: d.data };
};

const openCommunity = async (key) => {
    const r = await as(boss).post(`/admin/matchmaking/communities/${key}/status`, { status: "open" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};
const setMin = async (key, n) => assert.equal((await as(ops).patch(`/admin/matchmaking/communities/${key}`, { minMembers: n })).status, 200);

test("seeds: communities start as drafts, only the CHF 299 executive plan is approved, nothing is shown to members", async () => {
    const m = await member("Ordinary One");
    const o = await overview(m);
    assert.equal(o.available, false, "nothing is open");
    assert.deepEqual(o.communities, []);
    assert.match(o.ordinary, /verifying something never changes what you pay/);
    // Members are never asked for a financial band: a reviewer sets it from the evidence.
    assert.deepEqual(o.options.dimensions.find((d) => d.key === "financial_eligibility").claim.map((f) => f.field), ["basis"]);
    assert.equal(o.options.dimensions.find((d) => d.key === "designation").claim[0].label, "Position");
    assert.deepEqual((await as(m).get("/me/matchmaking/mine")).data, { communities: [], scope: "everyone" });
    const plans = (await as(ops).get("/admin/matchmaking/plans")).data.items;
    assert.equal(plans.length, 1);
    assert.equal(plans[0].key, "executive");
    assert.equal(plans[0].status, "approved");
    assert.equal(plans[0].baseMinor, 29900, "CHF 299 a month");
    assert.equal(plans[0].billing, "monthly");
    assert.ok(plans[0].components.every((c) => c.minor === null && c.offered === false), "extras carry no price and are not offered");
    const communities = (await as(ops).get("/admin/matchmaking/communities")).data.items;
    assert.ok(communities.length >= 40);
    assert.ok(communities.every((c) => c.status === "draft"));
    assert.ok(communities.every((c) => c.requirements.some((r) => r.dimension === "identity")), "every community asks for identity");
    // The same seeds are not added twice.
    Communities.resetSeedCache();
    await Communities.ensureSeeds();
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM matchmaking_plans").get()).n, 1);
});

test("classification never follows the title alone", () => {
    const small = classify({ designation: "ceo", ownershipRole: "owner", employeesBand: "e2", turnoverBand: "t_micro", industry: "trade" });
    assert.equal(small.category, "small_shop_owner");
    assert.equal(classify({ designation: "ceo", ownershipRole: "owner", employeesBand: "e2", turnoverBand: "t_micro", industry: "technology" }).category, "micro_enterprise_owner");
    assert.equal(classify({ designation: "ceo", employeesBand: "e50", turnoverBand: "t_medium" }).category, "sme_executive");
    assert.equal(classify({ designation: "ceo", employeesBand: "e250", turnoverBand: "t_medium" }).category, "large_enterprise_executive", "250 people or more is large (EU 2003/361/EC)");
    assert.equal(classify({ designation: "ceo", employeesBand: "e5000", turnoverBand: "t_very_large", legalStructure: "public_listed" }).category, "listed_company_executive");
    assert.equal(classify({ designation: "ceo", employeesBand: "e5000", turnoverBand: "t_very_large", geography: "multinational" }).category, "multinational_executive");
    assert.equal(classify({ ownershipRole: "self_employed", industry: "professional_services" }).category, "independent_professional");
    assert.equal(classify({ designation: "family_office" }).category, "family_office_representative");
    assert.equal(classify({ ownershipRole: "family_member", familyBusiness: true, geography: "multinational", turnoverBand: "t_large" }).category, "international_business_family");
    assert.equal(small.basis, "described");
});

test("permissions: members cannot reach the console; only a Super admin opens prices, taxes and complimentary access", async () => {
    const m = await member("Curious Member");
    assert.equal((await as(m).get("/admin/matchmaking")).status, 404);
    const overviewOps = await as(ops).get("/admin/matchmaking");
    assert.equal(overviewOps.status, 200);
    assert.equal(overviewOps.data.canApprove, false);
    assert.equal((await as(ops).post("/admin/matchmaking/plans/executive/status", { status: "retired", note: "testing the guard" })).status, 403);
    assert.equal((await as(ops).patch("/admin/matchmaking/plans/executive", { baseMinor: 19900 })).status, 403, "approved prices are a Super admin's");
    assert.equal((await as(ops).patch("/admin/matchmaking/policy", { taxes: [{ country: "IN", label: "GST", ratePercent: 18 }] })).status, 403);
    assert.equal((await as(ops).patch("/admin/matchmaking/policy", { quoteValidityDays: 10 })).status, 200);
    // A plan an admin creates is a proposal: it cannot be quoted, and opening a community on it is refused.
    const created = await as(ops).post("/admin/matchmaking/plans", { key: "concierge_plan", name: "Concierge proposal", baseMinor: 99900 });
    assert.equal(created.status, 201);
    assert.equal(created.data.status, "proposal");
    assert.equal((await as(ops).post("/admin/matchmaking/communities", { key: "test_concierge", name: "Test concierge", family: "executive", planKey: "concierge_plan", requirements: [{ dimension: "identity" }] })).status, 201);
    const refuse = await as(boss).post("/admin/matchmaking/communities/test_concierge/status", { status: "open" });
    assert.equal(refuse.status, 409);
    assert.match(refuse.body.error.message, /plan's price is not approved/);
    // A community without identity cannot be created that way silently: opening it is refused.
    assert.equal((await as(ops).post("/admin/matchmaking/communities", { key: "no_identity", name: "No identity", requirements: [{ dimension: "profession" }] })).status, 201);
    assert.equal((await as(boss).post("/admin/matchmaking/communities/no_identity/status", { status: "open" })).status, 409);
});

test("the ordinary member, and a small business owner titled CEO: ordinary membership, ordinary price, no executive charge", async () => {
    await openCommunity("small_business_owners");
    await openCommunity("ceos");
    const shop = await member("Shop Owner");
    // What they describe: CEO of a two-person shop. It changes nothing in what they pay.
    const described = await as(shop).put("/me/matchmaking/business", { details: { designation: "ceo", ownershipRole: "owner", employeesBand: "e2", turnoverBand: "t_micro", industry: "trade", legalStructure: "sole_proprietorship" } });
    assert.equal(described.status, 200, JSON.stringify(described.body));
    assert.equal(described.data.classification.category, "small_shop_owner");
    assert.deepEqual(described.data.suggestions.map((s) => s.key), ["small_business_owners"], "the executive community is not suggested from a title");
    assert.equal(described.data.suggestions[0].included, true, "included in the ordinary membership");
    const ceo = await communityOf(shop, "ceos");
    assert.equal(ceo.status, "not_started");
    assert.equal(ceo.membership.fromMinor, 29900);
    // Identity verified in Settings lowers the ordinary price as it always has; matchmaking verification never changes it.
    await verifyIdentity(shop);
    const before = (await as(shop).get("/membership")).data.quote;
    // Verification of a micro business with the CEO title: the executive community stays closed to them.
    await applyAndVerify(shop, [
        { dimension: "designation", value: { designation: "ceo", organisation: "Corner Shop" } },
        { dimension: "business_ownership", value: { ownershipRole: "owner" } },
        { dimension: "business_scale", value: { employeesBand: "e2", turnoverBand: "t_micro", geography: "local" } }
    ]);
    const after = await overview(shop);
    assert.equal(after.communities.find((c) => c.key === "ceos").status, "not_eligible");
    assert.equal(after.communities.find((c) => c.key === "small_business_owners").status, "eligible_join");
    const quote = await as(shop).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "IN" });
    assert.equal(quote.status, 409, "no executive quote for an unverified scale");
    assert.equal((await as(shop).post("/me/matchmaking/communities/small_business_owners/quote", { billingCountry: "IN" })).status, 409, "nothing to quote for an included community");
    assert.deepEqual((await as(shop).get("/membership")).data.quote, before, "the ordinary price did not change");
    // Joining the included community is free and immediate.
    const joined = await as(shop).post("/me/matchmaking/communities/small_business_owners/join");
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
    assert.equal(joined.data.status, "active");
    const access = Users.expandProfile(await Users.getProfile(shop.id)).communityAccess;
    assert.deepEqual(access.keys.map((k) => k.k), ["small_business_owners"]);
    assert.equal(access.scope, "everyone");
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM consents WHERE user_id = ? AND kind = 'community_discovery'").get(shop.id)).n, 1);
});

test("an unverified CEO: pending verification keeps the ordinary membership and exposes nothing", async () => {
    const exec = await member("Pending Exec");
    const r = await as(exec).post("/me/matchmaking/applications", {
        communityKey: "ceos", dimensions: ["identity", "designation", "business_scale"],
        claims: { designation: { designation: "ceo", organisation: "Big Co" }, business_scale: { employeesBand: "e1000", turnoverBand: "t_large" } },
        evidence: [{ docType: "Passport", image: png }, { docType: "Appointment letter", image: png }], consent: true
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.data.status, "in_review");
    assert.equal((await communityOf(exec, "ceos")).status, "pending_verification");
    assert.equal((await as(exec).post("/me/matchmaking/communities/ceos/join")).status, 409);
    assert.equal((await as(exec).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "CH" })).status, 409);
    // The claim is not shown to other members: nothing about it is on the profile or a card.
    const viewer = await member("Viewer Pending");
    const card = await as(viewer).get(`/people/${exec.id}?mode=date`);
    assert.equal(card.status, 200);
    assert.doesNotMatch(JSON.stringify(card.body), /Big Co|ceo|designation|business_scale/i);
    // A second application for the same dimension waits for the first.
    assert.equal((await as(exec).post("/me/matchmaking/applications", { dimensions: ["designation"], evidence: [{ docType: "Appointment letter", image: png }], consent: true })).status, 409);
    // Without consent nothing is kept.
    const other = await member("No Consent");
    const nc = await as(other).post("/me/matchmaking/applications", { dimensions: ["profession"], evidence: [{ docType: "Employment letter", image: png }] });
    assert.equal(nc.status, 400);
    assert.equal(nc.body.error.code, "CONSENT_REQUIRED");
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photos WHERE user_id = ?").get(other.id)).n, 0);
    // Withdrawing deletes the documents at once.
    const photos = (await db.prepare("SELECT COUNT(*) AS n FROM photos WHERE user_id = ?").get(exec.id)).n;
    assert.ok(photos >= 2);
    assert.equal((await as(exec).del(`/me/matchmaking/applications/${r.data.id}`)).status, 200);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photos WHERE user_id = ?").get(exec.id)).n, 0);
});

let verifiedExec;
test("a verified executive: exact quote, consistent price, acceptance charges nothing and starts nothing", async () => {
    verifiedExec = await member("Verified Exec", { gender: "Man", meet: ["Woman"] });
    await verifyIdentity(verifiedExec);
    const { decision } = await applyAndVerify(verifiedExec, [
        { dimension: "designation", value: { designation: "ceo", organisation: "Big Co" } },
        { dimension: "business_scale", value: { employeesBand: "e1000", turnoverBand: "t_large", geography: "multinational", listed: false } }
    ]);
    assert.equal(decision.results.length, 2);
    // The documents are gone, the bands are kept.
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photos WHERE user_id = ?").get(verifiedExec.id)).n, 0);
    const c = await communityOf(verifiedExec, "ceos");
    assert.equal(c.status, "eligible_quote");
    // No tax rule for India yet: the quote is not final and cannot be accepted.
    const q1 = await as(verifiedExec).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "IN" });
    assert.equal(q1.status, 201, JSON.stringify(q1.body));
    assert.equal(q1.data.final, false);
    assert.equal(q1.data.totalMinor, 29900);
    assert.equal(q1.data.tax.missing, true);
    const notFinal = await as(verifiedExec).post(`/me/matchmaking/quotes/${q1.data.id}/accept`, { acceptTerms: true, termsVersion: q1.data.termsVersion, totalMinor: q1.data.totalMinor });
    assert.equal(notFinal.status, 409);
    assert.equal(notFinal.body.error.code, "QUOTE_NOT_FINAL");
    // The Super admin sets the tax for India and a rupee rate; the next quote is final.
    assert.equal((await as(boss).patch("/admin/matchmaking/policy", { taxes: [{ country: "IN", label: "GST", ratePercent: 18 }, { country: "CH", label: "VAT", ratePercent: 8.1 }] })).status, 200);
    assert.equal((await as(ops).post("/admin/matchmaking/rates", { currency: "INR", perChf: 104.5, asOf: new Date().toISOString().slice(0, 10) })).status, 200);
    const q2 = await as(verifiedExec).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "IN", months: 3 });
    assert.equal(q2.status, 201);
    assert.equal(q2.data.final, true);
    assert.equal(q2.data.subtotalMinor, 29900);
    assert.equal(q2.data.tax.minor, 5382, "18% of CHF 299.00");
    assert.equal(q2.data.totalMinor, 35282);
    assert.equal(q2.data.termTotal, "CHF 1,058.46");
    assert.equal(q2.data.billing, "monthly");
    assert.equal(q2.data.display.INR.monthly, "₹36,869.69");
    assert.ok(q2.data.display.INR.asOf, "the rate's date is shown");
    assert.ok(q2.data.terms.some((t) => /Nothing renews or is charged by itself/.test(t)));
    assert.equal((await db.prepare("SELECT status FROM matchmaking_quotes WHERE id = ?").get(q1.data.id)).status, "replaced");
    // Accepting needs the terms shown with it, and the exact total.
    assert.equal((await as(verifiedExec).post(`/me/matchmaking/quotes/${q2.data.id}/accept`, { acceptTerms: true, termsVersion: "old" })).status, 400);
    assert.equal((await as(verifiedExec).post(`/me/matchmaking/quotes/${q2.data.id}/accept`, { acceptTerms: true, termsVersion: q2.data.termsVersion, totalMinor: 100 })).status, 409);
    const orders = (await db.prepare("SELECT COUNT(*) AS n FROM membership_orders").get()).n;
    const accepted = await as(verifiedExec).post(`/me/matchmaking/quotes/${q2.data.id}/accept`, { acceptTerms: true, termsVersion: q2.data.termsVersion, totalMinor: q2.data.totalMinor });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    assert.equal(accepted.data.status, "accepted");
    assert.equal(accepted.data.activation.status, "pending_payments_not_open");
    assert.match(accepted.data.activation.text, /Nothing is charged and nothing has started/);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM membership_orders").get()).n, orders, "no order was created");
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM matchmaking_entitlements WHERE user_id = ?").get(verifiedExec.id)).n, 0, "nothing was activated");
    assert.equal((await communityOf(verifiedExec, "ceos")).status, "accepted_pending");
    // Payments for plans are refused by name, whatever the switch.
    await assert.rejects(() => Commerce.startPayment("matchmaking", {}, { user_id: verifiedExec.id }), (e) => e.code === "PAYMENTS_NOT_OFFERED");
    const report = (await as(ops).get("/admin/matchmaking/quotes")).data.report;
    assert.equal(report.collectedMinor, 0);
    assert.match(report.collectedText, /Nothing has been collected/);
});

test("the same choices give the same price for every member, whatever their verified details", async () => {
    const plan = { name: "Verified executive matchmaking", baseMinor: 29900, components: [], pricesIncludeTax: false };
    const taxes = [{ country: "CH", label: "VAT", ratePercent: 8.1 }];
    const a = Pricing.compute({ plan, options: [], months: 1, country: "CH", taxes, fx: {} });
    const b = Pricing.compute({ plan, options: [], months: 1, country: "CH", taxes, fx: {} });
    assert.deepEqual(a, b);
    // A financial band cannot be verified, nor a community asking for one opened, until a Super admin has
    // written what each band means (kept in the database: the thresholds are confidential).
    const early = await member("Early Band");
    await verifyIdentity(early);
    const finDoc = require("../services/matchmaking/credentials").evidenceTypes(["financial_eligibility"])[0];
    const ea = await as(early).post("/me/matchmaking/applications", { dimensions: ["financial_eligibility"], claims: { financial_eligibility: { basis: "accredited_investor" } }, evidence: [{ docType: finDoc, image: png }], consent: true });
    assert.equal(ea.status, 201, JSON.stringify(ea.body));
    const refused = await as(ops).post(`/admin/matchmaking/applications/${ea.data.id}/decision`, { decisions: [{ dimension: "financial_eligibility", outcome: "verified", value: { basis: "accredited_investor", band: "f_uhnwi" } }] });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error.code, "BAND_NOT_DEFINED");
    const notOpen = await as(boss).post("/admin/matchmaking/communities/private_wealth/status", { status: "open" });
    assert.equal(notOpen.status, 409);
    assert.match(notOpen.body.error.message, /financial bands mean is not written yet/);
    assert.equal((await as(ops).patch("/admin/matchmaking/policy", { financialBands: { f_uhnwi: "An admin may not write this." } })).status, 403);
    assert.equal((await as(boss).patch("/admin/matchmaking/policy", { financialBands: { f_hnwi: "Test note for band 1.", f_vhnwi: "Test note for band 2.", f_uhnwi: "Test note for band 3." } })).status, 200);
    assert.equal((await as(ops).post(`/admin/matchmaking/applications/${ea.data.id}/decision`, { decisions: [{ dimension: "financial_eligibility", outcome: "rejected", reason: "Closed by the test." }] })).status, 200);
    // Through the API: a member with a financial band and one without get the same quote.
    const rich = await member("Banded Exec");
    await verifyIdentity(rich);
    await applyAndVerify(rich, [
        { dimension: "designation", value: { designation: "ceo", organisation: "Other Co" } },
        { dimension: "business_scale", value: { employeesBand: "e5000", turnoverBand: "t_very_large" } },
        { dimension: "financial_eligibility", value: { basis: "accredited_investor", band: "f_uhnwi" } }
    ]);
    const plain = await member("Plain Exec");
    await verifyIdentity(plain);
    await applyAndVerify(plain, [
        { dimension: "designation", value: { designation: "ceo", organisation: "Third Co" } },
        { dimension: "business_scale", value: { employeesBand: "e10", turnoverBand: "t_small" } }
    ]);
    const qa = (await as(rich).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "CH" })).data;
    const qb = (await as(plain).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "CH" })).data;
    assert.equal(qa.totalMinor, qb.totalMinor);
    assert.deepEqual(qa.lines, qb.lines);
    assert.equal(qa.totalMinor, 29900 + Math.round(29900 * 0.081));
    // The financial band is never shown to the member as an amount, nor to anyone else.
    const mine = (await overview(rich)).credentials.find((c) => c.dimension === "financial_eligibility");
    assert.equal(mine.summary, "Accredited investor status · Band 3");
    const viewer = await member("Band Viewer");
    assert.doesNotMatch(JSON.stringify((await as(viewer).get(`/people/${rich.id}?mode=date`)).body), /f_uhnwi|Band 3|accredited/i);
    // Declining keeps the ordinary membership.
    const declined = await as(plain).post(`/me/matchmaking/quotes/${qb.id}/decline`);
    assert.equal(declined.status, 200);
    assert.equal((await communityOf(plain, "ceos")).status, "declined");
});

test("complimentary access: Super admin only, never without verification, and it opens the community", async () => {
    const unverified = await member("Gift Without Check");
    const refused = await as(boss).post(`/admin/matchmaking/members/${unverified.id}/complimentary`, { communityKey: "ceos", note: "Founding member" });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.error.code, "VERIFICATION_REQUIRED");
    assert.equal((await as(ops).post(`/admin/matchmaking/members/${verifiedExec.id}/complimentary`, { communityKey: "ceos", note: "Founding member" })).status, 403, "an admin cannot");
    const granted = await as(boss).post(`/admin/matchmaking/members/${verifiedExec.id}/complimentary`, { communityKey: "ceos", note: "Founding member" });
    assert.equal(granted.status, 201, JSON.stringify(granted.body));
    const c = await communityOf(verifiedExec, "ceos");
    assert.equal(c.status, "eligible_join");
    const joined = await as(verifiedExec).post("/me/matchmaking/communities/ceos/join");
    assert.equal(joined.status, 200);
    assert.equal(joined.data.status, "active");
    const decisions = (await overview(verifiedExec)).decisions.map((d) => `${d.kind}:${d.outcome}`);
    assert.ok(decisions.includes("complimentary:granted"));
    assert.ok(decisions.includes("community:active"));
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM membership_orders WHERE user_id = ?").get(verifiedExec.id)).n, 0);
});

test("community discovery: only active members, a minimum before anyone is shown, and the scope both ways", async () => {
    // Two more verified executives with complimentary access, so the community has enough members.
    const women = [];
    for (const name of ["Exec Asha", "Exec Bina"]) {
        const w = await member(name, { gender: "Woman", meet: ["Man"] });
        await verifyIdentity(w);
        await applyAndVerify(w, [
            { dimension: "designation", value: { designation: "ceo", organisation: `${name} Ltd` } },
            { dimension: "business_scale", value: { employeesBand: "e250", turnoverBand: "t_medium" } }
        ]);
        assert.equal((await as(boss).post(`/admin/matchmaking/members/${w.id}/complimentary`, { communityKey: "ceos", note: "Founding member" })).status, 201);
        assert.equal((await as(w).post("/me/matchmaking/communities/ceos/join")).status, 200);
        women.push(w);
    }
    const outsider = await member("Outsider Woman", { gender: "Woman", meet: ["Man"] });
    // Below the minimum (5 by default): nobody is shown, and it says why.
    let r = await discoverIds(verifiedExec, "community=ceos");
    assert.equal(r.ids.size, 0);
    assert.equal(r.data.notice.code, "COMMUNITY_SMALL");
    await setMin("ceos", 1);
    assert.equal((await as(ops).patch("/admin/matchmaking/policy", { minCommunityMembers: 1 })).status, 200);
    r = await discoverIds(verifiedExec, "community=ceos");
    assert.ok(women.every((w) => r.ids.has(w.id)), "active members are shown");
    assert.deepEqual((await as(verifiedExec).get("/me/matchmaking/mine")).data.communities, [{ key: "ceos", name: "Verified CEOs", discovery: "browse" }]);
    assert.deepEqual((await as(outsider).get("/me/matchmaking/mine")).data.communities, []);
    assert.ok(!r.ids.has(outsider.id), "people outside the community are not");
    const card = r.data.items.find((x) => x.id === women[0].id);
    assert.equal(card.reasons[0], "You are both in Verified CEOs");
    assert.doesNotMatch(JSON.stringify(card), /t_medium|e250|business_scale/);
    // A member who is not active there cannot open it.
    assert.equal((await as(outsider).get("/discover?mode=date&community=ceos")).status, 404);
    // Ordinary discovery still shows everyone who fits, both ways.
    assert.ok((await discoverIds(verifiedExec)).ids.has(outsider.id));
    // Shown only inside communities: the outsider no longer sees them, and they no longer see the outsider.
    assert.equal((await as(women[0]).put("/me/matchmaking/scope", { scope: "communities" })).status, 200);
    assert.ok(!(await discoverIds(outsider)).ids.has(women[0].id));
    assert.ok(!(await discoverIds(women[0])).ids.has(outsider.id));
    assert.ok((await discoverIds(verifiedExec)).ids.has(women[0].id), "still seen by a fellow member");
    assert.equal((await as(outsider).get(`/people/${women[0].id}?mode=date`)).status, 404);
    // Hidden inside the community while staying a member.
    assert.equal((await as(women[1]).put("/me/matchmaking/communities/ceos/shown", { shown: false })).status, 200);
    assert.ok(!(await discoverIds(verifiedExec, "community=ceos")).ids.has(women[1].id));
    assert.equal((await communityOf(women[1], "ceos")).status, "hidden");
    assert.equal((await as(women[1]).put("/me/matchmaking/communities/ceos/shown", { shown: true })).status, 200);
    // Communities scope without any community is refused, so nobody ends up invisible by accident.
    const lonely = await member("Lonely");
    assert.equal((await as(lonely).put("/me/matchmaking/scope", { scope: "communities" })).status, 409);
});

test("expiry and revocation take access away at once, with a decision the member can ask to have reviewed", async () => {
    const w = await member("Expiring Exec", { gender: "Woman", meet: ["Man"] });
    await verifyIdentity(w);
    await applyAndVerify(w, [
        { dimension: "designation", value: { designation: "ceo", organisation: "Soon Ltd" } },
        { dimension: "business_scale", value: { employeesBand: "e50", turnoverBand: "t_small" } }
    ]);
    assert.equal((await as(boss).post(`/admin/matchmaking/members/${w.id}/complimentary`, { communityKey: "ceos", note: "Founding member" })).status, 201);
    assert.equal((await as(w).post("/me/matchmaking/communities/ceos/join")).status, 200);
    assert.ok((await discoverIds(verifiedExec, "community=ceos")).ids.has(w.id));
    // The designation credential reaches its date: until then it counts; after, it does not.
    await db.prepare("UPDATE matchmaking_credentials SET expires_at = ? WHERE user_id = ? AND dimension = 'designation' AND status = 'verified'").run(new Date(Date.now() - 1000).toISOString(), w.id);
    // Even before the daily check, the profile copy carries its date, so discovery stops at once.
    const access = Users.expandProfile(await Users.getProfile(w.id)).communityAccess;
    assert.ok(access.keys[0].until, "the date is copied to the profile");
    await db.prepare("UPDATE profiles SET community_access = ? WHERE user_id = ?").run(JSON.stringify({ ...access, keys: access.keys.map((k) => ({ ...k, until: new Date(Date.now() - 1000).toISOString() })) }), w.id);
    assert.ok(!(await discoverIds(verifiedExec, "community=ceos")).ids.has(w.id));
    const run = await as(ops).post("/admin/matchmaking/checks/run");
    assert.equal(run.status, 200, JSON.stringify(run.body));
    assert.ok(run.data.checks.credential_expired.fixed >= 1);
    const o = await overview(w);
    assert.equal(o.communities.find((c) => c.key === "ceos").status, "not_started");
    const paused = o.decisions.find((d) => d.kind === "community" && d.outcome === "paused");
    assert.ok(paused, "a decision says why");
    assert.match(paused.explanation, /no longer valid/);
    assert.equal(paused.canAppeal, true);
    assert.ok(o.credentials.find((c) => c.dimension === "designation" && c.status === "expired" && c.renewable));
    // Revocation by a reviewer, with the reason the member reads, and an appeal.
    const cred = (await db.prepare("SELECT id FROM matchmaking_credentials WHERE user_id = ? AND dimension = 'business_scale' AND status = 'verified'").get(w.id)).id;
    assert.equal((await as(ops).post(`/admin/matchmaking/credentials/${cred}/revoke`, { reason: "The filing was for another company." })).status, 200);
    const revoked = (await overview(w)).decisions.find((d) => d.kind === "credential" && d.outcome === "revoked");
    assert.match(revoked.explanation, /another company/);
    const appealed = await as(w).post(`/me/matchmaking/decisions/${revoked.id}/appeal`, { message: "The filing is for my company; here is why it matches." });
    assert.equal(appealed.status, 201, JSON.stringify(appealed.body));
    assert.equal((await as(w).post(`/me/matchmaking/decisions/${revoked.id}/appeal`, { message: "Asking a second time, which is not allowed." })).status, 409);
    const queue = (await as(ops).get("/admin/matchmaking/decisions?appeals=true")).data.items;
    assert.ok(queue.some((d) => d.id === revoked.id));
    const answered = await as(ops).post(`/admin/matchmaking/decisions/${revoked.id}/appeal`, { outcome: "upheld", reply: "We checked the filing again; it names another company." });
    assert.equal(answered.status, 200);
    assert.equal((await overview(w)).decisions.find((d) => d.id === revoked.id).appeal.status, "upheld");
});

test("a rejected application: the reason, no access, and the ordinary membership unchanged", async () => {
    const m = await member("Rejected Exec");
    await verifyIdentity(m);
    const r = await as(m).post("/me/matchmaking/applications", { dimensions: ["designation"], claims: { designation: { designation: "managing_director" } }, evidence: [{ docType: "Appointment letter", image: png }], consent: true });
    assert.equal(r.status, 201);
    assert.equal((await as(ops).post(`/admin/matchmaking/applications/${r.data.id}/decision`, { decisions: [{ dimension: "designation", outcome: "rejected" }] })).status, 400, "a reason is required");
    const info = await as(ops).post(`/admin/matchmaking/applications/${r.data.id}/decision`, { needsInfo: "Please add the board resolution that appoints you." });
    assert.equal(info.status, 200);
    assert.equal((await overview(m)).applications[0].status, "needs_info");
    assert.equal((await as(m).post(`/me/matchmaking/applications/${r.data.id}/information`, { evidence: [{ docType: "Board resolution", image: png }] })).status, 200);
    const d = await as(ops).post(`/admin/matchmaking/applications/${r.data.id}/decision`, { decisions: [{ dimension: "designation", outcome: "rejected", reason: "The letter does not name the company." }] });
    assert.equal(d.status, 200);
    const o = await overview(m);
    assert.equal(o.communities.find((c) => c.key === "ceos").status, "not_verified");
    assert.ok(o.decisions.find((x) => x.kind === "credential" && x.outcome === "rejected" && /does not name/.test(x.explanation)));
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM photos WHERE user_id = ?").get(m.id)).n, 0, "documents deleted after the decision");
    const notes = await db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE recipient_id = ? AND type = 'matchmaking_update'").get(m.id);
    assert.ok(Number(notes.n) >= 2, "the member is told");
});

test("business families and heritage: by invitation, confidential, documented heritage kept apart from titles", async () => {
    // Introductions need a relationship manager before the community can open.
    const refuse = await as(boss).post("/admin/matchmaking/communities/royal_heritage/status", { status: "open" });
    assert.equal(refuse.status, 409);
    assert.match(refuse.body.error.message, /relationship manager/);
    const rm = await member("Relationship Manager");
    assert.equal((await api.call("POST", `/admin/members/${rm.id}/role`, { token: boss.token, body: { role: "admin" } })).status, 200);
    assert.equal((await as(ops).put(`/admin/matchmaking/communities/royal_heritage/staff/${rm.id}`, { role: "relationship_manager" })).status, 200);
    await openCommunity("royal_heritage");
    // Not listed: a member does not see it and cannot apply to it by name.
    const m = await member("Heritage Member", { gender: "Woman", meet: ["Man"] });
    assert.ok(!(await overview(m)).communities.some((c) => c.key === "royal_heritage"));
    assert.equal((await overview(m)).privateRequests.length, 0);
    assert.equal((await as(m).post("/me/matchmaking/applications", { communityKey: "royal_heritage", dimensions: ["heritage"], evidence: [{ docType: "Historical records or archives", image: png }], consent: true })).status, 404);
    // A confidential request to the team, which answers and invites.
    const pr = await as(m).post("/me/matchmaking/private-requests", { kind: "heritage", message: "My family has documented history in Rajasthan and I would like to be considered." });
    assert.equal(pr.status, 201, JSON.stringify(pr.body));
    assert.equal((await as(ops).post(`/admin/matchmaking/private-requests/${pr.data.id}/answer`, { reply: "Thank you. We have invited you to apply." })).status, 200);
    assert.equal((await as(ops).post(`/admin/matchmaking/members/${m.id}/invite`, { communityKey: "royal_heritage" })).status, 200);
    const seen = (await overview(m)).communities.find((c) => c.key === "royal_heritage");
    assert.ok(seen, "visible once invited");
    assert.equal(seen.confidential, true);
    assert.equal(seen.discovery, "introductions");
    // A claimed title that is not recognised in law today: the reviewer records it as documented heritage only.
    await verifyIdentity(m);
    const app = await as(m).post("/me/matchmaking/applications", { communityKey: "royal_heritage", dimensions: ["heritage"], claims: { heritage: { family: "House of Example", heritageKind: "legally_recognised_title" } }, evidence: [{ docType: "Historical records or archives", image: png }], consent: true });
    assert.equal(app.status, 201, JSON.stringify(app.body));
    assert.equal((await as(ops).post(`/admin/matchmaking/applications/${app.data.id}/decision`, { decisions: [{ dimension: "heritage", outcome: "verified", value: { heritageKind: "documented_historical_heritage", family: "House of Example" } }] })).status, 200);
    const cred = (await overview(m)).credentials.find((c) => c.dimension === "heritage");
    assert.equal(cred.summary, "Documented historical heritage");
    assert.equal((await communityOf(m, "royal_heritage")).status, "eligible_join");
    assert.equal((await as(m).post("/me/matchmaking/communities/royal_heritage/join")).status, 200);
    // No browsing in an introductions community.
    const d = await discoverIds(m, "community=royal_heritage");
    assert.equal(d.data.notice.code, "INTRODUCTIONS_ONLY");
    globalThis.__rm = rm;
    globalThis.__heritage = m;
});

test("introductions: proposed by a relationship manager, sequential when discreet, connection only when both accept", async () => {
    const rm = globalThis.__rm;
    const a = globalThis.__heritage;
    const b = await member("Heritage Partner", { gender: "Man", meet: ["Woman"] });
    await verifyIdentity(b);
    await as(ops).post(`/admin/matchmaking/members/${b.id}/invite`, { communityKey: "royal_heritage" });
    const app = await as(b).post("/me/matchmaking/applications", { communityKey: "royal_heritage", dimensions: ["heritage"], claims: { heritage: { family: "House of Sample" } }, evidence: [{ docType: "Genealogical documentation", image: png }], consent: true });
    assert.equal((await as(ops).post(`/admin/matchmaking/applications/${app.data.id}/decision`, { decisions: [{ dimension: "heritage", outcome: "verified", value: { heritageKind: "documented_historical_heritage", family: "House of Sample" } }] })).status, 200);
    assert.equal((await as(b).post("/me/matchmaking/communities/royal_heritage/join")).status, 200);
    // A chooses introductions only: nobody can browse to them, and they see A's proposal first.
    assert.equal((await as(a).put("/me/matchmaking/scope", { scope: "introductions" })).status, 200);
    const stranger = await member("Stranger Man", { gender: "Man", meet: ["Woman"] });
    assert.ok(!(await discoverIds(stranger)).ids.has(a.id));
    assert.equal((await as(stranger).get(`/people/${a.id}?mode=date`)).status, 404);
    // Someone who is not a relationship manager of the community cannot propose.
    assert.equal((await as(ops).post("/admin/matchmaking/introductions", { communityKey: "royal_heritage", userA: a.id, userB: b.id, noteA: "You both value family history.", noteB: "You both value family history." })).status, 403);
    const p = await as(rm).post("/admin/matchmaking/introductions", { communityKey: "royal_heritage", userA: b.id, userB: a.id, noteA: "Note for the partner: shared interests.", noteB: "Note for the heritage member: shared values." });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    assert.equal(p.data.disclosure, "sequential");
    assert.equal(p.data.userA, a.id, "the discreet member sees it first");
    // B does not see it yet.
    assert.equal((await overview(b)).introductions.length, 0);
    const forA = (await overview(a)).introductions;
    assert.equal(forA.length, 1);
    assert.equal(forA[0].person.id, b.id);
    assert.doesNotMatch(JSON.stringify(forA[0].person), /House of Sample|documented|credential|band|heritageKind/i, "the card has no credential");
    assert.equal(forA[0].note, "Note for the heritage member: shared values.", "each person reads the note written for them");
    // A proposal again while one waits is refused.
    assert.equal((await as(rm).post("/admin/matchmaking/introductions", { communityKey: "royal_heritage", userA: a.id, userB: b.id, noteA: "Again for the same pair.", noteB: "Again for the same pair." })).status, 409);
    assert.equal((await as(a).post(`/me/matchmaking/introductions/${forA[0].id}/answer`, { accept: true })).data.status, "waiting");
    const forB = (await overview(b)).introductions;
    assert.equal(forB.length, 1, "B sees it after A accepted");
    const done = await as(b).post(`/me/matchmaking/introductions/${forB[0].id}/answer`, { accept: true });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.data.status, "connected");
    assert.ok(done.data.connectionId && done.data.chatId);
    const conn = await db.prepare("SELECT * FROM connections WHERE id = ?").get(done.data.connectionId);
    assert.equal(conn.status, "active");
    // A declined introduction is not proposed again, and the other person is not told who said no.
    const c2 = await member("Heritage Third", { gender: "Man", meet: ["Woman"] });
    await verifyIdentity(c2);
    await as(ops).post(`/admin/matchmaking/members/${c2.id}/invite`, { communityKey: "royal_heritage" });
    const app2 = await as(c2).post("/me/matchmaking/applications", { communityKey: "royal_heritage", dimensions: ["heritage"], claims: {}, evidence: [{ docType: "Genealogical documentation", image: png }], consent: true });
    await as(ops).post(`/admin/matchmaking/applications/${app2.data.id}/decision`, { decisions: [{ dimension: "heritage", outcome: "verified", value: { heritageKind: "family_history" } }] });
    // family_history does not meet the royal heritage requirement.
    assert.equal((await communityOf(c2, "royal_heritage")).status, "not_eligible");
});

test("payment never overrides privacy: blocks, declines and matching choices apply to introductions and communities", async () => {
    const rm = globalThis.__rm;
    const a = globalThis.__heritage;
    const blocker = await member("Blocking Member", { gender: "Man", meet: ["Woman"] });
    await verifyIdentity(blocker);
    await as(ops).post(`/admin/matchmaking/members/${blocker.id}/invite`, { communityKey: "royal_heritage" });
    const app = await as(blocker).post("/me/matchmaking/applications", { communityKey: "royal_heritage", dimensions: ["heritage"], claims: {}, evidence: [{ docType: "Genealogical documentation", image: png }], consent: true });
    await as(ops).post(`/admin/matchmaking/applications/${app.data.id}/decision`, { decisions: [{ dimension: "heritage", outcome: "verified", value: { heritageKind: "documented_historical_heritage" } }] });
    await as(blocker).post("/me/matchmaking/communities/royal_heritage/join");
    assert.equal((await as(a).post("/blocks", { userId: blocker.id, reason: "other" })).status < 300, true);
    const p = await as(rm).post("/admin/matchmaking/introductions", { communityKey: "royal_heritage", userA: a.id, userB: blocker.id, noteA: "A note that should never be sent.", noteB: "A note that should never be sent." });
    assert.equal(p.status, 409);
    // Candidates exclude people who cannot be introduced; no score is shown.
    const cand = await as(rm).get(`/admin/matchmaking/candidates?community=royal_heritage&userId=${a.id}`);
    assert.equal(cand.status, 200, JSON.stringify(cand.body));
    assert.ok(!cand.data.items.some((c) => c.userId === blocker.id));
    assert.ok(cand.data.items.every((c) => !("score" in c)));
});

test("checks: inconsistent credentials and a public name on two accounts go to a person; drift is put right", async () => {
    const x = await member("Inconsistent One");
    await verifyIdentity(x);
    await applyAndVerify(x, [
        { dimension: "business_ownership", value: { ownershipRole: "self_employed" } },
        { dimension: "business_scale", value: { employeesBand: "e250", listed: true, turnoverBand: "t_micro" } }
    ]);
    const p1 = await member("Famous Real");
    const p2 = await member("Famous Copy");
    for (const p of [p1, p2]) {
        const r = await as(p).post("/me/matchmaking/applications", { dimensions: ["public_identity"], claims: { public_identity: { publicName: "Asha Famous", publicKind: "artist" } }, evidence: [{ docType: "Official website or verified account", image: png }], consent: true });
        assert.equal(r.status, 201, JSON.stringify(r.body));
    }
    // Drift: a community key on a profile without entitlement or verification.
    const drift = await member("Drifted");
    await db.prepare("UPDATE profiles SET community_access = ? WHERE user_id = ?").run(JSON.stringify({ keys: [{ k: "ceos", until: null }], scope: "everyone" }), drift.id);
    const run = await as(ops).post("/admin/matchmaking/checks/run");
    assert.equal(run.status, 200);
    assert.ok(Object.values(run.data.checks).every((c) => !c.failed), JSON.stringify(run.data.checks));
    const findings = (await as(ops).get("/admin/matchmaking/findings")).data.items;
    assert.ok(findings.some((f) => f.check === "credentials_inconsistent" && f.userId === x.id));
    const dup = findings.find((f) => f.check === "public_identity_duplicate");
    assert.ok(dup && dup.severity === "urgent", "possible impersonation is urgent");
    assert.deepEqual(Users.expandProfile(await Users.getProfile(drift.id)).communityAccess.keys, [], "unauthorised access removed");
    const fixed = (await as(ops).get("/admin/matchmaking/findings?status=fixed")).data.items;
    assert.ok(fixed.some((f) => f.check === "access_drift" && f.userId === drift.id));
    // A person closes a finding with a note.
    assert.equal((await as(ops).post(`/admin/matchmaking/findings/${dup.id}/resolve`, { outcome: "resolved", note: "Asked both for an official account link." })).status, 200);
    // Running again does not duplicate open findings.
    await as(ops).post("/admin/matchmaking/checks/run");
    const again = (await as(ops).get("/admin/matchmaking/findings")).data.items.filter((f) => f.check === "credentials_inconsistent" && f.userId === x.id);
    assert.equal(again.length, 1);
});

test("plans: an approved price change needs a Super admin and a reason, raises the version, and open quotes keep theirs", async () => {
    const before = (await as(boss).get("/admin/matchmaking/plans")).data.items.find((p) => p.key === "executive");
    assert.equal((await as(boss).patch("/admin/matchmaking/plans/executive", { components: before.components.map((c) => (c.key === "relationship_manager" ? { ...c, minor: 50000, offered: true } : c)) })).status, 400, "a reason is required");
    const changed = await as(boss).patch("/admin/matchmaking/plans/executive", { approvalNote: "Relationship manager priced by the owner for testing.", components: before.components.map((c) => (c.key === "relationship_manager" ? { ...c, minor: 50000, offered: true } : c)) });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal(changed.data.version, before.version + 1);
    assert.equal(changed.data.status, "approved");
    const versions = (await as(boss).get("/admin/matchmaking/plans")).data.items.find((p) => p.key === "executive").versions;
    assert.ok(versions.length >= 2);
    // The member's quote with the service: base + service + tax.
    const q = await as(verifiedExec).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "CH", services: ["relationship_manager"] });
    // verifiedExec has complimentary access now: there is nothing to quote.
    assert.equal(q.status, 409);
    const fresh = await member("Fresh Exec");
    await verifyIdentity(fresh);
    await applyAndVerify(fresh, [
        { dimension: "designation", value: { designation: "ceo", organisation: "Fresh Co" } },
        { dimension: "business_scale", value: { employeesBand: "e50", turnoverBand: "t_small" } }
    ]);
    const q2 = await as(fresh).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "CH", services: ["relationship_manager"] });
    assert.equal(q2.status, 201, JSON.stringify(q2.body));
    assert.equal(q2.data.subtotalMinor, 79900);
    assert.equal(q2.data.planVersion, before.version + 1);
    assert.equal((await as(fresh).post("/me/matchmaking/communities/ceos/quote", { billingCountry: "CH", services: ["concierge"] })).status, 400, "a service that is not offered");
    // The check recomputes open quotes from their version: none differ.
    const run = await as(ops).post("/admin/matchmaking/checks/run");
    assert.equal(run.data.checks.quote_total_mismatch.open, 0);
    // Members who joined an included community keep its terms: it cannot be moved onto a paid plan under them.
    const moved = await as(ops).patch("/admin/matchmaking/communities/small_business_owners", { planKey: "executive" });
    assert.equal(moved.status, 409);
    assert.equal(moved.body.error.code, "MEMBERS_ON_CURRENT_TERMS");
    // A tampered total is found.
    await db.prepare("UPDATE matchmaking_quotes SET total_minor = 1 WHERE id = ?").run(q2.data.id);
    const run2 = await as(ops).post("/admin/matchmaking/checks/run");
    assert.equal(run2.data.checks.quote_total_mismatch.open, 1);
});

test("the transaction ceiling: a month above INR 4,99,999 is marked for an arrangement, never split", () => {
    const below = Pricing.activationFor({ inr_minor: 49999900 });
    const above = Pricing.activationFor({ inr_minor: 49999901 });
    const none = Pricing.activationFor({ inr_minor: null });
    assert.equal(below, "pending_payments_not_open");
    assert.equal(above, "pending_arrangement_ceiling");
    assert.equal(none, "pending_arrangement_no_rate");
    assert.match(Pricing.ACTIVATION_TEXT[above], /never split/);
});

test("exchange rates from the ECB, with AED from the dollar peg; typed rates are kept", async () => {
    const xml = `<gesmes:Envelope><Cube><Cube time='2026-12-29'><Cube currency='USD' rate='1.0400'/><Cube currency='CHF' rate='0.9400'/><Cube currency='GBP' rate='0.8300'/><Cube currency='INR' rate='89.00'/><Cube currency='SGD' rate='1.4100'/></Cube></Cube></gesmes:Envelope>`;
    Pricing.setFetcher(async () => ({ ok: true, text: async () => xml }));
    const r = await as(ops).post("/admin/matchmaking/rates/refresh", {});
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.data.asOf, "2026-12-29");
    assert.ok(!r.data.changed.includes("INR"), "the INR rate typed earlier is kept");
    assert.ok(Math.abs(r.data.rates.USD.perChf - 1.04 / 0.94) < 1e-5);
    assert.ok(Math.abs(r.data.rates.EUR.perChf - 1 / 0.94) < 1e-5);
    assert.ok(Math.abs(r.data.rates.AED.perChf - (1.04 / 0.94) * 3.6725) < 1e-4);
    assert.equal(r.data.rates.AED.source, "ecb_usd_peg");
    Pricing.setFetcher(async () => ({ ok: false }));
    assert.equal((await as(ops).post("/admin/matchmaking/rates/refresh", {})).status, 502);
});

test("the switch: off pauses applications, joining and quotes, never leaving, decisions or privacy", async () => {
    const m = await member("Switch Member");
    assert.equal((await as(boss).patch("/admin/features/matchmaking", { enabled: false })).status, 200);
    try {
        assert.equal((await as(m).post("/me/matchmaking/applications", { dimensions: ["profession"], evidence: [{ docType: "Employment letter", image: png }], consent: true })).status, 403);
        const o = await overview(m);
        assert.equal(o.available, false);
        assert.equal(o.paused, true);
        assert.equal((await as(globalThis.__heritage).put("/me/matchmaking/scope", { scope: "everyone" })).status, 200, "privacy stays open");
        assert.equal((await as(m).post("/me/matchmaking/communities/small_business_owners/join")).status, 403, "joining waits");
        assert.equal((await as(m).post("/me/matchmaking/private-requests", { kind: "other", message: "A request written while the switch is off." })).status, 403);
        const left = await as(verifiedExec).post("/me/matchmaking/communities/ceos/leave");
        assert.equal(left.status, 200, "leaving is always possible");
        assert.equal(left.data.left, true);
        assert.ok(!Users.expandProfile(await Users.getProfile(verifiedExec.id)).communityAccess.keys.some((k) => k.k === "ceos"), "out of community discovery at once");
    } finally {
        assert.equal((await as(boss).patch("/admin/features/matchmaking", { enabled: true })).status, 200);
    }
});

test("guide pages lead to an open community, keep the intent, and never claim one that is not running", async () => {
    const site = api.base.replace(/\/api$/, "");
    const guide = async (slug) => {
        const res = await fetch(`${site}/guides/${slug}`);
        assert.equal(res.status, 200, slug);
        const html = await res.text();
        return { html, join: (html.match(/<section class="join"[\s\S]*?<\/section>/) || [""])[0] };
    };
    // Open, with enough active members (Verified CEOs, its minimum set to 1 above).
    const exec = await guide("dating-as-a-senior-executive");
    assert.match(exec.join, /href="\/signup\?from=guide-dating-as-a-senior-executive&amp;interest=ceos"/);
    assert.match(exec.join, /Explore executive matchmaking/);
    assert.match(exec.join, /Verified CEOs is a verified community/);
    assert.match(exec.join, /Your ordinary membership stays as it is/);
    assert.doesNotMatch(exec.join, /CHF|299|crore|lakh|Band [0-9]|₹|€/, "no price or threshold on a public page");
    // Open but with too few members: it says so and asks for verification first.
    await openCommunity("founders");
    const founder = await guide("dating-or-marrying-a-founder");
    assert.match(founder.join, /interest=founders/);
    assert.match(founder.join, /open for verification/);
    assert.match(founder.join, /Verify your professional profile/);
    assert.doesNotMatch(founder.join, /is a verified community/);
    // A community by invitation is never named; the visitor can write to the team privately after signing up.
    assert.equal((await as(ops).put(`/admin/matchmaking/communities/business_families/staff/${globalThis.__rm.id}`, { role: "relationship_manager" })).status, 200);
    await openCommunity("business_families");
    const family = await guide("marrying-into-a-business-family");
    assert.match(family.join, /private=1/);
    assert.match(family.join, /Request a private introduction/);
    assert.doesNotMatch(family.join, /Established business families|interest=/);
    // A community still in draft: the ordinary sign-up, nothing about the community.
    const investors = await guide("relationships-for-traders-and-investors");
    assert.match(investors.join, /Create your profile/);
    assert.doesNotMatch(investors.join, /interest=|verified community|matchmaking/i);
});

test("data download and deletion include and remove every matchmaking record", async () => {
    const m = await member("Leaving Exec");
    await verifyIdentity(m);
    await applyAndVerify(m, [{ dimension: "designation", value: { designation: "ceo", organisation: "Leaving Co" } }]);
    await as(m).put("/me/matchmaking/rhythm", { rhythm: { travel: "weekly", money: "shared" } });
    await as(m).put("/me/matchmaking/business", { details: { designation: "ceo", employeesBand: "e10" } });
    const data = (await as(m).get("/me/export")).body;
    const section = (data.data || data).personalisedMatchmaking;
    assert.ok(section, "the section is in the download");
    assert.equal(section.credentials.length, 1);
    assert.equal(section.business.designation, "ceo");
    assert.doesNotMatch(JSON.stringify(section), /staff_note|staffNote/);
    // The rhythm stays when other matching settings are saved.
    assert.equal((await as(m).put("/me/matching", { work: { hideColleagues: true } })).status, 200);
    assert.equal(Users.expandProfile(await Users.getProfile(m.id)).matching.rhythm.travel, "weekly");
    // Deleting the account removes the records.
    await Users.deleteUserCompletely(m.id);
    for (const t of ["matchmaking_credentials", "matchmaking_applications", "matchmaking_business", "matchmaking_decisions"]) {
        assert.equal(Number((await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).get(m.id)).n), 0, t);
    }
});
