/**
 * Passkeys (services/passkeys.js): signing in with a phone's or computer's screen lock, and the list of
 * passkeys in Settings > Password & Security.
 *
 * Signed out:
 *   POST /auth/passkey/options            → { publicKey } for navigator.credentials.get()
 *   POST /auth/passkey { credential }     → a session (no authenticator-app step: the device checked the member)
 * Signed in:
 *   GET    /me/passkeys                   → { passkeys, userHandle, rpId, max }
 *   POST   /me/passkeys/options { password } → { publicKey } for navigator.credentials.create()
 *   POST   /me/passkeys { credential, label? } → the new passkey and the list; the member is emailed
 *   PATCH  /me/passkeys/:id { label }     → rename
 *   DELETE /me/passkeys/:id               → remove
 *
 * The feature switch `passkeys` gates the options, adding and signing in; the list, renaming and
 * removing always work, so a member can always take a passkey off the account.
 */
const jwt = require("jsonwebtoken");
const H = require("../utils/helpers");
const ApiError = require("../utils/ApiError");
const Users = require("../models/users");
const Safety = require("../services/safety");
const Passkeys = require("../services/passkeys");
const Mailer = require("../services/mailer");
const { bearer } = require("../middleware/requireAuth");
const { requirePassword } = require("./securityController");
const { session } = require("./authController");

/** An account without a password proves it is the member by a sign-in this recent. */
const RECENT_SIGN_IN_SECONDS = 15 * 60;

const confirmIdentity = async (req) => {
    if (req.user.password_hash) return requirePassword(req);
    const claims = jwt.decode(bearer(req) || "") || {};
    const at = Number(claims.at || claims.iat || 0);
    if (!at || Date.now() / 1000 - at > RECENT_SIGN_IN_SECONDS) {
        throw new ApiError(400, "RECENT_SIGN_IN_REQUIRED", "For your security, log out and log in again, then add the passkey within 15 minutes. Or set a password first.");
    }
    return req.user;
};

const istTime = (date = new Date()) => `${date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })} IST`;

/** Tells the member a passkey was added. Never fails the request: the passkey is already saved. */
const emailAdded = async (user, passkey) => {
    if (!Mailer.isEmailConfigured() || !user.email) return false;
    try {
        await Mailer.sendEmail({
            to: user.email,
            purpose: "security:passkey_added",
            subject: "A passkey was added to your Sambandh account",
            text: `A passkey named "${passkey.label}" was added to your Sambandh account on ${istTime()}. It lets you log in with the screen lock of your device: your fingerprint, face or PIN.\n\nIf you did not add it, log in, remove it in Settings > Password & Security > Passkeys, and change your password.`
        });
        return true;
    } catch (error) {
        console.error("Passkey email failed: code=%s", error.code || "none");
        return false;
    }
};

/** POST /auth/passkey/options */
const signInOptions = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, { publicKey: await Passkeys.authenticationOptions() });
};

/** POST /auth/passkey { credential } */
const signIn = async (req, res) => {
    const { userId } = await Passkeys.authenticate(req.body?.credential);
    const user = await Users.findById(userId);
    if (!user || user.status === "deleted") {
        throw new ApiError(400, "PASSKEY_NOT_ACCEPTED", "That passkey could not be used. Please try again, or log in with your password.");
    }
    if (user.status === "suspended") throw await Safety.suspendedError(user);
    const current = user.status === "deactivated" ? await Users.updateUser(user.id, { status: "active" }) : user;
    res.set("Cache-Control", "no-store");
    H.ok(res, { ...(await session(current)), reactivated: user.status === "deactivated" });
};

/** GET /me/passkeys */
const list = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await Passkeys.state(req.user.id));
};

/** POST /me/passkeys/options { password } */
const addOptions = async (req, res) => {
    const user = await confirmIdentity(req);
    res.set("Cache-Control", "no-store");
    H.ok(res, { publicKey: await Passkeys.registrationOptions(user) });
};

/** POST /me/passkeys { credential, label } */
const add = async (req, res) => {
    const out = await Passkeys.register(req.user, req.body?.credential, { userAgent: req.get("user-agent") || "", label: req.body?.label });
    const emailed = await emailAdded(req.user, out.passkey);
    res.set("Cache-Control", "no-store");
    H.ok(res, { ...out, emailed }, 201);
};

/** PATCH /me/passkeys/:id { label } */
const rename = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await Passkeys.rename(req.user.id, req.params.id, req.body?.label));
};

/** DELETE /me/passkeys/:id */
const remove = async (req, res) => {
    res.set("Cache-Control", "no-store");
    H.ok(res, await Passkeys.remove(req.user.id, req.params.id));
};

module.exports = { signInOptions, signIn, list, addOptions, add, rename, remove, RECENT_SIGN_IN_SECONDS };
