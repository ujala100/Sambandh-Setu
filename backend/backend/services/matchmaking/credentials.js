/**
 * Verified credentials for specialised matchmaking (owner directive of 30 Dec 2026, section 4).
 *
 * A member asks for one or more dimensions to be verified (an application): what they say for each
 * (claims), and photos of the documents that show it, with their consent. A reviewer decides each
 * dimension: verified, with the band or kind the evidence supports and how long it stays valid, or not
 * verified, with the reason the member reads; or asks for more information. Nothing is verified
 * automatically and nothing is inferred: not from photos, names, devices, location, conversations or
 * anything else (section 4). Uncertain professional, financial or heritage claims stay with a person.
 *
 * What is kept: the verified band or kind, the method, the dates, the reason, what kind of evidence was
 * looked at and the reviewer's note (staff only). The document photos are deleted when the application is
 * decided, withdrawn, or left undecided for the verification retention period (services/retention.js).
 *
 * Expiry, renewal, revocation, correction, manual review and appeals:
 * - a credential counts until expires_at; services/matchmaking/checks.js marks it expired the next day
 *   and the member can apply again (renewal) from 60 days before;
 * - a reviewer can revoke a credential (with a reason) or correct its value; both are decisions the
 *   member can ask to have reviewed (services/matchmaking/decisions.js).
 *
 * Earlier verification counts where it shows the same thing: identity verified in Settings >
 * Verification (or an equivalent verification recorded by staff) is the identity dimension, and a work
 * email confirmed in the last year is an organisation confirmed by email. Nothing else is carried over.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { parseJson } = require("../../utils/helpers");
const Photos = require("../photos");
const Consents = require("../consents");
const Retention = require("../retention");
const Decisions = require("./decisions");
const Policy = require("./policy");
const C = require("./catalogue");

const DAY = 86400000;
const RENEW_DAYS = 60;
const MAX_IMAGES = 6;

/** Every field a member may describe or a reviewer may record, with how it is checked. */
const FIELDS = {
    fullName: { type: "text", max: 120 },
    dateOfBirth: { type: "date" },
    profession: { type: "choice" },
    title: { type: "text", max: 120 },
    organisation: { type: "text", max: 160 },
    experience: { type: "band" },
    organisationType: { type: "choice" },
    website: { type: "text", max: 200 },
    designation: { type: "choice" },
    ownershipRole: { type: "choice" },
    shareBand: { type: "band" },
    familyBusiness: { type: "bool" },
    employeesBand: { type: "band" },
    turnoverBand: { type: "band" },
    valuationBand: { type: "band" },
    profitBand: { type: "band" },
    geography: { type: "band" },
    listed: { type: "bool" },
    operatingSince: { type: "year" },
    industry: { type: "choice" },
    legalStructure: { type: "choice" },
    basis: { type: "choice" },
    band: { type: "band" },
    publicKind: { type: "choice" },
    publicName: { type: "text", max: 120 },
    reach: { type: "choice" },
    references: { type: "text", max: 600 },
    family: { type: "text", max: 120 },
    heritageKind: { type: "choice" }
};

/** What a verified credential keeps for each dimension (staff choose these from the evidence). */
const VALUE_FIELDS = {
    identity: [],
    profession: ["profession", "experience"],
    organisation: ["organisationType", "organisation"],
    designation: ["designation", "organisation"],
    business_ownership: ["ownershipRole", "shareBand", "familyBusiness"],
    business_scale: ["employeesBand", "turnoverBand", "geography", "listed", "industry", "valuationBand", "profitBand"],
    financial_eligibility: ["basis", "band"],
    public_identity: ["publicKind", "reach"],
    heritage: ["heritageKind", "family"]
};

const checkField = (field, value, path) => {
    const spec = FIELDS[field];
    const bad = (msg) => { throw ApiError.badRequest(msg, [{ field: path }]); };
    if (!spec) bad(`Unknown field: ${field}`);
    if (value === undefined || value === null || value === "") return undefined;
    switch (spec.type) {
        case "text": {
            const s = String(value).trim();
            if (s.length > spec.max) bad(`${field} is at most ${spec.max} characters`);
            return s || undefined;
        }
        case "date": {
            const s = String(value);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) bad(`${field} is a date written YYYY-MM-DD`);
            return s;
        }
        case "choice": if (!C.choiceKeys(field).includes(value)) bad(`${field} must be one of: ${C.choiceKeys(field).join(", ")}`); return value;
        case "band": if (C.bandIndex(field, value) < 0) bad(`${field} must be one of: ${(C.BANDS[field] || []).map((b) => b.key).join(", ")}`); return value;
        case "bool": if (typeof value !== "boolean") bad(`${field} is true or false`); return value;
        case "year": {
            const n = Number(value);
            if (!Number.isInteger(n) || n < 1800 || n > new Date().getUTCFullYear()) bad(`${field} is a year`);
            return n;
        }
        default: return bad(`Unknown field: ${field}`);
    }
};

/** The fields of one dimension's claim (what the member says), checked; unknown fields are refused. */
const checkClaim = (dimension, claim = {}, path = `claims.${dimension}`) => {
    const d = C.dimensionOf(dimension);
    if (!claim || typeof claim !== "object" || Array.isArray(claim)) throw ApiError.badRequest("Each claim is an object", [{ field: path }]);
    const out = {};
    for (const [k, v] of Object.entries(claim)) {
        if (!d.claim.includes(k)) throw ApiError.badRequest(`${k} is not asked for ${d.label.toLowerCase()}`, [{ field: `${path}.${k}` }]);
        const checked = checkField(k, v, `${path}.${k}`);
        if (checked !== undefined) out[k] = checked;
    }
    return out;
};

/** The verified value a reviewer records: only the dimension's value fields. */
const checkValue = (dimension, value = {}) => {
    const out = {};
    for (const [k, v] of Object.entries(value || {})) {
        if (!VALUE_FIELDS[dimension].includes(k)) throw ApiError.badRequest(`${k} is not kept for ${dimension}`, [{ field: `value.${k}` }]);
        const checked = checkField(k, v, `value.${k}`);
        if (checked !== undefined) out[k] = checked;
    }
    return out;
};

// ---------------- Reading ----------------

const isLive = (row, now) => row.status === "verified" && (!row.expires_at || Date.parse(row.expires_at) > now);

/**
 * The credentials that count now, by dimension: { value, method, expiresAt, source, id }.
 * Includes identity verified in Settings > Verification (within the membership policy's validity) or
 * by an equivalent verification, and a work email confirmed in the last year (organisation, by email).
 */
const activeFor = async (userId, { now = Date.now(), db = getDb() } = {}) => {
    const out = new Map();
    const rows = await db.prepare("SELECT * FROM matchmaking_credentials WHERE user_id = ? AND status = 'verified' ORDER BY verified_at DESC").all(String(userId));
    for (const r of rows) {
        if (!isLive(r, now) || out.has(r.dimension)) continue;
        out.set(r.dimension, { id: r.id, value: parseJson(r.value, {}), method: r.method, expiresAt: r.expires_at, verifiedAt: r.verified_at, source: "matchmaking" });
    }
    if (!out.has("identity")) {
        const validity = await identityValidityDays(db);
        const doc = await db.prepare("SELECT id, updated_at FROM verifications WHERE user_id = ? AND type = 'identity' AND status = 'verified' ORDER BY updated_at DESC LIMIT 1").get(String(userId));
        const until = doc ? new Date(Date.parse(doc.updated_at) + validity * DAY).toISOString() : null;
        if (doc && Date.parse(until) > now) out.set("identity", { id: doc.id, value: {}, method: "identity_review", expiresAt: until, verifiedAt: doc.updated_at, source: "verification" });
        else {
            const grant = await db.prepare(`SELECT id, expires_at, created_at FROM membership_grants WHERE user_id = ? AND action_group = 'identity' AND revoked_at IS NULL
                ORDER BY created_at DESC LIMIT 1`).get(String(userId));
            if (grant && (!grant.expires_at || Date.parse(grant.expires_at) > now)) out.set("identity", { id: grant.id, value: {}, method: "equivalent", expiresAt: grant.expires_at, verifiedAt: grant.created_at, source: "grant" });
        }
    }
    if (!out.has("organisation")) {
        const w = await db.prepare("SELECT id, details, updated_at FROM verifications WHERE user_id = ? AND type = 'work_email' AND status = 'verified' ORDER BY updated_at DESC LIMIT 1").get(String(userId));
        const details = parseJson(w?.details, {});
        if (w && details.validUntil && Date.parse(details.validUntil) > now) {
            out.set("organisation", { id: w.id, value: { via: "work_email" }, method: "work_email", expiresAt: details.validUntil, verifiedAt: w.updated_at, source: "work_email" });
        }
    }
    return out;
};

const identityValidityDays = async (db) => {
    const row = await db.prepare("SELECT value FROM app_config WHERE key = 'membership.policy'").get();
    const days = Number(parseJson(row?.value, {})?.validityDays?.identity);
    return Number.isInteger(days) && days >= 30 ? days : 365;
};

/** What a member sees of their credentials: the dimension, the verified value in words and the dates. */
const describeValue = (dimension, value = {}) => {
    const parts = [];
    for (const k of VALUE_FIELDS[dimension] || []) {
        const v = value[k];
        if (v === undefined || v === null || v === "") continue;
        if (k === "organisation" || k === "family") continue; // shown to the member as they wrote it, below
        if (FIELDS[k].type === "band") {
            // Financial bands are described to the member in the programme's own words, never as an amount.
            parts.push(k === "band" ? C.bandLabel("band", v) : C.bandLabel(k, v));
        } else if (FIELDS[k].type === "choice") parts.push(C.choiceLabel(k, v));
        else if (FIELDS[k].type === "bool") { if (k === "familyBusiness" && v) parts.push("Family business"); if (k === "listed" && v) parts.push("Listed company"); }
    }
    if (value.via === "work_email") parts.push("Confirmed by a work email");
    return parts.filter(Boolean).join(" · ");
};

const memberCredential = (r, now = Date.now()) => {
    const value = parseJson(r.value, {});
    const status = r.status === "verified" && r.expires_at && Date.parse(r.expires_at) <= now ? "expired" : r.status;
    return {
        id: r.id, dimension: r.dimension, label: C.dimensionOf(r.dimension)?.label || r.dimension, status,
        summary: describeValue(r.dimension, value), reason: r.reason, verifiedAt: r.verified_at, expiresAt: r.expires_at, revokedAt: r.revoked_at,
        renewable: status === "expired" || (status === "verified" && r.expires_at && Date.parse(r.expires_at) - now <= RENEW_DAYS * DAY)
    };
};

const forMember = async (userId) => {
    const now = Date.now();
    const rows = await getDb().prepare(`SELECT * FROM matchmaking_credentials WHERE user_id = ? AND status <> 'superseded' ORDER BY created_at DESC`).all(String(userId));
    const latest = new Map();
    for (const r of rows) if (!latest.has(r.dimension)) latest.set(r.dimension, memberCredential(r, now));
    const active = await activeFor(userId, { now });
    // Identity and a work email verified elsewhere, shown so the member knows they count.
    for (const [dim, a] of active) {
        if (a.source !== "matchmaking" && !latest.has(dim)) {
            latest.set(dim, { id: a.id, dimension: dim, label: C.dimensionOf(dim).label, status: "verified", summary: a.source === "work_email" ? "Confirmed by a work email" : "Verified in Settings > Verification", reason: "", verifiedAt: a.verifiedAt, expiresAt: a.expiresAt, revokedAt: null, renewable: false, elsewhere: true });
        }
    }
    return [...latest.values()];
};

// ---------------- Applications ----------------

const appView = (a, { staff = false } = {}) => {
    const evidence = parseJson(a.evidence, []);
    const base = {
        id: a.id, communityKey: a.community_key, dimensions: parseJson(a.dimensions, []), status: a.status, message: a.message,
        confidential: Boolean(Number(a.confidential)), documents: evidence.filter((e) => e.photoId).length,
        documentTypes: evidence.map((e) => e.docType), photosDeletedAt: a.images_deleted_at,
        createdAt: a.created_at, updatedAt: a.updated_at, decidedAt: a.decided_at
    };
    return staff ? { ...base, userId: a.user_id, claims: parseJson(a.claims, {}), assignedTo: a.assigned_to, decidedBy: a.decided_by } : { ...base, claims: parseJson(a.claims, {}) };
};

const deletePhotos = async (a, db = getDb()) => {
    const evidence = parseJson(a.evidence, []);
    for (const e of evidence) if (e.photoId) await db.prepare("DELETE FROM photos WHERE id = ? AND user_id = ?").run(e.photoId, a.user_id);
    const kept = evidence.map((e) => ({ docType: e.docType }));
    await db.prepare("UPDATE matchmaking_applications SET evidence = ?, images_deleted_at = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(kept), nowIso(), nowIso(), a.id);
};

const evidenceTypes = (dims) => [...new Set(dims.flatMap((d) => C.dimensionOf(d).evidence)), "Other document"];

/**
 * A member asks for dimensions to be verified. Body: { communityKey?, dimensions: [...], claims: {dim:
 * {...}}, evidence: [{ docType, image }], consent: true, confidential? }. One application in review at a
 * time per dimension; identity is not asked again while it counts.
 */
const submit = async (user, body = {}, { communityAllowed } = {}) => {
    const db = getDb();
    const dims = [...new Set(Array.isArray(body.dimensions) ? body.dimensions : [])];
    if (!dims.length || dims.some((d) => !C.DIMENSION_KEYS.includes(d))) throw ApiError.badRequest(`dimensions is a list of: ${C.DIMENSION_KEYS.join(", ")}`, [{ field: "dimensions" }]);
    const active = await activeFor(user.id);
    const wanted = dims.filter((d) => !(d === "identity" && active.has("identity")));
    if (!wanted.length) throw ApiError.badRequest("These are already verified");
    const claims = {};
    for (const d of wanted) claims[d] = checkClaim(d, body.claims?.[d] || {});
    const open = await db.prepare("SELECT dimensions FROM matchmaking_applications WHERE user_id = ? AND status IN ('in_review', 'needs_info')").all(user.id);
    const busy = new Set(open.flatMap((a) => parseJson(a.dimensions, [])));
    const clash = wanted.filter((d) => busy.has(d));
    if (clash.length) throw ApiError.conflict(`You already have ${clash.map((d) => C.dimensionOf(d).label.toLowerCase()).join(" and ")} in review`);
    const images = Array.isArray(body.evidence) ? body.evidence : [];
    if (!images.length || images.length > MAX_IMAGES) throw ApiError.badRequest(`Add 1 to ${MAX_IMAGES} photos of the documents`, [{ field: "evidence" }]);
    const allowedTypes = evidenceTypes(wanted);
    for (const [i, e] of images.entries()) {
        if (!allowedTypes.includes(e?.docType)) throw ApiError.badRequest(`Choose what each document is: ${allowedTypes.join("; ")}`, [{ field: `evidence.${i}.docType` }]);
    }
    if (body.consent !== true) throw new ApiError(400, "CONSENT_REQUIRED", "Please confirm that our reviewers may check these details and documents. The documents are deleted after the decision.", [{ field: "consent" }]);
    let communityKey = null;
    if (body.communityKey !== undefined && body.communityKey !== null && body.communityKey !== "") {
        communityKey = String(body.communityKey);
        if (!communityAllowed || !(await communityAllowed(communityKey))) throw ApiError.notFound("Community not found");
    }
    const evidence = [];
    for (const e of images) evidence.push({ docType: e.docType, photoId: await Photos.savePhoto(user.id, "verification", e.image) });
    const id = generateId();
    const now = nowIso();
    await db.prepare(`INSERT INTO matchmaking_applications (id, user_id, community_key, dimensions, claims, evidence, confidential, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'in_review', ?, ?)`)
        .run(id, user.id, communityKey, JSON.stringify(wanted), JSON.stringify(claims), JSON.stringify(evidence), body.confidential === true ? 1 : 0, now, now);
    await Consents.record(user.id, "matchmaking_verification", { refId: id, details: { dimensions: wanted, communityKey, documents: evidence.length, photosDeletedAfterDecision: true } });
    return appView(await db.prepare("SELECT * FROM matchmaking_applications WHERE id = ?").get(id));
};

/** The member adds documents or details after a reviewer asked for more; the application goes back into review. */
const addInformation = async (user, appId, body = {}) => {
    const db = getDb();
    const a = await db.prepare("SELECT * FROM matchmaking_applications WHERE id = ? AND user_id = ?").get(String(appId), user.id);
    if (!a) throw ApiError.notFound("Application not found");
    if (a.status !== "needs_info") throw ApiError.conflict("This application is not waiting for more information");
    const dims = parseJson(a.dimensions, []);
    const claims = parseJson(a.claims, {});
    for (const d of dims) if (body.claims?.[d]) claims[d] = { ...claims[d], ...checkClaim(d, body.claims[d]) };
    const evidence = parseJson(a.evidence, []);
    const images = Array.isArray(body.evidence) ? body.evidence : [];
    if (evidence.filter((e) => e.photoId).length + images.length > MAX_IMAGES) throw ApiError.badRequest(`At most ${MAX_IMAGES} documents in one application`, [{ field: "evidence" }]);
    const allowedTypes = evidenceTypes(dims);
    for (const [i, e] of images.entries()) if (!allowedTypes.includes(e?.docType)) throw ApiError.badRequest("Choose what each document is", [{ field: `evidence.${i}.docType` }]);
    for (const e of images) evidence.push({ docType: e.docType, photoId: await Photos.savePhoto(user.id, "verification", e.image) });
    await db.prepare("UPDATE matchmaking_applications SET claims = ?, evidence = ?, status = 'in_review', updated_at = ? WHERE id = ?")
        .run(JSON.stringify(claims), JSON.stringify(evidence), nowIso(), a.id);
    return appView(await db.prepare("SELECT * FROM matchmaking_applications WHERE id = ?").get(a.id));
};

/** The member withdraws an application that is not decided; its documents are deleted at once. */
const withdraw = async (user, appId) => {
    const db = getDb();
    const a = await db.prepare("SELECT * FROM matchmaking_applications WHERE id = ? AND user_id = ?").get(String(appId), user.id);
    if (!a || !["in_review", "needs_info"].includes(a.status)) throw ApiError.notFound("Application not found");
    await deletePhotos(a, db);
    await db.prepare("UPDATE matchmaking_applications SET status = 'withdrawn', updated_at = ? WHERE id = ?").run(nowIso(), a.id);
    return { withdrawn: true };
};

const applicationsFor = async (userId) => (await getDb().prepare("SELECT * FROM matchmaking_applications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").all(String(userId))).map((a) => appView(a));

// ---------------- Review (staff) ----------------

const reviewQueue = async ({ status = "in_review" } = {}) => {
    const allowed = ["in_review", "needs_info", "decided", "withdrawn", "expired", "all"];
    const s = allowed.includes(status) ? status : "in_review";
    const rows = await getDb().prepare(`SELECT a.*, u.display_name, u.email FROM matchmaking_applications a JOIN users u ON u.id = a.user_id
        ${s === "all" ? "" : "WHERE a.status = ?"} ORDER BY a.created_at ${s === "in_review" ? "ASC" : "DESC"} LIMIT 200`).all(...(s === "all" ? [] : [s]));
    return rows.map((a) => ({ ...appView(a, { staff: true }), name: a.display_name, email: a.email }));
};

const applicationDocs = async (appId) => {
    const a = await getDb().prepare("SELECT * FROM matchmaking_applications WHERE id = ?").get(String(appId));
    if (!a) throw ApiError.notFound();
    const out = [];
    for (const e of parseJson(a.evidence, [])) {
        if (!e.photoId) continue;
        const p = await getDb().prepare("SELECT mime, data FROM photos WHERE id = ?").get(e.photoId);
        if (p) out.push({ docType: e.docType, url: `data:${p.mime};base64,${p.data}` });
    }
    return { id: a.id, docs: out };
};

const insertCredential = async (db, { userId, dimension, value, status, method, applicationId, reason, staffNote, evidence, policyVersion, decidedBy, validityDays }) => {
    const now = nowIso();
    if (status === "verified") {
        await db.prepare("UPDATE matchmaking_credentials SET status = 'superseded', updated_at = ? WHERE user_id = ? AND dimension = ? AND status = 'verified'").run(now, userId, dimension);
    }
    const id = generateId();
    const expires = status === "verified" ? new Date(Date.now() + validityDays * DAY).toISOString() : null;
    await db.prepare(`INSERT INTO matchmaking_credentials (id, user_id, dimension, value, status, method, application_id, reason, staff_note, evidence, policy_version, decided_by,
        verified_at, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, userId, dimension, JSON.stringify(value || {}), status, method || "", applicationId || null, reason || "", staffNote || "", JSON.stringify(evidence || {}),
            policyVersion, decidedBy || null, status === "verified" ? now : null, expires, now, now);
    return { id, expiresAt: expires };
};

const METHODS = ["document_review", "registry", "attestation", "provider", "interview", "equivalent"];

/**
 * A reviewer's decision on an application. Body: { needsInfo?: message } or { decisions: [{ dimension,
 * outcome: "verified" | "rejected", value?, validityDays?, reason?, method?, registry?, staffNote? }] }.
 * Every dimension of the application must be decided in one go; the documents are then deleted.
 * `onChange(userId)` recomputes the member's community access.
 */
const decide = async (appId, body = {}, staffId, { onChange } = {}) => {
    const db = getDb();
    const a = await db.prepare("SELECT * FROM matchmaking_applications WHERE id = ?").get(String(appId));
    if (!a) throw ApiError.notFound();
    if (!["in_review", "needs_info"].includes(a.status)) throw ApiError.conflict("This application was already decided or withdrawn");
    const policy = await Policy.load(db);
    if (body.needsInfo !== undefined) {
        const message = String(body.needsInfo || "").trim();
        if (message.length < 5 || message.length > 600) throw ApiError.badRequest("Tell the member what is missing (5 to 600 characters)", [{ field: "needsInfo" }]);
        await db.prepare("UPDATE matchmaking_applications SET status = 'needs_info', message = ?, assigned_to = ?, updated_at = ? WHERE id = ?").run(message, staffId || null, nowIso(), a.id);
        await Decisions.record({ userId: a.user_id, kind: "application", refId: a.id, outcome: "needs_info", explanation: `A reviewer asked for more information: ${message}`, decidedBy: staffId, policyVersion: policy.version }, db);
        return appView(await db.prepare("SELECT * FROM matchmaking_applications WHERE id = ?").get(a.id), { staff: true });
    }
    const dims = parseJson(a.dimensions, []);
    const list = Array.isArray(body.decisions) ? body.decisions : [];
    const byDim = new Map(list.map((d) => [d?.dimension, d]));
    if (dims.some((d) => !byDim.has(d)) || list.length !== dims.length) throw ApiError.badRequest(`Decide each dimension of this application: ${dims.join(", ")}`, [{ field: "decisions" }]);
    const evidence = parseJson(a.evidence, []);
    const docTypes = evidence.map((e) => e.docType);
    const checked = dims.map((dim) => {
        const d = byDim.get(dim);
        const outcome = ["verified", "rejected"].includes(d.outcome) ? d.outcome : null;
        if (!outcome) throw ApiError.badRequest("outcome is verified or rejected", [{ field: `decisions.${dim}.outcome` }]);
        if (outcome === "verified" && !evidence.some((e) => e.photoId)) throw new ApiError(409, "DOCUMENTS_DELETED", "The documents of this application were already deleted; the member needs to send them again.");
        const reason = String(d.reason || "").trim().slice(0, 400);
        if (outcome === "rejected" && reason.length < 5) throw ApiError.badRequest("Tell the member why it could not be verified", [{ field: `decisions.${dim}.reason` }]);
        const method = METHODS.includes(d.method) ? d.method : "document_review";
        const validity = d.validityDays === undefined ? C.dimensionOf(dim).validityDays : Number(d.validityDays);
        if (!Number.isInteger(validity) || validity < 30 || validity > 1825) throw ApiError.badRequest("validityDays is 30 to 1825", [{ field: `decisions.${dim}.validityDays` }]);
        const value = outcome === "verified" ? checkValue(dim, d.value || {}) : {};
        if (outcome === "verified" && VALUE_FIELDS[dim].length && !Object.keys(value).length) throw ApiError.badRequest(`Record what was verified for ${dim}`, [{ field: `decisions.${dim}.value` }]);
        if (outcome === "verified") bandDefined(policy, dim, value);
        return { dim, outcome, reason, method, validity, value, registry: String(d.registry || "").slice(0, 200), staffNote: String(d.staffNote || "").slice(0, 600) };
    });
    const claims = parseJson(a.claims, {});
    const results = [];
    await db.transaction(async (tx) => {
        for (const c of checked) {
            const cred = await insertCredential(tx, {
                userId: a.user_id, dimension: c.dim, value: c.value, status: c.outcome, method: c.method, applicationId: a.id, reason: c.reason,
                staffNote: c.staffNote, evidence: { documentTypes: docTypes, registry: c.registry, claimed: claims[c.dim] || {} }, policyVersion: policy.version,
                decidedBy: staffId, validityDays: c.validity
            });
            const label = C.dimensionOf(c.dim).label;
            const summary = describeValue(c.dim, c.value);
            const explanation = c.outcome === "verified"
                ? `${label} verified${summary ? `: ${summary}` : ""}. Valid until ${cred.expiresAt.slice(0, 10)}.`
                : `${label} could not be verified: ${c.reason}`;
            await Decisions.record({
                userId: a.user_id, kind: "credential", refId: cred.id, outcome: c.outcome, explanation,
                evidence: { applicationId: a.id, dimension: c.dim, method: c.method, documentTypes: docTypes, registry: c.registry }, decidedBy: staffId, policyVersion: policy.version
            }, tx);
            results.push({ dimension: c.dim, outcome: c.outcome, credentialId: cred.id, expiresAt: cred.expiresAt });
        }
        await tx.prepare("UPDATE matchmaking_applications SET status = 'decided', decided_by = ?, decided_at = ?, message = '', updated_at = ? WHERE id = ?").run(staffId || null, nowIso(), nowIso(), a.id);
    });
    await deletePhotos(a, db);
    if (onChange) await onChange(a.user_id);
    return { application: appView(await db.prepare("SELECT * FROM matchmaking_applications WHERE id = ?").get(a.id), { staff: true }), results };
};

const credentialRow = async (id) => {
    const r = await getDb().prepare("SELECT * FROM matchmaking_credentials WHERE id = ?").get(String(id));
    if (!r) throw ApiError.notFound("Credential not found");
    return r;
};

/** A reviewer revokes a verified credential, with the reason the member reads. */
const revoke = async (credentialId, reason, staffId, { onChange } = {}) => {
    const text = String(reason || "").trim();
    if (text.length < 5 || text.length > 400) throw ApiError.badRequest("Tell the member why (5 to 400 characters)", [{ field: "reason" }]);
    const r = await credentialRow(credentialId);
    if (r.status !== "verified") throw ApiError.conflict("Only a verified credential can be revoked");
    const db = getDb();
    const now = nowIso();
    await db.prepare("UPDATE matchmaking_credentials SET status = 'revoked', revoked_at = ?, reason = ?, updated_at = ? WHERE id = ?").run(now, text, now, r.id);
    await Decisions.record({ userId: r.user_id, kind: "credential", refId: r.id, outcome: "revoked", explanation: `${C.dimensionOf(r.dimension).label} verification was withdrawn: ${text}`, evidence: { dimension: r.dimension }, decidedBy: staffId });
    if (onChange) await onChange(r.user_id);
    return { id: r.id, status: "revoked" };
};

/** A financial band can be verified only once a Super admin has written what it means (policy.js financialBands). */
const bandDefined = (policy, dimension, value) => {
    if (dimension !== "financial_eligibility" || !value.band) return;
    if (!String(policy.financialBands?.[value.band] || "").trim()) throw new ApiError(409, "BAND_NOT_DEFINED", "What this band means is not written yet. A Super admin writes it in Settings before anyone is verified in it.");
};

/** A reviewer corrects the value of a verified credential (same expiry), with the reason the member reads. */
const correct = async (credentialId, { value, reason }, staffId, { onChange } = {}) => {
    const text = String(reason || "").trim();
    if (text.length < 5 || text.length > 400) throw ApiError.badRequest("Tell the member what was corrected (5 to 400 characters)", [{ field: "reason" }]);
    const r = await credentialRow(credentialId);
    if (r.status !== "verified") throw ApiError.conflict("Only a verified credential can be corrected");
    const checked = checkValue(r.dimension, value || {});
    if (VALUE_FIELDS[r.dimension].length && !Object.keys(checked).length) throw ApiError.badRequest("Record the corrected value", [{ field: "value" }]);
    const db = getDb();
    const policy = await Policy.load(db);
    bandDefined(policy, r.dimension, checked);
    const now = nowIso();
    const id = generateId();
    await db.transaction(async (tx) => {
        await tx.prepare("UPDATE matchmaking_credentials SET status = 'superseded', updated_at = ? WHERE id = ?").run(now, r.id);
        await tx.prepare(`INSERT INTO matchmaking_credentials (id, user_id, dimension, value, status, method, application_id, reason, staff_note, evidence, policy_version, decided_by,
            verified_at, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, 'verified', ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, r.user_id, r.dimension, JSON.stringify(checked), r.method, r.application_id, text, JSON.stringify({ correctedFrom: r.id }), policy.version, staffId || null, r.verified_at, r.expires_at, now, now);
        await Decisions.record({ userId: r.user_id, kind: "credential", refId: id, outcome: "corrected", explanation: `${C.dimensionOf(r.dimension).label} was corrected to ${describeValue(r.dimension, checked) || "the reviewed value"}: ${text}`, evidence: { correctedFrom: r.id }, decidedBy: staffId, policyVersion: policy.version }, tx);
    });
    if (onChange) await onChange(r.user_id);
    return { id, status: "verified" };
};

/** Staff view of one member's credentials, with notes and evidence records. */
const staffList = async (userId) => (await getDb().prepare("SELECT * FROM matchmaking_credentials WHERE user_id = ? ORDER BY created_at DESC LIMIT 100").all(String(userId)))
    .map((r) => ({ ...memberCredential(r), value: parseJson(r.value, {}), method: r.method, staffNote: r.staff_note, evidence: parseJson(r.evidence, {}), decidedBy: r.decided_by, policyVersion: Number(r.policy_version) }));

// ---------------- Housekeeping (services/matchmaking/checks.js) ----------------

/** Marks verified credentials past their date as expired, one decision each. Returns the members affected. */
const expireDue = async ({ now = new Date() } = {}) => {
    const db = getDb();
    const due = await db.prepare("SELECT * FROM matchmaking_credentials WHERE status = 'verified' AND expires_at IS NOT NULL AND expires_at <= ? LIMIT 1000").all(now.toISOString());
    const users = new Set();
    for (const r of due) {
        const res = await db.prepare("UPDATE matchmaking_credentials SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'verified'").run(nowIso(), r.id);
        if (!res || Number(res.changes) !== 1) continue;
        await Decisions.record({ userId: r.user_id, kind: "credential", refId: r.id, outcome: "expired", explanation: `${C.dimensionOf(r.dimension).label} verification reached its date (${String(r.expires_at).slice(0, 10)}). You can renew it in Personalised matchmaking.`, evidence: { dimension: r.dimension } });
        users.add(r.user_id);
    }
    return [...users];
};

/** Applications left undecided past the verification retention period: documents deleted, application expired. */
const expireStaleApplications = async ({ now = Date.now() } = {}) => {
    const db = getDb();
    const cutoff = new Date(now - Retention.verificationRetentionDays() * DAY).toISOString();
    const stale = await db.prepare("SELECT * FROM matchmaking_applications WHERE status IN ('in_review', 'needs_info') AND created_at < ? LIMIT 500").all(cutoff);
    for (const a of stale) {
        await deletePhotos(a, db);
        await db.prepare("UPDATE matchmaking_applications SET status = 'expired', updated_at = ? WHERE id = ?").run(nowIso(), a.id);
    }
    return stale.length;
};

module.exports = {
    FIELDS, VALUE_FIELDS, METHODS, checkField, checkClaim, checkValue, activeFor, forMember, describeValue, submit, addInformation, withdraw, applicationsFor,
    reviewQueue, applicationDocs, decide, revoke, correct, staffList, expireDue, expireStaleApplications, evidenceTypes
};
