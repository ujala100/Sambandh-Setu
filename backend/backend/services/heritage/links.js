/**
 * Where the heritage foundations meet the rest of Sambandh (Phase II: "Integrate these foundations into
 * Setu, Pen classifications and approved competition themes"):
 *
 * - Utsav formats: a format linked to concepts (heritage_format_links) can have an event published only
 *   once each linked concept is approved (services/utsav/readiness.js, criterion "concept").
 * - Pen: a writer may choose up to three approved concepts as the themes of a publication
 *   (pen_publication_themes); readers see them with the approved description.
 */
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const K = require("./catalogue");
const Knowledge = require("./knowledge");
const Decisions = require("./decisions");

const parse = Knowledge.parse;
/** Kinds a writer may choose as themes: not the personal dimensions, nor the Ayurvedic constitution. */
const THEME_KINDS = K.KIND_KEYS.filter((k) => !["dimension", "prakriti"].includes(k));

const APPROVED = "c.approved_version IS NOT NULL AND c.status <> 'withdrawn'";

/** Approved concepts as { key: { label, devanagari, kind } } (the approved version's words). */
const approvedLabels = async (keys = null) => {
    if (keys && !keys.length) return {};
    const rows = await getDb().prepare(`SELECT c.key, c.kind, v.content FROM heritage_concepts c
        JOIN heritage_versions v ON v.entity = 'concept' AND v.entity_id = c.key AND v.version = c.approved_version
        WHERE ${APPROVED}${keys ? ` AND c.key IN (${keys.map(() => "?").join(", ")})` : ""} ORDER BY c.position`).all(...(keys || []));
    return Object.fromEntries(rows.map((r) => { const c = parse(r.content, {}); return [r.key, { key: r.key, kind: r.kind, label: c.label || r.key, devanagari: c.devanagari || "", iast: c.iast || "" }]; }));
};

// ---------------- Utsav formats ----------------

/** Linked concepts of a format not approved yet (readiness). */
const pendingFor = async (templateKey) => {
    await Knowledge.ensureSeeded();
    const rows = await getDb().prepare(`SELECT l.concept_key AS key, c.status, c.approved_version, v.content FROM heritage_format_links l
        JOIN heritage_concepts c ON c.key = l.concept_key JOIN heritage_versions v ON v.entity = 'concept' AND v.entity_id = c.key AND v.version = c.version
        WHERE l.template_key = ? ORDER BY c.position`).all(String(templateKey));
    return rows.filter((r) => r.approved_version === null || r.approved_version === undefined || r.status === "withdrawn")
        .map((r) => ({ key: r.key, label: parse(r.content, {}).label || r.key }));
};

/** Every link, for the console: formats with their concepts and whether each is approved. */
const formatLinks = async () => {
    await Knowledge.ensureSeeded();
    const rows = await getDb().prepare(`SELECT l.template_key, l.concept_key, l.seeded, c.status, c.approved_version, v.content FROM heritage_format_links l
        JOIN heritage_concepts c ON c.key = l.concept_key JOIN heritage_versions v ON v.entity = 'concept' AND v.entity_id = c.key AND v.version = c.version
        ORDER BY l.template_key, c.position`).all();
    const titles = new Map((await getDb().prepare("SELECT key, title FROM utsav_templates").all()).map((t) => [t.key, t.title]));
    const out = new Map();
    for (const r of rows) {
        if (!out.has(r.template_key)) out.set(r.template_key, { templateKey: r.template_key, title: titles.get(r.template_key) || r.template_key, concepts: [] });
        out.get(r.template_key).concepts.push({ key: r.concept_key, label: parse(r.content, {}).label || r.concept_key, approved: r.approved_version !== null && r.status !== "withdrawn", seeded: Boolean(r.seeded) });
    }
    return [...out.values()].map((f) => ({ ...f, ready: f.concepts.every((c) => c.approved) }));
};

const link = async (templateKey, conceptKey, actor, reason) => {
    await Knowledge.ensureSeeded();
    const t = await getDb().prepare("SELECT key FROM utsav_templates WHERE key = ?").get(String(templateKey));
    if (!t) throw ApiError.notFound("Format not found");
    await Knowledge.conceptRow(conceptKey);
    const res = await getDb().prepare("INSERT INTO heritage_format_links (template_key, concept_key, seeded, created_by, created_at) VALUES (?, ?, 0, ?, ?) ON CONFLICT (template_key, concept_key) DO NOTHING")
        .run(t.key, conceptKey, actor, nowIso());
    if (!res.changes) throw ApiError.conflict("Linked already");
    await Decisions.record({ subjectType: "format", subjectId: t.key, action: "linked", actor, authority: "heritage.edit", reason: String(reason || "").slice(0, 600), evidence: { concept: conceptKey } });
};

const unlink = async (templateKey, conceptKey, actor, reason) => {
    const why = String(reason || "").trim();
    if (why.length < 10) throw ApiError.badRequest("Say why the format no longer draws on this concept (at least 10 characters)", [{ field: "reason" }]);
    const res = await getDb().prepare("DELETE FROM heritage_format_links WHERE template_key = ? AND concept_key = ?").run(String(templateKey), String(conceptKey));
    if (!res.changes) throw ApiError.notFound("Not linked");
    await Decisions.record({ subjectType: "format", subjectId: templateKey, action: "unlinked", actor, authority: "heritage.edit", reason: why.slice(0, 600), evidence: { concept: conceptKey } });
};

/** Approved concepts of a format, for its public event page (members see what the format draws on). */
const approvedForFormat = async (templateKey) => {
    const keys = (await getDb().prepare("SELECT concept_key FROM heritage_format_links WHERE template_key = ?").all(String(templateKey))).map((r) => r.concept_key);
    return Object.values(await approvedLabels(keys));
};

// ---------------- Pen themes ----------------

/** The themes a writer may choose now (Pen config): approved concepts of the theme kinds. */
const penThemes = async () => Object.values(await approvedLabels()).filter((c) => THEME_KINDS.includes(c.kind))
    .map(({ key, label, devanagari, kind }) => ({ key, label, devanagari, kind }));

/**
 * Checks a writer's choice: at most three keys, each an approved theme. Returns the approved keys in order,
 * or undefined. `attached`: the publication's themes now. One of them withdrawn since the writer chose it is
 * dropped quietly, so an open draft keeps saving; a new choice must be approved.
 */
const themesFrom = async (value, { attached = [] } = {}) => {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) throw ApiError.badRequest("themes must be a list", [{ field: "themes" }]);
    const keys = [...new Set(value.map((v) => String(v || "").trim()).filter(Boolean))];
    if (keys.length > K.LIMITS.penThemes) throw ApiError.badRequest(`Choose at most ${K.LIMITS.penThemes} themes`, [{ field: "themes" }]);
    if (keys.some((k) => !Knowledge.KEY_RE.test(k))) throw ApiError.badRequest("Choose themes from the list", [{ field: "themes" }]);
    const approved = await approvedLabels(keys);
    const usable = (k) => Boolean(approved[k]) && THEME_KINDS.includes(approved[k].kind);
    if (keys.some((k) => !usable(k) && !attached.includes(k))) throw ApiError.badRequest("Choose themes from the list", [{ field: "themes" }]);
    return keys.filter(usable);
};

/** The theme keys stored for one publication, approved or not. */
const keysOf = async (publicationId) => (await getDb().prepare("SELECT concept_key FROM pen_publication_themes WHERE publication_id = ? ORDER BY position").all(String(publicationId))).map((r) => r.concept_key);

const writeThemes = async (tx, publicationId, keys) => {
    await tx.prepare("DELETE FROM pen_publication_themes WHERE publication_id = ?").run(publicationId);
    let i = 0;
    for (const k of keys) await tx.prepare("INSERT INTO pen_publication_themes (publication_id, concept_key, position) VALUES (?, ?, ?)").run(publicationId, k, i++);
};

/** Themes of these publications that are still approved: { publicationId: [{ key, label, devanagari }] }. */
const themesOf = async (ids) => {
    if (!ids.length) return {};
    const rows = await getDb().prepare(`SELECT t.publication_id, t.concept_key, v.content FROM pen_publication_themes t
        JOIN heritage_concepts c ON c.key = t.concept_key JOIN heritage_versions v ON v.entity = 'concept' AND v.entity_id = c.key AND v.version = c.approved_version
        WHERE ${APPROVED} AND t.publication_id IN (${ids.map(() => "?").join(", ")}) ORDER BY t.publication_id, t.position`).all(...ids);
    const out = {};
    for (const r of rows) { const c = parse(r.content, {}); (out[r.publication_id] ||= []).push({ key: r.concept_key, label: c.label || r.concept_key, devanagari: c.devanagari || "" }); }
    return out;
};

module.exports = { THEME_KINDS, approvedLabels, pendingFor, formatLinks, link, unlink, approvedForFormat, penThemes, themesFrom, keysOf, writeThemes, themesOf };
