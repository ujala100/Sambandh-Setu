/**
 * Pen, the writing section (owner directive 24 Dec 2026, as limited by Part B): profiles and handles,
 * writing and publishing, the nine audiences, co-authors, blocks, following and Pen connections (which
 * never open chat or make a match), responses and appreciation, mute, hide, reposts, saves and
 * collections, the opt-in link with dating, reports and requests for review, the member's download,
 * Leave Pen and account deletion, Discover staying independent of Pen, and the public pages.
 * Every test makes its own members.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { before, after, test } = require("node:test");

// Per-member limits: these tests reuse a few members for many steps.
process.env.PEN_WRITES_PER_HOUR = "100000";
process.env.PEN_SOCIAL_PER_HOUR = "100000";
process.env.PEN_RESPONSES_PER_MINUTE = "100000";
process.env.RATE_LIMIT_APPEAL_IP_MAX = "1000";
process.env.RATE_LIMIT_APPEAL_EMAIL_MAX = "1000";
// Public pages build their links from the request's host unless APP_URL is set.
process.env.APP_URL = "";
const { start, member, PW } = require("./helpers");
const { getDb, generateId, nowIso } = require("../db");
const { pairKey } = require("../utils/helpers");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let site;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
    site = api.base.replace(/\/api$/, "");
});
after(async () => { await api.stop(); });

const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
const LONG = "Patience is a quiet kind of courage. It asks us to stay with a question long enough for an honest answer to arrive.";

const ok = (r, status = 200) => {
    assert.equal(r.status, status, JSON.stringify(r.body));
    return r.data;
};
const fails = (r, status, code) => {
    assert.equal(r.status, status, JSON.stringify(r.body));
    if (code) assert.equal(r.error?.code, code);
    return r;
};
/** A topic used by one test only, so feeds can be read without other tests' publications. */
const tag = () => `t${crypto.randomBytes(4).toString("hex")}`;

let seq = 0;
/** A member who has set up Pen. */
const writer = async ({ settings = OPEN, consent = false, displayName } = {}) => {
    const m = await member(api.call, { settings });
    seq += 1;
    const handle = `pen_writer_${seq}`;
    const name = displayName || `Ink Writer ${seq}`;
    ok(await api.call("PUT", "/pen/me", { token: m.token, body: { handle, displayName: name, ...(consent ? { publicConsent: true } : {}) } }));
    return { ...m, handle, name };
};
const draft = async (w, body = {}) => ok(await api.call("POST", "/pen/publications", { token: w.token, body: { kind: "post", body: LONG, ...body } }), 201);
const publish = async (w, body = {}, extra = {}) => {
    const d = await draft(w, body);
    return ok(await api.call("POST", `/pen/publications/${d.id}/publish`, { token: w.token, body: extra }));
};
const read = (m, id) => api.call("GET", `/pen/p/${id}`, m ? { token: m.token } : {});
const feedIds = async (m, query) => (ok(await api.call("GET", `/pen/feed?${query}`, m ? { token: m.token } : {})).items || []).map((i) => i.id);
const notificationsOf = async (m) => ok(await api.call("GET", "/notifications", { token: m.token })).items;
const verifyIdentity = (userId) => getDb()
    .prepare("INSERT INTO verifications (id, user_id, type, doc_type, status, details, photo_ids, created_at, updated_at) VALUES (?, ?, 'identity', 'Passport', 'verified', '{}', '[]', ?, ?)")
    .run(generateId(), userId, nowIso(), nowIso());
const connectDating = async (a, b) => {
    const sent = ok(await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } }), 201);
    return ok(await api.call("POST", `/requests/${sent.id}/accept`, { token: b.token }));
};

// Claims are rate limited, so the tests share one super admin.
let boss = null;
const superAdmin = async () => {
    if (boss) return boss;
    const m = await member(api.call);
    ok(await api.call("POST", "/admin/claim", { token: m.token, body: { key: KEY } }));
    boss = m;
    return m;
};

/** GET a page of the site (not the API) without following redirects. */
const page = (p, headers = {}) => new Promise((resolve, reject) => {
    const u = new URL(site + p);
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "GET", headers }, (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c) => { body += c; });
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
});

// ---------------- Setting up Pen ----------------

test("setting up Pen: its own handle and pen name, nothing from dating is shown, and Pen stays optional", async () => {
    const m = await member(api.call, { settings: OPEN });
    const fresh = ok(await api.call("GET", "/pen/me", { token: m.token }));
    assert.equal(fresh.profile, null);
    assert.match(fresh.suggestion.handle, /^[a-z0-9_]{3,30}$/);
    fails(await api.call("GET", "/pen/me"), 401);
    fails(await api.call("POST", "/pen/publications", { token: m.token, body: { body: LONG } }), 409, "PEN_PROFILE_REQUIRED");

    fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: "ab", displayName: "Ink" } }), 400);
    fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: "has space", displayName: "Ink" } }), 400);
    fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: "Admin", displayName: "Ink" } }), 409, "HANDLE_TAKEN");
    fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: m.id, displayName: "Ink" } }), 409, "HANDLE_TAKEN");
    fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: "quiet_ink" } }), 400, undefined);

    const mine = ok(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: "@Quiet_Ink", displayName: "Moonlit Pages", bio: "Short poems." } }));
    assert.deepEqual(mine, {
        handle: "quiet_ink", displayName: "Moonlit Pages", bio: "Short poems.", hideCounts: false, linkDating: false,
        defaultAudience: "members", defaultResponses: "everyone", publicConsent: false, confirmed: false, path: "/pen/@quiet_ink"
    });
    const other = await member(api.call, { settings: OPEN });
    fails(await api.call("PUT", "/pen/me", { token: other.token, body: { handle: "QUIET_INK", displayName: "Copy" } }), 409, "HANDLE_TAKEN");
    fails(await api.call("PUT", "/pen/me", { token: m.token, body: { defaultAudience: "public" } }), 409, "PUBLIC_CONSENT_REQUIRED");
    const consented = ok(await api.call("PUT", "/pen/me", { token: m.token, body: { defaultAudience: "public", publicConsent: true } }));
    assert.equal(consented.publicConsent, true);
    assert.equal(consented.defaultAudience, "public");
    // A new publication with a public default still never defaults to search indexing.
    assert.equal((await draft({ token: m.token })).audience, "public");

    const seen = ok(await api.call("GET", "/pen/authors/quiet_ink", { token: other.token }));
    assert.equal(seen.displayName, "Moonlit Pages");
    assert.equal(seen.bio, "Short poems.");
    assert.equal(seen.dating, null);
    const json = JSON.stringify(seen);
    for (const secret of [m.id, m.email, "Hyderabad", "Member "]) assert.ok(!json.includes(secret), `leaked ${secret}`);

    // Pen is optional: no Pen profile, dating as before, and no Pen section on the dating profile.
    ok(await api.call("GET", "/discover?page=1", { token: other.token }));
    assert.equal(ok(await api.call("GET", `/people/${other.id}`, { token: m.token })).pen, null);
});

// ---------------- Writing ----------------

test("writing: drafts, publishing, editing with revisions, scheduling, unpublishing and deleting", async () => {
    const w = await writer();
    const reader = await member(api.call, { settings: OPEN });
    const d = await draft(w, { kind: "essay", title: "", body: "A first draft." });
    assert.equal(d.status, "draft");
    assert.equal(d.audience, "members");
    fails(await read(reader, d.id), 404);
    fails(await api.call("POST", `/pen/publications/${d.id}/publish`, { token: w.token, body: {} }), 400);
    const titled = ok(await api.call("PATCH", `/pen/publications/${d.id}`, { token: w.token, body: { title: "On Patience", body: LONG, topics: ["#Life Lessons", "life-lessons", "Kindness"] } }));
    assert.equal(titled.path, `/pen/p/${d.id}-on-patience`);
    assert.deepEqual(titled.topics, ["life-lessons", "kindness"]);
    fails(await api.call("PATCH", `/pen/publications/${d.id}`, { token: w.token, body: { topics: ["a", "b", "c", "d", "e", "f"] } }), 400);

    const live = ok(await api.call("POST", `/pen/publications/${d.id}/publish`, { token: w.token, body: {} }));
    assert.equal(live.status, "published");
    const got = ok(await read(reader, d.id));
    assert.equal(got.publication.title, "On Patience");
    assert.equal(got.publication.body, LONG);
    assert.equal(got.publication.viewer.isAuthor, false);
    assert.equal(got.author.handle, w.handle);
    fails(await api.call("PATCH", `/pen/publications/${d.id}`, { token: reader.token, body: { body: "Mine now" } }), 404);

    const edited = ok(await api.call("PATCH", `/pen/publications/${d.id}`, { token: w.token, body: { body: `${LONG} Edited.` } }));
    assert.ok(edited.editedAt);
    const revs = ok(await api.call("GET", `/pen/publications/${d.id}/revisions`, { token: w.token })).items;
    const before = revs.find((r) => r.note === "Before an edit");
    assert.equal(before.body, LONG);
    fails(await api.call("GET", `/pen/publications/${d.id}/revisions`, { token: reader.token }), 404);
    assert.equal(ok(await api.call("POST", `/pen/publications/${d.id}/revisions/${before.id}/restore`, { token: w.token })).body, LONG);

    ok(await api.call("POST", `/pen/publications/${d.id}/unpublish`, { token: w.token }));
    fails(await read(reader, d.id), 404);
    ok(await api.call("POST", `/pen/publications/${d.id}/publish`, { token: w.token, body: {} }));
    ok(await read(reader, d.id));
    assert.deepEqual(ok(await api.call("DELETE", `/pen/publications/${d.id}`, { token: w.token })), { id: d.id, deleted: true });
    fails(await read(reader, d.id), 404);
    fails(await api.call("GET", `/pen/publications/${d.id}/edit`, { token: w.token }), 404);
    const row = await getDb().prepare("SELECT title, body, deleted_at FROM pen_publications WHERE id = ?").get(d.id);
    assert.ok(row.deleted_at, "a tombstone stays so every device drops it");
    assert.equal(row.title, "");
    assert.equal(row.body, "");
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM pen_revisions WHERE publication_id = ?").get(d.id)).n), 0);

    // Scheduled work stays invisible until its time.
    const t = tag();
    const later = await draft(w, { topics: [t] });
    const sched = ok(await api.call("POST", `/pen/publications/${later.id}/publish`, { token: w.token, body: { at: new Date(Date.now() + 2 * 3600e3).toISOString() } }));
    assert.equal(sched.status, "scheduled");
    fails(await read(reader, later.id), 404);
    assert.deepEqual(await feedIds(reader, `tab=latest&topic=${t}`), []);
    fails(await api.call("POST", `/pen/publications/${later.id}/publish`, { token: w.token, body: { at: new Date(Date.now() + 400 * 864e5).toISOString() } }), 400);
    await getDb().prepare("UPDATE pen_publications SET published_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), later.id);
    ok(await read(reader, later.id));
    assert.deepEqual(await feedIds(reader, `tab=latest&topic=${t}`), [later.id]);

    assert.equal((await draft(w, { kind: "journal" })).audience, "only_me", "a journal entry starts private");
    fails(await api.call("POST", "/pen/publications", { token: w.token, body: { kind: "novel" } }), 400);
});

// ---------------- Audiences ----------------

test("every audience is checked on the server, for single reads and for feeds", async () => {
    const t = tag();
    const author = await writer({ consent: true });
    const anyone = await member(api.call, { settings: OPEN });
    const chosen = await writer();
    const circle = await writer();
    const pal = await writer();
    const asked = await writer();
    const match = await writer();
    const verified = await member(api.call, { settings: OPEN });
    await verifyIdentity(verified.id);
    // Signed up but not onboarded: age unknown, so they read like a visitor.
    const unfinished = ok(await api.call("POST", "/auth/signup", { body: { fullName: "Still Signing Up", email: `unfinished-${t}@example.com`, password: PW, acceptTerms: true } }), 201);

    ok(await api.call("PUT", `/pen/circle/${circle.handle}`, { token: author.token }));
    const request = ok(await api.call("POST", `/pen/authors/${author.handle}/connect`, { token: pal.token }));
    assert.equal(request.state, "requested");
    assert.equal(ok(await api.call("POST", `/pen/connections/${request.id}/accept`, { token: author.token })).state, "connected");
    ok(await api.call("POST", `/pen/authors/${author.handle}/connect`, { token: asked.token }));
    await connectDating(match, author);

    fails(await api.call("POST", "/pen/publications", { token: chosen.token, body: { body: LONG, audience: "public" } }), 409, "PUBLIC_CONSENT_REQUIRED");
    fails(await api.call("POST", "/pen/publications", { token: author.token, body: { body: LONG, audience: "public_indexed" } }), 409, "INDEX_CONSENT_REQUIRED");
    fails(await api.call("POST", "/pen/publications", { token: author.token, body: { body: LONG, audience: "selected", selected: ["nobody_uses_this"] } }), 400);
    const empty = await draft(author, { audience: "selected" });
    fails(await api.call("POST", `/pen/publications/${empty.id}/publish`, { token: author.token, body: {} }), 400);

    const pubs = {};
    for (const audience of ["only_me", "selected", "close_circle", "mutual_connections", "mutual_matches", "verified", "members", "public", "public_indexed"]) {
        const extra = audience === "selected" ? { selected: [chosen.handle] } : audience === "public_indexed" ? { indexConsent: true } : {};
        pubs[audience] = (await publish(author, { audience, topics: [t], ...extra })).id;
    }
    const readers = { author, anyone, chosen, circle, pal, asked, match, verified, unfinished: { token: unfinished.token }, anon: null };
    const signedIn = Object.keys(readers).filter((k) => k !== "anon" && k !== "unfinished");
    const expected = {
        only_me: ["author"],
        selected: ["author", "chosen"],
        close_circle: ["author", "circle"],
        mutual_connections: ["author", "pal"],
        mutual_matches: ["author", "match"],
        verified: ["author", "verified"],
        members: signedIn,
        public: Object.keys(readers),
        public_indexed: Object.keys(readers)
    };
    for (const [audience, id] of Object.entries(pubs)) {
        for (const [who, m] of Object.entries(readers)) {
            assert.equal((await read(m, id)).status, expected[audience].includes(who) ? 200 : 404, `${who} reading "${audience}"`);
        }
    }
    for (const [who, m] of Object.entries(readers)) {
        const want = Object.entries(pubs).filter(([aud]) => expected[aud].includes(who)).map(([, id]) => id).sort();
        assert.deepEqual((await feedIds(m, `tab=latest&topic=${t}`)).sort(), want, `${who}'s feed`);
    }
    assert.deepEqual(ok(await api.call("GET", `/pen/publications/${pubs.selected}/edit`, { token: author.token })).selected, [chosen.handle]);
    const feed = await api.call("GET", `/pen/feed?tab=latest&topic=${t}`, { token: anyone.token });
    assert.ok(!JSON.stringify(feed.body).includes(author.id), "no account ids in Pen answers");

    // Lists change access at once.
    ok(await api.call("DELETE", `/pen/circle/${circle.handle}`, { token: author.token }));
    fails(await read(circle, pubs.close_circle), 404);
    ok(await api.call("DELETE", `/pen/authors/${author.handle}/connect`, { token: pal.token }));
    fails(await read(pal, pubs.mutual_connections), 404);
    ok(await api.call("PATCH", `/pen/publications/${pubs.members}`, { token: author.token, body: { audience: "only_me" } }));
    fails(await read(anyone, pubs.members), 404);
});

test("co-authors: invited by handle, edit the text only, and appear in the byline once they accept", async () => {
    const a = await writer();
    const b = await writer();
    const reader = await member(api.call, { settings: OPEN });
    const d = await draft(a, { title: "Together", kind: "essay" });
    fails(await api.call("POST", `/pen/publications/${d.id}/contributors`, { token: a.token, body: { handle: "nobody_uses_this" } }), 404);
    ok(await api.call("POST", `/pen/publications/${d.id}/contributors`, { token: a.token, body: { handle: b.handle } }), 201);
    fails(await api.call("POST", `/pen/publications/${d.id}/contributors`, { token: a.token, body: { handle: b.handle } }), 409);
    assert.deepEqual(ok(await api.call("GET", "/pen/invitations", { token: b.token })).items.map((i) => i.id), [d.id]);
    const invite = (await notificationsOf(b)).find((n) => n.type === "pen_invite");
    assert.equal(invite.actorId, null);
    assert.equal(invite.title, `${a.name} invited you to co-author “Together”`);
    fails(await api.call("PATCH", `/pen/publications/${d.id}`, { token: b.token, body: { body: "Before accepting" } }), 404);

    ok(await api.call("POST", `/pen/invitations/${d.id}/accept`, { token: b.token }));
    ok(await api.call("PATCH", `/pen/publications/${d.id}`, { token: b.token, body: { body: `${LONG} Written together.` } }));
    fails(await api.call("PATCH", `/pen/publications/${d.id}`, { token: b.token, body: { audience: "members", body: "x" } }), 403);
    fails(await api.call("POST", `/pen/publications/${d.id}/publish`, { token: b.token, body: {} }), 404);
    ok(await api.call("POST", `/pen/publications/${d.id}/publish`, { token: a.token, body: {} }));
    const seen = ok(await read(reader, d.id)).publication;
    assert.deepEqual(seen.contributors.map((c) => c.handle), [b.handle]);
    assert.ok(seen.body.endsWith("Written together."));
    ok(await api.call("DELETE", `/pen/publications/${d.id}/contributors/${b.handle}`, { token: b.token }));
    assert.deepEqual(ok(await read(reader, d.id)).publication.contributors, []);
});

// ---------------- Blocks ----------------

test("a block hides Pen both ways, ends follows, Pen connections and circle places, and is listed by pen name only", async () => {
    const a = await writer();
    const b = await writer();
    const pubA = await publish(a);
    const pubB = await publish(b);
    ok(await api.call("POST", `/pen/authors/${a.handle}/follow`, { token: b.token }));
    ok(await api.call("PUT", `/pen/circle/${b.handle}`, { token: a.token }));
    const c = ok(await api.call("POST", `/pen/authors/${a.handle}/connect`, { token: b.token }));
    ok(await api.call("POST", `/pen/connections/${c.id}/accept`, { token: a.token }));

    assert.deepEqual(ok(await api.call("POST", `/pen/authors/${b.handle}/block`, { token: a.token }), 201), { blocked: true });
    fails(await read(b, pubA.id), 404);
    fails(await read(a, pubB.id), 404);
    fails(await api.call("GET", `/pen/authors/${a.handle}`, { token: b.token }), 404);
    fails(await api.call("GET", `/pen/authors/${b.handle}`, { token: a.token }), 404);
    fails(await api.call("POST", `/pen/authors/${a.handle}/follow`, { token: b.token }), 404);
    assert.deepEqual(ok(await api.call("GET", "/pen/me/people/followers", { token: a.token })).items, []);
    assert.deepEqual(ok(await api.call("GET", "/pen/circle", { token: a.token })).items, []);
    assert.equal((await getDb().prepare("SELECT status FROM pen_connections WHERE id = ?").get(c.id)).status, "withdrawn");

    const list = ok(await api.call("GET", "/blocks", { token: a.token })).items;
    assert.equal(list.length, 1);
    assert.equal(list[0].userId, null);
    assert.equal(list[0].handle, b.handle);
    assert.equal(list[0].name, b.name);
    assert.equal(list[0].source, "pen");
    assert.ok(!JSON.stringify(list).includes(b.id), "the account behind the pen name stays private");
    fails(await api.call("DELETE", `/blocks/pen/${"0".repeat(32)}`, { token: a.token }), 404);
    fails(await api.call("DELETE", `/blocks/pen/${list[0].ref}`, { token: b.token }), 404);
    ok(await api.call("DELETE", `/blocks/pen/${list[0].ref}`, { token: a.token }));
    ok(await read(b, pubA.id));
    ok(await read(a, pubB.id));

    // A block made from a dating profile hides Pen too.
    ok(await api.call("POST", "/blocks", { token: b.token, body: { userId: a.id } }), 201);
    fails(await read(a, pubB.id), 404);
    fails(await read(b, pubA.id), 404);
    assert.equal(ok(await api.call("GET", "/blocks", { token: b.token })).items[0].source, "dating");
});

// ---------------- Following and connections ----------------

test("following is one way and never opens chat, a request or a match; a Pen connection does not either", async () => {
    const t = tag();
    const a = await writer();
    const b = await writer();
    const pub = await publish(a, { topics: [t] });
    fails(await api.call("POST", `/pen/authors/${b.handle}/follow`, { token: b.token }), 400);
    assert.deepEqual(ok(await api.call("POST", `/pen/authors/${a.handle}/follow`, { token: b.token })), { following: true });
    ok(await api.call("POST", `/pen/authors/${a.handle}/follow`, { token: b.token }));
    const notes = (await notificationsOf(a)).filter((n) => n.type === "pen_follow");
    assert.equal(notes.length, 1, "following twice notifies once");
    assert.equal(notes[0].actorId, null);
    assert.equal(notes[0].title, `${b.name} followed you on Pen`);
    assert.ok(!JSON.stringify(notes).includes(b.id));
    assert.deepEqual(ok(await api.call("GET", "/pen/me/people/followers", { token: a.token })).items.map((p) => p.handle), [b.handle]);
    assert.deepEqual(await feedIds(b, `tab=following&topic=${t}`), [pub.id]);
    const view = ok(await api.call("GET", `/pen/authors/${a.handle}`, { token: b.token }));
    assert.equal(view.relation.following, true);
    assert.equal(view.counts.followers, 1);
    assert.equal(view.dating, null);

    const c = ok(await api.call("POST", `/pen/authors/${b.handle}/connect`, { token: a.token }));
    assert.ok((await notificationsOf(b)).some((n) => n.type === "pen_connection_request" && n.actorId === null));
    assert.equal(ok(await api.call("POST", `/pen/connections/${c.id}/accept`, { token: b.token })).state, "connected");
    assert.deepEqual(ok(await api.call("GET", "/pen/connections", { token: a.token })).connected.map((p) => p.handle), [b.handle]);
    const key = pairKey(a.id, b.id);
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM connection_requests WHERE pair_key = ?").get(key)).n), 0, "no interest request");
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM connections WHERE pair_key = ?").get(key)).n), 0, "no match, so no chat");
    for (const m of [a, b]) assert.deepEqual(ok(await api.call("GET", "/chats", { token: m.token })).items, []);

    // Counts can be hidden from others.
    ok(await api.call("PUT", "/pen/me", { token: a.token, body: { hideCounts: true } }));
    assert.equal(ok(await api.call("GET", `/pen/authors/${a.handle}`, { token: b.token })).counts, null);
    assert.equal(ok(await read(b, pub.id)).publication.counts, null);
    assert.ok(ok(await api.call("GET", `/pen/authors/${a.handle}`, { token: a.token })).counts, "the writer still sees their own");

    ok(await api.call("DELETE", `/pen/authors/${a.handle}/follow`, { token: b.token }));
    assert.equal((await notificationsOf(a)).filter((n) => n.type === "pen_follow").length, 0, "unfollowing takes the notification back");

    // Pen notifications can be turned off without touching dating notifications.
    ok(await api.call("PATCH", "/me/settings", { token: a.token, body: { notifications: { pen: false } } }));
    ok(await api.call("POST", `/pen/authors/${a.handle}/follow`, { token: b.token }));
    assert.equal((await notificationsOf(a)).filter((n) => n.type === "pen_follow").length, 0);
});

// ---------------- Responses and appreciation ----------------

test("responses follow the writer's setting; appreciation is a count with one quiet notification", async () => {
    const a = await writer();
    const b = await writer();
    const c = await writer();
    const outsider = await member(api.call, { settings: OPEN });
    const pub = await publish(a, { title: "Letters", responses: "followers" });
    assert.equal(ok(await read(b, pub.id)).publication.viewer.canRespond, false);
    fails(await api.call("POST", `/pen/p/${pub.id}/responses`, { token: b.token, body: { body: "Lovely." } }), 403);
    ok(await api.call("POST", `/pen/authors/${a.handle}/follow`, { token: b.token }));
    ok(await api.call("POST", `/pen/authors/${a.handle}/follow`, { token: c.token }));
    const r1 = ok(await api.call("POST", `/pen/p/${pub.id}/responses`, { token: b.token, body: { body: "Lovely." } }), 201);
    assert.equal(r1.author.handle, b.handle);
    assert.equal(r1.mine, true);
    fails(await api.call("POST", `/pen/p/${pub.id}/responses`, { token: outsider.token, body: { body: "Hello" } }), 409, "PEN_PROFILE_REQUIRED");
    const r2 = ok(await api.call("POST", `/pen/p/${pub.id}/responses`, { token: c.token, body: { body: "I agree.", parentId: r1.id } }), 201);
    assert.equal(r2.parentId, r1.id);
    const r3 = ok(await api.call("POST", `/pen/p/${pub.id}/responses`, { token: c.token, body: { body: "Another thought." } }), 201);
    assert.ok((await notificationsOf(a)).some((n) => n.type === "pen_response" && n.title === `${b.name} responded to “Letters”` && n.actorId === null));
    assert.ok((await notificationsOf(b)).some((n) => n.type === "pen_reply"));

    const listed = ok(await api.call("GET", `/pen/p/${pub.id}/responses`, { token: outsider.token }));
    assert.deepEqual(listed.items.map((x) => x.id), [r1.id, r2.id, r3.id]);
    for (const id of [b.id, c.id]) assert.ok(!JSON.stringify(listed).includes(id), "no account ids");
    fails(await api.call("GET", `/pen/p/${pub.id}/responses`), 401);
    assert.equal(ok(await read(a, pub.id)).publication.counts.responses, 3);

    ok(await api.call("DELETE", `/pen/responses/${r1.id}`, { token: b.token }));
    assert.deepEqual(ok(await api.call("GET", `/pen/p/${pub.id}/responses`, { token: outsider.token })).items.map((x) => x.id), [r3.id], "replies go with their response");
    assert.equal(ok(await read(a, pub.id)).publication.counts.responses, 1);
    fails(await api.call("DELETE", `/pen/responses/${r3.id}`, { token: b.token }), 404);
    ok(await api.call("DELETE", `/pen/responses/${r3.id}`, { token: a.token }));
    assert.equal((await getDb().prepare("SELECT status FROM pen_responses WHERE id = ?").get(r3.id)).status, "removed_by_author");
    assert.equal(ok(await read(a, pub.id)).publication.counts.responses, 0);

    ok(await api.call("PATCH", `/pen/publications/${pub.id}`, { token: a.token, body: { responses: "nobody" } }));
    fails(await api.call("POST", `/pen/p/${pub.id}/responses`, { token: c.token, body: { body: "Still here." } }), 403);

    fails(await api.call("POST", `/pen/p/${pub.id}/appreciate`, { token: a.token }), 400);
    ok(await api.call("POST", `/pen/p/${pub.id}/appreciate`, { token: b.token }));
    ok(await api.call("POST", `/pen/p/${pub.id}/appreciate`, { token: b.token }));
    ok(await api.call("POST", `/pen/p/${pub.id}/appreciate`, { token: outsider.token }));
    assert.equal(ok(await read(a, pub.id)).publication.counts.appreciations, 2, "once per member");
    const thanks = (await notificationsOf(a)).filter((n) => n.type === "pen_appreciation");
    assert.equal(thanks.length, 1, "one notification that counts up while unread");
    assert.equal(thanks[0].payload.count, 2);
    assert.equal(thanks[0].actorId, null);
    assert.equal(thanks[0].title, "2 people appreciated “Letters”");
    assert.equal(ok(await read(b, pub.id)).publication.viewer.appreciated, true);
    ok(await api.call("DELETE", `/pen/p/${pub.id}/appreciate`, { token: b.token }));
    assert.equal(ok(await read(a, pub.id)).publication.counts.appreciations, 1);
});

// ---------------- Mute, hide, repost, saves and collections ----------------

test("mute and hide quiet the feed; reposts reach followers; saves and collections are private", async () => {
    const t = tag();
    const a = await writer();
    const b = await writer();
    const c = await writer();
    const pub = await publish(a, { topics: [t] });
    const secret = await publish(a, { topics: [t], audience: "only_me" });
    ok(await api.call("PUT", `/pen/circle/${b.handle}`, { token: a.token }));
    const circleOnly = await publish(a, { topics: [t], audience: "close_circle" });

    ok(await api.call("POST", `/pen/authors/${a.handle}/mute`, { token: c.token }));
    assert.deepEqual(await feedIds(c, `tab=latest&topic=${t}`), []);
    ok(await read(c, pub.id)); // a direct link still opens
    assert.deepEqual(ok(await api.call("GET", "/pen/me/people/muted", { token: c.token })).items.map((p) => p.handle), [a.handle]);
    ok(await api.call("DELETE", `/pen/authors/${a.handle}/mute`, { token: c.token }));
    assert.deepEqual(await feedIds(c, `tab=latest&topic=${t}`), [pub.id]);

    ok(await api.call("POST", `/pen/p/${pub.id}/hide`, { token: c.token }));
    assert.deepEqual(await feedIds(c, `tab=latest&topic=${t}`), []);
    ok(await api.call("DELETE", `/pen/p/${pub.id}/hide`, { token: c.token }));
    fails(await api.call("POST", `/pen/p/${pub.id}/hide`, { token: a.token }), 400);

    ok(await api.call("POST", `/pen/authors/${b.handle}/follow`, { token: c.token }));
    ok(await api.call("POST", `/pen/p/${pub.id}/repost`, { token: b.token, body: { note: "Worth reading." } }));
    const item = ok(await api.call("GET", `/pen/feed?tab=following&topic=${t}`, { token: c.token })).items.find((i) => i.id === pub.id);
    assert.ok(item, "a repost reaches people who follow the reposter");
    assert.equal(item.repostedBy.handle, b.handle);
    assert.equal(item.repostedBy.note, "Worth reading.");
    fails(await api.call("POST", `/pen/p/${secret.id}/repost`, { token: b.token, body: {} }), 404);
    fails(await api.call("POST", `/pen/p/${circleOnly.id}/repost`, { token: b.token, body: {} }), 400);
    fails(await api.call("POST", `/pen/p/${pub.id}/repost`, { token: a.token, body: {} }), 400);

    ok(await api.call("POST", `/pen/p/${pub.id}/save`, { token: c.token }));
    assert.deepEqual(ok(await api.call("GET", "/pen/saved", { token: c.token })).items.map((i) => i.id), [pub.id]);
    const col = ok(await api.call("POST", "/pen/collections", { token: c.token, body: { title: "Evening reading" } }), 201);
    ok(await api.call("PUT", `/pen/collections/${col.id}/items/${pub.id}`, { token: c.token }));
    fails(await api.call("PUT", `/pen/collections/${col.id}/items/${secret.id}`, { token: c.token }), 404);
    fails(await api.call("GET", `/pen/collections/${col.id}`, { token: b.token }), 404);
    assert.deepEqual(ok(await api.call("GET", `/pen/collections/${col.id}`, { token: c.token })).items.map((i) => i.id), [pub.id]);
    assert.equal(ok(await api.call("GET", "/pen/collections", { token: c.token })).items[0].items, 1);

    ok(await api.call("DELETE", `/pen/publications/${pub.id}`, { token: a.token }));
    assert.deepEqual(ok(await api.call("GET", "/pen/saved", { token: c.token })).items, []);
    assert.deepEqual(ok(await api.call("GET", `/pen/collections/${col.id}`, { token: c.token })).items, []);
});

// ---------------- Pen and dating ----------------

test("Pen and dating meet only when the writer chooses: View profile, Express interest privately and Featured from Pen", async () => {
    const a = await writer({ consent: true });
    const b = await member(api.call, { settings: OPEN });
    const p1 = await publish(a, { title: "One" });
    const p2 = await publish(a, { title: "Two" });
    const p3 = await publish(a, { title: "Three", audience: "public" });
    const p4 = await publish(a, { title: "Four" });
    const theirs = await publish(await writer());

    assert.equal(ok(await api.call("GET", `/pen/authors/${a.handle}`, { token: b.token })).dating, null);
    assert.equal(ok(await api.call("GET", `/people/${a.id}`, { token: b.token })).pen, null);
    for (const r of [await api.call("GET", `/pen/authors/${a.handle}`, { token: b.token }), await read(b, p1.id)]) {
        assert.ok(!JSON.stringify(r.body).includes(a.id), "no account id while Pen is not linked");
    }

    fails(await api.call("PUT", "/pen/me/featured", { token: a.token, body: { ids: [p1.id, p2.id, p3.id, p4.id] } }), 400);
    fails(await api.call("PUT", "/pen/me/featured", { token: a.token, body: { ids: [theirs.id] } }), 400);
    assert.deepEqual(ok(await api.call("PUT", "/pen/me/featured", { token: a.token, body: { ids: [p3.id, p1.id, p2.id] } })).ids, [p3.id, p1.id, p2.id]);

    ok(await api.call("PUT", "/pen/me", { token: a.token, body: { linkDating: true } }));
    const link = ok(await api.call("GET", `/pen/authors/${a.handle}`, { token: b.token })).dating;
    assert.deepEqual(link, { profileId: a.id, relation: "none", canSendInterest: true, interestNote: null });
    const section = ok(await api.call("GET", `/people/${a.id}`, { token: b.token })).pen;
    assert.equal(section.handle, a.handle);
    assert.deepEqual(section.featured.map((i) => i.id), [p3.id, p1.id, p2.id]);
    assert.equal(section.publications, 4);
    ok(await api.call("POST", "/requests", { token: b.token, body: { recipientId: link.profileId } }), 201);
    assert.equal(ok(await api.call("GET", `/pen/authors/${a.handle}`, { token: b.token })).dating.canSendInterest, false);

    // Someone who may not see the dating profile learns nothing from Pen.
    ok(await api.call("PATCH", "/me/settings", { token: a.token, body: { privacy: { whoCanSeeProfile: "connected" } } }));
    const stranger = await member(api.call, { settings: OPEN });
    assert.equal(ok(await api.call("GET", `/pen/authors/${a.handle}`, { token: stranger.token })).dating, null);
    fails(await api.call("GET", `/people/${a.id}`, { token: stranger.token }), 404);

    ok(await api.call("POST", `/pen/publications/${p3.id}/unpublish`, { token: a.token }));
    assert.deepEqual(ok(await api.call("GET", "/pen/me/featured", { token: a.token })).items.map((i) => i.id), [p1.id, p2.id]);
    ok(await api.call("PUT", "/pen/me", { token: a.token, body: { linkDating: false } }));
    assert.equal(ok(await api.call("GET", `/pen/authors/${a.handle}`, { token: b.token })).dating, null);
});

test("Pen activity never changes Discover: no boost from publishing, followers, appreciation or reposts", async () => {
    const viewer = await member(api.call, { settings: OPEN });
    const star = await writer();
    const fans = [await writer(), await writer(), await writer()];
    const discoverAll = async () => {
        const seen = [];
        for (let p = 1; p <= 100; p += 1) {
            const r = ok(await api.call("GET", `/discover?page=${p}`, { token: viewer.token }));
            seen.push(...r.items.map((i) => i.id));
            if (p >= r.totalPages) break;
        }
        return seen;
    };
    // Discover itself records impressions in the background; they are not a ranking signal.
    const events = async () => Number((await getDb().prepare("SELECT COUNT(*) AS n FROM rec_events WHERE type <> 'impression'").get()).n);
    // The ranking decays with time; hold the clock still so only Pen activity could change it.
    const realNow = Date.now;
    const frozen = realNow();
    Date.now = () => frozen;
    try {
        const first = await discoverAll();
        assert.ok(first.includes(star.id));
        const eventsBefore = await events();
        const pub = await publish(star, { audience: "members" });
        for (const f of fans) {
            ok(await api.call("POST", `/pen/authors/${star.handle}/follow`, { token: f.token }));
            ok(await api.call("POST", `/pen/p/${pub.id}/appreciate`, { token: f.token }));
            ok(await api.call("POST", `/pen/p/${pub.id}/repost`, { token: f.token, body: {} }));
            ok(await api.call("POST", `/pen/p/${pub.id}/responses`, { token: f.token, body: { body: "Beautiful." } }), 201);
        }
        ok(await api.call("POST", `/pen/p/${pub.id}/appreciate`, { token: viewer.token }));
        assert.equal(await events(), eventsBefore, "Pen writes nothing the dating recommender reads");
        assert.deepEqual(await discoverAll(), first);
    } finally {
        Date.now = realNow;
    }
    const source = fs.readFileSync(path.join(__dirname, "../services/recommender.js"), "utf8");
    assert.ok(!/pen_/.test(source), "the recommender reads no Pen table");
});

// ---------------- Reports and requests for review ----------------

test("a report about Pen content reaches the team; removal takes it down everywhere and a successful review restores it", async () => {
    const team = await superAdmin();
    const a = await writer({ consent: true });
    const b = await writer();
    const pub = await publish(a, { title: "Borrowed words", audience: "public" });
    const hidden = await publish(a, { audience: "only_me" });
    fails(await api.call("POST", "/reports", { token: a.token, body: { contentType: "pen_publication", contentRef: pub.id, reason: "Copyright or plagiarism" } }), 400);
    fails(await api.call("POST", "/reports", { token: b.token, body: { contentType: "pen_publication", contentRef: hidden.id, reason: "Spam" } }), 404);
    const rep = ok(await api.call("POST", "/reports", { token: b.token, body: { contentType: "pen_publication", contentRef: pub.id, reason: "Copyright or plagiarism", details: "Copied from a book." } }), 201);
    const row = await getDb().prepare("SELECT reported_user_id, category FROM reports WHERE id = ?").get(rep.id);
    assert.equal(row.reported_user_id, a.id, "the server finds the writer; the app never knows the account");
    assert.equal(row.category, "copyright");

    assert.equal(ok(await api.call("GET", `/admin/reports/${rep.id}/pen`, { token: team.token })).publication.title, "Borrowed words");
    fails(await api.call("GET", `/admin/reports/${rep.id}/pen`, { token: b.token }), 404);
    fails(await api.call("POST", `/admin/reports/${rep.id}/close`, { token: team.token, body: { outcome: "content_removed", reason: "Copied text." } }), 400);
    ok(await api.call("POST", `/admin/reports/${rep.id}/close`, { token: team.token, body: { outcome: "content_removed", reason: "Copied from a published book.", removePen: true } }));
    fails(await read(b, pub.id), 404);
    assert.equal((await page(`/pen/p/${pub.id}`)).status, 410);
    const removed = ok(await api.call("GET", "/pen/mine?status=removed", { token: a.token })).items;
    assert.equal(removed[0].id, pub.id);
    assert.equal(removed[0].removedReason, "Copied from a published book.");
    fails(await api.call("PATCH", `/pen/publications/${pub.id}`, { token: a.token, body: { body: "New text" } }), 409, "REMOVED");
    fails(await api.call("POST", `/pen/publications/${pub.id}/publish`, { token: a.token, body: {} }), 409, "REMOVED");
    const told = (await notificationsOf(a)).find((n) => n.type === "moderation_action");
    assert.equal(told.title, "We removed your Pen publication “Borrowed words”");

    const action = ok(await api.call("GET", "/appeals", { token: a.token })).appealable.find((x) => x.action === "content_removed");
    assert.ok(action);
    const appeal = ok(await api.call("POST", "/appeals", { token: a.token, body: { actionId: action.id, message: "These are my own words; the book quotes me with credit." } }), 201);
    ok(await api.call("POST", `/admin/appeals/${appeal.id}/decide`, { token: team.token, body: { decision: "overturn", note: "The member is the original writer." } }));
    ok(await read(b, pub.id));
    assert.equal((await page(`/pen/p/${pub.id}`)).status, 301);
    assert.ok((await notificationsOf(a)).some((n) => n.type === "appeal_decided" && n.body.includes("Your publication is back on Pen.")));

    // Responses can be reported and removed too.
    const r = ok(await api.call("POST", `/pen/p/${pub.id}/responses`, { token: b.token, body: { body: "Rude words here." } }), 201);
    const rr = ok(await api.call("POST", "/reports", { token: a.token, body: { contentType: "pen_response", contentRef: r.id, reason: "Harassment or abuse" } }), 201);
    ok(await api.call("POST", `/admin/reports/${rr.id}/close`, { token: team.token, body: { outcome: "content_removed", reason: "Insulting language.", removePen: true } }));
    assert.equal((await getDb().prepare("SELECT status FROM pen_responses WHERE id = ?").get(r.id)).status, "removed");
    assert.deepEqual(ok(await api.call("GET", `/pen/p/${pub.id}/responses`, { token: a.token })).items, []);
    assert.equal(ok(await read(a, pub.id)).publication.counts.responses, 0);
});

// ---------------- The member's data ----------------

test("Pen data is in the member's download; Leave Pen removes it; deleting the account removes everything", async () => {
    const a = await writer();
    const b = await writer();
    const pubB = await publish(b);
    const pubA = await publish(a, { title: "Mine" });
    ok(await api.call("POST", `/pen/authors/${b.handle}/follow`, { token: a.token }));
    ok(await api.call("POST", `/pen/p/${pubB.id}/appreciate`, { token: a.token }));
    ok(await api.call("POST", `/pen/p/${pubB.id}/responses`, { token: a.token, body: { body: "Thank you for this." } }), 201);

    const data = ok(await api.call("GET", "/me/export", { token: a.token })).pen;
    assert.equal(data.profile.handle, a.handle);
    assert.deepEqual(data.publications.map((p) => p.id), [pubA.id]);
    assert.ok(data.publications[0].revisions.length >= 1);
    assert.deepEqual(data.following.map((f) => f.handle), [b.handle]);
    assert.equal(data.responses.length, 1);
    assert.ok(!JSON.stringify(data).includes(b.id), "other members appear by handle only");

    fails(await api.call("DELETE", "/pen/me", { token: a.token, body: {} }), 400);
    ok(await api.call("DELETE", "/pen/me", { token: a.token, body: { confirm: true } }));
    assert.equal(ok(await api.call("GET", "/pen/me", { token: a.token })).profile, null);
    const after1 = ok(await read(b, pubB.id)).publication;
    assert.equal(after1.counts.appreciations, 0);
    assert.equal(after1.counts.responses, 0);
    fails(await read(b, pubA.id), 404);
    assert.equal(ok(await api.call("GET", `/pen/authors/${b.handle}`, { token: b.token })).counts.followers, 0);
    ok(await api.call("GET", "/discover?page=1", { token: a.token }));
    const next = await member(api.call, { settings: OPEN });
    ok(await api.call("PUT", "/pen/me", { token: next.token, body: { handle: a.handle, displayName: "New owner" } }));

    const d = await writer();
    const pubD = await publish(d);
    ok(await api.call("POST", `/pen/p/${pubB.id}/appreciate`, { token: d.token }));
    assert.equal(ok(await read(b, pubB.id)).publication.counts.appreciations, 1);
    ok(await api.call("DELETE", "/me", { token: d.token, body: { confirm: "DELETE", password: PW } }));
    assert.equal(ok(await read(b, pubB.id)).publication.counts.appreciations, 0);
    assert.ok(!(await getDb().prepare("SELECT id FROM pen_publications WHERE id = ?").get(pubD.id)));
    assert.ok(!(await getDb().prepare("SELECT user_id FROM pen_profiles WHERE handle = ?").get(d.handle)));
});

// ---------------- Public pages ----------------

test("public pages: only public work is shown, search engines are invited only with the writer's consent, the rest is a neutral page", async () => {
    const t = tag();
    const a = await writer({ consent: true, displayName: "Neha Writes" });
    const indexed = await publish(a, { title: "A Letter to My Younger Self", body: `${LONG} ${LONG}`, audience: "public_indexed", indexConsent: true, topics: [t] });
    const open = await publish(a, { title: "Notes Not For Search", audience: "public", topics: [t] });
    const short = await publish(a, { title: "Tiny", body: "Short line.", audience: "public_indexed", indexConsent: true, topics: [t] });
    const members = await publish(a, { title: "Members Only Thoughts" });
    const privateOne = await publish(a, { title: "Private Diary", audience: "only_me" });

    const good = await page(indexed.path);
    assert.equal(good.status, 200);
    assert.match(good.headers["content-type"], /text\/html/);
    assert.ok(good.body.includes("A Letter to My Younger Self"));
    assert.ok(good.body.includes('<meta name="robots" content="index, follow'));
    assert.ok(good.body.includes(`<link rel="canonical" href="${site}${indexed.path}">`));
    assert.ok(good.body.includes('"@type":"BlogPosting"'));
    assert.equal(good.headers["x-robots-tag"], undefined);
    assert.ok(good.headers["content-security-policy"].includes("script-src 'self'"));
    for (const secret of [a.id, a.email, "Hyderabad"]) assert.ok(!good.body.includes(secret), `leaked ${secret}`);
    const moved = await page(`/pen/p/${indexed.id}-old-title`);
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.location, indexed.path);

    const noindex = await page(open.path);
    assert.equal(noindex.status, 200);
    assert.ok(noindex.body.includes('<meta name="robots" content="noindex, nofollow">'));
    assert.equal(noindex.headers["x-robots-tag"], "noindex, nofollow");
    assert.ok(!noindex.body.includes("BlogPosting"));
    assert.equal((await page(short.path)).headers["x-robots-tag"], "noindex, nofollow", "below the length threshold");

    const neutral = await page(members.path);
    assert.equal(neutral.status, 404);
    assert.ok(neutral.body.includes("This page isn't available"));
    assert.ok(!neutral.body.includes("Members Only Thoughts"));
    assert.equal(neutral.headers["x-robots-tag"], "noindex, nofollow");
    const priv = await page(privateOne.path);
    const unknown = await page(`/pen/p/${"b".repeat(24)}`);
    assert.equal(priv.status, 404);
    assert.equal(unknown.status, 404);
    assert.equal(priv.body, neutral.body, "private and members-only work look like an unknown address");
    assert.equal(unknown.body, neutral.body);
    ok(await api.call("DELETE", `/pen/publications/${short.id}`, { token: a.token }));
    assert.equal((await page(short.path)).status, 410);

    const author = await page(`/pen/@${a.handle}`);
    assert.equal(author.status, 200);
    assert.ok(author.body.includes("Neha Writes"));
    assert.ok(author.body.includes("A Letter to My Younger Self"));
    assert.ok(author.body.includes("Notes Not For Search"), "a writer's page shows all their public work");
    assert.equal(author.headers["x-robots-tag"], "noindex, follow", "a list holding work kept out of search stays out of search");
    assert.ok(!author.body.includes("Members Only Thoughts"));
    const upper = await page(`/pen/@${a.handle.toUpperCase()}`);
    assert.equal(upper.status, 301);
    assert.equal(upper.headers.location, `/pen/@${a.handle}`);
    const quiet = await writer();
    await publish(quiet, { title: "Only for members" });
    assert.equal((await page(`/pen/@${quiet.handle}`)).status, 404, "no public work, no public page");
    assert.equal((await page(`/pen/topics/${t}`)).headers["x-robots-tag"], "noindex, follow", "thin topic pages stay out of search");

    const map = await page("/pen/sitemap.xml");
    assert.equal(map.status, 200);
    assert.ok(map.body.includes(`${site}${indexed.path}`));
    assert.ok(!map.body.includes(`${site}/pen/@${a.handle}<`), "the sitemap lists a writer's page only when all of it may be indexed");
    for (const p of [open, members, privateOne]) assert.ok(!map.body.includes(p.id), `sitemap lists ${p.id}`);
    const open2 = await writer({ consent: true, displayName: "Only Indexed" });
    await publish(open2, { title: "All of it may be listed", body: `${LONG} ${LONG}`, audience: "public_indexed", indexConsent: true });
    const listed = await page(`/pen/@${open2.handle}`);
    assert.equal(listed.headers["x-robots-tag"], undefined);
    assert.ok(listed.body.includes('<meta name="robots" content="index, follow">'));
    assert.ok((await page("/pen/sitemap.xml")).body.includes(`${site}/pen/@${open2.handle}<`));
    const rss = await page("/pen/rss.xml");
    assert.match(rss.headers["content-type"], /application\/rss\+xml/);
    assert.ok(rss.body.includes(indexed.id) && !rss.body.includes(open.id));
    const atom = await page("/pen/atom.xml");
    assert.ok(atom.body.includes(indexed.id) && !atom.body.includes(open.id));
    const home = await page("/pen");
    assert.equal(home.status, 200);
    assert.ok(home.body.includes("A Letter to My Younger Self"));
    // The one entry point to Events & Competitions, under the hero (directive of 31 Dec 2026, B3).
    assert.equal((home.body.match(/href="\/pen\/events"/g) || []).length, 1);

    assert.equal((await page("/robots.txt")).body, "User-agent: *\nDisallow: /\n", "local and preview hosts stay out of search");
    const robots = await page("/robots.txt", { host: "sambandh.online" });
    assert.ok(robots.body.includes("Disallow: /api/"));
    assert.ok(robots.body.includes("Sitemap: http://sambandh.online/pen/sitemap.xml"));
    assert.equal((await page("/.well-known/assetlinks.json")).status, 404, "app links only once the app's signing details are set");

    // Anonymous API reads: public work only.
    const anon = ok(await api.call("GET", `/pen/feed?topic=${t}`));
    assert.equal(anon.tab, "latest");
    assert.deepEqual(anon.items.map((i) => i.id).sort(), [indexed.id, open.id].sort());
    assert.equal(anon.items[0].viewer, null);

    // The live switch pauses Pen without touching dating.
    const team = await superAdmin();
    ok(await api.call("PATCH", "/admin/features/pen", { token: team.token, body: { enabled: false } }));
    try {
        fails(await api.call("GET", "/pen/feed"), 403, "FEATURE_OFF");
        assert.equal((await page("/pen")).status, 503);
        ok(await api.call("GET", "/discover?page=1", { token: a.token }));
    } finally {
        ok(await api.call("PATCH", "/admin/features/pen", { token: team.token, body: { enabled: true } }));
    }
    ok(await api.call("GET", "/pen/feed"));
});

// ---------------- Search and categories ----------------

test("search finds only what the reader may read; categories are views over kinds; search pages stay out of indexes", async () => {
    const t = tag();
    const word = `zq${crypto.randomBytes(4).toString("hex")}`;
    const a = await writer({ consent: true, displayName: `Moon Writer ${word}` });
    const b = await writer();
    const poem = await publish(a, { kind: "poetry", title: `Moon ${word}`, body: LONG, audience: "public", template: "dusk", topics: [t] });
    const letter = await publish(a, { kind: "letter", title: `Letter ${word}`, body: LONG, topics: [t] });
    const diary = await publish(a, { kind: "journal", title: `Diary ${word}`, body: LONG, audience: "only_me", topics: [t] });
    const quiet = await writer({ displayName: `Quiet ${word}` });
    await publish(quiet, { title: "Only for members" });

    // Signed out: public work, and only writers who have public work.
    const anon = ok(await api.call("GET", `/pen/search?q=${word.toUpperCase()}`));
    assert.deepEqual(anon.publications.map((p) => p.id), [poem.id]);
    assert.deepEqual(anon.authors.map((x) => x.handle), [a.handle]);
    assert.deepEqual(anon.collections, []);
    assert.deepEqual(ok(await api.call("GET", `/pen/search?q=${t}`)).topics, [{ topic: t, count: 1 }]);

    // A member reads members-only work too, finds Pen writers by name, never someone else's private work.
    const col = ok(await api.call("POST", "/pen/collections", { token: a.token, body: { title: `Shelf ${word}` } }), 201);
    const asB = ok(await api.call("GET", `/pen/search?q=${word}`, { token: b.token }));
    assert.deepEqual(asB.publications.map((p) => p.id).sort(), [poem.id, letter.id].sort());
    assert.ok(!asB.publications.some((p) => p.id === diary.id));
    assert.deepEqual(asB.authors.map((x) => x.handle).sort(), [a.handle, quiet.handle].sort());
    assert.deepEqual(asB.collections, [], "collections are private to their owner");
    assert.deepEqual(ok(await api.call("GET", `/pen/search?q=${t}`, { token: b.token })).topics, [{ topic: t, count: 2 }]);
    const asA = ok(await api.call("GET", `/pen/search?q=${word}`, { token: a.token }));
    assert.deepEqual(asA.collections, [{ id: col.id, title: `Shelf ${word}`, items: 0 }]);

    // Titles rank first; wildcards are text; one letter finds nothing.
    const ranked = ok(await api.call("GET", `/pen/search?q=moon ${word}`, { token: b.token }));
    assert.equal(ranked.publications[0].id, poem.id);
    assert.ok(!ok(await api.call("GET", "/pen/search?q=%25%25")).publications.some((p) => p.id === poem.id));
    assert.deepEqual(ok(await api.call("GET", "/pen/search?q=z")), { query: "z", publications: [], authors: [], topics: [], collections: [] });

    // A block hides the writer and their work from search, both ways.
    ok(await api.call("POST", `/pen/authors/${a.handle}/block`, { token: b.token }), 201);
    const blocked = ok(await api.call("GET", `/pen/search?q=${word}`, { token: b.token }));
    assert.deepEqual(blocked.publications, []);
    assert.deepEqual(blocked.authors.map((x) => x.handle), [quiet.handle]);
    assert.ok(!ok(await api.call("GET", `/pen/search?q=${b.name}`, { token: a.token })).authors.some((x) => x.handle === b.handle));
    ok(await api.call("DELETE", `/pen/authors/${a.handle}/block`, { token: b.token }));

    // Categories: a filter on the feed, a page on the site.
    assert.deepEqual((ok(await api.call("GET", `/pen/feed?topic=${t}&category=poetry`))).items.map((i) => i.id), [poem.id]);
    assert.deepEqual((ok(await api.call("GET", `/pen/feed?tab=latest&topic=${t}&category=letters`, { token: b.token }))).items.map((i) => i.id), [letter.id]);
    assert.deepEqual((ok(await api.call("GET", `/pen/feed?topic=${t}&category=nonsense`))).items.map((i) => i.id), [poem.id], "an unknown category is ignored");

    const poetry = await page("/pen/poetry");
    assert.equal(poetry.status, 200);
    assert.ok(poetry.body.includes(`Moon ${word}`));
    assert.ok(poetry.body.includes("tpl-dusk"), "the writer's card design");
    assert.ok(!poetry.body.includes(`Letter ${word}`));
    assert.ok(!(await page("/pen/letters")).body.includes(`Letter ${word}`), "members-only work never reaches a public page");
    const unknown = await page("/pen/not-a-category");
    assert.equal(unknown.status, 404);
    assert.equal(unknown.headers["x-robots-tag"], "noindex, nofollow");
    assert.equal(unknown.body, (await page(`/pen/p/${"c".repeat(24)}`)).body);

    // A category is offered to search engines once it holds three pieces their writers let search engines list.
    const c = await writer({ consent: true });
    for (let i = 0; i < 3; i += 1) await publish(c, { kind: "humour", title: `Joke ${i} ${word}`, body: LONG, audience: "public_indexed", indexConsent: true });
    const humour = await page("/pen/humour");
    assert.equal(humour.headers["x-robots-tag"], undefined);
    assert.ok(humour.body.includes('<meta name="robots" content="index, follow">'));
    assert.ok(humour.body.includes(`Joke 0 ${word}`));
    const map = await page("/pen/sitemap.xml");
    assert.ok(map.body.includes(`${site}/pen/humour`));
    assert.ok(!map.body.includes(`${site}/pen/letters<`), "a category without indexable work is not in the sitemap");

    // The search page: public results only, never indexed, the query escaped.
    const found = await page(`/pen?q=${word}`);
    assert.equal(found.status, 200);
    assert.equal(found.headers["x-robots-tag"], "noindex, follow");
    assert.ok(found.body.includes('<meta name="robots" content="noindex, follow">'));
    assert.ok(found.body.includes(`Moon ${word}`) && found.body.includes(`Moon Writer ${word}`));
    assert.ok(!found.body.includes(`Letter ${word}`) && !found.body.includes(`Quiet ${word}`));
    const evil = await page(`/pen?q=${encodeURIComponent("<script>alert(1)</script>")}`);
    assert.ok(!evil.body.includes("<script>alert(1)</script>"));
    assert.ok(evil.body.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
});
