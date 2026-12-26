const { getDb, generateId, nowIso } = require("../db");
const Settings = require("../models/settings");

const CATEGORY = {
    request_received: "requests",
    request_accepted: "requests",
    message: "messages",
    stage_completed: "journey",
    stage_advanced: "journey",
    reflection_shared: "journey",
    connection_paused: "journey",
    connection_resumed: "journey",
    // Starting the Setu journey together from a friends or casual connection (services/matching.js).
    journey_invite: "journey",
    journey_started: "journey",
    family_accepted: "family",
    family_declined: "family",
    verification_update: "safety",
    report_received: "safety",
    report_reviewed: "safety",
    support_reply: "safety",
    moderation_action: "safety",
    appeal_decided: "safety",
    // Pen: one switch for all of it (Settings > Notifications > Pen).
    pen_follow: "pen",
    pen_appreciation: "pen",
    pen_response: "pen",
    pen_reply: "pen",
    pen_connection_request: "pen",
    pen_connection_accepted: "pen",
    pen_invite: "pen"
};

/**
 * Creates an in-app notification if the recipient allows that category. Never throws.
 * `essential`: a decision about the member's own account or content (a warning, a removal, an
 * appeal result). It is always delivered, whatever their notification settings.
 */
const notify = async (recipientId, { actorId = null, type, refId = null, payload = {}, essential = false }) => {
    try {
        const settings = await Settings.getSettings(recipientId);
        const category = CATEGORY[type];
        if (!essential && settings.notifications.inApp === false) return;
        if (!essential && category && settings.notifications[category] === false) return;
        await getDb().prepare(`INSERT INTO notifications (id, recipient_id, actor_id, type, ref_id, payload, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`)
            .run(generateId(), String(recipientId), actorId ? String(actorId) : null, type, refId, JSON.stringify(payload), nowIso());
    } catch (error) {
        console.error("Notification insert failed: type=%s code=%s", type, error.code || "none");
    }
};

module.exports = { notify };
