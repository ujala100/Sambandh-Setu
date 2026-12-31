/**
 * What kind of business life someone has, from what they describe or what was verified, never from a
 * job title alone (owner directive of 30 Dec 2026, section 2).
 *
 * A person may call themselves CEO, director, founder or entrepreneur whatever the size of the business,
 * so the category comes from the structure, the role, the people, the turnover, the reach and the age of
 * the business together. The answer is used for two things only: to suggest which communities may fit,
 * and to give a reviewer context. It never sets a price and never opens a community: those need verified
 * credentials (services/matchmaking/communities.js). A self-described category is labelled as such.
 *
 * Every answer says why, in words a member can read.
 */
const { bandIndex, bandLabel, choiceLabel } = require("./catalogue");

const at = (field, value, min) => value !== undefined && value !== null && value !== "" && bandIndex(field, value) >= bandIndex(field, min);
const below = (field, value, max) => value !== undefined && value !== null && value !== "" && bandIndex(field, value) <= bandIndex(field, max);
const EXECUTIVE = new Set(["ceo", "cxo", "managing_director", "vp", "senior_executive"]);
const OWNER = new Set(["owner", "founder", "co_founder", "partner", "family_member", "shareholder"]);

/** A size word from the turnover and the people, using the larger of the two where both are given. */
const sizeOf = (d) => {
    const byTurnover = { t_micro: 0, t_small: 1, t_medium: 2, t_large: 3, t_very_large: 4 }[d.turnoverBand];
    const byPeople = { e1: 0, e2: 0, e10: 1, e50: 2, e250: 3, e1000: 3, e5000: 4 }[d.employeesBand];
    const known = [byTurnover, byPeople].filter((n) => n !== undefined);
    if (!known.length) return null;
    return ["micro", "small", "medium", "large", "very_large"][Math.max(...known)];
};

const CATEGORIES = {
    self_employed: "Self-employed",
    independent_professional: "Independent professional",
    sole_proprietor: "Sole proprietor",
    small_shop_owner: "Small shop owner",
    micro_enterprise_owner: "Micro-enterprise owner",
    startup_founder: "Startup founder",
    established_business_owner: "Established business owner",
    sme_executive: "Executive at a small or medium business",
    large_enterprise_executive: "Executive at a large business",
    corporate_director: "Corporate director",
    managing_director: "Managing director",
    group_ceo: "Group chief executive",
    multinational_executive: "Multinational executive",
    listed_company_executive: "Executive at a listed company",
    industrial_group_owner: "Owner of an industrial group",
    international_business_family: "Member of an international business family",
    institutional_investor: "Institutional investor",
    family_office_representative: "Family office representative",
    professional: "Working professional",
    unknown: "Not enough information"
};

/**
 * The category for a business description { legalStructure, ownershipRole, designation, employeesBand,
 * turnoverBand, geography, listed, operatingSince, industry, familyBusiness, group }:
 * { category, label, size, reasons: [...] }. `verified` only changes the wording ("verified" or
 * "as described").
 */
const classify = (d = {}, { verified = false, now = new Date() } = {}) => {
    const reasons = [];
    const size = sizeOf(d);
    const role = d.ownershipRole || "";
    const designation = d.designation || "";
    const years = Number.isInteger(Number(d.operatingSince)) && Number(d.operatingSince) > 1800 ? now.getUTCFullYear() - Number(d.operatingSince) : null;
    const international = ["multi_country", "multinational"].includes(d.geography);
    const result = (category) => ({
        category, label: CATEGORIES[category], size,
        basis: verified ? "verified" : "described",
        reasons: reasons.length ? reasons : ["Not enough details were given."]
    });

    if (size) reasons.push(`Business size: ${size.replace("_", " ")}${d.turnoverBand ? ` (${bandLabel("turnoverBand", d.turnoverBand)})` : ""}${d.employeesBand ? `, ${bandLabel("employeesBand", d.employeesBand)}` : ""}.`);
    if (designation) reasons.push(`Role: ${choiceLabel("designation", designation) || designation}.`);
    if (role) reasons.push(`Ownership: ${choiceLabel("ownershipRole", role) || role}.`);
    if (d.legalStructure) reasons.push(`Structure: ${choiceLabel("legalStructure", d.legalStructure) || d.legalStructure}.`);
    if (international) reasons.push("The business works across countries.");
    if (years !== null) reasons.push(`Operating for about ${Math.max(0, years)} year${years === 1 ? "" : "s"}.`);

    if (designation === "family_office") return result("family_office_representative");
    if (designation === "investor" || designation === "vc") return result("institutional_investor");
    if (d.familyBusiness && international && at("turnoverBand", d.turnoverBand, "t_large")) return result("international_business_family");
    if (OWNER.has(role) && size === "very_large" && d.industry === "manufacturing") return result("industrial_group_owner");

    // Executives: the title is read with the size and listing of the business it is held at.
    if (designation === "director") return result("corporate_director");
    if (designation === "managing_director" && size && size !== "micro") return result("managing_director");
    if (EXECUTIVE.has(designation) && size && size !== "micro") {
        if (d.legalStructure === "public_listed" || d.listed === true) return result("listed_company_executive");
        if (designation === "ceo" && d.group === true) return result("group_ceo");
        if (international && size === "very_large") return result("multinational_executive");
        if (["large", "very_large"].includes(size)) return result("large_enterprise_executive");
        return result("sme_executive");
    }

    // Owners and founders, and the many people whose title is larger than their business.
    if (role === "self_employed" || d.legalStructure === "none") {
        return result(d.industry === "professional_services" || d.industry === "health" ? "independent_professional" : "self_employed");
    }
    if (OWNER.has(role) || ["founder", "co_founder", "owner", "ceo", "managing_director"].includes(designation)) {
        if (size === "micro" || below("employeesBand", d.employeesBand, "e2")) {
            if (d.industry === "trade") return result("small_shop_owner");
            if (d.legalStructure === "sole_proprietorship") return result("sole_proprietor");
            if (["founder", "co_founder"].includes(role || designation) && years !== null && years < 5) return result("startup_founder");
            return result("micro_enterprise_owner");
        }
        if (["founder", "co_founder"].includes(role || designation) && years !== null && years < 5) return result("startup_founder");
        if (size) return result("established_business_owner");
    }
    if (designation || d.industry) return result("professional");
    return result("unknown");
};

module.exports = { classify, CATEGORIES, sizeOf };
