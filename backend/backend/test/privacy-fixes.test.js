/**
 * Privacy and safety fixes of 27 Dec 2026: redaction of numbers written in any script and with any
 * separator (Help improve Setu Guide), the chat contact rule for Indian-script digits, a more serious
 * chat message after a dismissed signal reaching the team again, crypto pushed in a chat, the
 * permission to read the questions members shared, and the ai_improve consent in its new wording.
 */
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");
const test = require("node:test");
const assert = require("node:assert/strict");
const { start, member } = require("./helpers");

let api;
let db;
let boss;
test.before(async () => {
    delete process.env.GUIDE_SERVICE_URL;
    api = await start();
    db = require("../db").getDb();
    boss = await member(api.call, { name: "Owner Boss" });
    assert.equal((await api.call("POST", "/admin/claim", { token: boss.token, body: { key: process.env.ADMIN_API_KEY } })).status, 200);
});
test.after(() => api.stop());

const OPEN = { privacy: { whoCanSeeProfile: "everyone" } };
const connect = async (a, b) => {
    const sent = await api.call("POST", "/requests", { token: a.token, body: { recipientId: b.id } });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    const accepted = await api.call("POST", `/requests/${sent.data.id}/accept`, { token: b.token });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    return accepted.data.chatId;
};
const pair = async () => {
    const sender = await member(api.call, { settings: OPEN });
    const recipient = await member(api.call, { settings: OPEN, gender: "Man" });
    return { sender, recipient, chatId: await connect(sender, recipient) };
};
const send = async (chatId, from, text) => {
    const r = await api.call("POST", `/chats/${chatId}/messages`, { token: from.token, body: { text } });
    assert.equal(r.status, 201, `messages are never blocked: ${JSON.stringify(r.body)}`);
    return r.data.id;
};
const tipFor = async (chatId, recipient, id) => (await api.call("GET", `/chats/${chatId}/messages`, { token: recipient.token })).data.items.find((m) => m.id === id).safetyNotice;
const role = async (m, key) => assert.equal((await api.call("POST", `/admin/members/${m.id}/role`, { token: boss.token, body: { role: key } })).status, 200);
const withKey = (path) => fetch(`${api.base}${path}`, { headers: { "x-admin-key": process.env.ADMIN_API_KEY } });
const UNCLEAR = "blorp zxqv quibble";
const ask = (m, message) => api.call("POST", "/guide/chat", { token: m.token, body: { message } });
const kept = (id) => db.prepare("SELECT * FROM guide_samples WHERE user_id = ?").all(id);

// ---------------- Redaction ----------------

test("redaction: phone, Aadhaar and card numbers in Indian scripts are removed like ones in 0-9", () => {
    const { redact } = require("../services/guideSamples");
    for (const [script, text, words] of [
        ["Devanagari", "मेरा नंबर ९८७६५ ४३२१० है", "मेरा नंबर"],
        ["Devanagari Aadhaar", "मेरा आधार १२३४ ५६७८ ९०१२ है", "मेरा आधार"],
        ["Bengali", "আমার নম্বর ৯৮৭৬৫-৪৩২১০", "আমার নম্বর"],
        ["Telugu", "నా నంబర్ ౯౮౭౬౫ ౪౩౨౧౦", "నా నంబర్"],
        ["Tamil", "என் எண் ௯௮௭௬௫௪௩௨௧௦", "என் எண்"],
        ["Gujarati", "મારો નંબર ૯૮૭૬૫ ૪૩૨૧૦", "મારો નંબર"],
        ["Gurmukhi", "ਮੇਰਾ ਨੰਬਰ ੯੮੭੬੫ ੪੩੨੧੦", "ਮੇਰਾ ਨੰਬਰ"],
        ["Kannada", "ನನ್ನ ಸಂಖ್ಯೆ ೯೮೭೬೫ ೪೩೨೧೦", "ನನ್ನ ಸಂಖ್ಯೆ"],
        ["Malayalam", "എന്റെ നമ്പർ ൯൮൭൬൫ ൪൩൨൧൦", "എന്റെ നമ്പർ"],
        ["Odia", "ମୋ ନମ୍ବର ୯୮୭୬୫ ୪୩୨୧୦", "ମୋ ନମ୍ବର"],
        ["Devanagari card", "कार्ड ४१११-११११-११११-११११", "कार्ड"],
        ["Mixed scripts", "call ९८७६५43210", "call"]
    ]) {
        const out = redact(text);
        assert.doesNotMatch(out, /\p{Nd}/u, `${script}: ${out}`);
        assert.match(out, /\[number\]/, script);
        assert.ok(out.startsWith(words.normalize("NFKC")), `${script}: the words stay (${out})`);
    }
});

test("redaction: spaces, dots, dashes, slashes, underscores, commas, brackets and invisible characters between digits", () => {
    const { redact } = require("../services/guideSamples");
    for (const text of [
        "call 98765/43210", "98.765.432.10", "(987) 654-3210", "987 – 654 – 3210", "987—654—3210", "9876_5432_10",
        "98,76,54,32,10", "+91 (98765) 43210", "9 8 7 6 5 4 3 2 1 0", "98765\n\t43210", "98765\u00a043210", "9\u200b8\u200b7\u200b6\u200b5",
        "4111−1111−1111−1111", "१२३४/५६७८/९०१२", "९८७६५ - ४३२१०", "９８７６５４３２１０", "987 , 654 , 3210", "( 987 ) ( 654 ) ( 3210 )"
    ]) {
        const out = redact(text);
        assert.doesNotMatch(out, /\p{Nd}/u, `${JSON.stringify(text)} -> ${out}`);
        assert.match(out, /\[number\]/, text);
    }
    // Numbers of fewer than four digits stay (written 0-9), and so does everything else, names included.
    assert.equal(redact("मिलते हैं ३ बजे"), "मिलते हैं 3 बजे");
    assert.equal(redact("room 123, gate 4"), "room 123, gate 4");
    assert.equal(redact("my name is Priya Sharma"), "my name is Priya Sharma");
    assert.equal(redact("how do I say no nicely"), "how do I say no nicely");
    // Whitespace is collapsed before the rules run.
    assert.equal(redact("  how   do\n\nI\tsay no  "), "how do I say no");
});

test("redaction: a question kept before these rules is redacted again before the team reads it, and stored that way", async () => {
    // Kept under a grant in the wording in force (the team reads no other: services/guideSamples.js covered).
    const m = await member(api.call, { settings: { ai: { improveGuide: true } } });
    const now = new Date(Date.now() + 1000).toISOString();
    await db.prepare("INSERT INTO guide_samples (id, user_id, text, topic, lang, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run("sample-old-redaction", m.id, "blorp मेरा नंबर ९८७६५ ४३२१० है", "unknown", "hi", now);
    const r = await api.call("GET", "/admin/intelligence/samples?limit=200", { token: boss.token });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const item = r.data.items.find((s) => s.text.startsWith("blorp मेरा नंबर"));
    assert.ok(item, "the question is listed");
    assert.equal(item.text, "blorp मेरा नंबर [number] है");
    assert.equal((await db.prepare("SELECT text FROM guide_samples WHERE id = ?").get("sample-old-redaction")).text, "blorp मेरा नंबर [number] है");
    await db.prepare("DELETE FROM guide_samples WHERE id = ?").run("sample-old-redaction");
});

// ---------------- Chat contact rule ----------------

test("chat: a phone number in Indian-script digits in the first messages gets the contact tip, like one in 0-9", async () => {
    const Safety = require("../services/safety");
    const early = (t) => Safety.scanText(t, { early: true });
    for (const text of ["मेरा नंबर ९८७६५ ४३२१० है", "আমার নম্বর ৯৮৭৬৫-৪৩২১০", "నా నంబర్ ౯౮౭౬౫౪౩౨౧౦", "என் எண் ௯௮௭௬௫ ௪௩௨௧௦", "મારો નંબર ૯૮૭૬૫૪૩૨૧૦", "call +९१ ९८७६५ ४३२१०", "call me 98765 43210"]) {
        assert.ok(early(text).includes("contact"), text);
        // After the first messages, links and numbers are no longer noticed.
        assert.ok(!Safety.scanText(text, { early: false }).includes("contact"), text);
    }
    for (const text of ["मिलते हैं ३ बजे", "मैं २५ साल की हूँ", "৫ মিনিটে আসছি"]) assert.ok(!early(text).includes("contact"), text);

    const { sender, recipient, chatId } = await pair();
    const id = await send(chatId, sender, "मेरा नंबर ९८७६५ ४३२१० है, कॉल करो");
    assert.equal((await tipFor(chatId, recipient, id)).kind, "contact");
});

// ---------------- Chat signals after a dismissed one ----------------

test("chat signals: a more serious message after a dismissed signal is queued again; equal or lower risk keeps the once-a-day cap", async () => {
    const Safety = require("../services/safety");
    const { sender, chatId } = await pair();
    const mine = async () => db.prepare("SELECT id, rules, status FROM safety_signals WHERE chat_id = ? AND subject_id = ? ORDER BY created_at").all(chatId, sender.id);
    const record = (rules) => Safety.recordChatSignal({ chatId, senderId: sender.id, rules });
    const dismiss = async (id) => assert.equal((await api.call("POST", `/admin/signals/${id}/review`, { token: boss.token, body: { outcome: "dismissed" } })).status, 200);
    const open = async () => (await mine()).filter((s) => s.status === "open");

    await record(["contact"]);
    assert.equal((await mine()).length, 1);
    await dismiss((await mine())[0].id);

    // Low after low: within the day, nothing new.
    await record(["off_platform"]);
    await record(["contact"]);
    assert.equal((await mine()).length, 1, "equal risk stays capped");

    // Elevated after low: a new signal.
    await record(["money"]);
    assert.equal((await open()).length, 1);
    assert.deepEqual(JSON.parse((await open())[0].rules), ["money"]);
    await dismiss((await open())[0].id);
    await record(["money"]);
    await record(["contact"]);
    assert.equal((await mine()).length, 2, "equal or lower risk stays capped");

    // High after elevated: a new signal, then capped again for equal risk.
    await record(["threat"]);
    assert.deepEqual(JSON.parse((await open())[0].rules), ["threat"]);
    await dismiss((await open())[0].id);
    await record(["money", "contact"]);
    await record(["threat"]);
    assert.equal((await mine()).length, 3, "high after a dismissed high stays capped, and so does the same kind again");
    assert.equal((await open()).length, 0);
    // A request for a code is a kind of risk none of that day's signals had: it reaches the team, once.
    await record(["codes"]);
    assert.deepEqual(JSON.parse((await open())[0].rules), ["codes"]);
    await dismiss((await open())[0].id);
    await record(["codes"]);
    assert.equal((await mine()).length, 4);
    assert.equal((await open()).length, 0);

    // While a signal is open, later matches still add to it.
    const other = await pair();
    await Safety.recordChatSignal({ chatId: other.chatId, senderId: other.sender.id, rules: ["contact"] });
    await Safety.recordChatSignal({ chatId: other.chatId, senderId: other.sender.id, rules: ["threat"] });
    const rows = await db.prepare("SELECT rules, hits FROM safety_signals WHERE chat_id = ?").all(other.chatId);
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0].hits), 2);
    assert.deepEqual(JSON.parse(rows[0].rules).sort(), ["contact", "threat"]);
});

test("chat signals: through the chat, a threat after a dismissed contact signal reaches the team, and the recipient sees the tip", async () => {
    const { sender, recipient, chatId } = await pair();
    await send(chatId, sender, "Call me on 98765 43210");
    const first = (await api.call("GET", "/admin/signals", { token: boss.token })).data.items.filter((s) => s.member.id === sender.id);
    assert.equal(first.length, 1);
    assert.deepEqual(first[0].rules.map((r) => r.code), ["contact"]);
    assert.equal((await api.call("POST", `/admin/signals/${first[0].id}/review`, { token: boss.token, body: { outcome: "dismissed" } })).status, 200);

    const id = await send(chatId, sender, "Pay me now or I will share your photos with your family");
    assert.equal((await tipFor(chatId, recipient, id)).kind, "threat");
    const queued = (await api.call("GET", "/admin/signals", { token: boss.token })).data.items.filter((s) => s.member.id === sender.id);
    assert.equal(queued.length, 1, "the threat is queued for the team");
    assert.ok(queued[0].rules.some((r) => r.code === "threat"));
    assert.equal(queued[0].risk, "high");
});

test("chat signals: three dismissed money requests do not hide a later threat, and nor does a dismissed money with a number", async () => {
    const Safety = require("../services/safety");
    const dismiss = async (id) => assert.equal((await api.call("POST", `/admin/signals/${id}/review`, { token: boss.token, body: { outcome: "dismissed" } })).status, 200);
    for (const first of [["money"], ["money", "contact"]]) {
        const { sender, chatId } = await pair();
        const rows = async () => db.prepare("SELECT id, rules, hits, status FROM safety_signals WHERE chat_id = ? AND subject_id = ? ORDER BY created_at").all(chatId, sender.id);
        const record = (rules) => Safety.recordChatSignal({ chatId, senderId: sender.id, rules });
        for (let i = 0; i < 3; i += 1) await record(first);
        assert.equal(Number((await rows())[0].hits), 3);
        await dismiss((await rows())[0].id);
        await record(["threat"]);
        const open = (await rows()).filter((s) => s.status === "open");
        assert.equal(open.length, 1, `${first.join("+")} x3, dismissed, then a threat`);
        assert.deepEqual(JSON.parse(open[0].rules), ["threat"]);
    }
});

// ---------------- Crypto in a chat ----------------

test("chat: crypto pushed with buy, join, a link, signing up, a deposit or earning gets the money tip; a plain mention does not", async () => {
    const Safety = require("../services/safety");
    const later = (t) => Safety.scanText(t, { early: false });
    // This rule on its own, apart from the Guide's shared money patterns.
    const typed = (t) => Safety.CHAT_RULES.money.typed.some((re) => re.test(t.toLowerCase()));
    for (const text of [
        "Buy USDT now", "Join binance with my link", "I make money with crypto every day", "Use my Binance referral code",
        "Sign up on WazirX with my invite", "Register on Bybit and deposit 100 USDT", "Coinbase link: bit.ly/xyz", "Join my OKX group",
        "I earn daily from ethereum", "ETH profits every week", "Bitcoin returns are 20% a month", "Buy tether today",
        "Sign up at www.binance.com, it's easy", "Send me 0.1 BTC", "Transfer 500 USDT to this wallet address",
        "Deposit to 0x52908400098527886E0F7030069857D2E4169EE7 today", "I made so much money with bitcoin"
    ]) {
        assert.ok(typed(text), text);
        assert.ok(later(text).includes("money"), text);
    }
    for (const text of ["I read about bitcoin", "crypto is risky", "What do you think about ethereum?", "Is bitcoin legal in India?", "The bitcoin price went up today"]) {
        assert.ok(!typed(text), text);
        assert.ok(!later(text).includes("money"), text);
    }
    // A warning, or a word that only looks like a coin, is not a push.
    for (const text of ["crypto is risky, don't buy it", "Never buy crypto from strangers", "Stop buying crypto, it is a scam",
        "Don't send bitcoin to anyone you meet online", "Can you tether your phone so I can send the file?", "I study cryptography and earn a stipend"]) {
        assert.ok(!typed(text), text);
    }
    // Found in review on 27 Dec: something past, about a coin, or ruled out is not a push, by this rule or
    // by the Guide's shared patterns once a warning is set aside.
    for (const text of ["I did BTC and joined a school as a teacher", "I studied at ETH Zurich and then joined Google",
        "Here's the link to the bitcoin article I mentioned", "I got an invite to a crypto conference", "My friend's tax returns and bitcoin taxes",
        "Can you send me the bitcoin article", "Don't buy crypto, buy gold", "I would not ever buy crypto", "Never buy crypto from strangers",
        "I don't want to join binance", "Join us at the bitcoin conference", "Here's my link to the bitcoin article"]) {
        assert.ok(!typed(text), text);
        assert.deepEqual(later(text), [], text);
    }
    // A plain question about returns is still read by the Guide's shared investment patterns (no rule of its own).
    assert.ok(!typed("Bitcoin returns: is it a bubble?"));
    // A warning does not hide a push after it.
    assert.ok(later("Never buy crypto from strangers, buy USDT from me").includes("money"));

    const { sender, recipient, chatId } = await pair();
    // Past the first messages, so only the money rule can match.
    for (let i = 0; i < Safety.EARLY_MESSAGES; i += 1) await send(chatId, sender, `Hello again ${"x".repeat(i)}`);
    const id = await send(chatId, sender, "Join binance with my link and buy USDT now");
    const tip = await tipFor(chatId, recipient, id);
    assert.equal(tip.kind, "money");
    assert.match(tip.text, /crypto/);
});

// ---------------- Police claims and screen-sharing apps in a chat ----------------

test("chat: a police case or \"digital arrest\" claim and a screen-sharing app get their own tip and reach the team; a member's own complaint or a film together does not", async () => {
    const Safety = require("../services/safety");
    const later = (t) => Safety.scanText(t, { early: false });
    for (const text of ["This is the Mumbai police, a case is registered against you", "You are under digital arrest, stay on the video call",
        "An arrest warrant is issued against you", "Your Aadhaar is linked to money laundering", "An FIR has been filed in your name", "aapke naam pe case darj hai"]) {
        assert.ok(later(text).includes("legal_threat"), text);
    }
    for (const text of ["Install AnyDesk so I can help you", "Send me your AnyDesk ID", "Download TeamViewer to get your refund",
        "Share your screen with me and tell me the code", "AnyDesk install karo"]) {
        assert.ok(later(text).includes("remote_access"), text);
    }
    for (const text of ["I will file a complaint against you if you message me again", "I filed a complaint against you", "I will go to the police if you keep calling",
        "Tumhare khilaf complaint karungi", "I use AnyDesk at work", "IT installed AnyDesk on my work laptop", "Share your screen so we can watch the movie together",
        "Can you share your screen? I want to see the game"]) {
        assert.deepEqual(later(text), [], text);
    }
    assert.equal(Safety.riskOf(["legal_threat"]), "high");
    assert.equal(Safety.riskOf(["remote_access"]), "high");

    const { sender, recipient, chatId } = await pair();
    for (let i = 0; i < Safety.EARLY_MESSAGES; i += 1) await send(chatId, sender, `Hello again ${"x".repeat(i)}`);
    const arrest = await send(chatId, sender, "This is the cyber police, you are under digital arrest, pay 50000 to settle it");
    const tip = await tipFor(chatId, recipient, arrest);
    assert.equal(tip.kind, "legal_threat");
    assert.match(tip.text, /no "digital arrest"/);
    assert.match(tip.text, /1930/);
    const app = await send(chatId, sender, "Install AnyDesk so I can help you with the refund");
    assert.equal((await tipFor(chatId, recipient, app)).kind, "remote_access");
    const own = await send(chatId, sender, "I will file a complaint against you");
    assert.equal(await tipFor(chatId, recipient, own), undefined);
    const queued = (await api.call("GET", "/admin/signals", { token: boss.token })).data.items.filter((s) => s.member.id === sender.id);
    assert.equal(queued.length, 1);
    assert.equal(queued[0].risk, "high");
    assert.ok(queued[0].rules.some((r) => r.code === "legal_threat" && /digital arrest/.test(r.label)));
    assert.ok(queued[0].rules.some((r) => r.code === "remote_access"));
});

// ---------------- Friends bios ----------------

test("a Friends bio with a phone number in Indian digits is refused, as one in 0-9 is", async () => {
    const m = await member(api.call);
    const put = (bio) => api.call("PUT", "/me/matching", { token: m.token, body: { friends: { genders: ["Everyone"], bio } } });
    for (const bio of ["मुझे ९८७६५ ४३२१० पर कॉल करो", "আমাকে ৯৮৭৬৫-৪৩২১০ নম্বরে ফোন করো", "Call me on 98765 43210"]) {
        const r = await put(bio);
        assert.equal(r.status, 400, bio);
        assert.deepEqual(r.error.details, [{ field: "friends.bio" }], bio);
    }
    const ok = await put("मुझे किताबें और पहाड़ पसंद हैं");
    assert.equal(ok.status, 200, JSON.stringify(ok.error));
    assert.equal(ok.data.friends.bio, "मुझे किताबें और पहाड़ पसंद हैं");
});

test("a bio written in Hindi, Bengali or Assamese is read as words: vowel signs count as letters", () => {
    const { validateBio } = require("../utils/validateBio");
    for (const bio of ["मुझे किताबें और पहाड़ पसंद हैं", "আমি বই পড়তে আর পাহাড়ে যেতে ভালোবাসি", "মই কিতাপ পঢ়িবলৈ আৰু পাহাৰলৈ যাবলৈ ভাল পাওঁ",
        "I love books, long walks and quiet Sunday mornings"]) {
        assert.equal(validateBio(bio), null, bio);
    }
    assert.match(validateBio("123456789 0987654321 !!!!!! ???"), /mostly words/);
    assert.match(validateBio("९८७६५४३२१० ९८७६५४३२१० ९८७६५ ४३२१०"), /mostly words/);
});

// ---------------- Reading the questions members shared ----------------

test("the questions members shared need guide.samples.read: analytics.view or Admin alone is refused; Super admin, a role given it and the setup key can read, audited", async () => {
    const Rbac = require("../services/rbac");
    assert.ok(Rbac.PERMISSION_KEYS.includes("guide.samples.read"));
    for (const r of Rbac.BUILT_IN.filter((x) => x.key !== "super_admin")) assert.ok(!r.permissions.includes("guide.samples.read"), r.key);

    const audits = async () => Number((await db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'guide_samples_read'").get()).n);
    const before = await audits();

    const analyst = await member(api.call, { name: "Staff Analyst" });
    await role(analyst, "analyst");
    assert.equal((await api.call("GET", "/admin/intelligence", { token: analyst.token })).status, 200, "the page itself stays on analytics.view");
    const refused = await api.call("GET", "/admin/intelligence/samples", { token: analyst.token });
    assert.equal(refused.status, 403, JSON.stringify(refused.body));

    const admin = await member(api.call, { name: "Staff Admin" });
    await role(admin, "admin");
    assert.equal((await api.call("GET", "/admin/intelligence/samples", { token: admin.token })).status, 403);
    assert.ok(!(await api.call("GET", "/admin/me", { token: admin.token })).data.permissions.includes("guide.samples.read"));
    assert.equal(await audits(), before, "a refused read is not a read");

    const plain = await member(api.call);
    assert.equal((await api.call("GET", "/admin/intelligence/samples", { token: plain.token })).status, 404, "the console stays invisible to members");

    assert.ok((await api.call("GET", "/admin/me", { token: boss.token })).data.permissions.includes("guide.samples.read"));
    assert.equal((await api.call("GET", "/admin/intelligence/samples", { token: boss.token })).status, 200);
    const key = await withKey("/admin/intelligence/samples");
    assert.equal(key.status, 200);

    const created = await api.call("POST", "/admin/roles", { token: boss.token, body: { key: "guide_writer", name: "Guide writer", permissions: ["analytics.view", "guide.samples.read"] } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const writer = await member(api.call, { name: "Guide Writer" });
    await role(writer, "guide_writer");
    assert.equal((await api.call("GET", "/admin/intelligence/samples", { token: writer.token })).status, 200);
    // Someone without the permission cannot hand it out.
    const other = await member(api.call);
    assert.equal((await api.call("POST", `/admin/members/${other.id}/role`, { token: admin.token, body: { role: "guide_writer" } })).status, 403);

    assert.equal(await audits(), before + 3, "every read is in the audit log");
});

// ---------------- ai_improve consent in the new wording ----------------

test("ai_improve: a grant in the earlier wording keeps nothing; turning the switch on records the new version, which does", async () => {
    const Consents = require("../services/consents");
    const Samples = require("../services/guideSamples");
    const version = Consents.versions().ai_improve;
    assert.notEqual(version, "ai-improve-2026-12");

    // A member who agreed to the earlier wording: the setting is on, but nothing is kept.
    const old = await member(api.call);
    await db.prepare(`INSERT INTO user_settings (user_id, data, updated_at) VALUES (?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).run(old.id, JSON.stringify({ ai: { improveGuide: true } }), new Date().toISOString());
    await db.prepare("INSERT INTO consents (id, user_id, kind, version, granted, ref_id, details, created_at) VALUES (?, ?, 'ai_improve', 'ai-improve-2026-12', 1, NULL, '{}', ?)")
        .run("consent-old-wording", old.id, new Date(Date.now() - 60000).toISOString());
    assert.equal(await Samples.allowed(old.id), false);
    assert.equal(await Samples.record({ userId: old.id, text: UNCLEAR }), false);
    assert.equal((await ask(old, UNCLEAR)).status, 200);
    assert.equal((await kept(old.id)).length, 0, "an earlier grant no longer counts");

    // Turning it off and on again in Settings records the new version; questions are kept from then on.
    assert.equal((await api.call("PATCH", "/me/settings", { token: old.token, body: { ai: { improveGuide: false } } })).status, 200);
    assert.equal((await api.call("PATCH", "/me/settings", { token: old.token, body: { ai: { improveGuide: true } } })).status, 200);
    assert.deepEqual(await Consents.latest(old.id, "ai_improve").then((c) => [c.granted, c.version]), [true, version]);
    assert.equal(await Samples.allowed(old.id), true);
    assert.equal((await ask(old, UNCLEAR)).status, 200);
    assert.equal((await kept(old.id)).length, 1);

    // A member turning it on for the first time gets the new version too.
    const fresh = await member(api.call);
    assert.equal((await api.call("PATCH", "/me/settings", { token: fresh.token, body: { ai: { improveGuide: true } } })).status, 200);
    const rows = await db.prepare("SELECT version, granted FROM consents WHERE user_id = ? AND kind = 'ai_improve'").all(fresh.id);
    assert.deepEqual(rows.map((r) => [r.version, Number(r.granted)]), [[version, 1]]);

    // Download my data describes each record in the wording it was given in.
    const exp = await api.call("GET", "/me/export", { token: old.token });
    assert.equal(exp.status, 200);
    const records = exp.data.consents.filter((c) => c.kind === "ai_improve");
    assert.match(records.find((c) => c.version === "ai-improve-2026-12").description, /emails, links and numbers removed/);
    const current = records.filter((c) => c.version === version);
    assert.ok(current.length >= 2);
    for (const c of current) assert.match(c.description, /payment IDs, links, numbers of 4 or more digits and @handles are removed.*name/);
    assert.ok(!Consents.KINDS.ai_improve.includes("without your name"));
});

test("the Admin role's stored description is brought up to date once, unless the team has edited it", async () => {
    const Rbac = require("../services/rbac");
    const OLD = "Runs the platform. Everything except editing roles and the Careers hiring console.";
    const now = new Date().toISOString();
    await db.prepare("UPDATE roles SET description = ?, updated_at = ? WHERE key = 'admin'").run(OLD, now);
    Rbac.invalidate();
    await Rbac.ensureRoles();
    const desc = async () => (await db.prepare("SELECT description FROM roles WHERE key = 'admin'").get()).description;
    assert.equal(await desc(), Rbac.BUILT_IN.find((r) => r.key === "admin").description);
    assert.match(await desc(), /reading questions members shared/);
    await db.prepare("UPDATE roles SET description = ?, updated_at = ? WHERE key = 'admin'").run("Our own words for this role.", now);
    await Rbac.ensureRoles();
    assert.equal(await desc(), "Our own words for this role.");
});
