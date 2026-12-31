const { getDb, nowIso } = require("../db");
const ShownName = require("../services/shownName");
const Access = require("../services/access");
const H = require("../utils/helpers");
// The words of each notification are shared with push notifications (services/push.js).
const { TEXT } = require("../services/notificationText");

const listNotifications = async (req, res) => {
    const rows = await getDb().prepare("SELECT * FROM notifications WHERE recipient_id = ? ORDER BY created_at DESC LIMIT 100").all(req.user.id);
    const blocked = await Access.blockedIdsFor(req.user.id);
    // Named as their cards name them: the first initial while a person keeps their name to themselves.
    // Pen and Events & Competitions (utsav_update) speak in pen names: never the account or its dating name.
    const penLike = (type) => type.startsWith("pen_") || type === "utsav_update";
    const names = await ShownName.ofMany(rows.filter((r) => r.actor_id && !penLike(r.type) && !blocked.has(r.actor_id)).map((r) => r.actor_id));
    const items = [];
    for (const r of rows) {
        if (r.actor_id && blocked.has(r.actor_id)) continue;
        const fn = TEXT[r.type];
        if (!fn) continue;
        const payload = H.parseJson(r.payload, {});
        // Pen notifications never carry the account id behind a pen name.
        const pen = penLike(r.type);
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
