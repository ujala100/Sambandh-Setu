/**
 * A member's own description of their work and business, optional (owner directive of 30 Dec 2026,
 * section 2). It is used for one thing: to show which communities may fit before anything is verified,
 * with the category it suggests and why (services/matchmaking/classification.js). It never changes what
 * anyone pays, never opens a community and is never shown to other members. A title on its own decides
 * nothing: a CEO of a two-person business is a small business owner here, and stays on the ordinary
 * membership at the ordinary price.
 */
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const { parseJson } = require("../../utils/helpers");
const { classify } = require("./classification");
const Credentials = require("./credentials");
const Communities = require("./communities");

const FIELDS = ["legalStructure", "ownershipRole", "designation", "employeesBand", "turnoverBand", "geography", "listed", "operatingSince", "industry", "familyBusiness", "group"];

const check = (body = {}) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw ApiError.badRequest("Send the details as an object");
    const out = {};
    for (const [k, v] of Object.entries(body)) {
        if (!FIELDS.includes(k)) throw ApiError.badRequest(`${k} is not asked here`, [{ field: k }]);
        if (k === "group") { if (v !== undefined && v !== null && typeof v !== "boolean") throw ApiError.badRequest("group is true or false", [{ field: k }]); if (typeof v === "boolean") out.group = v; continue; }
        const checked = Credentials.checkField(k, v, k);
        if (checked !== undefined) out[k] = checked;
    }
    return out;
};

/**
 * Which open, listed communities the described details could meet once verified. The description is
 * read as if it were verified, only to suggest; nothing is recorded as verified.
 */
const suggestions = async (details) => {
    const asIf = new Map([
        ["identity", { value: {} }],
        ["designation", details.designation ? { value: { designation: details.designation } } : null],
        ["business_ownership", details.ownershipRole ? { value: { ownershipRole: details.ownershipRole, familyBusiness: details.familyBusiness === true } } : null],
        ["business_scale", details.employeesBand || details.turnoverBand || details.geography ? { value: { employeesBand: details.employeesBand, turnoverBand: details.turnoverBand, geography: details.geography, listed: details.listed, industry: details.industry } } : null]
    ].filter(([, v]) => v));
    const out = [];
    for (const c of await Communities.all()) {
        if (c.status !== "open" || c.visibility !== "listed") continue;
        // Only communities about work and business; professions are verified on their own.
        if (!c.requirements.some((r) => ["designation", "business_ownership", "business_scale"].includes(r.dimension))) continue;
        const relevant = c.requirements.filter((r) => ["identity", "designation", "business_ownership", "business_scale"].includes(r.dimension));
        if (relevant.length !== c.requirements.length) continue;
        if (Communities.requirementsMet(c.requirements, asIf).met) out.push({ key: c.key, name: c.name, family: c.family, included: !c.planKey });
    }
    return out;
};

const view = async (details, updatedAt) => {
    const has = Object.keys(details).length > 0;
    const classification = has ? classify(details, { verified: false }) : null;
    const fits = has ? await suggestions(details) : [];
    return {
        details, updatedAt: updatedAt || null, classification,
        suggestions: fits,
        text: "This is what you described, not a verification. It changes nothing in what you pay, and nobody else sees it. Communities open only after the details they ask for are verified."
    };
};

const get = async (userId) => {
    const row = await getDb().prepare("SELECT details, updated_at FROM matchmaking_business WHERE user_id = ?").get(String(userId));
    return view(parseJson(row?.details, {}), row?.updated_at);
};

const save = async (userId, body) => {
    const details = check(body);
    const now = nowIso();
    await getDb().prepare(`INSERT INTO matchmaking_business (user_id, details, updated_at) VALUES (?, ?, ?)
        ON CONFLICT (user_id) DO UPDATE SET details = excluded.details, updated_at = excluded.updated_at`).run(String(userId), JSON.stringify(details), now);
    return view(details, now);
};

const remove = async (userId) => {
    await getDb().prepare("DELETE FROM matchmaking_business WHERE user_id = ?").run(String(userId));
    return view({}, null);
};

module.exports = { FIELDS, check, get, save, remove, suggestions };
