/**
 * Team mail in the console (services/mail): mailboxes, folders, reading, answering and sending, and
 * for people with mail.manage the mailboxes themselves and who may use them.
 *
 * Every route runs behind admin.perm("mail.use", "mail.manage"); each one then checks the caller's
 * access to that particular mailbox. Sending is audited (who, which mailbox, how many recipients,
 * subject); reading is not copied anywhere.
 */
const { getDb, generateId, nowIso } = require("../db");
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Mail = require("../services/mail");
const Imap = require("../services/mail/imap");

const audit = (req, action, refId, note = "") => getDb()
    .prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(generateId(), req.staff?.id || null, action, refId, String(note).slice(0, 300), nowIso());

// The API takes 4 MiB requests and Vercel 4.5 MB; base64 adds a third, so 2.5 MB of files (3.3 MiB
// encoded) leaves room for the message itself.
const MAX_ATTACH_BYTES = 2.5 * 1024 * 1024;
const HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const publicMailbox = async (mb, access) => ({
    id: mb.id, address: mb.address, displayName: mb.name, system: mb.system,
    canSend: Boolean(access?.send),
    incoming: mb.imap ? `${mb.imap.host}:${mb.imap.port}` : null,
    outgoing: `${mb.smtp.host}:${mb.smtp.port}`,
    limits: await Mail.usage(mb)
});

/** The mailbox in the URL, if the caller may open it (and send from it when `send`). */
const open = async (req, { send = false } = {}) => {
    const mb = await Mail.mailboxById(req.params.mailboxId);
    const access = mb ? await Mail.accessFor(req.staff, mb.id) : null;
    if (!mb || !access) throw ApiError.notFound("Mailbox not found");
    if (send && !access.send) throw ApiError.forbidden("You can read this mailbox but not send from it");
    return Mail.withSecret(mb);
};

// ---------------- Reading ----------------

/** GET /admin/mail: the mailboxes this person may open, with their sending limits. */
const overview = async (req, res) => {
    const out = [];
    for (const mb of await Mail.allMailboxes()) {
        const access = await Mail.accessFor(req.staff, mb.id);
        if (access) out.push(await publicMailbox(mb, access));
    }
    H.ok(res, {
        mailboxes: out,
        canManage: Mail.canManage(req.staff),
        platformMailConfigured: Boolean(Mail.systemMailbox()),
        limits: Mail.limits()
    });
};

const folders = async (req, res) => H.ok(res, { folders: await Imap.folders(await open(req)) });

const messages = async (req, res) => H.ok(res, await Imap.list(await open(req), req.query.folder, { page: req.query.page, q: req.query.q }));

const message = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await Imap.read(await open(req), req.query.folder, req.params.uid));
};

/** GET …/attachments/:index: always a download, never shown inline. */
const attachment = async (req, res) => {
    const a = await Imap.attachment(await open(req), req.query.folder, req.params.uid, req.params.index);
    const name = String(a.filename).replace(/[\r\n"\\]/g, "_").slice(0, 150);
    res.set({
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store"
    });
    res.send(a.content);
};

const flags = async (req, res) => {
    const body = req.body || {};
    const pick = (v) => (typeof v === "boolean" ? v : undefined);
    H.ok(res, await Imap.setFlags(await open(req), body.folder, req.params.uid, { seen: pick(body.seen), flagged: pick(body.flagged) }));
};

const move = async (req, res) => H.ok(res, await Imap.move(await open(req), req.body?.folder, req.params.uid, String(req.body?.to || "")));

const remove = async (req, res) => {
    const mb = await open(req);
    const out = await Imap.remove(mb, req.query.folder, req.params.uid);
    await audit(req, "mail_delete", mb.id, `${mb.address} · ${req.query.folder || "INBOX"} · message ${req.params.uid}`);
    H.ok(res, out);
};

// ---------------- Sending ----------------

const attachmentsFrom = (list) => {
    if (list === undefined || list === null) return [];
    if (!Array.isArray(list) || list.length > 10) throw ApiError.badRequest("Attach at most 10 files", [{ field: "attachments" }]);
    let total = 0;
    return list.map((a, i) => {
        const filename = H.str(a?.filename, `attachments[${i}].filename`, { max: 150, min: 1 }).replace(/[\r\n\\/]/g, "_");
        const data = String(a?.data || "").replace(/^data:[^,]*,/, "");
        if (!/^[A-Za-z0-9+/=\s]+$/.test(data)) throw ApiError.badRequest(`${filename} could not be read`, [{ field: "attachments" }]);
        const content = Buffer.from(data, "base64");
        total += content.length;
        if (total > MAX_ATTACH_BYTES) throw ApiError.badRequest("Attachments can be 2.5 MB in total", [{ field: "attachments" }]);
        const contentType = /^[a-z]+\/[a-z0-9.+-]+$/i.test(String(a?.contentType || "")) ? String(a.contentType) : "application/octet-stream";
        return { filename, content, contentType };
    });
};

/**
 * POST /admin/mail/:mailboxId/send { to, cc, bcc, subject, text, attachments, replyTo: { folder, uid, messageId, references } }
 * Plain text. A reply carries In-Reply-To and References so it stays in the recipient's thread.
 */
const send = async (req, res) => {
    const mb = await open(req, { send: true });
    const body = req.body || {};
    const to = Mail.parseAddresses(body.to, "to");
    const cc = Mail.parseAddresses(body.cc, "cc");
    const bcc = Mail.parseAddresses(body.bcc, "bcc");
    if (!to.length) throw ApiError.badRequest("Add at least one recipient", [{ field: "to" }]);
    const subject = H.str(body.subject, "subject", { max: 250, optional: true }) || "(no subject)";
    const text = H.str(body.text, "text", { max: 100000, min: 1 });
    const attachments = attachmentsFrom(body.attachments);
    const reply = body.replyTo && typeof body.replyTo === "object" ? body.replyTo : null;
    const messageId = reply && /^<[^<>\s]{3,300}>$/.test(String(reply.messageId || "")) ? String(reply.messageId) : undefined;
    const refs = messageId ? [...(Array.isArray(reply.references) ? reply.references.filter((r) => /^<[^<>\s]{3,300}>$/.test(String(r))).slice(-20) : []), messageId] : undefined;

    const sent = await Mail.send(mb, {
        kind: "team", purpose: reply ? "reply" : "compose", actorId: req.staff.id,
        to, cc, bcc, subject, text, attachments, inReplyTo: messageId, references: refs
    });
    await audit(req, "mail_send", mb.id, `${mb.address} → ${to.length + cc.length + bcc.length} recipient(s) · ${subject}`);
    let savedToSent = false;
    try {
        ({ savedToSent } = await Imap.afterSend(mb, sent.raw, reply && reply.uid ? { folder: reply.folder, uid: reply.uid } : null));
    } catch { /* sent all the same; the copy in Sent is a convenience */ }
    H.ok(res, { sent: true, messageId: sent.messageId, savedToSent, limits: await Mail.usage(mb) }, 201);
};

// ---------------- Managing mailboxes (mail.manage) ----------------

const manageOnly = (req) => { if (!Mail.canManage(req.staff)) throw ApiError.forbidden("Only people who manage team mail can do this"); };

const port = (v, fallback, field) => {
    if (v === undefined || v === null || v === "") return fallback;
    const n = Number.parseInt(v, 10);
    if (![465, 587, 993, 143, 25, 2525].includes(n)) throw ApiError.badRequest("Choose a standard mail port (465, 587 or 993)", [{ field }]);
    return n;
};
const host = (v, field) => {
    const h = String(v || "").trim().toLowerCase();
    if (!HOST.test(h)) throw ApiError.badRequest("Enter a mail server name such as smtpout.secureserver.net", [{ field }]);
    return h;
};

/** GET /admin/mail/mailboxes: every mailbox with the people who may use it. */
const listMailboxes = async (req, res) => {
    manageOnly(req);
    const db = getDb();
    const rows = await db.prepare(`SELECT a.mailbox_id, a.user_id, a.can_send, u.display_name, u.email, u.role FROM mail_access a
        JOIN users u ON u.id = a.user_id ORDER BY u.display_name`).all();
    const out = [];
    for (const mb of await Mail.allMailboxes()) {
        out.push({
            ...(await publicMailbox(mb, { send: true })),
            people: rows.filter((r) => r.mailbox_id === mb.id).map((r) => ({ userId: r.user_id, name: r.display_name, email: r.email, role: r.role, canSend: Boolean(r.can_send) }))
        });
    }
    H.ok(res, { mailboxes: out, limits: Mail.limits() });
};

/** POST /admin/mail/mailboxes { address, password, displayName, smtpHost, smtpPort, imapHost, imapPort, dailyLimit } — the login is checked first. */
const addMailbox = async (req, res) => {
    manageOnly(req);
    const body = req.body || {};
    const address = H.email(body.address);
    const password = H.str(body.password, "password", { max: 200, min: 1 });
    const system = Mail.systemMailbox();
    if (system && system.address === address) throw ApiError.conflict("This is the platform mailbox; it is already here.");
    if (await getDb().prepare("SELECT 1 AS x FROM mail_mailboxes WHERE address = ?").get(address)) throw ApiError.conflict("This mailbox is already added.");
    const smtpHost = host(body.smtpHost || "smtpout.secureserver.net", "smtpHost");
    const imapHost = host(body.imapHost || Mail.imapFor(smtpHost) || "", "imapHost");
    const mb = {
        id: generateId(), address, system: false, name: H.str(body.displayName, "displayName", { max: 80, optional: true }) || "",
        smtp: { host: smtpHost, port: port(body.smtpPort, 465, "smtpPort") },
        imap: { host: imapHost, port: port(body.imapPort, 993, "imapPort") },
        pass: password,
        perDay: Math.max(1, Math.min(10000, Number.parseInt(body.dailyLimit, 10) || Mail.limits().perDay))
    };
    await Mail.verifyLogin(mb, Imap.verify);
    const now = nowIso();
    await getDb().prepare(`INSERT INTO mail_mailboxes (id, address, display_name, imap_host, imap_port, smtp_host, smtp_port, secret, daily_limit, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(mb.id, address, mb.name, imapHost, mb.imap.port, smtpHost, mb.smtp.port, Mail.seal(password), mb.perDay, req.staff.id, now, now);
    await audit(req, "mail_mailbox_add", mb.id, address);
    H.ok(res, await publicMailbox(await Mail.mailboxById(mb.id), { send: true }), 201);
};

/** PATCH /admin/mail/mailboxes/:mailboxId { displayName, password, dailyLimit } (a new password is checked first). */
const updateMailbox = async (req, res) => {
    manageOnly(req);
    const mb = await Mail.mailboxById(req.params.mailboxId);
    if (!mb) throw ApiError.notFound("Mailbox not found");
    if (mb.system) throw ApiError.badRequest("The platform mailbox is set in the server's environment (SMTP_USER and SMTP_PASS).");
    const body = req.body || {};
    const sets = [];
    const params = [];
    if (body.displayName !== undefined) { sets.push("display_name = ?"); params.push(H.str(body.displayName, "displayName", { max: 80, optional: true }) || ""); }
    if (body.dailyLimit !== undefined) { sets.push("daily_limit = ?"); params.push(Math.max(1, Math.min(10000, Number.parseInt(body.dailyLimit, 10) || mb.perDay))); }
    if (body.password !== undefined) {
        const password = H.str(body.password, "password", { max: 200, min: 1 });
        await Mail.verifyLogin({ ...mb, pass: password }, Imap.verify);
        sets.push("secret = ?");
        params.push(Mail.seal(password));
    }
    if (!sets.length) throw ApiError.badRequest("Nothing to change");
    await getDb().prepare(`UPDATE mail_mailboxes SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`).run(...params, nowIso(), mb.id);
    await audit(req, "mail_mailbox_update", mb.id, `${mb.address}${body.password !== undefined ? " · password changed" : ""}`);
    H.ok(res, await publicMailbox(await Mail.mailboxById(mb.id), { send: true }));
};

const removeMailbox = async (req, res) => {
    manageOnly(req);
    const mb = await Mail.mailboxById(req.params.mailboxId);
    if (!mb) throw ApiError.notFound("Mailbox not found");
    if (mb.system) throw ApiError.badRequest("The platform mailbox is set in the server's environment and cannot be removed here.");
    const db = getDb();
    await db.prepare("DELETE FROM mail_access WHERE mailbox_id = ?").run(mb.id);
    await db.prepare("DELETE FROM mail_mailboxes WHERE id = ?").run(mb.id);
    await audit(req, "mail_mailbox_remove", mb.id, mb.address);
    H.ok(res, { removed: true });
};

/** PUT /admin/mail/mailboxes/:mailboxId/people/:userId { canSend }: only members of the team (a role with console access). */
const grant = async (req, res) => {
    manageOnly(req);
    const mb = await Mail.mailboxById(req.params.mailboxId);
    if (!mb) throw ApiError.notFound("Mailbox not found");
    const userId = H.id(req.params.userId, "userId");
    const user = await getDb().prepare("SELECT id, display_name, role FROM users WHERE id = ?").get(userId);
    if (!user) throw ApiError.notFound("Member not found");
    const Rbac = require("../services/rbac");
    const perms = await Rbac.permissionsOf(user.role);
    if (!perms.includes("mail.use") && !perms.includes("mail.manage")) {
        throw ApiError.badRequest("Give this person a role with the “mail.use” permission first (Roles & access).");
    }
    const canSend = req.body?.canSend !== false;
    await getDb().prepare(`INSERT INTO mail_access (mailbox_id, user_id, can_send, created_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (mailbox_id, user_id) DO UPDATE SET can_send = excluded.can_send`).run(mb.id, userId, canSend ? 1 : 0, nowIso());
    await audit(req, "mail_access_grant", userId, `${mb.address}${canSend ? "" : " (read only)"}`);
    H.ok(res, { mailboxId: mb.id, userId, canSend });
};

const revoke = async (req, res) => {
    manageOnly(req);
    const userId = H.id(req.params.userId, "userId");
    const mailboxId = String(req.params.mailboxId || "");
    await getDb().prepare("DELETE FROM mail_access WHERE mailbox_id = ? AND user_id = ?").run(mailboxId, userId);
    await audit(req, "mail_access_revoke", userId, mailboxId);
    H.ok(res, { removed: true });
};

module.exports = {
    overview, folders, messages, message, attachment, flags, move, remove, send,
    listMailboxes, addMailbox, updateMailbox, removeMailbox, grant, revoke
};
