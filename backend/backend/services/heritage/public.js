/**
 * What members may read of the heritage knowledge: approved versions only, never drafts, versions in
 * review or withdrawn items (B section 9; A section 18).
 *
 * A record's translation and commentary are shown only when its source's licence allows it
 * (catalogue.js LICENCES); otherwise members get the citation and the address to read it. The original of
 * an ancient text is shown when the source marks it public domain. Reviewer information is the reviewer's
 * public credit when they gave one, otherwise their field.
 *
 * Setu Guide (switch heritage_guide, off by default): a member's question about the meaning of a concept
 * ("what is Grihastha", "saptapadi ka matlab") is answered from the approved description and an approved
 * source, labelled as a traditional interpretation. Nothing here is generated, and nothing prescribes.
 */
const { getDb } = require("../../db");
const ApiError = require("../../utils/ApiError");
const K = require("./catalogue");
const Knowledge = require("./knowledge");
const Links = require("./links");

const parse = Knowledge.parse;
const label = (list, key) => list.find((x) => x.key === key)?.label || key;

const approvedConceptRows = () => getDb().prepare(`SELECT c.*, v.content FROM heritage_concepts c
    JOIN heritage_versions v ON v.entity = 'concept' AND v.entity_id = c.key AND v.version = c.approved_version
    WHERE c.approved_version IS NOT NULL AND c.status <> 'withdrawn' ORDER BY c.position`).all();

const basisOf = (key) => K.BASES.find((b) => b.key === key) || K.BASES[0];

/** Reviewer credits of an approved version: their public credit, or their field. */
const creditsOf = async (entity, id, version) => {
    const rows = await getDb().prepare(`SELECT r.reviewer_id, r.field, hr.public_credit FROM heritage_reviews r LEFT JOIN heritage_reviewers hr ON hr.user_id = r.reviewer_id
        WHERE r.entity = ? AND r.entity_id = ? AND r.version = ? AND r.verdict = 'approve' ORDER BY r.created_at`).all(entity, String(id), version);
    const seen = new Set();
    const out = [];
    for (const r of rows) {
        if (seen.has(r.reviewer_id)) continue;
        seen.add(r.reviewer_id);
        out.push(r.public_credit ? r.public_credit : `A reviewer Sambandh appointed (${label(K.FIELDS, r.field).toLowerCase()})`);
    }
    return out;
};

const conceptPublic = (row, content, approvedKeys) => {
    const shape = Knowledge.conceptShape(row, content);
    const d = shape.detail || {};
    return {
        key: shape.key, kind: shape.kind, kindLabel: label(K.KINDS, shape.kind), basis: basisOf(shape.basis),
        label: shape.label, devanagari: shape.devanagari, iast: shape.iast, summary: shape.summary,
        share: d.share || null, order: d.order || null, lifeStage: d.lifeStage || null, themes: d.themes || [],
        sections: K.SAMSKARA_SECTIONS.filter((s) => d.sections?.[s.key]).map((s) => ({ key: s.key, label: s.label, text: d.sections[s.key] })),
        safety: d.safety || null,
        members: (d.members || []).filter((k) => approvedKeys.has(k)),
        related: (shape.related || []).filter((k) => approvedKeys.has(k))
    };
};

/** All approved concepts, by kind (GET /api/heritage/concepts). */
const concepts = async () => {
    await Knowledge.ensureSeeded();
    const rows = await approvedConceptRows();
    const keys = new Set(rows.map((r) => r.key));
    const items = rows.map((r) => conceptPublic(r, parse(r.content, {}), keys));
    return {
        note: K.PUBLIC_NOTE,
        kinds: K.KINDS.map((k) => ({ key: k.key, label: k.label, basis: basisOf(k.basis), items: items.filter((c) => c.kind === k.key) })).filter((k) => k.items.length)
    };
};

const recordPublic = async (r) => {
    const c = parse(r.content, {});
    const shows = K.licenceShows(r.s_licence);
    return {
        id: r.id, reference: c.reference, citation: `${r.s_work} ${c.reference}`.trim(), recordType: c.recordType, nature: { key: c.nature, label: label(K.NATURES, c.nature) },
        source: { work: r.s_work, category: label(K.CATEGORIES, r.s_category), title: r.s_title, translator: r.s_translator, edition: r.s_edition, publisher: r.s_publisher, place: r.s_place, year: r.s_year, url: r.s_url },
        original: r.s_original_pd ? c.original || "" : "",
        transliteration: shows ? c.transliteration || "" : "",
        translation: shows ? c.translation || "" : "",
        translator: c.translator || "",
        translatorNotes: shows ? c.translatorNotes || [] : [],
        commentary: shows ? c.commentary || "" : "", commentaryBy: shows ? c.commentaryBy || "" : "",
        items: c.recordType === "enumeration" ? c.items || [] : [],
        context: c.context || "", alternatives: c.alternatives || [], readAt: c.url || r.s_url || "",
        licence: { key: r.s_licence, label: label(K.LICENCES, r.s_licence), shown: shows },
        reviewedBy: await creditsOf("record", r.id, Number(r.approved_version))
    };
};

const approvedRecordsFor = async (key) => {
    const rows = await getDb().prepare(`SELECT r.*, v.content, s.work AS s_work, s.category AS s_category, s.title AS s_title, s.translator AS s_translator, s.edition AS s_edition,
            s.publisher AS s_publisher, s.place AS s_place, s.year AS s_year, s.url AS s_url, s.licence AS s_licence, s.original_public_domain AS s_original_pd
        FROM heritage_records r JOIN heritage_record_concepts rc ON rc.record_id = r.id
        JOIN heritage_versions v ON v.entity = 'record' AND v.entity_id = r.id AND v.version = r.approved_version
        JOIN heritage_sources s ON s.id = r.source_id
        WHERE rc.concept_key = ? AND r.approved_version IS NOT NULL AND r.status <> 'withdrawn' AND s.status <> 'withdrawn' ORDER BY s.category, s.work, r.reference`).all(key);
    const out = [];
    for (const r of rows) out.push(await recordPublic(r));
    return out;
};

/** One approved concept with its approved records (GET /api/heritage/concepts/:key). */
const concept = async (key) => {
    await Knowledge.ensureSeeded();
    if (typeof key !== "string" || !Knowledge.KEY_RE.test(key)) throw ApiError.notFound("Not found");
    const rows = await approvedConceptRows();
    const row = rows.find((r) => r.key === key);
    if (!row) throw ApiError.notFound("Not found");
    const keys = new Set(rows.map((r) => r.key));
    const out = conceptPublic(row, parse(row.content, {}), keys);
    const labels = Object.fromEntries(rows.map((r) => [r.key, parse(r.content, {}).label || r.key]));
    return {
        ...out,
        members: out.members.map((k) => ({ key: k, label: labels[k] })),
        related: out.related.map((k) => ({ key: k, label: labels[k] })),
        records: await approvedRecordsFor(key),
        reviewedBy: await creditsOf("concept", key, Number(row.approved_version)),
        note: K.PUBLIC_NOTE
    };
};

// ---------------- Setu Guide ----------------

const bare = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u0900-\u097f\s-]/g, " ").replace(/\s+/g, " ").trim();
/** "what is X", "what does X mean", "meaning of X", "explain X", "tell me about X", "X kya hai", "X ka matlab", "X क्या है". */
const ASKS = [
    /^(?:what|wat)\s+(?:is|are|r)\s+(?:the\s+|a\s+|an\s+)?(.{2,60}?)\s*$/,
    /^(?:what|wat)\s+(?:does|do)\s+(?:the\s+word\s+)?(.{2,60}?)\s+mean\s*$/,
    /^(?:the\s+)?meaning\s+of\s+(?:the\s+)?(.{2,60}?)\s*$/,
    /^(?:explain|define|describe)\s+(?:the\s+)?(.{2,60}?)\s*$/,
    /^tell\s+me\s+about\s+(?:the\s+)?(.{2,60}?)\s*$/,
    /^(.{2,60}?)\s+(?:kya|kia)\s+(?:hai|hota\s+hai|hoti\s+hai|h)\s*$/,
    /^(.{2,60}?)\s+(?:ka|ki|ke)\s+(?:matlab|arth|meaning)\s*(?:kya\s+hai)?\s*$/,
    /^(.{2,60}?)\s+क्या\s+(?:है|होता\s+है|होती\s+है)\s*$/,
    /^(.{2,60}?)\s+का\s+(?:अर्थ|मतलब)\s*(?:क्या\s+है)?\s*$/
];
const askedTerm = (message) => {
    const t = bare(message).replace(/\?+$/, "").trim();
    for (const re of ASKS) {
        const m = t.match(re);
        if (m) return m[1].replace(/^(?:the|a|an)\s+/, "").trim();
    }
    return null;
};
const namesOf = (key, c) => [key.replace(/_/g, " "), c.label, c.iast, c.devanagari].map(bare).filter((n) => n.length >= 3);

/**
 * The Guide's answer about a concept, or null. Only approved knowledge; the caller checks the switch and
 * that the message carries no safety signs first.
 */
const guideAnswer = async (message) => {
    const term = askedTerm(message);
    if (!term) return null;
    const rows = await approvedConceptRows();
    const row = rows.find((r) => namesOf(r.key, parse(r.content, {})).includes(term) || namesOf(r.key, parse(r.content, {})).includes(term.replace(/s$/, "")));
    if (!row) return null;
    const c = parse(row.content, {});
    const shape = Knowledge.conceptShape(row, c);
    const records = (await approvedRecordsFor(row.key)).filter((r) => r.translation);
    const first = records[0];
    const quote = first ? ` One source: ${first.citation}, in ${first.translator}'s translation${first.source.year ? ` (${first.source.year})` : ""}: "${first.translation}"` : "";
    const name = c.devanagari ? `${c.label} (${c.iast || row.key}, ${c.devanagari})` : c.label;
    const basis = basisOf(shape.basis);
    return {
        // The shape of the built-in definitions (services/guideEngine.js): a definition, never counted as coaching.
        intent: "chat", topic: `def:heritage:${row.key}`, part: "reply", lang: "en",
        reply: `${name}: ${c.summary}${quote} ${basis.note}`.replace(/\s+/g, " ").trim(),
        questions: [], suggestions: [], chips: [...require("../guideEngine").CHIPS], sources: records.map((r) => r.id), safety: { status: "pass", flags: [] },
        fallback_used: true, engine: "builtin", understood: true, matchedBy: "heritage"
    };
};

module.exports = { concepts, concept, guideAnswer, askedTerm, approvedForFormat: Links.approvedForFormat };
