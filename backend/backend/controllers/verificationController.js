/**
 * Verification requests. Members upload documents; the Sambandh team reviews them
 * (admin endpoint). Nothing is auto-approved: a request stays "in review" until a person decides.
 * Documents are never shown to other members.
 *
 * Retention (services/retention.js): the document photos are deleted as soon as a reviewer records
 * a decision, and in any case VERIFICATION_RETENTION_DAYS (default 30) after upload; a request still
 * waiting then becomes "expired" and can be submitted again. What is kept: the type of check, the
 * document type, the details the member typed (name, date of birth, last 4 digits of the ID
 * number, organisation, role), the outcome, the reviewer's note and the dates, until the account
 * is deleted. Submitting needs the member's explicit consent (`consent: true`), which is recorded
 * with its time and the version of the wording (services/consents.js).
 *
 * Aadhaar (owner decision, 25 Dec 2026): no DigiLocker and no Aadhaar API. A copy is accepted only as
 * UIDAI's masked Aadhaar, which shows just the last 4 digits; the member confirms that before
 * submitting, the reviewer sends back any copy with the full number, and only the last 4 digits the
 * member types are kept. Any other bona fide document is accepted instead.
 *
 * Work email: the member receives a 6-digit code at an address their employer or college gave them.
 * Confirming it shows that they read mail at that domain, nothing more; no person reviews it. Kept:
 * the domain, a masked copy of the address and the dates, for a year, then the member confirms again.
 */
const { getDb, generateId, nowIso } = require("../db");
const Photos = require("../services/photos");
const Consents = require("../services/consents");
const Retention = require("../services/retention");
const { issueOtp, consumeOtp } = require("../services/otpService");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

/** Shown on the Verification screen so the member knows what is kept and for how long. */
const retentionInfo = () => ({
    photosDeletedAfterDecision: true,
    photosDeletedAfterDays: Retention.verificationRetentionDays(),
    keptUntilAccountDeletion: ["type of check", "document type", "details you typed", "outcome", "reviewer's note", "dates"]
});

const AADHAAR_MASKED = "Aadhaar (masked copy)";

const DOC_TYPES = {
    identity: ["Passport", "PAN Card", "Driving License", "Voter ID", AADHAAR_MASKED, "Other government photo ID"],
    professional: ["Employment letter", "Company ID card", "Salary slip", "Business / Self-employed proof", "Degree certificate", "Professional licence or registration"],
    additional: ["Address proof", "Education certificate", "Other document"]
};

const DAY_MS = 24 * 60 * 60 * 1000;
const WORK_EMAIL_VALID_DAYS = 365;

/**
 * Mail services anyone can sign up to, and throwaway inboxes: an address there says nothing about
 * where someone works or studies. Subdomains count too (mail.yahoo.com).
 */
const PERSONAL_MAIL = new Set([
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "ymail.com", "rocketmail.com",
    "outlook.com", "outlook.in", "hotmail.com", "hotmail.co.in", "live.com", "live.in", "msn.com",
    "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me",
    "zoho.com", "zohomail.com", "zohomail.in", "rediffmail.com", "rediff.com", "gmx.com", "gmx.net", "mail.com",
    "yandex.com", "yandex.ru", "tutanota.com", "tuta.io", "tutamail.com", "fastmail.com", "hey.com", "duck.com",
    "mail.ru", "qq.com", "163.com", "126.com", "sina.com", "naver.com", "inbox.com",
    "mailinator.com", "yopmail.com", "guerrillamail.com", "sharklasers.com", "10minutemail.com", "temp-mail.org",
    "tempmail.com", "trashmail.com", "getnada.com", "maildrop.cc", "dispostable.com"
]);
const personalDomain = (domain) => PERSONAL_MAIL.has(domain) || [...PERSONAL_MAIL].some((d) => domain.endsWith(`.${d}`));

/** s•••••@example.com: enough for the member to recognise it, not enough to write to. */
const maskEmail = (address) => {
    const [local, domain] = String(address).split("@");
    return `${local.slice(0, 1)}${"•".repeat(Math.min(6, Math.max(3, local.length - 1)))}@${domain}`;
};

/** A confirmed work email counts for a year; after that it shows as expired until confirmed again. */
const statusOf = (r, details) => (r.type === "work_email" && r.status === "verified" && details.validUntil && Date.parse(details.validUntil) <= Date.now()
    ? "expired" : r.status);

const view = (r) => {
    const details = H.parseJson(r.details, {});
    return {
        id: r.id, type: r.type, docType: r.doc_type, status: statusOf(r, details), details,
        reviewerNote: r.reviewer_note, createdAt: r.created_at, updatedAt: r.updated_at,
        documentPhotosKept: H.parseJson(r.photo_ids, []).length, documentPhotosDeletedAt: r.images_deleted_at || null
    };
};

const getStatus = async (req, res) => {
    // Applies the retention rules first, so the screen never lists photos that should be gone.
    await Retention.purgeVerificationImagesForUser(req.user.id);
    const rows = await getDb().prepare("SELECT * FROM verifications WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
    const latest = {};
    for (const r of rows) if (!latest[r.type]) latest[r.type] = view(r);
    H.ok(res, {
        identity: latest.identity || null, professional: latest.professional || null, additional: latest.additional || null,
        workEmail: latest.work_email || null,
        history: rows.map(view), docTypes: DOC_TYPES, retention: retentionInfo(), workEmailValidDays: WORK_EMAIL_VALID_DAYS
    });
};

const submit = async (req, res) => {
    const b = req.body || {};
    const type = H.oneOf(b.type, "type", Object.keys(DOC_TYPES));
    if (type === "identity" && b.docType === "Aadhaar Card") {
        throw new ApiError(400, "AADHAAR_MASKED_ONLY", "We accept Aadhaar only as a masked copy, which shows just the last 4 digits of the number. Download one from myAadhaar, or choose another document.", [{ field: "docType" }]);
    }
    const docType = H.oneOf(b.docType, "docType", DOC_TYPES[type]);
    if (docType === AADHAAR_MASKED && b.maskedAadhaar !== true) {
        throw new ApiError(400, "AADHAAR_MASKED_ONLY", "Please confirm that your copy shows only the last 4 digits of the Aadhaar number. We do not accept a copy with the full number.", [{ field: "maskedAadhaar" }]);
    }
    const existing = await getDb().prepare("SELECT id FROM verifications WHERE user_id = ? AND type = ? AND status IN ('in_review', 'verified')").get(req.user.id, type);
    if (existing) throw ApiError.conflict("You already have this verification in review or completed");
    const images = Array.isArray(b.images) ? b.images : [];
    if (!images.length || images.length > 2) throw ApiError.badRequest("Please upload one or two clear photos of the document");
    const details = {};
    for (const k of ["fullName", "dateOfBirth", "idLast4", "address", "organisation", "role"]) {
        if (b.details?.[k] !== undefined) details[k] = H.str(b.details[k], `details.${k}`, { max: 120, optional: true }) || "";
    }
    if (details.idLast4 && !/^\d{4}$/.test(details.idLast4)) throw ApiError.badRequest("Enter only the last 4 digits of the ID number");
    if (docType === AADHAAR_MASKED) details.maskedConfirmed = true;
    if (b.consent !== true) {
        throw new ApiError(400, "CONSENT_REQUIRED", "Please confirm that our team may review these documents. Their photos are deleted after the decision.", [{ field: "consent" }]);
    }
    const photoIds = [];
    for (const img of images) photoIds.push(await Photos.savePhoto(req.user.id, "verification", img));
    const id = generateId();
    const now = nowIso();
    await getDb().prepare(`INSERT INTO verifications (id, user_id, type, doc_type, status, details, photo_ids, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'in_review', ?, ?, ?, ?)`).run(id, req.user.id, type, docType, JSON.stringify(details), JSON.stringify(photoIds), now, now);
    await Consents.record(req.user.id, "verification_review", { refId: id, details: { type, docType, photosDeletedAfterDays: Retention.verificationRetentionDays() } });
    H.ok(res, { ...view(await getDb().prepare("SELECT * FROM verifications WHERE id = ?").get(id)), retention: retentionInfo() }, 201);
};

/** A request that "needs action" can be withdrawn so the member can try again. */
const withdraw = async (req, res) => {
    const r = await getDb().prepare("SELECT * FROM verifications WHERE id = ? AND user_id = ?").get(H.id(req.params.id), req.user.id);
    if (!r || r.status === "verified") throw ApiError.notFound("Verification not found");
    for (const pid of H.parseJson(r.photo_ids, [])) await Photos.deletePhoto(req.user.id, pid);
    await getDb().prepare("DELETE FROM verifications WHERE id = ?").run(r.id);
    H.ok(res, { withdrawn: true });
};

// ---------------- Work email ----------------

const currentWorkEmail = async (userId) => getDb().prepare("SELECT * FROM verifications WHERE user_id = ? AND type = 'work_email' ORDER BY created_at DESC LIMIT 1").get(String(userId));

/** POST /verification/work-email { email, consent }: sends a 6-digit code to the work address. */
const startWorkEmail = async (req, res) => {
    const address = H.email(req.body?.email);
    const domain = address.split("@")[1];
    if (personalDomain(domain)) {
        throw new ApiError(400, "PERSONAL_EMAIL", "This is a personal email service. Use the address your employer or college gave you.", [{ field: "email" }]);
    }
    if (req.body?.consent !== true) {
        throw new ApiError(400, "CONSENT_REQUIRED", "Please confirm that we may send a code to this address.", [{ field: "consent" }]);
    }
    const current = await currentWorkEmail(req.user.id);
    if (current && view(current).status === "verified") {
        throw ApiError.conflict("Your work email is already confirmed. Remove it first to confirm a different one.");
    }
    const sent = await issueOtp({ subject: req.user.id, purpose: "work_email", target: address });
    await Consents.record(req.user.id, "work_email_check", { details: { domain } });
    H.ok(res, { ...sent, sentTo: maskEmail(address) });
};

/** POST /verification/work-email/confirm { code }: records the confirmed domain. */
const confirmWorkEmail = async (req, res) => {
    const row = await consumeOtp({ subject: req.user.id, purpose: "work_email", code: String(req.body?.code || "") });
    const address = String(row.target || "").toLowerCase();
    const db = getDb();
    const now = nowIso();
    const details = {
        domain: address.split("@")[1] || "", maskedEmail: maskEmail(address), confirmedBy: "email_code",
        validUntil: new Date(Date.now() + WORK_EMAIL_VALID_DAYS * DAY_MS).toISOString()
    };
    const id = generateId();
    await db.prepare("DELETE FROM verifications WHERE user_id = ? AND type = 'work_email'").run(req.user.id);
    await db.prepare(`INSERT INTO verifications (id, user_id, type, doc_type, status, details, photo_ids, created_at, updated_at)
        VALUES (?, ?, 'work_email', 'Work email', 'verified', ?, '[]', ?, ?)`).run(id, req.user.id, JSON.stringify(details), now, now);
    H.ok(res, view(await db.prepare("SELECT * FROM verifications WHERE id = ?").get(id)));
};

/**
 * DELETE /verification/work-email: the member removes the confirmation (and its masked address) and any
 * code still waiting to be entered. The consent log records that they withdrew, as it recorded the
 * check they agreed to; nothing is recorded when there was nothing to remove.
 */
const removeWorkEmail = async (req, res) => {
    await getDb().transaction(async (tx) => {
        const confirmation = await tx.prepare("DELETE FROM verifications WHERE user_id = ? AND type = 'work_email'").run(req.user.id);
        const code = await tx.prepare("DELETE FROM otps WHERE subject = ? AND purpose = 'work_email'").run(req.user.id);
        if (Number(confirmation?.changes) || Number(code?.changes)) {
            await Consents.record(req.user.id, "work_email_check", { granted: false, details: { action: "remove" }, db: tx });
        }
    });
    H.ok(res, { removed: true });
};

/** Whether a member has a work email confirmed within the last year (shown on their profile). */
const workEmailConfirmed = async (userId) => {
    const r = await currentWorkEmail(userId);
    return Boolean(r && view(r).status === "verified");
};

module.exports = { getStatus, submit, withdraw, startWorkEmail, confirmWorkEmail, removeWorkEmail, workEmailConfirmed, personalDomain, maskEmail, DOC_TYPES, AADHAAR_MASKED, WORK_EMAIL_VALID_DAYS };
