/**
 * Careers: public job listings, candidate accounts and applications (services/hiring/*).
 *
 * A careers account is separate from a dating account: its own table, its own token audience
 * (services/hiring/access.js) and its own one-time code purposes (careers_verify, careers_login,
 * careers_reset). A dating session never opens these routes, and a careers session never opens a
 * dating route.
 *
 * Rules kept here:
 *  - registration, sign-in by code and password reset give the same answer whether or not an account
 *    exists, so they never reveal who has an account;
 *  - one-time codes are only ever sent by email, never returned (in local development with
 *    EMAIL_PROVIDER=console they are printed in the API server log, as for dating accounts);
 *  - failed password sign-ins are limited per typed address in the database (services/loginAttempts.js),
 *    counted apart from dating sign-ins.
 */
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { getDb, nowIso } = require("../db");
const Users = require("../models/users");
const LoginAttempts = require("../services/loginAttempts");
const { issueOtp, consumeOtp } = require("../services/otpService");
const Mailer = require("../services/mailer");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");
const { plainQuery, siteUrl } = require("../utils/careersHttp");
const Access = require("../services/hiring/access");
const C = require("../services/hiring/catalog");
const Roles = require("../services/hiring/roles");
const Apps = require("../services/hiring/applications");
const Documents = require("../services/hiring/documents");
const Privacy = require("../services/hiring/privacy");
const Staff = require("../services/hiring/staff");
const Notice = require("../services/hiring/privacyNotice");
const Alerts = require("../services/hiring/alerts");
const Talent = require("../services/hiring/talent");
const Offers = require("../services/hiring/offers");
const { getSettings, listNotifications, markNotificationsRead, audit, asCandidate, phone, cleanLinks, marks } = require("../services/hiring/common");

const PUBLIC_PAGE_SIZE = 50;
const SAVED_MAX = 200;
const invalidCode = () => new ApiError(400, "INVALID_OTP", "The code is incorrect or has expired");
const emailUnavailable = (what) => new ApiError(503, "EMAIL_UNAVAILABLE", `${what} by email is not available yet. Please sign in with your password.`);
/** Failed sign-ins are counted per address, apart from dating sign-ins with the same address. */
const attemptKey = (email) => `careers:${email}`;

let dummyHash = null;
const hashToCompare = (account) => {
    if (account) return account.password_hash;
    if (!dummyHash) dummyHash = Users.hashPassword(crypto.randomBytes(18).toString("base64url"));
    return dummyHash;
};

const accountView = (a) => ({ id: a.id, email: a.email, name: a.full_name, emailVerified: Boolean(a.email_verified), createdAt: a.created_at });
const session = (account) => ({ token: Access.createCareersToken(account), account: accountView(account) });

// ---------------- Public listings ----------------

const overview = async (req, res) => H.ok(res, { ...(await Roles.publicOverview()), meta: C.publicMeta() });

const meta = async (req, res) => H.ok(res, { ...C.publicMeta(), families: await C.families() });

/** Sort keys of the public search (roles.js searchPublic). Without the list, plainQuery drops every sort. */
const PUBLIC_SORTS = Object.freeze({ relevance: true, newest: true, closing: true });
const searchRoles = async (req, res) => H.ok(res, await Roles.searchPublic(plainQuery(req.query, { sorts: PUBLIC_SORTS, maxPageSize: PUBLIC_PAGE_SIZE })));

const languageOf = (value) => (typeof value === "string" && C.LANGUAGES.some((l) => l.key === value) ? value : "");

const roleDetail = async (req, res) => H.ok(res, await Roles.publicRole(req.params.slug, languageOf(req.query.language)));

/** Anyone may report a listing. The answer is the same whatever happens to the report. */
const reportRole = async (req, res) => {
    H.ok(res, await Staff.reportListing({ ...(req.body || {}), slug: req.params.slug }, req.account || null, { ip: req.ip }), 202);
};

const privacyNotice = async (req, res) => H.ok(res, Notice.notice(await getSettings()));

const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));

/** Public role pages for search engines: only roles that are open now (roles.js PUBLIC_WHERE). */
const sitemap = async (req, res) => {
    const base = siteUrl();
    const [rows, departments] = await Promise.all([Roles.sitemapRoles(), require("../services/hiring/pages").departmentsWithRoles()]);
    // Department pages only while they have open roles (no empty or doorway pages).
    const urls = [`<url><loc>${xml(`${base}/careers`)}</loc></url>`, `<url><loc>${xml(`${base}/careers/jobs`)}</loc></url>`,
        ...departments.filter((d) => d.openRoles > 0).map((d) => `<url><loc>${xml(`${base}/careers/departments/${d.key.replace(/_/g, "-")}`)}</loc></url>`),
        ...rows.map((r) => `<url><loc>${xml(`${base}/careers/roles/${r.slug}`)}</loc><lastmod>${xml(String(r.updated_at).slice(0, 10))}</lastmod></url>`)];
    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("Cache-Control", "public, max-age=300, s-maxage=300");
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);
};

// ---------------- Careers accounts ----------------

const REGISTERED = "If this email address is new to Sambandh Careers, your account is ready: sign in with your email address and password. If you already have a careers account, sign in or reset your password.";

/**
 * Creates a careers account. Always answers 202 with the same message, whether the address was new or
 * already registered (an existing account is never changed), so the answer does not reveal who has an
 * account. The client then signs in with POST /auth/login.
 */
const register = async (req, res) => {
    const email = H.email(req.body?.email);
    const password = H.password(req.body?.password);
    const name = H.str(req.body?.name, "name", { min: 2, max: 80 });
    // Hashed in both cases, so a known address takes as long as a new one.
    const hash = await Users.hashPassword(password);
    let created = null;
    if (!(await Access.accountByEmail(email))) {
        try {
            created = await Access.createAccount({ email, fullName: name, passwordHash: hash });
        } catch (error) {
            // Two requests at once: the unique email index keeps one account.
            if (!(await Access.accountByEmail(email))) throw error;
        }
    }
    if (Mailer.isEmailConfigured()) {
        try {
            if (created) {
                await issueOtp({ subject: created.id, purpose: "careers_verify", target: email });
            } else {
                await Mailer.sendEmail({
                    to: email, subject: "Your Sambandh careers account",
                    text: "Someone tried to create a Sambandh careers account with this email address. You already have one: sign in, or reset your password if you have forgotten it.\n\nIf this was not you, you can ignore this email."
                });
            }
        } catch { /* same answer */ }
    }
    H.ok(res, { message: REGISTERED, emailVerification: Mailer.isEmailConfigured() }, 202);
};

const login = async (req, res) => {
    const email = H.email(req.body?.email);
    // Not trimmed: passwords are stored exactly as they were chosen.
    const pass = req.body?.password;
    if (typeof pass !== "string" || !pass) throw ApiError.badRequest("Enter your password", [{ field: "password" }]);
    if (pass.length > 128) throw ApiError.badRequest("password must be at most 128 characters", [{ field: "password" }]);
    await LoginAttempts.assertNotLocked(attemptKey(email));
    const found = await Access.accountByEmail(email);
    const account = found && found.status === "active" && found.password_hash ? found : null;
    const matches = await bcrypt.compare(pass, await hashToCompare(account));
    if (!account || !matches) {
        await LoginAttempts.recordFailure(attemptKey(email));
        throw ApiError.unauthorized("Incorrect email or password");
    }
    await LoginAttempts.clearFailures(attemptKey(email));
    H.ok(res, session(account));
};

/**
 * body: { purpose: 'login' (default) | 'verify', email }. 'login' sends a sign-in code and answers the
 * same whether or not the account exists. 'verify' needs a careers session and sends a code that
 * confirms its email address.
 */
const requestCode = async (req, res) => {
    const purpose = H.oneOf(req.body?.purpose ?? "login", "purpose", ["login", "verify"]);
    if (!Mailer.isEmailConfigured()) throw emailUnavailable(purpose === "login" ? "Signing in with a code" : "Confirming your address");
    if (purpose === "verify") {
        if (!req.account) throw ApiError.unauthorized("Please sign in to your careers account");
        if (req.account.email_verified) return H.ok(res, { message: "Your email address is already confirmed.", alreadyVerified: true });
        const sent = await issueOtp({ subject: req.account.id, purpose: "careers_verify", target: req.account.email });
        return H.ok(res, { message: "We have sent a 6-digit code to your email address.", ...sent });
    }
    const email = H.email(req.body?.email);
    const account = await Access.accountByEmail(email);
    if (account && account.status === "active") {
        // A wait between codes or a locked code gives the same answer as an unknown address.
        try { await issueOtp({ subject: account.id, purpose: "careers_login", target: email, client: req.ip }); } catch { /* same answer */ }
    }
    H.ok(res, { message: "If a careers account exists for this email, we have sent a 6-digit code.", resendAfterSeconds: 30 });
};

/** Sign in with the emailed code. Proves control of the address, so it also confirms it. */
const signInWithCode = async (req, res) => {
    const email = H.email(req.body?.email);
    const account = await Access.accountByEmail(email);
    if (!account || account.status !== "active") throw invalidCode();
    await consumeOtp({ subject: account.id, purpose: "careers_login", code: String(req.body?.code || "") });
    const updated = await Access.updateAccount(account.id, { email_verified: 1 });
    await LoginAttempts.clearFailures(attemptKey(email));
    H.ok(res, session(updated));
};

const verifyEmail = async (req, res) => {
    if (!req.account.email_verified) {
        await consumeOtp({ subject: req.account.id, purpose: "careers_verify", code: String(req.body?.code || "") });
        req.account = await Access.updateAccount(req.account.id, { email_verified: 1 });
    }
    H.ok(res, { account: accountView(req.account) });
};

const forgotPassword = async (req, res) => {
    const email = H.email(req.body?.email);
    if (!Mailer.isEmailConfigured()) throw emailUnavailable("Password reset");
    const account = await Access.accountByEmail(email);
    if (account && account.status === "active") {
        try { await issueOtp({ subject: account.id, purpose: "careers_reset", target: email, client: req.ip }); } catch { /* same answer */ }
    }
    H.ok(res, { message: "If a careers account exists for this email, we have sent a code to reset your password.", resendAfterSeconds: 30 });
};

/** body: { email, code, newPassword }. Every other session of the account stops working. */
const resetPassword = async (req, res) => {
    const email = H.email(req.body?.email);
    const newPassword = H.password(req.body?.newPassword ?? req.body?.password, "newPassword");
    const account = await Access.accountByEmail(email);
    if (!account || account.status !== "active") throw invalidCode();
    await consumeOtp({ subject: account.id, purpose: "careers_reset", code: String(req.body?.code || "") });
    const updated = await Access.updateAccount(account.id, {
        password_hash: await Users.hashPassword(newPassword), token_version: Number(account.token_version || 0) + 1, email_verified: 1
    });
    await LoginAttempts.clearFailures(attemptKey(email));
    H.ok(res, session(updated));
};

/** body: { everywhere: true } also ends every other session of the account. */
const logout = async (req, res) => {
    if (req.body?.everywhere === true) await Access.updateAccount(req.account.id, { token_version: Number(req.account.token_version || 0) + 1 });
    H.ok(res, { loggedOut: true });
};

// ---------------- Candidate profile ----------------

const profileView = async (account, candidate) => {
    const staff = await getDb().prepare("SELECT id FROM hiring_members WHERE account_id = ? AND status = 'active'").get(account.id);
    return {
        account: accountView(account),
        profile: {
            name: candidate.full_name || account.full_name, phone: candidate.phone, country: candidate.country, timezone: candidate.timezone,
            links: H.parseJson(candidate.links, []), communicationPreferences: { email: H.parseJson(candidate.comm_prefs, {}).email !== false }
        },
        restricted: Boolean(candidate.restricted_at),
        emailVerificationRequired: Mailer.isEmailConfigured() && !account.email_verified,
        hiringAccess: Boolean(staff)
    };
};

const getMe = async (req, res) => H.ok(res, await profileView(req.account, req.candidate));

/**
 * body: { name, phone, country, timezone, links, communicationPreferences: { email } }. These details fill
 * in the next application; an application already sent keeps the details it was sent with.
 */
const updateMe = async (req, res) => {
    const b = req.body || {};
    const f = {};
    if (b.name !== undefined) f.full_name = H.str(b.name, "name", { min: 2, max: 80 });
    if (b.phone !== undefined) f.phone = b.phone ? phone(b.phone) : "";
    if (b.country !== undefined) {
        if (b.country && (typeof b.country !== "string" || !C.COUNTRY_NAMES[b.country] || b.country === C.WORLDWIDE)) throw ApiError.badRequest("Choose your country from the list", [{ field: "country" }]);
        f.country = b.country || "";
    }
    if (b.timezone !== undefined) {
        if (b.timezone && !C.isTimeZone(b.timezone)) throw ApiError.badRequest("Choose a time zone such as Asia/Kolkata", [{ field: "timezone" }]);
        f.timezone = b.timezone || "";
    }
    if (b.links !== undefined) f.links = JSON.stringify(cleanLinks(b.links) || []);
    if (b.communicationPreferences !== undefined) {
        const prefs = H.plainObject(b.communicationPreferences, "communicationPreferences", { maxBytes: 200 });
        if (prefs.email !== undefined && typeof prefs.email !== "boolean") throw ApiError.badRequest("communicationPreferences.email must be true or false", [{ field: "communicationPreferences" }]);
        f.comm_prefs = JSON.stringify({ ...H.parseJson(req.candidate.comm_prefs, {}), ...(prefs.email !== undefined ? { email: prefs.email } : {}) });
    }
    const keys = Object.keys(f).filter((k) => f[k] !== req.candidate[k]);
    if (keys.length) {
        const now = nowIso();
        await getDb().transaction(async (tx) => {
            await tx.prepare(`UPDATE candidates SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => f[k]), now, req.candidate.id);
            if (keys.includes("full_name")) await tx.prepare("UPDATE careers_accounts SET full_name = ?, updated_at = ? WHERE id = ?").run(f.full_name, now, req.account.id);
            await audit(asCandidate(req.candidate), "candidate.profile", { type: "candidate", id: req.candidate.id, detail: { changed: keys } }, tx);
        });
    }
    const account = await Access.accountById(req.account.id);
    const candidate = await getDb().prepare("SELECT * FROM candidates WHERE id = ?").get(req.candidate.id);
    H.ok(res, await profileView(account, candidate));
};

// ---------------- Applications ----------------

/** The slug of a role named by roleSlug or roleId. Visibility is checked by the service that uses it. */
const slugOf = async (b = {}) => {
    if (typeof b.roleSlug === "string" && b.roleSlug) return b.roleSlug;
    if (b.roleId !== undefined) {
        const row = await getDb().prepare("SELECT slug FROM job_roles WHERE id = ? AND deleted_at IS NULL").get(H.id(b.roleId, "roleId"));
        if (row) return row.slug;
        throw ApiError.notFound("Role not found");
    }
    throw ApiError.badRequest("Choose a role", [{ field: "roleSlug" }]);
};

const myApplications = async (req, res) => H.ok(res, await Apps.listMine(req.candidate));

const startApplication = async (req, res) => {
    const view = await Apps.startApplication(req.candidate, req.account, await slugOf(req.body));
    H.ok(res, view, view.existing ? 200 : 201);
};

const getApplication = async (req, res) => H.ok(res, await Apps.candidateView(req.candidate, req.params.id));
const saveApplication = async (req, res) => H.ok(res, await Apps.saveDraft(req.candidate, req.params.id, req.body));
const deleteApplication = async (req, res) => H.ok(res, await Apps.deleteDraft(req.candidate, req.params.id));

/** body: { kind: 'cv' | 'cover_letter' | 'portfolio', name, data (base64, up to 2.5 MB) }. */
const addDocument = async (req, res) => {
    const b = req.body || {};
    H.ok(res, await Apps.addDocument(req.candidate, req.params.id, { kind: b.kind, filename: b.name ?? b.filename, data: b.data }), 201);
};
const removeDocument = async (req, res) => H.ok(res, await Apps.removeDocument(req.candidate, req.params.id, req.params.docId));
const documentLink = async (req, res) => H.ok(res, await Apps.documentLink(req.candidate, req.params.id, req.params.docId));
const submit = async (req, res) => H.ok(res, await Apps.submit(req.candidate, req.account, req.params.id, req.body));
const withdraw = async (req, res) => H.ok(res, await Apps.withdraw(req.candidate, req.params.id, req.body));
const reply = async (req, res) => H.ok(res, await Apps.reply(req.candidate, req.params.id, req.body), 201);
const markMessagesRead = async (req, res) => H.ok(res, await Apps.markMessagesRead(req.candidate, req.params.id));
const respondInterview = async (req, res) => H.ok(res, await Apps.respondInterview(req.candidate, req.params.id, req.body));
const answerOffer = async (req, res) => H.ok(res, await Offers.answer(req.candidate, req.params.id, req.body));

// ---------------- Saved roles ----------------

/** Saved roles that can still be shown publicly (open, paused or closed, never held, from an approved partner). */
const savedList = async (candidate) => {
    const db = getDb();
    const saved = await db.prepare("SELECT role_id, created_at FROM saved_roles WHERE candidate_id = ? ORDER BY created_at DESC LIMIT ?").all(candidate.id, SAVED_MAX);
    const ids = saved.map((s) => s.role_id);
    const rows = ids.length ? await db.prepare(`${Roles.CARD_SELECT} WHERE r.id IN (${marks(ids)}) AND r.deleted_at IS NULL AND r.published_at IS NOT NULL
        AND r.status IN ('open', 'paused', 'closed') AND r.moderation_hold = 0 AND (r.partner_id IS NULL OR pr.status = 'approved')`).all(...ids) : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const shown = saved.filter((s) => byId.has(s.role_id));
    const cards = await Roles.cardsFor(shown.map((s) => byId.get(s.role_id)), await getSettings());
    return { items: cards.map((c, i) => ({ ...c, roleId: shown[i].role_id, savedAt: shown[i].created_at })), hidden: saved.length - shown.length };
};

const listSaved = async (req, res) => H.ok(res, await savedList(req.candidate));

const saveRole = async (req, res) => {
    const role = await Roles.publicBySlug(await slugOf(req.body));
    const db = getDb();
    const n = Number((await db.prepare("SELECT COUNT(*) AS n FROM saved_roles WHERE candidate_id = ?").get(req.candidate.id)).n);
    if (n >= SAVED_MAX) throw new ApiError(409, "TOO_MANY_SAVED", `You can save up to ${SAVED_MAX} roles. Remove one first.`);
    await db.prepare("INSERT INTO saved_roles (candidate_id, role_id, created_at) VALUES (?, ?, ?) ON CONFLICT (candidate_id, role_id) DO NOTHING").run(req.candidate.id, role.id, nowIso());
    H.ok(res, await savedList(req.candidate), 201);
};

const unsaveRole = async (req, res) => {
    await getDb().prepare("DELETE FROM saved_roles WHERE candidate_id = ? AND role_id = ?").run(req.candidate.id, H.id(req.params.roleId, "roleId"));
    H.ok(res, await savedList(req.candidate));
};

// ---------------- Job alerts and the talent community ----------------

const listAlerts = async (req, res) => H.ok(res, await Alerts.list(req.candidate, req.account));
/** body: { filters, name?, email? }. 201 for a new alert; 200 with `existing` when the same search is already saved. */
const createAlert = async (req, res) => {
    const result = await Alerts.create(req.candidate, req.account, req.body || {});
    H.ok(res, result, result.existing ? 200 : 201);
};
const updateAlert = async (req, res) => H.ok(res, await Alerts.update(req.candidate, req.account, req.params.id, req.body || {}));
const alertSeen = async (req, res) => H.ok(res, await Alerts.markSeen(req.candidate, req.account, req.params.id));
const deleteAlert = async (req, res) => H.ok(res, await Alerts.remove(req.candidate, req.account, req.params.id));
/** The link in an alert email: GET says which alert it is about, POST stops its emails. No sign-in. */
const alertStopInfo = async (req, res) => H.ok(res, await Alerts.stopInfo(req.params.id, req.query.t));
const alertStop = async (req, res) => H.ok(res, await Alerts.stopEmails(req.params.id, req.body?.token));

const talent = async (req, res) => H.ok(res, Talent.mine(req.candidate));
const joinTalent = async (req, res) => H.ok(res, await Talent.join(req.candidate, req.body || {}));
const leaveTalent = async (req, res) => H.ok(res, await Talent.leave(req.candidate));

// ---------------- Notifications and privacy ----------------

const notifications = async (req, res) => H.ok(res, await listNotifications("candidate", req.candidate.id));
const readNotifications = async (req, res) => {
    await markNotificationsRead("candidate", req.candidate.id);
    H.ok(res, { read: true });
};

const exportData = async (req, res) => {
    const data = await Privacy.exportCandidate(req.account);
    res.set("Content-Disposition", `attachment; filename="sambandh-setu-careers-data-${new Date().toISOString().slice(0, 10)}.json"`);
    H.ok(res, data);
};

const privacyRequests = async (req, res) => H.ok(res, await Privacy.listMyRequests(req.account));
/** When `accountClosed` is true the data was erased with the account: the client should sign out. */
const createPrivacyRequest = async (req, res) => H.ok(res, await Privacy.createRequest(req.account, req.body), 201);

// ---------------- Invitations and files ----------------

const invitation = async (req, res) => H.ok(res, await Staff.invitationInfo(req.params.token));
const acceptInvitation = async (req, res) => H.ok(res, await Staff.acceptInvite(req.account, req.params.token));

/** Signed download link (2 minutes): no Authorization header needed. */
const file = (req, res) => Documents.serve(req, res);

module.exports = {
    overview, meta, searchRoles, roleDetail, reportRole, privacyNotice, sitemap,
    register, login, requestCode, signInWithCode, verifyEmail, forgotPassword, resetPassword, logout,
    getMe, updateMe, myApplications, startApplication, getApplication, saveApplication, deleteApplication,
    addDocument, removeDocument, documentLink, submit, withdraw, reply, markMessagesRead, respondInterview, answerOffer,
    listSaved, saveRole, unsaveRole, listAlerts, createAlert, updateAlert, alertSeen, deleteAlert, alertStopInfo, alertStop, talent, joinTalent, leaveTalent,
    notifications, readNotifications, exportData, privacyRequests, createPrivacyRequest,
    invitation, acceptInvitation, file
};
