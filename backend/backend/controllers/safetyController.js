/**
 * Blocking, reporting and support requests (Privacy & Visibility > Report & Safety, Help & Support),
 * and requests to review a moderation decision (appeals).
 *
 * A new report gets a category and severity from its reason (services/safety.js) so the team sees
 * the most serious reports first. An under-18 report also hides the reported profile from people
 * who are not connected with them until a moderator decides (reversible, not a suspension).
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../db");
const { jwtSecret } = require("../middleware/requireAuth");
const Users = require("../models/users");
const Photos = require("../services/photos");
const ShownName = require("../services/shownName");
const Safety = require("../services/safety");
const LoginAttempts = require("../services/loginAttempts");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const REPORT_REASONS = Safety.REASON_LABELS;
const CONTENT_TYPES = ["user", "message", "photo", "profile", "pen_publication", "pen_response", "other"];
const PEN_TYPES = ["pen_publication", "pen_response"];
const SUPPORT_CATEGORIES = ["Account & Login", "Profile & Verification", "Connections & Chat", "Setu Guide", "Privacy & Safety", "Payments & Billing", "Other"];
const PROBLEM_TYPES = ["Something isn't working", "App is slow or crashing", "Problem with my profile", "Problem with chat or connections", "Problem with verification", "Other"];

/**
 * People the member blocked. Someone blocked from Pen is listed by their pen name and handle, never
 * by account name or id: a block must not reveal who is behind a pen name.
 */
const listBlocks = async (req, res) => {
    const rows = await getDb().prepare("SELECT blocked_id, source, created_at FROM blocks WHERE blocker_id = ? ORDER BY created_at DESC").all(req.user.id);
    const items = [];
    for (const r of rows) {
        const u = await Users.findById(r.blocked_id);
        if (!u) continue;
        if (r.source === "pen") {
            // `ref` lifts the block (DELETE /blocks/pen/:ref) even after the person leaves Pen.
            const pen = await getDb().prepare("SELECT handle, display_name FROM pen_profiles WHERE user_id = ?").get(r.blocked_id);
            items.push({ userId: null, ref: penBlockRef(req.user.id, r.blocked_id), handle: pen?.handle || null, name: pen?.display_name || "A former Pen member", source: "pen", blockedAt: r.created_at });
        } else {
            // As their card named them: the first name (the first initial while they keep it to themselves), never a surname.
            items.push({ userId: u.id, name: await ShownName.of(u), source: "dating", blockedAt: r.created_at });
        }
    }
    H.ok(res, { items });
};

/**
 * One block, wherever it was made: hides both people from each other everywhere (dating and Pen).
 * Pending interest requests are withdrawn and an active connection is paused (not deleted), so it
 * can resume if the block is lifted. Pen follows, Pen connections and close-circle places end.
 */
const applyBlock = async (blockerId, targetId, source = "") => {
    const db = getDb();
    const now = nowIso();
    await db.prepare("INSERT INTO blocks (blocker_id, blocked_id, source, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (blocker_id, blocked_id) DO NOTHING").run(blockerId, targetId, source, now);
    await db.prepare("UPDATE connection_requests SET status = 'withdrawn', updated_at = ? WHERE pair_key = ? AND status = 'pending'").run(now, H.pairKey(blockerId, targetId));
    await db.prepare("UPDATE connections SET status = 'paused', paused_by = ?, paused_at = ?, updated_at = ? WHERE pair_key = ? AND status = 'active'").run(blockerId, now, now, H.pairKey(blockerId, targetId));
    await require("../services/access").forgetSavedBetween(blockerId, targetId); // saved-for-later entries end both ways
    await db.prepare("DELETE FROM pen_follows WHERE (follower_id = ? AND followee_id = ?) OR (follower_id = ? AND followee_id = ?)").run(blockerId, targetId, targetId, blockerId);
    await db.prepare("DELETE FROM pen_close_circle WHERE (owner_id = ? AND member_id = ?) OR (owner_id = ? AND member_id = ?)").run(blockerId, targetId, targetId, blockerId);
    await db.prepare("UPDATE pen_connections SET status = 'withdrawn', responded_at = ? WHERE pair_key = ? AND status IN ('pending', 'accepted', 'declined')").run(now, H.pairKey(blockerId, targetId));
};

const block = async (req, res) => {
    const targetId = H.id(req.body?.userId, "userId");
    if (targetId === req.user.id) throw ApiError.badRequest("You cannot block yourself");
    if (!(await Users.findById(targetId))) throw ApiError.notFound("Member not found");
    await applyBlock(req.user.id, targetId, "");
    H.ok(res, { blocked: true }, 201);
};

const unblock = async (req, res) => {
    await getDb().prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(req.user.id, H.id(req.params.userId, "userId"));
    H.ok(res, { blocked: false });
};

/** An opaque name for a block made from Pen, unique to the member who made it. */
const penBlockRef = (blockerId, blockedId) => crypto.createHmac("sha256", jwtSecret())
    .update(`pen-block:${blockerId}:${blockedId}`).digest("hex").slice(0, 32);

/** DELETE /blocks/pen/:ref: lifts a block made from Pen without the app knowing the account behind it. */
const unblockPen = async (req, res) => {
    const ref = String(req.params.ref || "");
    if (!/^[0-9a-f]{32}$/.test(ref)) throw ApiError.notFound("Block not found");
    const rows = await getDb().prepare("SELECT blocked_id FROM blocks WHERE blocker_id = ? AND source = 'pen'").all(req.user.id);
    const hit = rows.find((r) => crypto.timingSafeEqual(Buffer.from(penBlockRef(req.user.id, r.blocked_id)), Buffer.from(ref)));
    if (!hit) throw ApiError.notFound("Block not found");
    await getDb().prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(req.user.id, hit.blocked_id);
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
    // Pen content: the author is found on the server (the app never knows account ids behind pen names).
    if (PEN_TYPES.includes(contentType)) {
        const author = contentRef ? await penAuthorFor(req.user, contentType, contentRef) : null;
        if (!author) throw ApiError.notFound("This content is not available");
        if (author === req.user.id) throw ApiError.badRequest("You cannot report your own work");
        reportedUserId = author;
    }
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
    if (b.alsoBlock === true && reportedUserId) await applyBlock(req.user.id, reportedUserId, PEN_TYPES.includes(contentType) ? "pen" : "");
    // Flags & cases (only while member activity is on): the report joins the incident of the same message or item.
    await require("../services/activity/cases").ingestReport(id).catch(() => null);
    H.ok(res, { id, status: "open" }, 201);
};

/** Author of a Pen publication or response the reporter can read, or null. */
const penAuthorFor = async (user, contentType, ref) => {
    if (!/^[0-9a-f]{24}$/.test(ref)) return null;
    const Audience = require("../services/pen/audience");
    const viewer = await Audience.viewerOf(user);
    if (contentType === "pen_publication") return (await Audience.readable(viewer, ref))?.author_id || null;
    const r = await getDb().prepare("SELECT author_id, publication_id FROM pen_responses WHERE id = ? AND status = 'visible'").get(ref);
    if (!r || !(await Audience.readable(viewer, r.publication_id))) return null;
    return r.author_id;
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

/** Decisions a member can ask us to review from Account standing (suspensions have their own route). */
const APPEALABLE = ["warning", "content_removed", "casual_restricted"];

const actionView = (a) => ({
    id: a.id, action: a.action, guideline: Safety.guidelineView(a.guideline), status: a.status, createdAt: a.created_at
});

/** GET /appeals: your requests for review, and the decisions you can still ask us to review. */
const listAppeals = async (req, res) => {
    const db = getDb();
    const appeals = await db.prepare("SELECT * FROM appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").all(req.user.id);
    const decided = new Set(appeals.filter((a) => a.action_id).map((a) => a.action_id));
    const actions = await db.prepare(`SELECT * FROM moderation_actions WHERE user_id = ? AND action IN (${APPEALABLE.map(() => "?").join(", ")}) AND status = 'active' ORDER BY created_at DESC LIMIT 50`)
        .all(req.user.id, ...APPEALABLE);
    H.ok(res, {
        items: appeals.map((a) => ({ id: a.id, type: a.type, actionId: a.action_id, status: a.status, reply: a.reply, createdAt: a.created_at, decidedAt: a.decided_at })),
        appealable: actions.filter((a) => !decided.has(a.id)).map(actionView)
    });
};

/** POST /appeals { actionId, message }: ask for a review of a warning, a removal or a removal from Casual. */
const submitAppeal = async (req, res) => {
    const actionId = H.id(req.body?.actionId, "actionId");
    const message = appealMessage(req.body?.message);
    const action = await getDb().prepare("SELECT * FROM moderation_actions WHERE id = ? AND user_id = ?").get(actionId, req.user.id);
    if (!action || !APPEALABLE.includes(action.action)) throw ApiError.notFound("We couldn't find that decision");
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
    listBlocks, block, unblock, unblockPen, penBlockRef, applyBlock, report, createTicket, submitAccountAppeal, listAppeals, submitAppeal,
    REPORT_REASONS, SUPPORT_CATEGORIES, PROBLEM_TYPES
};
