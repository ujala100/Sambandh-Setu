/**
 * HTTP helpers shared by the careers and hiring controllers (controllers/careersController.js,
 * controllers/hiringController.js).
 */
const C = require("../services/hiring/catalog");

/**
 * The query string as plain text values only. Repeated keys (arrays) and nested objects are dropped,
 * so a value the services read with String() or use as a lookup key is always a single string.
 * `sorts` is the object of allowed sort keys for the list: any other `sort` value is dropped, so
 * a key such as "constructor" never reaches an ORDER BY.
 */
const plainQuery = (query = {}, { sorts = null, maxPageSize = null } = {}) => {
    const out = {};
    for (const [key, value] of Object.entries(query || {})) {
        if (typeof value === "string" && value.length <= 500) out[key] = value;
    }
    if (out.sort !== undefined && !(sorts && Object.hasOwn(sorts, out.sort))) delete out.sort;
    if (maxPageSize && Number.parseInt(out.pageSize, 10) > maxPageSize) out.pageSize = String(maxPageSize);
    return out;
};

/** Sort keys of the staff application list (pipeline.js listApplications). */
const APPLICATION_SORTS = Object.freeze({ newest: true, oldest: true, waiting: true });

/** Sends a { filename, csv } file from the hiring services. Never cached: exports can hold candidate data. */
const sendCsv = (res, file) => {
    const name = String(file.filename || "export.csv").replace(/[^A-Za-z0-9._-]/g, "_");
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${name}"`);
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.status(200).send(file.csv);
};

/** Responses with personal or staff data are never stored by browsers or proxies. */
const noStore = (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
};

/** Public listings may be kept briefly by browsers, but not by shared caches ("private"), so a closed or held role disappears quickly. */
const publicFor = (seconds) => (req, res, next) => {
    res.set("Cache-Control", `private, max-age=${seconds}`);
    next();
};

/** Taxonomy, role templates and message templates exist before any careers or hiring handler runs (once per process). */
const withCatalog = async (req, res, next) => {
    try {
        await C.ensureCatalog();
        next();
    } catch (error) {
        next(error);
    }
};

/** The public website, for links in sitemaps and invitations (same rule as services/hiring/staff.js). */
const siteUrl = () => String(process.env.APP_URL || "https://sambandh.online").replace(/\/+$/, "");

module.exports = { plainQuery, APPLICATION_SORTS, sendCsv, noStore, publicFor, withCatalog, siteUrl };
