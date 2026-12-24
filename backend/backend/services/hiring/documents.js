/**
 * Candidate documents (CV, cover letter, portfolio).
 *
 * Files are stored in the database next to the application, never in a public folder. Only PDF and
 * Word (.docx) files are accepted, checked by their content rather than their name, and files with
 * scripts, macros or remote templates are refused. This is not an antivirus: set FILE_SCAN_URL to
 * add a scanner (see docs/CAREERS.md); until then staff see that a file has not been scanned.
 *
 * Downloads use a link that works for two minutes and names the person it was made for, because a
 * browser or phone cannot send the session header when it opens a file.
 */
const crypto = require("crypto");
const zlib = require("zlib");
const { getDb, generateId, nowIso } = require("../../db");
const { jwtSecret } = require("../../middleware/requireAuth");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");

const MAX_BYTES = 2.5 * 1024 * 1024;
const LINK_SECONDS = 120;
const KINDS = ["cv", "cover_letter", "portfolio"];
const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const refuse = (message) => new ApiError(400, "FILE_REFUSED", message, [{ field: "file" }]);

/** Entry names, and the text of small entries that match `want`, from a zip's central directory. */
const readZip = (buf, want) => {
    let end = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
    if (end < 0) return null;
    const total = buf.readUInt16LE(end + 10);
    let at = buf.readUInt32LE(end + 16);
    const names = [];
    const texts = [];
    for (let n = 0; n < total && n < 2000; n++) {
        if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) return null;
        const method = buf.readUInt16LE(at + 10);
        const size = buf.readUInt32LE(at + 20);
        const nameLength = buf.readUInt16LE(at + 28);
        const offset = buf.readUInt32LE(at + 42);
        const name = buf.toString("utf8", at + 46, at + 46 + nameLength);
        names.push(name);
        if (want.test(name) && offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
            const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
            const raw = buf.subarray(start, start + size);
            texts.push(method === 0 ? raw.toString("utf8") : zlib.inflateRawSync(raw, { maxOutputLength: 512 * 1024 }).toString("utf8"));
        }
        at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    }
    return { names, texts };
};

/** Returns the real type of the file, or throws with a reason the candidate can act on. */
const inspect = (buf) => {
    if (buf.length < 100) throw refuse("This file is empty. Please choose another one.");
    if (buf.length > MAX_BYTES) throw refuse("This file is too large. Please choose one under 2.5 MB.");
    if (buf.subarray(0, 5).toString("latin1") === "%PDF-") {
        // Names inside a PDF can be written with #xx codes, so decode them before looking.
        const text = buf.toString("latin1").replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
        if (/\/Encrypt\b/.test(text)) throw refuse("This PDF is password protected. Please upload a version without a password.");
        if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)\b/.test(text)) throw refuse("This PDF contains scripts or attachments. Please export a plain PDF and try again.");
        return PDF;
    }
    if (buf.readUInt32LE(0) === 0x04034b50) {
        let zip;
        try { zip = readZip(buf, /\.rels$/); } catch { zip = null; }
        if (!zip || !zip.names.includes("word/document.xml")) throw refuse("Please upload a PDF or Word (.docx) file.");
        if (zip.names.some((n) => /vbaProject\.bin$|\.(exe|js|vbs|bat|dll)$/i.test(n))) throw refuse("This Word file contains macros. Please save it as a plain .docx or PDF.");
        if (zip.texts.some((t) => /(attachedTemplate|oleObject|subDocument|frame)"[^>]*TargetMode="External"|TargetMode="External"[^>]*(attachedTemplate|oleObject|subDocument|frame)"/i.test(t))) throw refuse("This Word file loads content from another website. Please upload a PDF instead.");
        return DOCX;
    }
    throw refuse("Please upload a PDF or Word (.docx) file.");
};

/** Optional external scanner. When it is configured and cannot answer, the upload is refused. */
const scan = async (buf) => {
    const url = process.env.FILE_SCAN_URL;
    if (!url) return "not_scanned";
    let result;
    try {
        const res = await fetch(url, {
            method: "POST", body: buf, signal: AbortSignal.timeout(20000),
            headers: { "content-type": "application/octet-stream", ...(process.env.FILE_SCAN_TOKEN ? { authorization: `Bearer ${process.env.FILE_SCAN_TOKEN}` } : {}) }
        });
        if (!res.ok) throw new Error(`status ${res.status}`);
        result = await res.json();
    } catch (error) {
        console.error("File scan failed: %s", error.message);
        throw new ApiError(503, "SCAN_UNAVAILABLE", "We could not check this file right now. Please try again in a few minutes.");
    }
    if (result?.clean !== true) throw refuse("This file did not pass our safety check. Please upload a different one.");
    return "clean";
};

const cleanName = (name, mime) => {
    const ext = mime === PDF ? ".pdf" : ".docx";
    const base = String(name || "").split(/[\\/]/).pop().normalize("NFKC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069"<>|:*?]/g, "").replace(/\.(pdf|docx?)$/i, "").trim().slice(0, 100);
    return `${base || "document"}${ext}`;
};

const view = (d) => ({ id: d.id, kind: d.kind, filename: d.filename, type: d.mime === PDF ? "PDF" : "Word", sizeBytes: Number(d.size_bytes), scanned: d.scan === "clean", createdAt: d.created_at });

/** Saves a file for a draft application: one of each kind, so a new CV replaces the old one. */
const saveDocument = async ({ candidateId, applicationId, kind, filename, base64 }) => {
    H.oneOf(kind, "kind", KINDS);
    if (typeof base64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length > MAX_BYTES * 1.4) throw refuse(typeof base64 === "string" && base64.length > MAX_BYTES * 1.4 ? "This file is too large. Please choose one under 2.5 MB." : "The file could not be read. Please choose it again.");
    const buf = Buffer.from(base64, "base64");
    const mime = inspect(buf);
    const scanned = await scan(buf);
    const id = generateId();
    await getDb().transaction(async (tx) => {
        await tx.prepare("DELETE FROM candidate_documents WHERE application_id = ? AND kind = ?").run(applicationId, kind);
        await tx.prepare(`INSERT INTO candidate_documents (id, candidate_id, application_id, kind, filename, mime, size_bytes, sha256, data, scan, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, candidateId, applicationId, kind, cleanName(filename, mime), mime, buf.length, crypto.createHash("sha256").update(buf).digest("hex"), base64, scanned, nowIso());
    });
    return listDocuments(applicationId);
};

const listDocuments = async (applicationId) => (await getDb()
    .prepare("SELECT id, kind, filename, mime, size_bytes, scan, created_at FROM candidate_documents WHERE application_id = ? ORDER BY created_at").all(applicationId)).map(view);

const sign = (parts) => crypto.createHmac("sha256", jwtSecret()).update(`careers-file:${parts.join(":")}`).digest("hex");

/** Link for one person ('staff' or 'candidate') to one file, valid for two minutes. */
const downloadLink = (documentId, audience, viewerId) => {
    const exp = Math.floor(Date.now() / 1000) + LINK_SECONDS;
    return `/api/careers/files/${documentId}?for=${audience}&by=${viewerId}&exp=${exp}&sig=${sign([documentId, audience, viewerId, exp])}`;
};

/** GET /careers/files/:id */
const serve = async (req, res) => {
    const gone = () => new ApiError(404, "LINK_EXPIRED", "This link has expired. Go back and open the file again.");
    const { id } = req.params;
    const audience = String(req.query.for || "");
    const by = String(req.query.by || "");
    const exp = Number(req.query.exp);
    const sig = String(req.query.sig || "");
    if (!/^[0-9a-f]{24}$/.test(id) || !["staff", "candidate"].includes(audience) || !Number.isInteger(exp) || exp < Date.now() / 1000 || !/^[0-9a-f]{64}$/.test(sig)) throw gone();
    if (!crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(sign([id, audience, by, exp]), "hex"))) throw gone();
    const db = getDb();
    const doc = await db.prepare("SELECT candidate_id, filename, mime, data FROM candidate_documents WHERE id = ?").get(id);
    if (!doc) throw gone();
    // The link stops working if the person lost access in the meantime.
    const allowed = audience === "staff"
        ? await db.prepare("SELECT 1 AS x FROM hiring_members WHERE id = ? AND status = 'active'").get(by)
        : doc.candidate_id === by;
    if (!allowed) throw gone();
    res.set("Content-Type", doc.mime);
    res.set("Content-Disposition", `attachment; filename="${doc.filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(doc.filename)}`);
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Security-Policy", "default-src 'none'; sandbox");
    res.send(Buffer.from(doc.data, "base64"));
};

module.exports = { MAX_BYTES, KINDS, inspect, saveDocument, listDocuments, downloadLink, serve };
