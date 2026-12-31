/**
 * The matchmaking policy: the settings a Super admin or admin changes in the team console without a code
 * change, and its version number. Every decision, credential and quote records the version it was made
 * under (services/matchmaking/decisions.js), and any change to communities, plans, prices, taxes or these
 * settings raises the version, so it is always possible to say which rules applied.
 *
 * Stored in app_config under "matchmaking.policy". Missing values take the defaults below.
 */
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { parseJson } = require("../../utils/helpers");
const { COUNTRY_KEYS } = require("./catalogue");

const KEY = "matchmaking.policy";
/** The previously specified ceiling for one membership transaction (owner directive of 26 Dec 2026). */
const TRANSACTION_CEILING_INR = 499999;

const DEFAULTS = {
    version: 1,
    quoteValidityDays: 14,
    appealDays: 30,
    introductionDays: 14,
    // The quote terms members accept; a new wording gets a new version.
    termsVersion: "matchmaking-terms-2026-12-30",
    // Taxes by billing country, set by a Super admin once the tax treatment is confirmed. Until a country
    // has a rule (or a plan's prices include tax), a quote there is not final and cannot be accepted.
    taxes: [],
    // What each financial band means, for reviewers only (never shown to members). The thresholds are
    // confidential (owner directive of 30 Dec 2026, section 14) and this repository is public, so they are
    // written by a Super admin in the console and kept in the database. A band without a note cannot be
    // verified, and a community that asks for it cannot open (credentials.js, communities.js).
    financialBands: {
        f_qualified: "Meets the criteria the programme states, shown by a regulator's certificate (for example SEBI accredited investor status) or a chartered accountant's certificate.",
        f_hnwi: "",
        f_vhnwi: "",
        f_uhnwi: ""
    },
    // A community shows its discovery only when at least this many members are active in it (each community can raise it).
    minCommunityMembers: 5
};

const clampInt = (v, min, max, fallback) => {
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

const normaliseTax = (t) => ({
    country: String(t?.country || "").toUpperCase(),
    label: String(t?.label || "").slice(0, 40),
    ratePercent: Math.round(Number(t?.ratePercent) * 100) / 100
});

const normalise = (saved = {}) => ({
    version: clampInt(saved.version, 1, 1e9, 1),
    quoteValidityDays: clampInt(saved.quoteValidityDays, 1, 90, DEFAULTS.quoteValidityDays),
    appealDays: clampInt(saved.appealDays, 7, 365, DEFAULTS.appealDays),
    introductionDays: clampInt(saved.introductionDays, 1, 90, DEFAULTS.introductionDays),
    termsVersion: typeof saved.termsVersion === "string" && saved.termsVersion ? saved.termsVersion.slice(0, 80) : DEFAULTS.termsVersion,
    taxes: Array.isArray(saved.taxes) ? saved.taxes.map(normaliseTax).filter((t) => COUNTRY_KEYS.includes(t.country) && t.label && t.ratePercent >= 0 && t.ratePercent <= 50) : [],
    financialBands: { ...DEFAULTS.financialBands, ...(saved.financialBands && typeof saved.financialBands === "object" ? saved.financialBands : {}) },
    minCommunityMembers: clampInt(saved.minCommunityMembers, 1, 1000, DEFAULTS.minCommunityMembers),
    updatedAt: saved.updatedAt || null,
    updatedBy: saved.updatedBy || null,
    lastChange: saved.lastChange || ""
});

const load = async (db = getDb()) => {
    const row = await db.prepare("SELECT value FROM app_config WHERE key = ?").get(KEY);
    return normalise(parseJson(row?.value, {}));
};

const save = async (policy, actorId, change, db = getDb()) => {
    const at = nowIso();
    const value = JSON.stringify({ ...policy, updatedAt: at, updatedBy: actorId || null, lastChange: String(change || "").slice(0, 200) });
    await db.prepare(`INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(KEY, value, actorId || null, at);
    return load(db);
};

/** Raises the version after a change to communities, plans or prices; returns the new version. */
const bump = async (actorId, change, db = getDb()) => {
    const current = await load(db);
    return (await save({ ...current, version: current.version + 1 }, actorId, change, db)).version;
};

/** The console's settings (validity, appeal window, introductions, taxes, band notes, minimum members). */
const update = async (input = {}, actorId) => {
    const current = await load();
    const next = { ...current };
    const int = (field, min, max) => {
        if (input[field] === undefined) return;
        const n = Number(input[field]);
        if (!Number.isInteger(n) || n < min || n > max) throw ApiError.badRequest(`${field} is a whole number from ${min} to ${max}`, [{ field }]);
        next[field] = n;
    };
    int("quoteValidityDays", 1, 90);
    int("appealDays", 7, 365);
    int("introductionDays", 1, 90);
    int("minCommunityMembers", 1, 1000);
    if (input.termsVersion !== undefined) {
        const v = String(input.termsVersion || "").trim();
        if (!v || v.length > 80) throw ApiError.badRequest("termsVersion is 1 to 80 characters", [{ field: "termsVersion" }]);
        next.termsVersion = v;
    }
    if (input.taxes !== undefined) {
        if (!Array.isArray(input.taxes)) throw ApiError.badRequest("taxes is a list", [{ field: "taxes" }]);
        const seen = new Set();
        next.taxes = input.taxes.map((t, i) => {
            const tax = normaliseTax(t);
            if (!COUNTRY_KEYS.includes(tax.country)) throw ApiError.badRequest("Unknown billing country", [{ field: `taxes.${i}.country` }]);
            if (!tax.label) throw ApiError.badRequest("Name the tax (for example GST or VAT)", [{ field: `taxes.${i}.label` }]);
            if (!(tax.ratePercent >= 0 && tax.ratePercent <= 50)) throw ApiError.badRequest("A tax rate is 0 to 50 per cent", [{ field: `taxes.${i}.ratePercent` }]);
            if (seen.has(tax.country)) throw ApiError.badRequest("One tax rule per country", [{ field: `taxes.${i}.country` }]);
            seen.add(tax.country);
            return tax;
        });
    }
    if (input.financialBands !== undefined) {
        if (!input.financialBands || typeof input.financialBands !== "object") throw ApiError.badRequest("financialBands is an object", [{ field: "financialBands" }]);
        next.financialBands = { ...current.financialBands };
        for (const [k, v] of Object.entries(input.financialBands)) {
            if (!(k in DEFAULTS.financialBands)) throw ApiError.badRequest(`Unknown band: ${k}`, [{ field: `financialBands.${k}` }]);
            next.financialBands[k] = String(v || "").slice(0, 300);
        }
    }
    next.version = current.version + 1;
    return save(next, actorId, "settings");
};

module.exports = { KEY, DEFAULTS, TRANSACTION_CEILING_INR, load, save, bump, update, normalise };
