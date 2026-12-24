/**
 * Sign-in security (services/mfa.js): authenticator app (TOTP) and recovery codes.
 * Turning protection on, off, or replacing recovery codes needs the account password again; turning
 * it off or replacing codes also needs a current code, so a stolen session alone cannot remove it.
 */
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Users = require("../models/users");
const Mfa = require("../services/mfa");
const LoginAttempts = require("../services/loginAttempts");

const requirePassword = async (req) => {
    const user = await Users.findById(req.user.id);
    const key = `reauth:${user.id}`;
    await LoginAttempts.assertNotLocked(key);
    if (!(await Users.checkPassword(user, req.body?.password))) {
        await LoginAttempts.recordFailure(key);
        // 400, not 401: the app treats a 401 on a signed-in request as "session ended" and signs out.
        throw new ApiError(400, "WRONG_PASSWORD", "That password is not right", [{ field: "password" }]);
    }
    await LoginAttempts.clearFailures(key);
    return user;
};

const requireCode = async (userId, code) => {
    const key = `mfa:${userId}`;
    await LoginAttempts.assertNotLocked(key);
    if (!(await Mfa.verifySecondFactor(userId, code))) {
        await LoginAttempts.recordFailure(key);
        throw new ApiError(400, "INVALID_MFA_CODE", "That code didn't work. Use the newest code from your app, or a recovery code.");
    }
    await LoginAttempts.clearFailures(key);
};

/** GET /me/security */
const get = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await Mfa.status(req.user.id));
};

/** POST /me/security/totp/setup { password } → { secret, otpauthUrl, qrSvg } */
const setupTotp = async (req, res) => {
    const user = await requirePassword(req);
    res.set("Cache-Control", "no-store");
    H.ok(res, await Mfa.beginTotp(user));
};

/** POST /me/security/totp/confirm { code } → { recoveryCodes } (shown once) */
const confirmTotp = async (req, res) => {
    const codes = await Mfa.confirmTotp(req.user.id, String(req.body?.code || "").trim());
    res.set("Cache-Control", "no-store");
    H.ok(res, { recoveryCodes: codes, ...(await Mfa.status(req.user.id)) });
};

/** POST /me/security/totp/disable { password, code } */
const disableTotp = async (req, res) => {
    await requirePassword(req);
    if (!(await Mfa.hasConfirmedFactor(req.user.id))) throw new ApiError(409, "MFA_OFF", "The authenticator app is not turned on");
    await requireCode(req.user.id, req.body?.code);
    await Mfa.disable(req.user.id);
    H.ok(res, await Mfa.status(req.user.id));
};

/** POST /me/security/recovery-codes { password, code } → { recoveryCodes } */
const newRecoveryCodes = async (req, res) => {
    await requirePassword(req);
    if (!(await Mfa.hasConfirmedFactor(req.user.id))) throw new ApiError(409, "MFA_OFF", "Turn on the authenticator app first");
    await requireCode(req.user.id, req.body?.code);
    const codes = await Mfa.newRecoveryCodes(req.user.id);
    res.set("Cache-Control", "no-store");
    H.ok(res, { recoveryCodes: codes, ...(await Mfa.status(req.user.id)) });
};

module.exports = { get, setupTotp, confirmTotp, disableTotp, newRecoveryCodes, requireCode };
