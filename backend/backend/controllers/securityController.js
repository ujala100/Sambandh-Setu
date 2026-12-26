/**
 * Sign-in security (services/mfa.js): authenticator app (TOTP), recovery codes, and the devices that
 * skip the second step for 24 hours (services/trustedDevices.js).
 * Turning protection on, off, or replacing recovery codes needs the account password again; turning
 * it off or replacing codes also needs a current code, so a stolen session alone cannot remove it.
 */
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Users = require("../models/users");
const Mfa = require("../services/mfa");
const TrustedDevices = require("../services/trustedDevices");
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

/** The authenticator status plus the devices trusted now. */
const view = async (userId) => ({ ...(await Mfa.status(userId)), trustedDevices: await TrustedDevices.list(userId) });

/** GET /me/security */
const get = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await view(req.user.id));
};

/** DELETE /me/security/trusted-devices/:id: that device asks for the second step again. */
const forgetDevice = async (req, res) => {
    if (!(await TrustedDevices.forget(req.user.id, req.params.id))) throw ApiError.notFound("That device is not trusted any more");
    res.set("Cache-Control", "no-store");
    H.ok(res, await view(req.user.id));
};

/** DELETE /me/security/trusted-devices: every device asks for the second step again. */
const forgetAllDevices = async (req, res) => {
    await TrustedDevices.forgetAll(req.user.id);
    res.set("Cache-Control", "no-store");
    H.ok(res, await view(req.user.id));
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
    await TrustedDevices.forgetAll(req.user.id);
    H.ok(res, await view(req.user.id));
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

module.exports = { get, setupTotp, confirmTotp, disableTotp, newRecoveryCodes, requireCode, requirePassword, forgetDevice, forgetAllDevices };
