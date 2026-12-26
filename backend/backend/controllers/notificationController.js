const { getDb, nowIso } = require("../db");
const Users = require("../models/users");
const Access = require("../services/access");
const J = require("../services/journey");
const Matching = require("../services/matching");
const H = require("../utils/helpers");

/** " They suggested a walk." when a request suggested one of the recipient's activities. */
const suggested = (p) => (p.activity && Matching.activityPhrase(p.activity) ? ` They suggested ${Matching.activityPhrase(p.activity)}.` : "");

const TEXT = {
    // A request's mode decides the words: interest in Date, a friend request in Friends.
    request_received: (n, p) => (p.mode === "friends"
        ? { title: `${n} would like to be friends`, body: `View their profile and respond when you are ready.${suggested(p)}`, target: "requests" }
        : { title: `${n} is interested in you`, body: `View their profile and respond when you are ready.${suggested(p)}`, target: "requests" }),
    request_accepted: (n, p) => (p.mode === "friends"
        ? { title: `${n} accepted your friend request`, body: `You are connected as friends. Say hello when you are ready.${suggested(p)}`, target: "connection" }
        : { title: `${n} accepted your interest`, body: `You are now connected. Say hello when you are ready.${suggested(p)}`, target: "connection" }),
    // Starting the Setu journey together from a friends or casual connection.
    journey_invite: (n) => ({ title: `${n} suggested starting the Setu journey`, body: "Open your connection to answer.", target: "connection" }),
    journey_started: (n) => ({ title: `You and ${n} started the Setu journey`, body: "The Connect stage is open.", target: "journey" }),
    message: (n) => ({ title: `New message from ${n}`, body: "Open the chat to reply.", target: "chat" }),
    stage_completed: (n, p) => ({ title: `${n} completed the ${stageTitle(p.stage)} stage`, body: "Complete it too when you are ready to move on together.", target: "journey" }),
    stage_advanced: (n, p) => ({ title: `You both moved to ${stageTitle(p.stage)}`, body: "A new stage of your journey is open.", target: "journey" }),
    reflection_shared: (n) => ({ title: `${n} shared reflections with you`, body: "See the answers they chose to share.", target: "journey" }),
    connection_paused: (n) => ({ title: `${n} paused your connection`, body: "They are taking some time. There is no rush.", target: "connection" }),
    connection_resumed: (n) => ({ title: `${n} resumed your connection`, body: "You can continue your journey together.", target: "connection" }),
    family_accepted: (n, p) => ({ title: `Your ${String(p.relationship || "family member").toLowerCase()} accepted your invitation`, body: "They can now view the information you selected.", target: "family" }),
    family_declined: (n, p) => ({ title: `Your ${String(p.relationship || "family member").toLowerCase()} declined the invitation`, body: "You can invite them again later.", target: "family" }),
    report_reviewed: (n, p) => reportReviewed(p),
    // Free first month (services/membership.js).
    membership_intro: (n, p) => ({ title: "Your first month on Sambandh is free", body: `It lasts ${Number(p.days) || 30} days. After that, discovering people, sending interest and sending messages need a membership. Your chats, safety tools and account stay free.`, target: "membership" }),
    membership_ending: (n, p) => ({ title: p.intro ? "Your free month ends soon" : "Your membership ends soon", body: "After it ends, discovering people, sending interest and sending messages need a membership. Your chats, safety tools and account stay free.", target: "membership" }),
    support_reply: (n, p) => ({ title: `Support update on ${p.reference || "your request"}`, body: p.reply || "Your support request has been resolved.", target: "support" }),
    // Only identity verification shows a badge to other members.
    verification_update: (n, p) => ({ title: p.status === "verified" ? "Your verification is complete" : "Your verification needs attention", body: p.status !== "verified" ? "Open Verification to see what to do next." : p.type === "identity" || !p.type ? "A person from our team checked your document. A verified badge now shows on your profile." : "A person from our team checked the document you sent.", target: "verification" }),
    moderation_action: (n, p) => moderationText(p),
    appeal_decided: (n, p) => appealText(p),
    // Pen names come from the payload: Pen never shows the account name behind a pen name.
    pen_follow: (n, p) => ({ title: `${penName(p)} followed you on Pen`, body: "They will see your publications in their Pen feed. Following never opens chat.", target: "pen_author" }),
    pen_appreciation: (n, p) => ({ title: Number(p.count) > 1 ? `${p.count} people appreciated ${quoted(p.title, "your publication")}` : `Someone appreciated ${quoted(p.title, "your publication")}`, body: "Pen shows you a count, never names.", target: "pen_publication" }),
    pen_response: (n, p) => ({ title: `${penName(p)} responded to ${quoted(p.title, "your publication")}`, body: "Open it on Pen to read and reply.", target: "pen_publication" }),
    pen_reply: (n, p) => ({ title: `${penName(p)} replied to your response`, body: p.title ? `On ${quoted(p.title, "")}.` : "Open it on Pen to read it.", target: "pen_publication" }),
    pen_connection_request: (n, p) => ({ title: `${penName(p)} would like to connect on Pen`, body: "Connected members can share work with each other. A Pen connection does not open chat.", target: "pen_connections" }),
    pen_connection_accepted: (n, p) => ({ title: `${penName(p)} accepted your Pen connection`, body: "You can now share work with each other on Pen.", target: "pen_author" }),
    pen_invite: (n, p) => ({ title: `${penName(p)} invited you to co-author ${quoted(p.title, "a publication")}`, body: "Accept or decline in Pen > Invitations.", target: "pen_invitations" })
};

const penName = (p) => (p.penName ? String(p.penName) : "A member");
const quoted = (title, fallback) => (title ? `“${String(title).slice(0, 80)}”` : fallback);

/** The reporter learns whether action was taken, never what it was. */
const reportReviewed = (p) => {
    if (p.result === "action_taken") return { title: "We reviewed your report", body: "We reviewed your report and took action under our Community Guidelines. Thank you for telling us.", target: "safety" };
    if (p.result === "no_violation") return { title: "We reviewed your report", body: "We reviewed your report and didn't find a violation of our Community Guidelines. You can still block this person at any time.", target: "safety" };
    return { title: "Your report has been reviewed", body: "Thank you for helping keep Sambandh safe.", target: "safety" };
};

const REVIEW_HINT = "If you think this is a mistake, you can ask for a review.";
const moderationText = (p) => {
    const rule = p.guidelineTitle ? `${p.guidelineTitle}: ${p.guidelineText || ""} ` : "";
    if (p.action === "warning") return { title: `Warning: ${p.guidelineTitle || "Community Guidelines"}`, body: `${p.guidelineText || "Please follow our Community Guidelines."} Breaking the guidelines again can lead to suspension. ${REVIEW_HINT}`, target: "appeal" };
    // Removed from Casual by the team (services/matching.js endCasual); the rest of the account is unchanged.
    if (p.action === "casual_restricted") return { title: "You can no longer use Casual", body: `It broke our Community Guidelines. ${rule}You can still use Date and Friends. ${REVIEW_HINT}`, target: "appeal" };
    const removed = Array.isArray(p.removed) ? p.removed : [];
    if (p.pending) return { title: "Your new photo wasn't approved", body: `It doesn't follow our Community Guidelines. ${rule}Your profile is otherwise unchanged, and you can upload a different photo. ${REVIEW_HINT}`, target: "appeal" };
    const what = removed.includes("pen_publication") ? `your Pen publication${p.title ? ` ${quoted(p.title, "")}` : ""}` : removed.includes("pen_response") ? "your response on Pen"
        : removed.includes("photo") && removed.includes("bio") ? "your profile photo and introduction" : removed.includes("bio") ? "your profile introduction" : "your profile photo";
    return { title: `We removed ${what}`, body: `It broke our Community Guidelines. ${rule}${REVIEW_HINT}`, target: "appeal" };
};

const appealText = (p) => {
    const reply = p.reply ? ` ${p.reply}` : "";
    if (p.decision === "overturned") {
        if (p.type === "suspension") return { title: "Your account has been restored", body: `We reviewed your request and lifted the suspension.${reply}`, target: "appeal" };
        if (p.type === "warning") return { title: "We removed the warning", body: `We reviewed your request and removed the warning from your account.${reply}`, target: "appeal" };
        if (p.type === "casual_restricted") return { title: "You can use Casual again", body: `We reviewed your request and lifted the restriction. You can choose Casual again in Settings > Matching.${reply}`, target: "appeal" };
        const back = !p.restored ? "" : p.restoredWhat === "pen_publication" ? " Your publication is back on Pen." : p.restoredWhat === "pen_response" ? " Your response is back on Pen." : " Your photo is back on your profile.";
        return { title: "We reversed our decision", body: `We reviewed your request and reversed the removal.${back}${reply}`, target: "appeal" };
    }
    return { title: "We reviewed your request", body: `We reviewed your request and the decision stays in place.${reply}`, target: "appeal" };
};
const stageTitle = (key) => J.STAGES.find((s) => s.key === key)?.title || "next";

const listNotifications = async (req, res) => {
    const rows = await getDb().prepare("SELECT * FROM notifications WHERE recipient_id = ? ORDER BY created_at DESC LIMIT 100").all(req.user.id);
    const blocked = await Access.blockedIdsFor(req.user.id);
    const names = {};
    const items = [];
    for (const r of rows) {
        if (r.actor_id && blocked.has(r.actor_id)) continue;
        if (r.actor_id && !r.type.startsWith("pen_") && !(r.actor_id in names)) names[r.actor_id] = Users.firstName(await Users.findById(r.actor_id));
        const fn = TEXT[r.type];
        if (!fn) continue;
        const payload = H.parseJson(r.payload, {});
        // Pen notifications never carry the account id behind a pen name.
        const pen = r.type.startsWith("pen_");
        items.push({ id: r.id, type: r.type, refId: r.ref_id, actorId: pen ? null : r.actor_id, ...fn(names[r.actor_id] || "Someone", payload), payload, createdAt: r.created_at, read: Boolean(r.read_at) });
    }
    H.ok(res, { items, unread: items.filter((i) => !i.read).length });
};

const unreadCount = async (req, res) => {
    // Counted like the list: nothing from a blocked person (either way).
    const r = await getDb().prepare(`SELECT COUNT(*) AS n FROM notifications WHERE recipient_id = ? AND read_at IS NULL
        AND (actor_id IS NULL OR (${Access.notBlockedSql("actor_id")}))`).get(req.user.id, req.user.id, req.user.id);
    H.ok(res, { unread: Number(r.n) });
};

const markRead = async (req, res) => {
    await getDb().prepare("UPDATE notifications SET read_at = ? WHERE id = ? AND recipient_id = ?").run(nowIso(), H.id(req.params.notificationId, "notificationId"), req.user.id);
    H.ok(res, { read: true });
};

const markAllRead = async (req, res) => {
    await getDb().prepare("UPDATE notifications SET read_at = ? WHERE recipient_id = ? AND read_at IS NULL").run(nowIso(), req.user.id);
    H.ok(res, { read: true });
};

module.exports = { listNotifications, unreadCount, markRead, markAllRead };
