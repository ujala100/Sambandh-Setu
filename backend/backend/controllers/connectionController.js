/**
 * Interest requests, connections and the shared Setu journey (stages + Reflect).
 *
 * A request has a mode (date or friends) and a connection a kind (services/matching.js): `setu`
 * uses the eight-stage journey; `casual` and `friends` do not, until both people choose to start it
 * together (the journey invite).
 */
const { getDb, generateId, nowIso } = require("../db");
const Users = require("../models/users");
const Access = require("../services/access");
const ShownName = require("../services/shownName");
const J = require("../services/journey");
const Matching = require("../services/matching");
const { notify } = require("../services/notify");
const { personCard, friendsCard } = require("../services/views");
const Rec = require("../services/recommender");
const Episodes = require("../services/activity/episodes");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

const DAY_MS = 24 * 60 * 60 * 1000;
const otherId = (conn, me) => (conn.participant_a === String(me) ? conn.participant_b : conn.participant_a);
/** New requests a member may send in 24 hours, in both modes (REQUESTS_PER_DAY, default 50). */
const requestsPerDay = () => Math.max(1, Number.parseInt(process.env.REQUESTS_PER_DAY, 10) || 50);

/**
 * A member's card in a mode: the Friends card for friends, otherwise the Date card. Lists pass the
 * `profile` and Free this week (`availability`, null for none) they already loaded in bulk.
 */
const cardFor = async (viewer, userId, { mode = "date", flags, profile: loaded, availability: preloaded } = {}) => {
    const target = await Users.findById(userId);
    if (!target) return null;
    const profile = loaded || Users.expandProfile(await Users.getProfile(userId));
    const settings = await require("../models/settings").getSettings(userId);
    const relation = await Access.relationOf(viewer.id, userId);
    const f = flags || await Matching.flagsFor(viewer);
    const availability = f.activities ? Matching.shownIn(preloaded !== undefined ? preloaded : await Matching.availabilityFor(userId), mode) : null;
    const t = { user: target, profile, settings, relation, availability };
    const opts = { verified: await Access.isVerified(userId), activities: f.activities };
    return mode === "friends" ? friendsCard(t, opts) : personCard(t, { ...opts, mode });
};

/** Matching contexts (services/matching.js) for a member and another person, for the two-way rules. */
const contextsFor = async (viewer, partnerId, flags) => {
    const mine = Users.expandProfile(await Users.getProfile(viewer.id));
    const theirs = Users.expandProfile(await Users.getProfile(partnerId));
    if (!mine || !theirs) return [null, null];
    return [await Matching.contextFor(viewer, mine, flags), await Matching.contextFor({ id: partnerId }, theirs, flags)];
};

/** Loads a connection the viewer belongs to, or 404. */
const myConnection = async (req) => {
    const id = H.id(req.params.connectionId, "connectionId");
    const conn = await getDb().prepare("SELECT * FROM connections WHERE id = ?").get(id);
    if (!conn || (conn.participant_a !== req.user.id && conn.participant_b !== req.user.id)) throw ApiError.notFound("Connection not found");
    if (await Access.isBlockedEitherWay(conn.participant_a, conn.participant_b)) throw ApiError.notFound("Connection not found");
    return conn;
};

// ---------------- Requests ----------------

const listRequests = async (req, res) => {
    const db = getDb();
    const receivedRows = await db.prepare("SELECT * FROM connection_requests WHERE recipient_id = ? AND status = 'pending' ORDER BY created_at DESC").all(req.user.id);
    const sentRows = await db.prepare("SELECT * FROM connection_requests WHERE sender_id = ? AND status = 'pending' ORDER BY created_at DESC").all(req.user.id);
    // Requests with someone blocked, or who hid their profile or left, wait until they return; so do
    // requests across the Casual line or in a mode that is now off for either person, until both fit
    // again. One rule for this list, Home and the badge (Access.requestsShownTo).
    const shown = await Access.requestsShownTo(req.user, [...receivedRows, ...sentRows]);
    const flags = shown.flags || await Matching.flagsFor(req.user);
    const keep = new Set(shown.rows.map((r) => r.id));
    const partnerIds = shown.rows.map((r) => (r.sender_id === req.user.id ? r.recipient_id : r.sender_id));
    const availability = flags.activities && partnerIds.length ? await Matching.activeAvailabilityAmong(partnerIds) : new Map();
    const item = async (r, partnerId) => {
        if (!keep.has(r.id)) return null;
        const mode = Matching.modeOfKind(r.mode);
        const person = await cardFor(req.user, partnerId, { mode, flags, profile: shown.profiles.get(partnerId), availability: availability.get(partnerId) || null });
        return person ? { id: r.id, person, message: r.message, createdAt: r.created_at, mode, activity: flags.activities ? Matching.activityRef(r.activity) : null } : null;
    };
    const received = [];
    for (const r of receivedRows) {
        const x = await item(r, r.sender_id);
        if (x) received.push(x);
    }
    const sent = [];
    for (const r of sentRows) {
        const x = await item(r, r.recipient_id);
        if (x) sent.push(x);
    }
    H.ok(res, { received, sent });
};

/** POST /requests { recipientId, message?, mode?, activity? } (5.10): interest in Date, a friend request in Friends. */
const sendRequest = async (req, res) => {
    const me = req.user;
    const recipientId = H.id(req.body?.recipientId, "recipientId");
    if (recipientId === me.id) throw ApiError.badRequest("You cannot send interest to yourself");
    const message = H.str(req.body?.message, "message", { max: 300, optional: true }) || "";
    // Older app versions send no mode: Date.
    const mode = req.body?.mode === undefined || req.body?.mode === null ? "date" : H.oneOf(req.body.mode, "mode", Matching.MODES);
    const activity = req.body?.activity === undefined || req.body?.activity === null || req.body?.activity === ""
        ? "" : H.oneOf(req.body.activity, "activity", Matching.ACTIVITY_KEYS);
    const flags = await Matching.flagsFor(me);
    if (mode === "friends" && !flags.friends) throw Matching.friendsOff();
    if (activity && !flags.activities) throw Matching.activitiesOff();
    const myProfile = Users.expandProfile(await Users.getProfile(me.id));
    if (!me.onboarding_completed) throw ApiError.badRequest("Please complete your profile before sending interest");
    if ((await Access.unavailableAmong([me.id])).size) {
        // Visibility hold (services/safety.js): no new interest until the team has reviewed a report.
        if (myProfile.visibilityHold) throw ApiError.conflict("You can't send interest right now because our team is reviewing a report about your profile. You can still talk with your connections.");
        throw ApiError.conflict("Your profile is hidden. Show your profile again in Discovery Settings to send interest.");
    }
    // Every request in the last 24 hours counts, also withdrawn and answered ones, so withdrawing and
    // sending again does not get round the limit.
    const since = new Date(Date.now() - DAY_MS).toISOString();
    const countSql = "SELECT COUNT(*) AS n FROM connection_requests WHERE sender_id = ? AND created_at >= ?";
    const limitReached = () => new ApiError(429, "RATE_LIMITED", "You have sent a lot of requests today. Please try again tomorrow.");
    // A quick look first; the count that decides is taken again below, with the insert.
    if (Number((await getDb().prepare(countSql).get(me.id, since)).n) >= requestsPerDay()) throw limitReached();
    const t = await Access.loadTarget(me, recipientId);
    const sender = await Matching.contextFor(me, myProfile, flags);
    if (!t || !(await Access.canViewProfile(me, myProfile, t, { mode, flags, viewerCtx: sender }))) throw ApiError.notFound("This profile is not available");
    // The recipient's side too: their Requests list shows a request only while the sender fits their
    // own choices in this mode (Access.requestsShownTo), so one that would be hidden is refused here.
    const recipient = Matching.contextOf({ id: t.user.id, profile: t.profile, settings: t.settings, casualConsent: t.casualConsent, work: t.work });
    if (!Matching.compatible(mode, recipient, sender, flags)) throw ApiError.notFound("This profile is not available");
    if (activity) {
        // One of their activities, or of their Free this week activities shown in this mode.
        const free = Matching.shownIn(await Matching.availabilityFor(recipientId), mode);
        const theirs = new Set([...Matching.activitiesOf(t.profile), ...(free?.activities || [])]);
        if (!theirs.has(activity)) throw ApiError.badRequest("Suggest one of the activities on their profile.", [{ field: "activity" }]);
    }
    const check = await Access.canSendRequest(me, myProfile, t, { verifiedSender: await Access.isVerified(me.id) });
    if (!check.ok) throw ApiError.conflict(check.reason);
    const id = generateId();
    const now = nowIso();
    // Count and insert together, so requests sent at the same moment cannot pass the limit: on
    // Postgres a lock per sender for the length of the transaction, on SQLite BEGIN IMMEDIATE.
    await getDb().transaction(async (tx) => {
        if (tx.isPostgres) await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`requests:${me.id}`);
        if (Number((await tx.prepare(countSql).get(me.id, since)).n) >= requestsPerDay()) throw limitReached();
        await tx.prepare("INSERT INTO connection_requests (id, sender_id, recipient_id, pair_key, message, status, created_at, updated_at, mode, activity) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)")
            .run(id, me.id, recipientId, H.pairKey(me.id, recipientId), message, now, now, mode, activity);
    });
    await notify(recipientId, { actorId: me.id, type: "request_received", refId: id, payload: { mode, activity } });
    await Rec.logEvent(me.id, recipientId, "interest", mode);
    H.ok(res, { id, status: "pending", mode }, 201);
};

const pendingRequest = async (req, role) => {
    const id = H.id(req.params.requestId, "requestId");
    const r = await getDb().prepare("SELECT * FROM connection_requests WHERE id = ?").get(id);
    const mine = r && (role === "recipient" ? r.recipient_id : r.sender_id) === req.user.id;
    if (!r || !mine || r.status !== "pending") throw ApiError.notFound("Request not found");
    return r;
};

const acceptRequest = async (req, res) => {
    const r = await pendingRequest(req, "recipient");
    if (await Access.isBlockedEitherWay(r.sender_id, r.recipient_id)) throw ApiError.notFound("Request not found");
    if ((await Access.unavailableAmong([r.sender_id])).size) throw ApiError.notFound("Request not found");
    // The two-way rules again, for the request's mode: a request across the Casual line, or in a mode
    // that is now off, cannot be accepted (it is hidden until both fit again).
    const mode = Matching.modeOfKind(r.mode);
    const flags = await Matching.flagsFor(req.user);
    const [me, sender] = await contextsFor(req.user, r.sender_id, flags);
    if (!me || !sender || !Matching.compatible(mode, me, sender, flags)) throw ApiError.notFound("Request not found");
    const kind = Matching.kindFor(mode, me.profile, sender.profile);
    const db = getDb();
    const now = nowIso();
    const updated = await db.prepare("UPDATE connection_requests SET status = 'accepted', updated_at = ? WHERE id = ? AND status = 'pending'").run(now, r.id);
    if (!updated || updated.changes !== 1) throw ApiError.conflict("This request was already answered");
    let conn = await db.prepare("SELECT * FROM connections WHERE pair_key = ?").get(r.pair_key);
    const rematch = Boolean(conn);
    if (conn) {
        // A previously closed connection starts again from the beginning, with the kind of this request.
        await db.prepare(`UPDATE connections SET status = 'active', stage = 'connect', kind = ?, journey_invite_by = NULL, journey_invite_at = NULL, journey_invite_status = '',
            paused_by = NULL, paused_at = NULL, closed_at = NULL, closed_by = NULL, updated_at = ? WHERE id = ?`).run(kind, now, conn.id);
        await db.prepare("DELETE FROM stage_completions WHERE connection_id = ?").run(conn.id);
        await db.prepare("DELETE FROM reflection_answers WHERE connection_id = ?").run(conn.id);
    } else {
        const id = generateId();
        await db.prepare("INSERT INTO connections (id, participant_a, participant_b, pair_key, status, stage, created_at, updated_at, kind) VALUES (?, ?, ?, ?, 'active', 'connect', ?, ?, ?)")
            .run(id, r.sender_id, r.recipient_id, r.pair_key, now, now, kind);
        conn = { id };
    }
    let chat = await db.prepare("SELECT id FROM chats WHERE connection_id = ?").get(conn.id);
    if (!chat) {
        chat = { id: generateId() };
        await db.prepare("INSERT INTO chats (id, connection_id, created_at) VALUES (?, ?, ?)").run(chat.id, conn.id, now);
    }
    await notify(r.sender_id, { actorId: r.recipient_id, type: "request_accepted", refId: conn.id, payload: { mode } });
    await Rec.logEvent(r.recipient_id, r.sender_id, "accept", mode);
    // Match episodes (services/activity/episodes.js, only while member activity is on): a rematch is a new episode.
    await Episodes.started({ connectionId: conn.id, kind: rematch ? "rematch" : "new", startedBy: r.recipient_id, at: now }).catch(() => {});
    H.ok(res, { connectionId: conn.id, chatId: chat.id, kind });
};

const declineRequest = async (req, res) => {
    const r = await pendingRequest(req, "recipient");
    await getDb().prepare("UPDATE connection_requests SET status = 'declined', updated_at = ? WHERE id = ?").run(nowIso(), r.id);
    H.ok(res, { status: "declined" });
};

const withdrawRequest = async (req, res) => {
    const r = await pendingRequest(req, "sender");
    await getDb().prepare("UPDATE connection_requests SET status = 'withdrawn', updated_at = ? WHERE id = ?").run(nowIso(), r.id);
    // A withdrawn request disappears for the other person too, including its notification.
    await getDb().prepare("DELETE FROM notifications WHERE recipient_id = ? AND type = 'request_received' AND ref_id = ?").run(r.recipient_id, r.id);
    H.ok(res, { status: "withdrawn" });
};

// ---------------- Connections ----------------

/**
 * One connection as `viewer` sees it. Friends and casual connections have no stage (blank fields)
 * and carry the journey suggestion instead (Matching.journeyInviteView).
 */
const connectionItem = async (viewer, conn, { flags, availability } = {}) => {
    const kind = conn.kind || "setu";
    const setu = Matching.usesJourney(kind);
    const f = flags || await Matching.flagsFor(viewer);
    const partnerId = otherId(conn, viewer.id);
    // A list passes Free this week loaded in bulk (a Map by member id); one connection loads its own.
    const person = await cardFor(viewer, partnerId, { mode: Matching.modeOfKind(kind), flags: f, ...(availability ? { availability: availability.get(partnerId) || null } : {}) });
    if (!person) return null;
    const chat = await getDb().prepare("SELECT id, last_message_at FROM chats WHERE connection_id = ?").get(conn.id);
    let journeyInvite = null;
    if (!setu) {
        const [me, partner] = await contextsFor(viewer, partnerId, f);
        journeyInvite = Matching.journeyInviteView(conn, viewer.id, me && partner ? Matching.journeyCheck(me, partner, f) : { ok: false });
    }
    return {
        id: conn.id,
        person,
        status: conn.status,
        kind,
        stage: setu ? conn.stage : "",
        stageIndex: setu ? J.STAGE_KEYS.indexOf(conn.stage) : -1,
        stageTitle: setu ? J.STAGES.find((s) => s.key === conn.stage)?.title || "" : "",
        journeyInvite,
        pausedAt: conn.paused_at,
        pausedByMe: conn.paused_by === viewer.id,
        closedAt: conn.closed_at,
        createdAt: conn.created_at,
        chatId: chat?.id || null,
        lastMessageAt: chat?.last_message_at || null
    };
};

const listConnections = async (req, res) => {
    const rows = await getDb().prepare("SELECT * FROM connections WHERE participant_a = ? OR participant_b = ? ORDER BY updated_at DESC").all(req.user.id, req.user.id);
    const blocked = await Access.blockedIdsFor(req.user.id);
    const flags = await Matching.flagsFor(req.user);
    const out = { active: [], paused: [], closed: [] };
    const shown = rows.filter((c) => !blocked.has(otherId(c, req.user.id)));
    const availability = flags.activities ? await Matching.activeAvailabilityAmong(shown.map((c) => otherId(c, req.user.id))) : new Map();
    for (const c of shown) {
        const item = await connectionItem(req.user, c, { flags, availability });
        if (item) (out[c.status] || out.active).push(item);
    }
    H.ok(res, out);
};

const getConnection = async (req, res) => H.ok(res, await connectionItem(req.user, await myConnection(req)));

const pauseConnection = async (req, res) => {
    const conn = await myConnection(req);
    if (conn.status !== "active") throw ApiError.conflict("Only an active connection can be paused");
    await getDb().prepare("UPDATE connections SET status = 'paused', paused_by = ?, paused_at = ?, updated_at = ? WHERE id = ?").run(req.user.id, nowIso(), nowIso(), conn.id);
    await notify(otherId(conn, req.user.id), { actorId: req.user.id, type: "connection_paused", refId: conn.id });
    H.ok(res, { status: "paused" });
};

const resumeConnection = async (req, res) => {
    const conn = await myConnection(req);
    if (conn.status !== "paused") throw ApiError.conflict("This connection is not paused");
    if (conn.paused_by && conn.paused_by !== req.user.id) throw ApiError.forbidden("Only the person who paused can resume. You can send them a message.");
    await getDb().prepare("UPDATE connections SET status = 'active', paused_by = NULL, paused_at = NULL, updated_at = ? WHERE id = ?").run(nowIso(), conn.id);
    await notify(otherId(conn, req.user.id), { actorId: req.user.id, type: "connection_resumed", refId: conn.id });
    H.ok(res, { status: "active" });
};

/**
 * Close (unmatch). Either person may close at any time, without giving a reason and without a
 * notification. The chat ends for both people (chatController answers 410 CHAT_CLOSED), and only
 * the person who closed can send interest again (Access.canSendRequest).
 */
const closeConnection = async (req, res) => {
    const conn = await myConnection(req);
    if (conn.status === "closed") return H.ok(res, { status: "closed" });
    const now = nowIso();
    await getDb().prepare("UPDATE connections SET status = 'closed', closed_at = ?, closed_by = ?, paused_by = NULL, paused_at = NULL, updated_at = ? WHERE id = ?")
        .run(now, req.user.id, now, conn.id);
    await Episodes.ended({ connectionId: conn.id, endedBy: req.user.id, endKind: "unmatched", at: now }).catch(() => {});
    H.ok(res, { status: "closed" });
};

// ---------------- Journey ----------------

const completionsFor = async (connId) => {
    const rows = await getDb().prepare("SELECT stage, user_id FROM stage_completions WHERE connection_id = ?").all(connId);
    const map = {};
    for (const r of rows) (map[r.stage] = map[r.stage] || new Set()).add(r.user_id);
    return map;
};

/** Stages, Reflect and sharing are only for Setu connections. */
const assertSetu = (conn) => {
    if (!Matching.usesJourney(conn.kind)) {
        throw new ApiError(409, "JOURNEY_NOT_USED", "This connection does not use the Setu journey. You can both choose to start it.");
    }
};

const journeyView = async (viewer, conn) => {
    const kind = conn.kind || "setu";
    // Friends and casual connections: the panel, with no stages (5.12).
    if (!Matching.usesJourney(kind)) {
        return { connection: await connectionItem(viewer, conn), kind, stages: [], currentStage: "", progress: { completed: 0, total: 0, percent: 0 } };
    }
    const partner = otherId(conn, viewer.id);
    const done = await completionsFor(conn.id);
    const currentIdx = J.STAGE_KEYS.indexOf(conn.stage);
    const stages = J.STAGES.map((s, i) => {
        const set = done[s.key] || new Set();
        const both = set.has(viewer.id) && set.has(partner);
        let status = i < currentIdx || both ? "completed" : i === currentIdx ? "current" : "locked";
        return { ...s, index: i, status, myDone: set.has(viewer.id), partnerDone: set.has(partner) };
    });
    const completed = stages.filter((s) => s.status === "completed").length;
    return {
        connection: await connectionItem(viewer, conn),
        kind,
        stages,
        currentStage: conn.stage,
        progress: { completed, total: J.STAGES.length, percent: Math.round((completed / J.STAGES.length) * 100) }
    };
};

const getJourney = async (req, res) => H.ok(res, await journeyView(req.user, await myConnection(req)));

const getStageContent = async (req, res) => {
    const stage = H.oneOf(req.params.stage, "stage", J.STAGE_KEYS);
    const meta = J.STAGES.find((s) => s.key === stage);
    H.ok(res, { ...meta, index: J.STAGE_KEYS.indexOf(stage), ...J.STAGE_CONTENT[stage] });
};

const answeredCount = async (connId, userId, stage) => (await getDb()
    .prepare("SELECT COUNT(*) AS n FROM reflection_answers WHERE connection_id = ? AND author_id = ? AND stage = ?").get(connId, userId, stage)).n;

const completeStage = async (req, res) => {
    const conn = await myConnection(req);
    assertSetu(conn);
    const stage = H.oneOf(req.params.stage, "stage", J.STAGE_KEYS);
    if (conn.status !== "active") throw ApiError.conflict("Resume this connection to continue the journey");
    if (stage !== conn.stage) throw ApiError.conflict("You can only complete the current stage");
    const qs = J.questionsFor(stage);
    if (qs.length && (await answeredCount(conn.id, req.user.id, stage)) < qs.length) {
        throw ApiError.badRequest(`Please answer all ${qs.length} questions first`);
    }
    const db = getDb();
    await db.prepare("INSERT INTO stage_completions (connection_id, stage, user_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (connection_id, stage, user_id) DO NOTHING")
        .run(conn.id, stage, req.user.id, nowIso());
    const partner = otherId(conn, req.user.id);
    const done = (await completionsFor(conn.id))[stage] || new Set();
    let advanced = false;
    if (done.has(partner)) {
        const nextIdx = J.STAGE_KEYS.indexOf(stage) + 1;
        if (nextIdx < J.STAGE_KEYS.length) {
            const r = await db.prepare("UPDATE connections SET stage = ?, updated_at = ? WHERE id = ? AND stage = ?").run(J.STAGE_KEYS[nextIdx], nowIso(), conn.id, stage);
            advanced = Boolean(r && r.changes === 1);
        }
        if (advanced) {
            for (const uid of [req.user.id, partner]) await notify(uid, { actorId: null, type: "stage_advanced", refId: conn.id, payload: { stage: J.STAGE_KEYS[nextIdx] } });
        }
    } else {
        await notify(partner, { actorId: req.user.id, type: "stage_completed", refId: conn.id, payload: { stage } });
    }
    const fresh = await db.prepare("SELECT * FROM connections WHERE id = ?").get(conn.id);
    H.ok(res, { advanced, waitingForPartner: !done.has(partner), journey: await journeyView(req.user, fresh) });
};

// ---------------- Reflect ----------------

const reflectStage = (req) => H.oneOf(req.query.stage || req.body?.stage || "reflect", "stage", ["reflect", "reflect_again"]);

const getReflect = async (req, res) => {
    const conn = await myConnection(req);
    assertSetu(conn);
    const stage = reflectStage(req);
    const partner = otherId(conn, req.user.id);
    const db = getDb();
    const rows = await db.prepare("SELECT * FROM reflection_answers WHERE connection_id = ? AND stage = ?").all(conn.id, stage);
    const done = (await completionsFor(conn.id))[stage] || new Set();
    const mine = {};
    const theirs = {};
    let partnerAnswered = 0;
    for (const r of rows) {
        const answer = { value: H.parseJson(r.value, r.value), otherText: r.other_text, sharing: r.sharing, updatedAt: r.updated_at };
        if (r.author_id === req.user.id) mine[r.question_key] = answer;
        else if (r.author_id === partner) {
            partnerAnswered += 1;
            // A partner's answer is visible only once they finished the stage and chose to share it.
            theirs[r.question_key] = done.has(partner) && r.sharing === "share" ? { value: answer.value, otherText: answer.otherText, shared: true } : { shared: false };
        }
    }
    const partnerUser = await Users.findById(partner);
    H.ok(res, {
        stage,
        questions: J.questionsFor(stage),
        answers: mine,
        partner: { id: partner, name: (await ShownName.of(partnerUser)) || "Member", answered: partnerAnswered, completed: done.has(partner), answers: theirs },
        completed: done.has(req.user.id),
        total: J.questionsFor(stage).length
    });
};

const saveAnswer = async (req, res) => {
    const conn = await myConnection(req);
    assertSetu(conn);
    const stage = reflectStage(req);
    if (conn.status !== "active") throw ApiError.conflict("Resume this connection to continue");
    const stageIdx = J.STAGE_KEYS.indexOf(stage);
    if (J.STAGE_KEYS.indexOf(conn.stage) < stageIdx) throw ApiError.conflict("This stage is not open yet");
    const q = J.questionsFor(stage).find((x) => x.key === req.params.questionKey);
    if (!q) throw ApiError.notFound("Question not found");
    let value;
    try {
        value = J.validateAnswer(q, req.body?.value, req.body?.otherText);
    } catch (e) {
        throw ApiError.badRequest(e.message);
    }
    const sharing = H.oneOf(req.body?.sharing || "keep_private", "sharing", J.SHARING);
    const otherText = H.str(req.body?.otherText, "otherText", { max: 200, optional: true }) || "";
    await getDb().prepare(`INSERT INTO reflection_answers (connection_id, author_id, question_key, stage, value, other_text, sharing, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (connection_id, author_id, stage, question_key) DO UPDATE SET value = excluded.value, other_text = excluded.other_text, sharing = excluded.sharing, updated_at = excluded.updated_at`)
        .run(conn.id, req.user.id, q.key, stage, JSON.stringify(value), otherText, sharing, nowIso());
    H.ok(res, { saved: true, answered: await answeredCount(conn.id, req.user.id, stage), total: J.questionsFor(stage).length });
};

/** Bulk-update sharing choices (used for answers marked "Share later"). */
const updateSharing = async (req, res) => {
    const conn = await myConnection(req);
    assertSetu(conn);
    const stage = reflectStage(req);
    const choices = H.plainObject(req.body?.sharing, "sharing");
    const keys = new Set(J.questionsFor(stage).map((q) => q.key));
    for (const [key, sharing] of Object.entries(choices)) {
        if (!keys.has(key)) continue;
        H.oneOf(sharing, "sharing", J.SHARING);
        await getDb().prepare("UPDATE reflection_answers SET sharing = ?, updated_at = ? WHERE connection_id = ? AND author_id = ? AND stage = ? AND question_key = ?")
            .run(sharing, nowIso(), conn.id, req.user.id, stage, key);
    }
    const partner = otherId(conn, req.user.id);
    if (Object.values(choices).includes("share")) await notify(partner, { actorId: req.user.id, type: "reflection_shared", refId: conn.id, payload: { stage } });
    H.ok(res, { updated: true });
};

// ---------------- Starting the Setu journey together (5.13) ----------------

const freshConnection = (id) => getDb().prepare("SELECT * FROM connections WHERE id = ?").get(id);
const invitationNotFound = () => ApiError.notFound("Invitation not found");

/** May these two start the Setu journey? The refusal names only the caller's own settings. */
const assertJourneyPossible = async (viewer, partnerId, flags) => {
    const [me, partner] = await contextsFor(viewer, partnerId, flags);
    const check = me && partner ? Matching.journeyCheck(me, partner, flags) : { ok: false, reason: "This is not possible at the moment." };
    if (!check.ok) throw new ApiError(409, "JOURNEY_NOT_POSSIBLE", check.reason);
};

/** POST /connections/:connectionId/journey-invite: suggest starting the Setu journey. */
const inviteJourney = async (req, res) => {
    const conn = await myConnection(req);
    if (Matching.usesJourney(conn.kind)) throw ApiError.conflict("This connection already uses the Setu journey.");
    if (conn.status !== "active") throw ApiError.conflict("Resume this connection first.");
    const flags = await Matching.flagsFor(req.user);
    const partnerId = otherId(conn, req.user.id);
    await assertJourneyPossible(req.user, partnerId, flags);
    if (conn.journey_invite_status === "pending") {
        throw new ApiError(409, "JOURNEY_INVITE_PENDING", "A suggestion to start the Setu journey is already waiting for an answer.");
    }
    // After a "Not now", the same person can suggest it again 14 days later.
    if (conn.journey_invite_status === "declined" && conn.journey_invite_by === req.user.id && conn.journey_invite_at) {
        const retryFrom = new Date(Date.parse(conn.journey_invite_at) + Matching.JOURNEY_REINVITE_DAYS * DAY_MS).toISOString();
        if (Date.now() < Date.parse(retryFrom)) {
            throw new ApiError(409, "JOURNEY_INVITE_TOO_SOON", `You can suggest it again from ${Matching.dateLabel(retryFrom)}.`, [{ retryFrom }]);
        }
    }
    const now = nowIso();
    const r = await getDb().prepare("UPDATE connections SET journey_invite_by = ?, journey_invite_at = ?, journey_invite_status = 'pending', updated_at = ? WHERE id = ? AND journey_invite_status <> 'pending'")
        .run(req.user.id, now, now, conn.id);
    if (!r || r.changes !== 1) throw new ApiError(409, "JOURNEY_INVITE_PENDING", "A suggestion to start the Setu journey is already waiting for an answer.");
    await notify(partnerId, { actorId: req.user.id, type: "journey_invite", refId: conn.id });
    H.ok(res, await connectionItem(req.user, await freshConnection(conn.id), { flags }));
};

/** POST /connections/:connectionId/journey-invite/accept: the other person starts it; the kind becomes setu. */
const acceptJourneyInvite = async (req, res) => {
    const conn = await myConnection(req);
    if (Matching.usesJourney(conn.kind) || conn.journey_invite_status !== "pending" || !conn.journey_invite_by || conn.journey_invite_by === req.user.id) {
        throw invitationNotFound();
    }
    if (conn.status !== "active") throw ApiError.conflict("Resume this connection first.");
    const flags = await Matching.flagsFor(req.user);
    const partnerId = otherId(conn, req.user.id);
    await assertJourneyPossible(req.user, partnerId, flags);
    const db = getDb();
    const now = nowIso();
    const r = await db.prepare(`UPDATE connections SET kind = 'setu', stage = 'connect', journey_invite_by = NULL, journey_invite_at = NULL, journey_invite_status = '', updated_at = ?
        WHERE id = ? AND journey_invite_status = 'pending'`).run(now, conn.id);
    if (!r || r.changes !== 1) throw invitationNotFound();
    // The journey starts from Connect, with nothing carried over.
    await db.prepare("DELETE FROM stage_completions WHERE connection_id = ?").run(conn.id);
    await db.prepare("DELETE FROM reflection_answers WHERE connection_id = ?").run(conn.id);
    await notify(req.user.id, { actorId: partnerId, type: "journey_started", refId: conn.id });
    await notify(partnerId, { actorId: req.user.id, type: "journey_started", refId: conn.id });
    H.ok(res, await journeyView(req.user, await freshConnection(conn.id)));
};

/**
 * DELETE /connections/:connectionId/journey-invite: withdrawn by the inviter (the fields are cleared,
 * with the notification), or "Not now" from the other person (kept as declined, from now, for the
 * 14-day rule).
 */
const cancelJourneyInvite = async (req, res) => {
    const conn = await myConnection(req);
    if (conn.journey_invite_status !== "pending" || !conn.journey_invite_by) throw invitationNotFound();
    const db = getDb();
    const now = nowIso();
    if (conn.journey_invite_by === req.user.id) {
        const r = await db.prepare("UPDATE connections SET journey_invite_by = NULL, journey_invite_at = NULL, journey_invite_status = '', updated_at = ? WHERE id = ? AND journey_invite_status = 'pending' AND journey_invite_by = ?")
            .run(now, conn.id, req.user.id);
        if (!r || r.changes !== 1) throw invitationNotFound();
        await db.prepare("DELETE FROM notifications WHERE recipient_id = ? AND type = 'journey_invite' AND ref_id = ?").run(otherId(conn, req.user.id), conn.id);
    } else {
        const r = await db.prepare("UPDATE connections SET journey_invite_status = 'declined', journey_invite_at = ?, updated_at = ? WHERE id = ? AND journey_invite_status = 'pending' AND journey_invite_by = ?")
            .run(now, now, conn.id, conn.journey_invite_by);
        if (!r || r.changes !== 1) throw invitationNotFound();
    }
    H.ok(res, await connectionItem(req.user, await freshConnection(conn.id)));
};

module.exports = {
    listRequests, sendRequest, acceptRequest, declineRequest, withdrawRequest,
    listConnections, getConnection, pauseConnection, resumeConnection, closeConnection,
    getJourney, getStageContent, completeStage, getReflect, saveAnswer, updateSharing,
    inviteJourney, acceptJourneyInvite, cancelJourneyInvite,
    myConnection, otherId, cardFor, journeyView
};
