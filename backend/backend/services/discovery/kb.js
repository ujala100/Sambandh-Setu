/**
 * The knowledge base: imports the knowledge files bundled with the code (data/kb) into kb_entities, in
 * batches that resume where the last one stopped (kb_imports), and keeps the source register
 * (kb_sources). Imports run as jobs (engine.js), a little at a time, inside a time budget.
 *
 * Only what a named source says is stored. GeoNames gives places and their codes, names and
 * populations as GeoNames records them; ESCO gives occupations and their ISCO-08 groups. Communities and
 * religious traditions are research subjects: names only, status research_pending, and no claim about
 * any of them until a person records a reviewed source.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { getDb, nowIso } = require("../../db");
const taxonomy = require("../../data/kb/taxonomy");

const DIR = path.join(__dirname, "..", "..", "data", "kb");
const RETRIEVED = "2026-12-27T00:00:00.000Z";

/** The source register's fixed entries. Sources cited by guides are added by the link checks. */
const SOURCES = [
    { id: "src-directives", url: "internal:docs/master/DIRECTIVE_2026-12-27_ONE_CRORE_DISCOVERY.md", title: "Owner's discovery directives of 27 December 2026", publisher: "Sambandh", licence: "Internal",
        geography: "Global", used_for: "The taxonomy's lists: relationship modes, discovery methods, interests, Pen topics, events, career levels and the research subjects", confidence: "high", review_status: "reviewed",
        notes: "Names only. The communities and traditions named here are research subjects, not a classification." },
    { id: "src-geonames", url: "https://www.geonames.org/export/", title: "GeoNames geographical database (countryInfo, admin1CodesASCII, admin2Codes, cities15000, alternate names for India)", publisher: "GeoNames",
        licence: "CC BY 4.0", geography: "Global", used_for: "Countries, first- and second-level divisions, cities of 15,000 people or more, Indian-language and historical place names", confidence: "high", review_status: "reviewed",
        notes: "Downloaded from download.geonames.org/export/dump on 27 Dec 2026. Populations are GeoNames' figures, shown as such." },
    { id: "src-geonames-in", url: "https://download.geonames.org/export/dump/IN.zip", title: "GeoNames: every feature recorded for India (IN.zip)", publisher: "GeoNames", licence: "CC BY 4.0", geography: "India",
        used_for: "Subdistricts (tehsils, taluks, mandals as GeoNames names them), localities and sections of cities, named regions and coasts, and towns with a GeoNames population under 15,000",
        confidence: "medium", review_status: "unreviewed", retrieved_at: "2026-12-28T00:00:00.000Z",
        notes: "Downloaded on 28 Dec 2026; built into data/kb/geo-in-places.json by scripts/build-kb-india.js. GeoNames is edited by its users: names, codes and populations are as it records them, not checked by us. Villages without a population are not imported (the Local Government Directory is the authority for villages, X-22)." },
    { id: "src-glottolog", url: "https://doi.org/10.5281/zenodo.18840935", title: "Glottolog 5.4: languoid table (Hammarstr\u00f6m, Forkel, Haspelmath and Bank, 2026)",
        publisher: "Max Planck Institute for Evolutionary Anthropology, Leipzig", licence: "CC BY 4.0", geography: "India",
        used_for: "Languages Glottolog links to India, their dialects and their language families, with Glottolog's codes and the ISO 639-3 code where Glottolog gives one",
        confidence: "high", review_status: "unreviewed", retrieved_at: "2026-12-28T00:00:00.000Z",
        notes: "Glottolog 5.4 (released 10 Nov 2026), downloaded from Zenodo on 28 Dec 2026; built into data/kb/languages-glottolog-in.json by scripts/build-kb-languages.js. Bookkeeping entries are left out. Facts only: no topic or page is made from these kinds, and the ISO 639-3 codes are never offered as a download (SIL's terms for the code set)." },
    { id: "src-isco", url: "https://ec.europa.eu/esco/api", title: "ISCO-08 groups as published in the ESCO classification", publisher: "European Commission (ESCO); ISCO-08 by the International Labour Organization",
        licence: "European Commission reuse policy (Decision 2011/833/EU); ESCO's own licence page to confirm", geography: "Global", used_for: "Occupation groups (major, sub-major, minor and unit groups)", confidence: "high", review_status: "unreviewed" },
    { id: "src-esco", url: "https://esco.ec.europa.eu/en/classification/occupation_main", title: "ESCO occupations", publisher: "European Commission",
        licence: "European Commission reuse policy (Decision 2011/833/EU); ESCO's own licence page to confirm", geography: "Global (European origin)", used_for: "Occupations and their ISCO-08 codes", confidence: "high", review_status: "unreviewed" },
    { id: "src-iso639", url: "https://www.loc.gov/standards/iso639-2/php/code_list.php", title: "ISO 639 language codes", publisher: "Library of Congress (ISO 639-2 Registration Authority)", licence: "Codes free to use",
        geography: "Global", used_for: "Language codes", confidence: "high", review_status: "unreviewed" },
    { id: "src-isic", url: "https://unstats.un.org/unsd/classifications/Econ/isic", title: "ISIC Rev. 4 sections", publisher: "United Nations Statistics Division", licence: "UN terms of use",
        geography: "Global", used_for: "Industry sections", confidence: "high", review_status: "unreviewed" },
    { id: "src-lgd", url: "https://lgdirectory.gov.in/", title: "Local Government Directory (villages, blocks, local bodies)", publisher: "Ministry of Panchayati Raj, Government of India", licence: "To confirm (Government Open Data Licence - India, if published through data.gov.in)",
        geography: "India", used_for: "Villages and localities: not imported yet", confidence: "high", review_status: "not_retrieved", retrieved_at: null,
        notes: "Needs a data.gov.in API key or a bulk download the owner arranges. Nothing below district level is in the knowledge base until then." },
    { id: "src-nco", url: "https://www.ncs.gov.in/", title: "National Classification of Occupations 2015 (India)", publisher: "Ministry of Labour and Employment, Government of India", licence: "To confirm",
        geography: "India", used_for: "Indian occupation titles: not imported yet", confidence: "high", review_status: "not_retrieved", retrieved_at: null }
];

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8"));
const fileHash = (file) => crypto.createHash("sha256").update(fs.readFileSync(path.join(DIR, file))).digest("hex").slice(0, 16);

let indianNames = null;
const namesFor = (geonameId) => {
    if (!indianNames) indianNames = readJson("geo-names-IN.json");
    return indianNames[String(geonameId)] || [];
};

/** The import plan, in order: small and most used first. Each maps one record of a file to an entity. */
const FILES = [
    { file: "taxonomy", load: () => taxonomy.entities(), hash: () => crypto.createHash("sha256").update(JSON.stringify(taxonomy.entities())).digest("hex").slice(0, 16), map: (e) => e },
    { file: "geo-countries.json", map: ([iso2, iso3, name, continent, capital, gid, languages]) => ({ kind: "country", key: `country:${iso2}`, name, parent: `continent:${continent}`,
        codes: { iso2, iso3, geonames: gid }, attributes: { capital, languages: String(languages || "").split(",").filter(Boolean) }, source: "src-geonames" }) },
    { file: "geo-admin1.json", map: ([code, name, ascii, gid]) => ({ kind: "admin1", key: `admin1:${code}`, name, ascii, parent: `country:${code.split(".")[0]}`, codes: { geonames: gid, code },
        names: code.startsWith("IN.") ? namesFor(gid) : [], source: "src-geonames" }) },
    { file: "occupations-isco.json", map: ([code, title]) => ({ kind: "isco_group", key: `isco:${code}`, name: title, parent: code.length > 1 ? `isco:${code.slice(0, -1)}` : null,
        codes: { isco08: code }, attributes: { level: code.length }, source: "src-isco" }) },
    { file: "occupations-esco.json", map: ([id, title, code, broader]) => ({ kind: "occupation", key: `occupation:${id}`, name: title, parent: broader ? `occupation:${broader}` : `isco:${String(code).split(".")[0]}`,
        codes: { esco: id, code }, source: "src-esco" }) },
    { file: "geo-cities.json", map: ([gid, name, ascii, country, a1, a2, feature, population, timezone]) => ({ kind: "city", key: `place:${gid}`, name, ascii,
        parent: a2 ? `admin2:${country}.${a1}.${a2}` : `admin1:${country}.${a1}`, codes: { geonames: gid, country, feature },
        attributes: { population, timezone, populationSource: "GeoNames" }, names: country === "IN" ? namesFor(gid) : [], source: "src-geonames" }) },
    { file: "geo-admin2.json", map: ([code, name, ascii, gid]) => ({ kind: "admin2", key: `admin2:${code}`, name, ascii, parent: `admin1:${code.split(".").slice(0, 2).join(".")}`,
        codes: { geonames: gid, code }, names: code.startsWith("IN.") ? namesFor(gid) : [], source: "src-geonames" }) },
    // India below the districts (scripts/build-kb-india.js). Facts only: no topic is made from these kinds.
    { file: "geo-in-places.json", map: ([gid, kind, name, ascii, a1, a2, a3, feature, population]) => {
        const admin2 = a2 ? `admin2:IN.${a1}.${a2}` : null;
        const inside = a3 && kind !== "admin3" ? `admin3:IN.${a1}.${a2}.${a3}` : admin2 || (a1 && a1 !== "00" ? `admin1:IN.${a1}` : "country:IN");
        if (kind === "admin3") return { kind, key: `admin3:IN.${a1}.${a2}.${a3}`, name, ascii, parent: admin2, codes: { geonames: gid, code: `IN.${a1}.${a2}.${a3}`, feature }, source: "src-geonames-in" };
        if (kind === "region") return { kind, key: `region:${gid}`, name, ascii, parent: inside, codes: { geonames: gid, feature }, source: "src-geonames-in" };
        return { kind, key: `place:${gid}`, name, ascii, parent: inside, codes: { geonames: gid, country: "IN", feature },
            attributes: population ? { population, populationSource: "GeoNames" } : {}, source: "src-geonames-in" };
    } },
    // Languages Glottolog links to India, with their dialects and families (scripts/build-kb-languages.js). Facts only: these kinds are
    // not "language", so services/discovery/topics.js makes no topic from them.
    { file: "languages-glottolog-in.json", map: ([code, kind, name, parent, iso, lat, lon, onlyIndia]) => ({ kind, key: `glottolog:${code}`, name, parent: parent ? `glottolog:${parent}` : null,
        codes: { glottocode: code, ...(iso ? { iso639_3: iso } : {}) },
        attributes: { ...(lat !== null && lon !== null ? { lat, lon } : {}), ...(kind === "language_family" ? {} : { onlyIndia: onlyIndia === true }) }, source: "src-glottolog" }) }
];

const BATCH = 200;
const COLS = "key, kind, name, ascii_name, parent_key, codes, names, attributes, sensitivity, status, source_id, created_at, updated_at";
const UPSERT_TAIL = ` ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, name = excluded.name, ascii_name = excluded.ascii_name, parent_key = excluded.parent_key,
    codes = excluded.codes, names = excluded.names, attributes = excluded.attributes, sensitivity = excluded.sensitivity,
    status = CASE WHEN kb_entities.status = 'research_pending' AND excluded.status = 'research_pending' THEN kb_entities.status WHEN kb_entities.status IN ('retired', 'reviewed') THEN kb_entities.status ELSE excluded.status END,
    source_id = excluded.source_id, updated_at = excluded.updated_at`;

const upsertBatch = async (db, entities, at) => {
    if (!entities.length) return;
    const rows = entities.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
    const params = [];
    for (const e of entities) {
        params.push(e.key, e.kind, String(e.name).slice(0, 300), String(e.ascii || e.ascii_name || "").slice(0, 300), e.parent || null,
            JSON.stringify(e.codes || {}), JSON.stringify(e.names || []), JSON.stringify(e.attributes || {}), e.sensitivity || "none", e.status || "sourced", e.source || null, at, at);
    }
    await db.prepare(`INSERT INTO kb_entities (${COLS}) VALUES ${rows}${UPSERT_TAIL}`).run(...params);
};

const ensureSources = async () => {
    const db = getDb();
    const now = nowIso();
    for (const s of SOURCES) {
        await db.prepare(`INSERT INTO kb_sources (id, url, title, publisher, licence, geography, used_for, confidence, review_status, retrieved_at, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET url = excluded.url, title = excluded.title, publisher = excluded.publisher, licence = excluded.licence, geography = excluded.geography,
            used_for = excluded.used_for, confidence = excluded.confidence, notes = excluded.notes, updated_at = excluded.updated_at`)
            .run(s.id, s.url, s.title, s.publisher || "", s.licence || "", s.geography || "", s.used_for || "", s.confidence || "medium", s.review_status || "unreviewed",
                s.retrieved_at === null ? null : (s.retrieved_at || RETRIEVED), s.notes || "", now, now);
    }
};

/**
 * Imports for at most `budgetMs`, resuming each file where it stopped. Returns what was done and whether
 * anything is left. A file whose content changed since its import is imported again from the start.
 */
const importStep = async ({ budgetMs = 15000, batch = BATCH } = {}) => {
    const db = getDb();
    const started = Date.now();
    await ensureSources();
    const out = [];
    let more = false;
    for (const f of FILES) {
        const h = f.hash ? f.hash() : fileHash(f.file);
        let state = await db.prepare("SELECT * FROM kb_imports WHERE file = ?").get(f.file);
        if (state && state.file_hash === h && state.status === "done") { out.push({ file: f.file, status: "done", done: state.done, total: state.total }); continue; }
        if (Date.now() - started > budgetMs) { more = true; out.push({ file: f.file, status: state ? state.status : "pending", done: state ? state.done : 0, total: state ? state.total : 0 }); continue; }
        const records = f.load ? f.load() : readJson(f.file);
        let done = state && state.file_hash === h ? state.done : 0;
        const now = nowIso();
        if (!state) await db.prepare("INSERT INTO kb_imports (file, total, done, file_hash, status, updated_at) VALUES (?, ?, 0, ?, 'running', ?) ON CONFLICT (file) DO NOTHING").run(f.file, records.length, h, now);
        else if (state.file_hash !== h) await db.prepare("UPDATE kb_imports SET total = ?, done = 0, file_hash = ?, status = 'running', last_error = '', updated_at = ? WHERE file = ?").run(records.length, h, now, f.file);
        try {
            while (done < records.length && Date.now() - started <= budgetMs) {
                const slice = records.slice(done, done + batch).map(f.map);
                await upsertBatch(db, slice, nowIso());
                done += slice.length;
                await db.prepare("UPDATE kb_imports SET done = ?, total = ?, status = ?, updated_at = ? WHERE file = ?")
                    .run(done, records.length, done >= records.length ? "done" : "running", nowIso(), f.file);
            }
        } catch (error) {
            await db.prepare("UPDATE kb_imports SET status = 'failed', last_error = ?, updated_at = ? WHERE file = ?").run(String(error.message || error).slice(0, 500), nowIso(), f.file);
            throw error;
        }
        if (done < records.length) more = true;
        out.push({ file: f.file, status: done >= records.length ? "done" : "running", done, total: records.length });
    }
    return { files: out, more };
};

/** What the database takes on Postgres, measured by Postgres itself; null on SQLite (tests, local runs). */
const storage = async (db) => {
    if (!db.isPostgres) return null;
    try {
        const r = await db.prepare(`SELECT pg_database_size(current_database()) AS total,
            pg_total_relation_size('kb_entities') AS kb, pg_total_relation_size('discovery_topics') AS topics`).get();
        return { databaseBytes: Number(r.total), kbBytes: Number(r.kb), topicsBytes: Number(r.topics) };
    } catch {
        return null;
    }
};

/** Counts by kind and status, each file's import progress, and the storage used. */
const summary = async () => {
    const db = getDb();
    const kinds = await db.prepare("SELECT kind, status, COUNT(*) AS n FROM kb_entities GROUP BY kind, status ORDER BY kind").all();
    const imports = await db.prepare("SELECT file, total, done, status, last_error, updated_at FROM kb_imports").all();
    const byFile = new Map(imports.map((i) => [i.file, i]));
    const india = await db.prepare(`SELECT
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'admin1' AND key LIKE 'admin1:IN.%') AS states,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'admin2' AND key LIKE 'admin2:IN.%') AS districts,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'city' AND codes LIKE '%"country":"IN"%') AS cities,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'admin3' AND key LIKE 'admin3:IN.%') AS subdistricts,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'town') AS towns,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'locality') AS localities,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'region') AS regions,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'languoid') AS languages,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'dialect') AS dialects,
        (SELECT COUNT(*) FROM kb_entities WHERE kind = 'language_family') AS families`).get();
    const sources = await db.prepare("SELECT * FROM kb_sources ORDER BY id").all();
    return {
        kinds: kinds.map((k) => ({ kind: k.kind, status: k.status, count: Number(k.n) })),
        total: kinds.reduce((a, k) => a + Number(k.n), 0),
        imports: FILES.map((f) => {
            const s = byFile.get(f.file);
            return { file: f.file, total: s ? Number(s.total) : null, done: s ? Number(s.done) : 0, status: s ? s.status : "pending", lastError: s ? s.last_error : "", updatedAt: s ? s.updated_at : null };
        }),
        india: { states: Number(india.states), districts: Number(india.districts), cities: Number(india.cities), subdistricts: Number(india.subdistricts), towns: Number(india.towns), localities: Number(india.localities), regions: Number(india.regions), languages: Number(india.languages), dialects: Number(india.dialects), languageFamilies: Number(india.families) },
        sources,
        storage: await storage(db)
    };
};

module.exports = { SOURCES, FILES, importStep, ensureSources, summary, upsertBatch };
