/**
 * Team mail: the mailboxes the team reads and answers in the console, and the platform's own
 * outgoing mail (codes, password resets, account and careers mail).
 *
 *  - The platform mailbox comes from the environment (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS,
 *    optional IMAP_HOST/IMAP_PORT). On GoDaddy Professional Email that is smtpout.secureserver.net:465
 *    and imap.secureserver.net:993. Its id here is "system".
 *  - More mailboxes (an employee's own address, careers@…) are added in the console. Their passwords
 *    are sealed with AES-256-GCM (key derived from MFA_ENCRYPTION_KEY) and never sent back out.
 *  - Incoming mail is read over IMAP while someone has the console open: nothing to pay for and
 *    nothing copied into our database (services/mail/imap.js).
 *  - Outgoing mail goes out through the mailbox's own SMTP login, inside its provider's limits.
 *    GoDaddy allows 500 messages a day per mailbox over SMTP and 100 recipients a message. Every
 *    recipient counts against a rolling 24 hours in mail_log, which keeps counts only: no addresses,
 *    no subject, no text. The last MAIL_SYSTEM_RESERVE of each 24 hours are kept for the platform's
 *    own mail, so the team can never use up what sign-in and password resets need.
 */
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const MailComposer = require("nodemailer/lib/mail-composer");
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");

const SYSTEM = "system";
const DAY_MS = 24 * 60 * 60 * 1000;

const intEnv = (name, fallback, min = 0) => {
    const n = Number.parseInt(process.env[name], 10);
    return Number.isFinite(n) && n >= min ? n : fallback;
};
const limits = () => {
    const perDay = intEnv("MAIL_DAILY_LIMIT", 500, 1);
    return {
        perDay,
        maxRecipients: intEnv("MAIL_MAX_RECIPIENTS", 100, 1),
        systemReserve: Math.min(intEnv("MAIL_SYSTEM_RESERVE", 100), perDay)
    };
};

/** Incoming servers that go with well-known outgoing ones, so IMAP_HOST is rarely needed. */
const IMAP_FOR = {
    "smtpout.secureserver.net": "imap.secureserver.net",
    "smtp.secureserver.net": "imap.secureserver.net",
    "smtp.titan.email": "imap.titan.email",
    "smtp.office365.com": "outlook.office365.com",
    "smtp.gmail.com": "imap.gmail.com",
    "smtp.zoho.in": "imap.zoho.in",
    "smtp.zoho.com": "imap.zoho.com"
};
const imapFor = (smtpHost) => IMAP_FOR[String(smtpHost || "").toLowerCase()] || null;

// ---------------- Mailboxes ----------------

/** The platform mailbox, or null when SMTP is not configured. */
const systemMailbox = () => {
    const address = String(process.env.SMTP_USER || "").trim().toLowerCase();
    const host = String(process.env.SMTP_HOST || "").trim();
    if (!address || !host || !process.env.SMTP_PASS) return null;
    const imapHost = String(process.env.IMAP_HOST || "").trim() || imapFor(host);
    return {
        id: SYSTEM, address, system: true,
        name: process.env.EMAIL_FROM_NAME || "Sambandh Setu",
        smtp: { host, port: intEnv("SMTP_PORT", 465, 1) },
        imap: imapHost ? { host: imapHost, port: intEnv("IMAP_PORT", 993, 1) } : null,
        pass: process.env.SMTP_PASS,
        perDay: limits().perDay
    };
};

const fromRow = (r) => (r ? {
    id: r.id, address: r.address, system: false, name: r.display_name || "",
    smtp: { host: r.smtp_host, port: Number(r.smtp_port) },
    imap: { host: r.imap_host, port: Number(r.imap_port) },
    sealed: r.secret, perDay: Number(r.daily_limit) || limits().perDay,
    createdAt: r.created_at, updatedAt: r.updated_at
} : null);

const mailboxById = async (id) => {
    if (id === SYSTEM) return systemMailbox();
    if (!/^[0-9a-f]{24}$/.test(String(id || ""))) return null;
    return fromRow(await getDb().prepare("SELECT * FROM mail_mailboxes WHERE id = ?").get(id));
};
const allMailboxes = async () => {
    const rows = await getDb().prepare("SELECT * FROM mail_mailboxes ORDER BY created_at").all();
    return [systemMailbox(), ...rows.map(fromRow)].filter(Boolean);
};

/** The same mailbox with its password, for a server connection. Never returned by the API. */
const withSecret = (mailbox) => (mailbox.system ? mailbox : { ...mailbox, pass: unseal(mailbox.sealed) });

// ---------------- Sealed passwords ----------------

const sealKey = () => {
    const configured = process.env.MFA_ENCRYPTION_KEY;
    if (configured) return crypto.createHash("sha256").update(`mail-mailbox:${configured}`).digest();
    if (process.env.NODE_ENV === "production") {
        throw new ApiError(503, "MAIL_KEY_MISSING", "Mailbox passwords can be stored once MFA_ENCRYPTION_KEY is set on the server.");
    }
    if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required");
    return Buffer.from(crypto.hkdfSync("sha256", process.env.JWT_SECRET, "sambandh-mail", "mailbox-password", 32));
};
const seal = (plain) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", sealKey(), iv);
    const body = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
    return ["m1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
};
const unseal = (blob) => {
    const [v, iv, tag, body] = String(blob || "").split(".");
    if (v !== "m1") throw new ApiError(500, "MAIL_SECRET_UNREADABLE", "This mailbox's password cannot be read. Enter it again in Mail settings.");
    try {
        const decipher = crypto.createDecipheriv("aes-256-gcm", sealKey(), Buffer.from(iv, "base64"));
        decipher.setAuthTag(Buffer.from(tag, "base64"));
        return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
    } catch {
        throw new ApiError(500, "MAIL_SECRET_UNREADABLE", "This mailbox's password cannot be read. Enter it again in Mail settings.");
    }
};

// ---------------- Who may use which mailbox ----------------

const canManage = (staff) => Boolean(staff?.permissions?.includes("mail.manage"));

/** { read, send } for a member of the team, or null. Managers open every mailbox. */
const accessFor = async (staff, mailboxId) => {
    if (canManage(staff)) return { read: true, send: true };
    if (!staff?.id || !staff.permissions?.includes("mail.use")) return null;
    const row = await getDb().prepare("SELECT can_send FROM mail_access WHERE mailbox_id = ? AND user_id = ?").get(mailboxId, staff.id);
    return row ? { read: true, send: Boolean(row.can_send) } : null;
};

// ---------------- Limits ----------------

const usedLast24h = async (address) => Number((await getDb().prepare(
    "SELECT COALESCE(SUM(recipients), 0) AS n FROM mail_log WHERE mailbox = ? AND created_at > ? AND status IN ('sending', 'sent')"
).get(address, new Date(Date.now() - DAY_MS).toISOString()))?.n || 0);

/** What the console shows under each mailbox. */
const usage = async (mailbox) => {
    const L = limits();
    const used = await usedLast24h(mailbox.address);
    return {
        perDay: mailbox.perDay, usedLast24h: used, maxRecipients: L.maxRecipients,
        systemReserve: L.systemReserve,
        teamRemaining: Math.max(0, mailbox.perDay - L.systemReserve - used),
        remaining: Math.max(0, mailbox.perDay - used)
    };
};

// ---------------- Addresses ----------------

const ADDRESS = /^[^\s@<>(),;:"[\]\\]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
/** Names reserved by RFC 2606 and RFC 6761 never receive mail: sending there only wastes the allowance. */
const RESERVED = /(^|\.)(example\.(com|net|org)|example|test|invalid|localhost)$/i;
const isUndeliverable = (address) => RESERVED.test(String(address).split("@").pop() || "");

/** "a@x.in, B <b@y.in>" or an array of strings → lower-cased unique addresses; throws on a bad one. */
const parseAddresses = (value, field) => {
    const parts = (Array.isArray(value) ? value : String(value || "").split(/[,;\n]/))
        .map((s) => String(s || "").trim())
        .filter(Boolean)
        .map((s) => {
            const m = s.match(/<([^<>]+)>\s*$/);
            return (m ? m[1] : s).trim().toLowerCase();
        });
    for (const a of parts) {
        if (a.length > 254 || !ADDRESS.test(a)) throw ApiError.badRequest(`“${a.slice(0, 80)}” is not an email address`, [{ field }]);
    }
    return [...new Set(parts)];
};

// ---------------- Sending ----------------

const transports = new Map();
let transportFactory = (mailbox) => nodemailer.createTransport({
    host: mailbox.smtp.host, port: mailbox.smtp.port, secure: mailbox.smtp.port === 465,
    auth: { user: mailbox.address, pass: mailbox.pass },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000
});
/** Tests swap the SMTP connection for a recorder. */
const setTransportFactory = (factory) => { transportFactory = factory; transports.clear(); };

const transport = (mailbox) => {
    const key = `${mailbox.id}:${crypto.createHash("sha256").update(`${mailbox.smtp.host}:${mailbox.smtp.port}:${mailbox.pass}`).digest("hex")}`;
    if (!transports.has(key)) transports.set(key, transportFactory(mailbox));
    return transports.get(key);
};

const buildRaw = (message) => new Promise((resolve, reject) => {
    const node = new MailComposer(message).compile();
    node.build((error, raw) => (error ? reject(error) : resolve({ raw, messageId: node.messageId() })));
});

const mailError = (status, code, message) => Object.assign(new ApiError(status, code, message), { code });

/**
 * Sends one message from `mailbox` (with its password, see withSecret). kind "system" may use the
 * whole allowance of 24 hours; "team" stops MAIL_SYSTEM_RESERVE short of it.
 * @returns {Promise<{ messageId: string, raw: Buffer }>}
 */
const send = async (mailbox, { kind = "team", purpose = "", actorId = null, to = [], cc = [], bcc = [], subject = "", text = "", html, attachments, inReplyTo, references, replyTo }) => {
    const L = limits();
    const everyone = [...new Set([...to, ...cc, ...bcc])];
    if (!everyone.length) throw ApiError.badRequest("Add at least one recipient", [{ field: "to" }]);
    if (everyone.length > L.maxRecipients) throw ApiError.badRequest(`A message can go to at most ${L.maxRecipients} people (To, Cc and Bcc together).`, [{ field: "to" }]);
    const undeliverable = everyone.filter(isUndeliverable);
    if (undeliverable.length) {
        throw mailError(400, "EMAIL_UNDELIVERABLE", `${undeliverable.slice(0, 3).join(", ")} cannot receive mail (reserved example names).`);
    }
    const db = getDb();
    const id = generateId();
    // Reserve first, then count including this message: two senders at the same moment can only
    // both be refused, never both pass beyond the limit.
    await db.prepare("INSERT INTO mail_log (id, mailbox, kind, purpose, recipients, status, actor_id, created_at) VALUES (?, ?, ?, ?, ?, 'sending', ?, ?)")
        .run(id, mailbox.address, kind === "system" ? "system" : "team", String(purpose).slice(0, 40), everyone.length, actorId, nowIso());
    const used = await usedLast24h(mailbox.address);
    const cap = kind === "system" ? mailbox.perDay : Math.max(0, mailbox.perDay - L.systemReserve);
    if (used > cap) {
        await db.prepare("UPDATE mail_log SET status = 'refused' WHERE id = ?").run(id);
        throw mailError(429, "EMAIL_LIMIT", kind === "system"
            ? "Today's sending limit of this mailbox has been reached. Please try again later."
            : `This mailbox has sent ${used - everyone.length} of its ${cap} team messages in the last 24 hours (the provider allows ${mailbox.perDay}; ${L.systemReserve} are kept for sign-in codes). Try again later or send from another mailbox.`);
    }
    let built;
    try {
        built = await buildRaw({
            from: { name: mailbox.name || mailbox.address, address: mailbox.address },
            to, cc, bcc, subject, text, html, attachments, inReplyTo, references, replyTo
        });
        await transport(mailbox).sendMail({ envelope: { from: mailbox.address, to: everyone }, raw: built.raw });
    } catch (error) {
        const code = String(error.responseCode || error.code || "error").slice(0, 40);
        await db.prepare("UPDATE mail_log SET status = 'failed', error = ? WHERE id = ?").run(code, id);
        // Never log addresses, subjects or the provider's full answer.
        console.error("Mail could not be sent: mailbox=%s code=%s", mailbox.id, code);
        if (error.responseCode === 535 || error.code === "EAUTH") throw mailError(502, "EMAIL_LOGIN_FAILED", "The mail server refused this mailbox's login. Check its password in Mail settings.");
        throw mailError(502, "EMAIL_SEND_FAILED", "The message could not be sent. Please try again in a moment.");
    }
    await db.prepare("UPDATE mail_log SET status = 'sent', message_id = ? WHERE id = ?").run(String(built.messageId || "").slice(0, 300), id);
    return built;
};

/** Checks a login on both servers before a mailbox is saved. Sends nothing. */
const verifyLogin = async (mailbox, imapCheck) => {
    try {
        await transportFactory(mailbox).verify();
    } catch (error) {
        if (error.responseCode === 535 || error.code === "EAUTH") throw ApiError.badRequest("The outgoing mail server refused this address and password.", [{ field: "password" }]);
        throw ApiError.badRequest(`The outgoing mail server ${mailbox.smtp.host}:${mailbox.smtp.port} could not be reached.`, [{ field: "smtpHost" }]);
    }
    await imapCheck(mailbox);
};

/** Mail log rows older than 30 days are not needed for any limit. */
const purgeLog = () => getDb().prepare("DELETE FROM mail_log WHERE created_at < ?").run(new Date(Date.now() - 30 * DAY_MS).toISOString());

module.exports = {
    SYSTEM, limits, imapFor, systemMailbox, mailboxById, allMailboxes, withSecret, seal, unseal,
    canManage, accessFor, usage, usedLast24h, parseAddresses, isUndeliverable, send, verifyLogin, purgeLog,
    setTransportFactory
};
