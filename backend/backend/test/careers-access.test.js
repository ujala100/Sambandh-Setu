/**
 * Who can reach what in the hiring console (routes/hiring.js, services/hiring/access.js and the scope
 * rules in every hiring service): least privilege, partner isolation, interviewer and auditor limits,
 * cutting access, no escalation, the append-only audit log and the cron guard.
 */
process.env.EMAIL_PROVIDER = "";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start, member } = require("./helpers");
const { getDb } = require("../db");
const { kit, must, refused } = require("./careers-support");

let api;
let k;
before(async () => { api = await start(); k = kit(api); });
after(async () => { await api.stop(); });

const call = (...args) => api.call(...args);

test("only hiring staff reach the console: no token, a candidate and an ordinary member are turned away", async () => {
    refused(await call("GET", "/hiring/me"), 401, null, "no token");
    refused(await call("GET", "/hiring/roles", { token: "not-a-token" }), 401, null, "bad token");

    const candidate = await k.account("Cara");
    refused(await call("GET", "/hiring/me", { token: candidate.token }), 404, "NOT_FOUND", "careers account without a hiring role");
    refused(await call("GET", "/hiring/applications", { token: candidate.token }), 404, "NOT_FOUND", "applications");

    const plain = await member(call);
    refused(await call("GET", "/hiring/me", { token: plain.token }), 404, "NOT_FOUND", "dating member");
    // A dating admin role without hiring.admin (services/rbac.js keeps it out of the built-in admin role).
    await getDb().prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(plain.id);
    refused(await call("GET", "/hiring/me", { token: plain.token }), 404, "NOT_FOUND", "dating admin without hiring.admin");

    const boss = await k.owner();
    const me = must(await call("GET", "/hiring/me", { token: boss.token }), 200, "platform owner");
    assert.equal(me.actor.platformAdmin, true);
    assert.ok(me.permissions.includes("privacy.manage"));

    // The two accounts stay apart: a dating token is not a careers session and the reverse.
    refused(await call("GET", "/careers/me", { token: plain.token }), 401, null, "dating token on careers");
    refused(await call("GET", "/me", { token: candidate.token }), 401, null, "careers token on dating");
});

test("partners see and change only their own organisation's roles and applications", async () => {
    const boss = await k.owner();
    const [a, b] = [await k.partner("Alpha Agency"), await k.partner("Beta Agency")];
    const pa = await k.staff("Pari", "partner", { partnerId: a.id });
    const pb = await k.staff("Bela", "partner", { partnerId: b.id });

    const draft = await k.draftRole(pa);
    assert.equal(draft.partner?.id, a.id, "a partner's role belongs to their organisation");
    const role = await k.publish(draft);
    const app = await k.apply(role, "Kiran");

    // Partner B gets nothing: not in lists, not by id, not the board, not the application.
    assert.ok(!must(await call("GET", "/hiring/roles", { token: pb.token }), 200).items.some((r) => r.id === role.id));
    refused(await call("GET", `/hiring/roles/${role.id}`, { token: pb.token }), 404, "NOT_FOUND", "other partner's role");
    refused(await call("PATCH", `/hiring/roles/${role.id}`, { token: pb.token, body: { openings: 3 } }), 404, "NOT_FOUND", "edit other partner's role");
    refused(await call("GET", `/hiring/roles/${role.id}/board`, { token: pb.token }), 404, "NOT_FOUND", "board");
    refused(await call("GET", `/hiring/applications/${app.appId}`, { token: pb.token }), 404, "NOT_FOUND", "application");
    assert.equal(must(await call("GET", "/hiring/applications", { token: pb.token }), 200).items.length, 0);
    refused(await call("GET", `/hiring/partners/${a.id}`, { token: pb.token }), 404, "NOT_FOUND", "other partner's organisation");

    // Partner A works on their own role, but cannot hand it to another partner.
    assert.ok(must(await call("GET", "/hiring/applications", { token: pa.token }), 200).items.some((x) => x.id === app.appId));
    must(await call("GET", `/hiring/applications/${app.appId}`, { token: pa.token }), 200, "own application");
    must(await call("GET", `/hiring/partners/${a.id}`, { token: pa.token }), 200, "own organisation");
    const live = must(await call("GET", `/hiring/roles/${role.id}`, { token: pa.token }), 200);
    const moved = must(await call("PATCH", `/hiring/roles/${role.id}`, { token: pa.token, body: { partnerId: b.id, version: live.version } }), 200, "try to move");
    assert.equal(moved.partner?.id, a.id, "the partner stays the same");

    // No exports, imports or bulk changes for partners (not in their hiring role).
    refused(await call("POST", "/hiring/exports/applications", { token: pa.token, body: { purpose: "Weekly report for the agency" } }), 403, "FORBIDDEN", "export");
    refused(await call("POST", "/hiring/imports", { token: pa.token, body: { csv: "title\nX", filename: "x.csv" } }), 403, "FORBIDDEN", "import");
    refused(await call("POST", "/hiring/bulk/preview", { token: pa.token, body: { action: "pause", roleIds: [role.id], note: "Pausing for now" } }), 403, "FORBIDDEN", "bulk");
    // The owner sees both.
    assert.ok(must(await call("GET", "/hiring/applications", { token: boss.token }), 200).items.some((x) => x.id === app.appId));
});

test("a recruiter sees only the roles they own or are on the team of", async () => {
    const rec = await k.staff("Ravi", "recruiter");
    const mine = await k.openRole({ members: [{ memberId: rec.memberId, duty: "recruiter" }] });
    const other = await k.openRole();
    const onMine = await k.apply(mine, "Meena");
    const onOther = await k.apply(other, "Omar");

    const roles = must(await call("GET", "/hiring/roles", { token: rec.token }), 200).items.map((r) => r.id);
    assert.ok(roles.includes(mine.id));
    assert.ok(!roles.includes(other.id));
    refused(await call("GET", `/hiring/roles/${other.id}`, { token: rec.token }), 404, "NOT_FOUND", "other role");
    const apps = must(await call("GET", "/hiring/applications", { token: rec.token }), 200).items.map((x) => x.id);
    assert.ok(apps.includes(onMine.appId));
    assert.ok(!apps.includes(onOther.appId));
    refused(await call("GET", `/hiring/applications/${onOther.appId}`, { token: rec.token }), 404, "NOT_FOUND", "other application");
    const seen = must(await call("GET", `/hiring/applications/${onMine.appId}`, { token: rec.token }), 200);
    assert.ok(seen.candidate.email, "recruiters on the role see contact details");
    // Recruiters do not export, manage the team or change settings.
    refused(await call("POST", "/hiring/team", { token: rec.token, body: { email: "x@example.com", name: "X Person", role: "interviewer" } }), 403, "FORBIDDEN", "invite");
    refused(await call("PUT", "/hiring/settings", { token: rec.token, body: { closingSoonDays: 5 } }), 403, "FORBIDDEN", "settings");
    refused(await call("GET", "/hiring/audit", { token: rec.token }), 403, "FORBIDDEN", "audit");
});

test("interviewers see an application only from an active panel seat, and only after saying they have no conflict", async () => {
    const boss = await k.owner();
    const iv = await k.staff("Ishan", "interviewer");
    const role = await k.openRole();
    const app = await k.apply(role, "Tara");
    const at = `/hiring/applications/${app.appId}`;

    refused(await call("GET", at, { token: iv.token }), 404, "NOT_FOUND", "before any seat");
    refused(await call("GET", "/hiring/applications", { token: iv.token }), 403, "FORBIDDEN", "the list");
    refused(await call("GET", "/hiring/roles", { token: iv.token }), 403, "FORBIDDEN", "roles");

    const interviewId = must(await call("POST", `${at}/interviews`, { token: boss.token, body: k.interviewAt([iv.memberId]) }), 201, "schedule").interviews[0].id;
    let seen = must(await call("GET", at, { token: iv.token }), 200, "seated");
    assert.equal(seen.candidate.name, "Hidden until you answer the conflict question");
    assert.deepEqual([seen.answers.length, seen.documents.length, seen.contactHidden], [0, 0, true]);
    refused(await call("PUT", `${at}/scorecard`, { token: iv.token, body: { interviewId, ratings: [], recommendation: "yes", summary: "Clear and careful answers throughout." } }), 403, "FORBIDDEN", "score before answering");

    must(await call("POST", `/hiring/interviews/${interviewId}/conflict`, { token: iv.token, body: { conflict: "none" } }), 200, "no conflict");
    seen = must(await call("GET", at, { token: iv.token }), 200, "cleared");
    assert.equal(seen.candidate.name, app.name);
    assert.equal(seen.candidate.email, undefined, "never contact details");
    assert.equal(seen.candidate.phone, undefined);
    assert.equal(seen.contactHidden, true);
    assert.deepEqual([seen.notes.length, seen.messages.length], [0, 0], "no notes or messages");
    refused(await call("PATCH", at, { token: iv.token, body: { nextAction: "Call" } }), 403, "FORBIDDEN", "manage");
    refused(await call("POST", `${at}/move`, { token: iv.token, body: { stageId: seen.stages[1].id } }), 403, "FORBIDDEN", "move");

    // A second interview where the same person declares a conflict ends their access to that one only;
    // with every seat declared, the application is gone.
    const second = must(await call("POST", `/hiring/applications/${(await k.apply(role, "Uma")).appId}/interviews`, { token: boss.token, body: k.interviewAt([iv.memberId]) }), 201);
    const secondId = second.interviews[0].id;
    must(await call("POST", `/hiring/interviews/${secondId}/conflict`, { token: iv.token, body: { conflict: "declared", note: "We worked together" } }), 200, "declare");
    refused(await call("GET", `/hiring/applications/${second.id}`, { token: iv.token }), 404, "NOT_FOUND", "after declaring");
    assert.ok(!must(await call("GET", "/hiring/interviews/mine", { token: iv.token }), 200).items.some((x) => x.id === secondId));
    must(await call("GET", at, { token: iv.token }), 200, "the first one still opens");
});

test("auditors read without names, contact details or files, and change nothing", async () => {
    const aud = await k.staff("Asha", "auditor");
    const role = await k.openRole();
    const app = await k.apply(role, "Neel");
    const list = must(await call("GET", "/hiring/applications", { token: aud.token }), 200).items.find((x) => x.id === app.appId);
    assert.equal(list.name, list.ref, "a reference instead of the name");
    const seen = must(await call("GET", `/hiring/applications/${app.appId}`, { token: aud.token }), 200);
    assert.equal(seen.candidate.name, seen.ref);
    assert.equal(seen.contactHidden, true);
    assert.equal(seen.candidate.email, undefined);
    must(await call("GET", "/hiring/audit", { token: aud.token }), 200, "audit log");
    refused(await call("PATCH", `/hiring/applications/${app.appId}`, { token: aud.token, body: { nextAction: "x" } }), 403, "FORBIDDEN", "manage");
    refused(await call("POST", `/hiring/applications/${app.appId}/notes`, { token: aud.token, body: { body: "A note" } }), 403, "FORBIDDEN", "note");
    refused(await call("PATCH", `/hiring/roles/${role.id}`, { token: aud.token, body: { openings: 2 } }), 403, "FORBIDDEN", "edit role");
    refused(await call("POST", "/hiring/exports/applications", { token: aud.token, body: { purpose: "Quarterly audit of hiring records" } }), 403, "FORBIDDEN", "export");
});

test("moderators see roles and handle listing reports, nothing about candidates", async () => {
    const mod = await k.staff("Mohan", "moderator");
    const role = await k.openRole();
    await k.apply(role, "Gauri");
    must(await call("GET", "/hiring/roles", { token: mod.token }), 200, "roles");
    must(await call("GET", "/hiring/reports", { token: mod.token }), 200, "reports");
    refused(await call("GET", "/hiring/applications", { token: mod.token }), 403, "FORBIDDEN", "applications");
    refused(await call("GET", `/hiring/roles/${role.id}/board`, { token: mod.token }), 403, "FORBIDDEN", "board");
    refused(await call("POST", "/hiring/roles", { token: mod.token, body: { title: "Anything" } }), 403, "FORBIDDEN", "create role");
});

test("suspending or removing someone ends their access on the next request", async () => {
    const boss = await k.owner();
    const s = await k.staff("Sunil", "recruiter");
    must(await call("GET", "/hiring/me", { token: s.token }), 200, "before");
    must(await call("PATCH", `/hiring/team/${s.memberId}`, { token: boss.token, body: { status: "suspended" } }), 200, "suspend");
    refused(await call("GET", "/hiring/me", { token: s.token }), 404, "NOT_FOUND", "suspended");
    must(await call("PATCH", `/hiring/team/${s.memberId}`, { token: boss.token, body: { status: "active" } }), 200, "restore");
    must(await call("GET", "/hiring/me", { token: s.token }), 200, "restored");
    must(await call("DELETE", `/hiring/team/${s.memberId}`, { token: boss.token }), 200, "remove");
    refused(await call("GET", "/hiring/me", { token: s.token }), 404, "NOT_FOUND", "removed");
    // A suspended partner organisation takes its people's access with it.
    const p = await k.partner("Gamma Agency");
    const pm = await k.staff("Gita", "partner", { partnerId: p.id });
    must(await call("GET", "/hiring/me", { token: pm.token }), 200);
    must(await call("POST", `/hiring/partners/${p.id}/status`, { token: boss.token, body: { status: "suspended", note: "Contract ended" } }), 200, "suspend partner");
    refused(await call("GET", "/hiring/me", { token: pm.token }), 404, "NOT_FOUND", "partner suspended");
});

test("nobody gives more access than they have or changes their own", async () => {
    const boss = await k.owner();
    const admin = await k.staff("Anita", "recruiting_admin");
    refused(await call("POST", "/hiring/team", { token: admin.token, body: { email: "new.owner@example.com", name: "New Owner", role: "owner" } }), 403, "FORBIDDEN", "admin invites an owner");
    must(await call("POST", "/hiring/team", { token: admin.token, body: { email: "new.rec@example.com", name: "New Recruiter", role: "recruiter" } }), 201, "admin invites a recruiter");
    refused(await call("PATCH", `/hiring/team/${admin.memberId}`, { token: admin.token, body: { role: "owner" } }), 403, "FORBIDDEN", "own role");
    refused(await call("PATCH", `/hiring/team/${boss.memberId}`, { token: admin.token, body: { status: "suspended" } }), 403, "FORBIDDEN", "admin suspends the owner");
    refused(await call("PATCH", `/hiring/team/${boss.memberId}`, { token: boss.token, body: { status: "suspended" } }), 403, "FORBIDDEN", "owner suspends themself");
    const roles = must(await call("GET", "/hiring/me", { token: admin.token }), 200).roles;
    assert.equal(roles.find((r) => r.key === "owner").grantable, false);
});

test("opening a candidate record is logged, and the log cannot be changed", async () => {
    const boss = await k.owner();
    const rec = await k.staff("Rohit", "recruiter");
    const role = await k.openRole({ members: [{ memberId: rec.memberId, duty: "recruiter" }] });
    const app = await k.apply(role, "Vani");
    must(await call("GET", `/hiring/applications/${app.appId}`, { token: rec.token }), 200);
    const log = must(await call("GET", `/hiring/audit?action=candidate.view`, { token: boss.token }), 200).items;
    assert.ok(log.some((e) => e.object.id === app.appId && e.actor.id === rec.memberId), "the view is in the audit log");

    const db = getDb();
    const row = await db.prepare("SELECT id FROM hiring_audit ORDER BY created_at DESC LIMIT 1").get();
    await assert.rejects(async () => db.prepare("UPDATE hiring_audit SET action = 'changed' WHERE id = ?").run(row.id), /append-only/);
    await assert.rejects(async () => db.prepare("DELETE FROM hiring_audit WHERE id = ?").run(row.id), /append-only/);
});

test("scheduled job routes do not exist without a long CRON_SECRET and refuse a wrong one", async () => {
    const saved = process.env.CRON_SECRET;
    try {
        delete process.env.CRON_SECRET;
        refused(await call("GET", "/cron/roles-expire"), 404, "NOT_FOUND", "no secret");
        process.env.CRON_SECRET = "short";
        refused(await call("GET", "/cron/roles-expire", { token: "short" }), 404, "NOT_FOUND", "secret too short");
        process.env.CRON_SECRET = "a-long-enough-secret-for-tests";
        refused(await call("GET", "/cron/roles-expire"), 401, null, "missing header");
        refused(await call("GET", "/cron/roles-expire", { token: "a-long-enough-secret-for-test" }), 401, null, "wrong secret");
        const ran = must(await call("GET", "/cron/roles-expire", { token: "a-long-enough-secret-for-tests" }), 200, "right secret");
        assert.equal(ran.job, "roles-expire");
    } finally {
        if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved;
    }
});

test("each hiring role reaches the routes its work needs", async () => {
    const boss = await k.owner();
    const p = await k.partner("Delta Agency");
    const people = {
        recruiter: await k.staff("Rina", "recruiter"),
        hiring_manager: await k.staff("Harsh", "hiring_manager"),
        interviewer: await k.staff("Indu", "interviewer"),
        partner: await k.staff("Prem", "partner", { partnerId: p.id }),
        auditor: await k.staff("Arun", "auditor"),
        moderator: await k.staff("Mira", "moderator")
    };
    const role = await k.openRole({ members: [{ memberId: people.recruiter.memberId, duty: "recruiter" }, { memberId: people.hiring_manager.memberId, duty: "hiring_manager" }] });
    const app = await k.apply(role, "Zara");
    const interviewId = must(await call("POST", `/hiring/applications/${app.appId}/interviews`, { token: boss.token, body: k.interviewAt([people.interviewer.memberId]) }), 201).interviews[0].id;
    must(await call("POST", `/hiring/interviews/${interviewId}/conflict`, { token: people.interviewer.token, body: { conflict: "none" } }), 200);

    const ok = async (who, method, path, body) => {
        const res = await call(method, path, { token: people[who].token, body });
        assert.ok(res.status < 400, `${who} ${method} ${path} answered ${res.status}: ${JSON.stringify(res.body)}`);
    };
    for (const who of Object.keys(people)) {
        await ok(who, "GET", "/hiring/me");
        await ok(who, "GET", "/hiring/meta");
        await ok(who, "GET", "/hiring/notifications");
        await ok(who, "GET", "/hiring/interviews/mine");
        await ok(who, "GET", "/hiring/settings");
    }
    await ok("recruiter", "GET", "/hiring/dashboard");
    await ok("recruiter", "GET", `/hiring/roles/${role.id}/board`);
    await ok("recruiter", "PATCH", `/hiring/applications/${app.appId}`, { nextAction: "Phone screen" });
    await ok("recruiter", "GET", "/hiring/message-templates");
    await ok("hiring_manager", "GET", `/hiring/applications/${app.appId}`);
    await ok("hiring_manager", "POST", `/hiring/applications/${app.appId}/notes`, { body: "Strong systems design background." });
    await ok("hiring_manager", "GET", "/hiring/role-templates");
    await ok("interviewer", "GET", `/hiring/applications/${app.appId}`);
    await ok("interviewer", "PUT", `/hiring/applications/${app.appId}/scorecard`, { interviewId, recommendation: "yes", summary: "Clear thinking and careful trade-offs." });
    await ok("partner", "GET", "/hiring/roles");
    await ok("partner", "GET", "/hiring/role-templates");
    await ok("partner", "POST", "/hiring/roles", { title: "Partner support specialist", family: "engineering" });
    await ok("partner", "GET", `/hiring/partners/${p.id}`);
    await ok("auditor", "GET", "/hiring/audit");
    await ok("auditor", "GET", "/hiring/applications");
    await ok("moderator", "GET", "/hiring/reports");
    await ok("moderator", "GET", "/hiring/roles");
});
