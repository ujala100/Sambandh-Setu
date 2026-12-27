/**
 * Pen handles (services/pen/handles.js): the format for new handles, names kept back (system words,
 * Sambandh's names, well-known people and organisations, reserved words, abusive words), lookalikes of
 * another member's handle, suggestions built from the pen name, asking for a kept-back handle and the
 * team's decision (a protected name only for a verified member, with a note), handles saved before
 * the rules, two members choosing the same handle at once, and Leave Pen.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");

process.env.PEN_WRITES_PER_HOUR = "100000";
process.env.PEN_SOCIAL_PER_HOUR = "100000";
process.env.PEN_HANDLE_CHECKS_PER_MINUTE = "100000";
const { start, member } = require("./helpers");
const { getDb, generateId, nowIso } = require("../db");
const Handles = require("../services/pen/handles");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
let boss;
before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    api = await start();
    boss = await member(api.call, { name: "Team Lead" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: KEY } })).status, 200);
});
after(async () => { await api.stop(); });

const ok = (r, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.data; };
const fails = (r, status, code) => { assert.equal(r.status, status, JSON.stringify(r.body)); if (code) assert.equal(r.error?.code, code); return r; };
const setUp = async (m, handle, displayName = "Ink Writer") => ok(await api.call("PUT", "/pen/me", { token: m.token, body: { handle, displayName } }));
const check = async (m, handle, name = "") => ok(await api.call("GET", `/pen/handles/check?handle=${encodeURIComponent(handle)}&name=${encodeURIComponent(name)}`, { token: m.token }));
let seq = 0;
const uniq = (p) => `${p}_${(seq += 1)}${crypto.randomBytes(2).toString("hex").replace(/[0-9]/g, "x")}`;

test("format: new handles need a letter, and no underscore at either end or two in a row", async () => {
    const m = await member(api.call);
    for (const bad of ["_ink", "ink_", "ink__rain", "12345", "ab", "has space", "ink-rain"]) {
        fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: bad, displayName: "Ink" } }), 400);
        assert.equal((await check(m, bad)).status, "invalid", bad);
    }
    assert.equal((await check(m, uniq("ink_and_rain"))).status, "available");
});

test("kept back: system words, Sambandh's names (also inside a handle), abusive words, never given out", async () => {
    const m = await member(api.call);
    for (const h of ["admin", "support", "pen", "poetry", "settings"]) {
        fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: h, displayName: "Ink" } }), 409, "HANDLE_TAKEN");
    }
    for (const h of ["sambandh", "sambandh_support", "real_sambandh", "samb4ndh_team", "setu", "setu_official"]) {
        const c = await check(m, h);
        assert.equal(c.status, "brand", h);
        assert.equal(c.canRequest, false);
        fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: h, displayName: "Ink" } }), 409, "HANDLE_RESERVED");
    }
    assert.equal((await check(m, "setumadhav")).status, "available", "setu inside an ordinary name is fine");
    assert.equal((await check(m, "chutiya_king")).status, "blocked");
    assert.equal((await check(m, "grass_and_sky")).status, "available", "no false matches inside ordinary words");
});

test("protected names: kept for their owner, also as lookalikes or with real, official or a number; they can be asked for", async () => {
    const m = await member(api.call);
    for (const h of ["viratkohli", "virat_kohli", "real_virat_kohli", "viratkohli18", "v1ratkohli", "viratkohli_official", "iamsrk", "the_isro"]) {
        const c = await check(m, h);
        assert.equal(c.status, "protected", h);
        assert.equal(c.canRequest, true);
        assert.ok(c.suggestions.length >= 1, "free handles are suggested instead");
        fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: h, displayName: "Ink" } }), 409, "HANDLE_PROTECTED");
    }
});

test("reserved words and every three-letter handle can be asked for, not taken", async () => {
    const m = await member(api.call);
    for (const h of ["poet", "shayari", "ceo", "abc", "q7z"]) {
        const c = await check(m, h);
        assert.equal(c.status, "premium", h);
        assert.equal(c.canRequest, true);
        fails(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: h, displayName: "Ink" } }), 409, "HANDLE_RESERVED");
    }
});

test("lookalikes: a new handle cannot copy another member's with an underscore or a digit for a letter", async () => {
    const a = await member(api.call);
    const b = await member(api.call);
    const base = `inkrain${crypto.randomBytes(2).toString("hex").replace(/[0-9]/g, "k")}`;
    await setUp(a, `${base.slice(0, 3)}_${base.slice(3)}`);
    for (const h of [base, `${base.slice(0, 3)}_${base.slice(3)}`.replace("i", "1").replace("_", ""), base.replace("o", "0")]) {
        const c = await check(b, h);
        assert.ok(["similar", "taken"].includes(c.status), `${h} → ${c.status}`);
    }
    fails(await api.call("PUT", "/pen/me", { token: b.token, body: { handle: base, displayName: "Copy" } }), 409, "HANDLE_SIMILAR");
    assert.equal((await check(a, `${base.slice(0, 3)}_${base.slice(3)}`)).status, "yours");
});

test("suggestions come from the pen name, are free, and are not random numbers", async () => {
    const m = await member(api.call);
    const name = `Monsoon ${crypto.randomBytes(2).toString("hex").replace(/[0-9]/g, "q")} Letters`;
    const c = await check(m, "admin", name);
    assert.ok(c.suggestions.length >= 3);
    const words = name.toLowerCase().split(" ");
    for (const s of c.suggestions) {
        assert.match(s, /^[a-z0-9_]{3,30}$/);
        assert.ok(s.includes(words[0]) || s.includes(words[1]), `${s} comes from the pen name`);
        assert.doesNotMatch(s, /\d{3,}/, "no three-digit numbers");
        assert.equal((await check(m, s)).status, "available");
    }
    const fresh = ok(await api.call("GET", "/pen/me", { token: m.token }));
    assert.match(fresh.suggestion.handle, /^[a-z]+_[a-z]+$/, "with no pen name yet: two words, such as quiet_river");
});

test("asking for a reserved handle: needs Pen set up, one request per handle, the team decides, others are answered", async () => {
    const asker = await member(api.call);
    const rival = await member(api.call);
    const word = "monsoon";
    fails(await api.call("POST", "/pen/handles/requests", { token: asker.token, body: { handle: word } }), 409, "PEN_PROFILE_REQUIRED");
    await setUp(asker, uniq("asker"));
    await setUp(rival, uniq("rival"));
    fails(await api.call("POST", "/pen/handles/requests", { token: asker.token, body: { handle: uniq("free_handle") } }), 409, "HANDLE_AVAILABLE");
    const req = ok(await api.call("POST", "/pen/handles/requests", { token: asker.token, body: { handle: word, message: "I write about the rains." } }), 201);
    assert.equal(req.status, "pending");
    fails(await api.call("POST", "/pen/handles/requests", { token: asker.token, body: { handle: word } }), 409, "REQUEST_EXISTS");
    ok(await api.call("POST", "/pen/handles/requests", { token: rival.token, body: { handle: word } }), 201);

    fails(await api.call("GET", "/admin/handles/requests", { token: asker.token }), 404);
    const waiting = ok(await api.call("GET", "/admin/handles/requests", { token: boss.token })).items.filter((r) => r.handle === word);
    assert.equal(waiting.length, 2);
    const mine = waiting.find((r) => r.member.userId === asker.id);
    ok(await api.call("POST", `/admin/handles/requests/${mine.id}/decide`, { token: boss.token, body: { approve: true, note: "Long-standing writer" } }));

    const profile = ok(await api.call("GET", "/pen/me", { token: asker.token })).profile;
    assert.equal(profile.handle, word);
    assert.equal(profile.confirmed, false, "a reserved word is not an identity");
    const theirs = ok(await api.call("GET", "/pen/handles/requests", { token: rival.token })).items.find((r) => r.handle === word);
    assert.equal(theirs.status, "declined");
    assert.match(theirs.decisionNote, /given to another member/);
    assert.equal((await check(rival, word)).status, "taken");
    const audit = ok(await api.call("GET", "/admin/audit", { token: boss.token })).items;
    assert.ok(audit.some((a) => a.action === "handle_request_approve" && /monsoon/.test(a.note)));
});

test("a protected name goes only to a member whose identity is verified, with the team's note, and shows as confirmed", async () => {
    const owner = await member(api.call);
    await setUp(owner, uniq("realowner"), "Isro Official");
    fails(await api.call("POST", "/pen/handles/requests", { token: owner.token, body: { handle: "isro", message: "short" } }), 400);
    ok(await api.call("POST", "/pen/handles/requests", { token: owner.token, body: { handle: "isro", message: "We are the organisation: see isro.gov.in" } }), 201);
    const r = ok(await api.call("GET", "/admin/handles/requests", { token: boss.token })).items.find((x) => x.handle === "isro" && x.member.userId === owner.id);
    assert.equal(r.member.identityVerified, false);
    fails(await api.call("POST", `/admin/handles/requests/${r.id}/decide`, { token: boss.token, body: { approve: true, note: "Confirmed by email from isro.gov.in" } }), 409, "IDENTITY_NOT_VERIFIED");
    const now = nowIso();
    await getDb().prepare(`INSERT INTO verifications (id, user_id, type, doc_type, status, created_at, updated_at) VALUES (?, ?, 'identity', 'Passport', 'verified', ?, ?)`)
        .run(generateId(), owner.id, now, now);
    fails(await api.call("POST", `/admin/handles/requests/${r.id}/decide`, { token: boss.token, body: { approve: true, note: "ok" } }), 400);
    ok(await api.call("POST", `/admin/handles/requests/${r.id}/decide`, { token: boss.token, body: { approve: true, note: "Confirmed by email from isro.gov.in" } }));
    const author = ok(await api.call("GET", "/pen/authors/isro", { token: owner.token }));
    assert.equal(author.confirmed, true);
    // Choosing another handle ends the confirmation, and the name goes back to being kept.
    await setUp(owner, uniq("moved_on"), "Isro Official");
    assert.equal(ok(await api.call("GET", "/pen/me", { token: owner.token })).profile.confirmed, false);
});

test("handles saved before the rules keep working for their owner", async () => {
    const m = await member(api.call);
    const now = nowIso();
    await getDb().prepare(`INSERT INTO pen_profiles (user_id, handle, display_name, bio, created_at, updated_at) VALUES (?, 'love', 'Old Writer', '', ?, ?)`).run(m.id, now, now);
    const saved = ok(await api.call("PUT", "/pen/me", { token: m.token, body: { handle: "love", displayName: "Old Writer", bio: "Still here" } }));
    assert.equal(saved.handle, "love");
    assert.equal((await check(m, "love")).status, "yours");
});

test("two members choosing the same handle at the same moment: one gets it, the other is told it is taken", async () => {
    const a = await member(api.call);
    const b = await member(api.call);
    const h = uniq("same_moment");
    const [ra, rb] = await Promise.all([
        api.call("PUT", "/pen/me", { token: a.token, body: { handle: h, displayName: "A" } }),
        api.call("PUT", "/pen/me", { token: b.token, body: { handle: h, displayName: "B" } }),
    ]);
    const statuses = [ra.status, rb.status].sort();
    assert.deepEqual(statuses, [200, 409], JSON.stringify([ra.body, rb.body]));
});

test("the team adds and removes kept-back names; a protected one needs to say whose it is; all of it is audited", async () => {
    const m = await member(api.call);
    const name = `brandnew${crypto.randomBytes(2).toString("hex").replace(/[0-9]/g, "z")}`;
    fails(await api.call("POST", "/admin/handles/rules", { token: boss.token, body: { handle: name, category: "protected" } }), 400);
    const rule = ok(await api.call("POST", "/admin/handles/rules", { token: boss.token, body: { handle: name, category: "protected", label: "Brand New Ltd" } }), 201);
    Handles.invalidate();
    assert.equal((await check(m, name)).status, "protected");
    const listed = ok(await api.call("GET", `/admin/handles/rules?category=protected&q=${name}`, { token: boss.token }));
    assert.equal(listed.items.length, 1);
    assert.ok(listed.counts.protected > 100, "the starting list is there");
    ok(await api.call("DELETE", `/admin/handles/rules/${rule.id}`, { token: boss.token }));
    Handles.invalidate();
    assert.equal((await check(m, name)).status, "available");
    const audit = ok(await api.call("GET", "/admin/audit", { token: boss.token })).items;
    assert.ok(audit.some((a) => a.action === "handle_rule_add") && audit.some((a) => a.action === "handle_rule_remove"));
});

test("Download my data has the handles the member asked for with the team's answers, and the handle the team gave them", async () => {
    const m = await member(api.call);
    await setUp(m, uniq("exporter"));
    ok(await api.call("POST", "/pen/handles/requests", { token: m.token, body: { handle: "ghazal", message: "I write ghazals every week." } }), 201);
    ok(await api.call("POST", "/pen/handles/requests", { token: m.token, body: { handle: "kavita" } }), 201);
    ok(await api.call("POST", "/pen/handles/requests", { token: m.token, body: { handle: "nazm" } }), 201);
    const waiting = ok(await api.call("GET", "/admin/handles/requests", { token: boss.token })).items.filter((x) => x.member.userId === m.id);
    const id = (h) => waiting.find((x) => x.handle === h).id;
    ok(await api.call("POST", `/admin/handles/requests/${id("ghazal")}/decide`, { token: boss.token, body: { approve: true, note: "Long-standing writer" } }));
    ok(await api.call("POST", `/admin/handles/requests/${id("kavita")}/decide`, { token: boss.token, body: { approve: false, note: "Kept for now" } }));

    const res = await api.call("GET", "/me/export", { token: m.token });
    assert.equal(res.status, 200);
    const { requests, given } = res.data.pen.handles;
    const byHandle = Object.fromEntries(requests.map((r) => [r.handle, r]));
    assert.deepEqual(Object.keys(byHandle).sort(), ["ghazal", "kavita", "nazm"]);
    assert.equal(byHandle.ghazal.status, "approved");
    assert.equal(byHandle.ghazal.message, "I write ghazals every week.");
    assert.equal(byHandle.ghazal.decisionNote, "Long-standing writer");
    assert.equal(byHandle.kavita.status, "declined");
    assert.equal(byHandle.kavita.decisionNote, "Kept for now");
    assert.equal(byHandle.nazm.status, "pending");
    assert.equal(byHandle.nazm.decisionNote, "");
    assert.deepEqual(given.map((g) => g.handle), ["ghazal"]);
    assert.ok(given[0].givenAt);
    // Who decided is not in it.
    assert.doesNotMatch(JSON.stringify(res.data.pen.handles), new RegExp(boss.id));
    assert.match(res.data.about.sections.pen, /handles you asked for/);
});

test("Leave Pen removes the member's requests and returns a given handle to being kept", async () => {
    const m = await member(api.call);
    await setUp(m, uniq("leaver"));
    ok(await api.call("POST", "/pen/handles/requests", { token: m.token, body: { handle: "verses", message: "" } }), 201);
    const r = ok(await api.call("GET", "/admin/handles/requests", { token: boss.token })).items.find((x) => x.handle === "verses" && x.member.userId === m.id);
    ok(await api.call("POST", `/admin/handles/requests/${r.id}/decide`, { token: boss.token, body: { approve: true } }));
    ok(await api.call("DELETE", "/pen/me", { token: m.token, body: { confirm: true } }));
    assert.equal((await getDb().prepare("SELECT COUNT(*) AS n FROM pen_handle_requests WHERE user_id = ?").get(m.id)).n, 0);
    const rule = await getDb().prepare("SELECT assigned_to FROM pen_handle_rules WHERE handle = 'verses'").get();
    assert.equal(rule.assigned_to, null);
    Handles.invalidate();
    const other = await member(api.call);
    assert.equal((await check(other, "verses")).status, "premium");
});

test("nothing is suggested around a kept-back name: a well-known person's pen name gives other handles", async () => {
    const m = await member(api.call);
    for (const [handle, name] of [["viratkohli", ""], ["", "Virat Kohli"], ["sambandh", ""], ["admin", "Admin"]]) {
        const c = await check(m, handle || uniq("x"), name);
        if (!handle && c.status === "available") continue;
        for (const s of c.suggestions) {
            assert.doesNotMatch(s, /virat|kohli|sambandh|admin/, `${handle || name} → ${s}`);
        }
    }
    const fromName = await check(m, "", "Virat Kohli");
    assert.ok(fromName.suggestions.length >= 3);
    assert.ok(fromName.suggestions.every((s) => !/virat|kohli/.test(s)), fromName.suggestions.join(", "));
});
