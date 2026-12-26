/**
 * Push notifications (services/push.js, controllers/pushController.js): a device turns push on, the
 * member's notifications reach it encrypted (decrypted here with the device's own key), the per-kind
 * choices and "Show names and details" are respected, only push services' addresses are accepted,
 * and every way a device must stop receiving removes it.
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_PUSH_TEST_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, beforeEach, test } = require("node:test");
const ece = require("http_ece");
const { start, member, PW, NEW_PW } = require("./helpers");
const Push = require("../services/push");

const KEY = crypto.randomBytes(24).toString("hex");
const OPEN = { privacy: { whoCanSeeProfile: "everyone" }, discovery: { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" } };

let api;
let db;
let boss;
/** What the push services received: { endpoint, headers, body }. */
let sent = [];
/** The HTTP status the next pushes get, per endpoint (default 201). */
let replies = {};

before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    // An ES module, loaded the way services/push.js loads it.
    const webpush = await import("web-push");
    const vapid = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Team Lead" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
    Push.setSender(async (details) => {
        sent.push(details);
        return { status: replies[details.endpoint] || 201 };
    });
});
after(async () => {
    Push.setSender(null);
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    await api.stop();
});
beforeEach(async () => {
    await Push.settle();
    sent = [];
    replies = {};
});

const setFlag = async (key, enabled) => {
    const r = await api.call("PATCH", `/admin/features/${key}`, { token: boss.token, body: { enabled } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};

/** A browser's push subscription with real keys, so pushes can be decrypted. */
const device = (host = "https://fcm.googleapis.com/fcm/send/") => {
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.generateKeys();
    const auth = crypto.randomBytes(16);
    return {
        ecdh,
        auth,
        subscription: { endpoint: `${host}${crypto.randomBytes(18).toString("base64url")}`, expirationTime: null, keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } }
    };
};
const subscribe = (m, d, ua = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36") =>
    fetch(`${api.base}/push/subscriptions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${m.token}`, "user-agent": ua },
        body: JSON.stringify({ subscription: d.subscription })
    }).then(async (r) => ({ status: r.status, body: await r.json() }));
const decrypt = (d, details) => JSON.parse(ece.decrypt(details.body, { version: "aes128gcm", privateKey: d.ecdh, authSecret: d.auth }).toString("utf8"));
const pushesTo = (d) => sent.filter((s) => s.endpoint === d.subscription.endpoint);
// Async on both engines: the Postgres adapter returns a promise.
const rows = async (m) => db.prepare("SELECT * FROM push_subscriptions WHERE user_id = ? ORDER BY created_at, id").all(m.id);
const connect = async (a, b) => {
    const r = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const ok = await api.call("POST", `/requests/${r.data.id}/accept`, { token: b.token });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    return ok.data;
};
const chatWith = async (a, b) => {
    const list = await api.call("GET", "/chats", { token: a.token });
    const chat = list.data.items.find((c) => c.person?.id === b.id);
    assert.ok(chat, JSON.stringify(list.body).slice(0, 300));
    return chat.id;
};

test("unavailable until the switch is on: state says so and a device cannot subscribe", async () => {
    const m = await member(api.call, { name: "Asha Rao" });
    const st = await api.call("POST", "/push/state", { token: m.token, body: {} });
    assert.equal(st.status, 200);
    assert.equal(st.data.available, false);
    assert.equal(st.data.publicKey, process.env.VAPID_PUBLIC_KEY);
    const r = await subscribe(m, device());
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, "PUSH_UNAVAILABLE");
    // Signed out: no state at all.
    assert.equal((await api.call("POST", "/push/state", { body: {} })).status, 401);
});

test("a device turns push on; only push services' addresses and complete keys are accepted", async () => {
    await setFlag("web_push", true);
    const m = await member(api.call, { name: "Bina Shah" });
    const d = device();
    const r = await subscribe(m, d);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.available, true);
    assert.equal(r.body.data.current.label, "Chrome on Android");
    assert.equal(r.body.data.devices.length, 1);
    assert.equal(r.body.data.devices[0].current, true);
    // The state call never returns push addresses or keys.
    assert.doesNotMatch(JSON.stringify(r.body), /fcm\.googleapis|p256dh|"auth"/);

    const bad = [
        "http://169.254.169.254/latest/meta-data/",
        "https://evil.example.com/push/abc",
        "https://fcm.googleapis.com:8443/fcm/send/abc",
        "https://user:pass@fcm.googleapis.com/fcm/send/abc",
        "https://fcm.googleapis.com.evil.example/fcm/send/abc",
        "http://127.0.0.1:9/push",
        "ftp://web.push.apple.com/abc"
    ];
    for (const endpoint of bad) {
        const x = device();
        x.subscription.endpoint = endpoint;
        const res = await subscribe(m, x);
        assert.equal(res.status, 400, endpoint);
    }
    for (const host of ["https://updates.push.services.mozilla.com/wpush/v2/", "https://web.push.apple.com/", "https://wns2-pn1p.notify.windows.com/w/?token="]) {
        assert.equal((await subscribe(m, device(host))).status, 201, host);
    }
    const noKeys = device();
    noKeys.subscription.keys.auth = "short";
    assert.equal((await subscribe(m, noKeys)).status, 400);
    const badPoint = device();
    badPoint.subscription.keys.p256dh = crypto.randomBytes(65).toString("base64url");
    assert.equal((await subscribe(m, badPoint)).status, 400);
});

test("a chat message reaches the other member's device encrypted, with the sender's first name and never the message", async () => {
    await setFlag("web_push", true);
    const a = await member(api.call, { name: "Chetan Kumar", gender: "Man", settings: OPEN });
    const b = await member(api.call, { name: "Divya Menon", settings: OPEN });
    await connect(a, b);
    const d = device();
    assert.equal((await subscribe(b, d)).status, 201);
    await Push.settle();
    sent = [];
    const chatId = await chatWith(a, b);
    const msg = await api.call("POST", `/chats/${chatId}/messages`, { token: a.token, body: { text: "Secret plans for Sunday" } });
    assert.equal(msg.status, 201, JSON.stringify(msg.body));
    await Push.settle();
    const got = pushesTo(d);
    assert.equal(got.length, 1);
    const details = got[0];
    assert.equal(details.method, "POST");
    assert.equal(details.headers["Content-Encoding"], "aes128gcm");
    assert.equal(String(details.headers.TTL), "86400");
    assert.equal(details.headers.Urgency, "high");
    assert.match(details.headers.Topic, /^[A-Za-z0-9_-]{32}$/);
    assert.match(details.headers.Authorization, /^vapid t=.+, k=/);
    // Encrypted: the push service sees no words.
    assert.doesNotMatch(details.body.toString("latin1"), /Chetan|Secret|message/);
    const p = decrypt(d, details);
    assert.equal(p.title, "New message from Chetan");
    assert.equal(p.body, "Open the chat to reply.");
    assert.equal(p.url, `/chats/${chatId}`);
    assert.equal(p.tag, `chat:${chatId}`);
    assert.equal(p.kind, "messages");
    assert.equal(p.alwaysShow, false);
    assert.doesNotMatch(JSON.stringify(p), /Secret plans/);
    // The sender's own devices get nothing.
    assert.equal(sent.length, 1);
});

test("per-kind choices, \"Show names and details\" off, and push independent of the bell", async () => {
    await setFlag("web_push", true);
    const a = await member(api.call, { name: "Esha Gupta", settings: OPEN });
    const b = await member(api.call, { name: "Farhan Ali", gender: "Man", settings: OPEN });
    const d = device();
    assert.equal((await subscribe(b, d)).status, 201);

    // Names off: only the kind of update.
    assert.equal((await api.call("PATCH", "/me/settings", { token: b.token, body: { notifications: { pushPreview: false } } })).status, 200);
    const req = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal(req.status, 201);
    await Push.settle();
    let p = decrypt(d, pushesTo(d).at(-1));
    assert.deepEqual([p.title, p.body, p.url], ["Sambandh", "You have a new request.", "/connections/requests"]);
    assert.doesNotMatch(JSON.stringify(p), /Esha/);

    // Requests off for push: nothing is sent, the bell still shows it.
    sent = [];
    assert.equal((await api.call("PATCH", "/me/settings", { token: b.token, body: { notifications: { pushPreview: true, pushKinds: { requests: false } } } })).status, 200);
    const c = await member(api.call, { name: "Gita Iyer", settings: OPEN });
    assert.equal((await api.call("POST", "/requests", { token: c.token, body: { recipientId: b.id } })).status, 201);
    await Push.settle();
    assert.equal(pushesTo(d).length, 0);
    const bell = await api.call("GET", "/notifications", { token: b.token });
    assert.ok(bell.data.items.some((n) => n.type === "request_received" && /Gita/.test(n.title)));

    // The bell off for requests, push on: the push still goes, and no bell item is made.
    assert.equal((await api.call("PATCH", "/me/settings", { token: b.token, body: { notifications: { requests: false, pushKinds: { requests: true } } } })).status, 200);
    const e = await member(api.call, { name: "Hema Joshi", settings: OPEN });
    assert.equal((await api.call("POST", "/requests", { token: e.token, body: { recipientId: b.id } })).status, 201);
    await Push.settle();
    p = decrypt(d, pushesTo(d).at(-1));
    assert.equal(p.title, "Hema is interested in you");
    const bell2 = await api.call("GET", "/notifications", { token: b.token });
    assert.ok(!bell2.data.items.some((n) => /Hema/.test(n.title)));
});

test("nothing from a blocked person, nothing to a suspended account, nothing while the switch is off; Pen shows the pen name only", async () => {
    await setFlag("web_push", true);
    const a = await member(api.call, { name: "Indra Nath", settings: OPEN });
    const b = await member(api.call, { name: "Jaya Pillai", settings: OPEN });
    const d = device();
    assert.equal((await subscribe(b, d)).status, 201);

    assert.equal((await api.call("POST", "/blocks", { token: b.token, body: { userId: a.id } })).status < 300, true);
    let out = await Push.deliver(b.id, { type: "message", actorId: a.id, refId: "x" });
    assert.equal(out.skipped, "blocked");

    out = await Push.deliver(b.id, { type: "pen_follow", actorId: a.id, refId: "moonlit", payload: { penName: "Moonlit", handle: "moonlit" } });
    assert.equal(out.skipped, "blocked");
    const c = await member(api.call, { name: "Kiran Bose", settings: OPEN });
    out = await Push.deliver(b.id, { type: "pen_follow", actorId: c.id, refId: "moonlit", payload: { penName: "Moonlit", handle: "moonlit" } });
    assert.equal(out.sent, 1);
    const p = decrypt(d, pushesTo(d).at(-1));
    assert.equal(p.title, "Moonlit followed you on Pen");
    assert.equal(p.url, "/pen/@moonlit");
    assert.doesNotMatch(JSON.stringify(p), /Kiran/);

    await setFlag("web_push", false);
    out = await Push.deliver(b.id, { type: "message", actorId: c.id, refId: "x" });
    assert.equal(out.skipped, "flag");
    await setFlag("web_push", true);

    await db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(b.id);
    out = await Push.deliver(b.id, { type: "message", actorId: c.id, refId: "x" });
    assert.equal(out.skipped, "account");
    await db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(b.id);
});

test("decisions about the member's own account are short on the lock screen; Apple devices are told to always show", async () => {
    await setFlag("web_push", true);
    const m = await member(api.call, { name: "Lata Das" });
    const apple = device("https://web.push.apple.com/");
    assert.equal((await subscribe(m, apple, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1")).status, 201);
    const out = await Push.deliver(m.id, { type: "moderation_action", refId: "act1", payload: { action: "warning", guidelineTitle: "Respect", guidelineText: "Be kind." } });
    assert.equal(out.sent, 1);
    const p = decrypt(apple, pushesTo(apple).at(-1));
    assert.deepEqual([p.title, p.body, p.url], ["An update about your account", "Open Sambandh to read it.", "/settings/privacy/reviews?actionId=act1"]);
    assert.equal(p.alwaysShow, true);
    assert.equal((await rows(m))[0].label, "Safari on iPhone");
});

test("a subscription the push service says is gone, refused or failing again and again is removed; busy or unreachable is kept", async () => {
    await setFlag("web_push", true);
    const m = await member(api.call, { name: "Meera Sen" });
    const gone = device();
    const busy = device();
    const failing = device();
    for (const d of [gone, busy, failing]) assert.equal((await subscribe(m, d)).status, 201);
    replies[gone.subscription.endpoint] = 410;
    replies[busy.subscription.endpoint] = 429;
    replies[failing.subscription.endpoint] = 503;
    await Push.deliver(m.id, { type: "membership_ending", payload: {} });
    let left = (await rows(m)).map((r) => r.endpoint);
    assert.ok(!left.includes(gone.subscription.endpoint));
    assert.ok(left.includes(busy.subscription.endpoint) && left.includes(failing.subscription.endpoint));
    for (let i = 0; i < Push.FAILURE_LIMIT; i += 1) await Push.deliver(m.id, { type: "membership_ending", payload: {} });
    left = (await rows(m)).map((r) => r.endpoint);
    assert.equal(left.length, 0, "both removed after FAILURE_LIMIT failures in a row");

    // A success resets the count.
    const flaky = device();
    assert.equal((await subscribe(m, flaky)).status, 201);
    replies[flaky.subscription.endpoint] = 500;
    for (let i = 0; i < Push.FAILURE_LIMIT - 1; i += 1) await Push.deliver(m.id, { type: "membership_ending", payload: {} });
    replies[flaky.subscription.endpoint] = 201;
    await Push.deliver(m.id, { type: "membership_ending", payload: {} });
    assert.equal((await rows(m))[0].failures, 0);
    assert.ok((await rows(m))[0].last_sent_at);
});

test("logging out stops this device; everywhere, a reset and a password change stop the others", async () => {
    await setFlag("web_push", true);
    const m = await member(api.call, { name: "Nisha Roy" });
    const here = device();
    const other = device();
    const third = device();
    for (const d of [here, other, third]) assert.equal((await subscribe(m, d)).status, 201);

    // A password change keeps this device (it sends its endpoint), the others stop.
    const changed = await api.call("POST", "/auth/change-password", { token: m.token, body: { currentPassword: PW, newPassword: NEW_PW, pushEndpoint: here.subscription.endpoint } });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    m.token = changed.data.token;
    assert.deepEqual((await rows(m)).map((r) => r.endpoint), [here.subscription.endpoint]);

    // Logging out with this device's endpoint removes it.
    const out = await api.call("POST", "/auth/logout", { token: m.token, body: { pushEndpoint: here.subscription.endpoint } });
    assert.equal(out.status, 200);
    assert.equal((await rows(m)).length, 0);

    // Logging out everywhere removes all.
    for (const d of [here, other]) assert.equal((await subscribe(m, d)).status, 201);
    assert.equal((await api.call("POST", "/auth/logout", { token: m.token, body: { everywhere: true } })).status, 200);
    assert.equal((await rows(m)).length, 0);

    // A password reset (someone else may have had the account) removes all.
    const login = await api.call("POST", "/auth/login", { body: { email: m.email, password: NEW_PW } });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    m.token = login.data.token;
    for (const d of [here, other]) assert.equal((await subscribe(m, d)).status, 201);
    const previous = process.env.EMAIL_PROVIDER;
    process.env.EMAIL_PROVIDER = "console";
    const original = console.info;
    const lines = [];
    console.info = (...args) => { lines.push(args.map(String).join(" ")); };
    try {
        assert.equal((await api.call("POST", "/auth/forgot-password", { body: { email: m.email } })).status, 200);
    } finally {
        console.info = original;
        if (previous === undefined) delete process.env.EMAIL_PROVIDER;
        else process.env.EMAIL_PROVIDER = previous;
    }
    const code = lines.filter((l) => l.startsWith("[email:console]")).map((l) => /\b(\d{6})\b/.exec(l.split("\n").slice(1).join(" "))?.[1]).find(Boolean);
    assert.ok(code, "a reset code was emailed");
    const reset = await api.call("POST", "/auth/reset-password", { body: { email: m.email, code, newPassword: PW } });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal((await rows(m)).length, 0);
});

test("one browser, one subscription: a device used by another member moves to the one signed in; at most 10 devices", async () => {
    await setFlag("web_push", true);
    const a = await member(api.call, { name: "Om Prakash" });
    const b = await member(api.call, { name: "Pooja Varma" });
    const shared = device();
    assert.equal((await subscribe(a, shared)).status, 201);
    assert.equal((await subscribe(b, shared)).status, 201);
    assert.equal((await rows(a)).length, 0);
    assert.equal((await rows(b)).length, 1);

    for (let i = 0; i < Push.MAX_DEVICES + 2; i += 1) assert.equal((await subscribe(b, device())).status, 201);
    assert.equal((await rows(b)).length, Push.MAX_DEVICES);

    // Turning push off on one device, then removing another from the list.
    const st = await api.call("POST", "/push/state", { token: b.token, body: {} });
    const victim = st.data.devices[0];
    assert.equal((await api.call("DELETE", `/push/devices/${victim.id}`, { token: b.token, body: {} })).status, 200);
    assert.equal((await rows(b)).length, Push.MAX_DEVICES - 1);
    assert.equal((await api.call("DELETE", `/push/devices/${victim.id}`, { token: b.token, body: {} })).status, 404);
    // Someone else's device cannot be removed.
    const other = (await rows(b))[0];
    assert.equal((await api.call("DELETE", `/push/devices/${other.id}`, { token: a.token, body: {} })).status, 404);
    const off = await api.call("DELETE", "/push/subscriptions", { token: b.token, body: { endpoint: other.endpoint } });
    assert.equal(off.status, 200);
    assert.equal((await rows(b)).length, Push.MAX_DEVICES - 2);
});

test("the service worker's resubscribe needs the old subscription's secret; the answer is the same either way", async () => {
    await setFlag("web_push", true);
    const m = await member(api.call, { name: "Quasar Mehta" });
    const old = device();
    assert.equal((await subscribe(m, old)).status, 201);
    const next = device();
    const wrong = await api.call("POST", "/push/resubscribe", { body: { oldEndpoint: old.subscription.endpoint, oldAuth: crypto.randomBytes(16).toString("base64url"), subscription: next.subscription } });
    assert.equal(wrong.status, 200);
    assert.deepEqual((await rows(m)).map((r) => r.endpoint), [old.subscription.endpoint]);
    const right = await api.call("POST", "/push/resubscribe", { body: { oldEndpoint: old.subscription.endpoint, oldAuth: old.subscription.keys.auth, subscription: next.subscription } });
    assert.equal(right.status, 200);
    assert.deepEqual(right.data, wrong.data);
    assert.deepEqual((await rows(m)).map((r) => r.endpoint), [next.subscription.endpoint]);
    // The new keys are used.
    await Push.deliver(m.id, { type: "membership_ending", payload: {} });
    assert.equal(decrypt(next, pushesTo(next).at(-1)).title, "Your membership ends soon");
    // A made-up address is refused before anything is looked up.
    const evil = device();
    evil.subscription.endpoint = "https://evil.example.com/x";
    assert.equal((await api.call("POST", "/push/resubscribe", { body: { oldEndpoint: next.subscription.endpoint, oldAuth: next.subscription.keys.auth, subscription: evil.subscription } })).status, 400);
});

test("a test notification goes to this device only; unknown devices are refused", async () => {
    await setFlag("web_push", true);
    const m = await member(api.call, { name: "Rhea Kapoor" });
    const d = device();
    const e = device();
    assert.equal((await subscribe(m, d)).status, 201);
    assert.equal((await subscribe(m, e)).status, 201);
    const r = await api.call("POST", "/push/test", { token: m.token, body: { endpoint: d.subscription.endpoint } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(pushesTo(d).length, 1);
    assert.equal(pushesTo(e).length, 0);
    assert.equal(decrypt(d, pushesTo(d)[0]).title, "Push notifications are on");
    assert.equal(decrypt(d, pushesTo(d)[0]).alwaysShow, true, "shown even while Sambandh is open");
    assert.equal((await api.call("POST", "/push/test", { token: m.token, body: { endpoint: "https://fcm.googleapis.com/fcm/send/unknown" } })).status, 404);
    replies[d.subscription.endpoint] = 410;
    const ended = await api.call("POST", "/push/test", { token: m.token, body: { endpoint: d.subscription.endpoint } });
    assert.equal(ended.status, 502);
    assert.equal((await rows(m)).length, 1);
});

test("devices not used signed in for 35 days are deleted; using the app keeps them; the export lists them without addresses", async () => {
    await setFlag("web_push", true);
    const m = await member(api.call, { name: "Sana Qureshi" });
    const fresh = device();
    const stale = device();
    for (const d of [fresh, stale]) assert.equal((await subscribe(m, d)).status, 201);
    const old = new Date(Date.now() - 36 * 864e5).toISOString();
    await db.prepare("UPDATE push_subscriptions SET last_seen_at = ? WHERE user_id = ?").run(old, m.id);
    // The app's start-up check from the fresh device marks it as used.
    const st = await api.call("POST", "/push/state", { token: m.token, body: { endpoint: fresh.subscription.endpoint } });
    assert.equal(st.data.current.current, true);
    assert.ok(await Push.purgeStale() >= 1);
    assert.deepEqual((await rows(m)).map((r) => r.endpoint), [fresh.subscription.endpoint]);

    const exp = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(exp.status, 200, JSON.stringify(exp.body).slice(0, 300));
    const data = exp.data.data || exp.data;
    assert.equal(data.pushDevices.length, 1);
    assert.equal(data.pushDevices[0].label, "Chrome on Android");
    assert.doesNotMatch(JSON.stringify(data.pushDevices), /fcm|p256dh|auth/);
});

test("the team console says whether the VAPID keys are set, never the keys themselves", async () => {
    let r = await api.call("GET", "/admin/features", { token: boss.token });
    assert.equal(r.status, 200);
    let f = r.data.features.find((x) => x.key === "web_push");
    assert.deepEqual(f.setup, { ready: true, note: "The VAPID keys are set on the server." });
    assert.equal(r.data.features.find((x) => x.key === "chat").setup, undefined);
    assert.ok(!JSON.stringify(r.body).includes(process.env.VAPID_PRIVATE_KEY));
    const saved = process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    try {
        r = await api.call("GET", "/admin/features", { token: boss.token });
        f = r.data.features.find((x) => x.key === "web_push");
        assert.equal(f.setup.ready, false);
        assert.match(f.setup.note, /not set/);
    } finally {
        process.env.VAPID_PRIVATE_KEY = saved;
    }
});
