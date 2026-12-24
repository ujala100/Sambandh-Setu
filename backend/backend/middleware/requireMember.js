/**
 * Guard for the dating features (see services/eligibility.js). Runs after requireAuth.
 *
 * Refuses with 403 and a code the app acts on:
 *   EMAIL_VERIFICATION_REQUIRED  confirm the email address first (only while email codes are on)
 *   ONBOARDING_REQUIRED          finish onboarding, which includes the date of birth
 *   AGE_REQUIREMENT              the date of birth on file makes the member younger than 18
 *
 * Account, settings, notifications, data export, deletion, verification, safety (block, report,
 * support) and onboarding routes do not use it, so a member can always manage or leave their account.
 */
const Users = require("../models/users");
const { datingBlock } = require("../services/eligibility");
const ApiError = require("../utils/ApiError");

const requireMember = async (req, res, next) => {
    try {
        if (!req.user) return next(ApiError.unauthorized("Please sign in to continue"));
        const profile = await Users.getProfile(req.user.id);
        const block = datingBlock(req.user, profile?.date_of_birth);
        if (block) return next(new ApiError(403, block.code, block.message));
        return next();
    } catch (error) {
        return next(error);
    }
};

module.exports = requireMember;
module.exports.requireMember = requireMember;
