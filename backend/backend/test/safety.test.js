/**
 * Dating trust and safety: report triage and the team's queue, what the reporter and the reported
 * member are told, the under-18 visibility hold, repeat reports, requests for review (appeals),
 * photo pre-review and chat safety tips. Every test makes its own members.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");

// The request-for-review form is limited per IP; every test here comes from 127.0.0.1.
process.env.RATE_LIMIT_APPEAL_IP_MAX = "1000";
process.env.RATE_LIMIT_APPEAL_EMAIL_MAX = "1000";
const { start, member, PW, WRONG_PW } = require("./helpers");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
});
after(async () => { await api.stop(); });

const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
const png = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64");
const APPEAL_TEXT = "I think this was a mistake. Please look at my account again.";

// Claims are rate limited, so the tests share one super admin.
let boss = null;
const superAdmin = async () => {
    if (boss) return boss;
    const m = await member(api.call);
    assert.equal((await api.call("POST", "/admin/claim", { token: m.token, body: { key: KEY } })).status, 200);
    boss = m;
    return m;
};
const moderator = async () => {
    const b = await superAdmin();
    const m = await member(api.call);
    assert.equal((await api.call("POST", `/admin/members/${m.id}/role`, { token: b.token, body: { role: "moderator" } })).status, 200);
    return m;
};

const report = async (from, about, reason, extra = {}) => {
    const r = await api.call("POST", "/reports", { token: from.token, body: { userId: about.id, reason, ...extra } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.data.id;
};
const queue = async (token, query = "") => {
    const r = await api.call("GET", `/admin/reports${query}`, { token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data.items;
};
const notificationsOf = async (m) => (await api.call("GET", "/notifications", { token: m.token })).data.items;
const connect = async (a, b) => {
    const sent = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: b.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    return accepted.data;
};
const login = (email, password = PW) => api.call("POST", "/auth/login", { body: { identifier: email, password } });

// ---------------- Triage ----------------

test("reports get a severity from their reason and the queue shows the most serious first", async () => {
    const b = await superAdmin();
    const reporter = await member(api.call);
    const [spam, threat, other, money] = [await member(api.call), await member(api.call), await member(api.call), await member(api.call)];
    const ids = {
        low: await report(reporter, other, "Other"),
        normal: await report(reporter, spam, "Spam"),
        urgent: await report(reporter, threat, "Threats or violence"),
        high: await report(reporter, money, "Asking for money")
    };
    const items = (await queue(b.token)).filter((r) => Object.values(ids).includes(r.id));
    assert.deepEqual(items.map((r) => r.severity), ["urgent", "high", "normal", "low"]);
    const urgent = items[0];
    assert.equal(urgent.category, "threat");
    assert.equal(urgent.status, "open");
    assert.equal(urgent.reported.id, threat.id);
    assert.ok(urgent.reported.signals && urgent.reported.signals.reporters30d === 1);
    // The older console asks for ?status=open and still gets the same reports.
    assert.ok((await queue(b.token, "?status=open")).some((r) => r.id === ids.low));
    // Older report reasons stay valid; an unknown reason is refused.
    await report(reporter, spam, "Scam or suspicious activity");
    assert.equal((await api.call("POST", "/reports", { token: reporter.token, body: { userId: spam.id, reason: "Made up" } })).status, 400);
});

test("triage: assign, internal notes and escalation to a role with more access", async () => {
    const b = await superAdmin();
    const mod = await moderator();
    const reporter = await member(api.call);
    const bad = await member(api.call);
    const id = await report(reporter, bad, "Harassment or unwanted contact");

    const taken = await api.call("POST", `/admin/reports/${id}/assign`, { token: mod.token, body: {} });
    assert.equal(taken.status, 200, JSON.stringify(taken.body));
    assert.equal(taken.data.status, "in_review");
    assert.equal(taken.data.assignedTo.id, mod.id);
    assert.equal((await api.call("POST", `/admin/reports/${id}/notes`, { token: mod.token, body: { note: "Asked the reporter for a screenshot." } })).status, 201);

    const detail = await api.call("GET", `/admin/reports/${id}`, { token: mod.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.data.notes.length, 1);
    assert.ok(detail.data.escalationRoles.some((r) => r.key === "admin"), "a moderator can escalate to admin");
    assert.ok(!detail.data.escalationRoles.some((r) => r.key === "moderator"));

    const esc = await api.call("POST", `/admin/reports/${id}/escalate`, { token: mod.token, body: { role: "admin", note: "Threatening language, needs a senior decision." } });
    assert.equal(esc.status, 200, JSON.stringify(esc.body));
    assert.equal(esc.data.status, "escalated");
    // The moderator can no longer decide it; the super admin can.
    assert.equal((await api.call("POST", `/admin/reports/${id}/close`, { token: mod.token, body: { outcome: "no_violation", reason: "Looked fine" } })).status, 403);
    assert.equal((await api.call("POST", `/admin/reports/${id}/close`, { token: b.token, body: { outcome: "no_violation" } })).status, 400, "a reason is required");
    assert.equal((await api.call("POST", `/admin/reports/${id}/close`, { token: b.token, body: { outcome: "made_up", reason: "x x x" } })).status, 400, "outcome codes only");
    assert.equal((await api.call("POST", `/admin/reports/${id}/close`, { token: b.token, body: { outcome: "no_violation", reason: "The messages were polite." } })).status, 200);
    const history = (await api.call("GET", `/admin/reports/${id}`, { token: b.token })).data.history.map((h) => h.action);
    for (const a of ["assign_report", "report_note", "escalate_report", "close_report"]) assert.ok(history.includes(a), a);
    assert.equal((await api.call("POST", `/admin/reports/${id}/close`, { token: b.token, body: { outcome: "warning", reason: "Again" } })).status, 409);
});

// ---------------- Outcomes and notifications ----------------

test("the reporter is told what happened, and the reported member is told about a warning or removal", async () => {
    const b = await superAdmin();
    const reporter = await member(api.call);
    const fine = await member(api.call);
    const rude = await member(api.call);
    const spammer = await member(api.call);

    const r1 = await report(reporter, fine, "Fake or misleading profile");
    assert.equal((await api.call("POST", `/admin/reports/${r1}/close`, { token: b.token, body: { outcome: "no_violation", reason: "Photos and details look genuine." } })).status, 200);
    let reviewed = (await notificationsOf(reporter)).find((n) => n.type === "report_reviewed" && n.refId === r1);
    assert.match(reviewed.body, /didn't find a violation/);
    assert.doesNotMatch(reviewed.body, /took action/);
    assert.equal((await notificationsOf(fine)).filter((n) => n.type === "moderation_action").length, 0, "nothing is sent to a member when no violation was found");

    const r2 = await report(reporter, rude, "Harassment or unwanted contact");
    const warned = await api.call("POST", `/admin/reports/${r2}/close`, { token: b.token, body: { outcome: "warning", reason: "Repeated unwanted messages." } });
    assert.equal(warned.status, 200, JSON.stringify(warned.body));
    reviewed = (await notificationsOf(reporter)).find((n) => n.type === "report_reviewed" && n.refId === r2);
    assert.match(reviewed.body, /took action under our Community Guidelines/);
    const warning = (await notificationsOf(rude)).find((n) => n.type === "moderation_action");
    assert.ok(warning, "the reported member is told");
    assert.match(warning.title, /Be respectful/);
    assert.match(warning.body, /ask for a review/);
    assert.equal(warning.target, "appeal");
    // The warned member never learns who reported them.
    assert.ok(!JSON.stringify(warning).includes(reporter.id));

    // Content removal needs to say what is removed.
    await api.call("PATCH", "/me/profile", { token: spammer.token, body: { bio: "Buy cheap watches at my shop, message me for prices today." } });
    const r3 = await report(reporter, spammer, "Spam");
    assert.equal((await api.call("POST", `/admin/reports/${r3}/close`, { token: b.token, body: { outcome: "content_removed", reason: "Advertising in the introduction." } })).status, 400);
    assert.equal((await api.call("POST", `/admin/reports/${r3}/close`, { token: b.token, body: { outcome: "content_removed", reason: "Advertising in the introduction.", removeBio: true } })).status, 200);
    assert.equal((await api.call("GET", "/me", { token: spammer.token })).data.user.profile.bio, "");
    const removal = (await notificationsOf(spammer)).find((n) => n.type === "moderation_action");
    assert.match(removal.title, /introduction/);
});

test("repeat reports: three people within seven days raise the priority; nobody is suspended automatically", async () => {
    const b = await superAdmin();
    const target = await member(api.call);
    const ids = [];
    for (let i = 0; i < 3; i += 1) ids.push(await report(await member(api.call), target, "Spam"));
    const mine = (await queue(b.token, `?userId=${target.id}`)).filter((r) => ids.includes(r.id));
    assert.equal(mine.length, 3);
    for (const r of mine) {
        assert.equal(r.repeat, true);
        assert.equal(r.severity, "high", "normal moves up to high");
        assert.equal(r.reported.signals.reporters7d, 3);
        assert.equal(r.reported.signals.repeat, true);
    }
    assert.equal((await api.call("GET", "/me", { token: target.token })).status, 200, "still signed in");
    const member_ = await api.call("GET", `/admin/members/${target.id}`, { token: b.token });
    assert.equal(member_.data.status, "active");
    assert.equal(member_.data.safety.reporters7d, 3);
    assert.ok((await api.call("GET", "/admin/audit", { token: b.token })).data.items.some((e) => e.action === "flag_repeat_reports" && e.actor === "Automatic rule"));
});

// ---------------- Under-18 reports ----------------

test("an under-18 report hides the profile from new people until a moderator decides", async () => {
    const b = await superAdmin();
    const reported = await member(api.call, { settings: OPEN });
    const stranger = await member(api.call, { settings: OPEN, gender: "Man" });
    const friend = await member(api.call, { settings: OPEN, gender: "Man" });
    await connect(friend, reported);
    assert.equal((await api.call("GET", `/people/${reported.id}`, { token: stranger.token })).status, 200, "visible before the report");

    const id = await report(friend, reported, "Someone under 18");
    const item = (await queue(b.token)).find((r) => r.id === id);
    assert.equal(item.severity, "urgent");
    assert.equal(item.reported.signals.onHold, true);

    assert.equal((await api.call("GET", `/people/${reported.id}`, { token: stranger.token })).status, 404);
    const discover = await api.call("GET", "/discover", { token: stranger.token });
    assert.ok(!discover.data.items.some((p) => p.id === reported.id));
    assert.equal((await api.call("POST", "/requests", { token: stranger.token, body: { recipientId: reported.id } })).status, 404);
    // Existing connections still see each other, and the account is not suspended.
    assert.equal((await api.call("GET", `/people/${reported.id}`, { token: friend.token })).status, 200);
    assert.equal((await api.call("GET", "/me", { token: reported.token })).status, 200);
    // The held member cannot send new interest while the report is open.
    const tryInterest = await api.call("POST", "/requests", { token: reported.token, body: { recipientId: stranger.id } });
    assert.equal(tryInterest.status, 409);
    assert.match(tryInterest.error.message, /reviewing a report/);

    assert.equal((await api.call("POST", `/admin/reports/${id}/close`, { token: b.token, body: { outcome: "no_violation", reason: "Checked the identity document: over 18." } })).status, 200);
    assert.equal((await api.call("GET", `/people/${reported.id}`, { token: stranger.token })).status, 200, "visible again after the decision");
    const log = (await api.call("GET", "/admin/audit", { token: b.token })).data.items.filter((e) => e.refId === reported.id).map((e) => e.action);
    assert.ok(log.includes("visibility_hold_on") && log.includes("visibility_hold_off"));
});

// ---------------- Appeals ----------------

test("a suspended member can ask for a review, still can't sign in, and an overturn restores sign-in", async () => {
    const b = await superAdmin();
    const kept = await member(api.call, { email: "appeal.kept@example.com" });
    const lifted = await member(api.call, { email: "appeal.lifted@example.com" });
    for (const m of [kept, lifted]) {
        assert.equal((await api.call("POST", `/admin/members/${m.id}/suspend`, { token: b.token, body: { guideline: "respect", note: "Abusive messages" } })).status, 200);
    }

    let refused = await login(kept.email);
    assert.equal(refused.status, 403);
    assert.equal(refused.error.code, "ACCOUNT_SUSPENDED");
    assert.equal(refused.error.details[0].appeal.canAppeal, true);
    assert.equal(refused.error.details[0].guideline.code, "respect");

    // The form proves ownership with the password; a wrong one gets the same answer as an unknown email.
    const wrong = await api.call("POST", "/appeals/account", { body: { email: kept.email, password: WRONG_PW, message: APPEAL_TEXT } });
    const unknown = await api.call("POST", "/appeals/account", { body: { email: "nobody.here@example.com", password: PW, message: APPEAL_TEXT } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.error.message, unknown.error.message);
    assert.equal((await api.call("POST", "/appeals/account", { body: { email: kept.email, password: PW, message: "short" } })).status, 400);
    const active = await member(api.call);
    assert.equal((await api.call("POST", "/appeals/account", { body: { email: active.email, password: PW, message: APPEAL_TEXT } })).status, 409, "only suspended accounts");

    const sent = await api.call("POST", "/appeals/account", { body: { email: kept.email, password: PW, message: APPEAL_TEXT } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const again = await api.call("POST", "/appeals/account", { body: { email: kept.email, password: PW, message: APPEAL_TEXT } });
    assert.equal(again.status, 409);
    assert.equal(again.error.code, "APPEAL_PENDING");
    refused = await login(kept.email);
    assert.equal(refused.status, 403, "asking for a review does not lift the suspension");
    assert.equal(refused.error.details[0].appeal.status, "pending");
    assert.match(refused.error.message, /waiting for a decision/);

    const pending = (await api.call("GET", "/admin/appeals", { token: b.token })).data.items.find((a) => a.id === sent.data.id);
    assert.ok(pending && pending.member.id === kept.id && pending.decision.action === "suspended");
    assert.equal((await api.call("POST", `/admin/appeals/${sent.data.id}/decide`, { token: b.token, body: { decision: "uphold" } })).status, 400, "a note is required");
    assert.equal((await api.call("POST", `/admin/appeals/${sent.data.id}/decide`, { token: b.token, body: { decision: "uphold", note: "The messages broke the guidelines." } })).status, 200);
    refused = await login(kept.email);
    assert.equal(refused.status, 403);
    assert.equal(refused.error.details[0].appeal.status, "declined");
    assert.equal(refused.error.details[0].appeal.canAppeal, false);
    assert.equal((await api.call("POST", "/appeals/account", { body: { email: kept.email, password: PW, message: APPEAL_TEXT } })).error.code, "APPEAL_NOT_AVAILABLE");

    const second = await api.call("POST", "/appeals/account", { body: { email: lifted.email, password: PW, message: APPEAL_TEXT } });
    assert.equal(second.status, 201);
    assert.equal((await api.call("POST", `/admin/appeals/${second.data.id}/decide`, { token: b.token, body: { decision: "overturn", note: "Messages were taken out of context.", reply: "Sorry for the trouble." } })).status, 200);
    const back = await login(lifted.email);
    assert.equal(back.status, 200, JSON.stringify(back.body));
    const restored = (await notificationsOf({ token: back.data.token })).find((n) => n.type === "appeal_decided");
    assert.match(restored.title, /restored/);
    const log = (await api.call("GET", "/admin/audit", { token: b.token })).data.items.map((e) => e.action);
    for (const a of ["appeal_submitted", "appeal_upheld", "appeal_overturned"]) assert.ok(log.includes(a), a);
});

test("a warning can be appealed from the member's account; overturning it removes the warning", async () => {
    const b = await superAdmin();
    const m = await member(api.call);
    const warned = await api.call("POST", `/admin/members/${m.id}/warn`, { token: b.token, body: { guideline: "money", reason: "Asked a connection for a loan." } });
    assert.equal(warned.status, 201, JSON.stringify(warned.body));
    const mine = await api.call("GET", "/appeals", { token: m.token });
    assert.equal(mine.data.appealable.length, 1);
    assert.equal(mine.data.appealable[0].guideline.code, "money");
    const sent = await api.call("POST", "/appeals", { token: m.token, body: { actionId: warned.data.id, message: APPEAL_TEXT } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    assert.equal((await api.call("POST", "/appeals", { token: m.token, body: { actionId: warned.data.id, message: APPEAL_TEXT } })).status, 409);
    const other = await member(api.call);
    assert.equal((await api.call("POST", "/appeals", { token: other.token, body: { actionId: warned.data.id, message: APPEAL_TEXT } })).status, 404, "only your own decisions");
    assert.equal((await api.call("POST", `/admin/appeals/${sent.data.id}/decide`, { token: b.token, body: { decision: "overturn", note: "It was a joke between friends." } })).status, 200);
    const after = await api.call("GET", "/appeals", { token: m.token });
    assert.equal(after.data.items[0].status, "overturned");
    assert.equal(after.data.appealable.length, 0);
    assert.ok((await notificationsOf(m)).some((n) => n.type === "appeal_decided" && /removed the warning/.test(n.title)));
});

// ---------------- Photos ----------------

test("photo pre-review: only the owner sees a waiting photo; approval makes it visible; removal notifies", async () => {
    const b = await superAdmin();
    const owner = await member(api.call, { settings: OPEN });
    const viewer = await member(api.call, { settings: OPEN, gender: "Man" });
    assert.equal((await api.call("PATCH", "/admin/features/photo_prereview", { token: b.token, body: { enabled: true } })).status, 200);
    try {
        const up = await api.call("POST", "/me/photo", { token: owner.token, body: { dataUrl: png } });
        assert.equal(up.status, 201, JSON.stringify(up.body));
        assert.equal(up.data.moderationStatus, "pending");
        let me = (await api.call("GET", "/me", { token: owner.token })).data.user;
        assert.ok(me.pendingPhotoUrl, "the owner sees the photo waiting for review");
        assert.equal(me.photoUrl, null);
        assert.equal((await api.call("GET", `/people/${owner.id}`, { token: viewer.token })).data.photoUrl, null, "others do not");

        const photos = await api.call("GET", "/admin/photos", { token: b.token });
        assert.equal(photos.data.preReview, true);
        const waiting = photos.data.items.find((p) => p.member.id === owner.id);
        assert.equal(waiting.queue, "pending");
        assert.equal((await api.call("POST", `/admin/photos/${waiting.id}/approve`, { token: b.token })).status, 200);
        me = (await api.call("GET", "/me", { token: owner.token })).data.user;
        assert.ok(me.photoUrl);
        assert.equal(me.pendingPhotoUrl, null);
        assert.ok((await api.call("GET", `/people/${owner.id}`, { token: viewer.token })).data.photoUrl, "visible after approval");

        // A second photo is not approved: the first one stays on the profile.
        await api.call("POST", "/me/photo", { token: owner.token, body: { dataUrl: png } });
        const next = (await api.call("GET", "/admin/photos", { token: b.token })).data.items.find((p) => p.member.id === owner.id && p.queue === "pending");
        assert.equal((await api.call("POST", `/admin/photos/${next.id}/remove`, { token: b.token, body: { reason: "made_up" } })).status, 400);
        assert.equal((await api.call("POST", `/admin/photos/${next.id}/remove`, { token: b.token, body: { reason: "not_you", note: "A film still" } })).status, 200);
        me = (await api.call("GET", "/me", { token: owner.token })).data.user;
        assert.ok(me.photoUrl, "the approved photo is still shown");
        assert.equal(me.pendingPhotoUrl, null);
        const notice = (await notificationsOf(owner)).find((n) => n.type === "moderation_action");
        assert.match(notice.title, /wasn't approved/);
        assert.match(notice.body, /Be genuine/);
        assert.ok((await api.call("GET", "/appeals", { token: owner.token })).data.appealable.some((a) => a.action === "content_removed"));
    } finally {
        await api.call("PATCH", "/admin/features/photo_prereview", { token: b.token, body: { enabled: false } });
    }

    // With pre-review off, a new photo is live at once and listed as recent for the team.
    const live = await member(api.call, { settings: OPEN });
    const up = await api.call("POST", "/me/photo", { token: live.token, body: { dataUrl: png } });
    assert.equal(up.data.moderationStatus, "approved");
    assert.ok((await api.call("GET", `/people/${live.id}`, { token: viewer.token })).data.photoUrl);
    const recent = (await api.call("GET", "/admin/photos", { token: b.token })).data.items.find((p) => p.member.id === live.id);
    assert.equal(recent.queue, "recent");
    // Removing a live photo takes it off the profile, and its link stops working.
    const link = (await api.call("GET", "/me", { token: live.token })).data.user.photoUrl;
    assert.equal((await fetch(new URL(link, api.base).toString().replace("/api/api/", "/api/"))).status, 200);
    assert.equal((await api.call("POST", `/admin/photos/${recent.id}/remove`, { token: b.token, body: { reason: "contact_details" } })).status, 200);
    assert.equal((await api.call("GET", `/people/${live.id}`, { token: viewer.token })).data.photoUrl, null);
    assert.equal((await fetch(new URL(link, api.base).toString().replace("/api/api/", "/api/"))).status, 404);
});

// ---------------- Chat safety tips ----------------

test("chat: money requests and early contact details show the recipient a tip and give the team a signal", async () => {
    const b = await superAdmin();
    const sender = await member(api.call, { settings: OPEN });
    const recipient = await member(api.call, { settings: OPEN, gender: "Man" });
    const { chatId } = await connect(sender, recipient);

    const plain = await api.call("POST", `/chats/${chatId}/messages`, { token: sender.token, body: { text: "Hello! How was your weekend?" } });
    assert.equal(plain.status, 201);
    const ask = await api.call("POST", `/chats/${chatId}/messages`, { token: sender.token, body: { text: "Can you send money to my bank account? I'll pay you back next week." } });
    assert.equal(ask.status, 201, "messages are never blocked");
    const move = await api.call("POST", `/chats/${chatId}/messages`, { token: sender.token, body: { text: "Let's talk on WhatsApp instead" } });
    assert.equal(move.status, 201);

    const theirs = (await api.call("GET", `/chats/${chatId}/messages`, { token: recipient.token })).data.items;
    assert.equal(theirs.find((m) => m.id === plain.data.id).safetyNotice, undefined);
    const tip = theirs.find((m) => m.id === ask.data.id).safetyNotice;
    assert.equal(tip.kind, "money");
    assert.match(tip.title, /Never send money/);
    assert.equal(theirs.find((m) => m.id === move.data.id).safetyNotice.kind, "off_platform");
    const own = (await api.call("GET", `/chats/${chatId}/messages`, { token: sender.token })).data.items;
    assert.ok(own.every((m) => m.safetyNotice === undefined), "the sender is not shown the tip");

    const signals = (await api.call("GET", "/admin/signals", { token: b.token })).data.items.filter((s) => s.member.id === sender.id);
    assert.equal(signals.length, 1, "one open signal per chat and sender");
    assert.equal(signals[0].hits, 2);
    assert.deepEqual(signals[0].rules.map((r) => r.code).sort(), ["money", "off_platform"]);
    assert.ok(!JSON.stringify(signals[0]).includes("bank account"), "no message text in the signal");
    assert.equal((await api.call("POST", `/admin/signals/${signals[0].id}/review`, { token: b.token, body: { outcome: "dismissed", note: "Friends joking" } })).status, 200);
    assert.equal((await api.call("GET", "/admin/signals", { token: b.token })).data.items.filter((s) => s.member.id === sender.id).length, 0);
    // The member is not sanctioned by the rule.
    assert.equal((await api.call("GET", "/me", { token: sender.token })).status, 200);

    // A reported message is linked to the report, and the team can read that one message.
    const rep = await report(recipient, sender, "Asking for money", { contentType: "message", contentRef: ask.data.id });
    const detail = await api.call("GET", `/admin/reports/${rep}`, { token: b.token });
    assert.equal(detail.data.hasMessage, true);
    assert.match((await api.call("GET", `/admin/reports/${rep}/message`, { token: b.token })).data.text, /send money/);
});

test("chat signals: the database orders by risk before the limit of 200, so an older threat is not left out", async () => {
    const b = await superAdmin();
    const sender = await member(api.call);
    const { getDb, generateId } = require("../db");
    const Safety = require("../services/safety");
    const db = getDb();
    const at = (minutesAgo) => new Date(Date.now() - minutesAgo * 60000).toISOString();
    const ids = [];
    const add = async (rules, hits, minutesAgo) => {
        const id = generateId();
        ids.push(id);
        await db.prepare("INSERT INTO safety_signals (id, kind, chat_id, subject_id, rules, hits, status, created_at, updated_at) VALUES (?, 'chat', NULL, ?, ?, ?, 'open', ?, ?)")
            .run(id, sender.id, JSON.stringify(rules), hits, at(minutesAgo), at(minutesAgo));
        return id;
    };
    try {
        // 205 newer low signals (a link in a chat's first messages), then older ones that matter more.
        for (let i = 0; i < 205; i += 1) await add(["contact"], 1, i);
        const expected = [
            await add(["threat"], 1, 600), await add(["contact", "codes"], 1, 700), await add(["money", "off_platform"], 1, 800), await add(["money"], 3, 900),
            await add(["money"], 1, 1000), await add(["off_platform", "contact"], 1, 1100)
        ];
        const items = (await api.call("GET", "/admin/signals", { token: b.token })).data.items;
        assert.equal(items.length, 200);
        const order = items.map((s) => Safety.RISK_ORDER[s.risk]);
        assert.deepEqual(order, [...order].sort((x, y) => x - y), "highest risk first");
        const mine = items.filter((s) => s.member.id === sender.id);
        // High (threat, codes, money with another app, money three times), then elevated, each newest first.
        assert.deepEqual(mine.slice(0, 6).map((s) => s.id), expected);
        assert.deepEqual(mine.slice(0, 6).map((s) => s.risk), ["high", "high", "high", "high", "elevated", "elevated"]);
        assert.ok(mine.slice(6).every((s) => s.risk === "low"));
        assert.ok(mine[6].updatedAt > mine[mine.length - 1].updatedAt, "within a level, the most recent first");

        // The SQL and Safety.riskOf agree for every set of rules, matched once or three times.
        const codes = Safety.RULE_ORDER;
        assert.deepEqual([...codes].sort(), Object.keys(Safety.CHAT_RULES).sort(), "every chat rule is covered");
        const cases = [];
        for (let mask = 1; mask < 2 ** codes.length; mask += 1) {
            for (const hits of [1, 3]) {
                const rules = codes.filter((_, i) => mask & (1 << i));
                cases.push({ id: await add(rules, hits, 2000), rules, hits });
            }
        }
        for (const c of cases) {
            const row = await db.prepare(`SELECT ${Safety.riskSql("s")} AS r FROM safety_signals s WHERE s.id = ?`).get(c.id);
            assert.equal(Number(row.r), Safety.RISK_ORDER[Safety.riskOf(c.rules, c.hits)], `${c.rules.join("+")} x${c.hits}`);
        }
    } finally {
        for (const id of ids) await db.prepare("DELETE FROM safety_signals WHERE id = ?").run(id);
    }
});

test("members without console access cannot use the safety console", async () => {
    const m = await member(api.call);
    for (const path of ["/admin/reports", "/admin/appeals", "/admin/photos", "/admin/signals"]) {
        assert.equal((await api.call("GET", path, { token: m.token })).status, 404, path);
    }
    const b = await superAdmin();
    const support = await member(api.call);
    await api.call("POST", `/admin/members/${support.id}/role`, { token: b.token, body: { role: "support" } });
    assert.equal((await api.call("GET", "/admin/reports", { token: support.token })).status, 403);
    assert.equal((await api.call("GET", "/admin/photos", { token: support.token })).status, 403);
});
