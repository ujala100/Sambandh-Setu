/**
 * Who may use the dating features: Discover, member profiles, saved profiles, interest requests,
 * connections and the shared journey, chat, Family Access invitations and Setu Guide chat.
 *
 * A member may when, today:
 *  - their email address is confirmed (checked only while email codes are switched on, because the
 *    app asks for the code before anything else),
 *  - they finished onboarding, and
 *  - the date of birth on file is a real date that makes them 18 or over.
 *
 * middleware/requireMember.js applies the whole rule to the member making a request.
 * services/access.js applies the onboarding and age parts to the people a member sees, so nobody
 * who does not meet them is shown to other members or can receive interest.
 */
const { ageFromDob } = require("../utils/helpers");
const { isEmailConfigured } = require("./mailer");
const ApiError = require("../utils/ApiError");

const ADULT_AGE = 18;
const OLDEST_AGE = 100;

/** True for a real calendar date written YYYY-MM-DD (2001-02-29 and 2001-13-01 are not). */
const isRealDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

/** Age in whole years today, or null when the date is missing, not a real date or in the future. */
const ageToday = (dob, today = new Date()) => {
    if (!isRealDate(dob)) return null;
    const age = ageFromDob(dob, today);
    return age === null || age < 0 ? null : age;
};

const isAdult = (dob, today = new Date()) => {
    const age = ageToday(dob, today);
    return age !== null && age >= ADULT_AGE;
};

/**
 * Checks a date of birth typed by the member and returns it, or throws 400 VALIDATION_ERROR with
 * field "dateOfBirth". A date that makes the member younger than 18 is always refused.
 */
const checkDateOfBirth = (value) => {
    const field = [{ field: "dateOfBirth" }];
    const dob = typeof value === "string" ? value.trim() : "";
    if (!isRealDate(dob)) throw ApiError.badRequest("Enter your date of birth as DD/MM/YYYY", field);
    const age = ageToday(dob);
    if (age === null) throw ApiError.badRequest("Please check your date of birth", field);
    if (age < ADULT_AGE) throw ApiError.badRequest("You must be at least 18 years old to use Sambandh Setu", field);
    if (age > OLDEST_AGE) throw ApiError.badRequest("Please check your date of birth", field);
    return dob;
};

const BLOCKS = {
    EMAIL_VERIFICATION_REQUIRED: "Please confirm your email address first.",
    ONBOARDING_REQUIRED: "Please finish setting up your profile first. Sambandh Setu is for adults aged 18 and over, so we ask for your date of birth.",
    AGE_REQUIREMENT: "Sambandh Setu is only for adults aged 18 and over."
};

/**
 * Why `user` (a users row) may not use dating features yet, or null when they may.
 * `dob` is profiles.date_of_birth.
 * @returns {{ code: string, message: string } | null}
 */
const datingBlock = (user, dob) => {
    const block = (code) => ({ code, message: BLOCKS[code] });
    if (isEmailConfigured() && !user.email_verified) return block("EMAIL_VERIFICATION_REQUIRED");
    if (!user.onboarding_completed || !isRealDate(dob)) return block("ONBOARDING_REQUIRED");
    if (!isAdult(dob)) return block("AGE_REQUIREMENT");
    return null;
};

/** May this member be shown to others and receive interest? (Finished onboarding, 18 or over.) */
const canBeShown = (user, dob) => Boolean(user?.onboarding_completed) && isAdult(dob);

module.exports = { ADULT_AGE, isRealDate, ageToday, isAdult, checkDateOfBirth, datingBlock, canBeShown };
