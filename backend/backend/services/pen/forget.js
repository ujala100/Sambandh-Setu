/**
 * Removing a member from Pen: "Leave Pen" (DELETE /api/pen/me) and account deletion
 * (models/users.js deleteUserCompletely) both call forgetMember inside their transaction.
 */
const ph = (n) => Array.from({ length: n }, () => "?").join(", ");

/** Deletes all Pen data of a member and corrects the counts on other people's publications. */
const forgetMember = async (tx, uid) => {
    const touched = (await tx.prepare(`SELECT publication_id AS id FROM pen_appreciations WHERE user_id = ?
        UNION SELECT publication_id AS id FROM pen_responses WHERE author_id = ?`).all(uid, uid)).map((r) => r.id);
    const own = (await tx.prepare("SELECT id FROM pen_publications WHERE author_id = ?").all(uid)).map((r) => r.id);
    if (own.length) {
        await tx.prepare(`DELETE FROM notifications WHERE substr(type, 1, 4) = 'pen_' AND ref_id IN (${ph(own.length)})`).run(...own);
        await tx.prepare("DELETE FROM pen_publications WHERE author_id = ?").run(uid);
    }
    for (const [table, col] of [["pen_appreciations", "user_id"], ["pen_responses", "author_id"], ["pen_reposts", "user_id"], ["pen_saves", "user_id"],
        ["pen_hidden", "user_id"], ["pen_mutes", "user_id"], ["pen_mutes", "muted_id"], ["pen_follows", "follower_id"], ["pen_follows", "followee_id"],
        ["pen_topic_follows", "user_id"], ["pen_close_circle", "owner_id"], ["pen_close_circle", "member_id"], ["pen_audience_members", "user_id"],
        ["pen_contributors", "user_id"], ["pen_featured", "user_id"], ["pen_collections", "owner_id"]]) {
        await tx.prepare(`DELETE FROM ${table} WHERE ${col} = ?`).run(uid);
    }
    await tx.prepare("DELETE FROM pen_connections WHERE requester_id = ? OR addressee_id = ?").run(uid, uid);
    await tx.prepare("DELETE FROM notifications WHERE substr(type, 1, 4) = 'pen_' AND (actor_id = ? OR recipient_id = ?)").run(uid, uid);
    await require("./handles").forgetMember(tx, uid);
    await tx.prepare("DELETE FROM pen_profiles WHERE user_id = ?").run(uid);
    const others = touched.filter((id) => !own.includes(id));
    if (others.length) {
        await tx.prepare(`UPDATE pen_publications SET
            appreciations_count = (SELECT COUNT(*) FROM pen_appreciations a WHERE a.publication_id = pen_publications.id),
            responses_count = (SELECT COUNT(*) FROM pen_responses r WHERE r.publication_id = pen_publications.id AND r.status = 'visible')
            WHERE id IN (${ph(others.length)})`).run(...others);
    }
};

module.exports = { forgetMember };
