/**
 * Dating: member data rights and privacy. "Download my data" is complete and holds nothing private
 * about anyone else, deleting an account cleans every table, Guide history follows the retention
 * setting, verification photos are deleted after a decision or the retention period, family
 * access needs (and records) consent, private Reflect answers stay private, consents are recorded
 * at sign-up, and Setu Guide replies are labelled as automated suggestions.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member, PW } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let db;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
    db = require("../db").getDb();
});
after(async () => { await api.stop(); });

const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
const png = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64");
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();
const newId = () => crypto.randomBytes(12).toString("hex");

const connect = async (a, b) => {
    const sent = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id, message: "Hello from a test" } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: b.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    return accepted.data; // { connectionId, chatId }
};

const say = async (m, chatId, text) => {
    const r = await api.call("POST", `/chats/${chatId}/messages`, { token: m.token, body: { text } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
};

/** A private Reflect answer by `author`, with the stage marked complete so only "sharing" decides. */
const privateAnswer = async (connectionId, author, text) => {
    await db.prepare(`INSERT INTO reflection_answers (connection_id, author_id, question_key, stage, value, other_text, sharing, updated_at)
        VALUES (?, ?, 'q1_marriage_priorities', 'reflect', ?, '', 'keep_private', ?)`).run(connectionId, author.id, JSON.stringify([text]), new Date().toISOString());
    await db.prepare("INSERT INTO stage_completions (connection_id, stage, user_id, created_at) VALUES (?, 'reflect', ?, ?)").run(connectionId, author.id, new Date().toISOString());
};

let boss = null;
const superAdmin = async () => {
    if (boss) return boss;
    const m = await member(api.call);
    assert.equal((await api.call("POST", "/admin/claim", { token: m.token, body: { key: KEY } })).status, 200);
    boss = m;
    return m;
};

// ---------------- Download my data ----------------

test("data export: every section is present, readable, and holds only what the member may see", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    const { connectionId, chatId } = await connect(a, b);
    await say(a, chatId, "A's own message");
    await say(b, chatId, "B's reply to A");
    await privateAnswer(connectionId, b, "B private reflection text");
    await privateAnswer(connectionId, a, "A own reflection text");
    // A report about A, made by B: never part of A's export.
    await db.prepare("INSERT INTO reports (id, reporter_id, reported_user_id, content_type, reason, details, created_at) VALUES (?, ?, ?, 'user', 'spam', ?, ?)")
        .run(newId(), b.id, a.id, "B's report details about A", new Date().toISOString());
    await api.call("POST", "/guide/chat", { token: a.token, body: { intent: "conversation_ideas" } });

    const r = await api.call("GET", "/me/export", { token: a.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const data = r.data;
    const { SECTIONS } = require("../services/memberExport");
    for (const key of Object.keys(SECTIONS)) assert.ok(key in data, `section ${key} is present`);
    assert.deepEqual(Object.keys(data.about.sections).sort(), Object.keys(SECTIONS).sort(), "every section is explained");
    assert.equal(data.account.email, a.email);
    assert.equal(data.account.password_hash, undefined);
    assert.ok(data.settings.privacy && data.profile.dateOfBirth);
    assert.ok(data.matching && data.matching.modes && Array.isArray(data.matching.activities), "the matching section is exported");

    const kinds = data.consents.map((c) => c.kind);
    assert.ok(kinds.includes("terms_of_service") && kinds.includes("privacy_policy"), "sign-up consents are recorded");
    assert.ok(data.consents.every((c) => c.version && c.at), "each consent has a version and a time");

    assert.equal(data.interestRequests.sent.length, 1);
    assert.equal(data.connections.length, 1);
    const convo = data.conversations[0];
    assert.ok(convo.messages.some((m) => m.from === "you" && m.text === "A's own message"));
    assert.ok(convo.messages.some((m) => m.from === "them" && m.text === "B's reply to A"), "messages A can read in the app are included");
    assert.equal(data.reflections.length, 1, "only A's own Reflect answers");
    assert.deepEqual(data.reflections[0].answer, ["A own reflection text"]);
    assert.ok(data.guideConversations.length >= 1);
    assert.ok(data.guideConversations[0].messages.some((m) => /automated suggestions/.test(m.from)), "Guide replies are labelled in the export");

    const text = JSON.stringify(data);
    assert.ok(!text.includes("B private reflection text"), "another member's private reflection is never exported");
    assert.ok(!text.includes("B's report details about A"), "reports about the member are not exported");
    assert.ok(!text.includes(b.email), "another member's contact details are not exported");
    assert.ok(!text.includes("data:image"), "image data is not included");

    // B blocks A: B's messages then leave A's export, A's own stay.
    assert.equal((await api.call("POST", "/blocks", { token: b.token, body: { userId: a.id } })).status < 300, true);
    const after = (await api.call("GET", "/me/export", { token: a.token })).data;
    const c2 = after.conversations[0];
    assert.equal(c2.otherPersonsMessagesIncluded, false);
    assert.ok(c2.messages.every((m) => m.from === "you"));
});

// ---------------- Account deletion ----------------

const USER_COLUMNS = [
    ["profiles", "user_id"], ["photos", "user_id"], ["user_settings", "user_id"], ["connection_requests", "sender_id"], ["connection_requests", "recipient_id"],
    ["connections", "participant_a"], ["connections", "participant_b"], ["stage_completions", "user_id"], ["reflection_answers", "author_id"],
    ["messages", "sender_id"], ["notifications", "recipient_id"], ["notifications", "actor_id"], ["bookmarks", "user_id"], ["bookmarks", "target_id"],
    ["skips", "user_id"], ["skips", "target_id"], ["blocks", "blocker_id"], ["blocks", "blocked_id"], ["reports", "reporter_id"], ["reports", "reported_user_id"],
    ["family_members", "owner_id"], ["verifications", "user_id"], ["support_tickets", "user_id"], ["data_requests", "user_id"], ["consents", "user_id"],
    ["guide_conversations", "user_id"], ["rec_events", "user_id"], ["rec_events", "target_id"], ["moderation_actions", "user_id"], ["appeals", "user_id"],
    ["safety_signals", "subject_id"], ["otps", "subject"], ["users", "id"]
];

const rowsAbout = async (userId) => {
    const out = {};
    for (const [table, column] of USER_COLUMNS) {
        const n = Number((await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`).get(userId)).n);
        if (n) out[`${table}.${column}`] = n;
    }
    return out;
};

test("account deletion removes the member's data from every table and ends every session", async () => {
    const leaving = await member(api.call, { settings: OPEN, email: "privacy-leaving@example.com" });
    const other = await member(api.call, { settings: OPEN });
    const third = await member(api.call, { settings: OPEN });
    const { connectionId, chatId } = await connect(leaving, other);
    await say(leaving, chatId, "message from the leaving member");
    await say(other, chatId, "reply from the other member");
    await privateAnswer(connectionId, leaving, "leaving member reflection");
    await api.call("POST", `/people/${third.id}/bookmark`, { token: leaving.token });
    // Saved by someone else (a block would remove it, so it is written directly).
    await db.prepare("INSERT INTO bookmarks (user_id, target_id, created_at) VALUES (?, ?, ?)").run(other.id, leaving.id, new Date().toISOString());
    await api.call("POST", "/blocks", { token: third.token, body: { userId: leaving.id } });
    assert.equal((await api.call("POST", "/me/photo", { token: leaving.token, body: { dataUrl: png } })).status, 201);
    assert.equal((await api.call("POST", "/family/invites", { token: leaving.token, body: { method: "link", relationship: "Mother", consent: true } })).status, 201);
    assert.equal((await api.call("POST", "/verification", { token: leaving.token, body: { type: "identity", docType: "Passport", images: [png], consent: true } })).status, 201);
    assert.equal((await api.call("POST", "/guide/chat", { token: leaving.token, body: { intent: "next_steps" } })).status, 200);
    await api.call("GET", "/me/export", { token: leaving.token });
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO support_tickets (id, user_id, kind, category, subject, message, created_at) VALUES (?, ?, 'support', 'Account', '', 'Please help me with my account', ?)").run(newId(), leaving.id, now);
    await db.prepare("INSERT INTO rec_events (id, user_id, target_id, type, created_at) VALUES (?, ?, ?, 'view', ?)").run(newId(), other.id, leaving.id, now);
    await db.prepare("INSERT INTO rec_events (id, user_id, target_id, type, created_at) VALUES (?, ?, ?, 'view', ?)").run(newId(), leaving.id, third.id, now);
    const reportId = newId();
    await db.prepare("INSERT INTO reports (id, reporter_id, reported_user_id, content_type, reason, details, created_at) VALUES (?, ?, ?, 'user', 'spam', 'about the leaving member', ?)")
        .run(reportId, other.id, leaving.id, now);
    await db.prepare("INSERT INTO reports (id, reporter_id, reported_user_id, content_type, reason, details, created_at) VALUES (?, ?, ?, 'user', 'spam', 'by the leaving member', ?)")
        .run(newId(), leaving.id, third.id, now);
    // A one-time code waiting for the member (no email provider runs in tests, so it is written directly).
    await db.prepare(`INSERT INTO otps (id, subject, purpose, target, code_hash, last_sent_at, expires_at, created_at)
        VALUES (?, ?, 'delete_account', ?, 'x', ?, ?, ?)`).run(newId(), leaving.id, "privacy-leaving@example.com", now, now, now);

    const before = await rowsAbout(leaving.id);
    for (const k of ["profiles.user_id", "photos.user_id", "messages.sender_id", "reflection_answers.author_id", "family_members.owner_id", "verifications.user_id", "consents.user_id", "guide_conversations.user_id", "bookmarks.target_id", "blocks.blocked_id"]) {
        assert.ok(before[k], `${k} had rows before deletion`);
    }
    const chatsBefore = Number((await db.prepare("SELECT COUNT(*) AS n FROM chats WHERE connection_id = ?").get(connectionId)).n);
    assert.equal(chatsBefore, 1);

    const del = await api.call("DELETE", "/me", { token: leaving.token, body: { password: PW, confirm: "DELETE" } });
    assert.equal(del.status, 200, JSON.stringify(del.body));
    assert.deepEqual(await rowsAbout(leaving.id), {}, "no table keeps rows about the deleted member");
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM otps WHERE target = ?").get("privacy-leaving@example.com")).n), 0, "one-time codes sent to the address are gone");
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM chats WHERE connection_id = ?").get(connectionId)).n), 0, "the shared chat is gone");
    const kept = await db.prepare("SELECT reported_user_id, details FROM reports WHERE id = ?").get(reportId);
    assert.equal(kept.reported_user_id, null, "a report another member made is kept without the deleted member");
    assert.equal((await api.call("GET", "/me", { token: leaving.token })).status, 401, "the session ended");
    // The other people are untouched.
    assert.equal((await api.call("GET", "/me", { token: other.token })).status, 200);
    assert.equal((await api.call("GET", "/connections", { token: other.token })).data.active?.length || 0, 0);
});

test("a hidden profile leaves Discover and interest requests until it is shown again", async () => {
    const hider = await member(api.call, { settings: OPEN });
    const viewer = await member(api.call, { settings: OPEN });
    const sent = await api.call("POST", "/requests", { token: hider.token, body: { recipientId: viewer.id } });
    assert.equal(sent.status, 201);
    assert.equal((await api.call("GET", "/requests", { token: viewer.token })).data.received.length, 1);

    assert.equal((await api.call("PATCH", "/me/settings", { token: hider.token, body: { discovery: { hideProfile: true } } })).status, 200);
    const seen = [];
    for (let page = 1; page <= 20; page += 1) {
        const r = await api.call("GET", `/discover?page=${page}`, { token: viewer.token });
        assert.equal(r.status, 200);
        seen.push(...(r.data.items || []).map((p) => p.id));
        if (!r.data.totalPages || page >= r.data.totalPages) break;
    }
    assert.ok(!seen.includes(hider.id), "not in Discover while hidden");
    assert.equal((await api.call("GET", "/requests", { token: viewer.token })).data.received.length, 0, "their request waits while they are hidden");
    assert.equal((await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: hider.id } })).status >= 400, true, "nobody can send them interest");

    await api.call("PATCH", "/me/settings", { token: hider.token, body: { discovery: { hideProfile: false } } });
    assert.equal((await api.call("GET", "/requests", { token: viewer.token })).data.received.length, 1, "the request comes back");
});

// ---------------- Setu Guide ----------------

test("Guide history follows the retention setting, on read and in the sweep", async () => {
    const m = await member(api.call);
    const chat = await api.call("POST", "/guide/chat", { token: m.token, body: { intent: "conversation_ideas" } });
    assert.equal(chat.status, 200);
    assert.equal(chat.data.label, "Automated suggestion", "replies are labelled as automated suggestions");
    assert.match(chat.data.notice, /not facts/);

    // An old conversation, 40 days back.
    const oldId = newId();
    await db.prepare("INSERT INTO guide_conversations (id, user_id, title, topic, created_at, updated_at) VALUES (?, ?, 'My private worry', 'general', ?, ?)").run(oldId, m.id, daysAgo(40), daysAgo(40));
    await db.prepare("INSERT INTO guide_messages (id, conversation_id, role, text, payload, created_at) VALUES (?, ?, 'user', 'old question', '{}', ?)").run(newId(), oldId, daysAgo(40));
    // A conversation that started 40 days back and continued yesterday.
    const mixedId = newId();
    await db.prepare("INSERT INTO guide_conversations (id, user_id, title, topic, created_at, updated_at) VALUES (?, ?, 'Quoted first message', 'general', ?, ?)").run(mixedId, m.id, daysAgo(40), daysAgo(1));
    await db.prepare("INSERT INTO guide_messages (id, conversation_id, role, text, payload, created_at) VALUES (?, ?, 'user', 'first, old', '{}', ?)").run(newId(), mixedId, daysAgo(40));
    await db.prepare("INSERT INTO guide_messages (id, conversation_id, role, text, payload, created_at) VALUES (?, ?, 'user', 'recent', '{}', ?)").run(newId(), mixedId, daysAgo(1));

    // "Until I delete it" keeps everything.
    assert.equal((await api.call("GET", "/guide/conversations", { token: m.token })).data.items.length, 3);

    assert.equal((await api.call("PATCH", "/me/settings", { token: m.token, body: { ai: { retention: "30d" } } })).status, 200);
    const items = (await api.call("GET", "/guide/conversations", { token: m.token })).data.items;
    assert.equal(items.length, 2, "the old conversation is gone");
    assert.ok(!items.some((c) => c.id === oldId));
    const mixed = await api.call("GET", `/guide/conversations/${mixedId}`, { token: m.token });
    assert.deepEqual(mixed.data.messages.map((x) => x.text), ["recent"], "only messages inside the period are kept");
    assert.notEqual(mixed.data.title, "Quoted first message", "a title quoting a deleted message is replaced");
    assert.ok((await api.call("GET", `/guide/conversations/${chat.data.conversationId}`, { token: m.token })).data.messages.filter((x) => x.role === "guide").every((x) => x.label === "Automated suggestion"));

    // The periodic sweep applies the same rule without the member opening anything.
    const sweptId = newId();
    await db.prepare("INSERT INTO guide_conversations (id, user_id, title, topic, created_at, updated_at) VALUES (?, ?, 'x', 'general', ?, ?)").run(sweptId, m.id, daysAgo(35), daysAgo(35));
    await db.prepare("INSERT INTO guide_messages (id, conversation_id, role, text, payload, created_at) VALUES (?, ?, 'user', 'swept', '{}', ?)").run(newId(), sweptId, daysAgo(35));
    await require("../services/retention").sweep();
    assert.equal(await db.prepare("SELECT id FROM guide_conversations WHERE id = ?").get(sweptId), null);
});

test("Guide sends only the details the member allowed, and allowing them is a recorded consent", async () => {
    const m = await member(api.call);
    assert.equal((await api.call("PATCH", "/me/settings", { token: m.token, body: { guide: { accessProfile: true } } })).status, 200);
    await api.call("PATCH", "/me/settings", { token: m.token, body: { guide: { accessProfile: false } } });
    const consents = (await api.call("GET", "/me/export", { token: m.token })).data.consents.filter((c) => c.kind === "ai_guide_data");
    assert.deepEqual(consents.map((c) => c.granted), [true, false], "the grant and the withdrawal are both recorded");
});

// ---------------- Verification photos ----------------

test("verification needs consent, and document photos are deleted after the decision or the retention period", async () => {
    const m = await member(api.call);
    const noConsent = await api.call("POST", "/verification", { token: m.token, body: { type: "identity", docType: "Passport", images: [png] } });
    assert.equal(noConsent.status, 400);
    assert.equal(noConsent.error.code, "CONSENT_REQUIRED");

    const sub = await api.call("POST", "/verification", { token: m.token, body: { type: "identity", docType: "Passport", images: [png], details: { fullName: "Member" }, consent: true } });
    assert.equal(sub.status, 201, JSON.stringify(sub.body));
    assert.equal(sub.data.documentPhotosKept, 1);
    assert.equal(sub.data.retention.photosDeletedAfterDays, 30);
    const status = await api.call("GET", "/verification", { token: m.token });
    assert.equal(status.data.retention.photosDeletedAfterDecision, true);
    const photoIds = JSON.parse((await db.prepare("SELECT photo_ids FROM verifications WHERE id = ?").get(sub.data.id)).photo_ids);
    assert.equal(photoIds.length, 1);

    const admin = await superAdmin();
    assert.equal((await api.call("GET", `/admin/verifications/${sub.data.id}/docs`, { token: admin.token })).data.docs.length, 1);
    assert.equal((await api.call("POST", `/admin/verifications/${sub.data.id}/decision`, { token: admin.token, body: { status: "verified" } })).status, 200);
    const row = await db.prepare("SELECT * FROM verifications WHERE id = ?").get(sub.data.id);
    assert.equal(row.status, "verified", "the outcome is kept");
    assert.equal(row.photo_ids, "[]");
    assert.ok(row.images_deleted_at, "when the photos were deleted is recorded");
    assert.equal(await db.prepare("SELECT id FROM photos WHERE id = ?").get(photoIds[0]), null, "the photo itself is gone");
    assert.equal((await api.call("GET", "/verification", { token: m.token })).data.identity.documentPhotosKept, 0);
    assert.equal((await api.call("POST", `/admin/verifications/${sub.data.id}/decision`, { token: admin.token, body: { status: "verified" } })).status, 409, "nothing left to verify against");

    // A request nobody reviewed within the retention period expires and its photos go.
    const late = await api.call("POST", "/verification", { token: m.token, body: { type: "professional", docType: "Employment letter", images: [png], consent: true } });
    assert.equal(late.status, 201);
    await db.prepare("UPDATE verifications SET created_at = ? WHERE id = ?").run(daysAgo(31), late.data.id);
    const later = await api.call("GET", "/verification", { token: m.token });
    assert.equal(later.data.professional.status, "expired");
    assert.equal(later.data.professional.documentPhotosKept, 0);
    assert.equal(Number((await db.prepare("SELECT COUNT(*) AS n FROM photos WHERE user_id = ? AND kind = 'verification'").get(m.id)).n), 0);
    assert.equal((await api.call("POST", "/verification", { token: m.token, body: { type: "professional", docType: "Employment letter", images: [png], consent: true } })).status, 201, "an expired request can be submitted again");

    const consents = (await api.call("GET", "/me/export", { token: m.token })).data.consents.filter((c) => c.kind === "verification_review");
    assert.equal(consents.length, 3);
});

// ---------------- Family access ----------------

test("family access needs consent, shows exactly what is shared, and every change is recorded", async () => {
    const m = await member(api.call);
    const missing = await api.call("POST", "/family/invites", { token: m.token, body: { method: "link", relationship: "Father" } });
    assert.equal(missing.status, 400);
    assert.equal(missing.error.code, "CONSENT_REQUIRED");
    assert.equal((await api.call("GET", "/family", { token: m.token })).data.items.length, 0, "nothing was created");

    const inv = await api.call("POST", "/family/invites", { token: m.token, body: { method: "link", relationship: "Father", consent: true, permissions: { basicProfile: true, photos: false, partnerPreferences: false, communicationSupport: true } } });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    assert.deepEqual(inv.data.member.permissions, { basicProfile: true, photos: false, partnerPreferences: false }, "only permissions that share something are kept");
    assert.deepEqual(inv.data.member.canSee, ["Basic profile details"]);
    const list = await api.call("GET", "/family", { token: m.token });
    assert.ok(list.data.shares.basicProfile.fields.includes("Full name"));
    assert.ok(list.data.neverShared.length > 0);

    const token = inv.data.link.split("/family/invite/")[1];
    const pending = await api.call("GET", `/family/invitations/${token}`);
    assert.equal(pending.data.profile, undefined);
    assert.deepEqual(pending.data.canSee, ["Basic profile details"]);
    const active = await api.call("POST", `/family/invitations/${token}/accept`);
    assert.ok(active.data.profile);
    assert.equal(active.data.photoUrl, undefined);
    assert.equal(active.data.partnerPreferences, undefined);
    for (const k of ["family", "religion", "contact", "email", "phone"]) assert.equal(active.data.profile[k], undefined, `${k} is never shared`);

    await api.call("PATCH", `/family/${inv.data.member.id}`, { token: m.token, body: { permissions: { photos: true } } });
    await api.call("DELETE", `/family/${inv.data.member.id}`, { token: m.token });
    assert.equal((await api.call("GET", `/family/invitations/${token}`)).status, 404, "removal revokes the link");
    const log = (await api.call("GET", "/me/export", { token: m.token })).data.consents.filter((c) => c.kind === "family_access");
    assert.deepEqual(log.map((c) => [c.details.action, c.granted]), [["invite", true], ["change", true], ["remove", false]]);
    assert.ok(log.every((c) => c.refId === inv.data.member.id && c.version));
});

// ---------------- Reflections ----------------

test("private Reflect answers are never shown to the other member, their family, or in their export", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    const { connectionId } = await connect(a, b);
    await privateAnswer(connectionId, b, "B secret answer");
    const reflect = await api.call("GET", `/connections/${connectionId}/reflect`, { token: a.token });
    assert.equal(reflect.status, 200);
    assert.deepEqual(reflect.data.partner.answers.q1_marriage_priorities, { shared: false });
    assert.ok(!JSON.stringify(reflect.data).includes("B secret answer"));
    const profile = await api.call("GET", `/people/${b.id}`, { token: a.token });
    assert.ok(!JSON.stringify(profile.body).includes("B secret answer"));
    assert.ok(!JSON.stringify((await api.call("GET", "/me/export", { token: a.token })).data).includes("B secret answer"));

    const inv = await api.call("POST", "/family/invites", { token: b.token, body: { method: "link", relationship: "Mother", consent: true } });
    const token = inv.data.link.split("/family/invite/")[1];
    assert.ok(!JSON.stringify((await api.call("POST", `/family/invitations/${token}/accept`)).body).includes("B secret answer"));
    const guide = await api.call("POST", "/guide/chat", { token: a.token, body: { message: "What did she answer in Reflect?", connectionId } });
    assert.ok(!JSON.stringify(guide.body).includes("B secret answer"));

    // Once B shares it, A sees it.
    await db.prepare("UPDATE reflection_answers SET sharing = 'share' WHERE author_id = ?").run(b.id);
    const shared = await api.call("GET", `/connections/${connectionId}/reflect`, { token: a.token });
    assert.equal(shared.data.partner.answers.q1_marriage_priorities.shared, true);
});
