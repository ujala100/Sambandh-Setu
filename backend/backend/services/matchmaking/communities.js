/**
 * Communities for specialised matchmaking (owner directive of 30 Dec 2026, sections 3, 5, 6, 11 and 15).
 *
 * A community names who it is for (its family: professional, executive, distinguished or private and
 * family), what must be verified to take part (requirements over credential dimensions,
 * services/matchmaking/credentials.js), how members meet (browsing inside the community, or introductions
 * arranged by a relationship manager), whether it is listed or by invitation, and which monthly plan it
 * belongs to (none: included in the ordinary membership). Communities start as drafts and nobody sees
 * one until it is opened.
 *
 * Whether a member is active in a community is worked out each time from three independent things, never
 * stored as a status that could go stale (section 11): their verified credentials meet the requirements;
 * the community is included in the ordinary membership, or they hold an entitlement for its plan
 * (complimentary access from a Super admin, or a paid month once payments are authorised); and they chose
 * to join and to be shown there. Verification never changes what anyone pays (section 6): a verified
 * member keeps the ordinary membership unless they accept a quote, and accepting a quote while payments
 * are off starts nothing and charges nothing (section 15).
 *
 * The communities a member is active and shown in are copied, with until when, to the profile
 * (profiles.community_access), so every matching rule reads them (services/matching.js communityRule):
 * a member who chose to be shown only inside their communities is seen by nobody else, and community
 * discovery shows only members active in that community. sync() keeps the copy right after every change,
 * and the daily checks (services/matchmaking/checks.js) put right anything that drifted.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { parseJson } = require("../../utils/helpers");
const Consents = require("../consents");
const C = require("./catalogue");
const Credentials = require("./credentials");
const Decisions = require("./decisions");
const Policy = require("./policy");

const KEY_RE = /^[a-z][a-z0-9_]{1,40}$/;
/** Who may see a member: see setScope. */
const SCOPES = ["everyone", "communities", "introductions"];

// ---------------- Seeds ----------------

let seeded = false;
/** Creates the draft communities and the executive plan once per database (kept if the team changed them). */
const ensureSeeds = async (db = getDb()) => {
    if (seeded) return;
    const marker = await db.prepare("SELECT 1 AS x FROM app_config WHERE key = 'matchmaking.seeded'").get();
    if (!marker) {
        const now = nowIso();
        for (const [i, [key, family, name, summary, requirements, opts]] of C.COMMUNITY_SEEDS.entries()) {
            await db.prepare(`INSERT INTO matchmaking_communities (key, family, name, summary, status, visibility, discovery, requirements, plan_key, seo_topics, min_members, sort, created_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, 5, ?, 'system', ?, ?) ON CONFLICT (key) DO NOTHING`)
                .run(key, family, name, summary, opts.visibility || "listed", opts.discovery || "browse", JSON.stringify(requirements), opts.plan || null, JSON.stringify(opts.topics || []), i, now, now);
        }
        for (const p of C.PLAN_SEEDS) {
            const inserted = await db.prepare(`INSERT INTO matchmaking_plans (key, name, summary, status, base_minor, components, prices_include_tax, version, approved_by, approved_at, approval_note, created_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?, 'system', ?, ?) ON CONFLICT (key) DO NOTHING`)
                .run(p.key, p.name, p.summary, p.status, p.baseMinor, JSON.stringify(p.components), p.status === "approved" ? "owner directive" : null, p.status === "approved" ? now : null, p.approvalNote || "", now, now);
            if (inserted && Number(inserted.changes) === 1) {
                await db.prepare("INSERT INTO matchmaking_plan_versions (plan_key, version, snapshot, created_by, created_at) VALUES (?, 1, ?, 'system', ?) ON CONFLICT (plan_key, version) DO NOTHING")
                    .run(p.key, JSON.stringify({ name: p.name, baseMinor: p.baseMinor, components: p.components, pricesIncludeTax: false, status: p.status }), now);
            }
        }
        await db.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES ('matchmaking.seeded', '1', 'system', ?) ON CONFLICT (key) DO NOTHING").run(now);
    }
    seeded = true;
};
const resetSeedCache = () => { seeded = false; };

// ---------------- Communities ----------------

const rowView = (r) => ({
    key: r.key, family: r.family, name: r.name, summary: r.summary, status: r.status, visibility: r.visibility, discovery: r.discovery,
    requirements: parseJson(r.requirements, []), planKey: r.plan_key || null, seoTopics: parseJson(r.seo_topics, []), minMembers: Number(r.min_members),
    sort: Number(r.sort), updatedAt: r.updated_at, updatedBy: r.updated_by
});

const all = async (db = getDb()) => {
    await ensureSeeds(db);
    return (await db.prepare("SELECT * FROM matchmaking_communities ORDER BY sort, name").all()).map(rowView);
};
const byKey = async (key, db = getDb()) => {
    await ensureSeeds(db);
    const r = await db.prepare("SELECT * FROM matchmaking_communities WHERE key = ?").get(String(key));
    return r ? rowView(r) : null;
};

/** Requirements are a list of { dimension, anyOf?: { field: [values] }, atLeast?: { field: band } }. */
const checkRequirements = (list) => {
    if (!Array.isArray(list) || list.length > 12) throw ApiError.badRequest("requirements is a list of up to 12 rules", [{ field: "requirements" }]);
    return list.map((r, i) => {
        const path = `requirements.${i}`;
        if (!r || !C.DIMENSION_KEYS.includes(r.dimension)) throw ApiError.badRequest(`Each rule names a dimension: ${C.DIMENSION_KEYS.join(", ")}`, [{ field: `${path}.dimension` }]);
        const out = { dimension: r.dimension };
        const fields = Credentials.VALUE_FIELDS[r.dimension];
        if (r.anyOf !== undefined) {
            if (!r.anyOf || typeof r.anyOf !== "object") throw ApiError.badRequest("anyOf is { field: [values] }", [{ field: `${path}.anyOf` }]);
            out.anyOf = {};
            for (const [f, values] of Object.entries(r.anyOf)) {
                if (!fields.includes(f) || !Array.isArray(values) || !values.length) throw ApiError.badRequest(`${f} cannot be asked for ${r.dimension}`, [{ field: `${path}.anyOf.${f}` }]);
                for (const v of values) Credentials.checkValue(r.dimension, { [f]: v });
                out.anyOf[f] = values;
            }
        }
        if (r.atLeast !== undefined) {
            if (!r.atLeast || typeof r.atLeast !== "object") throw ApiError.badRequest("atLeast is { field: band }", [{ field: `${path}.atLeast` }]);
            out.atLeast = {};
            for (const [f, band] of Object.entries(r.atLeast)) {
                if (!fields.includes(f) || C.bandIndex(f, band) < 0) throw ApiError.badRequest(`${f} at least ${band} cannot be asked for ${r.dimension}`, [{ field: `${path}.atLeast.${f}` }]);
                out.atLeast[f] = band;
            }
        }
        return out;
    });
};

/**
 * Does one credential meet one rule? anyOf: every named field holds one of the values; atLeast: any one of
 * the named bands is at or above its minimum (turnover or people, for example).
 */
const ruleMet = (rule, cred) => {
    if (!cred) return false;
    const v = cred.value || {};
    for (const [f, values] of Object.entries(rule.anyOf || {})) if (!values.includes(v[f])) return false;
    const mins = Object.entries(rule.atLeast || {});
    if (mins.length && !mins.some(([f, band]) => v[f] !== undefined && C.bandIndex(f, v[f]) >= C.bandIndex(f, band))) return false;
    return true;
};

/** { met, missing: [{ dimension, label, text }], until }: until is the earliest expiry among the credentials used. */
const requirementsMet = (requirements, active) => {
    const missing = [];
    let until = null;
    for (const rule of requirements) {
        const cred = active.get(rule.dimension);
        if (!ruleMet(rule, cred)) missing.push({ dimension: rule.dimension, label: C.dimensionOf(rule.dimension).label, text: C.dimensionOf(rule.dimension).text });
        else if (cred.expiresAt && (!until || cred.expiresAt < until)) until = cred.expiresAt;
    }
    return { met: missing.length === 0, missing, until };
};

/** Can this community be opened? Reasons it cannot, in words for the console. */
const openingProblems = async (c, db = getDb()) => {
    const problems = [];
    if (!c.requirements.some((r) => r.dimension === "identity")) problems.push("Every community asks for verified identity, so nobody can be impersonated.");
    if (c.planKey) {
        const plan = await db.prepare("SELECT status FROM matchmaking_plans WHERE key = ?").get(c.planKey);
        if (!plan) problems.push(`The plan ${c.planKey} does not exist.`);
        else if (plan.status !== "approved") problems.push("Its plan's price is not approved yet. Approve the plan first, or include the community in the ordinary membership.");
    }
    const financial = c.requirements.filter((r) => r.dimension === "financial_eligibility");
    if (financial.length) {
        const notes = (await Policy.load(db)).financialBands;
        const bands = C.BANDS.band.map((b) => b.key);
        const accepted = (r) => (r.anyOf?.band ? r.anyOf.band : r.atLeast?.band ? bands.slice(Math.max(0, bands.indexOf(r.atLeast.band))) : bands);
        const unset = [...new Set(financial.flatMap(accepted))].filter((b) => !String(notes[b] || "").trim());
        if (unset.length) problems.push(`What these financial bands mean is not written yet: ${unset.map((b) => C.bandLabel("band", b)).join(", ")}. A Super admin writes it in Settings first.`);
    }
    if (c.discovery === "introductions") {
        const rm = await db.prepare("SELECT COUNT(*) AS n FROM matchmaking_staff WHERE community_key = ? AND role = 'relationship_manager'").get(c.key);
        if (!Number(rm?.n)) problems.push("Introductions need at least one relationship manager for this community.");
    }
    return problems;
};

const save = async (input = {}, staffId, { creating = false } = {}) => {
    const db = getDb();
    await ensureSeeds(db);
    const key = String(input.key || "");
    if (!KEY_RE.test(key)) throw ApiError.badRequest("key is 2 to 41 lower-case letters, digits or underscores", [{ field: "key" }]);
    const existing = await byKey(key, db);
    if (creating && existing) throw ApiError.conflict("A community with this key exists");
    if (!creating && !existing) throw ApiError.notFound("Community not found");
    const base = existing || { family: "professional", name: "", summary: "", visibility: "listed", discovery: "browse", requirements: [{ dimension: "identity" }], planKey: null, seoTopics: [], minMembers: 5, sort: 100 };
    const next = { ...base };
    if (input.family !== undefined) { if (!C.FAMILY_KEYS.includes(input.family)) throw ApiError.badRequest(`family is one of: ${C.FAMILY_KEYS.join(", ")}`, [{ field: "family" }]); next.family = input.family; }
    if (input.name !== undefined) { const n = String(input.name || "").trim(); if (n.length < 2 || n.length > 80) throw ApiError.badRequest("name is 2 to 80 characters", [{ field: "name" }]); next.name = n; }
    if (input.summary !== undefined) { const s = String(input.summary || "").trim(); if (s.length > 400) throw ApiError.badRequest("summary is at most 400 characters", [{ field: "summary" }]); next.summary = s; }
    if (input.visibility !== undefined) { if (!C.VISIBILITIES.includes(input.visibility)) throw ApiError.badRequest("visibility is listed or invitation", [{ field: "visibility" }]); next.visibility = input.visibility; }
    if (input.discovery !== undefined) { if (!C.DISCOVERY.includes(input.discovery)) throw ApiError.badRequest("discovery is browse or introductions", [{ field: "discovery" }]); next.discovery = input.discovery; }
    if (input.requirements !== undefined) next.requirements = checkRequirements(input.requirements);
    if (input.planKey !== undefined) {
        if (input.planKey === null || input.planKey === "") next.planKey = null;
        else {
            const plan = await db.prepare("SELECT key FROM matchmaking_plans WHERE key = ?").get(String(input.planKey));
            if (!plan) throw ApiError.badRequest("Unknown plan", [{ field: "planKey" }]);
            next.planKey = plan.key;
        }
    }
    if (input.seoTopics !== undefined) {
        if (!Array.isArray(input.seoTopics) || input.seoTopics.length > 20 || input.seoTopics.some((t) => typeof t !== "string" || !/^t:[a-z0-9:-]{2,120}$/.test(t))) throw ApiError.badRequest("seoTopics is a list of up to 20 topic ids (t:...)", [{ field: "seoTopics" }]);
        next.seoTopics = [...new Set(input.seoTopics)];
    }
    if (input.minMembers !== undefined) { const n = Number(input.minMembers); if (!Number.isInteger(n) || n < 1 || n > 1000) throw ApiError.badRequest("minMembers is 1 to 1000", [{ field: "minMembers" }]); next.minMembers = n; }
    if (input.sort !== undefined) { const n = Number(input.sort); if (!Number.isInteger(n) || n < 0 || n > 10000) throw ApiError.badRequest("sort is 0 to 10000", [{ field: "sort" }]); next.sort = n; }
    if (!next.name) throw ApiError.badRequest("name is required", [{ field: "name" }]);
    // Members joined on the terms the community had: moving it onto a plan (or another plan) would take
    // their access away unless they pay, so it is refused while anyone is active in it (section 6).
    if (existing && (existing.planKey || null) !== (next.planKey || null) && (await activeMemberIds(key)).length) {
        throw new ApiError(409, "MEMBERS_ON_CURRENT_TERMS", "Members are active in this community on its current terms, so its plan cannot change. Create a new community for the other plan instead.");
    }
    if (existing?.status === "open") {
        const problems = await openingProblems({ ...next, key }, db);
        if (problems.length) throw ApiError.badRequest(`This change would leave an open community unable to work: ${problems.join(" ")}`);
    }
    const now = nowIso();
    if (creating) {
        await db.prepare(`INSERT INTO matchmaking_communities (key, family, name, summary, status, visibility, discovery, requirements, plan_key, seo_topics, min_members, sort, created_by, updated_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(key, next.family, next.name, next.summary, next.visibility, next.discovery, JSON.stringify(next.requirements), next.planKey, JSON.stringify(next.seoTopics), next.minMembers, next.sort, staffId || null, staffId || null, now, now);
    } else {
        await db.prepare(`UPDATE matchmaking_communities SET family = ?, name = ?, summary = ?, visibility = ?, discovery = ?, requirements = ?, plan_key = ?, seo_topics = ?, min_members = ?, sort = ?, updated_by = ?, updated_at = ? WHERE key = ?`)
            .run(next.family, next.name, next.summary, next.visibility, next.discovery, JSON.stringify(next.requirements), next.planKey, JSON.stringify(next.seoTopics), next.minMembers, next.sort, staffId || null, now, key);
    }
    await Policy.bump(staffId, `community ${key} ${creating ? "created" : "changed"}`, db);
    if (!creating) await syncCommunity(key);
    return byKey(key, db);
};

/** Open, pause or close a community. Opening checks that it can work (identity required, an approved plan, a relationship manager for introductions). */
const setStatus = async (key, status, staffId) => {
    if (!C.STATUSES.includes(status)) throw ApiError.badRequest(`status is one of: ${C.STATUSES.join(", ")}`, [{ field: "status" }]);
    const db = getDb();
    const c = await byKey(key, db);
    if (!c) throw ApiError.notFound("Community not found");
    if (status === "open") {
        const problems = await openingProblems(c, db);
        if (problems.length) throw new ApiError(409, "COMMUNITY_NOT_READY", problems.join(" "));
    }
    await db.prepare("UPDATE matchmaking_communities SET status = ?, updated_by = ?, updated_at = ? WHERE key = ?").run(status, staffId || null, nowIso(), c.key);
    await Policy.bump(staffId, `community ${c.key} ${status}`, db);
    await syncCommunity(c.key);
    return byKey(c.key, db);
};

// ---------------- Entitlements ----------------

const entitlementCovers = (e, c, now) => !e.revoked_at && Date.parse(e.starts_at) <= now && (!e.ends_at || Date.parse(e.ends_at) > now)
    && (e.community_key ? e.community_key === c.key : Boolean(c.planKey) && e.plan_key === c.planKey);

/**
 * Complimentary access for a member to a community (Super admin only, section 15). It never skips
 * verification: the member's credentials must already meet the community's requirements.
 */
const grantComplimentary = async (userId, key, { until = null, note = "" } = {}, staffId) => {
    const db = getDb();
    const c = await byKey(key, db);
    if (!c) throw ApiError.notFound("Community not found");
    const user = await db.prepare("SELECT id, status FROM users WHERE id = ?").get(String(userId));
    if (!user || user.status !== "active") throw ApiError.notFound("Member not found");
    const active = await Credentials.activeFor(user.id);
    const check = requirementsMet(c.requirements, active);
    if (!check.met) throw new ApiError(409, "VERIFICATION_REQUIRED", `Complimentary access does not replace verification. Still to verify: ${check.missing.map((m) => m.label).join(", ")}.`);
    let ends = null;
    if (until) {
        const t = Date.parse(until);
        if (Number.isNaN(t) || t <= Date.now()) throw ApiError.badRequest("until is a date in the future", [{ field: "until" }]);
        ends = new Date(t).toISOString();
    }
    const text = String(note || "").trim().slice(0, 300);
    const id = generateId();
    const now = nowIso();
    await db.prepare(`INSERT INTO matchmaking_entitlements (id, user_id, plan_key, community_key, source, starts_at, ends_at, granted_by, note, created_at)
        VALUES (?, ?, ?, ?, 'complimentary', ?, ?, ?, ?, ?)`).run(id, user.id, c.planKey, c.key, now, ends, staffId || null, text, now);
    await Decisions.record({ userId: user.id, kind: "complimentary", refId: id, outcome: "granted", explanation: `Complimentary access to ${c.name}${ends ? ` until ${ends.slice(0, 10)}` : ""}. Nothing is charged for it.`, evidence: { community: c.key, note: text }, decidedBy: staffId });
    await sync(user.id);
    return { id, communityKey: c.key, endsAt: ends };
};

const revokeEntitlement = async (entitlementId, staffId) => {
    const db = getDb();
    const e = await db.prepare("SELECT * FROM matchmaking_entitlements WHERE id = ?").get(String(entitlementId));
    if (!e || e.revoked_at) throw ApiError.notFound("Access not found");
    await db.prepare("UPDATE matchmaking_entitlements SET revoked_at = ?, revoked_by = ? WHERE id = ?").run(nowIso(), staffId || null, e.id);
    await Decisions.record({ userId: e.user_id, kind: "complimentary", refId: e.id, outcome: "ended", explanation: "Complimentary access ended.", evidence: { community: e.community_key, plan: e.plan_key }, decidedBy: staffId });
    await sync(e.user_id);
    return { id: e.id, revoked: true };
};

// ---------------- One member ----------------

/** Everything needed to work out a member's status in every community, loaded once. */
const stateFor = async (userId, db = getDb()) => {
    const id = String(userId);
    const [active, rows, entitlements, quotes, apps] = await Promise.all([
        Credentials.activeFor(id, { db }),
        db.prepare("SELECT * FROM matchmaking_members WHERE user_id = ?").all(id),
        db.prepare("SELECT * FROM matchmaking_entitlements WHERE user_id = ? AND revoked_at IS NULL").all(id),
        db.prepare("SELECT id, plan_key, status, activation, valid_until, created_at FROM matchmaking_quotes WHERE user_id = ? ORDER BY created_at DESC").all(id),
        db.prepare("SELECT id, community_key, dimensions, status FROM matchmaking_applications WHERE user_id = ? AND status IN ('in_review', 'needs_info')").all(id)
    ]);
    const rejected = new Set((await db.prepare("SELECT dimension FROM matchmaking_credentials WHERE user_id = ? AND status = 'rejected'").all(id)).map((r) => r.dimension));
    return { active, members: new Map(rows.map((r) => [r.community_key, r])), entitlements, quotes, apps, rejected };
};

const STATUS_TEXT = {
    not_started: "Verify the details this community asks for.",
    pending_verification: "Your verification is with a reviewer.",
    needs_info: "A reviewer asked for more information.",
    not_verified: "A reviewer could not verify what this community asks for. You can send other documents, or ask for the decision to be looked at again. Your ordinary membership is unchanged.",
    not_eligible: "Your verified details do not match what this community asks for. Your ordinary membership is unchanged.",
    eligible_join: "You can join.",
    eligible_quote: "Your details are verified. Ask for your membership options to see your exact monthly price.",
    quote_ready: "Your membership options are ready.",
    accepted_pending: "You accepted your quote. Payments are not open yet, so nothing is charged and nothing has started.",
    declined: "You declined the membership options. Your ordinary membership is unchanged; you can ask again at any time.",
    active: "You are a member.",
    hidden: "You are a member and not shown to others in this community.",
    left: "You left this community. You can join again."
};

/**
 * A member's status in one community, from the loaded state. Verification comes first, then the
 * entitlement (included, complimentary or a plan), then the member's own choice to join and be shown.
 */
const statusIn = (c, st, now = Date.now()) => {
    const m = st.members.get(c.key);
    const check = requirementsMet(c.requirements, st.active);
    const covering = c.planKey ? st.entitlements.filter((e) => entitlementCovers(e, c, now)) : [];
    const entitled = !c.planKey || covering.length > 0;
    const missingDims = new Set(check.missing.map((x) => x.dimension));
    const app = st.apps.find((a) => parseJson(a.dimensions, []).some((d) => missingDims.has(d)));
    let status;
    if (!check.met) {
        if (app) status = app.status === "needs_info" ? "needs_info" : "pending_verification";
        else if ([...missingDims].some((d) => st.active.has(d))) status = "not_eligible";
        else if ([...missingDims].some((d) => st.rejected.has(d))) status = "not_verified";
        else status = "not_started";
    } else if (entitled) {
        if (m?.joined_at && !m.left_at) status = Number(m.discoverable) === 1 ? "active" : "hidden";
        else status = m?.left_at ? "left" : "eligible_join";
    } else {
        const q = st.quotes.find((x) => x.plan_key === c.planKey);
        if (q?.status === "issued" && Date.parse(q.valid_until) > now) status = "quote_ready";
        else if (q?.status === "accepted") status = "accepted_pending";
        else if (q?.status === "declined") status = "declined";
        else status = "eligible_quote";
    }
    // Until when: the earliest of the credentials' expiry and, for a plan, the latest end of the access held (none = no end).
    const accessEnd = covering.length && covering.every((e) => e.ends_at) ? covering.map((e) => e.ends_at).sort().pop() : null;
    const until = [check.until, accessEnd].filter(Boolean).sort()[0] || null;
    return { status, text: STATUS_TEXT[status], missing: check.missing, until, joined: Boolean(m?.joined_at && !m?.left_at), applicationId: app?.id || null };
};

/** Communities a member may see: open and listed, or open and they were invited, applied or joined. */
const visibleTo = (c, st) => c.status === "open" && (c.visibility === "listed" || st.members.has(c.key) || st.apps.some((a) => a.community_key === c.key));

/** The extra services an approved plan offers, with their monthly price (each, for a service counted per introduction). */
const offeredServices = (plan) => parseJson(plan.components, [])
    .filter((x) => x && x.offered && Number.isInteger(x.minor))
    .map((x) => {
        const d = C.COMPONENTS.find((k) => k.key === x.key) || { label: x.key, text: "" };
        return { key: x.key, label: d.label, text: d.text, unit: x.unit === "each" ? "each" : "month", maxQuantity: Number(x.maxQuantity) || 1, monthlyMinor: x.minor };
    });

const memberCommunity = async (c, st, plans) => {
    const s = statusIn(c, st);
    const plan = c.planKey ? plans.get(c.planKey) : null;
    return {
        key: c.key, family: c.family, familyLabel: C.FAMILIES.find((f) => f.key === c.family)?.label || "", name: c.name, summary: c.summary,
        discovery: c.discovery, confidential: c.visibility === "invitation",
        requirements: c.requirements.map((r) => ({ dimension: r.dimension, label: C.dimensionOf(r.dimension).label, text: C.dimensionOf(r.dimension).text, verified: ruleMet(r, st.active.get(r.dimension)) })),
        membership: plan ? { planKey: plan.key, name: plan.name, monthly: true, fromMinor: plan.status === "approved" ? plan.base_minor : null, currency: "CHF", services: plan.status === "approved" ? offeredServices(plan) : [] } : { included: true },
        ...s
    };
};

/**
 * Personalised matchmaking for one member: the communities they can see with their status in each, their
 * credentials, applications and decisions. `available` is false when nothing is open to them, so the app
 * can leave the entry out instead of showing an empty page.
 */
const overviewFor = async (user) => {
    const db = getDb();
    const st = await stateFor(user.id, db);
    const communities = (await all(db)).filter((c) => visibleTo(c, st));
    const plans = new Map((await db.prepare("SELECT * FROM matchmaking_plans").all()).map((p) => [p.key, p]));
    const items = [];
    for (const c of communities) items.push(await memberCommunity(c, st, plans));
    const invitationOpen = Boolean(await db.prepare("SELECT 1 AS x FROM matchmaking_communities WHERE status = 'open' AND visibility = 'invitation'").get());
    const profile = await db.prepare("SELECT community_access FROM profiles WHERE user_id = ?").get(user.id);
    const access = parseJson(profile?.community_access, {});
    return {
        available: items.length > 0 || invitationOpen || st.apps.length > 0,
        communities: items,
        privateRequests: invitationOpen,
        scope: SCOPES.includes(access.scope) ? access.scope : "everyone",
        credentials: await Credentials.forMember(user.id),
        applications: await Credentials.applicationsFor(user.id),
        decisions: await Decisions.forMember(user.id)
    };
};

const memberRow = async (db, userId, key) => db.prepare("SELECT * FROM matchmaking_members WHERE user_id = ? AND community_key = ?").get(String(userId), key);

const upsertMember = async (db, userId, key, patch) => {
    const now = nowIso();
    const row = await memberRow(db, userId, key);
    if (!row) {
        await db.prepare(`INSERT INTO matchmaking_members (id, user_id, community_key, source, interested_at, joined_at, left_at, declined_at, discoverable, invited_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, community_key) DO NOTHING`)
            .run(generateId(), String(userId), key, patch.source || "member", patch.interested_at || now, patch.joined_at || null, patch.left_at || null, patch.declined_at || null,
                patch.discoverable === undefined ? 1 : patch.discoverable, patch.invited_by || null, now, now);
        return memberRow(db, userId, key);
    }
    const fields = Object.keys(patch).filter((k) => ["joined_at", "left_at", "declined_at", "discoverable", "manager_id", "interested_at"].includes(k));
    if (fields.length) {
        await db.prepare(`UPDATE matchmaking_members SET ${fields.map((f) => `${f} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).run(...fields.map((f) => patch[f]), now, row.id);
    }
    return memberRow(db, userId, key);
};

/** A community the member may see (by key), or 404, so unlisted communities are never revealed. */
const visibleCommunity = async (user, key, db = getDb()) => {
    const c = await byKey(key, db);
    if (!c) throw ApiError.notFound("Community not found");
    const st = await stateFor(user.id, db);
    if (!visibleTo(c, st)) throw ApiError.notFound("Community not found");
    return { c, st };
};

/** The member shows interest (from the app, or from a guide's sign-up link): nothing changes but a note of the interest. */
const interest = async (user, key, source = "member") => {
    const db = getDb();
    const c = await byKey(key, db);
    if (!c || c.status !== "open" || c.visibility !== "listed") return null;
    await upsertMember(db, user.id, c.key, { source: source === "seo" ? "seo" : "member", left_at: null });
    return c.key;
};

/** Join a community the member is verified and entitled for; joining shows them to its active members (consent recorded). */
const join = async (user, key) => {
    const db = getDb();
    const { c, st } = await visibleCommunity(user, key, db);
    const s = statusIn(c, st);
    if (s.status === "active" || s.status === "hidden") throw ApiError.conflict("You are already a member of this community");
    if (!["eligible_join", "left"].includes(s.status)) throw new ApiError(409, "NOT_ELIGIBLE_YET", s.text);
    await upsertMember(db, user.id, c.key, { joined_at: nowIso(), left_at: null, discoverable: 1 });
    await Consents.record(user.id, "community_discovery", { refId: c.key, details: { community: c.key, shown: true } });
    await sync(user.id);
    return (await overviewFor(user)).communities.find((x) => x.key === c.key);
};

const leave = async (user, key) => {
    const db = getDb();
    const { c } = await visibleCommunity(user, key, db);
    const row = await memberRow(db, user.id, c.key);
    if (!row || !row.joined_at || row.left_at) throw ApiError.conflict("You are not a member of this community");
    await upsertMember(db, user.id, c.key, { left_at: nowIso(), discoverable: 0 });
    await Consents.record(user.id, "community_discovery", { granted: false, refId: c.key, details: { community: c.key, action: "leave" } });
    await sync(user.id, { left: [c.key] });
    return { left: true };
};

/** Shown to the community's other members, or not (the member stays a member). */
const setShown = async (user, key, shown) => {
    if (typeof shown !== "boolean") throw ApiError.badRequest("shown is true or false", [{ field: "shown" }]);
    const db = getDb();
    const { c } = await visibleCommunity(user, key, db);
    const row = await memberRow(db, user.id, c.key);
    if (!row || !row.joined_at || row.left_at) throw ApiError.conflict("You are not a member of this community");
    await upsertMember(db, user.id, c.key, { discoverable: shown ? 1 : 0 });
    await Consents.record(user.id, "community_discovery", { granted: shown, refId: c.key, details: { community: c.key, shown } });
    await sync(user.id, { left: shown ? [] : [c.key] });
    return { shown };
};

/**
 * Who may see the member (services/matching.js communityRule, both ways): "everyone" (ordinary discovery
 * as well as their communities), "communities" (only members active in a community they share) or
 * "introductions" (nobody by browsing; only introductions a relationship manager arranges and both accept).
 * Privacy choices are free and never depend on a plan. A member must be shown in a community first;
 * when their last community ends the choice stays, so nobody sees them until they change it.
 */
const setScope = async (user, scope) => {
    if (!SCOPES.includes(scope)) throw ApiError.badRequest(`scope is one of: ${SCOPES.join(", ")}`, [{ field: "scope" }]);
    const db = getDb();
    const row = await db.prepare("SELECT community_access FROM profiles WHERE user_id = ?").get(user.id);
    if (!row) throw ApiError.notFound();
    const access = parseJson(row.community_access, {});
    if (scope !== "everyone" && !(access.keys || []).some((x) => !x.until || Date.parse(x.until) > Date.now())) {
        throw new ApiError(409, "NO_ACTIVE_COMMUNITY", "You are not shown in any community yet, so nobody would see you. To be seen by nobody for a while, use Hide profile temporarily in Settings instead.");
    }
    await db.prepare("UPDATE profiles SET community_access = ? WHERE user_id = ?").run(JSON.stringify({ keys: access.keys || [], scope }), user.id);
    return { scope };
};

/**
 * Recomputes the communities a member is active and shown in, writes them to the profile and records a
 * decision for each one that starts or stops (other than one the member left or hid themselves).
 */
const sync = async (userId, { left = [] } = {}) => {
    const db = getDb();
    const id = String(userId);
    const profile = await db.prepare("SELECT community_access FROM profiles WHERE user_id = ?").get(id);
    if (!profile) return null;
    const before = parseJson(profile.community_access, {});
    const st = await stateFor(id, db);
    const communities = await all(db);
    const keys = [];
    for (const c of communities) {
        if (c.status !== "open") continue;
        const s = statusIn(c, st);
        if (s.status === "active") keys.push({ k: c.key, until: s.until });
    }
    const next = { keys, scope: SCOPES.includes(before.scope) ? before.scope : "everyone" };
    const was = new Set((before.keys || []).map((x) => x.k));
    const now = new Set(keys.map((x) => x.k));
    const changed = JSON.stringify(before.keys || []) !== JSON.stringify(keys) || (before.scope || "everyone") !== next.scope;
    if (changed) await db.prepare("UPDATE profiles SET community_access = ? WHERE user_id = ?").run(JSON.stringify(next), id);
    const names = new Map(communities.map((c) => [c.key, c]));
    for (const k of now) if (!was.has(k)) {
        await Decisions.record({ userId: id, kind: "community", refId: k, outcome: "active", explanation: `You are shown to the other members of ${names.get(k)?.name || k}.`, evidence: { community: k } }, db);
    }
    for (const k of was) if (!now.has(k) && !left.includes(k)) {
        const c = names.get(k);
        const why = !c || c.status !== "open" ? "the community is not open at the moment" : statusIn(c, st).missing.length ? `a verification it needs is no longer valid (${statusIn(c, st).missing.map((m) => m.label.toLowerCase()).join(", ")})` : "your access to it ended";
        await Decisions.record({ userId: id, kind: "community", refId: k, outcome: "paused", explanation: `You are no longer shown in ${c?.name || k}: ${why}. Your ordinary membership is unchanged.`, evidence: { community: k } }, db);
    }
    return next;
};

/** Re-evaluates every member who has anything to do with a community (after its rules or status change). */
const syncCommunity = async (key) => {
    const db = getDb();
    const rows = await db.prepare(`SELECT DISTINCT user_id FROM matchmaking_members WHERE community_key = ?
        UNION SELECT DISTINCT user_id FROM matchmaking_entitlements WHERE community_key = ? AND revoked_at IS NULL
        UNION SELECT user_id FROM profiles WHERE community_access LIKE ?`).all(key, key, `%"k":"${key}"%`);
    for (const r of rows) await sync(r.user_id);
    return rows.length;
};

/** Members active in a community now (from profiles), for discovery and the minimum-members rule. */
const activeMemberIds = async (key, now = Date.now()) => {
    const rows = await getDb().prepare("SELECT user_id, community_access FROM profiles WHERE community_access LIKE ?").all(`%"k":"${key}"%`);
    return rows.filter((r) => (parseJson(r.community_access, {}).keys || []).some((x) => x.k === key && (!x.until || Date.parse(x.until) > now))).map((r) => r.user_id);
};

/** Is this member active (and shown) in `key` right now, from their profile copy? */
const activeIn = (communityAccess, key, now = Date.now()) => (communityAccess?.keys || []).some((x) => x.k === key && (!x.until || Date.parse(x.until) > now));

/**
 * The community a guide page leads to (section 14): the open community that shares most of the page's
 * topics. `ready` says whether enough members are active for its discovery to show anyone, so a page
 * never claims a community is running when it is not. Null when no community fits or none is open.
 */
const journeyForTopics = async (topics = []) => {
    if (!Array.isArray(topics) || !topics.length) return null;
    const wanted = new Set(topics);
    // The open community that shares most of the page's topics; on a tie, the one listed first (sort is stable).
    const overlap = (x) => x.seoTopics.filter((t) => wanted.has(t)).length;
    const c = (await all()).filter((x) => x.status === "open" && overlap(x) > 0).sort((x, y) => overlap(y) - overlap(x))[0];
    if (!c) return null;
    const min = Math.max((await Policy.load()).minCommunityMembers, c.minMembers);
    const ready = c.discovery === "introductions" ? Boolean(await getDb().prepare("SELECT 1 AS x FROM matchmaking_staff WHERE community_key = ? AND role = 'relationship_manager'").get(c.key))
        : (await activeMemberIds(c.key)).length >= min;
    return { key: c.key, name: c.name, summary: c.summary, family: c.family, invitation: c.visibility === "invitation", ready };
};

/** Staff view of one member: status in every community, entitlements and their membership rows. */
const memberDetail = async (userId) => {
    const db = getDb();
    const st = await stateFor(userId, db);
    const communities = await all(db);
    const profile = await db.prepare("SELECT community_access FROM profiles WHERE user_id = ?").get(String(userId));
    return {
        communities: communities.map((c) => ({ key: c.key, name: c.name, status: c.status, ...statusIn(c, st) })).filter((c) => c.status !== "not_started" || st.members.has(c.key)),
        entitlements: st.entitlements.map((e) => ({ id: e.id, planKey: e.plan_key, communityKey: e.community_key, source: e.source, startsAt: e.starts_at, endsAt: e.ends_at, note: e.note, grantedBy: e.granted_by })),
        access: parseJson(profile?.community_access, {}),
        credentials: await Credentials.staffList(userId)
    };
};

/** Staff can invite a member to an invitation community (they then see it and can apply). */
const invite = async (userId, key, staffId) => {
    const db = getDb();
    const c = await byKey(key, db);
    if (!c) throw ApiError.notFound("Community not found");
    const user = await db.prepare("SELECT id FROM users WHERE id = ? AND status = 'active'").get(String(userId));
    if (!user) throw ApiError.notFound("Member not found");
    await upsertMember(db, user.id, c.key, { source: "invitation", invited_by: staffId || null });
    await db.prepare("UPDATE matchmaking_members SET invited_by = COALESCE(invited_by, ?), updated_at = ? WHERE user_id = ? AND community_key = ?").run(staffId || null, nowIso(), user.id, c.key);
    await Decisions.record({ userId: user.id, kind: "community", refId: c.key, outcome: "invited", explanation: `You were invited to ${c.name}. You can see it in Personalised matchmaking and apply when you wish.`, evidence: { community: c.key }, decidedBy: staffId });
    return { invited: true };
};

module.exports = {
    ensureSeeds, resetSeedCache, all, byKey, save, setStatus, checkRequirements, ruleMet, requirementsMet, openingProblems,
    grantComplimentary, revokeEntitlement, stateFor, statusIn, overviewFor, visibleCommunity, interest, join, leave, setShown, setScope,
    sync, syncCommunity, activeMemberIds, activeIn, memberDetail, invite, entitlementCovers, journeyForTopics, STATUS_TEXT, SCOPES
};
