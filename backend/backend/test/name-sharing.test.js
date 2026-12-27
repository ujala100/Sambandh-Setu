/**
 * Name sharing (Settings > Privacy & Visibility > Profile information sharing > Name: "When off, only
 * your first initial is shown"), outside the cards that already honoured it (services/shownName.js):
 *
 * - The bell and push notifications name a person by their first initial while they keep their name
 *   to themselves, and by their first name otherwise; never by a surname.
 * - Home ("… is waiting on you"), the journey's Reflect page and the blocked list name them the same way.
 * - The person's own Home still greets them by their first name.
 */
// Read when the routes load (helpers loads the app).
process.env.RATE_LIMIT_PUSH_TEST_MAX = "1000";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const ece = require("http_ece");
const { start, member } = require("./helpers");
const Push = require("../services/push");

const KEY = crypto.randomBytes(24).toString("hex");
const OPEN = { whoCanSeeProfile: "everyone" };
const DISCOVERY = { peopleWhoCanFindMe: "everyone", ageRangeVisibility: "everyone" };

let api;
let sent = [];

before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    const webpush = await import("web-push");
    const vapid = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    api = await start();
    const boss = await member(api.call, { name: "Team Lead" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
    const flag = await api.call("PATCH", "/admin/features/web_push", { token: boss.token, body: { enabled: true } });
    assert.equal(flag.status, 200, JSON.stringify(flag.body));
    Push.setSender(async (details) => {
        sent.push(details);
        return { status: 201 };
    });
});
after(async () => {
    Push.setSender(null);
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    await api.stop();
});

/** A browser's push subscription with real keys, so what reaches the device can be decrypted. */
const device = () => {
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.generateKeys();
    const auth = crypto.randomBytes(16);
    return {
        ecdh,
        auth,
        subscription: { endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomBytes(18).toString("base64url")}`, expirationTime: null, keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } }
    };
};
const subscribe = async (m, d) => {
    const r = await api.call("POST", "/push/subscriptions", { token: m.token, body: { subscription: d.subscription } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
};
const pushedTo = (d) => sent.filter((s) => s.endpoint === d.subscription.endpoint)
    .map((s) => JSON.parse(ece.decrypt(s.body, { version: "aes128gcm", privateKey: d.ecdh, authSecret: d.auth }).toString("utf8")));
const bell = async (m) => {
    const r = await api.call("GET", "/notifications", { token: m.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.data.items;
};

test("a person who keeps their name to themselves is named by their first initial in the bell, push, Home, Reflect and the blocked list", async () => {
    const hidden = await member(api.call, { name: "Ishaan Kapoor", gender: "Man", settings: { privacy: { ...OPEN, sharing: { name: false } }, discovery: DISCOVERY } });
    const open = await member(api.call, { name: "Meera Iyer", settings: { privacy: OPEN, discovery: DISCOVERY } });
    const d = device();
    await subscribe(open, d);
    await Push.settle();
    sent = [];

    // An interest request from the person with their name hidden.
    const req = await api.call("POST", "/requests", { token: hidden.token, body: { recipientId: open.id } });
    assert.equal(req.status, 201, JSON.stringify(req.body));
    await Push.settle();
    const received = (await bell(open)).find((n) => n.type === "request_received");
    assert.ok(received, "the request is in the bell");
    assert.match(received.title, /\bI\./);
    assert.doesNotMatch(JSON.stringify(received), /Ishaan|Kapoor/);
    const pushes = pushedTo(d);
    assert.equal(pushes.length, 1);
    assert.match(pushes[0].title, /\bI\./);
    assert.doesNotMatch(JSON.stringify(pushes[0]), /Ishaan|Kapoor/);

    // Accepted: the person with their name shared is named by their first name, never their surname.
    const ok = await api.call("POST", `/requests/${req.data.id}/accept`, { token: open.token });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const accepted = (await bell(hidden)).find((n) => n.type === "request_accepted");
    assert.ok(accepted, "the acceptance is in the bell");
    assert.match(accepted.title, /\bMeera\b/);
    assert.doesNotMatch(JSON.stringify(accepted), /Iyer/);
    const connectionId = ok.data.connectionId;

    // They complete the first stage: the bell, push and Home say so with the initial.
    sent = [];
    const done = await api.call("POST", `/connections/${connectionId}/stages/connect/complete`, { token: hidden.token });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    await Push.settle();
    const stage = (await bell(open)).find((n) => n.type === "stage_completed");
    assert.ok(stage, "the completed stage is in the bell");
    assert.match(stage.title, /\bI\./);
    assert.doesNotMatch(JSON.stringify(stage), /Ishaan|Kapoor/);
    for (const p of pushedTo(d)) assert.doesNotMatch(JSON.stringify(p), /Ishaan|Kapoor/);
    const home = await api.call("GET", "/home", { token: open.token });
    assert.equal(home.status, 200, JSON.stringify(home.body));
    const waiting = home.data.attention.find((a) => a.key === `stage-${connectionId}`);
    assert.ok(waiting, JSON.stringify(home.data.attention));
    assert.equal(waiting.title, "I. is waiting on you");
    assert.doesNotMatch(JSON.stringify(home.data), /Ishaan|Kapoor/);

    // Their own Home still greets them by their first name.
    const own = await api.call("GET", "/home", { token: hidden.token });
    assert.equal(own.data.firstName, "Ishaan");

    // The journey's Reflect page names the partner the same way, both ways.
    const reflect = await api.call("GET", `/connections/${connectionId}/reflect`, { token: open.token });
    assert.equal(reflect.status, 200, JSON.stringify(reflect.body));
    assert.equal(reflect.data.partner.name, "I.");
    const back = await api.call("GET", `/connections/${connectionId}/reflect`, { token: hidden.token });
    assert.equal(back.data.partner.name, "Meera");

    // Blocked: the list names them as their card did.
    assert.equal((await api.call("POST", "/blocks", { token: open.token, body: { userId: hidden.id } })).status, 201);
    const blocks = await api.call("GET", "/blocks", { token: open.token });
    assert.equal(blocks.status, 200);
    const item = blocks.data.items.find((b) => b.userId === hidden.id);
    assert.equal(item.name, "I.");
    assert.doesNotMatch(JSON.stringify(blocks.data), /Ishaan|Kapoor/);
});

test("the blocked list names a person by their first name, never their surname", async () => {
    const blocker = await member(api.call, { name: "Nisha Rao", settings: { privacy: OPEN, discovery: DISCOVERY } });
    const other = await member(api.call, { name: "Arjun Sen Gupta", gender: "Man", settings: { privacy: OPEN, discovery: DISCOVERY } });
    assert.equal((await api.call("POST", "/blocks", { token: blocker.token, body: { userId: other.id } })).status, 201);
    const blocks = await api.call("GET", "/blocks", { token: blocker.token });
    const item = blocks.data.items.find((b) => b.userId === other.id);
    assert.equal(item.name, "Arjun");
    assert.doesNotMatch(JSON.stringify(blocks.data), /Sen|Gupta/);
});

test("the first initial is a whole character, also for a name that starts outside the basic plane", () => {
    const ShownName = require("../services/shownName");
    assert.equal(ShownName.shown({ display_name: "Ishaan Kapoor" }, { name: false }), "I.");
    assert.equal(ShownName.shown({ display_name: "Ishaan Kapoor" }, { name: true }), "Ishaan");
    assert.equal(ShownName.shown({ display_name: "Ishaan Kapoor" }, undefined), "Ishaan");
    assert.equal(ShownName.shown({ display_name: "मीरा अय्यर" }, { name: false }), "म.");
    assert.equal(ShownName.shown({ display_name: "\u{1D4D0}nya" }, { name: false }), "\u{1D4D0}.");
    assert.equal(ShownName.shown({ display_name: "" }, { name: false }), "M.");
});
