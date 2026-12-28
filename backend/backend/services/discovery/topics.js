/**
 * The opportunity engine: candidate topics found by combining knowledge-base entities (discovery_topics).
 *
 * A topic is an opportunity, not a page. Most combinations of a place, a relationship mode and a language
 * do not deserve a page of their own: the same text with a city's name swapped in helps nobody and is
 * exactly what search engines treat as spam. So:
 *  - topics named in the owner's lists (one entity: a mode, a method, an interest...) are candidates;
 *  - combinations are recorded as needing evidence: a distinct search intention (queries people really
 *    type, from Search Console when it is connected) and facts that differ by place or group; until both
 *    exist no page is written for them;
 *  - communities and religious traditions are blocked: nothing is claimed about any of them before a
 *    reviewed source and a review by people from that group are recorded;
 *  - adult modes Sambandh does not offer are blocked.
 * The space of combinations the knowledge base allows is counted, not stored, and is reported apart from
 * the candidates so neither is mistaken for pages.
 */
const { getDb, nowIso } = require("../../db");
const { parseJson } = require("../../utils/helpers");
const Quality = require("./quality");

const MARRIAGE_MODES = ["mode:arranged-marriage", "mode:love-marriage", "mode:family-assisted-marriage", "mode:remarriage", "mode:senior-matrimony"];
const DATING_MODES = ["mode:serious-dating", "mode:slow-dating", "mode:friendship", "mode:activity-partners", "mode:long-term-relationships"];
const BIG_CITY = 1000000; // GeoNames population

const SINGLE = [
    { kind: "relationship_mode", hub: (e) => e.attributes.hub || "dating" },
    { kind: "discovery_method", hub: () => "ways-to-meet" },
    { kind: "astrology_concept", hub: () => "astrology" },
    { kind: "interest", hub: () => "interests", title: (e) => `Meeting people through ${e.name.toLowerCase()}` },
    { kind: "pen_topic", hub: () => "writing", title: (e) => `Writing about ${e.name.toLowerCase()}` },
    { kind: "event_type", hub: () => "events" },
    { kind: "profession_focus", hub: () => "professions", title: (e) => `Marriage and relationships for ${e.name.toLowerCase()}` },
    { kind: "career_level", hub: () => "professions", title: (e) => `Dating and marriage: ${e.name.toLowerCase()}` },
    { kind: "language", hub: () => "regions", title: (e) => `Marriage in ${e.name}-speaking families`, sensitivity: "cultural" },
    { kind: "tradition", hub: () => "communities", title: (e) => `Marriage in ${e.name}`, blocked: "A religious tradition: written only with reviewed sources and a recorded review by people from that tradition." },
    { kind: "community", hub: () => "communities", title: (e) => `Marriage customs: ${e.name}`, blocked: "A community: written only with reviewed sources and a recorded community review. Nothing is inferred about any person from a name, a photo or a place." }
];

const words = (s) => Quality.words(s).filter((w) => w.length > 2);

/** Evidence from Search Console queries (stored by searchConsole.js): queries containing every term. */
const matchQueries = (queries, terms) => {
    if (!queries.length || !terms.length) return { impressions: 0, queries: [] };
    const hits = queries.filter((q) => terms.every((t) => q.words.has(t)));
    return { impressions: hits.reduce((a, q) => a + q.impressions, 0), queries: hits.slice(0, 5).map((q) => q.query) };
};

const loadQueries = async () => {
    const row = await getDb().prepare("SELECT value FROM app_config WHERE key = 'discovery.gsc_queries'").get();
    const list = parseJson(row && row.value, { rows: [] }).rows || [];
    return list.map((r) => ({ query: r.query, impressions: Number(r.impressions) || 0, words: new Set(Quality.words(r.query)) }));
};

const EVIDENCE_IMPRESSIONS = 50; // 28 days of impressions for queries that name the combination

/** Builds every candidate topic from the knowledge base and the pages. Pure apart from the reads. */
const build = async () => {
    const db = getDb();
    const ents = (await db.prepare(`SELECT key, kind, name, parent_key, codes, attributes, sensitivity, status FROM kb_entities
        WHERE kind IN ('relationship_mode','discovery_method','astrology_concept','interest','pen_topic','event_type','profession_focus','career_level','language','tradition','community','country')
           OR (kind = 'admin1' AND key LIKE 'admin1:IN.%') OR (kind = 'city' AND codes LIKE '%"country":"IN"%')`).all())
        .map((e) => ({ ...e, codes: parseJson(e.codes, {}), attributes: parseJson(e.attributes, {}) }));
    const byKey = new Map(ents.map((e) => [e.key, e]));
    const pages = (await db.prepare("SELECT slug, status, content FROM discovery_pages WHERE status != 'withdrawn'").all()).map((p) => ({ ...p, content: parseJson(p.content, {}) }));
    const coverage = new Map();
    for (const p of pages) for (const t of p.content.topics || []) {
        const prev = coverage.get(t);
        if (!prev || (p.status === "published" && prev.status !== "published")) coverage.set(t, { slug: p.slug, status: p.status });
    }
    const queries = await loadQueries();
    const topics = [];
    const add = (t) => {
        const cov = coverage.get(t.key);
        let status = t.status;
        if (cov) status = cov.status === "published" ? "covered" : "drafted";
        topics.push({ ...t, status, page_slug: cov ? cov.slug : null });
    };

    for (const rule of SINGLE) {
        for (const e of ents.filter((x) => x.kind === rule.kind)) {
            const adultOff = e.sensitivity === "adult" && !e.attributes.offered;
            const blocked = rule.blocked || (adultOff ? "An adult topic Sambandh does not offer: not written." : "");
            add({
                key: `t:${e.key}`, hub: rule.hub(e), title: rule.title ? rule.title(e) : e.name, entity_keys: [e.key], intent: "informational",
                sensitivity: rule.sensitivity || e.sensitivity || "none", status: blocked ? "blocked" : "candidate", blocked_reason: blocked,
                evidence: { listed: true, source: "Owner's lists (27 Dec 2026)" }, priority: blocked ? 0 : 50
            });
        }
    }

    const states = ents.filter((e) => e.kind === "admin1");
    const cities = ents.filter((e) => e.kind === "city");
    const combo = (a, b, extra) => {
        const terms = [...new Set([...words(b.name).slice(0, 2), ...extra.terms])];
        const ev = matchQueries(queries, terms);
        const enough = ev.impressions >= EVIDENCE_IMPRESSIONS;
        add({
            key: `t:${a.key}@${b.key}`, hub: extra.hub, title: extra.title, entity_keys: [a.key, b.key], intent: "local", sensitivity: extra.sensitivity || "none",
            status: enough ? "candidate" : "needs_evidence", blocked_reason: enough ? "" : "Needs evidence that people search for this combination, and facts that differ there.",
            evidence: { listed: false, terms, impressions: ev.impressions, queries: ev.queries, needs: ["search demand", "facts that differ by place"], ...(extra.population ? { population: extra.population, populationSource: "GeoNames" } : {}) },
            priority: enough ? 40 + Math.min(40, Math.round(Math.log10(ev.impressions + 1) * 10)) : Math.round(Math.log10((extra.population || 1) + 1))
        });
    };
    for (const m of MARRIAGE_MODES.map((k) => byKey.get(k)).filter(Boolean)) {
        for (const s of states) combo(m, s, { hub: "regions", title: `${m.name} in ${s.name}`, sensitivity: "cultural", terms: words(m.name).filter((w) => w !== "marriage").concat(["marriage"]).slice(0, 2) });
    }
    for (const m of DATING_MODES.map((k) => byKey.get(k)).filter(Boolean)) {
        for (const c of cities.filter((x) => Number(x.attributes.population) >= BIG_CITY)) combo(m, c, { hub: "dating", title: `${m.name} in ${c.name}`, terms: words(m.name).slice(0, 1), population: Number(c.attributes.population) });
    }
    const matrimonial = byKey.get("mode:matrimonial");
    if (matrimonial) for (const c of cities) combo(matrimonial, c, { hub: "regions", title: `Matrimony in ${c.name}`, sensitivity: "cultural", terms: ["matrimony"], population: Number(c.attributes.population) });
    const nri = byKey.get("mode:nri-marriage");
    if (nri) for (const c of ents.filter((e) => e.kind === "country" && e.key !== "country:IN")) combo(nri, c, { hub: "marriage", title: `NRI marriage with a partner in ${c.name}`, sensitivity: "legal", terms: ["nri"] });

    // The space the knowledge base allows, counted and not stored.
    const counts = await db.prepare(`SELECT
        (SELECT COUNT(*) FROM kb_entities WHERE kind IN ('relationship_mode','discovery_method')) AS modes,
        (SELECT COUNT(*) FROM kb_entities WHERE kind IN ('admin1','admin2','city','country')) AS places,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'language') AS languages,
        (SELECT COUNT(*) FROM kb_entities WHERE kind IN ('profession_focus','occupation')) AS occupations`).get();
    const space = Number(counts.modes) * (Number(counts.places) + Number(counts.languages) + Number(counts.occupations));
    return { topics, space, counts: { modes: Number(counts.modes), places: Number(counts.places), languages: Number(counts.languages), occupations: Number(counts.occupations) } };
};

/** Rebuilds the candidate topics (an editor's rejection or merge is kept). */
const refresh = async () => {
    const db = getDb();
    const { topics, space, counts } = await build();
    const now = nowIso();
    for (let i = 0; i < topics.length; i += 150) {
        const slice = topics.slice(i, i + 150);
        const params = [];
        for (const t of slice) params.push(t.key, t.hub, t.title.slice(0, 200), JSON.stringify(t.entity_keys), t.intent, t.sensitivity, t.status, t.blocked_reason, JSON.stringify(t.evidence), t.page_slug, t.priority, now, now);
        await db.prepare(`INSERT INTO discovery_topics (key, hub, title, entity_keys, intent, sensitivity, status, blocked_reason, evidence, page_slug, priority, created_at, updated_at)
            VALUES ${slice.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}
            ON CONFLICT (key) DO UPDATE SET hub = excluded.hub, title = excluded.title, entity_keys = excluded.entity_keys, intent = excluded.intent, sensitivity = excluded.sensitivity,
            status = CASE WHEN discovery_topics.status IN ('rejected', 'merged') THEN discovery_topics.status ELSE excluded.status END,
            blocked_reason = excluded.blocked_reason, evidence = excluded.evidence, page_slug = excluded.page_slug, priority = excluded.priority, updated_at = excluded.updated_at`).run(...params);
    }
    await db.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES ('discovery.topic_space', ?, 'system', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
        .run(JSON.stringify({ space, counts, at: now }), now);
    return { topics: topics.length, space };
};

const summary = async () => {
    const db = getDb();
    const byStatus = await db.prepare("SELECT status, COUNT(*) AS n FROM discovery_topics GROUP BY status").all();
    const byHub = await db.prepare("SELECT hub, status, COUNT(*) AS n FROM discovery_topics GROUP BY hub, status").all();
    const spaceRow = await db.prepare("SELECT value FROM app_config WHERE key = 'discovery.topic_space'").get();
    return {
        byStatus: Object.fromEntries(byStatus.map((r) => [r.status, Number(r.n)])),
        byHub: byHub.map((r) => ({ hub: r.hub, status: r.status, count: Number(r.n) })),
        space: parseJson(spaceRow && spaceRow.value, null)
    };
};

const list = async ({ status, hub, q, limit = 50, offset = 0 } = {}) => {
    const where = [];
    const params = [];
    if (status) { where.push("status = ?"); params.push(status); }
    if (hub) { where.push("hub = ?"); params.push(hub); }
    if (q) { where.push("LOWER(title) LIKE ?"); params.push(`%${String(q).toLowerCase().slice(0, 60)}%`); }
    const sql = `SELECT * FROM discovery_topics ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY priority DESC, title LIMIT ? OFFSET ?`;
    const rows = await getDb().prepare(sql).all(...params, Math.min(200, Number(limit) || 50), Math.max(0, Number(offset) || 0));
    return rows.map((r) => ({ ...r, entity_keys: parseJson(r.entity_keys, []), evidence: parseJson(r.evidence, {}) }));
};

/** An editor rejects a topic (not worth a page) or merges it into another. */
const decide = async (key, { decision, into, note }, actor) => {
    if (!["rejected", "merged", "candidate"].includes(decision)) throw Object.assign(new Error("decision must be rejected, merged or candidate"), { status: 400 });
    await getDb().prepare("UPDATE discovery_topics SET status = ?, merged_into = ?, blocked_reason = ?, updated_at = ? WHERE key = ?")
        .run(decision, decision === "merged" ? String(into || "").slice(0, 200) : null, String(note || "").slice(0, 300), nowIso(), key);
    await getDb().prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(require("../../db").generateId(), actor.id, `discovery_topic_${decision}`, key.slice(0, 200), String(note || "").slice(0, 300), nowIso());
};

module.exports = { build, refresh, summary, list, decide, EVIDENCE_IMPRESSIONS };
