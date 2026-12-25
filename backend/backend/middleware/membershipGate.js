/**
 * Routes that need a membership once the free first month is over (services/membership.js, owner
 * decision 25 Dec 2026): discovering people, sending interest and sending messages. Answers 402
 * MEMBERSHIP_REQUIRED then; while membership checkout is off it never stops anyone.
 */
const Membership = require("../services/membership");

const membershipGate = (req, res, next) => {
    Membership.assertAccess(req.user).then(() => next(), next);
};

module.exports = { membershipGate };
