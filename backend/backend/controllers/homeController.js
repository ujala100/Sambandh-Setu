/**
 * Home dashboard: current connection, items needing attention, journey summary and preferences.
 * Everything here is real data; nothing is filled in when it is missing.
 */
const { getDb } = require("../db");
const Users = require("../models/users");
const Access = require("../services/access");
const ShownName = require("../services/shownName");
const J = require("../services/journey");
const Membership = require("../services/membership");
const FreeAccess = require("../services/freeAccess");
const { freeWords, freeAccessDays } = require("../services/notificationText");
const Matching = require("../services/matching");
const { cardFor, otherId, journeyView } = require("./connectionController");
const H = require("../utils/helpers");

const getHome = async (req, res) => {
    const db = getDb();
    const me = req.user;
    const blocked = await Access.blockedIdsFor(me.id);
    const conns = (await db.prepare("SELECT * FROM connections WHERE (participant_a = ? OR participant_b = ?) AND status = 'active' ORDER BY updated_at DESC").all(me.id, me.id))
        .filter((c) => !blocked.has(otherId(c, me.id)));
    // "Current Connection" and "Your Journey" follow the Setu journey: friends and casual connections are left out.
    const setuConns = conns.filter((c) => Matching.usesJourney(c.kind));
    const profile = Users.expandProfile(await Users.getProfile(me.id));
    const flags = await Matching.flagsFor(me);

    let current = null;
    if (setuConns.length) {
        const c = setuConns[0];
        const person = await cardFor(me, otherId(c, me.id), { flags });
        const chat = await db.prepare("SELECT id FROM chats WHERE connection_id = ?").get(c.id);
        const journey = await journeyView(me, c);
        current = { connectionId: c.id, chatId: chat?.id || null, person, stage: c.stage, stageTitle: J.STAGES.find((s) => s.key === c.stage)?.title, journey };
    }

    const attention = [];
    const pendingRows = await db.prepare("SELECT id, sender_id, recipient_id, mode FROM connection_requests WHERE recipient_id = ? AND status = 'pending'").all(me.id);
    // Same rule as the Requests list and the badge: nothing from blocked people, or from people who hid
    // their profile or left, and nothing across the Casual line or in a mode that is now off.
    const received = (await Access.requestsShownTo(me, pendingRows, { flags, profile })).rows;
    if (received.length) {
        const s = received.length > 1 ? "s" : "";
        const allFriends = received.every((r) => r.mode === "friends");
        attention.push(allFriends
            ? { key: "requests", icon: "requests", title: `${received.length} new friend request${s}`, description: "Someone would like to be friends.", target: "requests" }
            : { key: "requests", icon: "requests", title: `${received.length} new interest request${s}`, description: "Someone has shown interest in you.", target: "requests" });
    }
    const pendingFamily = (await db.prepare("SELECT COUNT(*) AS n FROM family_members WHERE owner_id = ? AND status = 'pending'").get(me.id)).n;
    if (pendingFamily) {
        attention.push({ key: "family", icon: "family", title: "Family invitation pending", description: `${pendingFamily} family member${pendingFamily > 1 ? "s have" : " has"} not responded yet.`, target: "family" });
    }
    for (const c of setuConns) {
        const done = await db.prepare("SELECT user_id FROM stage_completions WHERE connection_id = ? AND stage = ?").all(c.id, c.stage);
        const partner = otherId(c, me.id);
        if (done.some((d) => d.user_id === partner) && !done.some((d) => d.user_id === me.id)) {
            const name = (await ShownName.of(partner)) || "Someone";
            attention.push({ key: `stage-${c.id}`, icon: "journey", title: `${name} is waiting on you`, description: `They completed the ${J.STAGES.find((s) => s.key === c.stage)?.title} stage.`, target: "journey", connectionId: c.id });
        }
    }
    // Same chats as the Chats list: not closed (unmatched) and nobody blocked either way.
    const unreadChats = (await db.prepare(`SELECT COUNT(DISTINCT m.chat_id) AS n FROM messages m JOIN chats ch ON ch.id = m.chat_id JOIN connections c ON c.id = ch.connection_id
        WHERE (c.participant_a = ? OR c.participant_b = ?) AND c.status <> 'closed' AND m.sender_id <> ? AND m.read_at IS NULL
        AND ${Access.notBlockedSql("m.sender_id")}`).get(me.id, me.id, me.id, me.id, me.id)).n;
    if (unreadChats) attention.push({ key: "chats", icon: "chat", title: `Unread messages in ${unreadChats} chat${unreadChats > 1 ? "s" : ""}`, description: "Reply when you are ready.", target: "chats" });

    if ((await Membership.idCheckAdvice(me.id)).recommended) {
        attention.push({ key: "verify", icon: "verify", title: "Verify your identity", description: "Highly recommended after paying for a membership. It is not required.", target: "verification" });
    }

    // Free first month (services/membership.js): told when it starts, before it ends, and once it has ended.
    const access = await Membership.accessState(me);
    if (access.required && !access.paymentsOpen) {
        // Payments off and free access set to end: limits instead of a payment page, and a way to ask for more time.
        await Membership.remindIfEnding(me.id, access);
        const daysLeft = access.until ? Math.max(0, Math.ceil((Date.parse(access.until) - Date.now()) / 86400000)) : 0;
        const lifetime = Boolean(access.until && access.until >= "9999-01-01");
        if (!access.active && access.neverStarted) {
            attention.unshift({ key: "membership", icon: "membership", title: "You don't have free access", description: "Some features have limits for now. Nothing is charged, and you can ask the team for free access in Membership.", target: "membership" });
        } else if (!access.active) {
            const title = access.endedSource === "purchase" ? "Your membership has ended" : "Your complimentary access has ended";
            attention.unshift({ key: "membership", icon: "membership", title, description: "You can request an extension while memberships are being introduced. Nothing is charged, and your chats, safety tools and account stay as they are.", target: "membership" });
        } else if (!lifetime && access.until && daysLeft <= 5) {
            attention.unshift({ key: "membership", icon: "membership", title: `Your complimentary access ends ${daysLeft <= 1 ? "within a day" : `in ${daysLeft} days`}`, description: "After that, some features have limits. Nothing is charged, and you can ask for more time in Membership.", target: "membership" });
        }
    } else if (access.required) {
        await Membership.remindIfEnding(me.id, access);
        const daysLeft = access.until ? Math.max(0, Math.ceil((Date.parse(access.until) - Date.now()) / 86400000)) : 0;
        const what = "discovering people, sending interest and sending messages need a membership. Your chats, safety tools and account stay free.";
        // Called a month only when it lasts 30 days (the Super admin sets its length).
        const free = freeWords(freeAccessDays(access.intro, (await FreeAccess.loadPolicy()).defaultDays));
        if (!access.active) {
            attention.unshift({ key: "membership", icon: "membership", title: access.endedIntro ? `Your ${free.name} has ended` : "Your membership has ended", description: `Now ${what}`, target: "membership" });
        } else if (daysLeft <= 5) {
            attention.unshift({ key: "membership", icon: "membership", title: `${access.introOnly ? `Your ${free.name}` : "Your membership"} ends ${daysLeft <= 1 ? "within a day" : `in ${daysLeft} days`}`, description: `After that, ${what}`, target: "membership" });
        } else if (access.introOnly && access.intro && Date.now() - Date.parse(access.intro.startsAt) < 7 * 86400000) {
            attention.push({ key: "membership", icon: "membership", title: `Your ${free.first} ${free.is} free`, description: `${daysLeft} days left. After that, ${what}`, target: "membership" });
        }
    }

    const comp = Users.completeness(me, profile);
    // One-time check-in after the new Looking for choices and Friends, until Settings > Matching is saved or confirmed.
    if (!profile.matching?.reviewedAt) {
        attention.push({ key: "matching", icon: "matching", title: "Check what you are looking for", description: "We added more choices and Friends. Make sure your choice still fits.", target: "matching" });
    }
    if (!profile.avatarPhotoId && !profile.pendingPhotoId) attention.push({ key: "photo", icon: "photo", title: "Add a profile photo", description: "A clear photo helps people get to know you.", target: "photo" });

    H.ok(res, {
        firstName: Users.firstName(me),
        photoUrl: Users.photoUrl(profile.avatarPhotoId),
        current,
        activeCount: conns.length,
        attention,
        preferencesSummary: profile.preferences?.summary || "",
        hasPreferences: Object.keys(profile.preferences || {}).length > 0,
        completeness: comp,
        stages: J.STAGES.map(({ key, title, short }) => ({ key, title, short }))
    });
};

module.exports = { getHome };
