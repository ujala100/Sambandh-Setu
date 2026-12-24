/**
 * Reading a mailbox over IMAP, one short connection per request (serverless functions cannot keep
 * a connection open). Nothing read here is stored: the console shows it and forgets it.
 *
 * Messages are shown as plain text. HTML mail is converted to text by mailparser, remote images are
 * never loaded, and attachments are only offered as downloads (never displayed inline), so a message
 * cannot run code or tell its sender that it was opened.
 */
const { ImapFlow } = require("imapflow");
const { simpleParser } = require("mailparser");
const { convert } = require("html-to-text");
const ApiError = require("../../utils/ApiError");

const PAGE = 25;
const MAX_OPEN_BYTES = 15 * 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 4 * 1024 * 1024;
const MAX_TEXT = 200000;
const SPECIAL = { inbox: "\\Inbox", sent: "\\Sent", drafts: "\\Drafts", archive: "\\Archive", spam: "\\Junk", trash: "\\Trash" };
const FALLBACK = { "\\Inbox": "INBOX", "\\Sent": "Sent", "\\Drafts": "Drafts", "\\Archive": "Archive", "\\Junk": "Spam", "\\Trash": "Trash" };
const ORDER = ["\\Inbox", "\\Sent", "\\Drafts", "\\Archive", "\\Junk", "\\Trash"];

let clientFactory = (mailbox) => new ImapFlow({
    host: mailbox.imap.host, port: mailbox.imap.port, secure: true,
    auth: { user: mailbox.address, pass: mailbox.pass },
    logger: false, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 25000
});
/** Tests swap the IMAP connection for an in-memory mailbox. */
const setClientFactory = (factory) => { clientFactory = factory; };

const unavailable = (error) => {
    if (error?.authenticationFailed || /AUTHENTICATIONFAILED|Invalid credentials|LOGIN failed/i.test(String(error?.responseText || error?.message || ""))) {
        return new ApiError(502, "MAIL_LOGIN_FAILED", "The mail server refused this mailbox's login. Check its password in Mail settings.");
    }
    return new ApiError(502, "MAIL_UNREACHABLE", "The mail server could not be reached. Please try again in a moment.");
};

const withClient = async (mailbox, fn) => {
    if (!mailbox.imap?.host) throw new ApiError(503, "MAIL_NO_IMAP", "No incoming mail server is set for this mailbox.");
    const client = clientFactory(mailbox);
    try {
        await client.connect();
    } catch (error) {
        console.error("IMAP connection failed: mailbox=%s", mailbox.id);
        throw unavailable(error);
    }
    try {
        return await fn(client);
    } finally {
        try { await client.logout(); } catch { try { client.close(); } catch { /* already closed */ } }
    }
};

const validFolder = (folder) => {
    const f = String(folder || "INBOX");
    if (f.length > 200 || /[\u0000-\u001f\u007f]/.test(f)) throw ApiError.badRequest("Unknown folder", [{ field: "folder" }]);
    return f;
};
const validUid = (uid) => {
    const n = Number.parseInt(uid, 10);
    if (!Number.isInteger(n) || n < 1 || String(n) !== String(uid).trim()) throw ApiError.badRequest("Unknown message", [{ field: "uid" }]);
    return String(n);
};

/** Opens a folder for the duration of fn; a folder that does not exist is a 404. */
const inFolder = async (client, folder, fn) => {
    let lock;
    try {
        lock = await client.getMailboxLock(folder);
    } catch {
        throw ApiError.notFound("This folder does not exist in the mailbox");
    }
    try { return await fn(); } finally { lock.release(); }
};

const specialPath = async (client, use) => {
    const list = await client.list();
    return list.find((f) => f.specialUse === use)?.path || (list.some((f) => f.path === FALLBACK[use]) ? FALLBACK[use] : null);
};

const people = (list) => (Array.isArray(list) ? list : list?.value || []).map((a) => ({ name: a.name || "", address: (a.address || "").toLowerCase() })).filter((a) => a.address || a.name);

const hasAttachments = (node) => {
    if (!node) return false;
    if (node.disposition === "attachment") return true;
    if (node.childNodes?.length) return node.childNodes.some(hasAttachments);
    return Boolean(node.dispositionParameters?.filename || node.parameters?.name) && !/^text\//.test(node.type || "");
};

const summary = (m) => ({
    uid: m.uid,
    subject: m.envelope?.subject || "",
    from: people(m.envelope?.from),
    to: people(m.envelope?.to),
    date: (m.envelope?.date || m.internalDate || null) && new Date(m.envelope?.date || m.internalDate).toISOString(),
    seen: Boolean(m.flags?.has("\\Seen")),
    flagged: Boolean(m.flags?.has("\\Flagged")),
    answered: Boolean(m.flags?.has("\\Answered")),
    size: m.size || 0,
    hasAttachments: hasAttachments(m.bodyStructure)
});
const QUERY = { uid: true, envelope: true, flags: true, internalDate: true, size: true, bodyStructure: true };

/** Folders with their counts, Inbox first, then Sent, Drafts, Archive, Spam, Trash and the rest. */
const folders = (mailbox) => withClient(mailbox, async (client) => {
    const list = await client.list({ statusQuery: { messages: true, unseen: true } });
    const rank = (f) => { const i = ORDER.indexOf(f.specialUse); return i === -1 ? ORDER.length : i; };
    return list
        .filter((f) => !(f.flags && f.flags.has && f.flags.has("\\Noselect")))
        .sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path))
        .map((f) => ({
            path: f.path,
            name: f.specialUse === "\\Inbox" ? "Inbox" : f.specialUse === "\\Junk" ? "Spam" : f.name,
            specialUse: f.specialUse || null,
            messages: f.status?.messages ?? null,
            unseen: f.status?.unseen ?? null
        }));
});

/** Newest first, PAGE at a time; with q, the server's own search over subject, people and text. */
const list = (mailbox, folderName, { page = 1, q = "" } = {}) => withClient(mailbox, (client) => {
    const folder = validFolder(folderName);
    const p = Math.max(1, Math.min(1000, Number.parseInt(page, 10) || 1));
    const query = String(q || "").trim().slice(0, 100);
    return inFolder(client, folder, async () => {
        const items = [];
        let total;
        if (query) {
            const uids = (await client.search({ or: [{ subject: query }, { from: query }, { to: query }, { body: query }] }, { uid: true })) || [];
            uids.sort((a, b) => b - a);
            total = uids.length;
            const slice = uids.slice((p - 1) * PAGE, p * PAGE);
            if (slice.length) for await (const m of client.fetch(slice.join(","), QUERY, { uid: true })) items.push(summary(m));
        } else {
            total = client.mailbox?.exists || 0;
            const hi = total - (p - 1) * PAGE;
            const lo = Math.max(1, hi - PAGE + 1);
            if (hi >= 1) for await (const m of client.fetch(`${lo}:${hi}`, QUERY)) items.push(summary(m));
        }
        items.sort((a, b) => b.uid - a.uid);
        return { folder, items, total, page: p, pageSize: PAGE, totalPages: Math.max(1, Math.ceil(total / PAGE)) };
    });
});

const parse = async (client, uid) => {
    const meta = await client.fetchOne(uid, { uid: true, size: true, flags: true }, { uid: true });
    if (!meta) throw ApiError.notFound("This message is no longer in the folder");
    if (meta.size > MAX_OPEN_BYTES) throw new ApiError(413, "MAIL_TOO_LARGE", "This message is too large to open here. Open it in webmail.");
    const full = await client.fetchOne(uid, { uid: true, source: true }, { uid: true });
    if (!full?.source) throw ApiError.notFound("This message is no longer in the folder");
    const parsed = await simpleParser(full.source, { skipHtmlToText: true, skipImageLinks: true, skipTextToHtml: true, skipTextLinks: true });
    // HTML-only mail: our own conversion, which drops images (tracking pixels) and scripts entirely.
    if (!parsed.text && parsed.html) {
        parsed.text = convert(parsed.html, {
            wordwrap: false,
            selectors: [
                { selector: "img", format: "skip" }, { selector: "script", format: "skip" }, { selector: "style", format: "skip" },
                { selector: "a", options: { hideLinkHrefIfSameAsText: true } }
            ]
        });
    }
    return { meta, parsed };
};

const references = (r) => (Array.isArray(r) ? r : r ? String(r).split(/\s+/) : []).filter(Boolean).slice(-20);

/** One message as text, with its attachments listed. Opening it marks it read. */
const read = (mailbox, folderName, uidValue) => withClient(mailbox, (client) => {
    const folder = validFolder(folderName);
    const uid = validUid(uidValue);
    return inFolder(client, folder, async () => {
        const { meta, parsed } = await parse(client, uid);
        if (!meta.flags?.has("\\Seen")) await client.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
        const text = String(parsed.text || "").replace(/\r\n/g, "\n");
        return {
            uid: Number(uid), folder,
            subject: parsed.subject || "",
            from: people(parsed.from), to: people(parsed.to), cc: people(parsed.cc), replyTo: people(parsed.replyTo),
            date: parsed.date ? parsed.date.toISOString() : null,
            messageId: parsed.messageId || null,
            inReplyTo: parsed.inReplyTo || null,
            references: references(parsed.references),
            text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n\n[The rest of this message is not shown here.]` : text,
            hadHtml: Boolean(parsed.html),
            attachments: (parsed.attachments || []).map((a, index) => ({ index, filename: a.filename || `attachment-${index + 1}`, contentType: a.contentType || "application/octet-stream", size: a.size || 0 })),
            seen: true,
            flagged: Boolean(meta.flags?.has("\\Flagged")),
            answered: Boolean(meta.flags?.has("\\Answered"))
        };
    });
});

/** One attachment's bytes (served as a download only). */
const attachment = (mailbox, folderName, uidValue, indexValue) => withClient(mailbox, (client) => {
    const folder = validFolder(folderName);
    const uid = validUid(uidValue);
    const index = Number.parseInt(indexValue, 10);
    return inFolder(client, folder, async () => {
        const { parsed } = await parse(client, uid);
        const a = Number.isInteger(index) ? (parsed.attachments || [])[index] : null;
        if (!a) throw ApiError.notFound("This attachment is not in the message");
        // Hosting answers at most 4.5 MB per response; larger files are opened in webmail.
        if ((a.content?.length || 0) > MAX_DOWNLOAD_BYTES) throw new ApiError(413, "MAIL_TOO_LARGE", "This file is too large to download here. Open it in webmail.");
        return { filename: a.filename || `attachment-${index + 1}`, content: a.content };
    });
});

const setFlags = (mailbox, folderName, uidValue, { seen, flagged } = {}) => withClient(mailbox, (client) => {
    const folder = validFolder(folderName);
    const uid = validUid(uidValue);
    return inFolder(client, folder, async () => {
        for (const [flag, on] of [["\\Seen", seen], ["\\Flagged", flagged]]) {
            if (on === true) await client.messageFlagsAdd(uid, [flag], { uid: true });
            if (on === false) await client.messageFlagsRemove(uid, [flag], { uid: true });
        }
        return { ok: true };
    });
});

/** Moves a message to Inbox, Archive, Spam or Trash (found by their special use). */
const move = (mailbox, folderName, uidValue, to) => withClient(mailbox, async (client) => {
    const folder = validFolder(folderName);
    const uid = validUid(uidValue);
    if (!["inbox", "archive", "spam", "trash"].includes(to)) throw ApiError.badRequest("Choose Inbox, Archive, Spam or Trash", [{ field: "to" }]);
    const dest = await specialPath(client, SPECIAL[to]);
    if (!dest) throw ApiError.badRequest("This mailbox has no such folder");
    if (dest === folder) return { ok: true, folder: dest };
    await inFolder(client, folder, () => client.messageMove(uid, dest, { uid: true }));
    return { ok: true, folder: dest };
});

/** Deletes for good, only from Trash or Spam (elsewhere a message is moved to Trash first). */
const remove = (mailbox, folderName, uidValue) => withClient(mailbox, async (client) => {
    const folder = validFolder(folderName);
    const uid = validUid(uidValue);
    const trash = await specialPath(client, "\\Trash");
    const spam = await specialPath(client, "\\Junk");
    if (folder !== trash && folder !== spam) throw ApiError.badRequest("Move the message to Trash first; it can be deleted from there.");
    await inFolder(client, folder, () => client.messageDelete(uid, { uid: true }));
    return { ok: true };
});

/** Keeps a copy of a sent message in the mailbox's Sent folder; marks the answered message. */
const afterSend = (mailbox, raw, answered) => withClient(mailbox, async (client) => {
    const sent = await specialPath(client, "\\Sent");
    if (sent) await client.append(sent, raw, ["\\Seen"]);
    if (answered) {
        try {
            await inFolder(client, validFolder(answered.folder), () => client.messageFlagsAdd(validUid(answered.uid), ["\\Answered"], { uid: true }));
        } catch { /* the original may have been moved meanwhile */ }
    }
    return { savedToSent: Boolean(sent) };
});

/** Login check for a new mailbox. */
const verify = (mailbox) => withClient(mailbox, async (client) => {
    await client.list();
}).catch((error) => {
    if (error?.code === "MAIL_LOGIN_FAILED") throw ApiError.badRequest("The incoming mail server refused this address and password.", [{ field: "password" }]);
    if (error instanceof ApiError && error.code === "MAIL_UNREACHABLE") throw ApiError.badRequest(`The incoming mail server ${mailbox.imap.host}:${mailbox.imap.port} could not be reached.`, [{ field: "imapHost" }]);
    throw error;
});

module.exports = { PAGE, folders, list, read, attachment, setFlags, move, remove, afterSend, verify, setClientFactory };
