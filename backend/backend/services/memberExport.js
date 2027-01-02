/**
 * "Download my data" (GET /me/export): everything Sambandh keeps about the signed-in
 * member, as readable JSON with one section per kind of data.
 *
 * It contains the member's own data, plus what they can already see of other people in the app and
 * nothing more: names follow the other person's name-sharing switch, messages from someone blocked
 * either way or from a closed chat are left out (the member's own messages are kept), a partner's
 * Reflect answers are never included, and reports about the member, notes by the team and anyone
 * else's private data never are. Image data is not included; photos are listed with their details.
 * Short-lived records that only make a rule work are not included either: one-time codes, email links,
 * daily email counts and passkey challenges (each valid for a day at most), and the Setu Guide's note that
 * a message was about danger (services/guideDangerNotes.js), which holds only a time, is used by the next
 * message and is deleted after 24 hours.
 */
const { getDb, nowIso } = require("../db");
const Users = require("../models/users");
const Settings = require("../models/settings");
const J = require("./journey");
const Consents = require("./consents");
const Retention = require("./retention");
const { parseJson } = require("../utils/helpers");
const Mfa = require("./mfa");
const TrustedDevices = require("./trustedDevices");
const LegacyImport = require("./legacyImport");
const Matching = require("./matching");
const GuideSamples = require("./guideSamples");

const SECTIONS = {
    account: "Your sign-in details and account status. Your password is never included.",
    profile: "Your profile as you entered it, including fields only you can see.",
    partnerPreferences: "The partner preferences you set.",
    photos: "Every image you uploaded that we still keep: profile photo, verification documents and report evidence. Details only, not the images.",
    settings: "All your settings, as the app shows them.",
    consents: "What you agreed to and when (terms, privacy policy, family access, verification review, Setu Guide data, Casual and Friends), including withdrawals.",
    interestRequests: "Interest requests you sent and received, with their notes. \"closed\" means the request ended without being accepted.",
    connections: "Your connections, their status and the Setu journey stages you completed.",
    conversations: "Your chats. Messages from the other person are included only while you can still read them in the app.",
    reflections: "Your own Reflect answers and who you chose to share each one with. Other people's answers are never included.",
    familyAccess: "Family members you invited, what each can see, and the status of each invitation.",
    guideConversations: "Your Setu Guide conversations that are still kept under your history retention setting.",
    guideNotesSent: "Notes you sent to the Setu Guide team on what would have helped, kept for 90 days, as the team sees them: emails, payment IDs, links, numbers and @handles removed.",
    guideQuestionsKept: "If you chose to help improve Setu Guide: the questions it did not understand that are still kept (90 days), as the team sees them: emails, payment IDs, links, numbers of 4 or more digits and @handles removed; anything else you typed, such as a name or an address, stays.",
    reportsFiled: "Reports you made. Reports about you are not included.",
    safetyCentre: "What you sent from the Safety Centre (requests for support and reports about a connection): your choices, your own words, the details you added, requests to withdraw or look again, and the status you see. The team's notes and findings are not included.",
    safetyNotices: "Private notices from the safety team delivered to you, with their wording as you saw it. Who or what they were about is not included.",
    blocks: "People you blocked.",
    savedProfiles: "Profiles you saved for later.",
    skippedProfiles: "Profiles you skipped.",
    verification: "Your verification requests and their outcome. Document photos are deleted after a decision or after the retention period.",
    accountStanding: "Decisions our team made about your account or content, and your requests for review.",
    notifications: "Your notifications.",
    supportTickets: "Messages you sent to support.",
    dataRequests: "Earlier downloads of your data.",
    activity: "Actions you took in Discover (viewed, saved, skipped, sent interest), used to order your suggestions.",
    membership: "Your membership periods, orders and payment outcomes, and any equivalent verification recorded for your price (the team's note is not included); what you used while limits applied (kept 31 days, or while a limit in total needs it), features the team opened for you and free access the team extended by choosing you, with the team's reasons. Sambandh does not store card or bank details.",
    membershipReminders: "Reminders that your access was about to end: which period, how many days before its end, and when. Each is kept for a year.",
    signInSecurity: "Whether an authenticator app is turned on, since when, and how many recovery codes are left. The app's secret key and the codes themselves are never included.",
    movedAccount: "If your account moved here from the earlier Sambandh service at your first sign-in: when it moved, and how many requests, connections, chats, messages and blocks from there are kept until the other member moves too. Empty if it did not.",
    matching: "What you are looking for, whether Date and Friends are on, your Friends profile, dealbreakers, your work choices (hiding from colleagues, meeting only people with a confirmed work email), activities, and Free this week if it is on now. Earlier Free this week entries are not kept.",
    personalisedMatchmaking: "Personalised matchmaking: what you described about your work and business, your life rhythm answers, the details you asked to have verified (without the documents, which are deleted after a decision), your verified credentials with their dates, the communities you joined or left, your quotes and what you accepted (nothing is charged), introductions arranged for you, your confidential requests to the team, and every decision with its explanation and your requests for review. Reviewers' notes are not included.",
    pen: "Your Pen profile and settings, everything you wrote (drafts, published, scheduled and removed, with revisions and the themes you chose), your responses, who you follow and who follows you, your Pen connections, close circle, saved items, collections, topics and featured publications, the kept-back handles you asked for with the team's answers, and any handle the team gave you. Other members appear by their Pen handle only.",
    knowledgeAndTraditions: "Only for people who work on Knowledge & traditions in the team console: your reviewer appointment (fields, languages, qualification and the public credit you agreed to), the reviews you recorded with your notes, and the versions of concepts and records you wrote. Empty for everyone else.",
    eventsAndCompetitions: "Events & Competitions in Pen: the events you registered for or were invited to as a partner, the rules version you accepted, your entries with what you wrote, your declarations, their state and outcome once results are announced, and any request for a review with its answer; the reviews you wrote as a reviewer (codes only, as you saw them), with any request you made to the safety team; institutions you coordinate and your applications to host. Other reviewers' scores, the team's safety notes and verification evidence are not included."
};

const firstNameShown = (user, settings) => {
    const first = Users.firstName(user);
    return settings?.privacy?.sharing?.name === false ? `${first.charAt(0)}.` : first;
};

const stageTitle = (key) => J.STAGES.find((s) => s.key === key)?.title || key;

/**
 * The full export for one member. Applies retention rules first so nothing past its period is included.
 * Settings are shown as the app shows them (GuideSamples.shown), and the questions kept to improve Setu
 * Guide as the team would see them (GuideSamples.forMember: redacted with today's rules, after deleting
 * those that may no longer be kept).
 */
const buildExport = async (userId) => {
    const uid = String(userId);
    const db = getDb();
    const all = (sql, ...args) => db.prepare(sql).all(...args);
    const settings = await Settings.getSettings(uid);
    await Retention.purgeGuideHistory(uid, settings);
    await Retention.purgeVerificationImagesForUser(uid);

    const u = await Users.findById(uid);
    const profile = Users.expandProfile(await Users.getProfile(uid)) || {};
    const { preferences = {}, ...profileFields } = profile;

    const requests = await all("SELECT * FROM connection_requests WHERE sender_id = ? OR recipient_id = ? ORDER BY created_at", uid, uid);
    const connections = await all("SELECT * FROM connections WHERE participant_a = ? OR participant_b = ? ORDER BY created_at", uid, uid);
    const blocksMade = await all("SELECT blocked_id, created_at FROM blocks WHERE blocker_id = ? ORDER BY created_at", uid);
    const blockedBy = new Set((await all("SELECT blocker_id AS id FROM blocks WHERE blocked_id = ?", uid)).map((r) => r.id));
    const blockedEitherWay = new Set([...blocksMade.map((b) => b.blocked_id), ...blockedBy]);
    const bookmarks = await all("SELECT target_id, created_at, mode FROM bookmarks WHERE user_id = ? ORDER BY created_at", uid);
    const skips = await all("SELECT target_id, created_at FROM skips WHERE user_id = ? ORDER BY created_at", uid);

    // Names of the other people involved, as the member sees them in the app.
    const otherIds = new Set();
    for (const r of requests) otherIds.add(r.sender_id === uid ? r.recipient_id : r.sender_id);
    for (const c of connections) otherIds.add(c.participant_a === uid ? c.participant_b : c.participant_a);
    for (const r of [...blocksMade.map((b) => b.blocked_id), ...bookmarks.map((b) => b.target_id), ...skips.map((s) => s.target_id)]) otherIds.add(r);
    const ids = [...otherIds];
    const people = ids.length ? await all(`SELECT * FROM users WHERE id IN (${ids.map(() => "?").join(", ")})`, ...ids) : [];
    const theirSettings = await Settings.getMany(ids);
    const names = Object.fromEntries(people.map((p) => [p.id, firstNameShown(p, theirSettings[p.id])]));
    const person = (id) => ({ memberId: id, name: names[id] || "Member" });

    const photos = await all("SELECT id, kind, mime, LENGTH(data) AS size, moderation_status, created_at FROM photos WHERE user_id = ? ORDER BY created_at", uid);
    const completions = await all("SELECT connection_id, stage, created_at FROM stage_completions WHERE user_id = ? ORDER BY created_at", uid);

    const conversations = [];
    for (const c of connections) {
        const chat = await db.prepare("SELECT * FROM chats WHERE connection_id = ?").get(c.id);
        if (!chat) continue;
        const other = c.participant_a === uid ? c.participant_b : c.participant_a;
        // The app no longer shows a chat that was closed or where either person blocked the other.
        const onlyMine = c.status === "closed" || blockedEitherWay.has(other);
        const rows = await all("SELECT sender_id, text, read_at, created_at FROM messages WHERE chat_id = ? ORDER BY created_at, id", chat.id);
        conversations.push({
            chatId: chat.id,
            connectionId: c.id,
            with: person(other),
            mutedByYou: parseJson(chat.muted_by, []).includes(uid),
            otherPersonsMessagesIncluded: !onlyMine,
            messages: rows.filter((m) => m.sender_id === uid || !onlyMine).map((m) => (m.sender_id === uid
                ? { from: "you", text: m.text, sentAt: m.created_at }
                : { from: "them", text: m.text, sentAt: m.created_at, readByYouAt: m.read_at || null }))
        });
    }

    const reflections = (await all("SELECT * FROM reflection_answers WHERE author_id = ? ORDER BY connection_id, stage, question_key", uid)).map((r) => {
        const conn = connections.find((c) => c.id === r.connection_id);
        const q = J.questionsFor(r.stage).find((x) => x.key === r.question_key);
        return {
            connectionId: r.connection_id,
            with: conn ? person(conn.participant_a === uid ? conn.participant_b : conn.participant_a) : null,
            stage: stageTitle(r.stage),
            question: q?.prompt || r.question_key,
            answer: parseJson(r.value, r.value),
            otherText: r.other_text,
            sharing: r.sharing,
            updatedAt: r.updated_at
        };
    });

    const guideConversations = [];
    for (const c of await all("SELECT * FROM guide_conversations WHERE user_id = ? ORDER BY created_at", uid)) {
        const messages = await all("SELECT role, text, created_at FROM guide_messages WHERE conversation_id = ? ORDER BY created_at, id", c.id);
        guideConversations.push({
            id: c.id, title: c.title, topic: c.topic, connectionId: c.connection_id, createdAt: c.created_at, updatedAt: c.updated_at,
            messages: messages.map((m) => ({ from: m.role === "user" ? "you" : "Setu Guide (automated suggestions)", text: m.text, at: m.created_at }))
        });
    }

    const notifications = (await all("SELECT type, actor_id, ref_id, payload, read_at, created_at FROM notifications WHERE recipient_id = ? ORDER BY created_at", uid))
        .filter((n) => !n.actor_id || !blockedEitherWay.has(n.actor_id))
        .map((n) => ({ type: n.type, details: parseJson(n.payload, {}), read: Boolean(n.read_at), createdAt: n.created_at }));

    const familyKeys = ["basicProfile", "photos", "partnerPreferences"];
    const keepPermissions = (p) => Object.fromEntries(Object.entries(parseJson(p, {})).filter(([k]) => familyKeys.includes(k)));

    return {
        exportedAt: nowIso(),
        about: {
            description: "Everything Sambandh keeps about you, as of the time above. Dates are in UTC (ISO 8601).",
            sections: SECTIONS
        },
        account: {
            id: u.id, username: u.username, name: u.display_name, email: u.email, emailVerified: Boolean(u.email_verified),
            phone: u.phone || "", phoneVerified: Boolean(u.phone_verified), status: u.status, role: u.role || "member",
            onboardingCompleted: Boolean(u.onboarding_completed), lastActiveAt: u.last_active_at || null, createdAt: u.created_at, updatedAt: u.updated_at
        },
        profile: profileFields,
        partnerPreferences: preferences,
        photos: photos.map((p) => ({
            id: p.id, kind: p.kind, type: p.mime, approxSizeKb: Math.max(1, Math.round((Number(p.size) || 0) * 0.75 / 1024)), uploadedAt: p.created_at,
            inUseAsProfilePhoto: p.id === profile.avatarPhotoId, waitingForReview: p.id === profile.pendingPhotoId, review: p.moderation_status || "approved"
        })),
        settings: await GuideSamples.shown(uid, settings),
        consents: await Consents.list(uid),
        interestRequests: {
            // The app never tells a sender that their interest was declined, or that the other person
            // blocked them, so those requests show as "closed" here too.
            sent: requests.filter((r) => r.sender_id === uid).map((r) => ({
                id: r.id, to: person(r.recipient_id), note: r.message, sentAt: r.created_at, mode: r.mode || "date", activity: Matching.activityRef(r.activity),
                status: r.status === "declined" || (r.status === "withdrawn" && blockedBy.has(r.recipient_id)) ? "closed" : r.status,
                acceptedAt: r.status === "accepted" ? r.updated_at : null
            })),
            // Likewise a request its sender withdrew simply ends for the person who received it.
            received: requests.filter((r) => r.recipient_id === uid).map((r) => ({
                id: r.id, from: person(r.sender_id), note: blockedEitherWay.has(r.sender_id) ? null : r.message, receivedAt: r.created_at,
                mode: r.mode || "date", activity: blockedEitherWay.has(r.sender_id) ? null : Matching.activityRef(r.activity),
                status: r.status === "withdrawn" ? "closed" : r.status,
                answeredAt: ["accepted", "declined"].includes(r.status) ? r.updated_at : null
            }))
        },
        connections: connections.map((c) => ({
            id: c.id, with: person(c.participant_a === uid ? c.participant_b : c.participant_a), status: c.status, kind: c.kind || "setu",
            // Friends and casual connections have no journey stage.
            stage: Matching.usesJourney(c.kind) ? stageTitle(c.stage) : "",
            pausedByYou: c.paused_by === uid, closedByYou: c.closed_by === uid, createdAt: c.created_at, pausedAt: c.paused_at || null, closedAt: c.closed_at || null,
            stagesYouCompleted: completions.filter((s) => s.connection_id === c.id).map((s) => ({ stage: stageTitle(s.stage), completedAt: s.created_at }))
        })),
        conversations,
        reflections,
        familyAccess: (await all("SELECT * FROM family_members WHERE owner_id = ? ORDER BY created_at", uid)).map((f) => ({
            id: f.id, relationship: f.relationship, invitedBy: f.method, contact: f.contact, note: f.message, status: f.status,
            canSee: keepPermissions(f.permissions), acceptedAt: f.accepted_at || null, createdAt: f.created_at, updatedAt: f.updated_at
        })),
        guideConversations,
        guideNotesSent: await require("./guideFeedback").forMember(uid),
        guideQuestionsKept: await GuideSamples.forMember(uid),
        reportsFiled: (await all("SELECT id, content_type, reason, details, photo_ids, status, created_at FROM reports WHERE reporter_id = ? ORDER BY created_at", uid)).map((r) => ({
            id: r.id, about: r.content_type, reason: r.reason, details: r.details, evidencePhotos: parseJson(r.photo_ids, []).length, status: r.status, createdAt: r.created_at
        })),
        safetyCentre: await require("./activity/concerns").exportFor(uid),
        safetyNotices: (await require("./activity/notices").forMember(uid)).map((n) => ({ title: n.title, text: n.text, deliveredAt: n.at, corrected: n.corrected })),
        blocks: blocksMade.map((b) => ({ ...person(b.blocked_id), blockedAt: b.created_at })),
        savedProfiles: bookmarks.map((b) => ({ ...person(b.target_id), savedAt: b.created_at, mode: b.mode || "date" })),
        skippedProfiles: skips.map((s) => ({ ...person(s.target_id), skippedAt: s.created_at })),
        verification: (await all("SELECT * FROM verifications WHERE user_id = ? ORDER BY created_at", uid)).map((v) => ({
            id: v.id, type: v.type, document: v.doc_type, status: v.status, detailsYouEntered: parseJson(v.details, {}), noteFromReviewer: v.reviewer_note,
            documentPhotosKept: parseJson(v.photo_ids, []).length, documentPhotosDeletedAt: v.images_deleted_at || null, submittedAt: v.created_at, updatedAt: v.updated_at
        })),
        accountStanding: {
            decisions: (await all("SELECT id, action, guideline, status, created_at FROM moderation_actions WHERE user_id = ? ORDER BY created_at", uid))
                .map((a) => ({ id: a.id, action: a.action, guideline: a.guideline, status: a.status, createdAt: a.created_at })),
            reviewRequests: (await all("SELECT id, type, message, status, reply, created_at, decided_at FROM appeals WHERE user_id = ? ORDER BY created_at", uid))
                .map((a) => ({ id: a.id, type: a.type, message: a.message, status: a.status, reply: a.reply, createdAt: a.created_at, decidedAt: a.decided_at || null }))
        },
        notifications,
        supportTickets: (await all("SELECT id, kind, category, subject, message, status, created_at FROM support_tickets WHERE user_id = ? ORDER BY created_at", uid))
            .map((t) => ({ id: t.id, kind: t.kind, category: t.category, subject: t.subject, message: t.message, status: t.status, createdAt: t.created_at })),
        dataRequests: (await all("SELECT id, status, created_at FROM data_requests WHERE user_id = ? ORDER BY created_at", uid))
            .map((d) => ({ id: d.id, status: d.status, requestedAt: d.created_at })),
        activity: (await all("SELECT type, target_id, created_at, mode FROM rec_events WHERE user_id = ? ORDER BY created_at", uid))
            .map((e) => ({ action: e.type, memberId: e.target_id, at: e.created_at, mode: e.mode || "date" })),
        membership: {
            periods: (await all("SELECT id, duration, source, order_id, starts_at, ends_at, status, created_at FROM memberships WHERE user_id = ? ORDER BY starts_at", uid))
                .map((m) => ({ id: m.id, duration: m.duration, source: m.source, orderId: m.order_id || null, startsAt: m.starts_at, endsAt: m.ends_at, status: m.status })),
            orders: (await all("SELECT id, duration, amount_minor, standard_minor, currency, status, provider, policy_version, created_at, paid_at, refunded_at FROM membership_orders WHERE user_id = ? ORDER BY created_at", uid))
                .map((o) => ({ id: o.id, duration: o.duration, amountMinor: o.amount_minor, standardMinor: o.standard_minor, currency: o.currency, status: o.status, provider: o.provider, policyVersion: o.policy_version, createdAt: o.created_at, paidAt: o.paid_at || null, refundedAt: o.refunded_at || null })),
            equivalentVerification: (await all("SELECT id, action_group, expires_at, revoked_at, created_at FROM membership_grants WHERE user_id = ? ORDER BY created_at", uid))
                .map((g) => ({ id: g.id, step: g.action_group, recordedAt: g.created_at, expiresAt: g.expires_at || null, revokedAt: g.revoked_at || null })),
            waitlistSince: (await all("SELECT created_at FROM membership_waitlist WHERE user_id = ?", uid))[0]?.created_at || null,
            limitUsage: (await all("SELECT feature, day, COUNT(*) AS count FROM entitlement_uses WHERE user_id = ? GROUP BY feature, day ORDER BY day, feature", uid))
                .map((u) => ({ feature: u.feature, day: u.day, count: Number(u.count) })),
            featuresOpened: (await all("SELECT feature, reason, expires_at, revoked_at, created_at FROM entitlement_overrides WHERE user_id = ? ORDER BY created_at", uid))
                .map((o) => ({ feature: o.feature, reason: o.reason, openedAt: o.created_at, until: o.expires_at, endedAt: o.revoked_at || null })),
            // Free access the team extended by choosing them one by one, with the team's reason (services/freeAccess.js).
            extensions: await require("./freeAccess").exportFor(uid)
        },
        // Reminders that access was about to end (membership_reminders): which period, how many days before its end, and when.
        membershipReminders: await require("./membership").remindersFor(uid),
        // The device tokens themselves are never included (only their hashes are stored).
        signInSecurity: { ...(await Mfa.status(uid)), trustedDevices: await TrustedDevices.list(uid) },
        // Devices with push notifications on: label and dates (the push addresses and keys are left out).
        pushDevices: await require("./push").exportFor(uid),
        // Passkeys: name, provider and dates (the public keys and credential IDs are left out; the private keys never reach us).
        passkeys: await require("./passkeys").exportFor(uid),
        movedAccount: await LegacyImport.exportFor(uid),
        matching: await Matching.exportFor(uid),
        personalisedMatchmaking: await matchmakingExport(uid),
        pen: await penExport(uid),
        eventsAndCompetitions: await require("./utsav/participation").exportFor(uid),
        knowledgeAndTraditions: await require("./heritage/review").exportFor(uid)
    };
};

/**
 * Personalised matchmaking (services/matchmaking): the member's own records. Reviewers' notes, evidence
 * details and the other person's answers to an introduction are left out; introductions name the other
 * person by first name only, as the app shows them.
 */
const matchmakingExport = async (uid) => {
    const db = getDb();
    const rows = (sql) => db.prepare(sql).all(uid);
    const intros = await db.prepare("SELECT * FROM matchmaking_introductions WHERE user_a = ? OR user_b = ? ORDER BY created_at").all(uid, uid);
    const others = new Map();
    for (const i of intros) {
        const other = i.user_a === uid ? i.user_b : i.user_a;
        if (!others.has(other)) others.set(other, Users.firstName(await Users.findById(other)));
    }
    return {
        business: parseJson((await rows("SELECT details FROM matchmaking_business WHERE user_id = ?"))[0]?.details, null),
        applications: (await rows("SELECT id, community_key, dimensions, claims, evidence, status, message, created_at, decided_at, images_deleted_at FROM matchmaking_applications WHERE user_id = ? ORDER BY created_at"))
            .map((a) => ({ id: a.id, community: a.community_key, dimensions: parseJson(a.dimensions, []), whatYouSaid: parseJson(a.claims, {}), documentTypes: parseJson(a.evidence, []).map((e) => e.docType), status: a.status, reviewerMessage: a.message, sentAt: a.created_at, decidedAt: a.decided_at, documentsDeletedAt: a.images_deleted_at })),
        credentials: (await rows("SELECT id, dimension, value, status, method, reason, verified_at, expires_at, revoked_at, created_at FROM matchmaking_credentials WHERE user_id = ? ORDER BY created_at"))
            .map((c) => ({ id: c.id, dimension: c.dimension, verified: parseJson(c.value, {}), status: c.status, method: c.method, reason: c.reason, verifiedAt: c.verified_at, expiresAt: c.expires_at, revokedAt: c.revoked_at, recordedAt: c.created_at })),
        communities: (await rows("SELECT community_key, source, interested_at, joined_at, left_at, discoverable FROM matchmaking_members WHERE user_id = ? ORDER BY created_at"))
            .map((m) => ({ community: m.community_key, source: m.source, interestedAt: m.interested_at, joinedAt: m.joined_at, leftAt: m.left_at, shown: Number(m.discoverable) === 1 })),
        access: (await rows("SELECT id, plan_key, community_key, source, starts_at, ends_at, revoked_at FROM matchmaking_entitlements WHERE user_id = ? ORDER BY created_at"))
            .map((e) => ({ id: e.id, plan: e.plan_key, community: e.community_key, source: e.source, startsAt: e.starts_at, endsAt: e.ends_at, endedAt: e.revoked_at })),
        quotes: (await rows("SELECT id, plan_key, plan_version, community_key, options, billing_country, lines, subtotal_minor, tax, total_minor, currency, display, status, activation, terms_version, valid_until, accepted_at, declined_at, withdrawn_at, explanation, created_at FROM matchmaking_quotes WHERE user_id = ? ORDER BY created_at"))
            .map((q) => ({ id: q.id, plan: q.plan_key, planVersion: Number(q.plan_version), community: q.community_key, options: parseJson(q.options, {}), billingCountry: q.billing_country, lines: parseJson(q.lines, []), subtotalMinor: Number(q.subtotal_minor), tax: parseJson(q.tax, {}), totalMinor: Number(q.total_minor), currency: q.currency, shownIn: parseJson(q.display, {}), status: q.status, activation: q.activation, termsVersion: q.terms_version, validUntil: q.valid_until, acceptedAt: q.accepted_at, declinedAt: q.declined_at, withdrawnAt: q.withdrawn_at, explanation: q.explanation, issuedAt: q.created_at })),
        introductions: intros.map((i) => {
            const side = i.user_a === uid ? "a" : "b";
            return { id: i.id, community: i.community_key, with: others.get(side === "a" ? i.user_b : i.user_a), noteForYou: side === "a" ? i.note_a : i.note_b, yourAnswer: i[`${side}_answer`] || null, status: i.status, proposedAt: i.created_at };
        }),
        privateRequests: (await rows("SELECT id, kind, message, status, reply, answered_at, created_at FROM matchmaking_requests WHERE user_id = ? ORDER BY created_at"))
            .map((r) => ({ id: r.id, kind: r.kind, message: r.message, status: r.status, reply: r.reply, answeredAt: r.answered_at, sentAt: r.created_at })),
        decisions: (await rows("SELECT id, kind, outcome, explanation, policy_version, appeal_status, appeal_message, appeal_reply, appealed_at, appeal_decided_at, created_at FROM matchmaking_decisions WHERE user_id = ? AND member_visible = 1 ORDER BY created_at"))
            .map((d) => ({ id: d.id, kind: d.kind, outcome: d.outcome, explanation: d.explanation, policyVersion: Number(d.policy_version), at: d.created_at, review: d.appeal_status ? { status: d.appeal_status, yourMessage: d.appeal_message, reply: d.appeal_reply, askedAt: d.appealed_at, answeredAt: d.appeal_decided_at } : null }))
    };
};

/** Everything the member has on Pen. People appear by Pen handle, never by account id. */
const penExport = async (uid) => {
    const db = getDb();
    const profile = await db.prepare("SELECT handle, display_name, bio, hide_counts, default_audience, default_responses, link_dating, public_consent_at, created_at, updated_at FROM pen_profiles WHERE user_id = ?").get(uid);
    if (!profile) return { profile: null };
    const handles = async (sql, ...params) => (await db.prepare(sql).all(...params)).map((r) => ({ handle: r.handle, since: r.created_at }));
    const publications = await db.prepare(`SELECT id, kind, title, body, summary, language, topics, template, audience, index_consent_at, responses, ownership, source_credit,
        ai_assistance, status, published_at, first_published_at, edited_at, removed_reason, appreciations_count, responses_count, created_at, updated_at
        FROM pen_publications WHERE author_id = ? AND deleted_at IS NULL ORDER BY created_at`).all(uid);
    const ids = publications.map((p) => p.id);
    const revisions = ids.length ? await db.prepare(`SELECT publication_id, title, body, note, created_at FROM pen_revisions WHERE publication_id IN (${ids.map(() => "?").join(", ")}) ORDER BY created_at`).all(...ids) : [];
    const themes = ids.length ? await db.prepare(`SELECT publication_id, concept_key FROM pen_publication_themes WHERE publication_id IN (${ids.map(() => "?").join(", ")}) ORDER BY position`).all(...ids) : [];
    return {
        profile,
        publications: publications.map((p) => ({ ...p, topics: JSON.parse(p.topics || "[]"), themes: themes.filter((t) => t.publication_id === p.id).map((t) => t.concept_key), revisions: revisions.filter((r) => r.publication_id === p.id).map(({ publication_id: _, ...r }) => r) })),
        responses: await db.prepare("SELECT id, publication_id, parent_id, body, status, created_at FROM pen_responses WHERE author_id = ? AND status <> 'deleted' ORDER BY created_at").all(uid),
        following: await handles("SELECT pp.handle, f.created_at FROM pen_follows f JOIN pen_profiles pp ON pp.user_id = f.followee_id WHERE f.follower_id = ? ORDER BY f.created_at", uid),
        followers: await handles("SELECT pp.handle, f.created_at FROM pen_follows f JOIN pen_profiles pp ON pp.user_id = f.follower_id WHERE f.followee_id = ? ORDER BY f.created_at", uid),
        connections: (await db.prepare(`SELECT pc.status, pc.created_at, pc.responded_at, pc.requester_id = ? AS sent, pp.handle FROM pen_connections pc
            JOIN pen_profiles pp ON pp.user_id = CASE WHEN pc.requester_id = ? THEN pc.addressee_id ELSE pc.requester_id END
            WHERE (pc.requester_id = ? OR pc.addressee_id = ?) AND pc.status IN ('pending', 'accepted')`).all(uid, uid, uid, uid))
            .map((c) => ({ handle: c.handle, status: c.status, sentByYou: Boolean(c.sent), since: c.responded_at || c.created_at })),
        closeCircle: await handles("SELECT pp.handle, c.created_at FROM pen_close_circle c JOIN pen_profiles pp ON pp.user_id = c.member_id WHERE c.owner_id = ? ORDER BY c.created_at", uid),
        muted: await handles("SELECT pp.handle, m.created_at FROM pen_mutes m JOIN pen_profiles pp ON pp.user_id = m.muted_id WHERE m.user_id = ? ORDER BY m.created_at", uid),
        appreciated: await db.prepare("SELECT publication_id, created_at FROM pen_appreciations WHERE user_id = ? ORDER BY created_at").all(uid),
        saved: await db.prepare("SELECT publication_id, created_at FROM pen_saves WHERE user_id = ? ORDER BY created_at").all(uid),
        hidden: await db.prepare("SELECT publication_id, created_at FROM pen_hidden WHERE user_id = ? ORDER BY created_at").all(uid),
        reposts: await db.prepare("SELECT publication_id, note, created_at FROM pen_reposts WHERE user_id = ? ORDER BY created_at").all(uid),
        collections: await Promise.all((await db.prepare("SELECT id, title, description, created_at FROM pen_collections WHERE owner_id = ? ORDER BY created_at").all(uid))
            .map(async (c) => ({ ...c, items: (await db.prepare("SELECT publication_id, added_at FROM pen_collection_items WHERE collection_id = ? ORDER BY added_at").all(c.id)) }))),
        topics: (await db.prepare("SELECT topic FROM pen_topic_follows WHERE user_id = ? ORDER BY topic").all(uid)).map((r) => r.topic),
        featured: (await db.prepare("SELECT publication_id FROM pen_featured WHERE user_id = ? ORDER BY position").all(uid)).map((r) => r.publication_id),
        // Kept-back handles they asked for, with the team's answers, and handles the team gave them (services/pen/handles.js).
        handles: await require("./pen/handles").exportFor(uid)
    };
};

module.exports = { buildExport, SECTIONS };
