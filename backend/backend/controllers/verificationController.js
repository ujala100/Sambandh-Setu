/**
 * Verification requests. Members upload documents; the Sambandh Setu team reviews them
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
 */
const { getDb, generateId, nowIso } = require("../db");
const Photos = require("../services/photos");
const Consents = require("../services/consents");
const Retention = require("../services/retention");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

/** Shown on the Verification screen so the member knows what is kept and for how long. */
const retentionInfo = () => ({
    photosDeletedAfterDecision: true,
    photosDeletedAfterDays: Retention.verificationRetentionDays(),
    keptUntilAccountDeletion: ["type of check", "document type", "details you typed", "outcome", "reviewer's note", "dates"]
});

const DOC_TYPES = {
    identity: ["Aadhaar Card", "Passport", "PAN Card", "Driving License", "Voter ID"],
    professional: ["Employment letter", "Company ID card", "Salary slip", "Business / Self-employed proof", "Degree certificate"],
    additional: ["Address proof", "Education certificate", "Other document"]
};

const view = (r) => ({
    id: r.id, type: r.type, docType: r.doc_type, status: r.status, details: H.parseJson(r.details, {}),
    reviewerNote: r.reviewer_note, createdAt: r.created_at, updatedAt: r.updated_at,
    documentPhotosKept: H.parseJson(r.photo_ids, []).length, documentPhotosDeletedAt: r.images_deleted_at || null
});

const getStatus = async (req, res) => {
    // Applies the retention rules first, so the screen never lists photos that should be gone.
    await Retention.purgeVerificationImagesForUser(req.user.id);
    const rows = await getDb().prepare("SELECT * FROM verifications WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
    const latest = {};
    for (const r of rows) if (!latest[r.type]) latest[r.type] = view(r);
    H.ok(res, {
        identity: latest.identity || null, professional: latest.professional || null, additional: latest.additional || null,
        history: rows.map(view), docTypes: DOC_TYPES, retention: retentionInfo()
    });
};

const submit = async (req, res) => {
    const b = req.body || {};
    const type = H.oneOf(b.type, "type", Object.keys(DOC_TYPES));
    const docType = H.oneOf(b.docType, "docType", DOC_TYPES[type]);
    const existing = await getDb().prepare("SELECT id FROM verifications WHERE user_id = ? AND type = ? AND status IN ('in_review', 'verified')").get(req.user.id, type);
    if (existing) throw ApiError.conflict("You already have this verification in review or completed");
    const images = Array.isArray(b.images) ? b.images : [];
    if (!images.length || images.length > 2) throw ApiError.badRequest("Please upload one or two clear photos of the document");
    const details = {};
    for (const k of ["fullName", "dateOfBirth", "idLast4", "address", "organisation", "role"]) {
        if (b.details?.[k] !== undefined) details[k] = H.str(b.details[k], `details.${k}`, { max: 120, optional: true }) || "";
    }
    if (details.idLast4 && !/^\d{4}$/.test(details.idLast4)) throw ApiError.badRequest("Enter only the last 4 digits of the ID number");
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

module.exports = { getStatus, submit, withdraw, DOC_TYPES };
