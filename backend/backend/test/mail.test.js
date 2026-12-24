/**
 * Team mail and the platform's SMTP mail (services/mail, controllers/mailController.js).
 * SMTP and IMAP are replaced by in-memory stand-ins: nothing leaves the machine.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const MailComposer = require("nodemailer/lib/mail-composer");
const { start, member } = require("./helpers");
const Mail = require("../services/mail");
const Imap = require("../services/mail/imap");
const { getDb } = require("../db");

const KEY = crypto.randomBytes(24).toString("hex");
let api;
const sent = [];
const logins = [];
let refuseLogin = false;

const SMTP_ENV = { EMAIL_PROVIDER: "smtp", SMTP_HOST: "smtpout.secureserver.net", SMTP_PORT: "465", SMTP_USER: "team@sambandh.in", SMTP_PASS: "platform-pass-1", EMAIL_FROM_NAME: "Sambandh Setu" };
const mailOn = () => Object.assign(process.env, SMTP_ENV);
const mailOff = () => { for (const k of Object.keys(SMTP_ENV)) delete process.env[k]; };

// ---------------- In-memory IMAP ----------------

const raw = (msg) => new Promise((resolve, reject) => new MailComposer(msg).compile().build((e, b) => (e ? reject(e) : resolve(b))));
const boxes = new Map(); // address -> { folders: { path: { special, items: [{ uid, flags:Set, source, envelope, size }] } }, next }

const seedMailbox = async (address) => {
    const folders = { INBOX: { special: "\\Inbox", items: [] }, Sent: { special: "\\Sent", items: [] }, Archive: { special: "\\Archive", items: [] }, Spam: { special: "\\Junk", items: [] }, Trash: { special: "\\Trash", items: [] } };
    const box = { folders, next: 1 };
    boxes.set(address, box);
    const add = async (folder, msg, flags = []) => {
        const source = await raw(msg);
        box.folders[folder].items.push({
            uid: box.next++, flags: new Set(flags), source, size: source.length,
            envelope: { subject: msg.subject, from: [{ name: msg.from.name, address: msg.from.address }], to: [{ name: "", address }], date: new Date(msg.date) }
        });
    };
    await add("INBOX", { from: { name: "Asha Rao", address: "asha@member.in" }, to: address, subject: "Question about membership", text: "Namaste, how long does verification take?", date: "2026-12-20T10:00:00Z", messageId: "<q1@member.in>" });
    await add("INBOX", { from: { name: "Ravi", address: "ravi@member.in" }, to: address, subject: "Photo attached", text: "Please see the attached file.", date: "2026-12-21T10:00:00Z", attachments: [{ filename: "notes.txt", content: "attached words" }] }, ["\\Seen"]);
    await add("INBOX", { from: { name: "Meera", address: "meera@member.in" }, to: address, subject: "<script>alert(1)</script> hello", html: "<p>Hello <b>team</b><img src=\"https://tracker.example/pixel.gif\"><script>alert(1)</script></p>", date: "2026-12-22T10:00:00Z" });
};

const fakeClient = (mb) => {
    let current = null;
    const box = () => boxes.get(mb.address);
    const folder = () => box().folders[current];
    const pick = (range, byUid) => {
        const items = folder().items;
        if (byUid) { const ids = String(range).split(",").map(Number); return items.filter((m) => ids.includes(m.uid)); }
        const [lo, hi] = String(range).split(":").map(Number);
        return items.filter((m, i) => i + 1 >= lo && i + 1 <= (hi || lo));
    };
    const shape = (m) => ({ uid: m.uid, flags: m.flags, envelope: m.envelope, size: m.size, internalDate: m.envelope.date, bodyStructure: { type: "multipart/mixed", childNodes: m.source.toString().includes("notes.txt") ? [{ type: "text/plain", disposition: "attachment" }] : [] }, source: m.source });
    return {
        async connect() { logins.push(mb.address); if (refuseLogin) { const e = new Error("Invalid credentials"); e.authenticationFailed = true; throw e; } },
        async logout() {}, close() {},
        async list() {
            return Object.entries(box().folders).map(([path, f]) => ({ path, name: path, specialUse: f.special, flags: new Set(), status: { messages: f.items.length, unseen: f.items.filter((m) => !m.flags.has("\\Seen")).length } }));
        },
        async getMailboxLock(path) {
            if (!box().folders[path]) throw new Error("no such mailbox");
            current = path;
            this.mailbox = { exists: box().folders[path].items.length };
            return { release() { current = null; } };
        },
        async *fetch(range, query, opts = {}) { for (const m of pick(range, opts.uid)) yield shape(m); },
        async fetchOne(uid) { const m = folder().items.find((x) => x.uid === Number(uid)); return m ? shape(m) : false; },
        async search(q) {
            const term = (q.or[0].subject || "").toLowerCase();
            return folder().items.filter((m) => m.source.toString().toLowerCase().includes(term)).map((m) => m.uid);
        },
        async messageFlagsAdd(uid, flags) { const m = folder().items.find((x) => x.uid === Number(uid)); flags.forEach((f) => m && m.flags.add(f)); return true; },
        async messageFlagsRemove(uid, flags) { const m = folder().items.find((x) => x.uid === Number(uid)); flags.forEach((f) => m && m.flags.delete(f)); return true; },
        async messageMove(uid, dest) {
            const items = folder().items;
            const i = items.findIndex((x) => x.uid === Number(uid));
            const [m] = items.splice(i, 1);
            box().folders[dest].items.push(m);
            return { uidMap: new Map() };
        },
        async messageDelete(uid) { const items = folder().items; items.splice(items.findIndex((x) => x.uid === Number(uid)), 1); return true; },
        async append(path, content, flags) {
            box().folders[path].items.push({ uid: box().next++, flags: new Set(flags), source: Buffer.from(content), size: content.length, envelope: { subject: "sent", from: [], to: [], date: new Date() } });
            return { uid: box().next - 1 };
        }
    };
};

before(async () => {
    process.env.ADMIN_API_KEY = KEY;
    Mail.setTransportFactory((mb) => ({
        async sendMail({ envelope, raw: body }) { sent.push({ from: mb.address, envelope, raw: String(body) }); return {}; },
        async verify() { if (refuseLogin) { const e = new Error("auth"); e.responseCode = 535; throw e; } return true; }
    }));
    Imap.setClientFactory(fakeClient);
    api = await start();
    await seedMailbox("team@sambandh.in");
});
after(async () => { mailOff(); await api.stop(); });

const key = (method, path, body) => fetch(`${api.base}${path}`, { method, headers: { "content-type": "application/json", "x-admin-key": KEY }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, headers: r.headers, text: await r.clone().text(), body: await r.json().catch(() => ({})) }));
const asKey = async (method, path, body) => { const r = await key(method, path, body); return { status: r.status, data: r.body.data, error: r.body.error, headers: r.headers, text: r.text }; };

test("platform mail: a sign-up code goes out through SMTP and is counted; reserved example names are refused and not counted", async () => {
    mailOn();
    try {
        const before = sent.length;
        const r = await api.call("POST", "/auth/signup", { body: { fullName: "Nisha Verma", email: "nisha@member.in", password: "Strong!pass9word", acceptTerms: true } });
        assert.equal(r.status, 201);
        assert.deepEqual({ required: r.data.verification.required, sent: r.data.verification.sent }, { required: true, sent: true });
        assert.equal(sent.length, before + 1);
        const mail = sent[sent.length - 1];
        assert.deepEqual(mail.envelope.to, ["nisha@member.in"]);
        assert.match(mail.raw, /From: Sambandh Setu <team@sambandh\.in>/);
        assert.match(mail.raw, /verification code/);
        const log = await getDb().prepare("SELECT kind, purpose, recipients, status FROM mail_log ORDER BY created_at DESC").get();
        assert.deepEqual({ ...log }, { kind: "system", purpose: "code:signup", recipients: 1, status: "sent" });

        const blocked = await api.call("POST", "/auth/signup", { body: { fullName: "Example Person", email: "someone@example.com", password: "Strong!pass9word", acceptTerms: true } });
        assert.equal(blocked.status, 201);
        assert.equal(blocked.data.verification.sent, false);
        assert.equal(sent.length, before + 1, "nothing was sent to a reserved name");
        assert.equal(await Mail.usedLast24h("team@sambandh.in"), 1);
    } finally { mailOff(); }
});

test("limits: team mail stops short of the reserve kept for codes; codes may still use it", async () => {
    mailOn();
    process.env.MAIL_DAILY_LIMIT = "6";
    process.env.MAIL_SYSTEM_RESERVE = "2";
    try {
        const used = await Mail.usedLast24h("team@sambandh.in");
        const teamRoom = 6 - 2 - used;
        const to = Array.from({ length: teamRoom }, (_, i) => `p${i}@member.in`);
        const ok = await asKey("POST", "/admin/mail/system/send", { to, subject: "Hello", text: "One message to several people." });
        assert.equal(ok.status, 201, JSON.stringify(ok.error));
        assert.equal(ok.data.limits.teamRemaining, 0);
        const refused = await asKey("POST", "/admin/mail/system/send", { to: ["one.more@member.in"], subject: "Again", text: "Over the team share." });
        assert.equal(refused.status, 429);
        assert.equal(refused.error.code, "EMAIL_LIMIT");
        // The platform's own mail may use the reserve.
        const Mailer = require("../services/mailer");
        await Mailer.sendOtpEmail("reset.me@member.in", "123456", "reset");
        await Mailer.sendOtpEmail("reset.too@member.in", "654321", "reset");
        await assert.rejects(Mailer.sendOtpEmail("third@member.in", "111111", "reset"), (e) => e.code === "EMAIL_LIMIT");
        const tooMany = await asKey("POST", "/admin/mail/system/send", { to: Array.from({ length: 101 }, (_, i) => `x${i}@member.in`), subject: "Big", text: "Too many" });
        assert.equal(tooMany.status, 400);
    } finally {
        delete process.env.MAIL_DAILY_LIMIT;
        delete process.env.MAIL_SYSTEM_RESERVE;
        await getDb().prepare("DELETE FROM mail_log").run();
        mailOff();
    }
});

test("access: members cannot see team mail; support sees only the mailboxes given to them; read-only cannot send", async () => {
    mailOn();
    try {
        const m = await member(api.call);
        assert.equal((await api.call("GET", "/admin/mail", { token: m.token })).status, 404);

        const helper = await member(api.call);
        assert.equal((await asKey("POST", `/admin/members/${helper.id}/role`, { role: "support" })).status, 200);
        let view = await api.call("GET", "/admin/mail", { token: helper.token });
        assert.equal(view.status, 200);
        assert.equal(view.data.mailboxes.length, 0, "nothing until a mailbox is given");
        assert.equal(view.data.canManage, false);
        assert.equal((await api.call("GET", "/admin/mail/system/folders", { token: helper.token })).status, 404);

        assert.equal((await asKey("PUT", `/admin/mail/mailboxes/system/people/${helper.id}`, { canSend: false })).status, 200);
        view = await api.call("GET", "/admin/mail", { token: helper.token });
        assert.deepEqual(view.data.mailboxes.map((b) => [b.id, b.canSend]), [["system", false]]);
        assert.equal((await api.call("GET", "/admin/mail/system/folders", { token: helper.token })).status, 200);
        const no = await api.call("POST", "/admin/mail/system/send", { token: helper.token, body: { to: "a@member.in", subject: "x", text: "y" } });
        assert.equal(no.status, 403);
        assert.equal((await api.call("GET", "/admin/mail/mailboxes", { token: helper.token })).status, 403);

        // A member without a team role cannot be given a mailbox.
        assert.equal((await asKey("PUT", `/admin/mail/mailboxes/system/people/${m.id}`, {})).status, 400);
        assert.equal((await asKey("DELETE", `/admin/mail/mailboxes/system/people/${helper.id}`)).status, 200);
        assert.equal((await api.call("GET", "/admin/mail/system/folders", { token: helper.token })).status, 404);
    } finally { mailOff(); }
});

test("reading: folders with counts, newest first, opening marks read and shows text only, attachments download, Trash before deleting", async () => {
    mailOn();
    try {
        const f = await asKey("GET", "/admin/mail/system/folders");
        assert.equal(f.status, 200);
        assert.deepEqual(f.data.folders.map((x) => x.name), ["Inbox", "Sent", "Archive", "Spam", "Trash"]);
        assert.equal(f.data.folders[0].unseen, 2);

        const list = await asKey("GET", "/admin/mail/system/messages?folder=INBOX");
        assert.equal(list.status, 200);
        assert.equal(list.data.total, 3);
        assert.deepEqual(list.data.items.map((i) => i.from[0].name), ["Meera", "Ravi", "Asha Rao"]);
        assert.equal(list.data.items[1].hasAttachments, true);

        const html = list.data.items[0];
        const open = await asKey("GET", `/admin/mail/system/messages/${html.uid}?folder=INBOX`);
        assert.equal(open.status, 200);
        assert.equal(open.data.hadHtml, true);
        assert.match(open.data.text, /Hello team/);
        assert.doesNotMatch(open.data.text, /<script|tracker\.example/);
        assert.equal(open.headers.get("cache-control"), "no-store");
        assert.equal((await asKey("GET", "/admin/mail/system/folders")).data.folders[0].unseen, 1);

        const withFile = list.data.items[1];
        const read = await asKey("GET", `/admin/mail/system/messages/${withFile.uid}?folder=INBOX`);
        assert.deepEqual(read.data.attachments.map((a) => a.filename), ["notes.txt"]);
        const dl = await key("GET", `/admin/mail/system/messages/${withFile.uid}/attachments/0?folder=INBOX`);
        assert.equal(dl.status, 200);
        assert.equal(dl.headers.get("content-type"), "application/octet-stream");
        assert.match(dl.headers.get("content-disposition"), /^attachment; filename="notes\.txt"/);
        assert.equal(dl.text, "attached words");

        const search = await asKey("GET", "/admin/mail/system/messages?folder=INBOX&q=membership");
        assert.deepEqual(search.data.items.map((i) => i.subject), ["Question about membership"]);

        assert.equal((await asKey("DELETE", `/admin/mail/system/messages/${html.uid}?folder=INBOX`)).status, 400, "only from Trash");
        const moved = await asKey("POST", `/admin/mail/system/messages/${html.uid}/move`, { folder: "INBOX", to: "trash" });
        assert.equal(moved.data.folder, "Trash");
        assert.equal((await asKey("DELETE", `/admin/mail/system/messages/${html.uid}?folder=Trash`)).status, 200);
        assert.equal((await asKey("GET", "/admin/mail/system/messages?folder=Trash")).data.total, 0);
        assert.equal((await asKey("GET", "/admin/mail/system/messages?folder=Nowhere")).status, 404);
        assert.equal((await asKey("GET", "/admin/mail/system/messages/abc?folder=INBOX")).status, 400);
    } finally { mailOff(); }
});

test("answering: the reply threads with In-Reply-To, a copy goes to Sent, the message is marked answered, and the send is audited", async () => {
    mailOn();
    try {
        const list = await asKey("GET", "/admin/mail/system/messages?folder=INBOX&q=membership");
        const q = list.data.items[0];
        const full = await asKey("GET", `/admin/mail/system/messages/${q.uid}?folder=INBOX`);
        const sentBefore = boxes.get("team@sambandh.in").folders.Sent.items.length;
        const r = await asKey("POST", "/admin/mail/system/send", {
            to: full.data.from[0].address, subject: `Re: ${full.data.subject}`, text: "Usually within two working days.",
            replyTo: { folder: "INBOX", uid: q.uid, messageId: full.data.messageId, references: full.data.references },
            attachments: [{ filename: "guide.txt", contentType: "text/plain", data: Buffer.from("steps").toString("base64") }]
        });
        assert.equal(r.status, 201, JSON.stringify(r.error));
        assert.equal(r.data.savedToSent, true);
        const out = sent[sent.length - 1];
        assert.match(out.raw, /In-Reply-To: <q1@member\.in>/);
        assert.match(out.raw, /References: <q1@member\.in>/);
        assert.match(out.raw, /guide\.txt/);
        const box = boxes.get("team@sambandh.in");
        assert.equal(box.folders.Sent.items.length, sentBefore + 1);
        assert.ok(box.folders.INBOX.items.find((m) => m.uid === q.uid).flags.has("\\Answered"));
        const audit = await getDb().prepare("SELECT action, note FROM admin_audit WHERE action = 'mail_send' ORDER BY created_at DESC").get();
        assert.match(audit.note, /team@sambandh\.in → 1 recipient\(s\) · Re: Question about membership/);
        assert.equal((await asKey("POST", "/admin/mail/system/send", { to: "not an address", text: "x" })).status, 400);
    } finally { mailOff(); }
});

test("employee mailboxes: the login is checked, the password is sealed and never returned, and the mailbox opens like the platform one", async () => {
    mailOn();
    try {
        refuseLogin = true;
        const bad = await asKey("POST", "/admin/mail/mailboxes", { address: "priya@sambandh.in", password: "wrong", displayName: "Priya" });
        assert.equal(bad.status, 400);
        refuseLogin = false;
        await seedMailbox("priya@sambandh.in");
        const add = await asKey("POST", "/admin/mail/mailboxes", { address: "priya@sambandh.in", password: "right-pass-7", displayName: "Priya (Support)" });
        assert.equal(add.status, 201, JSON.stringify(add.error));
        assert.equal(add.data.incoming, "imap.secureserver.net:993");
        assert.equal(add.data.outgoing, "smtpout.secureserver.net:465");
        assert.doesNotMatch(JSON.stringify(add.data), /right-pass-7/);
        const row = await getDb().prepare("SELECT secret FROM mail_mailboxes WHERE id = ?").get(add.data.id);
        assert.doesNotMatch(row.secret, /right-pass-7/);
        assert.equal(Mail.unseal(row.secret), "right-pass-7");
        assert.equal((await asKey("POST", "/admin/mail/mailboxes", { address: "priya@sambandh.in", password: "x" })).status, 409);
        assert.equal((await asKey("POST", "/admin/mail/mailboxes", { address: "team@sambandh.in", password: "x" })).status, 409);

        const all = await asKey("GET", "/admin/mail/mailboxes");
        assert.deepEqual(all.data.mailboxes.map((b) => b.address), ["team@sambandh.in", "priya@sambandh.in"]);
        assert.doesNotMatch(JSON.stringify(all.data), /right-pass-7|platform-pass-1/);

        const inbox = await asKey("GET", `/admin/mail/${add.data.id}/messages?folder=INBOX`);
        assert.equal(inbox.data.total, 3);
        const s = await asKey("POST", `/admin/mail/${add.data.id}/send`, { to: "asha@member.in", subject: "Hello from Priya", text: "Writing from my own mailbox." });
        assert.equal(s.status, 201);
        assert.equal(sent[sent.length - 1].from, "priya@sambandh.in");

        assert.equal((await asKey("PATCH", "/admin/mail/mailboxes/system", { displayName: "x" })).status, 400);
        assert.equal((await asKey("DELETE", `/admin/mail/mailboxes/${add.data.id}`)).status, 200);
        assert.equal((await asKey("GET", `/admin/mail/${add.data.id}/folders`)).status, 404);
    } finally { refuseLogin = false; mailOff(); }
});

test("support can confirm a member's email after checking it another way; it is audited", async () => {
    const m = await member(api.call);
    await getDb().prepare("UPDATE users SET email_verified = 0 WHERE id = ?").run(m.id);
    assert.equal((await asKey("POST", `/admin/members/${m.id}/confirm-email`, {})).status, 400, "a reason is required");
    const r = await asKey("POST", `/admin/members/${m.id}/confirm-email`, { note: "Confirmed by phone call" });
    assert.equal(r.status, 200);
    assert.equal((await getDb().prepare("SELECT email_verified FROM users WHERE id = ?").get(m.id)).email_verified, 1);
    const a = await getDb().prepare("SELECT note FROM admin_audit WHERE action = 'confirm_email' AND ref_id = ?").get(m.id);
    assert.equal(a.note, "Confirmed by phone call");
});
