/**
 * Life rhythm for matchmaking (owner directive of 30 Dec 2026, section 10): how a member's work and life
 * run, in their own words chosen from fixed lists. Optional, kept in profile.matching.rhythm, never
 * inferred and never shown on a card. It is used only to say why two people may suit each other ("You
 * both travel for work most months") in community discovery and to relationship managers arranging
 * introductions, and only for what both people answered (reciprocity: nobody is described by an
 * answer they did not give). It never filters anyone out and is never a score.
 *
 * "How you would like to handle money as a couple" is a preference a member may state, not a financial
 * detail: no income, wealth or document is asked for or shown here.
 */
const ApiError = require("../../utils/ApiError");

const FIELDS = {
    schedule: { label: "Working hours", options: [["regular", "Regular hours"], ["long_hours", "Long hours"], ["shifts", "Shifts"], ["irregular", "It changes from week to week"]] },
    travel: { label: "Travel for work", options: [["rarely", "Rarely"], ["monthly", "Most months"], ["weekly", "Most weeks"], ["mostly_away", "I am away more than I am home"]] },
    relocation: { label: "Moving", options: [["staying", "I am staying where I am"], ["open", "Open to moving"], ["planning", "I plan to move"], ["international", "Open to moving to another country"]] },
    businessCommitments: { label: "Work commitments", options: [["light", "My work leaves a lot of time"], ["balanced", "Balanced"], ["demanding", "My work is demanding"], ["building", "I am building a business"]] },
    familyResponsibilities: { label: "Family responsibilities", options: [["none", "None at the moment"], ["some", "Some"], ["significant", "I care for family members"]] },
    succession: { label: "Family business", options: [["not_applicable", "Not part of my life"], ["involved", "I work in my family's business"], ["successor", "I expect to lead my family's business"], ["open", "Open to my partner's family business"]] },
    money: { label: "Money as a couple", options: [["shared", "Shared"], ["separate", "Separate"], ["mixed", "Some shared, some separate"], ["prefer_not", "I would rather not say"]] },
    communication: { label: "Staying in touch", options: [["daily", "Every day"], ["few_days", "Every few days"], ["weekends", "Mostly at weekends"]] }
};
const KEYS = Object.keys(FIELDS);

/** Checks a rhythm object from the member: known fields, known values, null or "" clears one. */
const check = (input) => {
    if (input === null) return {};
    if (!input || typeof input !== "object" || Array.isArray(input)) throw ApiError.badRequest("rhythm is an object", [{ field: "rhythm" }]);
    const out = {};
    for (const [k, v] of Object.entries(input)) {
        if (!FIELDS[k]) throw ApiError.badRequest(`Unknown field: ${k}`, [{ field: `rhythm.${k}` }]);
        if (v === null || v === "" || v === undefined) continue;
        if (!FIELDS[k].options.some(([key]) => key === v)) throw ApiError.badRequest(`${FIELDS[k].label}: choose one of the options`, [{ field: `rhythm.${k}` }]);
        out[k] = v;
    }
    return out;
};

const of = (profile) => {
    const r = profile?.matching?.rhythm;
    return r && typeof r === "object" ? r : {};
};

/** Reasons from answers both gave and that fit together; none from a "rather not say". */
const reasons = (a, b) => {
    const x = of(a), y = of(b);
    const out = [];
    const both = (k) => x[k] && y[k];
    if (both("travel") && x.travel === y.travel && x.travel !== "rarely") out.push("You both travel for work often");
    if (both("schedule") && x.schedule === y.schedule && x.schedule !== "regular") out.push("Your working hours run alike");
    if (both("relocation") && ["open", "planning", "international"].includes(x.relocation) && ["open", "planning", "international"].includes(y.relocation)) out.push("You are both open to moving");
    if (both("relocation") && x.relocation === "staying" && y.relocation === "staying") out.push("You both plan to stay where you are");
    if (both("businessCommitments") && x.businessCommitments === y.businessCommitments && x.businessCommitments !== "balanced") out.push("Your work asks a similar amount of you");
    if (both("succession") && ["involved", "successor"].includes(x.succession) && ["involved", "successor", "open"].includes(y.succession)) out.push("Family business is part of both your plans");
    if (both("money") && x.money === y.money && x.money !== "prefer_not") out.push("You see money as a couple the same way");
    if (both("communication") && x.communication === y.communication) out.push("You like to stay in touch in the same way");
    if (both("familyResponsibilities") && x.familyResponsibilities === "significant" && y.familyResponsibilities === "significant") out.push("You both care for family members");
    return out;
};

/** For relationship managers: the member's answers in words. */
const describe = (profile) => Object.entries(of(profile)).filter(([k]) => FIELDS[k])
    .map(([k, v]) => ({ field: k, label: FIELDS[k].label, value: FIELDS[k].options.find(([key]) => key === v)?.[1] || "" }));

const catalogue = () => KEYS.map((k) => ({ key: k, label: FIELDS[k].label, options: FIELDS[k].options.map(([key, label]) => ({ key, label })) }));

module.exports = { FIELDS, KEYS, check, of, reasons, describe, catalogue };
