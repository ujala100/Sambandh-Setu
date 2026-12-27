/**
 * Free access and limits (services/freeAccess.js, services/entitlements.js): the member's requests
 * (more time, the membership waitlist) and the team console's Free access page. Changing the policy,
 * the limits or extending more than one member at a time is for a Super admin; staff who manage
 * memberships can extend one member and open a feature for one member.
 */
const { getDb, generateId, nowIso } = require("../db");
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const FreeAccess = require("../services/freeAccess");
const Entitlements = require("../services/entitlements");
const Membership = require("../services/membership");

const audit = (req, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), req.staff?.id || null, action, refId, String(note).slice(0, 300), nowIso());

/** The audit note when the free access clock started or stopped. */
const auditClock = async (req, change) => {
    if (!change || !change.changed) return;
    if (change.running) {
        await audit(req, "membership_resume", null, `${change.moved.count} free access periods or memberships extended by ${change.moved.days} days (the clock was stopped since ${change.stoppedSince})`);
    } else {
        await audit(req, "free_access_clock", null, "Stopped: nobody's free access or membership ends while it is stopped");
    }
};

const superOnly = (req) => {
    if (req.staff?.role !== "super_admin") throw new ApiError(403, "SUPER_ADMIN_ONLY", "Only a Super admin can change free access for everyone, groups or limits.");
};

// ---------------- Members ----------------

/** POST /membership/waitlist and DELETE /membership/waitlist: say you would like a membership (nothing is sent). */
const joinWaitlist = async (req, res) => H.ok(res, await FreeAccess.joinWaitlist(req.user.id));
const leaveWaitlist = async (req, res) => H.ok(res, await FreeAccess.leaveWaitlist(req.user.id));

/** POST /membership/extension-request { message }: ask the team for more free time. */
const requestExtension = async (req, res) => {
    const out = await FreeAccess.requestExtension(req.user, req.body?.message);
    H.ok(res, out, out.repeated ? 200 : 201);
};

// ---------------- Team console ----------------

/** GET /admin/free-access: the policy, the clock, counts, extensions, limits. */
const overview = async (req, res) => {
    res.set("Cache-Control", "no-store");
    FreeAccess.resetDueTimer();
    await FreeAccess.runDue();
    H.ok(res, { ...(await FreeAccess.overview()), limits: await Entitlements.adminView(), canChange: req.staff?.role === "super_admin" });
};

/** PATCH /admin/free-access/policy (Super admin). */
const updatePolicy = async (req, res) => {
    superOnly(req);
    const out = await FreeAccess.updatePolicy(req.body || {}, req.staff.id);
    const p = out.policy;
    await audit(req, "free_access_policy", null, `v${p.version}: ${p.enabled ? `${p.defaultDays} days from ${p.startOn === "first_use" ? "first use" : "sign-up"}` : "no free access for new members"}; ends while payments are off: ${p.endsWhilePaymentsOff ? "yes" : "no"}; paused: ${p.paused ? "yes" : "no"}; reminders ${p.reminderDays.join("/")} days`);
    await auditClock(req, out.clock);
    H.ok(res, out);
};

/** PATCH /admin/free-access/limits { tiers: { free: { feature: { day, week, month, lifetime } } } } (Super admin). */
const updateLimits = async (req, res) => {
    superOnly(req);
    const out = await Entitlements.updateLimits(req.body || {}, req.staff.id);
    await audit(req, "entitlement_limits", null, `v${out.version}`);
    H.ok(res, out);
};

const isBulk = (target) => !(target && target.kind === "members" && Array.isArray(target.ids) && target.ids.length === 1);

/** POST /admin/free-access/preview: who an extension would reach and how, before anything changes. */
const preview = async (req, res) => {
    if (isBulk(req.body?.target)) superOnly(req);
    H.ok(res, await FreeAccess.preview(req.body || {}));
};

/** POST /admin/free-access/extend: runs (or schedules) an extension once per idempotency key. */
const extend = async (req, res) => {
    if (isBulk(req.body?.target)) superOnly(req);
    const out = await FreeAccess.extend(req.body || {}, req.staff.id);
    if (!out.repeated) {
        const r = out.run;
        await audit(req, "free_access_extend", r.id, `${r.target.label}: ${r.lifetime ? "lifetime access" : `${r.days} days`}${r.status === "scheduled" ? `, scheduled for ${r.runAt}` : `, ${r.affected} members`}. ${r.reason}`);
    }
    H.ok(res, out, out.repeated ? 200 : 201);
};

/** POST /admin/free-access/runs/:id/cancel: a scheduled extension that has not run (Super admin). */
const cancelRun = async (req, res) => {
    superOnly(req);
    await FreeAccess.cancelRun(req.params.id);
    await audit(req, "free_access_cancel", String(req.params.id));
    H.ok(res, { cancelled: true });
};

/** GET /admin/members/:userId/free-access: one member's access, usage and opened features. */
const member = async (req, res) => {
    const userId = H.id(req.params.userId);
    if (!(await getDb().prepare("SELECT id FROM users WHERE id = ?").get(userId))) throw ApiError.notFound();
    res.set("Cache-Control", "no-store");
    // Read only: looking never starts anyone's free access or sends them anything.
    const state = await Membership.accessState({ id: userId }, { readOnly: true });
    H.ok(res, { access: await FreeAccess.memberView(userId), limits: await Entitlements.memberView({ id: userId }, state), overrides: await Entitlements.overrides(userId) });
};

/** POST /admin/members/:userId/feature-access { feature, days, reason }: one feature without a limit, for a time. */
const openFeature = async (req, res) => {
    const userId = H.id(req.params.userId);
    const out = await Entitlements.openFeature(userId, req.body || {}, req.staff.id);
    await audit(req, "feature_access", userId, `${out.feature} until ${out.expiresAt.slice(0, 10)}. ${out.reason}`);
    H.ok(res, out, 201);
};

/** DELETE /admin/feature-access/:id */
const closeFeature = async (req, res) => {
    await Entitlements.closeFeature(req.params.id);
    await audit(req, "feature_access_end", String(req.params.id));
    H.ok(res, { ended: true });
};

module.exports = { auditClock, joinWaitlist, leaveWaitlist, requestExtension, overview, updatePolicy, updateLimits, preview, extend, cancelRun, member, openFeature, closeFeature };
