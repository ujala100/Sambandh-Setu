/**
 * Blocking, reporting and support requests (Privacy & Visibility > Report & Safety, Help & Support),
 * and requests to review a moderation decision (appeals).
 *
 * A new report gets a category and severity from its reason (services/safety.js) so the team sees
 * the most serious reports first. An under-18 report also hides the reported profile from people
 * who are not connected with them until a moderator decides (reversible, not a suspension).
 */
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Photos = require("../services/photos");
const Safety = require("../services/safety");
const LoginAttempts = require("../services/loginAttempts");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const REPORT_REASONS = Safety.REASON_LABELS;
const CONTENT_TYPES = ["user", "message", "photo", "profile", "other"];
const SUPPORT_CATEGORIES = ["Account & Login", "Profile & Verification", "Connections & Chat", "Setu Guide", "Privacy & Safety", "Payments & Billing", "Other"];
const PROBLEM_TYPES = ["Something isn't working", "App is slow or crashing", "Problem with my profile", "Problem with chat or connections", "Problem with verification", "Other"];

const listBlocks = async (req, res) => {
    const rows = await getDb().prepare("SELECT blocked_id, created_at FROM blocks WHERE blocker_id = ? ORDER BY created_at DESC").all(req.user.id);
    const items = [];
    for (const r of rows) {
        const u = await Users.findById(r.blocked_id);
        if (u) items.push({ userId: u.id, name: u.display_name || Users.firstName(u), blockedAt: r.created_at });
    }
    H.ok(res, { items });
};

const block = async (req, res) => {
    const targetId = H.id(req.body?.userId, "userId");
    if (targetId === req.user.id) throw ApiError.badRequest("You cannot block yourself");
    if (!(await Users.findById(targetId))) throw ApiError.notFound("Member not found");
    const db = getDb();
    await db.prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?) ON CONFLICT (blocker_id, blocked_id) DO NOTHING").run(req.user.id, targetId, nowIso());
    // Pending requests between the two are withdrawn; an active connection is paused (not deleted),
    // so it can resume if the block is lifted.
    await db.prepare("UPDATE connection_requests SET status = 'withdrawn', updated_at = ? WHERE pair_key = ? AND status = 'pending'").run(nowIso(), H.pairKey(req.user.id, targetId));
    await db.prepare("UPDATE connections SET status = 'paused', paused_by = ?, paused_at = ?, updated_at = ? WHERE pair_key = ? AND status = 'active'").run(req.user.id, nowIso(), nowIso(), H.pairKey(req.user.id, targetId));
    await require("../services/access").forgetSavedBetween(req.user.id, targetId); // saved-for-later entries end both ways
    H.ok(res, { blocked: true }, 201);
};

const unblock = async (req, res) => {
    await getDb().prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(req.user.id, H.id(req.params.userId, "userId"));
    H.ok(res, { blocked: false });
};

const report = async (req, res) => {
    const b = req.body || {};
    const contentType = H.oneOf(b.contentType || "user", "contentType", CONTENT_TYPES);
    const reason = H.oneOf(b.reason, "reason", REPORT_REASONS);
    const details = H.str(b.details, "details", { max: 500, optional: true }) || "";
    let reportedUserId = b.userId ? H.id(b.userId, "userId") : null;
    if (reportedUserId === req.user.id) throw ApiError.badRequest("You cannot report yourself");
    let contentRef = H.str(b.contentRef, "contentRef", { max: 64, optional: true }) || null;
    // A reported message must be one the reporter received; its sender is the member reported.
    if (contentType === "message" && contentRef) {
        const sender = await messageSenderFor(req.user.id, contentRef);
        if (sender && (!reportedUserId || reportedUserId === sender)) reportedUserId = sender;
        else contentRef = null;
    }
    if (reportedUserId && !(await Users.findById(reportedUserId))) throw ApiError.notFound("Member not found");
    const images = Array.isArray(b.images) ? b.images.slice(0, 5) : [];
    const photoIds = [];
    for (const img of images) photoIds.push(await Photos.savePhoto(req.user.id, "report", img));
    const id = generateId();
    const now = nowIso();
    const category = Safety.categoryOf(reason);
    await getDb().prepare(`INSERT INTO reports (id, reporter_id, reported_user_id, content_type, content_ref, reason, details, photo_ids, status, category, severity, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`)
        .run(id, req.user.id, reportedUserId, contentType, contentRef, reason, details, JSON.stringify(photoIds), category, Safety.severityOf(category), now, now);
    await Safety.afterReport({ reportId: id, reportedUserId, category });
    if (b.alsoBlock === true && reportedUserId) {
        await getDb().prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?) ON CONFLICT (blocker_id, blocked_id) DO NOTHING").run(req.user.id, reportedUserId, nowIso());
        await require("../services/access").forgetSavedBetween(req.user.id, reportedUserId); // saved-for-later entries end both ways
    }
    H.ok(res, { id, status: "open" }, 201);
};

/** Sender of a message in one of the member's chats (not their own message), or null. */
const messageSenderFor = async (memberId, messageId) => {
    if (!/^[0-9a-f]{24}$/.test(messageId)) return null;
    const row = await getDb().prepare(`SELECT m.sender_id, c.participant_a, c.participant_b FROM messages m JOIN chats ch ON ch.id = m.chat_id
        JOIN connections c ON c.id = ch.connection_id WHERE m.id = ?`).get(messageId);
    if (!row || row.sender_id === memberId || (row.participant_a !== memberId && row.participant_b !== memberId)) return null;
    return row.sender_id;
};

// ---------------- Appeals ----------------

const appealMessage = (value) => H.str(value, "message", { min: 20, max: 1000 });

/**
 * POST /appeals/account (no session: suspended accounts cannot sign in). The email and password
 * prove the account is yours; the answer is the same for a wrong email and a wrong password.
 */
const submitAccountAppeal = async (req, res) => {
    const email = H.email(req.body?.email);
    const password = H.str(req.body?.password, "password", { max: 128 });
    const message = appealMessage(req.body?.message);
    // Wrong passwords here count towards the same per-account limit as sign-in, so this form
    // cannot be used to guess a password.
    await LoginAttempts.assertNotLocked(email);
    const user = await Users.findByEmail(email);
    const valid = user && user.status !== "deleted" ? await Users.checkPassword(user, password) : await Safety.slowCompare(password);
    if (!valid) {
        await LoginAttempts.recordFailure(email);
        throw ApiError.unauthorized("Incorrect email or password");
    }
    if (user.status !== "suspended") throw ApiError.conflict("This account is not suspended. You can sign in as usual.");
    const state = await Safety.suspensionAppealState(user.id);
    if (state.status === "pending") throw new ApiError(409, "APPEAL_PENDING", "Your request for a review is already waiting for a decision.");
    if (!state.canAppeal) {
        throw new ApiError(409, "APPEAL_NOT_AVAILABLE", "We already reviewed this decision. You can ask again 30 days after that review.", [{ nextAppealAt: state.nextAppealAt }]);
    }
    const appeal = await Safety.createAppeal({ userId: user.id, type: "suspension", actionId: state.action?.id || null, message });
    H.ok(res, appeal, 201);
};

const actionView = (a) => ({
    id: a.id, action: a.action, guideline: Safety.guidelineView(a.guideline), status: a.status, createdAt: a.created_at
});

/** GET /appeals: your requests for review, and the decisions you can still ask us to review. */
const listAppeals = async (req, res) => {
    const db = getDb();
    const appeals = await db.prepare("SELECT * FROM appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").all(req.user.id);
    const decided = new Set(appeals.filter((a) => a.action_id).map((a) => a.action_id));
    const actions = await db.prepare("SELECT * FROM moderation_actions WHERE user_id = ? AND action IN ('warning', 'content_removed') AND status = 'active' ORDER BY created_at DESC LIMIT 50").all(req.user.id);
    H.ok(res, {
        items: appeals.map((a) => ({ id: a.id, type: a.type, actionId: a.action_id, status: a.status, reply: a.reply, createdAt: a.created_at, decidedAt: a.decided_at })),
        appealable: actions.filter((a) => !decided.has(a.id)).map(actionView)
    });
};

/** POST /appeals { actionId, message }: ask for a review of a warning or a removal. */
const submitAppeal = async (req, res) => {
    const actionId = H.id(req.body?.actionId, "actionId");
    const message = appealMessage(req.body?.message);
    const action = await getDb().prepare("SELECT * FROM moderation_actions WHERE id = ? AND user_id = ?").get(actionId, req.user.id);
    if (!action || !["warning", "content_removed"].includes(action.action)) throw ApiError.notFound("We couldn't find that decision");
    if (action.status !== "active") throw ApiError.conflict("This decision has already been reversed");
    if (await getDb().prepare("SELECT 1 AS x FROM appeals WHERE action_id = ? AND status <> 'pending'").get(action.id)) {
        throw new ApiError(409, "APPEAL_NOT_AVAILABLE", "We already reviewed this decision.");
    }
    const appeal = await Safety.createAppeal({ userId: req.user.id, type: action.action, actionId: action.id, message });
    H.ok(res, appeal, 201);
};

const createTicket = async (req, res) => {
    const b = req.body || {};
    const kind = H.oneOf(b.kind || "support", "kind", ["support", "problem"]);
    const category = H.oneOf(b.category, "category", kind === "support" ? SUPPORT_CATEGORIES : PROBLEM_TYPES);
    const subject = H.str(b.subject, "subject", { max: 120, optional: true }) || "";
    const message = H.str(b.message, "message", { max: 1000, min: 10 });
    const id = generateId();
    await getDb().prepare("INSERT INTO support_tickets (id, user_id, kind, category, subject, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)")
        .run(id, req.user.id, kind, category, subject, message, nowIso());
    H.ok(res, { id, reference: `SS-${id.slice(0, 6).toUpperCase()}`, status: "open" }, 201);
};

module.exports = {
    listBlocks, block, unblock, report, createTicket, submitAccountAppeal, listAppeals, submitAppeal,
    REPORT_REASONS, SUPPORT_CATEGORIES, PROBLEM_TYPES
};
