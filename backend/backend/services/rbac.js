/**
 * Role-based access control for the team console.
 *
 * Every account has one role (users.role). A role is a named set of permissions stored in the
 * roles table. Built-in roles are created on first use; admins with roles.manage can edit them
 * (except member and super_admin) and create custom roles. super_admin always has every permission.
 *
 * Rules that cannot be configured away:
 *  - you can only grant a role whose permissions you already hold (no escalation);
 *  - you cannot change your own role;
 *  - the last super_admin cannot be demoted or suspended.
 */
const { getDb, nowIso } = require("../db");
const { parseJson } = require("../utils/helpers");
const ApiError = require("../utils/ApiError");

const PERMISSIONS = [
    { key: "overview.view", label: "View the console overview" },
    { key: "analytics.view", label: "View analytics and recommendation metrics" },
    { key: "guide.samples.read", label: "Read the questions members chose to share to improve Setu Guide" },
    { key: "verifications.review", label: "Review verification documents" },
    { key: "reports.review", label: "Review reports, profile photos, chat safety signals and requests for review" },
    { key: "tickets.handle", label: "Answer and close support requests" },
    { key: "members.view", label: "Search members and see account details" },
    { key: "members.suspend", label: "Suspend and reactivate members" },
    { key: "members.roles", label: "Assign roles to members" },
    { key: "features.manage", label: "Turn features on or off, roll out and announce" },
    { key: "recommendations.manage", label: "Tune the recommendation system" },
    { key: "roles.manage", label: "Create and edit roles" },
    { key: "audit.view", label: "Read the audit log" },
    { key: "membership.manage", label: "Manage the membership pricing policy, review members' prices and record equivalent verification" },
    { key: "hiring.admin", label: "Run the Careers hiring console as platform owner (every hiring permission, including candidate records)" },
    { key: "mail.use", label: "Read and answer mail in the team mailboxes they are given" },
    { key: "mail.manage", label: "Add team mailboxes, choose who uses them and see sending limits (opens every mailbox)" },
    { key: "handles.manage", label: "Manage Pen handles: kept-back names, members' requests for them, and giving a protected name to its verified owner" },
    { key: "discovery.view", label: "See Global Discovery Intelligence: guide pages, topics, checks and the knowledge base" },
    { key: "discovery.edit", label: "Edit guide pages, decide on topics and run the discovery checks" },
    { key: "discovery.review", label: "Review sensitive guide pages, publish and withdraw guides" },
    { key: "ops.tasks", label: "See teams and create, assign and update team tasks" },
    { key: "ops.manage", label: "Change the team structure and place people in teams and roles" },
    // Specialised matchmaking (services/matchmaking): documents can include financial certificates, so
    // reviewing is its own permission, given to admins and to any role a Super admin adds it to.
    { key: "matchmaking.review", label: "Review matchmaking verification applications and their documents, decide credentials and requests for review, and work the matchmaking checks" },
    { key: "matchmaking.manage", label: "Configure matchmaking communities, plan proposals, exchange rates and relationship managers, and see quotes and the revenue report (approving prices, taxes and complimentary access stay with a Super admin)" },
    { key: "matchmaking.introduce", label: "Propose introductions in the matchmaking communities they are a relationship manager of" },
    // Sambandh Utsav, Events & Competitions (services/utsav): money and final approvals are their own permissions,
    // kept by Super admins unless they add them to a role.
    { key: "utsav.view", label: "See Events & competitions: formats, events, readiness, budgets, hosting and the decision log" },
    { key: "utsav.manage", label: "Prepare formats and events, decide institutions and hosting applications, name reviewers and record readiness evidence" },
    { key: "utsav.review", label: "Decide entries held by the safety screen, clear held words, answer appeals and compute results" },
    { key: "utsav.finance", label: "Record and confirm event funding, set event ceilings and confirm financial readiness" },
    { key: "utsav.approve", label: "Approve formats and rubrics, publish events, approve results and confirm legal readiness" },
    // Knowledge & traditions (services/heritage, Phase II): reviewing also needs an appointment for the field by a
    // Super admin; approving is kept by Super admins unless they add it to a role.
    { key: "heritage.view", label: "See Knowledge & traditions: concepts, sources, records, reviews and the decision log" },
    { key: "heritage.edit", label: "Write concepts, sources and source records, send them for review and link them to event formats" },
    { key: "heritage.review", label: "Review concepts and records in the fields a Super admin appointed them for" },
    { key: "heritage.approve", label: "Approve and withdraw concepts and records after an appointed reviewer approved them" },
    // Member activity, flags and cases (services/activity, directive of 1 Jan 2027). Deny by default: no built-in role
    // but Super admin has these; a Super admin can add them to a role. Each switch in Features must also be on.
    { key: "activity.view", label: "Open Member activity: every member's matches, conversation counts, timeline and account activity (never message text)" },
    { key: "activity.transcripts", label: "Ask to read one conversation for an open case, for a short time, after a fresh authenticator code" },
    { key: "activity.audit", label: "Read who looked at members' records (access history), unusual access and staff oversight cases" },
    { key: "cases.view", label: "See Flags & cases: incidents, their sources, owners, deadlines and history" },
    { key: "cases.work", label: "Claim, acknowledge, assign, escalate, note, flag for review and decide incidents; assess private notices" },
    { key: "cases.reporters", label: "See who reported or asked for support in an incident, and what they wrote" },
    { key: "cases.approve", label: "Approve, as a second person, a wider transcript period or a private notice" }
];
const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);
const ALL = "*";
/** Kept from every built-in role but Super admin, on new and existing databases alike (no late grant). */
const ACTIVITY_PERMISSIONS = ["activity.view", "activity.transcripts", "activity.audit", "cases.view", "cases.work", "cases.reporters", "cases.approve"];

const BUILT_IN = [
    { key: "member", name: "Member", description: "Regular member. No console access.", permissions: [] },
    { key: "support", name: "Support", description: "Answers support requests.", permissions: ["overview.view", "tickets.handle", "members.view", "mail.use"] },
    { key: "verifier", name: "Verifier", description: "Reviews verification documents.", permissions: ["overview.view", "verifications.review", "members.view"] },
    { key: "moderator", name: "Moderator", description: "Keeps the community safe: reports, verification, suspensions.", permissions: ["overview.view", "reports.review", "verifications.review", "tickets.handle", "members.view", "members.suspend"] },
    { key: "analyst", name: "Analyst", description: "Reads analytics and recommendation metrics.", permissions: ["overview.view", "analytics.view", "discovery.view"] },
    // Members' own words (guide.samples.read) are read by Super admins, or by a role they add it to.
    { key: "admin", name: "Admin", description: "Runs the platform. Everything except editing roles, the Careers hiring console, reading questions members shared to improve Setu Guide, funding, approving or publishing events, reviewing or approving traditional knowledge, and member activity and cases.", permissions: PERMISSION_KEYS.filter((p) => !["roles.manage", "hiring.admin", "guide.samples.read", "utsav.finance", "utsav.approve", "heritage.review", "heritage.approve", ...ACTIVITY_PERMISSIONS].includes(p)) },
    { key: "super_admin", name: "Super admin", description: "Owner. Every permission, including roles.", permissions: [ALL] }
];
const LOCKED = new Set(["member", "super_admin"]);

/** Creates missing built-in roles (runs whenever the role cache refreshes). */
const ensureRoles = async () => {
    const db = getDb();
    const now = nowIso();
    for (const r of BUILT_IN) {
        await db.prepare(`INSERT INTO roles (key, name, description, permissions, built_in, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)
            ON CONFLICT (key) DO NOTHING`).run(r.key, r.name, r.description, JSON.stringify(r.permissions), now, now);
    }
    await applyLateGrants(db, now);
    // A built-in role's description that changed after a database was set up, while the team has not edited it.
    for (const d of LATE_DESCRIPTIONS) {
        await db.prepare("UPDATE roles SET description = ?, updated_at = ? WHERE key = ? AND description = ?")
            .run(BUILT_IN.find((r) => r.key === d.role).description, now, d.role, d.from);
    }
};
const LATE_DESCRIPTIONS = [
    { role: "admin", from: "Runs the platform. Everything except editing roles and the Careers hiring console." },
    { role: "admin", from: "Runs the platform. Everything except editing roles, the Careers hiring console and reading questions members shared to improve Setu Guide." },
    { role: "admin", from: "Runs the platform. Everything except editing roles, the Careers hiring console, reading questions members shared to improve Setu Guide, and funding, approving or publishing events." },
    { role: "admin", from: "Runs the platform. Everything except editing roles, the Careers hiring console, reading questions members shared to improve Setu Guide, funding, approving or publishing events, and reviewing or approving traditional knowledge." }
];

/**
 * Permissions added after a database was set up reach the built-in roles once (a role the team has
 * edited since keeps the team's choice afterwards: each grant is marked done in app_config).
 */
const LATE_GRANTS = [
    { id: "mail-2026-12-24", grants: { support: ["mail.use"], admin: ["mail.use", "mail.manage"] } },
    { id: "handles-2026-12-26", grants: { admin: ["handles.manage"] } },
    { id: "discovery-2026-12-27", grants: { admin: ["discovery.view", "discovery.edit", "discovery.review", "ops.tasks", "ops.manage"], analyst: ["discovery.view"] } },
    { id: "matchmaking-2026-12-30", grants: { admin: ["matchmaking.review", "matchmaking.manage", "matchmaking.introduce"] } },
    { id: "utsav-2026-12-31", grants: { admin: ["utsav.view", "utsav.manage", "utsav.review"], analyst: ["utsav.view"] } },
    { id: "heritage-2026-12-31", grants: { admin: ["heritage.view", "heritage.edit"], analyst: ["heritage.view"] } }
];
const applyLateGrants = async (db, now) => {
    for (const g of LATE_GRANTS) {
        const key = `rbac_grant:${g.id}`;
        if (await db.prepare("SELECT 1 AS x FROM app_config WHERE key = ?").get(key)) continue;
        for (const [role, perms] of Object.entries(g.grants)) {
            const row = await db.prepare("SELECT permissions FROM roles WHERE key = ?").get(role);
            if (!row) continue;
            const current = parseJson(row.permissions, []);
            const next = [...new Set([...current, ...perms])];
            if (next.length !== current.length) await db.prepare("UPDATE roles SET permissions = ?, updated_at = ? WHERE key = ?").run(JSON.stringify(next), now, role);
        }
        await db.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, '1', NULL, ?) ON CONFLICT (key) DO NOTHING").run(key, now);
    }
};

// Short in-process cache so permission checks do not hit the database on every request.
let cache = { at: 0, roles: null };
const TTL_MS = 5000;
const invalidate = () => { cache = { at: 0, roles: null }; };

const allRoles = async () => {
    if (cache.roles && Date.now() - cache.at < TTL_MS) return cache.roles;
    await ensureRoles();
    const rows = await getDb().prepare("SELECT * FROM roles ORDER BY built_in DESC, name").all();
    const roles = rows.map((r) => ({
        key: r.key, name: r.name, description: r.description, builtIn: Boolean(r.built_in), locked: LOCKED.has(r.key),
        permissions: r.key === "super_admin" ? [ALL] : parseJson(r.permissions, []).filter((p) => PERMISSION_KEYS.includes(p))
    }));
    cache = { at: Date.now(), roles };
    return roles;
};

const roleByKey = async (key) => (await allRoles()).find((r) => r.key === key) || null;

/** Effective permission list for a role key ('*' expanded). */
const permissionsOf = async (roleKey) => {
    const role = await roleByKey(roleKey || "member");
    if (!role) return [];
    return role.permissions.includes(ALL) ? [...PERMISSION_KEYS] : role.permissions;
};

const isStaffRole = async (roleKey) => (await permissionsOf(roleKey)).length > 0;

const can = async (roleKey, permission) => (await permissionsOf(roleKey)).includes(permission);

/** Can someone with `actorRole` hand out `targetRole`? Only roles whose permissions they already hold. */
const canGrant = async (actorRole, targetRole) => {
    if (actorRole === "super_admin") return true;
    const mine = new Set(await permissionsOf(actorRole));
    const theirs = await permissionsOf(targetRole);
    return theirs.every((p) => mine.has(p)) && targetRole !== "super_admin";
};

const superAdminCount = async () => Number((await getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'super_admin' AND status <> 'deleted'").get()).n);

const validateRoleInput = (body, { creating }) => {
    const out = {};
    if (creating) {
        const key = String(body.key || "").trim().toLowerCase();
        if (!/^[a-z][a-z0-9_]{2,30}$/.test(key)) throw ApiError.badRequest("Role key: 3-31 lowercase letters, numbers or underscores, starting with a letter");
        out.key = key;
    }
    if (body.name !== undefined || creating) {
        const name = String(body.name || "").trim();
        if (name.length < 2 || name.length > 40) throw ApiError.badRequest("Role name must be 2-40 characters");
        out.name = name;
    }
    if (body.description !== undefined) out.description = String(body.description || "").trim().slice(0, 160);
    if (body.permissions !== undefined || creating) {
        if (!Array.isArray(body.permissions)) throw ApiError.badRequest("permissions must be a list");
        const bad = body.permissions.filter((p) => !PERMISSION_KEYS.includes(p));
        if (bad.length) throw ApiError.badRequest(`Unknown permissions: ${bad.join(", ")}`);
        out.permissions = [...new Set(body.permissions)];
    }
    return out;
};

const createRole = async (input) => {
    const r = validateRoleInput(input, { creating: true });
    if (await roleByKey(r.key)) throw ApiError.conflict("A role with this key already exists");
    const now = nowIso();
    await getDb().prepare("INSERT INTO roles (key, name, description, permissions, built_in, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)")
        .run(r.key, r.name, r.description || "", JSON.stringify(r.permissions), now, now);
    invalidate();
    return roleByKey(r.key);
};

const updateRole = async (key, input) => {
    const role = await roleByKey(key);
    if (!role) throw ApiError.notFound("Role not found");
    if (role.locked) throw ApiError.badRequest(`The ${role.name} role cannot be edited`);
    const r = validateRoleInput(input, { creating: false });
    const next = { ...role, ...r };
    await getDb().prepare("UPDATE roles SET name = ?, description = ?, permissions = ?, updated_at = ? WHERE key = ?")
        .run(next.name, next.description || "", JSON.stringify(next.permissions), nowIso(), key);
    invalidate();
    return roleByKey(key);
};

const deleteRole = async (key) => {
    const role = await roleByKey(key);
    if (!role) throw ApiError.notFound("Role not found");
    if (role.builtIn) throw ApiError.badRequest("Built-in roles cannot be deleted");
    // Anyone holding the role goes back to member.
    await getDb().prepare("UPDATE users SET role = 'member' WHERE role = ?").run(key);
    await getDb().prepare("DELETE FROM roles WHERE key = ?").run(key);
    invalidate();
};

module.exports = {
    PERMISSIONS, PERMISSION_KEYS, BUILT_IN, allRoles, roleByKey, permissionsOf, isStaffRole, can, canGrant,
    superAdminCount, createRole, updateRole, deleteRole, invalidate, ensureRoles, ACTIVITY_PERMISSIONS
};
