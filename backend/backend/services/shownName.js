/**
 * The name other members see of a person: the first name, or only its first letter while the person
 * keeps their name to themselves (Settings > Privacy & Visibility > Profile information sharing >
 * Name: "When off, only your first initial is shown"). Cards (services/views.js), the bell, push
 * notifications, Home, the journey, the Setu Guide and the blocked list all name people through here,
 * so the switch holds everywhere and a surname never reaches another member.
 */
const { getDb } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");

/** `sharing`: the person's own privacy.sharing settings. The initial is a whole character, never half of one. */
const shown = (user, sharing) => {
    const first = Users.firstName(user);
    return sharing?.name === false ? `${Array.from(first)[0]}.` : first;
};

/** The shown name of one member, from their row or id; "" when there is no such member. */
const of = async (userOrId) => {
    const user = userOrId && typeof userOrId === "object" ? userOrId : await Users.findById(String(userOrId || ""));
    if (!user) return "";
    const settings = await Settings.getSettings(user.id);
    return shown(user, settings.privacy?.sharing);
};

/** Shown names of many members in two queries: { id: name }. Ids with no member are left out. */
const ofMany = async (ids) => {
    const unique = [...new Set(ids.filter(Boolean).map(String))];
    if (!unique.length) return {};
    const rows = await getDb().prepare(`SELECT id, display_name FROM users WHERE id IN (${unique.map(() => "?").join(",")})`).all(...unique);
    const settings = await Settings.getMany(rows.map((r) => r.id));
    return Object.fromEntries(rows.map((r) => [r.id, shown(r, settings[r.id]?.privacy?.sharing)]));
};

module.exports = { shown, of, ofMany };
