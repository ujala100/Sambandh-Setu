/**
 * The checks of specialised matchmaking (owner directive of 30 Dec 2026, section 12), run daily
 * (routes/cron.js) and on demand from the team console.
 *
 * Technical problems are put right by the check itself and recorded as fixed: expired credentials,
 * quotes and introductions, documents kept past the retention period, community access that no longer
 * matches the member's verification or entitlement (entitlement leakage and unauthorised access to a
 * community), quotes on a plan whose price is no longer approved, introductions whose matching rules no
 * longer fit, and exchange rates from the ECB that are out of date. What needs judgement goes to a person
 * as an open finding: credentials that contradict each other, a public identity claimed by two accounts
 * (possible impersonation), a quote whose total does not match its plan version, overlapping paid access
 * (a duplicate subscription), communities with too few members or without a relationship manager, and
 * reviews and appeals waiting too long. Nothing here decides anything about a person on its own: a
 * finding is a task for the team, and every change it makes to a member is a decision with an
 * explanation (services/matchmaking/decisions.js).
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { parseJson } = require("../../utils/helpers");
const C = require("./catalogue");
const Credentials = require("./credentials");
const Communities = require("./communities");
const Pricing = require("./pricing");
const Introductions = require("./introductions");
const Decisions = require("./decisions");
const Policy = require("./policy");

const DAY = 86400000;

const CHECKS = {
    credential_expired: "Credentials past their date are marked expired and the member's access recomputed.",
    application_retention: "Applications left undecided past the retention period: documents deleted.",
    quote_expired: "Quotes past their date are closed.",
    introduction_expired: "Introductions without both answers by their date are closed.",
    access_drift: "Community access that no longer matches verification or entitlement is corrected.",
    quote_unapproved_plan: "Open quotes on a plan whose price is no longer approved are withdrawn.",
    introduction_unsuitable: "Proposed introductions whose matching rules no longer fit are closed.",
    rates_stale: "Exchange rates older than 7 days: refreshed from the ECB, or flagged when typed by hand.",
    credentials_inconsistent: "Verified credentials that contradict each other.",
    public_identity_duplicate: "The same public name claimed or verified on more than one account.",
    quote_total_mismatch: "Quotes whose total does not match their plan version.",
    entitlement_overlap: "Paid access overlapping other access for the same plan (a possible duplicate subscription).",
    community_small: "Open communities with fewer active members than their minimum.",
    community_no_manager: "Open introduction communities without a relationship manager.",
    review_waiting: "Verification applications waiting more than 7 days.",
    appeal_waiting: "Requests for review waiting more than 7 days."
};

const fingerprint = (check, ...parts) => crypto.createHash("sha256").update([check, ...parts].join("|")).digest("hex").slice(0, 40);

/** Opens (or keeps open) a finding for a person to look at. Returns its fingerprint. */
const open = async (check, { userId = null, communityKey = null, refId = null, severity = "review", detail }, fp) => {
    const db = getDb();
    const now = nowIso();
    const existing = await db.prepare("SELECT id, status FROM matchmaking_findings WHERE fingerprint = ?").get(fp);
    if (!existing) {
        await db.prepare(`INSERT INTO matchmaking_findings (id, check_key, user_id, community_key, ref_id, severity, status, detail, fingerprint, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?) ON CONFLICT (fingerprint) DO NOTHING`).run(generateId(), check, userId, communityKey, refId, severity, String(detail).slice(0, 600), fp, now, now);
    } else if (existing.status !== "open" && existing.status !== "dismissed") {
        await db.prepare("UPDATE matchmaking_findings SET status = 'open', detail = ?, resolved_by = NULL, resolved_at = NULL, resolution = '', updated_at = ? WHERE id = ?").run(String(detail).slice(0, 600), now, existing.id);
    } else if (existing.status === "open") {
        await db.prepare("UPDATE matchmaking_findings SET detail = ?, updated_at = ? WHERE id = ?").run(String(detail).slice(0, 600), now, existing.id);
    }
    return fp;
};

/** Records something the check put right itself (shown in the console as fixed). */
const fixed = async (check, { userId = null, communityKey = null, refId = null, detail }) => {
    const now = nowIso();
    const fp = fingerprint(check, "fixed", generateId());
    await getDb().prepare(`INSERT INTO matchmaking_findings (id, check_key, user_id, community_key, ref_id, severity, status, detail, fingerprint, resolved_by, resolved_at, resolution, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'info', 'fixed', ?, ?, 'system', ?, 'Put right by the check', ?, ?)`).run(generateId(), check, userId, communityKey, refId, String(detail).slice(0, 600), fp, now, now, now);
};

/** Findings of a check that were open but not seen in this run are resolved: the condition cleared. */
const clearUnseen = async (check, seen) => {
    const db = getDb();
    const rows = await db.prepare("SELECT id, fingerprint FROM matchmaking_findings WHERE check_key = ? AND status = 'open'").all(check);
    let cleared = 0;
    for (const r of rows) {
        if (seen.has(r.fingerprint)) continue;
        await db.prepare("UPDATE matchmaking_findings SET status = 'resolved', resolved_by = 'system', resolved_at = ?, resolution = 'The condition cleared', updated_at = ? WHERE id = ?").run(nowIso(), nowIso(), r.id);
        cleared += 1;
    }
    return cleared;
};

// ---------------- The checks ----------------

const credentialExpired = async (now) => {
    const users = await Credentials.expireDue({ now });
    for (const u of users) await Communities.sync(u);
    return { fixed: users.length };
};

const applicationRetention = async (now) => ({ fixed: await Credentials.expireStaleApplications({ now: now.getTime() }) });
const quoteExpired = async (now) => ({ fixed: await Pricing.expireQuotes({ now }) });
const introductionExpired = async (now) => ({ fixed: await Introductions.expireDue({ now }) });

/** Every member whose stored community access differs from what their verification and entitlements give now. */
const accessDrift = async () => {
    const db = getDb();
    const rows = await db.prepare("SELECT user_id, community_access FROM profiles WHERE community_access LIKE '%\"k\":%'").all();
    const memberRows = await db.prepare("SELECT DISTINCT user_id FROM matchmaking_members WHERE joined_at IS NOT NULL AND left_at IS NULL").all();
    const ids = [...new Set([...rows.map((r) => r.user_id), ...memberRows.map((r) => r.user_id)])];
    let n = 0;
    for (const id of ids) {
        const before = parseJson((rows.find((r) => r.user_id === id) || {}).community_access, {});
        const after = await Communities.sync(id);
        const was = (before.keys || []).map((x) => `${x.k}:${x.until || ""}`).sort().join(",");
        const now = (after?.keys || []).map((x) => `${x.k}:${x.until || ""}`).sort().join(",");
        if (was !== now) {
            n += 1;
            await fixed("access_drift", { userId: id, detail: `Community access corrected from [${was || "none"}] to [${now || "none"}].` });
        }
    }
    return { fixed: n };
};

const quoteUnapprovedPlan = async () => {
    const db = getDb();
    const rows = await db.prepare(`SELECT q.id FROM matchmaking_quotes q JOIN matchmaking_plans p ON p.key = q.plan_key
        WHERE q.status = 'issued' AND p.status <> 'approved'`).all();
    for (const r of rows) {
        await Pricing.withdrawQuote(r.id, "the price of this plan is being reviewed. You can ask for your options again later.", "system");
        await fixed("quote_unapproved_plan", { refId: r.id, detail: "Quote withdrawn: its plan is no longer approved." });
    }
    return { fixed: rows.length };
};

const introductionUnsuitable = async () => {
    const db = getDb();
    const rows = await db.prepare("SELECT * FROM matchmaking_introductions WHERE status = 'proposed'").all();
    let n = 0;
    for (const r of rows) {
        const community = await Communities.byKey(r.community_key);
        // The pair rules as when it was proposed, except that the introduction itself now exists.
        const problem = !community || community.status !== "open" ? "The community is not open." : await pairProblemIgnoringSelf(community, r);
        if (!problem) continue;
        await db.prepare("UPDATE matchmaking_introductions SET status = 'lapsed', updated_at = ? WHERE id = ? AND status = 'proposed'").run(nowIso(), r.id);
        await db.prepare("DELETE FROM notifications WHERE type = 'matchmaking_update' AND ref_id = ?").run(r.id);
        await fixed("introduction_unsuitable", { communityKey: r.community_key, refId: r.id, detail: `Introduction closed: ${problem}` });
        n += 1;
    }
    return { fixed: n };
};

const pairProblemIgnoringSelf = (community, intro) => Introductions.checkPair(community, intro.user_a, intro.user_b, { ignoreId: intro.id });

const ratesStale = async (now) => {
    const rates = await Pricing.rates();
    const stale = Object.entries(rates).filter(([cur, r]) => cur !== "CHF" && r.asOf && now.getTime() - Date.parse(`${r.asOf}T00:00:00Z`) > 7 * DAY);
    const seen = new Set();
    if (!stale.length) return { fixed: 0, open: 0, seen };
    let fixedN = 0;
    if (stale.some(([, r]) => r.source !== "manual")) {
        try {
            const res = await Pricing.refreshRates("system");
            if (res.changed.length) { fixedN = res.changed.length; await fixed("rates_stale", { detail: `Rates refreshed from the ECB for ${res.changed.join(", ")} (${res.asOf}).` }); }
        } catch {
            seen.add(await open("rates_stale", { severity: "review", detail: "The ECB reference rates could not be fetched; quotes use the last rates stored." }, fingerprint("rates_stale", "ecb")));
        }
    }
    const after = await Pricing.rates();
    for (const [cur, r] of Object.entries(after)) {
        if (cur === "CHF" || !r.asOf || r.source !== "manual" || now.getTime() - Date.parse(`${r.asOf}T00:00:00Z`) <= 7 * DAY) continue;
        seen.add(await open("rates_stale", { severity: "review", detail: `The ${cur} rate was typed by hand on ${r.asOf}. Update it, or let the ECB rate replace it.` }, fingerprint("rates_stale", cur)));
    }
    return { fixed: fixedN, open: seen.size, seen };
};

/** Structured contradictions between one member's verified credentials (no names compared, no inference). */
const credentialsInconsistent = async () => {
    const db = getDb();
    const rows = await db.prepare("SELECT user_id, dimension, value FROM matchmaking_credentials WHERE status = 'verified'").all();
    const byUser = new Map();
    for (const r of rows) {
        if (!byUser.has(r.user_id)) byUser.set(r.user_id, {});
        byUser.get(r.user_id)[r.dimension] = parseJson(r.value, {});
    }
    const seen = new Set();
    for (const [userId, d] of byUser) {
        const problems = [];
        const own = d.business_ownership, scale = d.business_scale;
        if (own?.ownershipRole === "self_employed" && scale?.employeesBand && C.bandIndex("employeesBand", scale.employeesBand) >= C.bandIndex("employeesBand", "e50")) problems.push("self-employed, but the business is recorded with 50 or more people");
        if (scale?.listed === true && scale?.turnoverBand === "t_micro") problems.push("a listed company recorded with a micro turnover");
        if (scale?.listed === true && scale?.employeesBand === "e1") problems.push("a listed company recorded as one person");
        if (problems.length) seen.add(await open("credentials_inconsistent", { userId, detail: `Verified credentials contradict each other: ${problems.join("; ")}. Check the records and correct one.` }, fingerprint("credentials_inconsistent", userId, problems.join(";"))));
    }
    return { open: seen.size, seen };
};

const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

/** The same public name on two accounts: verified on one and claimed or verified on another. */
const publicIdentityDuplicate = async () => {
    const db = getDb();
    const apps = await db.prepare("SELECT id, user_id, claims, status FROM matchmaking_applications WHERE dimensions LIKE '%public_identity%' AND status IN ('in_review', 'needs_info', 'decided')").all();
    const verifiedUsers = new Set((await db.prepare("SELECT user_id FROM matchmaking_credentials WHERE dimension = 'public_identity' AND status = 'verified'").all()).map((r) => r.user_id));
    const byName = new Map();
    for (const a of apps) {
        const name = norm(parseJson(a.claims, {}).public_identity?.publicName);
        if (name.length < 3) continue;
        if (!byName.has(name)) byName.set(name, []);
        byName.get(name).push(a);
    }
    const seen = new Set();
    for (const [name, list] of byName) {
        const users = [...new Set(list.map((a) => a.user_id))];
        if (users.length < 2) continue;
        const anyVerified = users.some((u) => verifiedUsers.has(u));
        const waiting = list.filter((a) => ["in_review", "needs_info"].includes(a.status));
        if (!anyVerified && !waiting.length) continue;
        seen.add(await open("public_identity_duplicate", {
            severity: "urgent", refId: waiting[0]?.id || null,
            detail: `The same public name is claimed on ${users.length} accounts${anyVerified ? ", one of them already verified" : ""}. Possible impersonation: check each before deciding. Accounts: ${users.join(", ")}.`
        }, fingerprint("public_identity_duplicate", name)));
    }
    return { open: seen.size, seen };
};

/** Recomputes each open or accepted quote from its plan version, options and tax; a different total goes to a person. */
const quoteTotalMismatch = async () => {
    const db = getDb();
    const rows = await db.prepare("SELECT * FROM matchmaking_quotes WHERE status IN ('issued', 'accepted')").all();
    const seen = new Set();
    for (const q of rows) {
        const v = await db.prepare("SELECT snapshot FROM matchmaking_plan_versions WHERE plan_key = ? AND version = ?").get(q.plan_key, Number(q.plan_version));
        const plan = parseJson(v?.snapshot, null);
        let problem = null;
        if (!plan) problem = "its plan version is missing";
        else {
            const tax = parseJson(q.tax, {});
            const options = parseJson(q.options, {});
            try {
                const r = Pricing.compute({
                    plan: { ...plan, name: plan.name }, options: Pricing.checkOptions(plan, options.services || []), months: options.months || 1, country: q.billing_country,
                    taxes: tax.ratePercent === null || tax.ratePercent === undefined ? [] : [{ country: q.billing_country, label: tax.label, ratePercent: tax.ratePercent }]
                });
                if (r.subtotal !== Number(q.subtotal_minor) || r.total !== Number(q.total_minor)) problem = `recomputed ${Pricing.money(r.total)}, stored ${Pricing.money(q.total_minor)}`;
            } catch {
                problem = "its services no longer match the plan version";
            }
        }
        if (problem) seen.add(await open("quote_total_mismatch", { userId: q.user_id, refId: q.id, severity: "urgent", detail: `Quote total does not match: ${problem}. Withdraw it if it is wrong.` }, fingerprint("quote_total_mismatch", q.id)));
    }
    return { open: seen.size, seen };
};

const entitlementOverlap = async (now) => {
    const db = getDb();
    const rows = await db.prepare("SELECT * FROM matchmaking_entitlements WHERE revoked_at IS NULL AND (ends_at IS NULL OR ends_at > ?)").all(now.toISOString());
    const byKey = new Map();
    for (const e of rows) {
        if (!e.plan_key) continue;
        const k = `${e.user_id}|${e.plan_key}`;
        if (!byKey.has(k)) byKey.set(k, []);
        byKey.get(k).push(e);
    }
    const seen = new Set();
    for (const [k, list] of byKey) {
        const paid = list.filter((e) => e.source === "paid");
        if (!paid.length || list.length < 2) continue;
        const [userId, plan] = k.split("|");
        seen.add(await open("entitlement_overlap", { userId, severity: "urgent", detail: `Paid access to ${plan} overlaps other access to the same plan (${list.map((e) => e.source).join(", ")}). Check that nothing is charged twice.` }, fingerprint("entitlement_overlap", k)));
    }
    return { open: seen.size, seen };
};

const communitySmall = async () => {
    const policy = await Policy.load();
    const seen = new Set();
    for (const c of (await Communities.all()).filter((x) => x.status === "open")) {
        const n = (await Communities.activeMemberIds(c.key)).length;
        const min = Math.max(policy.minCommunityMembers, c.minMembers);
        if (n < min) seen.add(await open("community_small", { communityKey: c.key, severity: "info", detail: `${c.name} has ${n} active member${n === 1 ? "" : "s"}, fewer than its minimum of ${min}, so its discovery shows nobody yet.` }, fingerprint("community_small", c.key)));
    }
    return { open: seen.size, seen };
};

const communityNoManager = async () => {
    const seen = new Set();
    for (const c of (await Communities.all()).filter((x) => x.status === "open" && x.discovery === "introductions")) {
        const rm = await getDb().prepare("SELECT COUNT(*) AS n FROM matchmaking_staff WHERE community_key = ? AND role = 'relationship_manager'").get(c.key);
        if (!Number(rm?.n)) seen.add(await open("community_no_manager", { communityKey: c.key, detail: `${c.name} meets through introductions but has no relationship manager.` }, fingerprint("community_no_manager", c.key)));
    }
    return { open: seen.size, seen };
};

const reviewWaiting = async (now) => {
    const rows = await getDb().prepare("SELECT id, user_id, created_at FROM matchmaking_applications WHERE status = 'in_review' AND created_at < ?").all(new Date(now.getTime() - 7 * DAY).toISOString());
    const seen = new Set();
    for (const a of rows) seen.add(await open("review_waiting", { userId: a.user_id, refId: a.id, detail: `A verification application has waited since ${a.created_at.slice(0, 10)}.` }, fingerprint("review_waiting", a.id)));
    return { open: seen.size, seen };
};

const appealWaiting = async (now) => {
    const rows = await getDb().prepare("SELECT id, user_id, appealed_at FROM matchmaking_decisions WHERE appeal_status = 'pending' AND appealed_at < ?").all(new Date(now.getTime() - 7 * DAY).toISOString());
    const seen = new Set();
    for (const d of rows) seen.add(await open("appeal_waiting", { userId: d.user_id, refId: d.id, detail: `A request for review has waited since ${String(d.appealed_at).slice(0, 10)}.` }, fingerprint("appeal_waiting", d.id)));
    return { open: seen.size, seen };
};

const RUNNERS = {
    credential_expired: credentialExpired, application_retention: applicationRetention, quote_expired: quoteExpired, introduction_expired: introductionExpired,
    access_drift: accessDrift, quote_unapproved_plan: quoteUnapprovedPlan, introduction_unsuitable: introductionUnsuitable, rates_stale: ratesStale,
    credentials_inconsistent: credentialsInconsistent, public_identity_duplicate: publicIdentityDuplicate, quote_total_mismatch: quoteTotalMismatch,
    entitlement_overlap: entitlementOverlap, community_small: communitySmall, community_no_manager: communityNoManager, review_waiting: reviewWaiting, appeal_waiting: appealWaiting
};

/**
 * Runs every check once. Returns { ranAt, checks: { key: { fixed, open, cleared, failed? } } }. A check
 * that fails is reported and the others still run.
 */
const run = async ({ now = new Date() } = {}) => {
    await Communities.ensureSeeds();
    const out = {};
    for (const [key, fn] of Object.entries(RUNNERS)) {
        try {
            const r = (await fn(now)) || {};
            const cleared = r.seen ? await clearUnseen(key, r.seen) : 0;
            out[key] = { fixed: r.fixed || 0, open: r.open || 0, cleared };
        } catch (error) {
            out[key] = { failed: error.code || error.name || "error" };
            console.error("matchmaking check %s failed: %s", key, error.message);
        }
    }
    await getDb().prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES ('matchmaking.checks', ?, 'system', ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).run(JSON.stringify({ ranAt: now.toISOString(), checks: out }), nowIso());
    return { ranAt: now.toISOString(), checks: out };
};

const lastRun = async () => parseJson((await getDb().prepare("SELECT value FROM app_config WHERE key = 'matchmaking.checks'").get())?.value, null);

const list = async ({ status = "open" } = {}) => {
    const allowed = ["open", "fixed", "resolved", "dismissed", "all"];
    const s = allowed.includes(status) ? status : "open";
    const rows = s === "all"
        ? await getDb().prepare("SELECT * FROM matchmaking_findings ORDER BY updated_at DESC LIMIT 300").all()
        : await getDb().prepare("SELECT * FROM matchmaking_findings WHERE status = ? ORDER BY CASE severity WHEN 'urgent' THEN 0 WHEN 'review' THEN 1 ELSE 2 END, updated_at DESC LIMIT 300").all(s);
    return rows.map((f) => ({ id: f.id, check: f.check_key, checkText: CHECKS[f.check_key] || "", userId: f.user_id, communityKey: f.community_key, refId: f.ref_id, severity: f.severity, status: f.status, detail: f.detail, resolution: f.resolution, resolvedBy: f.resolved_by, resolvedAt: f.resolved_at, createdAt: f.created_at, updatedAt: f.updated_at }));
};

/** A person closes a finding: resolved (they acted) or dismissed (not a problem), with a note. */
const resolve = async (id, { outcome, note }, staffId) => {
    if (!["resolved", "dismissed"].includes(outcome)) throw ApiError.badRequest("outcome is resolved or dismissed", [{ field: "outcome" }]);
    const text = String(note || "").trim();
    if (text.length < 5 || text.length > 400) throw ApiError.badRequest("Write what was done (5 to 400 characters)", [{ field: "note" }]);
    const res = await getDb().prepare("UPDATE matchmaking_findings SET status = ?, resolution = ?, resolved_by = ?, resolved_at = ?, updated_at = ? WHERE id = ? AND status = 'open'").run(outcome, text, staffId || null, nowIso(), nowIso(), String(id));
    if (!res || Number(res.changes) !== 1) throw ApiError.notFound("Finding not found");
    const f = await getDb().prepare("SELECT * FROM matchmaking_findings WHERE id = ?").get(String(id));
    if (f.user_id) await Decisions.record({ userId: f.user_id, kind: "check", refId: f.id, outcome, explanation: `A check about your matchmaking details was reviewed: ${text}`, evidence: { check: f.check_key }, decidedBy: staffId, memberVisible: false });
    return { id: f.id, status: f.status };
};

module.exports = { CHECKS, run, lastRun, list, resolve, fingerprint };
