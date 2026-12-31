/**
 * Personalised matchmaking (services/matchmaking/*): the member's page and the team console's
 * Matchmaking & membership section (owner directive of 30 Dec 2026).
 *
 * Members: GET /me/matchmaking is always open, so a member can see their decisions, withdraw what they
 * sent, leave a community and change who sees them whatever the switch. New applications, joining,
 * quotes and introductions need the "matchmaking" switch (services/features.js). Nothing here takes
 * money: accepting a quote records the member's acceptance and charges nothing (pricing.js).
 *
 * Team console: matchmaking.review (applications, credentials, appeals, checks), matchmaking.manage
 * (communities, plan proposals, rates, quotes, staff, the report), matchmaking.introduce (introductions
 * in the communities a person manages). Approving prices, taxes and complimentary access are for a
 * Super admin only. Every change is in the audit log.
 */
const { getDb, generateId, nowIso } = require("../db");
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Features = require("../services/features");
const Commerce = require("../services/commerce");
const Users = require("../models/users");
const C = require("../services/matchmaking/catalogue");
const Credentials = require("../services/matchmaking/credentials");
const Communities = require("../services/matchmaking/communities");
const Pricing = require("../services/matchmaking/pricing");
const Introductions = require("../services/matchmaking/introductions");
const Decisions = require("../services/matchmaking/decisions");
const Checks = require("../services/matchmaking/checks");
const Business = require("../services/matchmaking/business");
const Rhythm = require("../services/matchmaking/rhythm");
const Policy = require("../services/matchmaking/policy");
const PrivateRequests = require("../services/matchmaking/privateRequests");
const { classify } = require("../services/matchmaking/classification");
const { notify } = require("../services/notify");
const Retention = require("../services/retention");

const KEY_RE = /^[a-z][a-z0-9_]{1,40}$/;
const keyParam = (v) => {
    if (typeof v !== "string" || !KEY_RE.test(v)) throw ApiError.notFound("Community not found");
    return v;
};
const audit = (req, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), req.staff?.id || null, action, refId === undefined || refId === null ? null : String(refId), String(note).slice(0, 300), nowIso());
const isSuper = (req) => req.staff?.role === "super_admin";
const superOnly = (req, what) => {
    if (!isSuper(req)) throw new ApiError(403, "SUPER_ADMIN_ONLY", `Only a Super admin can ${what}.`);
};
const switchOn = async (req) => {
    if (!(await Features.isEnabled("matchmaking", req.user))) throw new ApiError(403, "FEATURE_DISABLED", "Personalised matchmaking is paused at the moment. Your decisions and settings are kept.");
};

// ---------------- Member ----------------

/**
 * What the forms need: dimensions with their questions and documents, choices, bands, countries,
 * currencies. Members are not asked the fields a reviewer sets from the evidence (FIELD_LABELS staffOnly).
 */
const field = (f) => ({ field: f, type: Credentials.FIELDS[f]?.type || "bool", label: C.FIELD_LABELS[f]?.label || f, ...(C.FIELD_LABELS[f]?.staffOnly ? { staffOnly: true } : {}) });
const catalogue = ({ staff = false } = {}) => ({
    dimensions: C.DIMENSIONS.map((d) => ({ key: d.key, label: d.label, text: d.text, claim: d.claim.map(field).filter((f) => staff || !f.staffOnly), evidence: Credentials.evidenceTypes([d.key]) })),
    choices: Object.fromEntries(Object.entries(C.CHOICES).map(([k, list]) => [k, list.map(([key, label]) => ({ key, label }))])),
    bands: Object.fromEntries(Object.entries(C.BANDS).map(([k, list]) => [k, list.map((b) => ({ key: b.key, label: b.label }))])),
    countries: C.COUNTRIES.map(([key, label]) => ({ key, label })),
    currencies: C.CURRENCIES,
    rhythm: Rhythm.catalogue(),
    businessFields: Business.FIELDS.map(field)
});

const ORDINARY = "Your ordinary membership continues as it is while anything here is reviewed, and verifying something never changes what you pay. Nothing here is charged: payments for these plans are not open.";

/** GET /me/matchmaking */
const overview = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const on = await Features.isEnabled("matchmaking", req.user);
    const base = await Communities.overviewFor(req.user);
    const profile = Users.expandProfile(await Users.getProfile(req.user.id));
    const [business, quotes, introductions, privateRequests] = await Promise.all([Business.get(req.user.id), Pricing.quotesFor(req.user.id), Introductions.forMember(req.user), PrivateRequests.forMember(req.user.id)]);
    H.ok(res, {
        ...base, available: on && base.available, paused: !on, ordinary: ORDINARY,
        business, quotes, introductions, privateRequests, privateRequestKinds: PrivateRequests.KINDS.map(([key, label]) => ({ key, label })),
        rhythm: Rhythm.of(profile), options: catalogue(),
        // Days after which documents nobody has decided on are deleted (services/retention.js).
        retentionDays: Retention.verificationRetentionDays(),
        payments: { open: false, text: "Payments for these plans are not open. Nothing is charged." }
    });
};

/** GET /me/matchmaking/mine: the open communities the member is active in, for the choice in Discover. */
const mine = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const access = Users.expandProfile(await Users.getProfile(req.user.id))?.communityAccess || {};
    const communities = [];
    if (await Features.isEnabled("matchmaking", req.user)) {
        for (const k of Array.isArray(access.keys) ? access.keys : []) {
            if (!Communities.activeIn(access, k.k)) continue;
            const c = await Communities.byKey(k.k);
            if (c && c.status === "open") communities.push({ key: c.key, name: c.name, discovery: c.discovery });
        }
    }
    H.ok(res, { communities, scope: Communities.SCOPES.includes(access.scope) ? access.scope : "everyone" });
};

/** PUT /me/matchmaking/business { details } and DELETE: the member's own description (never shown to others). */
const saveBusiness = async (req, res) => H.ok(res, await Business.save(req.user.id, req.body?.details ?? req.body ?? {}));
const removeBusiness = async (req, res) => H.ok(res, await Business.remove(req.user.id));

/** PUT /me/matchmaking/rhythm { rhythm } */
const saveRhythm = async (req, res) => {
    const rhythm = Rhythm.check(req.body?.rhythm === undefined ? {} : req.body.rhythm);
    const profile = Users.expandProfile(await Users.getProfile(req.user.id));
    if (!profile) throw ApiError.notFound();
    const matching = { ...(profile.matching && typeof profile.matching === "object" ? profile.matching : {}), rhythm };
    await Users.updateProfile(req.user.id, { matching });
    H.ok(res, { rhythm });
};

const communityAllowed = (user) => async (key) => {
    try {
        await Communities.visibleCommunity(user, key);
        return true;
    } catch {
        return false;
    }
};

/** POST /me/matchmaking/applications { communityKey?, dimensions, claims, evidence: [{ docType, image }], consent } */
const apply = async (req, res) => {
    await switchOn(req);
    const app = await Credentials.submit(req.user, req.body || {}, { communityAllowed: communityAllowed(req.user) });
    await Communities.sync(req.user.id);
    H.ok(res, app, 201);
};

/** POST /me/matchmaking/applications/:id/information { claims?, evidence? } */
const addInformation = async (req, res) => {
    await switchOn(req);
    H.ok(res, await Credentials.addInformation(req.user, H.id(req.params.id, "id"), req.body || {}));
};

/** DELETE /me/matchmaking/applications/:id: withdraw; the documents are deleted at once. */
const withdrawApplication = async (req, res) => H.ok(res, await Credentials.withdraw(req.user, H.id(req.params.id, "id")));

/** POST /me/matchmaking/communities/:key/interest { source? } */
const interest = async (req, res) => {
    await switchOn(req);
    const key = await Communities.interest(req.user, keyParam(req.params.key), req.body?.source);
    if (!key) throw ApiError.notFound("Community not found");
    H.ok(res, { interested: key });
};

const join = async (req, res) => {
    await switchOn(req);
    H.ok(res, await Communities.join(req.user, keyParam(req.params.key)));
};
const leave = async (req, res) => H.ok(res, await Communities.leave(req.user, keyParam(req.params.key)));
const setShown = async (req, res) => H.ok(res, await Communities.setShown(req.user, keyParam(req.params.key), req.body?.shown));
const setScope = async (req, res) => H.ok(res, await Communities.setScope(req.user, req.body?.scope));

/** POST /me/matchmaking/communities/:key/quote { services, months, billingCountry } */
const requestQuote = async (req, res) => {
    await switchOn(req);
    const { c, st } = await Communities.visibleCommunity(req.user, keyParam(req.params.key));
    if (c.status !== "open") throw ApiError.notFound("Community not found");
    const s = Communities.statusIn(c, st);
    if (["not_started", "pending_verification", "needs_info", "not_verified", "not_eligible"].includes(s.status)) {
        throw new ApiError(409, "NOT_ELIGIBLE_YET", `${s.text} Membership options are shown once the details this community asks for are verified.`);
    }
    if (["active", "hidden", "eligible_join", "left"].includes(s.status)) throw ApiError.conflict("You already have access to this community; there is nothing to quote.");
    H.ok(res, await Pricing.issueQuote(req.user, c, req.body || {}), 201);
};

/** POST /me/matchmaking/quotes/:id/accept { acceptTerms, termsVersion, totalMinor } */
const acceptQuote = async (req, res) => {
    await switchOn(req);
    await Commerce.assertEligible(req.user.id);
    const stillEligible = async (q) => {
        const c = await Communities.byKey(q.community_key);
        if (!c || c.status !== "open") return false;
        const active = await Credentials.activeFor(req.user.id);
        return Communities.requirementsMet(c.requirements, active).met;
    };
    const out = await Pricing.acceptQuote(req.user, H.id(req.params.id, "id"), req.body || {}, { stillEligible });
    await Communities.sync(req.user.id);
    H.ok(res, out);
};
const declineQuote = async (req, res) => H.ok(res, await Pricing.declineQuote(req.user, H.id(req.params.id, "id")));

/** POST /me/matchmaking/introductions/:id/answer { accept } */
const answerIntroduction = async (req, res) => {
    await switchOn(req);
    H.ok(res, await Introductions.answer(req.user, H.id(req.params.id, "id"), req.body?.accept));
};

/** POST /me/matchmaking/private-requests { kind, message }: a confidential request to the team; DELETE withdraws it. */
const privateRequest = async (req, res) => {
    await switchOn(req);
    H.ok(res, await PrivateRequests.submit(req.user, req.body || {}), 201);
};
const withdrawPrivateRequest = async (req, res) => H.ok(res, await PrivateRequests.withdraw(req.user, H.id(req.params.id, "id")));

/** POST /me/matchmaking/decisions/:id/appeal { message } */
const appeal = async (req, res) => H.ok(res, await Decisions.appeal(req.user.id, H.id(req.params.id, "id"), req.body?.message), 201);

// ---------------- Team console ----------------

/** GET /admin/matchmaking: everything the section's first page shows. */
const adminOverview = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const db = getDb();
    const count = async (sql, ...args) => Number((await db.prepare(sql).get(...args))?.n || 0);
    await Communities.ensureSeeds();
    H.ok(res, {
        canApprove: isSuper(req),
        policy: await Policy.load(),
        counts: {
            applicationsWaiting: await count("SELECT COUNT(*) AS n FROM matchmaking_applications WHERE status = 'in_review'"),
            needsInfo: await count("SELECT COUNT(*) AS n FROM matchmaking_applications WHERE status = 'needs_info'"),
            appealsWaiting: await count("SELECT COUNT(*) AS n FROM matchmaking_decisions WHERE appeal_status = 'pending'"),
            findingsOpen: await count("SELECT COUNT(*) AS n FROM matchmaking_findings WHERE status = 'open'"),
            communitiesOpen: await count("SELECT COUNT(*) AS n FROM matchmaking_communities WHERE status = 'open'"),
            verifiedCredentials: await count("SELECT COUNT(*) AS n FROM matchmaking_credentials WHERE status = 'verified'"),
            introductionsWaiting: await count("SELECT COUNT(*) AS n FROM matchmaking_introductions WHERE status = 'proposed'")
        },
        checks: { last: await Checks.lastRun(), list: Checks.CHECKS },
        report: await Pricing.report(),
        switchOn: await Features.isEnabled("matchmaking", null),
        options: catalogue({ staff: true }),
        components: C.COMPONENTS,
        families: C.FAMILIES
    });
};

const adminCommunities = async (req, res) => {
    const list = await Communities.all();
    const db = getDb();
    const staff = await db.prepare("SELECT s.community_key, s.user_id, s.role, u.display_name, u.email FROM matchmaking_staff s JOIN users u ON u.id = s.user_id").all();
    const out = [];
    for (const c of list) {
        out.push({
            ...c,
            activeMembers: (await Communities.activeMemberIds(c.key)).length,
            staff: staff.filter((s) => s.community_key === c.key).map((s) => ({ userId: s.user_id, role: s.role, name: s.display_name, email: s.email })),
            openingProblems: c.status === "open" ? [] : await Communities.openingProblems(c)
        });
    }
    H.ok(res, { items: out });
};
const adminCreateCommunity = async (req, res) => {
    const c = await Communities.save(req.body || {}, req.staff?.id, { creating: true });
    await audit(req, "matchmaking_community_created", c.key);
    H.ok(res, c, 201);
};
const adminUpdateCommunity = async (req, res) => {
    const c = await Communities.save({ ...(req.body || {}), key: keyParam(req.params.key) }, req.staff?.id);
    await audit(req, "matchmaking_community_changed", c.key);
    H.ok(res, c);
};
const adminCommunityStatus = async (req, res) => {
    const c = await Communities.setStatus(keyParam(req.params.key), req.body?.status, req.staff?.id);
    await audit(req, "matchmaking_community_status", c.key, c.status);
    H.ok(res, c);
};

/** PUT/DELETE /admin/matchmaking/communities/:key/staff/:userId { role }: reviewers and relationship managers. */
const STAFF_ROLES = ["relationship_manager", "reviewer"];
const adminAddStaff = async (req, res) => {
    const key = keyParam(req.params.key);
    const c = await Communities.byKey(key);
    if (!c) throw ApiError.notFound("Community not found");
    const role = STAFF_ROLES.includes(req.body?.role) ? req.body.role : null;
    if (!role) throw ApiError.badRequest("role is relationship_manager or reviewer", [{ field: "role" }]);
    const user = await Users.findById(H.id(req.params.userId, "userId"));
    if (!user || user.status !== "active") throw ApiError.notFound("Member not found");
    const Rbac = require("../services/rbac");
    const perms = await Rbac.permissionsOf(user.role);
    const needed = role === "relationship_manager" ? "matchmaking.introduce" : "matchmaking.review";
    if (!perms.includes(needed) && !perms.includes("*")) throw new ApiError(409, "ROLE_REQUIRED", `Give this person a role with the ${needed} permission first.`);
    await getDb().prepare("INSERT INTO matchmaking_staff (community_key, user_id, role, created_by, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (community_key, user_id, role) DO NOTHING")
        .run(c.key, user.id, role, req.staff?.id || null, nowIso());
    await audit(req, "matchmaking_staff_added", c.key, `${role} ${user.id}`);
    H.ok(res, { added: true });
};
const adminRemoveStaff = async (req, res) => {
    const key = keyParam(req.params.key);
    const role = STAFF_ROLES.includes(req.query.role) ? req.query.role : null;
    if (!role) throw ApiError.badRequest("role is relationship_manager or reviewer", [{ field: "role" }]);
    await getDb().prepare("DELETE FROM matchmaking_staff WHERE community_key = ? AND user_id = ? AND role = ?").run(key, H.id(req.params.userId, "userId"), role);
    await audit(req, "matchmaking_staff_removed", key, `${role} ${req.params.userId}`);
    H.ok(res, { removed: true });
};

// Applications and credentials
const adminApplications = async (req, res) => H.ok(res, { items: await Credentials.reviewQueue({ status: req.query.status }) });
const adminApplicationDocs = async (req, res) => {
    const docs = await Credentials.applicationDocs(H.id(req.params.id, "id"));
    await audit(req, "matchmaking_documents_viewed", req.params.id);
    res.set("Cache-Control", "no-store");
    H.ok(res, docs);
};
/** GET /admin/matchmaking/applications/:id: one application with the member's context for the reviewer. */
const adminApplication = async (req, res) => {
    const id = H.id(req.params.id, "id");
    const items = await Credentials.reviewQueue({ status: "all" });
    const app = items.find((a) => a.id === id);
    if (!app) throw ApiError.notFound();
    const business = await Business.get(app.userId);
    const scale = app.claims.business_scale || {};
    const described = { ...business.details, ...(app.claims.designation || {}), ...(app.claims.business_ownership || {}), ...scale };
    H.ok(res, {
        application: app,
        classification: Object.keys(described).length ? classify(described, { verified: false }) : null,
        credentials: await Credentials.staffList(app.userId),
        valueFields: Object.fromEntries(app.dimensions.map((d) => [d, Credentials.VALUE_FIELDS[d]])),
        methods: Credentials.METHODS,
        financialBands: (await Policy.load()).financialBands
    });
};
const adminDecide = async (req, res) => {
    const out = await Credentials.decide(H.id(req.params.id, "id"), req.body || {}, req.staff?.id, { onChange: (u) => Communities.sync(u) });
    const userId = out.application ? out.application.userId : out.userId;
    await audit(req, "matchmaking_application_decided", req.params.id, req.body?.needsInfo !== undefined ? "needs_info" : (out.results || []).map((r) => `${r.dimension}:${r.outcome}`).join(","));
    if (userId) await notify(userId, { type: "matchmaking_update", refId: req.params.id, payload: { what: req.body?.needsInfo !== undefined ? "needs_info" : "credential" }, essential: true });
    H.ok(res, out);
};
const adminRevokeCredential = async (req, res) => {
    const out = await Credentials.revoke(H.id(req.params.id, "id"), req.body?.reason, req.staff?.id, { onChange: (u) => Communities.sync(u) });
    await audit(req, "matchmaking_credential_revoked", req.params.id, req.body?.reason);
    H.ok(res, out);
};
const adminCorrectCredential = async (req, res) => {
    const out = await Credentials.correct(H.id(req.params.id, "id"), req.body || {}, req.staff?.id, { onChange: (u) => Communities.sync(u) });
    await audit(req, "matchmaking_credential_corrected", req.params.id, req.body?.reason);
    H.ok(res, out);
};

/** GET /admin/matchmaking/members/:userId: status in every community, credentials, entitlements, quotes, decisions. */
const adminMember = async (req, res) => {
    const userId = H.id(req.params.userId, "userId");
    const user = await Users.findById(userId);
    if (!user) throw ApiError.notFound("Member not found");
    const profile = Users.expandProfile(await Users.getProfile(userId));
    H.ok(res, {
        member: { id: user.id, name: user.display_name, email: user.email, status: user.status },
        ...(await Communities.memberDetail(userId)),
        business: await Business.get(userId),
        rhythm: Rhythm.describe(profile),
        quotes: (await Pricing.staffQuotes()).filter((q) => q.userId === userId),
        decisions: await Decisions.list({ userId })
    });
};
/** POST /admin/matchmaking/members/:userId/complimentary { communityKey, until?, note }: Super admin only; verification first. */
const adminGrant = async (req, res) => {
    superOnly(req, "give complimentary access");
    const userId = H.id(req.params.userId, "userId");
    const out = await Communities.grantComplimentary(userId, keyParam(String(req.body?.communityKey || "")), { until: req.body?.until, note: req.body?.note }, req.staff?.id);
    await audit(req, "matchmaking_complimentary_granted", userId, `${out.communityKey}${out.endsAt ? ` until ${out.endsAt}` : ""}`);
    await notify(userId, { type: "matchmaking_update", refId: out.id, payload: { what: "complimentary" } });
    H.ok(res, out, 201);
};
const adminRevokeEntitlement = async (req, res) => {
    superOnly(req, "end complimentary access");
    const out = await Communities.revokeEntitlement(H.id(req.params.id, "id"), req.staff?.id);
    await audit(req, "matchmaking_complimentary_ended", req.params.id);
    H.ok(res, out);
};
const adminInvite = async (req, res) => {
    const userId = H.id(req.params.userId, "userId");
    const out = await Communities.invite(userId, keyParam(String(req.body?.communityKey || "")), req.staff?.id);
    await audit(req, "matchmaking_invited", userId, req.body?.communityKey);
    await notify(userId, { type: "matchmaking_update", payload: { what: "community" } });
    H.ok(res, out);
};

// Plans, rates, taxes, quotes
const adminPlans = async (req, res) => {
    const plans = await Pricing.listPlans({ staff: true });
    const out = [];
    for (const p of plans) out.push({ ...p, versions: await Pricing.planVersions(p.key) });
    H.ok(res, { items: out, canApprove: isSuper(req), rates: await Pricing.rates(), currencies: C.CURRENCIES });
};
const adminCreatePlan = async (req, res) => {
    const p = await Pricing.savePlan(req.body || {}, req.staff?.id, { creating: true, superAdmin: isSuper(req) });
    await audit(req, "matchmaking_plan_created", p.key);
    H.ok(res, p, 201);
};
const adminUpdatePlan = async (req, res) => {
    const p = await Pricing.savePlan({ ...(req.body || {}), key: keyParam(req.params.key) }, req.staff?.id, { superAdmin: isSuper(req) });
    await audit(req, "matchmaking_plan_changed", p.key, `version ${p.version}`);
    H.ok(res, p);
};
const adminPlanStatus = async (req, res) => {
    superOnly(req, "approve, retire or reopen a plan's prices");
    const p = await Pricing.setPlanStatus(keyParam(req.params.key), req.body?.status, req.body?.note, req.staff?.id);
    await audit(req, "matchmaking_plan_status", p.key, `${p.status}: ${req.body?.note || ""}`);
    H.ok(res, p);
};
const adminSetRate = async (req, res) => {
    const out = await Pricing.setRate(String(req.body?.currency || "").toUpperCase(), req.body?.perChf, req.body?.asOf, req.staff?.id);
    await audit(req, "matchmaking_rate_set", req.body?.currency, String(req.body?.perChf));
    H.ok(res, { rates: out });
};
const adminRefreshRates = async (req, res) => {
    const out = await Pricing.refreshRates(req.staff?.id, { overwriteManual: req.body?.overwriteManual === true });
    await audit(req, "matchmaking_rates_refreshed", out.asOf, out.changed.join(","));
    H.ok(res, out);
};
/** PATCH /admin/matchmaking/policy: validity, appeal window, introductions, minimum members; taxes, terms and band notes only for a Super admin. */
const adminUpdatePolicy = async (req, res) => {
    const body = req.body || {};
    if ((body.taxes !== undefined || body.termsVersion !== undefined || body.financialBands !== undefined) && !isSuper(req)) throw new ApiError(403, "SUPER_ADMIN_ONLY", "Only a Super admin can set taxes, the terms version or what the financial bands mean.");
    const policy = await Policy.update(body, req.staff?.id);
    await audit(req, "matchmaking_policy_changed", String(policy.version), Object.keys(body).join(","));
    // Quotes issued before a tax rule existed stay as they are; members ask again for a final quote.
    H.ok(res, policy);
};
const adminQuotes = async (req, res) => H.ok(res, { items: await Pricing.staffQuotes({ status: req.query.status }), report: await Pricing.report() });
const adminWithdrawQuote = async (req, res) => {
    const out = await Pricing.withdrawQuote(H.id(req.params.id, "id"), req.body?.reason, req.staff?.id);
    await audit(req, "matchmaking_quote_withdrawn", req.params.id, req.body?.reason);
    H.ok(res, out);
};
/** POST /admin/matchmaking/quotes/preview { planKey, services, months, billingCountry }: the price a configuration gives, for the team. */
const adminPreviewQuote = async (req, res) => {
    const b = req.body || {};
    const p = await Pricing.planRow(keyParam(String(b.planKey || "")));
    if (!p) throw ApiError.notFound("Plan not found");
    const plan = { ...Pricing.snapshotOf(p), key: p.key, name: p.name };
    const options = Pricing.checkOptions(plan, b.services);
    const months = b.months === undefined ? 1 : Number(b.months);
    if (!Number.isInteger(months) || months < 1 || months > 12) throw ApiError.badRequest("months is 1 to 12", [{ field: "months" }]);
    const country = String(b.billingCountry || "").toUpperCase();
    if (!C.COUNTRY_KEYS.includes(country)) throw ApiError.badRequest("Choose a billing country", [{ field: "billingCountry" }]);
    const r = Pricing.compute({ plan, options, months, country, taxes: (await Policy.load()).taxes, fx: await Pricing.rates() });
    H.ok(res, { ...r, planStatus: p.status, planVersion: Number(p.version), total: Pricing.money(r.total), activation: Pricing.activationFor({ inr_minor: r.inrMinor }) });
};

// Introductions
const staffOf = (req) => ({ id: req.staff?.id, superAdmin: isSuper(req) });
const adminIntroductions = async (req, res) => H.ok(res, { items: await Introductions.staffList({ communityKey: req.query.community }) });
const adminPropose = async (req, res) => {
    const out = await Introductions.propose(staffOf(req), req.body || {});
    await audit(req, "matchmaking_introduction_proposed", out.id, out.communityKey);
    H.ok(res, out, 201);
};
const adminWithdrawIntroduction = async (req, res) => {
    const out = await Introductions.withdraw(H.id(req.params.id, "id"), staffOf(req));
    await audit(req, "matchmaking_introduction_withdrawn", req.params.id);
    H.ok(res, out);
};
const adminCandidates = async (req, res) => {
    const key = keyParam(String(req.query.community || ""));
    const userId = H.id(req.query.userId, "userId");
    if (!isSuper(req) && !(await Introductions.isManager(key, req.staff?.id))) throw ApiError.forbidden("Only a relationship manager of this community can see its candidates");
    const profile = Users.expandProfile(await Users.getProfile(userId));
    const items = await Introductions.candidatesFor(key, userId);
    const out = [];
    for (const c of items) {
        const p = Users.expandProfile(await Users.getProfile(c.userId));
        out.push({ ...c, rhythm: Rhythm.describe(p), fits: Rhythm.reasons(profile, p) });
    }
    H.ok(res, { member: { userId, rhythm: Rhythm.describe(profile) }, items: out });
};

// Confidential requests
const adminPrivateRequests = async (req, res) => H.ok(res, { items: await PrivateRequests.staffList({ status: req.query.status }) });
const adminAnswerPrivateRequest = async (req, res) => {
    const out = await PrivateRequests.answer(H.id(req.params.id, "id"), req.body || {}, req.staff?.id);
    await audit(req, "matchmaking_private_request_answered", req.params.id);
    await notify(out.userId, { type: "matchmaking_update", refId: out.id, payload: { what: "private_request" } });
    H.ok(res, out);
};

// Decisions, appeals, checks
const adminDecisions = async (req, res) => H.ok(res, { items: await Decisions.list({ userId: req.query.userId ? H.id(req.query.userId, "userId") : undefined, appeals: req.query.appeals === "true" }) });
const adminDecideAppeal = async (req, res) => {
    const out = await Decisions.decideAppeal(H.id(req.params.id, "id"), req.body || {}, req.staff?.id);
    await audit(req, "matchmaking_appeal_decided", req.params.id, out.appeal?.status);
    if (out.userId) await notify(out.userId, { type: "matchmaking_update", refId: out.id, payload: { what: "appeal" }, essential: true });
    H.ok(res, out);
};
const adminFindings = async (req, res) => H.ok(res, { items: await Checks.list({ status: req.query.status }), last: await Checks.lastRun(), checks: Checks.CHECKS });
const adminResolveFinding = async (req, res) => {
    const out = await Checks.resolve(H.id(req.params.id, "id"), req.body || {}, req.staff?.id);
    await audit(req, "matchmaking_finding_closed", req.params.id, req.body?.outcome);
    H.ok(res, out);
};
const adminRunChecks = async (req, res) => {
    const out = await Checks.run();
    await audit(req, "matchmaking_checks_run", out.ranAt);
    H.ok(res, out);
};

module.exports = {
    overview, mine, saveBusiness, removeBusiness, saveRhythm, apply, addInformation, withdrawApplication, interest, join, leave, setShown, setScope,
    requestQuote, acceptQuote, declineQuote, answerIntroduction, appeal, privateRequest, withdrawPrivateRequest, adminPrivateRequests, adminAnswerPrivateRequest,
    adminOverview, adminCommunities, adminCreateCommunity, adminUpdateCommunity, adminCommunityStatus, adminAddStaff, adminRemoveStaff,
    adminApplications, adminApplication, adminApplicationDocs, adminDecide, adminRevokeCredential, adminCorrectCredential,
    adminMember, adminGrant, adminRevokeEntitlement, adminInvite,
    adminPlans, adminCreatePlan, adminUpdatePlan, adminPlanStatus, adminSetRate, adminRefreshRates, adminUpdatePolicy, adminQuotes, adminWithdrawQuote, adminPreviewQuote,
    adminIntroductions, adminPropose, adminWithdrawIntroduction, adminCandidates,
    adminDecisions, adminDecideAppeal, adminFindings, adminResolveFinding, adminRunChecks
};
