/**
 * Who is calling the careers and hiring API, and what they may do.
 *
 * Candidates and hiring staff sign in to a careers account (careers_accounts), which is separate
 * from a dating account and uses its own token audience: a dating session is never accepted as a
 * candidate, and a careers session never opens a dating route.
 *
 * Staff access comes from hiring_members. Each person has one hiring role with fixed permissions
 * and a scope that limits which roles and applications they can reach. The one bridge to the
 * dating platform: an account whose team-console role includes `hiring.admin` acts as platform owner.
 */
const jwt = require("jsonwebtoken");
const { getDb, generateId, nowIso } = require("../../db");
const Users = require("../../models/users");
const Rbac = require("../rbac");
const { userFromToken, bearer, jwtSecret } = require("../../middleware/requireAuth");
const ApiError = require("../../utils/ApiError");

const ISSUER = "sambandh-setu";
const AUDIENCE = "sambandh-setu-careers";

const PERMISSIONS = {
    "roles.view": "See job roles",
    "roles.request": "Ask for a new role",
    "roles.edit": "Write and edit role drafts",
    "roles.publish": "Publish, pause and close approved roles",
    "roles.approve": "Approve role requests and publication",
    "roles.bulk": "Import, export and bulk update roles",
    "pay.approve": "Approve compensation",
    "applications.view": "See applications",
    "applications.manage": "Move applications, write notes, message candidates and schedule interviews",
    "applications.decide": "Record decisions and offers",
    "applications.export": "Export candidate records",
    "scorecards.write": "Submit scorecards",
    "metrics.view": "See hiring metrics",
    "templates.manage": "Edit role and message templates",
    "partners.manage": "Approve and manage hiring partners",
    "team.manage": "Invite people and set their hiring role",
    "listings.moderate": "Handle reports about listings and pause them",
    "privacy.manage": "Handle candidate privacy requests and retention",
    "settings.manage": "Change hiring settings",
    "audit.view": "Read the hiring audit log"
};
const ALL = Object.keys(PERMISSIONS);

/** scope: 'all' | 'assigned' (roles they own or are on the team for) | 'partner' | 'panel' (their interviews only). */
const HIRING_ROLE_DEFS = {
    owner: { name: "Platform owner", scope: "all", permissions: ALL },
    recruiting_admin: { name: "Recruiting administrator", scope: "all", permissions: ALL },
    recruiter: {
        name: "Recruiter", scope: "assigned",
        permissions: ["roles.view", "roles.request", "roles.edit", "roles.publish", "applications.view", "applications.manage", "applications.decide", "scorecards.write", "metrics.view", "templates.manage"]
    },
    hiring_manager: {
        name: "Hiring manager", scope: "assigned",
        permissions: ["roles.view", "roles.request", "roles.edit", "applications.view", "applications.decide", "scorecards.write", "metrics.view"]
    },
    interviewer: { name: "Interviewer", scope: "panel", permissions: ["scorecards.write"] },
    partner: {
        name: "Hiring partner", scope: "partner",
        permissions: ["roles.view", "roles.request", "roles.edit", "roles.publish", "applications.view", "applications.manage", "applications.decide", "scorecards.write", "metrics.view"]
    },
    moderator: { name: "Listing moderator", scope: "all", permissions: ["roles.view", "listings.moderate"] },
    auditor: { name: "Read-only auditor", scope: "all", permissions: ["roles.view", "applications.view", "metrics.view", "audit.view"] }
};

/** Roles each person may give to others: nobody can create someone with more access than they have. */
const GRANTABLE = { owner: Object.keys(HIRING_ROLE_DEFS), recruiting_admin: Object.keys(HIRING_ROLE_DEFS).filter((r) => r !== "owner") };

// ---------------- Careers accounts ----------------

const createCareersToken = (account) => jwt.sign({ ver: Number(account.token_version || 0) }, jwtSecret(), {
    subject: String(account.id), expiresIn: "7d", algorithm: "HS256", issuer: ISSUER, audience: AUDIENCE
});

const accountById = (id) => getDb().prepare("SELECT * FROM careers_accounts WHERE id = ?").get(String(id));
const accountByEmail = (email) => getDb().prepare("SELECT * FROM careers_accounts WHERE email = ?").get(String(email).toLowerCase());

const ACCOUNT_COLUMNS = new Set(["email", "full_name", "password_hash", "email_verified", "status", "token_version", "last_active_at"]);
const updateAccount = async (id, fields) => {
    const keys = Object.keys(fields).filter((k) => ACCOUNT_COLUMNS.has(k));
    if (keys.length) {
        await getDb().prepare(`UPDATE careers_accounts SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
            .run(...keys.map((k) => fields[k]), nowIso(), String(id));
    }
    return accountById(id);
};

const createAccount = async ({ email, fullName, passwordHash = null, emailVerified = false }) => {
    const id = generateId();
    const now = nowIso();
    await getDb().prepare("INSERT INTO careers_accounts (id, email, full_name, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(id, String(email).toLowerCase(), fullName, passwordHash, emailVerified ? 1 : 0, now, now);
    return accountById(id);
};

const accountFromToken = async (token) => {
    let claims;
    try {
        claims = jwt.verify(token, jwtSecret(), { algorithms: ["HS256"], issuer: ISSUER, audience: AUDIENCE });
    } catch {
        return null;
    }
    if (typeof claims.sub !== "string") return null;
    const account = await accountById(claims.sub);
    if (!account || account.status !== "active") return null;
    if (Number(claims.ver || 0) !== Number(account.token_version || 0)) return null;
    return account;
};

/** The candidate profile behind an account. Created the first time it is needed. */
const candidateOf = async (account) => {
    const db = getDb();
    const found = await db.prepare("SELECT * FROM candidates WHERE account_id = ?").get(account.id);
    if (found) return found;
    const now = nowIso();
    await db.prepare("INSERT INTO candidates (id, account_id, full_name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (account_id) DO NOTHING")
        .run(generateId(), account.id, account.full_name, account.email, now, now);
    return db.prepare("SELECT * FROM candidates WHERE account_id = ?").get(account.id);
};

const touch = (table, row) => {
    const last = Date.parse(row.last_active_at || 0);
    if (last && Date.now() - last < 5 * 60 * 1000) return;
    Promise.resolve(getDb().prepare(`UPDATE ${table} SET last_active_at = ? WHERE id = ?`).run(nowIso(), row.id)).catch(() => {});
};

const requireAccount = async (req, res, next) => {
    try {
        const token = bearer(req);
        if (!token) return next(ApiError.unauthorized("Please sign in to your careers account"));
        const account = await accountFromToken(token);
        if (!account) return next(ApiError.unauthorized("Your careers session has ended. Please sign in again."));
        req.account = account;
        touch("careers_accounts", account);
        return next();
    } catch (error) {
        return next(error);
    }
};

const requireCandidate = [requireAccount, async (req, res, next) => {
    try {
        req.candidate = await candidateOf(req.account);
        return next();
    } catch (error) {
        return next(error);
    }
}];

const optionalAccount = async (req, res, next) => {
    try {
        const token = bearer(req);
        if (token) req.account = (await accountFromToken(token)) || undefined;
    } catch { /* anonymous */ }
    next();
};

// ---------------- Hiring staff ----------------

const memberById = (id) => getDb().prepare("SELECT * FROM hiring_members WHERE id = ?").get(String(id));

const actorOf = (member, roleKey) => {
    const def = HIRING_ROLE_DEFS[roleKey];
    return {
        id: member.id, name: member.full_name, email: member.email, role: roleKey, roleName: def.name, scope: def.scope,
        partnerId: roleKey === "partner" ? member.partner_id : null, permissions: new Set(def.permissions)
    };
};

/** A platform account with `hiring.admin` gets one hiring_members row, so its actions have a stable identity. */
const platformMember = async (user) => {
    const db = getDb();
    const existing = await db.prepare("SELECT * FROM hiring_members WHERE platform_user_id = ?").get(user.id);
    if (existing) return existing;
    const now = nowIso();
    await db.prepare(`INSERT INTO hiring_members (id, platform_user_id, full_name, email, role, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'owner', 'active', ?, ?) ON CONFLICT (platform_user_id) DO NOTHING`)
        .run(generateId(), user.id, user.display_name || Users.firstName(user), user.email, now, now);
    return db.prepare("SELECT * FROM hiring_members WHERE platform_user_id = ?").get(user.id);
};

/** The hiring identity behind a token, or null. Suspended staff and suspended partners get nothing. */
const actorFromToken = async (token) => {
    const account = await accountFromToken(token);
    if (account) {
        const member = await getDb().prepare("SELECT * FROM hiring_members WHERE account_id = ? AND status = 'active'").get(account.id);
        if (!member || !HIRING_ROLE_DEFS[member.role]) return { signedIn: true, actor: null };
        if (member.partner_id) {
            const partner = await getDb().prepare("SELECT status FROM hiring_partners WHERE id = ?").get(member.partner_id);
            if (partner?.status !== "approved") return { signedIn: true, actor: null };
        }
        touch("hiring_members", member);
        return { signedIn: true, actor: actorOf(member, member.role) };
    }
    const user = await userFromToken(token);
    if (!user) return { signedIn: false, actor: null };
    if (!(await Rbac.can(user.role, "hiring.admin"))) return { signedIn: true, actor: null };
    const member = await platformMember(user);
    if (member.status !== "active") return { signedIn: true, actor: null };
    return { signedIn: true, actor: actorOf(member, "owner") };
};

/** Route guard for the hiring console: the caller needs at least one of `perms`. Everyone else gets a 404. */
const requireHiring = (...perms) => {
    for (const p of perms) if (!PERMISSIONS[p]) throw new Error(`Unknown hiring permission: ${p}`);
    return async (req, res, next) => {
        try {
            const token = bearer(req);
            if (!token) return next(ApiError.unauthorized("Please sign in to continue"));
            const { signedIn, actor } = await actorFromToken(token);
            if (!signedIn) return next(ApiError.unauthorized("Your session has ended. Please sign in again."));
            if (!actor) return next(ApiError.notFound());
            req.actor = actor;
            if (!perms.length || perms.some((p) => actor.permissions.has(p))) return next();
            return next(ApiError.forbidden("Your hiring role does not allow this"));
        } catch (error) {
            return next(error);
        }
    };
};

const can = (actor, permission) => actor.permissions.has(permission);
const need = (actor, permission) => {
    if (!can(actor, permission)) throw ApiError.forbidden("Your hiring role does not allow this");
};

/**
 * SQL condition limiting job_roles (alias r) to what the actor may see. Every query on roles or
 * applications adds it, so scope never depends on the caller remembering to filter.
 */
const roleScope = (actor, r = "r") => {
    if (actor.scope === "all") return { sql: "1 = 1", params: [] };
    if (actor.scope === "partner") return { sql: `${r}.partner_id = ?`, params: [actor.partnerId] };
    if (actor.scope === "assigned") {
        return {
            sql: `(${r}.owner_id = ? OR ${r}.created_by = ? OR EXISTS (SELECT 1 FROM job_role_team rt WHERE rt.role_id = ${r}.id AND rt.member_id = ?))`,
            params: [actor.id, actor.id, actor.id]
        };
    }
    return { sql: "1 = 0", params: [] };
};

/** The same for applications (alias a, joined to job_roles as r). Interviewers reach only their own interviews. */
const applicationScope = (actor, a = "a", r = "r") => {
    if (actor.scope !== "panel") return roleScope(actor, r);
    return {
        sql: `EXISTS (SELECT 1 FROM interviews iv JOIN interview_panel ip ON ip.interview_id = iv.id
            WHERE iv.application_id = ${a}.id AND ip.member_id = ? AND ip.conflict <> 'declared' AND iv.status <> 'cancelled')`,
        params: [actor.id]
    };
};

module.exports = {
    PERMISSIONS, HIRING_ROLE_DEFS, GRANTABLE, createCareersToken, accountById, accountByEmail, updateAccount, createAccount,
    accountFromToken, candidateOf, requireAccount, requireCandidate, optionalAccount, memberById, actorFromToken, requireHiring,
    can, need, roleScope, applicationScope
};
