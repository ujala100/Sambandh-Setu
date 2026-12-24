/**
 * Where Pen and dating meet, and only when the member chose it (pen_profiles.link_dating = 1).
 *
 * - On Pen, a reader who may already see the author's dating profile under the author's dating
 *   privacy settings gets "View profile" and "Express interest privately" (the existing interest
 *   request in Connections). Nobody else learns that the author uses dating at all.
 * - On the dating profile, people who may see it get a Pen section: the author's handle and up to
 *   three featured publications they are allowed to read.
 * Followers, appreciations and Pen connections never change who sees whom in dating.
 */
const Users = require("../../models/users");
const Access = require("../access");
const { datingBlock } = require("../eligibility");
const Profiles = require("./profiles");
const Audience = require("./audience");
const Views = require("./views");
const Social = require("./social");
const { getDb } = require("../../db");

/** For a reader on Pen. Returns null unless every condition holds. */
const datingLinkFor = async (viewerUser, authorProfile) => {
    if (!viewerUser || !authorProfile?.link_dating || String(viewerUser.id) === authorProfile.user_id) return null;
    const myProfile = Users.expandProfile(await Users.getProfile(viewerUser.id));
    // The reader must be able to use dating themselves (18+, onboarded, email confirmed when required).
    if (datingBlock(viewerUser, myProfile?.dateOfBirth)) return null;
    const t = await Access.loadTarget(viewerUser, authorProfile.user_id);
    if (!t || !(await Access.canViewProfile(viewerUser, myProfile, t))) return null;
    let interest = { ok: false, reason: null };
    if (t.relation === "none" || t.relation === "closed") {
        interest = await Access.canSendRequest(viewerUser, myProfile, t, { verifiedSender: await Access.isVerified(viewerUser.id) });
    }
    return {
        profileId: authorProfile.user_id,
        relation: t.relation,
        canSendInterest: Boolean(interest.ok),
        interestNote: interest.ok ? null : interest.reason || null
    };
};

/**
 * The Pen section of a dating profile (GET /people/:userId), for a viewer who passed canViewProfile.
 * Null when the member has not connected Pen with their dating profile.
 */
const sectionForDatingProfile = async (viewerUser, targetId) => {
    const prof = await Profiles.byUser(targetId);
    if (!prof || !prof.link_dating) return null;
    const viewer = await Audience.viewerOf(viewerUser);
    const ids = await Social.featuredIds(targetId);
    const readable = await Audience.readableIds(viewer, ids);
    const rows = ids.filter((id) => readable.has(id)).length
        ? await getDb().prepare(`SELECT * FROM pen_publications WHERE id IN (${ids.filter((id) => readable.has(id)).map(() => "?").join(", ")})`).all(...ids.filter((id) => readable.has(id)))
        : [];
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    const featured = await Views.items(viewer, ids.filter((id) => byId[id]).map((id) => byId[id]));
    const vis = Audience.visibleWhere(viewer);
    const count = await getDb().prepare(`SELECT COUNT(*) AS n FROM ${Audience.FROM} WHERE ${vis.sql} AND p.author_id = ?`).get(...vis.params, String(targetId));
    return { ...Profiles.byline(prof), featured, publications: Number(count?.n || 0) };
};

module.exports = { datingLinkFor, sectionForDatingProfile };
