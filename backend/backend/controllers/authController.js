/**
 * Sign-up, sign-in and password recovery.
 *
 * Fixes from the audit (docs/SECURITY.md):
 *  - a code is never returned to the client, whatever the client claims about itself;
 *  - verifying a code never changes an existing account's password;
 *  - phone numbers are stored as unverified until an SMS provider is configured;
 *  - password resets and "log out everywhere" revoke older sessions (token_version).
 *  - failed password sign-ins are limited per typed address (services/loginAttempts.js), and an
 *    unknown address takes as long to refuse as a wrong password;
 *  - the public code endpoints give the same answer whether or not an account exists.
 *
 * Owner requests of 25 Dec 2026 (docs/master/DIRECTIVE_2026-12-25_SIGNIN_AND_NOTIFICATIONS.md):
 *  - after the second step a member may trust the device for 24 hours (services/trustedDevices.js);
 *    a device presents its tokens as `deviceTokens` with the password or code step;
 *  - the email confirming a new account carries a link that works for 24 hours (POST /auth/verify-email/link);
 *  - a password reset deletes the member's passkeys (services/passkeys.js): whoever knew the old
 *    password may have added one;
 *  - push notifications stop on a device that logs out (it sends `pushEndpoint`), on every device when
 *    the member logs out everywhere or resets the password, and on every other device when the
 *    password is changed (services/push.js).
 */
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Users = require("../models/users");
const Settings = require("../models/settings");
const LoginAttempts = require("../services/loginAttempts");
const Safety = require("../services/safety");
const Consents = require("../services/consents");
const { issueOtp, consumeOtp, consumeLink, dropLink } = require("../services/otpService");
const { isEmailConfigured } = require("../services/mailer");
const Mfa = require("../services/mfa");
const TrustedDevices = require("../services/trustedDevices");
const Push = require("../services/push");
const Passkeys = require("../services/passkeys");
const LegacyImport = require("../services/legacyImport");
const { createToken, bearer, userFromToken } = require("../middleware/requireAuth");
const { meView } = require("../services/views");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");

// 403 ACCOUNT_SUSPENDED with the guideline cited and the state of any request for review (services/safety.js).
const suspended = (user) => Safety.suspendedError(user);

/**
 * Ends a successful password, email-code or reset step: a session, or, when the account has an
 * authenticator app, a short-lived challenge for POST /auth/login/mfa (services/mfa.js). A device the
 * member trusted after a second step in the last 24 hours (req.body.deviceTokens) skips the challenge.
 */
const finishSignIn = async (req, res, user, extra = {}) => {
    res.set("Cache-Control", "no-store");
    if (await Mfa.hasConfirmedFactor(user.id)) {
        if (await TrustedDevices.isTrusted(user.id, req.body?.deviceTokens)) {
            return H.ok(res, { ...(await session(user)), trustedDevice: true, ...extra });
        }
        return H.ok(res, { mfaRequired: true, challenge: Mfa.issueChallenge(user), methods: ["totp", "recovery_code"], ...extra });
    }
    return H.ok(res, { ...(await session(user)), ...extra });
};

/** A new session for the member. `signedInAt` keeps the original sign-in time when a session is renewed. */
const session = async (user, { signedInAt } = {}) => {
    const profile = Users.expandProfile(await Users.getProfile(user.id));
    const settings = await Settings.getSettings(user.id);
    return { token: createToken(user, { signedInAt }), user: meView(user, profile, settings) };
};

/**
 * How codes reach people: "email"; "console" (local development only: codes are printed in the API
 * server log, never returned by the API, and the console provider is refused in production); or
 * "off" (no email provider, so nothing that needs a code is offered).
 */
const emailDelivery = () => {
    if (!isEmailConfigured()) return "off";
    return String(process.env.EMAIL_PROVIDER || "").toLowerCase() === "console" ? "console" : "email";
};

/**
 * GET /auth/prepare: asked when a log-in or sign-up screen opens. Wakes the earlier service that
 * members who joined there are checked against (services/legacyImport.js), so their first log-in is not
 * kept waiting. Reads nothing and says nothing about anyone.
 */
const prepare = (req, res) => {
    res.set("Cache-Control", "no-store");
    LegacyImport.wake();
    H.ok(res, { ready: true });
};

const config = (req, res) => H.ok(res, {
    emailCodes: isEmailConfigured(),
    emailDelivery: emailDelivery(),
    smsCodes: false,
    googleSignIn: Boolean(process.env.GOOGLE_CLIENT_ID),
    passwordRules: H.PASSWORD_RULES
});

const signup = async (req, res) => {
    const displayName = H.str(req.body?.fullName, "fullName", { max: 80, min: 2 });
    const email = H.email(req.body?.email);
    const password = H.password(req.body?.password);
    const phone = req.body?.phone ? H.indianPhone(req.body.phone) : null;
    if (req.body?.acceptTerms !== true) throw ApiError.badRequest("Please accept the Terms of Service and Privacy Policy", [{ field: "acceptTerms" }]);

    if (await Users.findByEmail(email)) throw ApiError.conflict("An account with this email already exists. Please log in instead.");
    // Someone who joined on the earlier service and signs up again with the same email and password
    // gets their own account back rather than a second one (services/legacyImport.js).
    const moved = LegacyImport.enabled() ? await LegacyImport.signIn(email, password) : null;
    if (moved) {
        if (moved.status === "suspended") throw await suspended(moved);
        return finishSignIn(req, res, moved, { moved: true, verification: { required: false, sent: false } });
    }
    if (phone && await Users.findByPhone(phone)) throw ApiError.conflict("This mobile number is already linked to another account.");

    const user = await Users.createUser({ email, displayName, phone, passwordHash: await Users.hashPassword(password) });
    // The acceptance is recorded with its time and the version of each document (services/consents.js).
    await Consents.record(user.id, "terms_of_service");
    await Consents.record(user.id, "privacy_policy");

    // Email confirmation: required when email is configured, otherwise the account starts unconfirmed
    // and the Account page offers to confirm it later.
    let verification = { required: false, sent: false };
    if (isEmailConfigured()) {
        verification = { required: true, sent: false };
        try {
            Object.assign(verification, await issueOtp({ subject: user.id, purpose: "signup", target: email }), { sent: true });
        } catch {
            verification.sent = false;
        }
    }
    H.ok(res, { ...(await session(user)), verification }, 201);
};

/**
 * The sign-in time of the session this request carries (claim "at"; "iat" for tokens from before it).
 * A token given to someone already signed in keeps it, so the one-year limit on renewal (meController
 * refreshSession) cannot be reset by confirming an email address. Only a password or code starts a new one.
 */
const signedInAtOf = (req) => {
    const claims = jwt.decode(bearer(req) || "") || {};
    const at = Number(claims.at || claims.iat || 0);
    return at > 0 ? at : undefined;
};

const verifyEmail = async (req, res) => {
    const user = req.user;
    const keep = { signedInAt: signedInAtOf(req) };
    if (user.email_verified) return H.ok(res, await session(user, keep));
    await consumeOtp({ subject: user.id, purpose: "signup", code: String(req.body?.code || "") });
    await dropLink(user.id, "signup");
    const updated = await Users.updateUser(user.id, { email_verified: 1 });
    H.ok(res, await session(updated, keep));
};

/**
 * POST /auth/verify-email/link { token }: the link in the confirmation email (24 hours, once). Needs no
 * session, so it works on another device; it confirms the address only and signs nobody in. When the
 * request carries the same member's session, the answer includes a fresh session to continue with.
 */
const verifyEmailLink = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const link = await consumeLink({ token: req.body?.token, purpose: "signup" });
    const user = await Users.findById(link.subject);
    // The address must still be the one the link was sent to.
    if (!user || user.status === "deleted" || String(user.email).toLowerCase() !== String(link.target).toLowerCase()) {
        throw new ApiError(400, "INVALID_LINK", "This link has expired or has already been used. Log in and ask for a new code.");
    }
    const updated = user.email_verified ? user : await Users.updateUser(user.id, { email_verified: 1 });
    const token = bearer(req);
    const viewer = token ? await userFromToken(token) : null;
    const signedIn = Boolean(viewer && viewer.id === user.id);
    H.ok(res, { verified: true, ...(signedIn ? await session(updated, { signedInAt: signedInAtOf(req) }) : {}) });
};

const resendEmailCode = async (req, res) => {
    if (req.user.email_verified) throw ApiError.badRequest("Your email is already confirmed");
    H.ok(res, await issueOtp({ subject: req.user.id, purpose: "signup", target: req.user.email }));
};

// Checked when no account matches, so an unknown address takes as long to refuse as a wrong password.
let dummyHash = null;
const hashToCompare = (user) => {
    if (user) return user.password_hash;
    if (!dummyHash) dummyHash = Users.hashPassword(crypto.randomBytes(18).toString("base64url"));
    return dummyHash;
};

const login = async (req, res) => {
    const typed = H.str(req.body?.identifier ?? req.body?.email, "identifier", { max: 254 });
    // Not trimmed: passwords are stored exactly as they were chosen.
    const pass = req.body?.password;
    if (typeof pass !== "string" || !pass) throw ApiError.badRequest("Enter your password", [{ field: "password" }]);
    if (pass.length > 128) throw ApiError.badRequest("password must be at most 128 characters", [{ field: "password" }]);
    const byEmail = typed.includes("@");
    const identifier = byEmail ? typed.toLowerCase() : H.indianPhone(typed, "identifier");
    await LoginAttempts.assertNotLocked(identifier);
    const found = byEmail ? await Users.findByEmail(identifier) : await Users.findByPhone(identifier);
    // A mobile number is used to sign in only once it has been verified (SMS is not set up yet).
    const user = found && found.status !== "deleted" && found.password_hash && (byEmail || found.phone_verified) ? found : null;
    const matches = await bcrypt.compare(pass, await hashToCompare(user));
    if (!user && !found && byEmail && LegacyImport.enabled()) {
        // No account here: the member may have joined on the earlier service (services/legacyImport.js).
        // When that service cannot answer, this throws 503 SIGN_IN_DELAYED before a failure is counted:
        // the password was never checked, so the member is not told it is wrong.
        const moved = await LegacyImport.signIn(identifier, pass, { strict: true });
        if (moved) {
            await LoginAttempts.clearFailures(identifier);
            return finishSignIn(req, res, moved, { reactivated: false, moved: true });
        }
    }
    if (!user || !matches) {
        await LoginAttempts.recordFailure(identifier);
        throw ApiError.unauthorized("Incorrect email, mobile number or password");
    }
    await LoginAttempts.clearFailures(identifier);
    if (user.status === "suspended") throw await suspended(user);
    let current = user;
    if (user.status === "deactivated") current = await Users.updateUser(user.id, { status: "active" });
    return finishSignIn(req, res, current, { reactivated: user.status === "deactivated" });
};

/**
 * POST /auth/login/mfa { challenge, code, trustDevice }: the second step, with a 6-digit app code or a
 * recovery code. With trustDevice: true the answer carries `trustedDevice: { token, expiresAt }` for the
 * device to keep and present (deviceTokens) at its next sign-ins in the next 24 hours.
 */
const loginMfa = async (req, res) => {
    const claims = Mfa.readChallenge(req.body?.challenge);
    const user = await Users.findById(claims.sub);
    if (!user || user.status === "deleted" || Number(user.token_version || 0) !== Number(claims.tv)) {
        throw new ApiError(401, "MFA_CHALLENGE_EXPIRED", "That sign-in took too long. Enter your password again.");
    }
    if (user.status === "suspended") throw await suspended(user);
    const key = `mfa:${user.id}`;
    await LoginAttempts.assertNotLocked(key);
    if (!(await Mfa.verifySecondFactor(user.id, req.body?.code))) {
        await LoginAttempts.recordFailure(key);
        throw new ApiError(401, "INVALID_MFA_CODE", "That code didn't work. Use the newest code from your authenticator app, or one of your recovery codes.");
    }
    await LoginAttempts.clearFailures(key);
    const status = await Mfa.status(user.id);
    const trusted = req.body?.trustDevice === true ? await TrustedDevices.trust(user.id, req.get("user-agent")) : null;
    res.set("Cache-Control", "no-store");
    H.ok(res, { ...(await session(user)), recoveryCodesLeft: status.recoveryCodesLeft, ...(trusted ? { trustedDevice: trusted } : {}) });
};

/** Sign-in with an emailed code (only when email is configured). */
const requestLoginCode = async (req, res) => {
    const email = H.email(req.body?.email);
    const user = await Users.findByEmail(email);
    // Same answer whether or not the account exists.
    if (!isEmailConfigured()) await issueOtp({ subject: "x", purpose: "login", target: email });
    if (user && user.status !== "deleted") {
        // A wait between codes or a locked code gives the same answer as an unknown address, so this
        // endpoint never reveals whether an account exists. An earlier code stays valid until it expires.
        try { await issueOtp({ subject: user.id, purpose: "login", target: email, client: req.ip }); } catch { /* same answer */ }
    }
    H.ok(res, { message: "If an account exists for this email, we have sent a 6-digit code.", resendAfterSeconds: 30 });
};

const loginWithCode = async (req, res) => {
    const email = H.email(req.body?.email);
    const user = await Users.findByEmail(email);
    if (!user || user.status === "deleted") throw new ApiError(400, "INVALID_OTP", "The code is incorrect or has expired");
    await consumeOtp({ subject: user.id, purpose: "login", code: String(req.body?.code || "") });
    if (user.status === "suspended") throw await suspended(user);
    const updated = await Users.updateUser(user.id, { email_verified: 1, status: user.status === "deactivated" ? "active" : user.status });
    await LoginAttempts.clearFailures(email);
    return finishSignIn(req, res, updated);
};

const forgotPassword = async (req, res) => {
    const email = H.email(req.body?.email);
    if (!isEmailConfigured()) {
        throw new ApiError(503, "EMAIL_UNAVAILABLE", "Password reset by email is not available yet. If you are still signed in on another device, go to Settings > Help & Support > Contact Support.");
    }
    const user = await Users.findByEmail(email);
    if (user && user.status !== "deleted") {
        // Same answer whatever happens here (see requestLoginCode).
        try { await issueOtp({ subject: user.id, purpose: "reset", target: email, client: req.ip }); } catch { /* same answer */ }
    }
    H.ok(res, { message: "If an account exists for this email, we have sent a code to reset your password.", resendAfterSeconds: 30 });
};

const resetPassword = async (req, res) => {
    const email = H.email(req.body?.email);
    const newPassword = H.password(req.body?.newPassword, "newPassword");
    const user = await Users.findByEmail(email);
    if (!user || user.status === "deleted") throw new ApiError(400, "INVALID_OTP", "The code is incorrect or has expired");
    await consumeOtp({ subject: user.id, purpose: "reset", code: String(req.body?.code || "") });
    if (user.status === "suspended") throw await suspended(user);
    // Every existing session stops working (token_version), no device skips the second step any more,
    // and passkeys are deleted. Resetting signs the member in on this device, so a deactivated account
    // is reactivated, as with any other sign-in.
    await TrustedDevices.forgetAll(user.id);
    await Push.forgetAll(user.id);
    const passkeysRemoved = await Passkeys.removeAll(user.id);
    const updated = await Users.updateUser(user.id, {
        password_hash: await Users.hashPassword(newPassword),
        token_version: Number(user.token_version || 0) + 1,
        email_verified: 1,
        status: user.status === "deactivated" ? "active" : user.status
    });
    await LoginAttempts.clearFailures(email, user.phone);
    return finishSignIn(req, res, updated, { reactivated: user.status === "deactivated", passkeysRemoved });
};

const changePassword = async (req, res) => {
    const newPassword = H.password(req.body?.newPassword, "newPassword");
    if (req.user.password_hash && !(await Users.checkPassword(req.user, req.body?.currentPassword))) {
        throw ApiError.badRequest("Your current password is incorrect", [{ field: "currentPassword" }]);
    }
    const updated = await Users.updateUser(req.user.id, {
        password_hash: await Users.hashPassword(newPassword),
        token_version: Number(req.user.token_version || 0) + 1
    });
    await TrustedDevices.forgetAll(req.user.id);
    await Push.forgetAll(req.user.id, { exceptEndpoint: typeof req.body?.pushEndpoint === "string" ? req.body.pushEndpoint : null });
    // Other devices are signed out and asked for the second step again; this device gets a fresh token.
    // Without a current password to check (an account that never had one) it keeps the sign-in time.
    H.ok(res, await session(updated, req.user.password_hash ? {} : { signedInAt: signedInAtOf(req) }));
};

const logout = async (req, res) => {
    if (req.body?.everywhere === true) {
        await Users.updateUser(req.user.id, { token_version: Number(req.user.token_version || 0) + 1 });
        await TrustedDevices.forgetAll(req.user.id);
        await Push.forgetAll(req.user.id);
    } else if (typeof req.body?.pushEndpoint === "string" && req.body.pushEndpoint) {
        await Push.unsubscribe(req.user.id, { endpoint: req.body.pushEndpoint });
    }
    H.ok(res, { loggedOut: true });
};

module.exports = {
    loginMfa, prepare, config, signup, verifyEmail, verifyEmailLink, resendEmailCode, login, requestLoginCode, loginWithCode, forgotPassword, resetPassword, changePassword, logout, session };
