/**
 * Dating: Discover pages and reasons, saved and skipped profiles, and the consent rules for interest
 * requests, chat, blocking and closing a connection (unmatching). Every test makes its own members,
 * so they never depend on each other.
 */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start, member, PW } = require("./helpers");

let api;
before(async () => { api = await start(); });
after(async () => { await api.stop(); });

const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
const NOT_ACCEPTING = "This member is not accepting new requests right now.";
const UNKNOWN_ID = "a".repeat(24);

const ids = (res) => (res.data?.items || []).map((p) => p.id);

/** Every id `m` can page through in Discover (all pages), plus the last answer. */
const discoverAll = async (m, query = "") => {
    const seen = [];
    let last = null;
    for (let page = 1; page <= 100; page += 1) {
        last = await api.call("GET", `/discover?page=${page}${query}`, { token: m.token });
        assert.equal(last.status, 200, JSON.stringify(last.body));
        seen.push(...ids(last));
        if (page >= last.data.totalPages) break;
    }
    return { seen, last };
};

const connect = async (a, b) => {
    const sent = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: b.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    return accepted.data;
};

const notificationsOf = async (m) => (await api.call("GET", "/notifications", { token: m.token })).data.items;

// ---------------- Skip and undo ----------------

test("a skip can be undone, and the skipped list is private", async () => {
    const viewer = await member(api.call, { settings: OPEN });
    const target = await member(api.call, { settings: OPEN });
    const other = await member(api.call, { settings: OPEN });
    assert.ok((await discoverAll(viewer)).seen.includes(target.id), "target starts in Discover");

    assert.equal((await api.call("POST", `/people/${viewer.id}/skip`, { token: viewer.token })).status, 400, "cannot skip yourself");
    assert.equal((await api.call("POST", `/people/${UNKNOWN_ID}/skip`, { token: viewer.token })).status, 404);

    const skipped = await api.call("POST", `/people/${target.id}/skip`, { token: viewer.token });
    assert.equal(skipped.status, 200);
    assert.equal(skipped.data.skipped, true);
    assert.equal((await discoverAll(viewer)).seen.includes(target.id), false, "a skipped person leaves Discover");

    const list = await api.call("GET", "/skips", { token: viewer.token });
    assert.equal(list.status, 200);
    const entry = list.data.items.find((p) => p.id === target.id);
    assert.ok(entry, "the skipped person is in the viewer's own list");
    assert.ok(entry.skippedAt);
    assert.equal(list.data.total, 1);
    assert.equal((await api.call("GET", `/people/${target.id}`, { token: viewer.token })).data.skipped, true);

    // Private: nobody else sees the list, and the skipped person is not told.
    assert.equal((await api.call("GET", "/skips", { token: other.token })).data.items.length, 0);
    assert.equal((await api.call("GET", "/skips", { token: target.token })).data.items.length, 0);
    assert.equal((await notificationsOf(target)).some((n) => n.actorId === viewer.id), false);

    const undo = await api.call("DELETE", `/people/${target.id}/skip`, { token: viewer.token });
    assert.equal(undo.status, 200);
    assert.equal(undo.data.skipped, false);
    assert.ok((await discoverAll(viewer)).seen.includes(target.id), "back in Discover after undo");
    assert.equal((await api.call("GET", "/skips", { token: viewer.token })).data.items.length, 0);
    assert.equal((await api.call("GET", `/people/${target.id}`, { token: viewer.token })).data.skipped, false);
    assert.equal((await api.call("DELETE", `/people/${target.id}/skip`, { token: viewer.token })).status, 200, "undo twice is harmless");
});

test("saved and skipped lists need a finished profile like the rest of dating", async () => {
    const signup = await api.call("POST", "/auth/signup", { body: { fullName: "Not Ready", email: "not-ready@example.com", password: PW, acceptTerms: true } });
    assert.equal(signup.status, 201);
    const res = await api.call("GET", "/skips", { token: signup.data.token });
    assert.equal(res.status, 403);
    assert.equal(res.error.code, "ONBOARDING_REQUIRED");
});

// ---------------- Pages and reasons ----------------

test("Discover pages reach every result, and a page past the end answers the last page", async () => {
    const viewer = await member(api.call, { settings: OPEN });
    const created = [];
    for (let i = 0; i < 23; i += 1) created.push((await member(api.call, { name: `Zephyrine Pager${i}`, settings: OPEN })).id);
    const query = "&q=zephyrine&sort=newest";
    const { seen, last } = await discoverAll(viewer, query);
    assert.equal(last.data.total, 23);
    assert.equal(last.data.pageSize, 10);
    assert.equal(last.data.totalPages, 3);
    assert.equal(seen.length, 23, "no duplicates across pages");
    assert.deepEqual([...seen].sort(), [...created].sort(), "every result is reachable");

    const beyond = await api.call("GET", `/discover?page=99${query}`, { token: viewer.token });
    assert.equal(beyond.status, 200);
    assert.equal(beyond.data.page, 3);
    assert.equal(beyond.data.items.length, 3);
});

test("reasons use shared data only: no scores, and no hidden location", async () => {
    const viewer = await member(api.call, { settings: OPEN });
    const target = await member(api.call, { name: "Ishita Reasons", settings: OPEN });
    const card = (await discoverAll(viewer, "&q=ishita")).last.data.items.find((p) => p.id === target.id);
    assert.ok(card);
    assert.ok(card.reasons.length >= 1 && card.reasons.length <= 3);
    assert.ok(card.reasons.some((r) => r.includes("Honesty")), "shared values are explained");
    for (const r of card.reasons) assert.doesNotMatch(r, /%|score|guarantee|compatib/i);

    // Location hidden in "Profile information sharing": no reason may mention the city.
    await api.call("PATCH", "/me/settings", { token: target.token, body: { privacy: { sharing: { location: false } } } });
    const hidden = (await discoverAll(viewer, "&q=ishita")).last.data.items.find((p) => p.id === target.id);
    assert.ok(hidden);
    assert.equal(hidden.location, "");
    for (const r of hidden.reasons) assert.doesNotMatch(r, /Hyderabad/);
    const profile = await api.call("GET", `/people/${target.id}`, { token: viewer.token });
    for (const r of profile.data.reasons) assert.doesNotMatch(r, /Hyderabad/);
});

// ---------------- Saved for later ----------------

test("saved profiles are private and end when an account is deleted", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN, email: "saved-leaving@example.com" });
    const c = await member(api.call, { settings: OPEN });
    assert.equal((await api.call("POST", `/people/${a.id}/bookmark`, { token: a.token })).status, 400, "cannot save yourself");
    assert.equal((await api.call("POST", `/people/${UNKNOWN_ID}/bookmark`, { token: a.token })).status, 404);

    assert.equal((await api.call("POST", `/people/${b.id}/bookmark`, { token: a.token })).status, 200);
    const mine = await api.call("GET", "/bookmarks", { token: a.token });
    assert.deepEqual(ids(mine), [b.id]);
    assert.ok(mine.data.items[0].savedAt);
    assert.equal(mine.data.items[0].bookmarked, true);
    assert.equal((await api.call("GET", `/people/${b.id}`, { token: a.token })).data.bookmarked, true);

    // Only the owner sees the list; the saved person is not told and cannot tell.
    assert.equal((await api.call("GET", "/bookmarks", { token: b.token })).data.items.length, 0);
    assert.equal((await api.call("GET", "/bookmarks", { token: c.token })).data.items.length, 0);
    assert.equal((await api.call("GET", `/people/${a.id}`, { token: b.token })).data.bookmarked, false);
    assert.equal((await notificationsOf(b)).some((n) => n.actorId === a.id), false);

    assert.equal((await api.call("DELETE", `/people/${b.id}/bookmark`, { token: a.token })).status, 200);
    assert.equal((await api.call("GET", "/bookmarks", { token: a.token })).data.total, 0);

    await api.call("POST", `/people/${b.id}/bookmark`, { token: a.token });
    const gone = await api.call("DELETE", "/me", { token: b.token, body: { password: PW, confirm: "DELETE" } });
    assert.equal(gone.status, 200);
    const after = await api.call("GET", "/bookmarks", { token: a.token });
    assert.equal(after.data.total, 0, "the saved entry is removed with the account");
});

// ---------------- Blocking ----------------

test("blocked members are invisible to each other everywhere, and saved entries end both ways", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    await api.call("POST", `/people/${b.id}/bookmark`, { token: a.token });
    await api.call("POST", `/people/${a.id}/bookmark`, { token: b.token });
    const sent = await api.call("POST", "/requests", { token: b.token, body: { recipientId: a.id } });
    assert.equal(sent.status, 201);
    const before = await api.call("GET", "/realtime/poll", { token: a.token });
    assert.equal(before.data.notifications.unread, 1);
    assert.equal(before.data.requests.pending, 1);

    assert.equal((await api.call("POST", "/blocks", { token: a.token, body: { userId: b.id } })).status, 201);

    for (const [viewer, other] of [[a, b], [b, a]]) {
        assert.equal((await discoverAll(viewer)).seen.includes(other.id), false, "not in Discover");
        assert.equal((await api.call("GET", `/people/${other.id}`, { token: viewer.token })).status, 404, "profile is not available");
        assert.equal((await api.call("GET", "/bookmarks", { token: viewer.token })).data.items.length, 0, "not in saved");
        const reqs = await api.call("GET", "/requests", { token: viewer.token });
        assert.equal([...reqs.data.received, ...reqs.data.sent].some((r) => r.person.id === other.id), false, "no requests either way");
        assert.equal((await api.call("POST", "/requests", { token: viewer.token, body: { recipientId: other.id } })).status, 404, "cannot send interest");
        assert.equal((await api.call("POST", `/people/${other.id}/bookmark`, { token: viewer.token })).status, 404, "cannot save");
        assert.equal((await api.call("POST", `/people/${other.id}/skip`, { token: viewer.token })).status, 404);
    }
    const counts = await api.call("GET", "/realtime/poll", { token: a.token });
    assert.equal(counts.data.notifications.unread, 0, "badges show nothing from a blocked person");
    assert.equal(counts.data.requests.pending, 0);
    assert.equal((await api.call("GET", "/notifications/unread-count", { token: a.token })).data.unread, 0);
    assert.equal((await notificationsOf(a)).some((n) => n.actorId === b.id), false);

    // Saved entries were deleted, not just hidden: they do not come back after unblocking.
    assert.equal((await api.call("DELETE", `/blocks/${b.id}`, { token: a.token })).status, 200);
    assert.equal((await api.call("GET", "/bookmarks", { token: a.token })).data.total, 0);
    assert.equal((await api.call("GET", "/bookmarks", { token: b.token })).data.total, 0);
});

test("a block makes an existing chat disappear for both people", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    const { chatId } = await connect(a, b);
    await api.call("POST", `/chats/${chatId}/messages`, { token: a.token, body: { text: "Hello there" } });
    await api.call("POST", "/blocks", { token: b.token, body: { userId: a.id } });
    for (const m of [a, b]) {
        assert.equal((await api.call("GET", `/chats/${chatId}/messages`, { token: m.token })).status, 404);
        assert.equal((await api.call("GET", `/chats/${chatId}/profile`, { token: m.token })).status, 404);
        assert.equal(ids(await api.call("GET", "/chats", { token: m.token })).includes(chatId), false);
    }
    assert.equal((await api.call("GET", "/realtime/poll", { token: b.token })).data.messages.unread, 0, "no unread badge from a blocked person");
});

// ---------------- Requests and chat ----------------

test("chat needs an accepted interest request, and a decline is respected", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    const stranger = await member(api.call, { settings: OPEN });
    const sent = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal(sent.status, 201);

    // Pending: no chat exists for either person.
    for (const m of [a, b]) assert.equal((await api.call("GET", "/chats", { token: m.token })).data.items.length, 0);
    const pendingProfile = await api.call("GET", `/people/${b.id}`, { token: a.token });
    assert.equal(pendingProfile.data.chatId, null);
    assert.equal(pendingProfile.data.requestId, sent.data.id);

    assert.equal((await api.call("POST", `/requests/${sent.data.id}/decline`, { token: b.token })).status, 200);
    // The sender cannot ask again and stops seeing the person in Discover; the reason does not say "declined".
    const again = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal(again.status, 409);
    assert.equal(again.error.message, NOT_ACCEPTING);
    const profile = await api.call("GET", `/people/${b.id}`, { token: a.token });
    assert.equal(profile.data.canSendInterest, false);
    assert.equal(profile.data.interestNote, NOT_ACCEPTING);
    assert.equal((await discoverAll(a)).seen.includes(b.id), false);
    assert.equal((await notificationsOf(a)).some((n) => n.actorId === b.id), false, "a decline is not announced");

    // The person who declined can still reach out; once accepted, both can chat.
    const theirs = await api.call("POST", "/requests", { token: b.token, body: { recipientId: a.id } });
    assert.equal(theirs.status, 201);
    const accepted = await api.call("POST", `/requests/${theirs.data.id}/accept`, { token: a.token });
    assert.equal(accepted.status, 200);
    const { chatId } = accepted.data;
    assert.equal((await api.call("POST", `/chats/${chatId}/messages`, { token: a.token, body: { text: "Thanks for writing" } })).status, 201);
    assert.equal((await api.call("POST", `/chats/${chatId}/messages`, { token: b.token, body: { text: "Happy to" } })).status, 201);
    assert.equal((await api.call("GET", `/chats/${chatId}/messages`, { token: stranger.token })).status, 404);
    assert.equal((await api.call("POST", `/chats/${chatId}/messages`, { token: stranger.token, body: { text: "hi" } })).status, 404);
});

test("a withdrawn request disappears for the other person, notification included", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    const sent = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.ok((await notificationsOf(b)).some((n) => n.type === "request_received" && n.refId === sent.data.id));
    assert.equal((await api.call("DELETE", `/requests/${sent.data.id}`, { token: a.token })).status, 200);
    assert.equal((await notificationsOf(b)).some((n) => n.refId === sent.data.id), false);
    assert.equal((await api.call("GET", "/requests", { token: b.token })).data.received.length, 0);
});

test("closing a connection ends the chat for both people; only the person who closed can reach out again", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    const { connectionId, chatId } = await connect(a, b);
    await api.call("POST", `/chats/${chatId}/messages`, { token: a.token, body: { text: "See you soon" } });
    assert.equal((await api.call("GET", "/realtime/poll", { token: b.token })).data.messages.unread, 1);

    assert.equal((await api.call("POST", `/connections/${connectionId}/close`, { token: a.token })).status, 200);
    for (const m of [a, b]) {
        const checks = [
            ["GET", `/chats/${chatId}/messages`],
            ["POST", `/chats/${chatId}/messages`, { text: "Are you there?" }],
            ["GET", `/chats/${chatId}/profile`],
            ["POST", `/chats/${chatId}/read`],
            ["PUT", `/chats/${chatId}/mute`, { muted: true }]
        ];
        for (const [method, path, body] of checks) {
            const res = await api.call(method, path, { token: m.token, body });
            assert.equal(res.status, 410, `${method} ${path}`);
            assert.equal(res.error.code, "CHAT_CLOSED");
        }
        assert.equal(ids(await api.call("GET", "/chats", { token: m.token })).includes(chatId), false, "not in the chat list");
        const conns = await api.call("GET", "/connections", { token: m.token });
        assert.ok(conns.data.closed.some((c) => c.id === connectionId), "shown as closed");
        assert.equal(conns.data.closed.find((c) => c.id === connectionId).chatId, chatId);
    }
    assert.equal((await api.call("GET", "/realtime/poll", { token: b.token })).data.messages.unread, 0, "no unread badge for a closed chat");
    const home = await api.call("GET", "/home", { token: b.token });
    assert.equal(home.data.attention.some((x) => x.key === "chats"), false);

    // The other person cannot send interest again; the person who closed can.
    const blockedRetry = await api.call("POST", "/requests", { token: b.token, body: { recipientId: a.id } });
    assert.equal(blockedRetry.status, 409);
    assert.equal(blockedRetry.error.message, NOT_ACCEPTING);
    assert.equal((await api.call("GET", `/people/${a.id}`, { token: b.token })).data.canSendInterest, false);
    const closerProfile = await api.call("GET", `/people/${b.id}`, { token: a.token });
    assert.equal(closerProfile.data.canSendInterest, true);
    assert.equal(closerProfile.data.chatId, null, "no chat link while closed");
    assert.ok(closerProfile.data.closedAt);

    const retry = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal(retry.status, 201);
    const reopened = await api.call("POST", `/requests/${retry.data.id}/accept`, { token: b.token });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.data.chatId, chatId);
    assert.equal((await api.call("POST", `/chats/${chatId}/messages`, { token: b.token, body: { text: "Welcome back" } })).status, 201);
});

test("conversation ideas are suggestions only and are never sent", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: OPEN });
    const { chatId } = await connect(a, b);
    const profile = await api.call("GET", `/chats/${chatId}/profile`, { token: a.token });
    assert.equal(profile.status, 200);
    assert.ok(profile.data.ideas.length >= 1 && profile.data.ideas.length <= 4);
    assert.ok(profile.data.ideas.every((x) => typeof x === "string" && x.length > 10));
    assert.ok(profile.data.ideas.some((x) => x.includes("travel")), "ideas use shared interests");
    assert.equal((await api.call("GET", `/chats/${chatId}/messages`, { token: b.token })).data.items.length, 0, "nothing was sent");
    assert.equal((await notificationsOf(b)).some((n) => n.type === "message"), false);
});

// ---------------- Notification settings ----------------

test("notification settings decide which request, match and message notifications are created", async () => {
    const a = await member(api.call, { settings: OPEN });
    const b = await member(api.call, { settings: { ...OPEN, notifications: { requests: false } } });
    const sent = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal((await notificationsOf(b)).some((n) => n.type === "request_received"), false, "requests switched off");
    assert.equal((await api.call("GET", "/requests", { token: b.token })).data.received.length, 1, "the request itself still arrives");

    await api.call("PATCH", "/me/settings", { token: a.token, body: { notifications: { requests: false } } });
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: b.token });
    assert.equal((await notificationsOf(a)).some((n) => n.type === "request_accepted"), false, "match notification follows the requests switch");

    await api.call("PATCH", "/me/settings", { token: b.token, body: { notifications: { messages: false } } });
    await api.call("POST", `/chats/${accepted.data.chatId}/messages`, { token: a.token, body: { text: "Hello" } });
    assert.equal((await notificationsOf(b)).some((n) => n.type === "message"), false, "messages switched off");

    await api.call("PATCH", "/me/settings", { token: b.token, body: { notifications: { messages: true, inApp: false } } });
    await api.call("POST", `/chats/${accepted.data.chatId}/messages`, { token: a.token, body: { text: "Hello again" } });
    assert.equal((await notificationsOf(b)).length, 0, "in-app notifications switched off");

    await api.call("PATCH", "/me/settings", { token: b.token, body: { notifications: { inApp: true } } });
    await api.call("POST", `/chats/${accepted.data.chatId}/messages`, { token: a.token, body: { text: "Third" } });
    assert.ok((await notificationsOf(b)).some((n) => n.type === "message"), "switched back on");
});
