/**
 * The heritage knowledge architecture (directives of 31 Dec 2026, Phase II, B sections 5 to 11): concepts,
 * the source registry and source records, each concept and record versioned.
 *
 * Every save makes a new version (heritage_versions keeps the text of each, never changed). `version` is
 * the latest; `approved_version` the one members may see (services/heritage/review.js approves). Editing an
 * approved item leaves the approved version in place until the new one is approved in its turn.
 *
 * What a record may hold follows B section 9: source identity and edition (the source), chapter and verse
 * reference, original text, transliteration, translation (with its translator), commentary attribution,
 * historical context, alternative interpretations, verification, reviewer information (review.js) and the
 * licence (the source's, which decides what may be shown). Nothing is typed from memory: a text record
 * says where it was read and how it was checked.
 */
const crypto = require("crypto");
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const K = require("./catalogue");
const Decisions = require("./decisions");
const Seed = require("../../data/heritage_seed");

const parse = (v, fallback) => {
    if (v === null || v === undefined || v === "") return fallback;
    try { return JSON.parse(v); } catch { return fallback; }
};
const KEY_RE = /^[a-z][a-z0-9_]{1,40}$/;
const ID_RE = /^[a-z0-9][a-z0-9_]{1,60}$/;
const SEED_VERSION = crypto.createHash("sha256")
    .update(JSON.stringify([Seed.CONCEPTS.map((c) => c.key), Seed.SOURCES.map((s) => s.id), Seed.RECORDS.map((r) => r.id), Seed.FORMAT_LINKS]))
    .digest("hex").slice(0, 12);

// ---------------- Input ----------------

const text = (value, field, max, { optional = true, min = 0 } = {}) => {
    if (value === undefined || value === null) {
        if (optional) return "";
        throw ApiError.badRequest(`${field} is required`, [{ field }]);
    }
    if (typeof value !== "string") throw ApiError.badRequest(`${field} must be text`, [{ field }]);
    const t = value.replace(/\r\n/g, "\n").trim();
    if (!t && !optional) throw ApiError.badRequest(`${field} is required`, [{ field }]);
    if (t.length < min) throw ApiError.badRequest(`${field} needs at least ${min} characters`, [{ field }]);
    if (t.length > max) throw ApiError.badRequest(`${field} can have at most ${max} characters`, [{ field }]);
    return t;
};
const list = (value, field, max, itemMax) => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) throw ApiError.badRequest(`${field} must be a list`, [{ field }]);
    if (value.length > max) throw ApiError.badRequest(`${field}: at most ${max}`, [{ field }]);
    return [...new Set(value.map((v, i) => text(v, `${field}[${i}]`, itemMax, { optional: false })))];
};
const url = (value, field = "url", { optional = true } = {}) => {
    const t = text(value, field, K.LIMITS.url, { optional });
    if (t && !/^https:\/\/[^\s]+$/.test(t)) throw ApiError.badRequest(`${field} must be an https:// address`, [{ field }]);
    return t;
};
const int = (value, field, min, max) => {
    if (value === undefined || value === null || value === "") return undefined;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max) throw ApiError.badRequest(`${field} must be a whole number from ${min} to ${max}`, [{ field }]);
    return n;
};
const oneOf = (value, field, keys) => {
    if (!keys.includes(value)) throw ApiError.badRequest(`${field} must be one of: ${keys.join(", ")}`, [{ field }]);
    return value;
};

// ---------------- Seed ----------------

let seeding = null;
/** Writes the seeded concepts, sources, records and format links once per database, as drafts. Never changes rows that exist. */
const ensureSeeded = () => {
    if (!seeding) seeding = (async () => {
        const db = getDb();
        const marker = `heritage.seeded:${SEED_VERSION}`;
        if (await db.prepare("SELECT 1 AS x FROM app_config WHERE key = ?").get(marker)) return;
        const now = nowIso();
        let position = 0;
        for (const c of Seed.CONCEPTS) {
            position += 1;
            const content = { label: c.label, devanagari: c.devanagari || "", iast: c.iast || "", summary: c.summary, detail: c.detail || {}, related: [] };
            const res = await db.prepare(`INSERT INTO heritage_concepts (key, kind, position, version, approved_version, status, seeded, created_by, created_at, updated_at)
                VALUES (?, ?, ?, 1, NULL, 'draft', 1, 'system', ?, ?) ON CONFLICT (key) DO NOTHING`).run(c.key, c.kind, position, now, now);
            if (res.changes) {
                await db.prepare(`INSERT INTO heritage_versions (entity, entity_id, version, content, change_note, created_by, created_at)
                    VALUES ('concept', ?, 1, ?, 'From the directives of 31 Dec 2026', 'system', ?) ON CONFLICT (entity, entity_id, version) DO NOTHING`).run(c.key, JSON.stringify(content), now);
            }
        }
        for (const s of Seed.SOURCES) {
            await db.prepare(`INSERT INTO heritage_sources (id, work, category, title, translator, edition, publisher, place, year, url, licence, licence_note, original_public_domain, notes, status, seeded, created_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'listed', 1, 'system', ?, ?) ON CONFLICT (id) DO NOTHING`)
                .run(s.id, s.work, s.category, s.title || "", s.translator || "", s.edition || "", s.publisher || "", s.place || "", s.year || "", s.url || "",
                    s.licence || "unknown", s.licenceNote || "", s.originalPublicDomain ? 1 : 0, s.notes || "", now, now);
        }
        for (const r of Seed.RECORDS) {
            const content = recordShapeFromSeed(r);
            const res = await db.prepare(`INSERT INTO heritage_records (id, source_id, reference, record_type, nature, version, approved_version, status, verification, seeded, created_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 1, NULL, 'draft', ?, 1, 'system', ?, ?) ON CONFLICT (id) DO NOTHING`)
                .run(r.id, r.source, r.reference, r.recordType, r.nature, content.checked ? "source_checked" : "unverified", now, now);
            if (res.changes) {
                await db.prepare(`INSERT INTO heritage_versions (entity, entity_id, version, content, change_note, created_by, created_at)
                    VALUES ('record', ?, 1, ?, 'Fetched from the named edition', 'system', ?) ON CONFLICT (entity, entity_id, version) DO NOTHING`).run(r.id, JSON.stringify(content), now);
                for (const k of r.concepts) await db.prepare("INSERT INTO heritage_record_concepts (record_id, concept_key) VALUES (?, ?) ON CONFLICT (record_id, concept_key) DO NOTHING").run(r.id, k);
            }
        }
        for (const [template, keys] of Object.entries(Seed.FORMAT_LINKS)) {
            for (const k of keys) {
                await db.prepare("INSERT INTO heritage_format_links (template_key, concept_key, seeded, created_by, created_at) VALUES (?, ?, 1, 'system', ?) ON CONFLICT (template_key, concept_key) DO NOTHING")
                    .run(template, k, now);
            }
        }
        await Decisions.record({ subjectType: "catalogue", subjectId: SEED_VERSION, action: "seeded", actor: "system", authority: "system",
            reason: "Drafts from the directives of 31 Dec 2026, awaiting review", evidence: { concepts: Seed.CONCEPTS.length, sources: Seed.SOURCES.length, records: Seed.RECORDS.length } }, db);
        await db.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, 'system', ?) ON CONFLICT (key) DO NOTHING").run(marker, String(Seed.CONCEPTS.length), now);
    })().catch((e) => { seeding = null; throw e; });
    return seeding;
};

const recordShapeFromSeed = (r) => ({
    reference: r.reference, recordType: r.recordType, nature: r.nature, original: r.original || "", transliteration: r.transliteration || "",
    translation: r.translation || "", translator: r.translator || "", translatorNotes: r.translatorNotes || [], commentary: "", commentaryBy: "",
    context: r.context || "", alternatives: [], items: [], language: r.original ? "sa" : "en", url: r.url || "", retrievedAt: "2026-12-31",
    checked: r.checked || "", teamNote: r.teamNote || "", concepts: r.concepts
});

// ---------------- Shapes ----------------

const conceptKind = (row, content) => {
    if (row.kind !== "framework") return K.kindOf(row.kind);
    // A framework is reviewed and read like the concepts it gathers (the Samskaras: ritual; Prakriti: Ayurveda).
    const first = (content?.detail?.members || [])[0];
    const member = first ? Seed.CONCEPTS.find((c) => c.key === first) : null;
    return K.kindOf(member?.kind || "framework");
};
const fieldOfConcept = (row, content) => conceptKind(row, content)?.field || "philosophy";
const basisOfConcept = (row, content) => conceptKind(row, content)?.basis || "traditional";
const fieldOfRecord = (content) => K.RECORD_TYPES.find((t) => t.key === content.recordType)?.field || "sanskrit";

const versionRow = (entity, id, version) => getDb().prepare("SELECT * FROM heritage_versions WHERE entity = ? AND entity_id = ? AND version = ?").get(entity, String(id), version);

const conceptShape = (row, content) => ({
    key: row.key, kind: row.kind, position: Number(row.position), status: row.status, version: Number(row.version),
    approvedVersion: row.approved_version === null || row.approved_version === undefined ? null : Number(row.approved_version),
    seeded: Boolean(row.seeded), approvedBy: row.approved_by || null, approvedAt: row.approved_at || null, updatedAt: row.updated_at,
    field: fieldOfConcept(row, content), basis: basisOfConcept(row, content),
    label: content.label || row.key, devanagari: content.devanagari || "", iast: content.iast || "", summary: content.summary || "",
    detail: content.detail || {}, related: content.related || [], lookAt: K.lookAt(content.label, content.summary, ...Object.values(content.detail?.sections || {}), content.detail?.safety)
});

const recordShape = (row, content, source) => ({
    id: row.id, sourceId: row.source_id, source: source ? sourceShape(source) : null, status: row.status, version: Number(row.version),
    approvedVersion: row.approved_version === null || row.approved_version === undefined ? null : Number(row.approved_version),
    verification: row.verification, seeded: Boolean(row.seeded), approvedBy: row.approved_by || null, approvedAt: row.approved_at || null, updatedAt: row.updated_at,
    field: fieldOfRecord(content), ...content, lookAt: K.lookAt(content.translation, content.commentary, content.context, ...(content.alternatives || []).map((a) => a.summary))
});

const sourceShape = (s) => ({
    id: s.id, work: s.work, category: s.category, title: s.title, translator: s.translator, edition: s.edition, publisher: s.publisher, place: s.place, year: s.year,
    url: s.url, licence: s.licence, licenceNote: s.licence_note, licenceShows: K.licenceShows(s.licence), originalPublicDomain: Boolean(s.original_public_domain),
    notes: s.notes, status: s.status, seeded: Boolean(s.seeded), updatedAt: s.updated_at
});

// ---------------- Concepts ----------------

const conceptRow = async (key) => {
    if (typeof key !== "string" || !KEY_RE.test(key)) throw ApiError.notFound("Concept not found");
    const row = await getDb().prepare("SELECT * FROM heritage_concepts WHERE key = ?").get(key);
    if (!row) throw ApiError.notFound("Concept not found");
    return row;
};

/** The console's list: every concept with its latest version. */
const listConcepts = async ({ kind, status, q } = {}) => {
    await ensureSeeded();
    const where = [];
    const args = [];
    if (kind && K.KIND_KEYS.includes(kind)) { where.push("c.kind = ?"); args.push(kind); }
    if (status && K.STATUSES.includes(status)) { where.push("c.status = ?"); args.push(status); }
    const rows = await getDb().prepare(`SELECT c.*, v.content, (SELECT COUNT(*) FROM heritage_record_concepts rc WHERE rc.concept_key = c.key) AS records
        FROM heritage_concepts c JOIN heritage_versions v ON v.entity = 'concept' AND v.entity_id = c.key AND v.version = c.version
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY c.position, c.key`).all(...args);
    const needle = String(q || "").trim().toLowerCase();
    return rows.map((r) => ({ ...conceptShape(r, parse(r.content, {})), records: Number(r.records) }))
        .filter((c) => !needle || [c.key, c.label, c.iast, c.devanagari, c.summary].some((s) => String(s).toLowerCase().includes(needle)))
        .sort((a, b) => K.KIND_KEYS.indexOf(a.kind) - K.KIND_KEYS.indexOf(b.kind) || a.position - b.position);
};

const versionsOf = async (entity, id) => (await getDb().prepare("SELECT version, change_note, created_by, created_at FROM heritage_versions WHERE entity = ? AND entity_id = ? ORDER BY version DESC").all(entity, String(id)))
    .map((v) => ({ version: Number(v.version), note: v.change_note, by: v.created_by, at: v.created_at }));

/** One concept for the console: latest and approved text, versions, reviews, records, formats and decisions. */
const getConcept = async (key) => {
    await ensureSeeded();
    const row = await conceptRow(key);
    const latest = parse((await versionRow("concept", key, row.version))?.content, {});
    const approved = row.approved_version ? parse((await versionRow("concept", key, row.approved_version))?.content, {}) : null;
    const Review = require("./review");
    const records = await getDb().prepare(`SELECT r.*, v.content FROM heritage_records r JOIN heritage_record_concepts rc ON rc.record_id = r.id
        JOIN heritage_versions v ON v.entity = 'record' AND v.entity_id = r.id AND v.version = r.version WHERE rc.concept_key = ? ORDER BY r.source_id, r.reference`).all(key);
    const formats = await getDb().prepare("SELECT template_key, seeded, created_at FROM heritage_format_links WHERE concept_key = ? ORDER BY template_key").all(key);
    return {
        ...conceptShape(row, latest),
        approved: approved ? conceptShape({ ...row, version: row.approved_version }, approved) : null,
        versions: await Decisions.withNames(await versionsOf("concept", key), "by"),
        reviews: await Review.reviewsOf("concept", key),
        records: records.map((r) => { const c = parse(r.content, {}); return { id: r.id, sourceId: r.source_id, reference: c.reference, recordType: c.recordType, status: r.status, verification: r.verification, approvedVersion: r.approved_version }; }),
        formats: formats.map((f) => ({ templateKey: f.template_key, seeded: Boolean(f.seeded), at: f.created_at })),
        decisions: await Decisions.list({ subjectType: "concept", subjectId: key, limit: 30 })
    };
};

const conceptKeysExist = async (keys, field) => {
    if (!keys.length) return [];
    const rows = await getDb().prepare(`SELECT key, kind FROM heritage_concepts WHERE key IN (${keys.map(() => "?").join(", ")})`).all(...keys);
    const found = new Map(rows.map((r) => [r.key, r.kind]));
    const missing = keys.filter((k) => !found.has(k));
    if (missing.length) throw ApiError.badRequest(`${field}: no concept ${missing.join(", ")}`, [{ field }]);
    return rows;
};

/** The text of a concept version from the console's input, on top of the current one. */
const conceptContent = async (input, current, kind) => {
    const c = current || { label: "", devanagari: "", iast: "", summary: "", detail: {}, related: [] };
    const out = { ...c, detail: { ...(c.detail || {}) } };
    if (input.label !== undefined || !current) out.label = text(input.label, "label", K.LIMITS.label, { optional: false });
    if (input.devanagari !== undefined) out.devanagari = text(input.devanagari, "devanagari", K.LIMITS.devanagari);
    if (input.iast !== undefined) out.iast = text(input.iast, "iast", K.LIMITS.iast);
    if (input.summary !== undefined || !current) out.summary = text(input.summary, "summary", K.LIMITS.summary, { optional: false, min: 10 });
    if (input.related !== undefined) {
        out.related = list(input.related, "related", 20, 41);
        const rows = await conceptKeysExist(out.related, "related");
        // Traditional and Ayurvedic frameworks stay apart from evidence-based dimensions (A section 10, B section 11).
        const evidence = (k) => K.kindOf(k)?.basis === "evidence";
        if (rows.some((r) => evidence(r.kind) !== evidence(kind))) {
            throw ApiError.badRequest("Evidence-based dimensions and traditional concepts are kept apart: they cannot be related to each other", [{ field: "related" }]);
        }
    }
    const d = input.detail || {};
    if (typeof d !== "object" || Array.isArray(d)) throw ApiError.badRequest("detail must be an object", [{ field: "detail" }]);
    if (d.themes !== undefined) out.detail.themes = list(d.themes, "detail.themes", K.LIMITS.themes, 120);
    if (d.lifeStage !== undefined) out.detail.lifeStage = text(d.lifeStage, "detail.lifeStage", 60);
    if (d.safety !== undefined) out.detail.safety = text(d.safety, "detail.safety", K.LIMITS.section);
    if (d.order !== undefined) out.detail.order = int(d.order, "detail.order", 1, 100);
    if (d.share !== undefined) {
        if (kind !== "ashrama") throw ApiError.badRequest("Only an ashrama has a share of the idealised life", [{ field: "detail.share" }]);
        out.detail.share = int(d.share, "detail.share", 1, 100);
    }
    if (d.members !== undefined) {
        if (kind !== "framework") throw ApiError.badRequest("Only a framework gathers other concepts", [{ field: "detail.members" }]);
        out.detail.members = list(d.members, "detail.members", 40, 41);
        await conceptKeysExist(out.detail.members, "detail.members");
    }
    if (d.sections !== undefined) {
        if (!["samskara", "marriage"].includes(kind)) throw ApiError.badRequest("Structured sections are for the Samskaras and marriage rites", [{ field: "detail.sections" }]);
        if (typeof d.sections !== "object" || Array.isArray(d.sections)) throw ApiError.badRequest("detail.sections must be an object", [{ field: "detail.sections" }]);
        const bad = Object.keys(d.sections).filter((k) => !K.SECTION_KEYS.includes(k));
        if (bad.length) throw ApiError.badRequest(`Unknown sections: ${bad.join(", ")}`, [{ field: "detail.sections" }]);
        const sections = { ...(out.detail.sections || {}) };
        for (const k of K.SECTION_KEYS) if (d.sections[k] !== undefined) sections[k] = text(d.sections[k], `detail.sections.${k}`, K.LIMITS.section);
        out.detail.sections = Object.fromEntries(Object.entries(sections).filter(([, v]) => v));
    }
    return out;
};

const createConcept = async (input, actor) => {
    await ensureSeeded();
    const key = String(input.key || "").trim();
    if (!KEY_RE.test(key)) throw ApiError.badRequest("key: 2-41 lowercase letters, numbers or underscores, starting with a letter", [{ field: "key" }]);
    const kind = oneOf(input.kind, "kind", K.KIND_KEYS);
    if (await getDb().prepare("SELECT 1 AS x FROM heritage_concepts WHERE key = ?").get(key)) throw ApiError.conflict("A concept with this key already exists");
    const content = await conceptContent(input, null, kind);
    const now = nowIso();
    const position = Number((await getDb().prepare("SELECT COALESCE(MAX(position), 0) AS n FROM heritage_concepts").get()).n) + 1;
    await getDb().transaction(async (tx) => {
        await tx.prepare(`INSERT INTO heritage_concepts (key, kind, position, version, approved_version, status, seeded, created_by, created_at, updated_at)
            VALUES (?, ?, ?, 1, NULL, 'draft', 0, ?, ?, ?)`).run(key, kind, position, actor, now, now);
        await tx.prepare("INSERT INTO heritage_versions (entity, entity_id, version, content, change_note, created_by, created_at) VALUES ('concept', ?, 1, ?, ?, ?, ?)")
            .run(key, JSON.stringify(content), text(input.note, "note", 300) || "Created", actor, now);
        await Decisions.record({ subjectType: "concept", subjectId: key, action: "created", actor, authority: "heritage.edit", reason: input.note || "" }, tx);
    });
    return getConcept(key);
};

/** A new version of a concept. An approved version stays what members see until the new one is approved. */
const saveConcept = async (key, input, actor) => {
    await ensureSeeded();
    const row = await conceptRow(key);
    if (input.version !== undefined && Number(input.version) !== Number(row.version)) {
        throw ApiError.conflict(`This concept changed since you opened it (version ${row.version} now). Reload it first.`);
    }
    const current = parse((await versionRow("concept", key, row.version))?.content, {});
    const content = await conceptContent(input, current, row.kind);
    if (JSON.stringify(content) === JSON.stringify(current)) throw ApiError.badRequest("Nothing changed");
    const version = Number(row.version) + 1;
    const now = nowIso();
    const note = text(input.note, "note", 300) || "Edited";
    await getDb().transaction(async (tx) => {
        await tx.prepare("INSERT INTO heritage_versions (entity, entity_id, version, content, change_note, created_by, created_at) VALUES ('concept', ?, ?, ?, ?, ?, ?)")
            .run(key, version, JSON.stringify(content), note, actor, now);
        await tx.prepare("UPDATE heritage_concepts SET version = ?, status = 'draft', updated_at = ? WHERE key = ?").run(version, now, key);
        await Decisions.record({ subjectType: "concept", subjectId: key, action: "edited", actor, authority: "heritage.edit", reason: note, evidence: { version } }, tx);
    });
    return getConcept(key);
};

// ---------------- Sources ----------------

const sourceRow = async (id) => {
    if (typeof id !== "string" || !ID_RE.test(id)) throw ApiError.notFound("Source not found");
    const row = await getDb().prepare("SELECT * FROM heritage_sources WHERE id = ?").get(id);
    if (!row) throw ApiError.notFound("Source not found");
    return row;
};

const listSources = async () => {
    await ensureSeeded();
    const rows = await getDb().prepare(`SELECT s.*, (SELECT COUNT(*) FROM heritage_records r WHERE r.source_id = s.id) AS records FROM heritage_sources s ORDER BY s.category, s.work, s.year, s.id`).all();
    return rows.map((r) => ({ ...sourceShape(r), records: Number(r.records) }));
};

const SOURCE_FIELDS = [["work", 120, true], ["title", 300], ["translator", 200], ["edition", 120], ["publisher", 120], ["place", 80], ["year", 20], ["licenceNote", 1000], ["notes", 1000]];
const sourceInput = (input, creating) => {
    const out = {};
    for (const [f, max, required] of SOURCE_FIELDS) {
        if (input[f] !== undefined || (creating && required)) out[f] = text(input[f], f, max, { optional: !required });
    }
    if (input.category !== undefined || creating) out.category = oneOf(input.category, "category", K.CATEGORY_KEYS);
    if (input.licence !== undefined || creating) out.licence = oneOf(input.licence || "unknown", "licence", K.LICENCE_KEYS);
    if (input.url !== undefined) out.url = url(input.url);
    if (input.originalPublicDomain !== undefined) out.originalPublicDomain = Boolean(input.originalPublicDomain);
    if (input.status !== undefined) out.status = oneOf(input.status, "status", K.SOURCE_STATUSES);
    if (out.licence === "permission" && !(out.licenceNote || input.licenceNote)) throw ApiError.badRequest("Say where the written permission is recorded", [{ field: "licenceNote" }]);
    return out;
};
const COLUMN = { licenceNote: "licence_note", originalPublicDomain: "original_public_domain" };

const createSource = async (input, actor) => {
    await ensureSeeded();
    const id = String(input.id || "").trim();
    if (!ID_RE.test(id)) throw ApiError.badRequest("id: 2-61 lowercase letters, numbers or underscores", [{ field: "id" }]);
    if (await getDb().prepare("SELECT 1 AS x FROM heritage_sources WHERE id = ?").get(id)) throw ApiError.conflict("A source with this id already exists");
    const s = sourceInput(input, true);
    const now = nowIso();
    await getDb().prepare(`INSERT INTO heritage_sources (id, work, category, title, translator, edition, publisher, place, year, url, licence, licence_note, original_public_domain, notes, status, seeded, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'listed', 0, ?, ?, ?)`)
        .run(id, s.work, s.category, s.title || "", s.translator || "", s.edition || "", s.publisher || "", s.place || "", s.year || "", s.url || "", s.licence,
            s.licenceNote || "", s.originalPublicDomain ? 1 : 0, s.notes || "", actor, now, now);
    await Decisions.record({ subjectType: "source", subjectId: id, action: "created", actor, authority: "heritage.edit", evidence: s });
    return sourceShape(await sourceRow(id));
};

const updateSource = async (id, input, actor) => {
    const before = await sourceRow(id);
    const s = sourceInput(input, false);
    if (!Object.keys(s).length) throw ApiError.badRequest("Nothing to change");
    const sets = Object.entries(s).map(([k]) => `${COLUMN[k] || k} = ?`);
    const vals = Object.entries(s).map(([k, v]) => (k === "originalPublicDomain" ? (v ? 1 : 0) : v));
    await getDb().prepare(`UPDATE heritage_sources SET ${sets.join(", ")}, updated_at = ? WHERE id = ?`).run(...vals, nowIso(), id);
    const changed = Object.fromEntries(Object.keys(s).map((k) => [k, { from: sourceShape(before)[k], to: s[k] }]));
    await Decisions.record({ subjectType: "source", subjectId: id, action: s.status === "withdrawn" ? "withdrawn" : "edited", actor, authority: "heritage.edit", reason: text(input.note, "note", 300), evidence: changed });
    return sourceShape(await sourceRow(id));
};

// ---------------- Records ----------------

const recordRow = async (id) => {
    if (typeof id !== "string" || !ID_RE.test(id)) throw ApiError.notFound("Record not found");
    const row = await getDb().prepare("SELECT * FROM heritage_records WHERE id = ?").get(id);
    if (!row) throw ApiError.notFound("Record not found");
    return row;
};

/** The text of a record version from the console's input, on top of the current one. */
const recordContent = async (input, current) => {
    const c = current || { reference: "", recordType: "text", nature: "smriti", original: "", transliteration: "", translation: "", translator: "", translatorNotes: [],
        commentary: "", commentaryBy: "", context: "", alternatives: [], items: [], language: "en", url: "", retrievedAt: "", checked: "", teamNote: "", concepts: [] };
    const out = { ...c };
    if (input.recordType !== undefined || !current) out.recordType = oneOf(input.recordType, "recordType", K.RECORD_TYPE_KEYS);
    if (input.nature !== undefined || !current) out.nature = oneOf(input.nature, "nature", K.NATURE_KEYS);
    const fields = [["reference", K.LIMITS.reference], ["original", K.LIMITS.original], ["transliteration", K.LIMITS.original], ["translation", K.LIMITS.translation],
        ["translator", 200], ["commentary", K.LIMITS.commentary], ["commentaryBy", 200], ["context", K.LIMITS.context], ["checked", K.LIMITS.note], ["teamNote", K.LIMITS.note]];
    for (const [f, max] of fields) if (input[f] !== undefined) out[f] = text(input[f], f, max);
    if (input.language !== undefined) out.language = text(input.language, "language", 12, { optional: false });
    if (input.url !== undefined) out.url = url(input.url);
    if (input.retrievedAt !== undefined) {
        out.retrievedAt = text(input.retrievedAt, "retrievedAt", 10);
        if (out.retrievedAt && !/^\d{4}-\d{2}-\d{2}$/.test(out.retrievedAt)) throw ApiError.badRequest("retrievedAt is a date (YYYY-MM-DD)", [{ field: "retrievedAt" }]);
    }
    if (input.items !== undefined) {
        if (out.recordType !== "enumeration") throw ApiError.badRequest("Only a tradition's list has items", [{ field: "items" }]);
        if (!Array.isArray(input.items) || input.items.length > 60) throw ApiError.badRequest("items: a list of at most 60", [{ field: "items" }]);
        out.items = input.items.map((v, i) => text(v, `items[${i}]`, 120, { optional: false }));
    }
    if (input.translatorNotes !== undefined) {
        if (!Array.isArray(input.translatorNotes) || input.translatorNotes.length > 20) throw ApiError.badRequest("translatorNotes: a list of at most 20", [{ field: "translatorNotes" }]);
        out.translatorNotes = input.translatorNotes.map((n, i) => ({ term: text(n?.term, `translatorNotes[${i}].term`, 80, { optional: false }), note: text(n?.note, `translatorNotes[${i}].note`, 300, { optional: false }) }));
    }
    if (input.alternatives !== undefined) {
        if (!Array.isArray(input.alternatives) || input.alternatives.length > K.LIMITS.alternatives) throw ApiError.badRequest(`alternatives: a list of at most ${K.LIMITS.alternatives}`, [{ field: "alternatives" }]);
        out.alternatives = input.alternatives.map((a, i) => ({
            tradition: text(a?.tradition, `alternatives[${i}].tradition`, 120, { optional: false }),
            summary: text(a?.summary, `alternatives[${i}].summary`, 1000, { optional: false }),
            source: text(a?.source, `alternatives[${i}].source`, 300)
        }));
    }
    if (input.concepts !== undefined || !current) {
        out.concepts = list(input.concepts, "concepts", 12, 41);
        if (!out.concepts.length) throw ApiError.badRequest("Link the record to at least one concept", [{ field: "concepts" }]);
        await conceptKeysExist(out.concepts, "concepts");
    }
    if (out.translation && !out.translator) throw ApiError.badRequest("Name the translator of the translation", [{ field: "translator" }]);
    if (out.commentary && !out.commentaryBy) throw ApiError.badRequest("Name whose commentary this is", [{ field: "commentaryBy" }]);
    if (out.recordType === "text") {
        // B section 9: never a passage without its reference, or one nobody read in a named edition.
        if (!out.reference) throw ApiError.badRequest("A text needs its reference (chapter and verse)", [{ field: "reference" }]);
        if (!out.original && !out.translation) throw ApiError.badRequest("A text needs the original or a translation", [{ field: "original" }]);
        if (!out.url) throw ApiError.badRequest("Give the address where the text was read", [{ field: "url" }]);
        if (!out.checked) throw ApiError.badRequest("Say how the text was checked against the named edition", [{ field: "checked" }]);
    }
    return out;
};

const writeRecordConcepts = async (tx, id, keys) => {
    await tx.prepare("DELETE FROM heritage_record_concepts WHERE record_id = ?").run(id);
    for (const k of keys) await tx.prepare("INSERT INTO heritage_record_concepts (record_id, concept_key) VALUES (?, ?)").run(id, k);
};

const createRecord = async (input, actor) => {
    await ensureSeeded();
    const id = String(input.id || "").trim();
    if (!ID_RE.test(id)) throw ApiError.badRequest("id: 2-61 lowercase letters, numbers or underscores", [{ field: "id" }]);
    if (await getDb().prepare("SELECT 1 AS x FROM heritage_records WHERE id = ?").get(id)) throw ApiError.conflict("A record with this id already exists");
    const source = await sourceRow(String(input.sourceId || ""));
    if (source.status === "withdrawn") throw ApiError.badRequest("This source was withdrawn", [{ field: "sourceId" }]);
    const content = await recordContent(input, null);
    const now = nowIso();
    await getDb().transaction(async (tx) => {
        await tx.prepare(`INSERT INTO heritage_records (id, source_id, reference, record_type, nature, version, approved_version, status, verification, seeded, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, NULL, 'draft', ?, 0, ?, ?, ?)`).run(id, source.id, content.reference, content.recordType, content.nature, content.checked ? "source_checked" : "unverified", actor, now, now);
        await tx.prepare("INSERT INTO heritage_versions (entity, entity_id, version, content, change_note, created_by, created_at) VALUES ('record', ?, 1, ?, ?, ?, ?)")
            .run(id, JSON.stringify(content), text(input.note, "note", 300) || "Created", actor, now);
        await writeRecordConcepts(tx, id, content.concepts);
        await Decisions.record({ subjectType: "record", subjectId: id, action: "created", actor, authority: "heritage.edit", reason: input.note || "", evidence: { source: source.id, reference: content.reference } }, tx);
    });
    return getRecord(id);
};

const saveRecord = async (id, input, actor) => {
    await ensureSeeded();
    const row = await recordRow(id);
    if (input.version !== undefined && Number(input.version) !== Number(row.version)) {
        throw ApiError.conflict(`This record changed since you opened it (version ${row.version} now). Reload it first.`);
    }
    const current = parse((await versionRow("record", id, row.version))?.content, {});
    const content = await recordContent(input, current);
    if (JSON.stringify(content) === JSON.stringify(current)) throw ApiError.badRequest("Nothing changed");
    const version = Number(row.version) + 1;
    const now = nowIso();
    const note = text(input.note, "note", 300) || "Edited";
    await getDb().transaction(async (tx) => {
        await tx.prepare("INSERT INTO heritage_versions (entity, entity_id, version, content, change_note, created_by, created_at) VALUES ('record', ?, ?, ?, ?, ?, ?)")
            .run(id, version, JSON.stringify(content), note, actor, now);
        await tx.prepare("UPDATE heritage_records SET version = ?, status = 'draft', reference = ?, record_type = ?, nature = ?, verification = ?, updated_at = ? WHERE id = ?")
            .run(version, content.reference, content.recordType, content.nature, content.checked ? "source_checked" : "unverified", now, id);
        await writeRecordConcepts(tx, id, content.concepts);
        await Decisions.record({ subjectType: "record", subjectId: id, action: "edited", actor, authority: "heritage.edit", reason: note, evidence: { version } }, tx);
    });
    return getRecord(id);
};

const listRecords = async ({ concept, source, status } = {}) => {
    await ensureSeeded();
    const where = [];
    const args = [];
    if (concept) { where.push("EXISTS (SELECT 1 FROM heritage_record_concepts rc WHERE rc.record_id = r.id AND rc.concept_key = ?)"); args.push(String(concept)); }
    if (source) { where.push("r.source_id = ?"); args.push(String(source)); }
    if (status && K.STATUSES.includes(status)) { where.push("r.status = ?"); args.push(status); }
    const rows = await getDb().prepare(`SELECT r.*, v.content, s.work, s.translator AS s_translator, s.year AS s_year, s.licence AS s_licence FROM heritage_records r
        JOIN heritage_versions v ON v.entity = 'record' AND v.entity_id = r.id AND v.version = r.version JOIN heritage_sources s ON s.id = r.source_id
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY s.work, r.reference, r.id`).all(...args);
    return rows.map((r) => {
        const c = parse(r.content, {});
        return { id: r.id, sourceId: r.source_id, work: r.work, sourceTranslator: r.s_translator, sourceYear: r.s_year, licence: r.s_licence, reference: c.reference, recordType: c.recordType, nature: c.nature,
            status: r.status, version: Number(r.version), approvedVersion: r.approved_version === null ? null : Number(r.approved_version), verification: r.verification,
            concepts: c.concepts || [], excerpt: String(c.translation || c.original || c.commentary || "").slice(0, 160) };
    });
};

const getRecord = async (id) => {
    const row = await recordRow(id);
    const source = await getDb().prepare("SELECT * FROM heritage_sources WHERE id = ?").get(row.source_id);
    const latest = parse((await versionRow("record", id, row.version))?.content, {});
    const approved = row.approved_version ? parse((await versionRow("record", id, row.approved_version))?.content, {}) : null;
    const Review = require("./review");
    return {
        ...recordShape(row, latest, source),
        approved: approved ? { version: Number(row.approved_version), ...approved } : null,
        versions: await Decisions.withNames(await versionsOf("record", id), "by"),
        reviews: await Review.reviewsOf("record", id),
        decisions: await Decisions.list({ subjectType: "record", subjectId: id, limit: 30 })
    };
};

module.exports = {
    ensureSeeded, SEED_VERSION, parse, versionRow, conceptRow, recordRow, sourceRow, conceptShape, sourceShape, fieldOfConcept, fieldOfRecord, basisOfConcept,
    listConcepts, getConcept, createConcept, saveConcept, listSources, createSource, updateSource, listRecords, getRecord, createRecord, saveRecord, KEY_RE
};
