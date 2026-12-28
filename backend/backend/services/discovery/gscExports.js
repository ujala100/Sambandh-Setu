/**
 * Search Console exports: the zip files Search Console gives under Export > Download CSV, imported by a team
 * member with discovery.edit (Team console > Global Discovery Intelligence > Search), then analysed.
 *
 * Ownership of the Search Console property (sc-domain:sambandh.online, held by the owner's Google
 * account) is not the same as the app's programmatic connection (searchConsole.js: a service account
 * added to the property). Until that connection exists, these exports are how Google's own figures reach
 * the console. Two kinds are read:
 *  - "Performance on Search": Chart.csv (by day), Queries.csv, Pages.csv, Countries.csv, Devices.csv,
 *    Search appearance.csv, Filters.csv (the period and filters chosen when exporting);
 *  - "Coverage" (Indexing > Pages): Chart.csv (indexed and not indexed by day), Critical issues.csv and
 *    Non-critical issues.csv (reasons with page counts), Metadata.csv.
 * Each import is kept (discovery_gsc_imports), so successive exports show a trend; the same file twice is
 * one import. Queries: Search Console leaves out rare queries for privacy, so the listed queries are a part
 * of all impressions; the analysis says how large a part. Branded and non-branded queries are counted apart.
 * Nothing here is ever sent to Google.
 */
const crypto = require("crypto");
const zlib = require("zlib");
const { getDb, nowIso, generateId } = require("../../db");
const { parseJson } = require("../../utils/helpers");
const ApiError = require("../../utils/ApiError");

const MAX_ZIP = 5 * 1024 * 1024;
const MAX_UNZIPPED = 20 * 1024 * 1024;
const MAX_FILES = 40;

/** Reads a zip archive (stored or deflated entries): { "Queries.csv": text, ... }. Bounded in size and count. */
const unzip = (buf) => {
    if (!Buffer.isBuffer(buf) || buf.length < 22 || buf.length > MAX_ZIP) throw ApiError.badRequest("Upload the zip file Search Console gave (at most 5 MB).");
    let end = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
    if (end < 0) throw ApiError.badRequest("This is not a zip file.");
    const count = buf.readUInt16LE(end + 10);
    if (count > MAX_FILES) throw ApiError.badRequest("This zip file has too many files to be a Search Console export.");
    let p = buf.readUInt32LE(end + 16);
    const files = {};
    let total = 0;
    for (let n = 0; n < count; n++) {
        if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw ApiError.badRequest("The zip file is damaged.");
        const method = buf.readUInt16LE(p + 10);
        const size = buf.readUInt32LE(p + 20);
        const nameLen = buf.readUInt16LE(p + 28);
        const extraLen = buf.readUInt16LE(p + 30);
        const commentLen = buf.readUInt16LE(p + 32);
        const local = buf.readUInt32LE(p + 42);
        const name = buf.slice(p + 46, p + 46 + nameLen).toString("utf8");
        p += 46 + nameLen + extraLen + commentLen;
        if (name.endsWith("/")) continue;
        if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw ApiError.badRequest("The zip file is damaged.");
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const data = buf.slice(start, start + size);
        let content;
        if (method === 0) content = data;
        else if (method === 8) {
            try { content = zlib.inflateRawSync(data, { maxOutputLength: MAX_UNZIPPED - total }); } catch { throw ApiError.badRequest("The zip file is damaged or too large."); }
        } else throw ApiError.badRequest("The zip file uses a compression this importer does not read.");
        total += content.length;
        if (total > MAX_UNZIPPED) throw ApiError.badRequest("The export is too large.");
        files[name.split("/").pop()] = content.toString("utf8").replace(/^\uFEFF/, "");
    }
    return files;
};

/** CSV with quoted fields, as Search Console writes it: an array of rows (arrays of strings). */
const parseCsv = (text) => {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ",") { row.push(field); field = ""; }
        else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && text[i + 1] === "\n") i++;
            row.push(field); field = "";
            if (row.some((x) => x !== "")) rows.push(row);
            row = [];
        } else field += ch;
    }
    row.push(field);
    if (row.some((x) => x !== "")) rows.push(row);
    return rows;
};

const num = (v) => {
    const s = String(v ?? "").trim();
    if (!s) return null;
    const pct = s.endsWith("%");
    const x = Number(s.replace(/[%,\s]/g, ""));
    if (!Number.isFinite(x)) return null;
    return pct ? x / 100 : x;
};

/** A CSV as objects keyed by a normalised header ("Top queries" → query, "Clicks" → clicks...). */
const HEADERS = { "top queries": "query", "top pages": "page", country: "country", device: "device", "search appearance": "appearance", date: "date", clicks: "clicks",
    impressions: "impressions", ctr: "ctr", position: "position", "not indexed": "notIndexed", indexed: "indexed", reason: "reason", source: "source", validation: "validation",
    pages: "pages", filter: "filter", value: "value", property: "property" };
const table = (text) => {
    if (!text) return [];
    const [head, ...rows] = parseCsv(text);
    const keys = (head || []).map((h) => HEADERS[h.trim().toLowerCase()] || h.trim());
    const numeric = new Set(["clicks", "impressions", "ctr", "position", "notIndexed", "indexed", "pages"]);
    return rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, numeric.has(k) ? num(r[i]) : String(r[i] ?? "").trim()])));
};

/** Which export a set of files is, parsed: { kind: performance | coverage, ... }. */
const parseExport = (files) => {
    const names = Object.keys(files);
    const has = (n) => names.includes(n);
    const chart = table(files["Chart.csv"]);
    const chartKeys = chart.length ? Object.keys(chart[0]) : [];
    if (has("Queries.csv") || has("Pages.csv") || chartKeys.includes("clicks")) {
        const filters = Object.fromEntries(table(files["Filters.csv"]).map((f) => [f.filter, f.value]));
        return {
            kind: "performance", filters, chart, queries: table(files["Queries.csv"]), pages: table(files["Pages.csv"]), countries: table(files["Countries.csv"]),
            devices: table(files["Devices.csv"]), appearance: table(files["Search appearance.csv"])
        };
    }
    if (has("Critical issues.csv") || chartKeys.includes("indexed") || chartKeys.includes("notIndexed")) {
        const meta = Object.fromEntries(table(files["Metadata.csv"]).map((m) => [m.property, m.value]));
        return { kind: "coverage", meta, chart, critical: table(files["Critical issues.csv"]), nonCritical: table(files["Non-critical issues.csv"]) };
    }
    throw ApiError.badRequest("This zip file is not a Search Console export of performance or of page indexing (coverage).");
};

// ---------------- Branded and non-branded queries ----------------

const BRAND_TERMS = ["sambandh", "sambandhsetu", "mysambandh"];
const lev = (a, b) => {
    if (Math.abs(a.length - b.length) > 2) return 3;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
};
/**
 * A query is branded when one of its words is the name or a near misspelling of it (two letters off, for
 * words of six letters or more), or contains it ("mysambandh"). "Sambandh" is also an everyday Hindi word
 * ("relationship"), so a query such as "sambandh shayari" counts as branded here; the list of brand
 * terms can be changed in app_config discovery.brand_terms.
 */
const isBranded = (query, terms = BRAND_TERMS) => {
    const toks = String(query || "").toLowerCase().normalize("NFC").match(/[\p{L}\p{N}]+/gu) || [];
    return toks.some((t) => terms.some((b) => t.includes(b) || (t.length >= 6 && lev(t, b) <= 2)));
};

const brandTerms = async () => {
    const row = await getDb().prepare("SELECT value FROM app_config WHERE key = 'discovery.brand_terms'").get();
    const list = parseJson(row && row.value, null);
    return Array.isArray(list) && list.length ? list.map((x) => String(x).toLowerCase()) : BRAND_TERMS;
};

// ---------------- Import and analysis ----------------

const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
const totals = (rows) => {
    const clicks = sum(rows, "clicks");
    const impressions = sum(rows, "impressions");
    const weighted = rows.reduce((a, r) => a + (Number(r.position) || 0) * (Number(r.impressions) || 0), 0);
    return { clicks, impressions, ctr: impressions ? clicks / impressions : null, position: impressions ? weighted / impressions : null };
};

const summarise = (parsed, terms) => {
    if (parsed.kind === "performance") {
        const days = parsed.chart.filter((r) => r.date);
        const all = totals(days);
        const listed = parsed.queries.map((q) => ({ ...q, branded: isBranded(q.query, terms) }));
        const branded = totals(listed.filter((q) => q.branded));
        const nonBranded = totals(listed.filter((q) => !q.branded));
        return {
            start: days.length ? days[0].date : null, end: days.length ? days[days.length - 1].date : null, period: parsed.filters.Date || null, searchType: parsed.filters["Search type"] || null,
            ...all, queriesListed: listed.length, branded, nonBranded,
            unlistedImpressions: Math.max(0, all.impressions - branded.impressions - nonBranded.impressions),
            pages: parsed.pages.length, countries: parsed.countries.length
        };
    }
    const days = parsed.chart.filter((r) => r.date && (r.indexed !== null || r.notIndexed !== null));
    const last = days[days.length - 1] || {};
    return {
        start: days.length ? days[0].date : null, end: last.date || null, indexed: last.indexed ?? null, notIndexed: last.notIndexed ?? null,
        reasons: parsed.critical.filter((r) => r.pages).map((r) => ({ reason: r.reason, pages: r.pages, source: r.source, validation: r.validation })),
        scope: parsed.meta.Sitemap || null
    };
};

/** Imports one export (the zip file's bytes). The same file twice is one import. */
const importZip = async (buffer, actor, { filename = "" } = {}) => {
    const files = unzip(buffer);
    const parsed = parseExport(files);
    const hash = crypto.createHash("sha256").update(buffer).digest("hex");
    const db = getDb();
    const existing = await db.prepare("SELECT id FROM discovery_gsc_imports WHERE content_hash = ?").get(hash);
    if (existing) return { id: existing.id, kind: parsed.kind, duplicate: true };
    const terms = await brandTerms();
    const summary = summarise(parsed, terms);
    const id = generateId();
    const now = nowIso();
    const property = String(process.env.GSC_PROPERTY || "").trim() || null;
    await db.prepare(`INSERT INTO discovery_gsc_imports (id, kind, property, start_date, end_date, filename, data, summary, content_hash, imported_by, imported_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, parsed.kind, property, summary.start, summary.end, String(filename).slice(0, 200), JSON.stringify(parsed), JSON.stringify(summary), hash, actor ? actor.id : null, now);
    if (parsed.kind === "performance" && !require("./searchConsole").status().connected) {
        // Real queries for the topic engine's evidence (topics.js), scaled to 28 days as the API's are.
        const span = summary.start && summary.end ? Math.max(1, Math.round((Date.parse(summary.end) - Date.parse(summary.start)) / 86400000) + 1) : 90;
        const rows = parsed.queries.map((q) => ({ query: q.query, clicks: q.clicks, impressions: Math.round(((Number(q.impressions) || 0) * 28) / span), position: q.position }));
        await db.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES ('discovery.gsc_queries', ?, 'system', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
            .run(JSON.stringify({ rows, from: "export", start: summary.start, end: summary.end }), now);
    }
    if (actor) {
        await db.prepare("INSERT INTO admin_audit (id, actor_id, action, ref_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(generateId(), actor.id, "discovery_gsc_import", id, `${parsed.kind} ${summary.start || ""}..${summary.end || ""}`, now);
    }
    return { id, kind: parsed.kind, duplicate: false, summary };
};

const latest = async (kind, offset = 0) => {
    const row = await getDb().prepare("SELECT * FROM discovery_gsc_imports WHERE kind = ? ORDER BY end_date DESC, imported_at DESC LIMIT 1 OFFSET ?").get(kind, offset);
    return row ? { ...row, data: parseJson(row.data, {}), summary: parseJson(row.summary, {}) } : null;
};

/** Daily totals for the last `days` days of a chart, and the same span before it. */
const compareWindows = (chart, days = 28) => {
    const rows = chart.filter((r) => r.date).sort((a, b) => a.date.localeCompare(b.date));
    const recent = rows.slice(-days);
    const before = rows.slice(-2 * days, -days);
    return { recent: { days: recent.length, ...totals(recent) }, before: { days: before.length, ...totals(before) } };
};

const words = (s) => String(s || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/**
 * Everything the console shows from the latest exports: totals, branded and non-branded queries, pages,
 * countries, devices, the 28-day trend, Google's indexing counts and reasons, and non-branded queries no
 * guide answers yet.
 */
const analysis = async () => {
    const perf = await latest("performance");
    const cov = await latest("coverage");
    const terms = await brandTerms();
    const out = { brandTerms: terms, performance: null, coverage: null, gaps: [], imports: [] };
    out.imports = (await getDb().prepare("SELECT id, kind, start_date, end_date, filename, imported_at FROM discovery_gsc_imports ORDER BY imported_at DESC LIMIT 20").all());
    if (perf) {
        const d = perf.data;
        const queries = (d.queries || []).map((q) => ({ query: q.query, clicks: q.clicks, impressions: q.impressions, ctr: q.ctr, position: q.position, branded: isBranded(q.query, terms) }));
        out.performance = {
            importedAt: perf.imported_at, ...perf.summary, queries, pages: d.pages || [], countries: d.countries || [], devices: d.devices || [],
            trend: compareWindows(d.chart || []), chart: (d.chart || []).filter((r) => r.date)
        };
        const guides = await require("./pages").listPublishedMeta();
        const guideWords = guides.map((g) => ({ slug: g.slug, words: new Set(words(`${g.title} ${g.description || ""}`)) }));
        out.gaps = queries.filter((q) => !q.branded).map((q) => {
            const w = words(q.query).filter((x) => x.length > 2);
            const best = guideWords.map((g) => ({ slug: g.slug, share: w.length ? w.filter((x) => g.words.has(x)).length / w.length : 0 })).sort((a, b) => b.share - a.share)[0];
            return { ...q, coveredBy: best && best.share >= 0.6 ? best.slug : null };
        }).filter((q) => !q.coveredBy);
    }
    if (cov) out.coverage = { importedAt: cov.imported_at, ...cov.summary, chart: (cov.data.chart || []).filter((r) => r.date) };
    return out;
};

module.exports = { unzip, parseCsv, parseExport, isBranded, importZip, analysis, latest, compareWindows, BRAND_TERMS, MAX_ZIP };
