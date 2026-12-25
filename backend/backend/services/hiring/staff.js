/**
 * The hiring team and what surrounds it: invitations and members, hiring partners, reports about
 * listings, saved views, the audit log and hiring settings.
 *
 * Rules enforced here rather than in the interface:
 *  - nobody gives anyone more access than they hold themselves (GRANTABLE), changes their own access,
 *    or leaves the hiring console without an active platform owner;
 *  - an invitation link carries a random token. Only its SHA-256 hash is stored; it works once, for
 *    14 days, and only for a careers account with the invited email address;
 *  - suspending or removing someone, or suspending their partner, takes effect on their next request:
 *    access.js reads the member and partner status on every request;
 *  - anyone may report a public listing, and the reporter never learns what happened to it. Reports
 *    from several people hide a listing until a listing moderator decides. A raw IP address is never
 *    stored;
 *  - the audit log is only read and exported here, never changed, and every export is logged.
 */
const crypto = require("crypto");
const { getDb, generateId, nowIso } = require("../../db");
const Mailer = require("../mailer");
const { jwtSecret } = require("../../middleware/requireAuth");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const Roles = require("./roles");
const { PERMISSIONS, HIRING_ROLE_DEFS, GRANTABLE, memberById, accountByEmail, can, need, roleScope } = require("./access");
const { audit, notify, notifyStaff, staffWithRole, DEFAULT_SETTINGS, getSettings, updateSettings, today, addDays, likeEscape, marks, pageOf, paged, cleanLinks } = require("./common");
const { toCsv } = require("./csv");

const DAY = 864e5;
const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);
const isId = (value) => typeof value === "string" && /^[0-9a-f]{24}$/.test(value);
const sha256 = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");
/** A unique index refused the row (Postgres 23505, SQLite SQLITE_CONSTRAINT_UNIQUE). */
const isUniqueViolation = (error) => error?.code === "23505" || Number(error?.errcode) === 2067 || /UNIQUE constraint failed/.test(String(error?.message || ""));
const changedElsewhere = () => new ApiError(409, "CHANGED", "Someone else just changed this. Reload the page.");
/** The public website, for links in invitations. */
const siteUrl = () => String(process.env.APP_URL || "https://sambandh.online").replace(/\/+$/, "");
const roleName = (key) => HIRING_ROLE_DEFS[key]?.name || "";
const grantable = (actor) => GRANTABLE[actor.role] || [];
/** The hiring roles that hold a permission, to reach for example everyone who moderates listings. */
const rolesWith = (permission) => Object.keys(HIRING_ROLE_DEFS).filter((key) => HIRING_ROLE_DEFS[key].permissions.includes(permission));
const maskEmail = (email) => {
    const [local, domain] = String(email || "").split("@");
    return domain ? `${local.slice(0, 1)}***@${domain}` : "";
};

// ---------------- Team ----------------

const INVITE_DAYS = 14;
const MEMBER_STATUS_NAMES = { invited: "Invited", active: "Active", suspended: "Suspended", removed: "Removed" };
const SCOPE_NAMES = {
    all: "All roles and applications", assigned: "Roles they own or are on the hiring team for",
    partner: "Their organisation's roles", panel: "Only the interviews they are on"
};
const PLATFORM_ADMIN = "Sambandh Setu admin (platform owner)";
/** Statuses in which a role still needs an owner and a hiring team. */
const CURRENT_ROLE_STATUSES = ["requested", "draft", "in_review", "approved", "open", "paused"];

const loadMember = async (id) => {
    const member = await memberById(H.id(id, "memberId"));
    if (!member) throw ApiError.notFound("Team member not found");
    return member;
};

/** Every hiring role with what it may do, and whether this actor can give it, for the invitation and role forms. */
const roleOptions = (actor) => Object.entries(HIRING_ROLE_DEFS).map(([key, d]) => ({
    key, name: d.name, scope: d.scope, scopeName: SCOPE_NAMES[d.scope], grantable: grantable(actor).includes(key),
    permissions: d.permissions.map((p) => ({ key: p, label: PERMISSIONS[p] }))
}));

const inviteExpired = (m) => m.status === "invited" && (!m.invite_expires_at || m.invite_expires_at < nowIso());

/** What the actor may do to this person. The same checks run again when they try. */
const memberActions = (actor, m) => {
    const manage = can(actor, "team.manage") && m.id !== actor.id && grantable(actor).includes(m.role);
    const platform = Boolean(m.platform_user_id);
    return {
        changeRole: manage && !platform && m.status !== "removed",
        changeStatus: manage && (["active", "suspended"].includes(m.status) || (platform && m.status === "removed")),
        resendInvite: manage && m.status === "invited",
        remove: manage && m.status !== "removed"
    };
};

const viewMember = (m, { actor = null, names = {}, partners = {} } = {}) => {
    const platform = Boolean(m.platform_user_id);
    const partner = m.partner_id ? partners[m.partner_id] : null;
    return {
        id: m.id, name: m.full_name, email: m.email, role: m.role, roleName: platform ? PLATFORM_ADMIN : roleName(m.role), scope: HIRING_ROLE_DEFS[m.role]?.scope || "",
        platformAdmin: platform, partner: m.partner_id ? { id: m.partner_id, name: partner?.name || "", status: partner?.status || "" } : null,
        status: m.status, statusName: MEMBER_STATUS_NAMES[m.status] || m.status, accepted: platform || Boolean(m.account_id),
        invitedBy: names[m.invited_by] || "", inviteExpiresAt: m.status === "invited" ? m.invite_expires_at : null, inviteExpired: inviteExpired(m),
        lastActiveAt: m.last_active_at, createdAt: m.created_at, updatedAt: m.updated_at,
        ...(actor ? { can: memberActions(actor, m) } : {})
    };
};

const partnerMap = async (ids) => {
    const list = [...new Set(ids.filter(Boolean))];
    if (!list.length) return {};
    return Object.fromEntries((await getDb().prepare(`SELECT id, name, status FROM hiring_partners WHERE id IN (${marks(list)})`).all(...list)).map((p) => [p.id, p]));
};
const viewMembers = async (rows, actor = null) => {
    const [names, partners] = await Promise.all([Roles.nameMap(rows.map((m) => m.invited_by)), partnerMap(rows.map((m) => m.partner_id))]);
    return rows.map((m) => viewMember(m, { actor, names, partners }));
};
const memberView = async (id, actor = null) => (await viewMembers([await memberById(id)], actor))[0];

/** The hiring team, including platform admins who reach the console through their Sambandh Setu admin role. */
const listMembers = async (actor, query = {}) => {
    need(actor, "team.manage");
    const where = [];
    const params = [];
    const add = (sql, ...p) => { where.push(sql); params.push(...p); };
    const q = String(query.q || "").trim().toLowerCase().slice(0, 80);
    if (q) {
        const like = `%${likeEscape(q)}%`;
        add("(LOWER(m.full_name) LIKE ? ESCAPE '\\' OR LOWER(m.email) LIKE ? ESCAPE '\\')", like, like);
    }
    const roles = String(query.role || "").split(",").filter((r) => HIRING_ROLE_DEFS[r]);
    if (roles.length) add(`m.role IN (${marks(roles)})`, ...roles);
    if (isId(query.partnerId)) add("m.partner_id = ?", query.partnerId);
    if (query.source === "platform") add("m.platform_user_id IS NOT NULL");
    else if (query.source === "careers") add("m.platform_user_id IS NULL");
    const filter = where.length ? where.join(" AND ") : "1 = 1";
    const db = getDb();
    const byStatus = Object.fromEntries((await db.prepare(`SELECT m.status, COUNT(*) AS n FROM hiring_members m WHERE ${filter} GROUP BY m.status`).all(...params)).map((r) => [r.status, Number(r.n)]));
    const statuses = String(query.status || "").split(",").filter((s) => MEMBER_STATUS_NAMES[s]);
    // Removed people are listed only when asked for.
    const shown = statuses.length ? statuses : ["active", "invited", "suspended"];
    const p = pageOf(query);
    const total = shown.reduce((n, s) => n + (byStatus[s] || 0), 0);
    const rows = await db.prepare(`SELECT m.* FROM hiring_members m WHERE ${filter} AND m.status IN (${marks(shown)})
        ORDER BY CASE m.status WHEN 'active' THEN 0 WHEN 'invited' THEN 1 WHEN 'suspended' THEN 2 ELSE 3 END, LOWER(m.full_name), m.id LIMIT ? OFFSET ?`)
        .all(...params, ...shown, p.pageSize, p.offset);
    return { ...paged(await viewMembers(rows, actor), total, p), byStatus, roles: roleOptions(actor) };
};

/** The partner a hiring partner member works for: required for that role and refused for every other. */
const partnerFor = async (role, partnerId) => {
    if (role !== "partner") {
        if (partnerId) throw bad("Only hiring partner members belong to a partner organisation", "partnerId");
        return null;
    }
    if (!partnerId) throw bad("Choose the hiring partner this person works for", "partnerId");
    const partner = await getDb().prepare("SELECT id, name, status FROM hiring_partners WHERE id = ?").get(H.id(partnerId, "partnerId"));
    if (!partner) throw bad("Choose a hiring partner from the list", "partnerId");
    return partner;
};
const partnerWaiting = (partner) => (partner && partner.status !== "approved"
    ? `${partner.name} is not approved yet. This person can accept the invitation, but can open the hiring console only once the partner is approved.`
    : "");

const alreadyOnTeam = (m) => new ApiError(409, "ALREADY_ON_TEAM",
    m.platform_user_id ? "This person already has hiring access as a Sambandh Setu admin."
        : m.status === "invited" ? "This person has already been invited. Send the invitation again instead."
            : m.status === "suspended" ? "This person is on the hiring team but suspended. Reactivate them instead."
                : "This person is already on the hiring team.",
    [{ field: "email", memberId: m.id }]);

const newInviteToken = () => crypto.randomBytes(24).toString("base64url");
const inviteUrl = (token) => `${siteUrl()}/careers/invite/${token}`;

/** Emails the invitation when email is set up; otherwise the administrator shares the link. Never throws. */
const emailInvitation = async (actor, member, partner, url) => {
    if (!Mailer.isEmailConfigured()) return "unavailable";
    try {
        await Mailer.sendEmail({
            to: member.email,
            subject: "Your invitation to the Sambandh Setu hiring team",
            text: `${actor.name || "Someone at Sambandh Setu"} invited you to the Sambandh Setu hiring team as ${roleName(member.role)}${partner ? ` for ${partner.name}` : ""}.\n\n` +
                `Accept the invitation: ${url}\n\nThe link works once and expires in ${INVITE_DAYS} days. To accept it, sign in to a Sambandh Setu careers account ` +
                "with this email address, or create one.\n\nIf you did not expect this invitation, you can ignore this email."
        });
        return "sent";
    } catch {
        return "failed";
    }
};

const inviteMember = async (actor, input = {}) => {
    need(actor, "team.manage");
    const b = input || {};
    const email = H.email(b.email, "email");
    const name = H.str(b.name, "name", { min: 2, max: 80 });
    if (!HIRING_ROLE_DEFS[b.role]) throw bad("Choose a hiring role", "role");
    if (!grantable(actor).includes(b.role)) throw ApiError.forbidden(`Your hiring role cannot give people the ${roleName(b.role)} role`);
    const partner = await partnerFor(b.role, b.partnerId);
    const db = getDb();
    const existing = await db.prepare("SELECT id, status, platform_user_id FROM hiring_members WHERE LOWER(email) = ? AND status <> 'removed'").get(email);
    if (existing) throw alreadyOnTeam(existing);
    const token = newInviteToken();
    const id = generateId();
    const now = nowIso();
    try {
        await db.transaction(async (tx) => {
            await tx.prepare(`INSERT INTO hiring_members (id, full_name, email, role, partner_id, status, invite_hash, invite_expires_at, invited_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'invited', ?, ?, ?, ?, ?)`).run(id, name, email, b.role, partner?.id || null, sha256(token), addDays(INVITE_DAYS), actor.id, now, now);
            await audit(actor, "team.invite", { type: "member", id, partnerId: partner?.id || null, detail: { role: b.role } }, tx);
        });
    } catch (error) {
        if (isUniqueViolation(error)) throw new ApiError(409, "ALREADY_ON_TEAM", "This person is already on the hiring team or has been invited.", [{ field: "email" }]);
        throw error;
    }
    const url = inviteUrl(token);
    const emailStatus = await emailInvitation(actor, await memberById(id), partner, url);
    return { member: await memberView(id, actor), inviteUrl: url, emailed: emailStatus === "sent", emailStatus, notice: partnerWaiting(partner) };
};

const byInviteToken = async (token) => {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
    return getDb().prepare("SELECT * FROM hiring_members WHERE invite_hash = ?").get(sha256(token));
};
const inviteNotFound = () => new ApiError(404, "INVITE_NOT_FOUND", "This invitation link is not valid. It may have been used already, replaced by a newer link or cancelled.");

/** What an invitation link is for, shown before someone signs in. The email address is masked. */
const invitationInfo = async (token) => {
    const m = await byInviteToken(token);
    if (!m || m.status !== "invited") throw inviteNotFound();
    const [partner, inviter] = await Promise.all([
        m.partner_id ? getDb().prepare("SELECT name, status FROM hiring_partners WHERE id = ?").get(m.partner_id) : null,
        m.invited_by ? memberById(m.invited_by) : null
    ]);
    const expired = inviteExpired(m);
    return {
        role: m.role, roleName: roleName(m.role), scopeName: SCOPE_NAMES[HIRING_ROLE_DEFS[m.role]?.scope] || "",
        partner: partner ? { name: partner.name, approved: partner.status === "approved" } : null,
        email: maskEmail(m.email), invitedBy: inviter?.full_name || "", status: expired ? "expired" : "invited", expired, expiresAt: m.invite_expires_at
    };
};

/** `account` is the signed-in careers account (req.account). */
const acceptInvite = async (account, token) => {
    if (!account?.id) throw ApiError.unauthorized("Please sign in to your careers account");
    const m = await byInviteToken(token);
    if (!m || m.status !== "invited") throw inviteNotFound();
    if (inviteExpired(m)) throw new ApiError(410, "INVITE_EXPIRED", "This invitation has expired. Ask the person who invited you to send a new link.");
    if (String(account.email || "").toLowerCase() !== String(m.email).toLowerCase()) {
        throw new ApiError(403, "WRONG_ACCOUNT", `This invitation is for ${maskEmail(m.email)}. Sign in with that email address to accept it.`);
    }
    if (Mailer.isEmailConfigured() && !account.email_verified) throw new ApiError(403, "EMAIL_NOT_VERIFIED", "Confirm your email address first, then open the invitation again.");
    const db = getDb();
    const other = await db.prepare("SELECT id FROM hiring_members WHERE account_id = ? AND status <> 'removed'").get(account.id);
    if (other) throw new ApiError(409, "ALREADY_ON_TEAM", "Your careers account already has hiring access. Ask an administrator to change your role instead.");
    const now = nowIso();
    try {
        await db.transaction(async (tx) => {
            // Someone removed earlier and invited again keeps one account: the old membership lets go of it.
            await tx.prepare("UPDATE hiring_members SET account_id = NULL, updated_at = ? WHERE account_id = ? AND status = 'removed'").run(now, account.id);
            const done = await tx.prepare(`UPDATE hiring_members SET account_id = ?, status = 'active', invite_hash = NULL, invite_expires_at = NULL, updated_at = ?
                WHERE id = ? AND status = 'invited' AND invite_hash = ?`).run(account.id, now, m.id, m.invite_hash);
            if (Number(done.changes) !== 1) throw inviteNotFound();
            await audit({ id: m.id, name: m.full_name, role: m.role }, "team.join", { type: "member", id: m.id, partnerId: m.partner_id || null, detail: { role: m.role } }, tx);
            await notify("staff", m.invited_by, { type: "team_joined", title: `${m.full_name} joined the hiring team`, body: roleName(m.role), refType: "member", refId: m.id }, tx);
        });
    } catch (error) {
        if (isUniqueViolation(error)) throw new ApiError(409, "ALREADY_ON_TEAM", "Your careers account already has hiring access. Ask an administrator to change your role instead.");
        throw error;
    }
    const partner = m.partner_id ? await db.prepare("SELECT name, status FROM hiring_partners WHERE id = ?").get(m.partner_id) : null;
    return { member: await memberView(m.id), notice: partnerWaiting(partner) };
};

/**
 * The setup key (ADMIN_API_KEY, through /api/admin/hiring/owner) makes an existing careers account a
 * hiring owner. It starts the hiring team before anyone is there to send invitations. The account
 * must have confirmed its email address while email codes are on. Audited as a system action.
 */
const grantOwnerWithSetupKey = async (email, note) => {
    const address = H.email(email, "email");
    const account = await accountByEmail(address);
    if (!account || account.status !== "active") throw ApiError.notFound("There is no careers account with this email address. Create it on the careers site first.");
    if (Mailer.isEmailConfigured() && !account.email_verified) throw new ApiError(403, "EMAIL_NOT_VERIFIED", "This careers account has not confirmed its email address yet.");
    const db = getDb();
    const existing = await db.prepare("SELECT * FROM hiring_members WHERE (account_id = ? OR (LOWER(email) = ? AND platform_user_id IS NULL)) AND status <> 'removed'").get(account.id, address);
    if (existing) {
        if (existing.account_id === account.id && existing.role === "owner" && existing.status === "active") return { member: await memberView(existing.id), created: false };
        throw alreadyOnTeam(existing);
    }
    const id = generateId();
    const now = nowIso();
    await db.transaction(async (tx) => {
        await tx.prepare(`INSERT INTO hiring_members (id, account_id, full_name, email, role, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'owner', 'active', ?, ?)`).run(id, account.id, account.full_name || address, account.email, now, now);
        await audit("system", "team.owner_by_setup_key", { type: "member", id, detail: { role: "owner", note: String(note || "").slice(0, 300) } }, tx);
    });
    return { member: await memberView(id), created: true };
};

const assertCanManage = (actor, m) => {
    if (m.id === actor.id) throw ApiError.forbidden("You cannot change your own access. Ask another administrator.");
    if (!grantable(actor).includes(m.role)) throw ApiError.forbidden(`Your hiring role cannot change the access of a ${roleName(m.role).toLowerCase()}`);
};

/** A new link for an invitation that has not been accepted. The old link stops working. */
const resendInvite = async (actor, memberId) => {
    need(actor, "team.manage");
    const m = await loadMember(memberId);
    assertCanManage(actor, m);
    if (m.status !== "invited") throw new ApiError(409, "NOT_INVITED", "This invitation was already accepted or cancelled.");
    const token = newInviteToken();
    await getDb().transaction(async (tx) => {
        const done = await tx.prepare("UPDATE hiring_members SET invite_hash = ?, invite_expires_at = ?, updated_at = ? WHERE id = ? AND status = 'invited'")
            .run(sha256(token), addDays(INVITE_DAYS), nowIso(), m.id);
        if (Number(done.changes) !== 1) throw changedElsewhere();
        await audit(actor, "team.invite_resend", { type: "member", id: m.id, partnerId: m.partner_id || null, detail: { role: m.role } }, tx);
    });
    const partner = m.partner_id ? await getDb().prepare("SELECT id, name, status FROM hiring_partners WHERE id = ?").get(m.partner_id) : null;
    const url = inviteUrl(token);
    const emailStatus = await emailInvitation(actor, m, partner, url);
    return { member: await memberView(m.id, actor), inviteUrl: url, emailed: emailStatus === "sent", emailStatus, notice: partnerWaiting(partner) };
};

/**
 * Called inside a transaction that takes access away from an active owner. Touching every active
 * owner row first makes two such changes wait for each other, so two owners cannot take each
 * other's access at the same moment and leave nobody in charge.
 */
const lockOwners = (tx) => tx.prepare("UPDATE hiring_members SET updated_at = updated_at WHERE role = 'owner' AND status = 'active'").run();
const assertOwnerLeft = async (tx) => {
    const left = Number((await tx.prepare("SELECT COUNT(*) AS n FROM hiring_members WHERE role = 'owner' AND status = 'active'").get()).n);
    if (!left) throw new ApiError(409, "LAST_OWNER", "The hiring team needs at least one active platform owner. Make someone else an owner first.");
};

/** Changes someone's hiring role, partner or status ('active' | 'suspended'). Takes effect on their next request. */
const updateMember = async (actor, id, input = {}) => {
    need(actor, "team.manage");
    const b = input || {};
    const m = await loadMember(id);
    assertCanManage(actor, m);
    const platform = Boolean(m.platform_user_id);
    const next = { role: m.role, status: m.status, partner_id: m.partner_id || null };
    if (m.status === "removed") {
        // Platform admins cannot be invited again, so their removal can be undone here.
        if (!(platform && b.status === "active" && (b.role === undefined || b.role === m.role))) {
            throw new ApiError(409, "REMOVED", "This person was removed from the hiring team. Invite them again to give them access.");
        }
        next.status = "active";
    } else {
        if (b.role !== undefined && b.role !== m.role) {
            if (platform) throw new ApiError(409, "PLATFORM_ADMIN", "This person's hiring access comes from their Sambandh Setu admin role. Change that role in the admin console instead.");
            if (!HIRING_ROLE_DEFS[b.role]) throw bad("Choose a hiring role", "role");
            if (!grantable(actor).includes(b.role)) throw ApiError.forbidden(`Your hiring role cannot give people the ${roleName(b.role)} role`);
            next.role = b.role;
        }
        if (next.role === "partner") next.partner_id = (await partnerFor("partner", b.partnerId !== undefined ? b.partnerId : m.partner_id)).id;
        else if (b.partnerId) throw bad("Only hiring partner members belong to a partner organisation", "partnerId");
        else next.partner_id = null;
        if (b.status !== undefined && b.status !== m.status) {
            const status = H.oneOf(b.status, "status", ["active", "suspended"]);
            if (m.status === "invited") {
                throw new ApiError(409, "NOT_ACCEPTED", status === "active" ? "This person has not accepted the invitation yet." : "This invitation has not been accepted. Cancel it instead.");
            }
            next.status = status;
        }
    }
    const changed = ["role", "status", "partner_id"].filter((k) => next[k] !== (m[k] || null));
    if (!changed.length) return { member: await memberView(m.id, actor) };
    const losesOwner = m.role === "owner" && m.status === "active" && !(next.role === "owner" && next.status === "active");
    await getDb().transaction(async (tx) => {
        if (losesOwner) await lockOwners(tx);
        const done = await tx.prepare("UPDATE hiring_members SET role = ?, status = ?, partner_id = ?, updated_at = ? WHERE id = ? AND role = ? AND status = ?")
            .run(next.role, next.status, next.partner_id, nowIso(), m.id, m.role, m.status);
        if (Number(done.changes) !== 1) throw changedElsewhere();
        if (losesOwner) await assertOwnerLeft(tx);
        await audit(actor, "team.update", {
            type: "member", id: m.id, partnerId: next.partner_id || m.partner_id || null,
            detail: { changed: changed.map((k) => (k === "partner_id" ? "partner" : k)), from: { role: m.role, status: m.status, partner: m.partner_id || null }, to: { role: next.role, status: next.status, partner: next.partner_id } }
        }, tx);
        if (next.status === "active" && changed.includes("role")) {
            await notify("staff", m.id, { type: "team_role", title: `Your hiring role is now ${roleName(next.role)}`, body: `Changed by ${actor.name}`, refType: "member", refId: m.id }, tx);
        } else if (next.status === "active" && m.status !== "active") {
            await notify("staff", m.id, { type: "team_role", title: "Your hiring access is active again", body: `Changed by ${actor.name}`, refType: "member", refId: m.id }, tx);
        }
    });
    return { member: await memberView(m.id, actor) };
};

/** Roles and applications that lost their owner, recruiter or hiring manager, and upcoming interviews that lost a panel member. */
const leftWithout = async (memberId, duties, seats) => {
    const db = getDb();
    const roles = new Map();
    const mark = (r, missing) => {
        if (!roles.has(r.id)) roles.set(r.id, { id: r.id, ref: r.ref, title: r.title, status: r.status, statusName: C.ROLE_STATUS_NAMES[r.status], missing: [] });
        const entry = roles.get(r.id);
        if (!entry.missing.includes(missing)) entry.missing.push(missing);
    };
    const owned = await db.prepare(`SELECT id, ref, title, status FROM job_roles WHERE owner_id = ? AND deleted_at IS NULL AND status IN (${marks(CURRENT_ROLE_STATUSES)}) ORDER BY title_key, id`)
        .all(memberId, ...CURRENT_ROLE_STATUSES);
    for (const r of owned) mark(r, "owner");
    const dutyRoles = [...new Set(duties.filter((d) => d.duty !== "interviewer").map((d) => d.role_id))];
    if (dutyRoles.length) {
        const rows = await db.prepare(`SELECT r.id, r.ref, r.title, r.status,
                (SELECT COUNT(*) FROM job_role_team t JOIN hiring_members hm ON hm.id = t.member_id WHERE t.role_id = r.id AND t.duty = 'recruiter' AND hm.status = 'active') AS recruiters,
                (SELECT COUNT(*) FROM job_role_team t JOIN hiring_members hm ON hm.id = t.member_id WHERE t.role_id = r.id AND t.duty = 'hiring_manager' AND hm.status = 'active') AS managers
            FROM job_roles r WHERE r.id IN (${marks(dutyRoles)}) AND r.deleted_at IS NULL AND r.status IN (${marks(CURRENT_ROLE_STATUSES)}) ORDER BY r.title_key, r.id`)
            .all(...dutyRoles, ...CURRENT_ROLE_STATUSES);
        for (const r of rows) {
            const had = duties.filter((d) => d.role_id === r.id).map((d) => d.duty);
            if (had.includes("recruiter") && !Number(r.recruiters)) mark(r, "recruiter");
            if (had.includes("hiring_manager") && !Number(r.managers)) mark(r, "hiring_manager");
        }
    }
    const apps = await db.prepare(`SELECT a.id, a.ref, a.recruiter_id, a.manager_id, r.id AS role_id, r.ref AS role_ref, r.title AS role_title
        FROM applications a JOIN job_roles r ON r.id = a.role_id
        WHERE a.status = 'active' AND a.erased_at IS NULL AND r.deleted_at IS NULL AND (a.recruiter_id = ? OR a.manager_id = ?) ORDER BY a.submitted_at, a.id LIMIT 500`)
        .all(memberId, memberId);
    const panelLeft = seats.length
        ? Object.fromEntries((await db.prepare(`SELECT interview_id, COUNT(*) AS n FROM interview_panel WHERE interview_id IN (${marks(seats)}) AND conflict <> 'declared' GROUP BY interview_id`)
            .all(...seats.map((s) => s.id))).map((r) => [r.interview_id, Number(r.n)]))
        : {};
    return {
        roles: [...roles.values()],
        // References only: the person deciding what to do next opens the record if they need more.
        applications: apps.map((a) => ({
            id: a.id, ref: a.ref, role: { id: a.role_id, ref: a.role_ref, title: a.role_title },
            missing: [a.recruiter_id === memberId ? "recruiter" : null, a.manager_id === memberId ? "hiring_manager" : null].filter(Boolean)
        })),
        interviews: seats.map((s) => ({
            id: s.id, title: s.title, startsAt: s.starts_at, applicationId: s.application_id, applicationRef: s.application_ref,
            role: { id: s.role_id, title: s.role_title }, panelLeft: panelLeft[s.id] || 0
        }))
    };
};

/**
 * Takes someone off the hiring team (or cancels their invitation). Their hiring team places and seats
 * on interviews that have not happened are removed; nothing is reassigned automatically. The result
 * lists what now needs a person, so the console can ask who takes over.
 */
const removeMember = async (actor, id) => {
    need(actor, "team.manage");
    const m = await loadMember(id);
    assertCanManage(actor, m);
    if (m.status === "removed") throw new ApiError(409, "ALREADY_REMOVED", "This person has already been removed.");
    const losesOwner = m.role === "owner" && m.status === "active";
    const now = nowIso();
    const { duties, seats } = await getDb().transaction(async (tx) => {
        if (losesOwner) await lockOwners(tx);
        const done = await tx.prepare("UPDATE hiring_members SET status = 'removed', invite_hash = NULL, invite_expires_at = NULL, updated_at = ? WHERE id = ? AND status = ?").run(now, m.id, m.status);
        if (Number(done.changes) !== 1) throw changedElsewhere();
        if (losesOwner) await assertOwnerLeft(tx);
        const places = await tx.prepare("SELECT role_id, duty FROM job_role_team WHERE member_id = ?").all(m.id);
        if (places.length) await tx.prepare("DELETE FROM job_role_team WHERE member_id = ?").run(m.id);
        // Interviews still to come lose this person; past panels stay as the record of who was there.
        const upcoming = await tx.prepare(`SELECT i.id, i.title, i.starts_at, i.application_id, a.ref AS application_ref, r.id AS role_id, r.title AS role_title
            FROM interview_panel p JOIN interviews i ON i.id = p.interview_id JOIN applications a ON a.id = i.application_id JOIN job_roles r ON r.id = a.role_id
            WHERE p.member_id = ? AND i.status = 'scheduled' AND i.starts_at > ? ORDER BY i.starts_at`).all(m.id, now);
        if (upcoming.length) await tx.prepare(`DELETE FROM interview_panel WHERE member_id = ? AND interview_id IN (${marks(upcoming)})`).run(m.id, ...upcoming.map((s) => s.id));
        await audit(actor, "team.remove", {
            type: "member", id: m.id, partnerId: m.partner_id || null,
            detail: { role: m.role, from: m.status, roleTeams: places.length, upcomingInterviews: upcoming.length }
        }, tx);
        return { duties: places, seats: upcoming };
    });
    return { removed: true, member: await memberView(m.id, actor), needsAttention: await leftWithout(m.id, duties, seats) };
};

// ---------------- Partners ----------------

const PARTNER_STATUSES = ["pending", "approved", "suspended"];
const PARTNER_STATUS_NAMES = { pending: "Waiting for approval", approved: "Approved", suspended: "Suspended" };
const PARTNER_FIELD_NAMES = {
    name: "name", kind: "kind", website: "website", country: "country", region: "region", contact_name: "contactName", contact_email: "contactEmail", notes: "note"
};

const findPartner = async (actor, id) => {
    const partnerId = H.id(id, "partnerId");
    // A partner's own people see their organisation; everyone else needs partners.manage.
    if (!can(actor, "partners.manage") && !(actor.role === "partner" && actor.partnerId === partnerId)) throw ApiError.notFound("Hiring partner not found");
    const partner = await getDb().prepare("SELECT * FROM hiring_partners WHERE id = ?").get(partnerId);
    if (!partner) throw ApiError.notFound("Hiring partner not found");
    return partner;
};

/** Internal notes and the reason for the last status change are for partner managers only. */
const viewPartner = (p, actor, { names = {}, members = {}, roles = {} } = {}) => ({
    id: p.id, name: p.name, kind: p.kind, kindName: C.nameOf(C.PARTNER_KINDS, p.kind), website: p.website,
    country: p.country || "", countryName: p.country ? C.countryName(p.country) : "", region: p.region, contactName: p.contact_name, contactEmail: p.contact_email,
    status: p.status, statusName: PARTNER_STATUS_NAMES[p.status] || p.status, approvedAt: p.approved_at, createdAt: p.created_at, updatedAt: p.updated_at,
    ...(can(actor, "partners.manage") ? { notes: p.notes, statusNote: p.status_note || "", createdBy: names[p.created_by] || "", approvedBy: names[p.approved_by] || "" } : {}),
    members: { active: members.active || 0, invited: members.invited || 0, suspended: members.suspended || 0 },
    roles: { open: roles.open || 0, total: Object.values(roles).reduce((a, n) => a + n, 0), byStatus: roles }
});

const partnerCounts = async (ids) => {
    if (!ids.length) return { members: {}, roles: {} };
    const db = getDb();
    const [members, roles] = await Promise.all([
        db.prepare(`SELECT partner_id, status, COUNT(*) AS n FROM hiring_members WHERE partner_id IN (${marks(ids)}) AND status <> 'removed' GROUP BY partner_id, status`).all(...ids),
        db.prepare(`SELECT partner_id, status, COUNT(*) AS n FROM job_roles WHERE partner_id IN (${marks(ids)}) AND deleted_at IS NULL GROUP BY partner_id, status`).all(...ids)
    ]);
    const group = (rows) => {
        const out = {};
        for (const r of rows) (out[r.partner_id] = out[r.partner_id] || {})[r.status] = Number(r.n);
        return out;
    };
    return { members: group(members), roles: group(roles) };
};

/** partners.manage sees every partner; a partner's own people see only their organisation. */
const listPartners = async (actor, query = {}) => {
    const all = can(actor, "partners.manage");
    if (!all && actor.role !== "partner") throw ApiError.forbidden("Your hiring role does not allow this");
    const where = [];
    const params = [];
    if (!all) {
        where.push("p.id = ?");
        params.push(actor.partnerId);
    } else {
        const statuses = String(query.status || "").split(",").filter((s) => PARTNER_STATUSES.includes(s));
        if (statuses.length) { where.push(`p.status IN (${marks(statuses)})`); params.push(...statuses); }
        if (C.PARTNER_KINDS.some((k) => k.key === query.kind)) { where.push("p.kind = ?"); params.push(query.kind); }
        const q = String(query.q || "").trim().toLowerCase().slice(0, 80);
        if (q) { where.push("LOWER(p.name) LIKE ? ESCAPE '\\'"); params.push(`%${likeEscape(q)}%`); }
    }
    const rows = await getDb().prepare(`SELECT p.* FROM hiring_partners p ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY CASE p.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, p.name_key, p.id LIMIT 500`).all(...params);
    const [counts, names] = await Promise.all([partnerCounts(rows.map((p) => p.id)), all ? Roles.nameMap(rows.flatMap((p) => [p.created_by, p.approved_by])) : {}]);
    return { items: rows.map((p) => viewPartner(p, actor, { names, members: counts.members[p.id], roles: counts.roles[p.id] })), total: rows.length };
};

const getPartner = async (actor, id) => {
    const p = await findPartner(actor, id);
    const db = getDb();
    const [counts, names, people] = await Promise.all([
        partnerCounts([p.id]),
        can(actor, "partners.manage") ? Roles.nameMap([p.created_by, p.approved_by]) : {},
        db.prepare(`SELECT id, full_name, email, role, status, last_active_at FROM hiring_members WHERE partner_id = ? AND status <> 'removed'
            ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'invited' THEN 1 ELSE 2 END, LOWER(full_name), id`).all(p.id)
    ]);
    const showEmail = can(actor, "team.manage");
    return {
        ...viewPartner(p, actor, { names, members: counts.members[p.id], roles: counts.roles[p.id] }),
        people: people.map((m) => ({
            id: m.id, name: m.full_name, role: m.role, roleName: roleName(m.role), status: m.status, statusName: MEMBER_STATUS_NAMES[m.status], lastActiveAt: m.last_active_at,
            ...(showEmail ? { email: m.email } : {})
        }))
    };
};

const cleanPartner = (b, { creating = false } = {}) => {
    const f = {};
    if (creating || b.name !== undefined) {
        f.name = H.str(b.name, "name", { min: 2, max: 120 });
        f.name_key = C.nameKey(f.name);
        if (f.name_key.length < 2) throw bad("Enter the organisation's name", "name");
    }
    if (creating || b.kind !== undefined) {
        if (!C.PARTNER_KINDS.some((k) => k.key === b.kind)) throw bad("Choose the kind of organisation", "kind");
        f.kind = b.kind;
    }
    if (b.website !== undefined) f.website = b.website ? cleanLinks([b.website], "website")[0] || "" : "";
    if (b.country !== undefined) {
        const country = String(b.country || "").toUpperCase();
        if (country && (!C.COUNTRY_NAMES[country] || country === C.WORLDWIDE)) throw bad("Choose a country from the list", "country");
        f.country = country;
    }
    if (b.region !== undefined) {
        if (b.region && !C.REGIONS.includes(b.region)) throw bad("Choose a region from the list", "region");
        f.region = b.region || "";
    }
    if (b.contactName !== undefined) f.contact_name = H.str(b.contactName ?? "", "contactName", { max: 80, optional: true }) || "";
    if (b.contactEmail !== undefined) f.contact_email = b.contactEmail ? H.email(b.contactEmail, "contactEmail") : "";
    if (b.note !== undefined) f.notes = H.str(b.note ?? "", "note", { max: 1000, optional: true }) || "";
    return f;
};

const duplicatePartner = (same) => new ApiError(409, "DUPLICATE_PARTNER", `${same.name} is already a hiring partner.`, [{ field: "name", id: same.id }]);

/** New partners start as pending: their roles cannot be public until a partner manager approves them. */
const createPartner = async (actor, input = {}) => {
    need(actor, "partners.manage");
    const f = cleanPartner(input || {}, { creating: true });
    const db = getDb();
    const same = await db.prepare("SELECT id, name FROM hiring_partners WHERE name_key = ?").get(f.name_key);
    if (same) throw duplicatePartner(same);
    const id = generateId();
    const now = nowIso();
    const cols = Object.keys(f);
    try {
        await db.transaction(async (tx) => {
            await tx.prepare(`INSERT INTO hiring_partners (id, ${cols.join(", ")}, status, created_by, created_at, updated_at) VALUES (?, ${marks(cols)}, 'pending', ?, ?, ?)`)
                .run(id, ...cols.map((c) => f[c]), actor.id, now, now);
            await audit(actor, "partner.create", { type: "partner", id, partnerId: id, detail: { name: f.name, kind: f.kind } }, tx);
        });
    } catch (error) {
        if (isUniqueViolation(error)) throw new ApiError(409, "DUPLICATE_PARTNER", "A hiring partner with this name already exists.", [{ field: "name" }]);
        throw error;
    }
    await notifyStaff((await staffWithRole(rolesWith("partners.manage"))).filter((m) => m !== actor.id),
        { type: "partner_pending", title: `Hiring partner waiting for approval: ${f.name}`, refType: "partner", refId: id });
    return getPartner(actor, id);
};

const updatePartner = async (actor, id, input = {}) => {
    need(actor, "partners.manage");
    const p = await findPartner(actor, id);
    const f = cleanPartner(input || {});
    const changed = Object.keys(f).filter((k) => k !== "name_key" && (f[k] ?? "") !== (p[k] ?? ""));
    if (!changed.length) return getPartner(actor, p.id);
    const db = getDb();
    if (changed.includes("name")) {
        const same = await db.prepare("SELECT id, name FROM hiring_partners WHERE name_key = ? AND id <> ?").get(f.name_key, p.id);
        if (same) throw duplicatePartner(same);
    }
    const keys = changed.includes("name") ? [...changed, "name_key"] : changed;
    try {
        await db.transaction(async (tx) => {
            await tx.prepare(`UPDATE hiring_partners SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => f[k]), nowIso(), p.id);
            await audit(actor, "partner.edit", {
                type: "partner", id: p.id, partnerId: p.id,
                detail: { name: f.name || p.name, changed: changed.map((k) => PARTNER_FIELD_NAMES[k] || k), ...(changed.includes("name") ? { renamedFrom: p.name } : {}) }
            }, tx);
        });
    } catch (error) {
        if (isUniqueViolation(error)) throw new ApiError(409, "DUPLICATE_PARTNER", "A hiring partner with this name already exists.", [{ field: "name" }]);
        throw error;
    }
    // The name, kind and website appear on public listings.
    Roles.clearPublicCache();
    return getPartner(actor, p.id);
};

const PARTNER_STATUS_ACTIONS = { approved: "partner.approve", suspended: "partner.suspend", pending: "partner.pending" };
const PARTNER_STATUS_MESSAGES = {
    approved: (p) => ({ title: `${p.name} is approved as a hiring partner`, body: "You can use the hiring console. Roles still need approval before they are published." }),
    suspended: (p) => ({ title: `Hiring access for ${p.name} is suspended`, body: "Its roles are hidden from the careers page while the partnership is suspended." }),
    pending: (p) => ({ title: `${p.name} is waiting for approval again`, body: "Its roles are hidden from the careers page until it is approved." })
};

/** Approve, suspend or return a partner to pending. Only approved partners' roles can be public (roles.js PUBLIC_WHERE). */
const setPartnerStatus = async (actor, id, input = {}) => {
    need(actor, "partners.manage");
    const p = await findPartner(actor, id);
    const status = H.oneOf(input?.status, "status", PARTNER_STATUSES);
    const note = H.str(input?.note ?? "", "note", { max: 500, optional: true }) || "";
    if (status === "suspended" && note.length < 5) throw bad("Say why the partner is being suspended (at least 5 characters)", "note");
    if (status === p.status) throw new ApiError(409, "WRONG_STATUS", `This partner is already ${PARTNER_STATUS_NAMES[status].toLowerCase()}.`);
    const now = nowIso();
    const set = { status, status_note: note };
    if (status === "approved") Object.assign(set, { approved_by: actor.id, approved_at: now });
    // Back to pending means the earlier approval no longer applies. A suspension keeps the record of it.
    if (status === "pending") Object.assign(set, { approved_by: null, approved_at: null });
    const keys = Object.keys(set);
    await getDb().transaction(async (tx) => {
        const done = await tx.prepare(`UPDATE hiring_partners SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ? AND status = ?`)
            .run(...keys.map((k) => set[k]), now, p.id, p.status);
        if (Number(done.changes) !== 1) throw changedElsewhere();
        await audit(actor, PARTNER_STATUS_ACTIONS[status], { type: "partner", id: p.id, partnerId: p.id, detail: { name: p.name, from: p.status, to: status, ...(note ? { note } : {}) } }, tx);
    });
    // Which roles are public depends on the partner's status.
    Roles.clearPublicCache();
    const people = (await getDb().prepare("SELECT id FROM hiring_members WHERE partner_id = ? AND status = 'active'").all(p.id)).map((m) => m.id).filter((m) => m !== actor.id);
    await notifyStaff(people, { type: "partner_status", ...PARTNER_STATUS_MESSAGES[status](p), refType: "partner", refId: p.id });
    return getPartner(actor, p.id);
};

// ---------------- Listing reports ----------------

const REPORTS_PER_DAY = 20;
const HOLD_WINDOW_DAYS = 7;
const HOLD_REPORTERS = 3;
const HOLD_MONEY_REPORTERS = 2;
const MONEY_REASONS = ["asks_for_money"];
const REPORT_ACTIONS = ["dismiss", "hold", "release", "close_role"];
const OUTCOME_NAMES = { dismissed: "Dismissed", held: "Listing on hold", released: "Listing released", role_closed: "Role closed" };
/** The same answer whatever happens next, so a report never reveals counts or holds. */
const REPORT_RECEIPT = Object.freeze({ received: true, message: "Thank you. Your report has been received." });

/** Who sent a report, to allow one report per listing a day and to count different people: an account id, or a keyed hash of the IP address. */
const reporterKey = (account, ip) => (account?.id
    ? `account:${account.id}`
    : `ip:${crypto.createHmac("sha256", jwtSecret()).update(`listing-report-ip:${String(ip || "")}`).digest("hex")}`);

/**
 * Hides a listing until a listing moderator decides, when 3 or more different people reported it within
 * 7 days, or 2 or more said it asks for money. Only reports that no moderator has closed count, so a
 * listing a moderator released is not hidden again by the same reports.
 */
const autoHold = async (role, tx) => {
    const current = await tx.prepare("SELECT moderation_hold FROM job_roles WHERE id = ?").get(role.id);
    if (!current || Number(current.moderation_hold)) return null;
    const since = new Date(Date.now() - HOLD_WINDOW_DAYS * DAY).toISOString();
    const people = Number((await tx.prepare("SELECT COUNT(DISTINCT reporter_key) AS n FROM listing_reports WHERE role_id = ? AND status = 'open' AND created_at >= ?").get(role.id, since)).n);
    const money = Number((await tx.prepare(`SELECT COUNT(DISTINCT reporter_key) AS n FROM listing_reports WHERE role_id = ? AND status = 'open' AND reason IN (${marks(MONEY_REASONS)})`)
        .get(role.id, ...MONEY_REASONS)).n);
    const rule = money >= HOLD_MONEY_REPORTERS ? "money_requests" : people >= HOLD_REPORTERS ? "several_reporters" : null;
    if (!rule) return null;
    const done = await tx.prepare("UPDATE job_roles SET moderation_hold = 1, updated_at = ? WHERE id = ? AND moderation_hold = 0").run(nowIso(), role.id);
    if (Number(done.changes) !== 1) return null;
    const reporters = rule === "money_requests" ? money : people;
    await audit("system", "listing.auto_hold", { type: "role", id: role.id, roleId: role.id, partnerId: role.partner_id, detail: { ref: role.ref, rule, reporters } }, tx);
    return { rule, why: rule === "money_requests" ? `${reporters} people said it asks for money.` : `${reporters} people reported it in ${HOLD_WINDOW_DAYS} days.` };
};

/**
 * Anyone may report a public listing. `account` is the signed-in careers account or null; `ip` is used
 * only through a keyed hash. Returns the same receipt whether the report was stored, was a repeat, or
 * hid the listing.
 */
const reportListing = async (input = {}, account = null, { ip = "" } = {}) => {
    const b = input || {};
    const reason = H.oneOf(b.reason, "reason", C.keysOf(C.REPORT_REASONS));
    const details = H.str(b.detail ?? "", "detail", { max: 1000, optional: true }) || "";
    if (reason === "other" && details.length < 5) throw bad("Say what is wrong with this listing", "detail");
    const contactEmail = b.contactEmail ? H.email(b.contactEmail, "contactEmail") : "";
    const role = await Roles.publicBySlug(b.slug);
    const key = reporterKey(account, ip);
    const id = generateId();
    const stored = await getDb().transaction(async (tx) => {
        // Touching the role row first makes reports on one listing take turns (Postgres row lock), so
        // two reports arriving together are both counted by the hold rule.
        await tx.prepare("UPDATE job_roles SET moderation_hold = moderation_hold WHERE id = ?").run(role.id);
        const recent = await tx.prepare("SELECT role_id FROM listing_reports WHERE reporter_key = ? AND created_at >= ?").all(key, new Date(Date.now() - DAY).toISOString());
        // One report per listing per person a day, and a daily ceiling. A repeat changes nothing.
        if (recent.some((r) => r.role_id === role.id) || recent.length >= REPORTS_PER_DAY) return null;
        await tx.prepare(`INSERT INTO listing_reports (id, role_id, reason, details, reporter_kind, reporter_email, reporter_key, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`).run(id, role.id, reason, details, account ? "account" : "public", contactEmail, key, nowIso());
        return { hold: await autoHold(role, tx) };
    });
    if (!stored) return { ...REPORT_RECEIPT };
    const moderators = await staffWithRole(rolesWith("listings.moderate"));
    if (stored.hold) {
        Roles.clearPublicCache();
        await notifyStaff(moderators, { type: "listing_hold", title: `Hidden after reports: ${role.title}`, body: stored.hold.why, refType: "role", refId: role.id });
        await notifyStaff([role.owner_id, role.created_by].filter((m) => m && !moderators.includes(m)), {
            type: "listing_hold", title: `Hidden while reports are reviewed: ${role.title}`,
            body: "People reported this listing. It is hidden from the careers page until a listing moderator releases it.", refType: "role", refId: role.id
        });
    } else {
        await notifyStaff(moderators, { type: "listing_report", title: `Listing reported: ${role.title}`, body: C.nameOf(C.REPORT_REASONS, reason), refType: "listing_report", refId: id });
    }
    return { ...REPORT_RECEIPT };
};

const REPORT_SELECT = `SELECT lr.*, r.ref AS role_ref, r.title AS role_title, r.slug AS role_slug, r.status AS role_status, r.moderation_hold, r.owner_id, r.created_by AS role_created_by,
        r.partner_id, (SELECT COUNT(*) FROM listing_reports x WHERE x.role_id = lr.role_id AND x.status = 'open') AS open_on_role
    FROM listing_reports lr JOIN job_roles r ON r.id = lr.role_id`;

const closableRole = (status) => Roles.TRANSITIONS.close.from.includes(status) || ["closed", "archived"].includes(status);
const canCloseRoles = (actor) => Roles.TRANSITIONS.close.perm.some((p) => can(actor, p));

/** What a moderator can do with an open report. resolveReport checks the same rules. */
const reportActions = (actor, r) => {
    if (r.status !== "open") return [];
    const held = Boolean(Number(r.moderation_hold));
    const out = [];
    if (!held || Number(r.open_on_role) > 1) out.push("dismiss");
    out.push("hold");
    if (held) out.push("release");
    if (canCloseRoles(actor) && closableRole(r.role_status)) out.push("close_role");
    return out;
};

const viewReport = (actor, names = {}) => (r) => ({
    id: r.id, reason: r.reason, reasonName: C.nameOf(C.REPORT_REASONS, r.reason), details: r.details,
    // Never the account id or the IP hash: only what the reporter chose to give.
    reporter: { kind: r.reporter_kind, email: r.reporter_email },
    status: r.status, outcome: r.outcome, outcomeName: OUTCOME_NAMES[r.outcome] || "", handledBy: r.handled_by ? names[r.handled_by] || "Former colleague" : "",
    handledAt: r.handled_at, createdAt: r.created_at,
    role: {
        id: r.role_id, ref: r.role_ref, title: r.role_title, slug: r.role_slug, status: r.role_status, statusName: C.ROLE_STATUS_NAMES[r.role_status],
        moderationHold: Boolean(Number(r.moderation_hold)), openReports: Number(r.open_on_role)
    },
    actions: reportActions(actor, r)
});

const findReport = async (actor, id) => {
    const scope = roleScope(actor);
    const row = await getDb().prepare(`${REPORT_SELECT} WHERE lr.id = ? AND ${scope.sql}`).get(H.id(id, "reportId"), ...scope.params);
    if (!row) throw ApiError.notFound("Report not found");
    return row;
};
const reportView = async (actor, id) => {
    const row = await findReport(actor, id);
    return viewReport(actor, await Roles.nameMap([row.handled_by]))(row);
};

/** Reports for listing moderators: open ones by default, newest first. */
const listReports = async (actor, query = {}) => {
    need(actor, "listings.moderate");
    const scope = roleScope(actor);
    const where = [scope.sql];
    const params = [...scope.params];
    if (isId(query.roleId)) { where.push("lr.role_id = ?"); params.push(query.roleId); }
    if (C.REPORT_REASONS.some((x) => x.key === query.reason)) { where.push("lr.reason = ?"); params.push(query.reason); }
    const db = getDb();
    const byStatus = Object.fromEntries((await db.prepare(`SELECT lr.status, COUNT(*) AS n FROM listing_reports lr JOIN job_roles r ON r.id = lr.role_id WHERE ${where.join(" AND ")} GROUP BY lr.status`)
        .all(...params)).map((r) => [r.status, Number(r.n)]));
    const status = ["open", "closed", "all"].includes(query.status) ? query.status : "open";
    if (status !== "all") { where.push("lr.status = ?"); params.push(status); }
    const p = pageOf(query);
    const total = status === "all" ? (byStatus.open || 0) + (byStatus.closed || 0) : byStatus[status] || 0;
    const rows = await db.prepare(`${REPORT_SELECT} WHERE ${where.join(" AND ")} ORDER BY lr.created_at DESC, lr.id DESC LIMIT ? OFFSET ?`).all(...params, p.pageSize, p.offset);
    const names = await Roles.nameMap(rows.map((r) => r.handled_by));
    return { ...paged(rows.map(viewReport(actor, names)), total, p), byStatus };
};

/** Closes the open reports of a role (or one report) with an outcome. Returns how many it closed. */
const closeReports = async (tx, actor, { roleId = null, reportId = null }, outcome) => {
    const done = await tx.prepare(`UPDATE listing_reports SET status = 'closed', outcome = ?, handled_by = ?, handled_at = ? WHERE ${reportId ? "id" : "role_id"} = ? AND status = 'open'`)
        .run(outcome, actor.id, nowIso(), reportId || roleId);
    return Number(done.changes);
};

/**
 * A moderator's decision on a report:
 *  - dismiss: close this report. The last open report of a listing on hold needs release or close_role;
 *  - hold: hide the listing from the careers page. The report stays open until release or close_role;
 *  - release: show the listing again and close all its open reports;
 *  - close_role: close the role as roles.js allows (permission roles.publish or listings.moderate) and close all its open reports.
 * The note is required for hold and close_role and is shown to the role's owner.
 */
const resolveReport = async (actor, id, input = {}) => {
    need(actor, "listings.moderate");
    const action = H.oneOf(input?.action, "action", REPORT_ACTIONS);
    const note = H.str(input?.note ?? "", "note", { max: 500, optional: true }) || "";
    if (["hold", "close_role"].includes(action) && note.length < 5) throw bad("Add a short reason (at least 5 characters). The role owner will see it.", "note");
    const report = await findReport(actor, id);
    if (report.status !== "open") throw new ApiError(409, "REPORT_CLOSED", "This report has already been handled. Reload the page.");
    const db = getDb();
    const role = await db.prepare("SELECT id, ref, title, status, moderation_hold, owner_id, created_by, partner_id FROM job_roles WHERE id = ?").get(report.role_id);
    const ref = { type: "listing_report", id: report.id, roleId: role.id, partnerId: role.partner_id };
    const detail = { ref: role.ref, reason: report.reason, ...(note ? { note } : {}) };
    const owners = [role.owner_id, role.created_by].filter((m) => m && m !== actor.id);
    const now = nowIso();

    if (action === "dismiss") {
        await db.transaction(async (tx) => {
            const current = await tx.prepare("SELECT moderation_hold FROM job_roles WHERE id = ?").get(role.id);
            const others = Number((await tx.prepare("SELECT COUNT(*) AS n FROM listing_reports WHERE role_id = ? AND status = 'open' AND id <> ?").get(role.id, report.id)).n);
            if (Number(current.moderation_hold) && !others) {
                throw new ApiError(409, "LISTING_ON_HOLD", "This listing is on hold. Release it or close the role to finish its last open report.");
            }
            if (await closeReports(tx, actor, { reportId: report.id }, "dismissed") !== 1) throw changedElsewhere();
            await audit(actor, "listing.dismiss", { ...ref, detail }, tx);
        });
    } else if (action === "hold") {
        let newlyHeld = false;
        await db.transaction(async (tx) => {
            newlyHeld = Number((await tx.prepare("UPDATE job_roles SET moderation_hold = 1, updated_at = ? WHERE id = ? AND moderation_hold = 0").run(now, role.id)).changes) === 1;
            const done = await tx.prepare("UPDATE listing_reports SET outcome = 'held', handled_by = ?, handled_at = ? WHERE id = ? AND status = 'open'").run(actor.id, now, report.id);
            if (Number(done.changes) !== 1) throw changedElsewhere();
            await audit(actor, "listing.hold", { ...ref, detail: { ...detail, alreadyOnHold: !newlyHeld } }, tx);
        });
        Roles.clearPublicCache();
        if (newlyHeld) {
            await notifyStaff(owners, {
                type: "listing_hold", title: `Hidden while a report is reviewed: ${role.title}`,
                body: `Reported as: ${C.nameOf(C.REPORT_REASONS, report.reason)}. Moderator's note: "${note}" The listing stays hidden from the careers page until a listing moderator releases it.`,
                refType: "role", refId: role.id
            });
        }
    } else if (action === "release") {
        if (!Number(role.moderation_hold)) throw new ApiError(409, "NOT_ON_HOLD", "This listing is not on hold. Dismiss the report instead.");
        let closed = 0;
        await db.transaction(async (tx) => {
            const done = await tx.prepare("UPDATE job_roles SET moderation_hold = 0, updated_at = ? WHERE id = ? AND moderation_hold = 1").run(now, role.id);
            if (Number(done.changes) !== 1) throw changedElsewhere();
            closed = await closeReports(tx, actor, { roleId: role.id }, "released");
            await audit(actor, "listing.release", { ...ref, detail: { ...detail, reportsClosed: closed } }, tx);
        });
        Roles.clearPublicCache();
        await notifyStaff(owners, {
            type: "listing_release", title: `Review finished: ${role.title}`,
            body: role.status === "open" ? "A listing moderator released this listing. It shows on the careers page again." : "A listing moderator released this listing.", refType: "role", refId: role.id
        });
    } else {
        if (!canCloseRoles(actor)) throw ApiError.forbidden("Closing a role needs permission to publish roles. Put the listing on hold and ask a recruiting administrator to close it.");
        const alreadyClosed = ["closed", "archived"].includes(role.status);
        // The same rules, audit entry and owner notification as any other close.
        if (!alreadyClosed) await Roles.transition(actor, role.id, "close", { note });
        await db.transaction(async (tx) => {
            // A closed role is off the careers page. Opening it again goes through drafting and approval.
            await tx.prepare("UPDATE job_roles SET moderation_hold = 0, updated_at = ? WHERE id = ? AND moderation_hold = 1").run(now, role.id);
            const closed = await closeReports(tx, actor, { roleId: role.id }, "role_closed");
            await audit(actor, "listing.close_role", { ...ref, detail: { ...detail, alreadyClosed, reportsClosed: closed } }, tx);
        });
        Roles.clearPublicCache();
    }
    return reportView(actor, report.id);
};

// ---------------- Saved views ----------------

/** Query keys each list understands (roles.js listRoles, pipeline.js listApplications). */
const VIEW_FILTERS = {
    roles: ["q", "status", "family", "level", "type", "mode", "country", "partner", "owner", "region", "import", "sort", "pageSize"],
    applications: ["q", "role", "stage", "kind", "recruiter", "source", "overdue", "offer", "status", "sort", "pageSize"]
};
const VIEW_PERMISSION = { roles: "roles.view", applications: "applications.view" };
const MAX_VIEWS = 30;

const viewScreen = (actor, screen) => {
    const s = H.oneOf(screen, "screen", Object.keys(VIEW_FILTERS));
    need(actor, VIEW_PERMISSION[s]);
    return s;
};

const cleanFilters = (screen, value) => {
    if (value === undefined || value === null) return {};
    if (typeof value !== "object" || Array.isArray(value)) throw bad("Filters must be a list of filter names and values", "filters");
    const out = {};
    for (const [key, raw] of Object.entries(value)) {
        if (!VIEW_FILTERS[screen].includes(key)) throw bad(`"${String(key).slice(0, 30)}" is not a filter on this screen`, "filters");
        if (raw === undefined || raw === null || raw === "") continue;
        if (typeof raw !== "string" && !(typeof raw === "number" && Number.isFinite(raw))) throw bad(`The value for ${key} must be text`, "filters");
        const text = String(raw).trim();
        if (text.length > 100) throw bad(`The value for ${key} is too long`, "filters");
        if (text) out[key] = text;
    }
    return out;
};

const viewSaved = (v) => ({ id: v.id, screen: v.screen, name: v.name, filters: H.parseJson(v.query, {}), createdAt: v.created_at });

/** A person's own saved filters for one list. Nobody sees anyone else's. */
const listViews = async (actor, screen) => {
    const s = viewScreen(actor, screen);
    const rows = await getDb().prepare("SELECT * FROM hiring_views WHERE member_id = ? AND screen = ? ORDER BY LOWER(name), id").all(actor.id, s);
    return { items: rows.map(viewSaved) };
};

/** Saves filters under a name. Saving again under the same name replaces them. */
const saveView = async (actor, input = {}) => {
    const b = input || {};
    const screen = viewScreen(actor, b.screen);
    const name = H.str(b.name, "name", { min: 1, max: 60 });
    const filters = cleanFilters(screen, b.filters);
    const db = getDb();
    const same = await db.prepare("SELECT id FROM hiring_views WHERE member_id = ? AND screen = ? AND LOWER(name) = ?").get(actor.id, screen, name.toLowerCase());
    let id = same?.id;
    if (id) {
        await db.prepare("UPDATE hiring_views SET name = ?, query = ? WHERE id = ? AND member_id = ?").run(name, JSON.stringify(filters), id, actor.id);
    } else {
        const n = Number((await db.prepare("SELECT COUNT(*) AS n FROM hiring_views WHERE member_id = ? AND screen = ?").get(actor.id, screen)).n);
        if (n >= MAX_VIEWS) throw new ApiError(409, "TOO_MANY_VIEWS", `You can save up to ${MAX_VIEWS} views for each list. Delete one first.`);
        id = generateId();
        await db.prepare("INSERT INTO hiring_views (id, member_id, screen, name, query, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, actor.id, screen, name, JSON.stringify(filters), nowIso());
    }
    return viewSaved(await db.prepare("SELECT * FROM hiring_views WHERE id = ?").get(id));
};

const deleteView = async (actor, id) => {
    const done = await getDb().prepare("DELETE FROM hiring_views WHERE id = ? AND member_id = ?").run(H.id(id, "viewId"), actor.id);
    if (!Number(done.changes)) throw ApiError.notFound("Saved view not found");
    return { deleted: true };
};

// ---------------- Audit log ----------------

const AUDIT_EXPORT_MAX = 20000;
const AUDIT_COLUMNS = [
    { key: "at", label: "Time (UTC)" }, { key: "actorKind", label: "Actor type" }, { key: "actorName", label: "Actor" }, { key: "actorRole", label: "Actor role" },
    { key: "action", label: "Action" }, { key: "objectType", label: "Object type" }, { key: "objectId", label: "Object ID" }, { key: "roleRef", label: "Role reference" },
    { key: "roleId", label: "Role ID" }, { key: "partnerId", label: "Partner ID" }, { key: "detail", label: "Detail" }, { key: "id", label: "Event ID" }
];

/** A UTC day as YYYY-MM-DD. `end` gives the start of the next day, so the whole day is included. */
const auditDay = (value, field, { end = false } = {}) => {
    if (value === undefined || value === null || value === "") return null;
    const v = String(value);
    const d = new Date(`${v}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw bad("Enter dates as YYYY-MM-DD", field);
    return new Date(d.getTime() + (end ? DAY : 0)).toISOString();
};

/** Filters for the audit log. A malformed filter is refused rather than ignored, so a list or file never looks narrower than it is. */
const auditClauses = (actor, query = {}) => {
    const where = [];
    const params = [];
    const add = (sql, ...p) => { where.push(sql); params.push(...p); };
    // Every role with audit.view sees everything today; a narrower scope would see only its own roles.
    if (actor.scope === "partner") add("au.partner_id = ?", actor.partnerId);
    else if (actor.scope !== "all") {
        const scope = roleScope(actor);
        add(`au.role_id IN (SELECT r.id FROM job_roles r WHERE ${scope.sql})`, ...scope.params);
    }
    const q = String(query.q || "").trim().toLowerCase().slice(0, 80);
    if (q) {
        const like = `%${likeEscape(q)}%`;
        add("(LOWER(au.action) LIKE ? ESCAPE '\\' OR LOWER(au.actor_name) LIKE ? ESCAPE '\\' OR LOWER(au.object_id) LIKE ? ESCAPE '\\' OR LOWER(au.detail) LIKE ? ESCAPE '\\')", like, like, like, like);
    }
    const pick = (key, test, message) => {
        const v = query[key];
        if (v === undefined || v === null || v === "") return null;
        if (typeof v !== "string" || !test.test(v)) throw bad(message, key);
        return v;
    };
    const action = pick("action", /^[a-z][a-z0-9_]{1,39}(\.[a-z0-9_]{1,40}){0,2}$/, "Choose an action from the list");
    // "role" matches every role action; "role.publish" matches one.
    if (action && action.includes(".")) add("au.action = ?", action);
    else if (action) add("au.action LIKE ? ESCAPE '\\'", `${likeEscape(action)}.%`);
    const objectType = pick("objectType", /^[a-z_]{2,40}$/, "Choose a type from the list");
    if (objectType) add("au.object_type = ?", objectType);
    const objectId = pick("objectId", /^[A-Za-z0-9_.:-]{1,80}$/, "That object ID is not valid");
    if (objectId) add("au.object_id = ?", objectId);
    const roleId = pick("roleId", /^[0-9a-f]{24}$/, "That role ID is not valid");
    if (roleId) add("au.role_id = ?", roleId);
    const actorId = pick("actorId", /^[0-9a-f]{24}$/, "That person ID is not valid");
    if (actorId) add("au.actor_id = ?", actorId);
    const actorKind = pick("actorKind", /^(staff|candidate|system)$/, "Actor type must be staff, candidate or system");
    if (actorKind) add("au.actor_kind = ?", actorKind);
    const from = auditDay(query.from, "from");
    const to = auditDay(query.to, "to", { end: true });
    if (from && to && from >= to) throw bad("The start date must be on or before the end date", "from");
    if (from) add("au.created_at >= ?", from);
    if (to) add("au.created_at < ?", to);
    return { sql: where.length ? `WHERE ${where.join(" AND ")}` : "", params, used: { action, objectType, objectId, roleId, actorId, actorKind, from: query.from || null, to: query.to || null, text: Boolean(q) } };
};

const AUDIT_SELECT = `SELECT au.*, r.ref AS role_ref, r.title AS role_title, hp.name AS partner_name FROM hiring_audit au
    LEFT JOIN job_roles r ON r.id = au.role_id LEFT JOIN hiring_partners hp ON hp.id = au.partner_id`;

/** Candidates are never named in the log; people who have left keep the name recorded at the time. */
const actorLabel = (a, names) => (a.actor_kind === "system" ? "System" : a.actor_kind === "candidate" ? "Candidate" : names[a.actor_id] || a.actor_name || "Former colleague");

const viewAudit = (names) => (a) => ({
    id: a.id, at: a.created_at, action: a.action,
    actor: { kind: a.actor_kind, id: a.actor_kind === "staff" ? a.actor_id : null, name: actorLabel(a, names), role: a.actor_role, roleName: roleName(a.actor_role) },
    object: { type: a.object_type, id: a.object_id },
    role: a.role_id ? { id: a.role_id, ref: a.role_ref || "", title: a.role_title || "" } : null,
    partner: a.partner_id ? { id: a.partner_id, name: a.partner_name || "" } : null,
    detail: H.parseJson(a.detail, {})
});

const staffNames = (rows) => Roles.nameMap(rows.filter((a) => a.actor_kind === "staff").map((a) => a.actor_id));

/** The hiring audit log, newest first. */
const listAudit = async (actor, query = {}) => {
    need(actor, "audit.view");
    const { sql, params } = auditClauses(actor, query);
    const p = pageOf(query, 50, 5000);
    const db = getDb();
    const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM hiring_audit au ${sql}`).get(...params)).n);
    const rows = await db.prepare(`${AUDIT_SELECT} ${sql} ORDER BY au.created_at DESC, au.id DESC LIMIT ? OFFSET ?`).all(...params, p.pageSize, p.offset);
    return paged(rows.map(viewAudit(await staffNames(rows))), total, p);
};

/**
 * The audit log as CSV, for the same filters as the list. A purpose is required and the export is
 * itself logged. Returns { filename, csv, rows }.
 */
const exportAudit = async (actor, filters = {}, { purpose } = {}) => {
    need(actor, "audit.view");
    const why = typeof purpose === "string" ? purpose.trim() : "";
    if (why.length < 10 || why.length > 300) throw bad("Say why you are exporting the audit log (10 to 300 characters)", "purpose");
    const { sql, params, used } = auditClauses(actor, filters || {});
    const db = getDb();
    const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM hiring_audit au ${sql}`).get(...params)).n);
    if (total > AUDIT_EXPORT_MAX) {
        throw new ApiError(409, "TOO_MANY_ROWS", `${total} events match. Narrow the dates or filters to export up to ${AUDIT_EXPORT_MAX} at a time.`, [{ field: "from" }]);
    }
    const rows = await db.prepare(`${AUDIT_SELECT} ${sql} ORDER BY au.created_at DESC, au.id DESC LIMIT ?`).all(...params, AUDIT_EXPORT_MAX);
    const names = await staffNames(rows);
    const csv = toCsv(AUDIT_COLUMNS, rows.map((a) => ({
        at: a.created_at, actorKind: a.actor_kind, actorName: actorLabel(a, names), actorRole: roleName(a.actor_role) || a.actor_role, action: a.action,
        objectType: a.object_type, objectId: a.object_id, roleRef: a.role_ref || "", roleId: a.role_id || "", partnerId: a.partner_id || "", detail: a.detail, id: a.id
    })));
    // Logged only once the file exists, so the entry describes exactly what was handed over.
    await audit(actor, "audit.export", { type: "audit", id: "hiring", detail: { purpose: why, rows: rows.length, filters: Object.fromEntries(Object.entries(used).filter(([, v]) => v)) } });
    return { filename: `hiring-audit-${today()}.csv`, csv, rows: rows.length };
};

// ---------------- Settings ----------------

/** Any member of the hiring team can read the settings; changing them needs settings.manage. */
const getSettingsForStaff = async (actor) => ({ settings: await getSettings(), canEdit: can(actor, "settings.manage"), emailConfigured: Mailer.isEmailConfigured() });

const saveSettings = async (actor, input) => {
    need(actor, "settings.manage");
    if (!input || typeof input !== "object" || Array.isArray(input)) throw bad("Send the settings to change");
    const unknown = Object.keys(input).filter((k) => !Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k));
    if (unknown.length) throw bad(`"${unknown[0].slice(0, 40)}" is not a hiring setting`, unknown[0].slice(0, 40));
    // updateSettings checks every value (contactEmail must be a valid address, or empty to clear it) and logs what changed.
    const settings = await updateSettings(actor, input);
    return { settings, canEdit: true, emailConfigured: Mailer.isEmailConfigured() };
};

module.exports = {
    INVITE_DAYS, VIEW_FILTERS, REPORT_ACTIONS, AUDIT_EXPORT_MAX, HOLD_WINDOW_DAYS, HOLD_REPORTERS, HOLD_MONEY_REPORTERS,
    roleOptions, listMembers, inviteMember, invitationInfo, acceptInvite, resendInvite, updateMember, removeMember, grantOwnerWithSetupKey,
    listPartners, getPartner, createPartner, updatePartner, setPartnerStatus,
    reportListing, listReports, resolveReport,
    listViews, saveView, deleteView,
    listAudit, exportAudit,
    getSettingsForStaff, saveSettings
};
