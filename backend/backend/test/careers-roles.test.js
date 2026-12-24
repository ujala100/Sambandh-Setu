/**
 * Job roles from draft to public listing (services/hiring/roles.js over HTTP): what the public can
 * see at each step, readiness checks, approvals, pay and benefits, duplicates, holds, public search,
 * concurrent edits, and a catalogue of 10,000 roles.
 */
process.env.EMAIL_PROVIDER = "";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");
const { getDb, generateId, nowIso } = require("../db");
const Roles = require("../services/hiring/roles");
const { kit, must, refused, dateIn } = require("./careers-support");

let api;
let k;
before(async () => { api = await start(); k = kit(api); });
after(async () => { await api.stop(); });

const call = (...args) => api.call(...args);
const COMPENSATION = "Compensation shared during the hiring process";
const search = async (query) => must(await call("GET", `/careers/roles?${new URLSearchParams(query)}`), 200, "public search");
const sitemap = async () => (await fetch(`${api.base}/careers/sitemap.xml`)).text();

test("a draft is never public, and a published role is visible everywhere", async () => {
    const draft = await k.draftRole(null, { title: "Quokka platform engineer" });
    assert.equal(draft.status, "draft");
    assert.equal((await search({ q: "quokka" })).total, 0);
    refused(await call("GET", `/careers/roles/${draft.slug}`), 404, "NOT_FOUND", "draft by slug");
    assert.ok(!(await sitemap()).includes(draft.slug));

    await k.publish(draft);
    const found = await search({ q: "quokka" });
    assert.deepEqual(found.items.map((r) => r.slug), [draft.slug]);
    const shown = must(await call("GET", `/careers/roles/${draft.slug}`), 200, "public detail");
    assert.equal(shown.status, "open");
    assert.ok(!JSON.stringify(shown).includes("Draft"));
    assert.ok((await sitemap()).includes(`/careers/roles/${draft.slug}`));
});

test("readiness lists what is missing and blocks fee, gender and placeholder wording", async () => {
    const { token } = await k.owner();
    const role = await k.draftRole(null, {
        title: "Field sales associate", summary: "Join our field team. A registration fee of 500 applies to all new joiners. [Add team details here before publishing.]",
        responsibilities: ["Meet customers"], requirements: ["Female candidates only"]
    });
    const err = refused(await call("POST", `/hiring/roles/${role.id}/transition`, { token, body: { action: "submit" } }), 409, "ROLE_NOT_READY", "submit");
    const fields = err.details.map((d) => d.field).filter(Boolean);
    for (const f of ["responsibilities", "requirements"]) assert.ok(fields.includes(f), `missing ${f}: ${JSON.stringify(err.details)}`);
    assert.ok(!fields.includes("pay"), "a pay range is optional: the listing then says pay is shared during the hiring process");
    const blockers = err.details.filter((d) => !d.field).map((d) => d.message).join(" ");
    assert.match(blockers, /square brackets/);
    assert.match(blockers, /fee or deposit/);
    assert.match(blockers, /gender/);
    const detail = must(await call("GET", `/hiring/roles/${role.id}`, { token }), 200);
    assert.equal(detail.readiness.ready, false);
    assert.equal(detail.status, "draft", "nothing changed");
});

test("a role request needs approval to become a draft; approval needs a second person", async () => {
    const boss = await k.owner();
    const rec = await k.staff("Reena", "recruiter");
    const asked = must(await call("POST", "/hiring/roles/requests", { token: rec.token, body: { title: "Data analyst", family: "ai_data", requestReason: "The analytics backlog has grown beyond what one person can handle." } }), 201, "request");
    assert.equal(asked.status, "requested");
    refused(await call("POST", `/hiring/roles/${asked.id}/transition`, { token: rec.token, body: { action: "approve_request" } }), 403, "FORBIDDEN", "requester approves");
    const approved = must(await call("POST", `/hiring/roles/${asked.id}/transition`, { token: boss.token, body: { action: "approve_request" } }), 200, "approve request");
    assert.equal(approved.status, "draft", "an approved request becomes a draft");

    // A recruiting administrator cannot approve a role they submitted themselves.
    const admin = await k.staff("Aditi", "recruiting_admin");
    const role = await k.draftRole(admin);
    const at = `/hiring/roles/${role.id}`;
    must(await call("PUT", `${at}/pay`, { token: admin.token, body: { pay: [{ country: "IN", kind: "salary", currency: "INR", min: 1500000, max: 2000000, period: "year" }] } }), 200);
    must(await call("POST", `${at}/pay/approve`, { token: boss.token }), 200, "owner approves pay");
    must(await call("POST", `${at}/transition`, { token: admin.token, body: { action: "submit" } }), 200, "submit");
    refused(await call("POST", `${at}/transition`, { token: admin.token, body: { action: "approve" } }), 403, "FORBIDDEN", "approve own submission");
    must(await call("POST", `${at}/transition`, { token: boss.token, body: { action: "approve" } }), 200, "someone else approves");
});

test("pay is public only once approved and marked public; benefits only when confirmed", async () => {
    const { token } = await k.owner();
    const role = await k.draftRole(null, { title: "Mobile engineer", benefits: ["Health insurance for you and your family"], benefitsConfirmed: false });
    const at = `/hiring/roles/${role.id}`;
    must(await call("PUT", `${at}/pay`, { token, body: { pay: [{ country: "IN", kind: "salary", currency: "INR", min: 2000000, max: 2800000, period: "year", isPublic: false }] } }), 200);
    const draftPay = must(await call("GET", at, { token }), 200).pay[0];
    assert.equal(draftPay.status, "draft", "pay waits for its own approval");
    refused(await call("POST", `${at}/transition`, { token, body: { action: "submit" } }), 409, "ROLE_NOT_READY", "unapproved pay blocks submit");
    await k.publish(role, { pay: false });
    let shown = must(await call("GET", `/careers/roles/${role.slug}`), 200);
    assert.equal(shown.pay.shown, false, "approved but not public");
    assert.equal(shown.pay.message, COMPENSATION);
    assert.deepEqual(shown.benefits, [], "unconfirmed benefits are not shown");
    assert.equal(shown.jobPosting.baseSalary, undefined, "no salary in the structured data");

    const pub = await k.openRole({ extra: { title: "Web engineer", benefits: ["Learning budget"], benefitsConfirmed: true } });
    shown = must(await call("GET", `/careers/roles/${pub.slug}`), 200);
    assert.equal(shown.pay.shown, true);
    assert.deepEqual(shown.pay.ranges.map((r) => [r.currency, r.min, r.max, r.period]), [["INR", 1800000, 2600000, "year"]]);
    assert.deepEqual(shown.benefits, ["Learning budget"]);
    assert.equal(shown.jobPosting.baseSalary.currency, "INR");
});

test("paused and closed roles say so publicly and cannot be applied to; past deadlines close", async () => {
    const { token } = await k.owner();
    const role = await k.openRole({ extra: { title: "Support specialist" } });
    const at = `/hiring/roles/${role.id}`;
    refused(await call("POST", `${at}/transition`, { token, body: { action: "pause" } }), 400, "VALIDATION_ERROR", "pause needs a reason");
    must(await call("POST", `${at}/transition`, { token, body: { action: "pause", note: "Hiring freeze until March" } }), 200, "pause");
    let shown = must(await call("GET", `/careers/roles/${role.slug}`), 200);
    assert.deepEqual([shown.status, shown.statusName, shown.canApply], ["paused", "Paused", false]);
    assert.equal((await search({ q: "support specialist" })).total, 0, "paused roles leave the search");
    const c = await k.account("Pia");
    const res = await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } });
    assert.ok(res.status >= 400, `apply to a paused role answered ${res.status}`);

    must(await call("POST", `${at}/transition`, { token, body: { action: "close", note: "Role filled internally" } }), 200, "close");
    shown = must(await call("GET", `/careers/roles/${role.slug}`), 200);
    assert.deepEqual([shown.status, shown.statusName], ["closed", "Closed"]);

    // Deadline: the daily job closes open roles whose deadline passed.
    const late = await k.openRole({ extra: { title: "Release manager" } });
    await getDb().prepare("UPDATE job_roles SET deadline = ? WHERE id = ?").run(dateIn(-2), late.id);
    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "a-long-enough-secret-for-tests";
    try {
        must(await call("GET", "/cron/roles-expire", { token: process.env.CRON_SECRET }), 200, "expiry job");
    } finally {
        if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved;
    }
    assert.equal(must(await call("GET", `/hiring/roles/${late.id}`, { token }), 200).status, "closed");
});

test("a likely duplicate needs a confirmation before approval", async () => {
    const { token } = await k.owner();
    await k.openRole({ extra: { title: "Frontend engineer, Bengaluru" } });
    const twin = await k.draftRole(null, { title: "Frontend engineer, Bengaluru" });
    const at = `/hiring/roles/${twin.id}`;
    must(await call("PUT", `${at}/pay`, { token, body: { pay: [{ country: "IN", kind: "salary", currency: "INR", min: 1500000, max: 2000000, period: "year" }] } }), 200);
    must(await call("POST", `${at}/pay/approve`, { token }), 200);
    must(await call("POST", `${at}/transition`, { token, body: { action: "submit" } }), 200, "submit");
    const err = refused(await call("POST", `${at}/transition`, { token, body: { action: "approve" } }), 409, "POSSIBLE_DUPLICATE", "approve");
    assert.match(err.message, /Frontend engineer, Bengaluru/);
    must(await call("POST", `${at}/transition`, { token, body: { action: "approve", confirmDuplicate: true } }), 200, "confirmed");
});

test("reports from three people hide a listing until a moderator decides; a suspended partner's roles disappear", async () => {
    const role = await k.openRole({ extra: { title: "Community manager" } });
    for (const first of ["Ria", "Sam", "Tej"]) {
        const who = await k.account(first);
        const receipt = must(await call("POST", `/careers/roles/${role.slug}/report`, { token: who.token, body: { reason: "fake", detail: "This looks wrong." } }), 202, "report");
        assert.equal(receipt.received, true);
    }
    refused(await call("GET", `/careers/roles/${role.slug}`), 404, "NOT_FOUND", "held listing");
    assert.equal((await search({ q: "community manager" })).total, 0);

    const boss = await k.owner();
    const p = await k.partner("Epsilon Agency");
    const pm = await k.staff("Pooja", "partner", { partnerId: p.id });
    const theirs = await k.publish(await k.draftRole(pm, { title: "Partner sales lead" }));
    must(await call("GET", `/careers/roles/${theirs.slug}`), 200, "visible while approved");
    must(await call("POST", `/hiring/partners/${p.id}/status`, { token: boss.token, body: { status: "suspended", note: "Complaints under review" } }), 200);
    refused(await call("GET", `/careers/roles/${theirs.slug}`), 404, "NOT_FOUND", "partner suspended");
});

test("public search filters, sorts and pages", async () => {
    const tag = "wombat";
    const { token } = await k.owner();
    const backend = must(await call("GET", "/hiring/teams", { token }), 200, "teams").items.find((t) => t.family === "engineering" && t.name === "Backend");
    const a = await k.openRole({ extra: { title: `${tag} designer`, family: "design_research", level: "senior", workMode: "hybrid", deadline: dateIn(10), locations: [{ country: "IN", city: "Pune", timezone: "Asia/Kolkata" }] } });
    const b = await k.openRole({ extra: { title: `${tag} engineer`, family: "engineering", level: "mid", employmentType: "contract", duration: "Six months", workMode: "remote", teamId: backend.id, deadline: dateIn(40), locations: [{ country: "WW", timezone: "UTC" }] } });
    const c = await k.openRole({ extra: { title: `${tag} analyst`, family: "ai_data", level: "entry", workMode: "onsite", deadline: dateIn(20), locations: [{ country: "GB", city: "London", timezone: "Europe/London" }] } });
    const slugs = async (query) => (await search({ q: tag, ...query })).items.map((r) => r.slug).sort();

    assert.deepEqual(await slugs({}), [a.slug, b.slug, c.slug].sort());
    assert.deepEqual(await slugs({ family: "design_research" }), [a.slug]);
    assert.deepEqual(await slugs({ level: "mid,entry" }), [b.slug, c.slug].sort());
    assert.deepEqual(await slugs({ type: "contract" }), [b.slug]);
    assert.deepEqual(await slugs({ mode: "onsite" }), [c.slug]);
    assert.deepEqual(await slugs({ team: backend.id }), [b.slug], "by team");
    assert.deepEqual(await slugs({ team: "not-a-team" }), [a.slug, b.slug, c.slug].sort(), "an unknown team is ignored");
    const overview = must(await call("GET", "/careers/overview"), 200, "overview");
    assert.ok(overview.teams.some((t) => t.id === backend.id && t.family === "engineering" && t.openRoles >= 1), "the overview lists teams with open roles");
    assert.ok(must(await call("GET", "/careers/meta"), 200, "meta").payKinds.some((p) => p.key === "salary" && p.name === "Salary"));
    for (const path of ["/careers/roles?q=wombat", "/careers/overview", `/careers/roles/${a.slug}`]) {
        assert.equal((await fetch(api.base + path)).headers.get("cache-control"), "private, max-age=60", `${path}: browsers only, never shared caches`);
    }
    assert.deepEqual(await slugs({ country: "GB" }), [b.slug, c.slug].sort(), "a worldwide role matches every country");
    assert.deepEqual(await slugs({ currency: "INR", payMin: "2000000" }), [a.slug, b.slug, c.slug].sort());
    assert.deepEqual(await slugs({ currency: "INR", payMin: "3000000" }), []);
    assert.deepEqual((await search({ q: tag, sort: "closing" })).items.map((r) => r.slug), [a.slug, c.slug, b.slug]);
    const page = await search({ q: tag, pageSize: "5", page: "1" });
    assert.deepEqual([page.total, page.pageSize, page.totalPages], [3, 5, 1]);
    assert.equal((await search({ pageSize: "500" })).pageSize, 50, "public pages are capped");
});

test("concurrent edits are refused, and live roles allow only small changes to recruiters", async () => {
    const { token } = await k.owner();
    const rec = await k.staff("Rajat", "recruiter");
    const draft = await k.draftRole(null, { title: "Payments engineer" });
    const at = `/hiring/roles/${draft.id}`;
    const v = must(await call("GET", at, { token }), 200).version;
    must(await call("PATCH", at, { token, body: { openings: 2, version: v } }), 200, "first edit");
    refused(await call("PATCH", at, { token, body: { openings: 3, version: v } }), 409, "STALE_VERSION", "edit from an old copy");

    const live = await k.publish(draft, { members: [{ memberId: rec.memberId, duty: "recruiter" }] });
    refused(await call("PATCH", at, { token: rec.token, body: { title: "Payments engineer II" } }), 409, "ROLE_LOCKED", "title of a live role");
    must(await call("PATCH", at, { token: rec.token, body: { openings: 4 } }), 200, "openings of a live role");
    const shown = must(await call("GET", `/careers/roles/${live.slug}`), 200);
    assert.equal(shown.openings, 4);
});

test("10,000 roles: public search and the staff list stay correct and fast", { timeout: 60000 }, async () => {
    const boss = await k.owner();
    const db = getDb();
    const families = ["engineering", "product", "platform", "design_research", "ai_data"];
    const total = 10000;
    const openEvery = 33; // about 300 open roles
    const now = nowIso();
    const deadline = dateIn(30);
    const rows = [];
    for (let i = 0; i < total; i += 1) {
        const open = i % openEvery === 0;
        rows.push({
            id: generateId(), ref: `SR-ZS${String(i).padStart(5, "0")}`, slug: `zebrascale-role-${i}`, title: `Zebrascale role ${i}`, title_key: `zebrascale role ${i}`,
            family_key: families[i % families.length], status: open ? "open" : i % 3 ? "draft" : "closed", published_at: open ? now : null, location: open
        });
    }
    const started = Date.now();
    await db.transaction(async (tx) => {
        const cols = "id, ref, slug, title, title_key, family_key, level, employment_type, work_mode, status, summary, deadline, owner_id, created_by, published_at, search_text, created_at, updated_at";
        for (let i = 0; i < rows.length; i += 250) {
            const batch = rows.slice(i, i + 250);
            const values = batch.map(() => "(?, ?, ?, ?, ?, ?, 'mid', 'full_time', 'remote', ?, 'A role inserted for the scale test of the careers catalogue.', ?, ?, ?, ?, ?, ?, ?)").join(", ");
            await tx.prepare(`INSERT INTO job_roles (${cols}) VALUES ${values}`).run(...batch.flatMap((r) => [r.id, r.ref, r.slug, r.title, r.title_key, r.family_key, r.status, deadline, boss.memberId, boss.memberId, r.published_at, `${r.title_key} ${r.family_key}`, now, now]));
            const placed = batch.filter((r) => r.location);
            if (placed.length) {
                await tx.prepare(`INSERT INTO job_role_locations (id, role_id, country, timezone, position) VALUES ${placed.map(() => "(?, ?, 'IN', 'Asia/Kolkata', 0)").join(", ")}`)
                    .run(...placed.flatMap((r) => [generateId(), r.id]));
            }
        }
    });
    Roles.clearPublicCache();
    const inserted = Date.now() - started;
    const openCount = rows.filter((r) => r.status === "open").length;

    const timed = async (fn) => { const t = Date.now(); const out = await fn(); return [out, Date.now() - t]; };
    const [pub, pubMs] = await timed(() => search({ q: "zebrascale", page: "3", pageSize: "20" }));
    assert.equal(pub.total, openCount);
    assert.equal(pub.items.length, 20);
    assert.ok(pub.items.every((r) => r.status === "open"), "only open roles");
    const [fam, famMs] = await timed(() => search({ q: "zebrascale", family: "product", country: "IN" }));
    assert.equal(fam.total, rows.filter((r) => r.status === "open" && r.family_key === "product").length);
    const [staffList, staffMs] = await timed(async () => must(await call("GET", "/hiring/roles?q=zebrascale&pageSize=50&page=20", { token: boss.token }), 200));
    assert.equal(staffList.total, total);
    assert.equal(staffList.byStatus.open, openCount);
    const [overview, overviewMs] = await timed(async () => must(await call("GET", "/careers/overview"), 200));
    assert.ok(overview.openRoles >= openCount);
    for (const [name, ms] of [["public search", pubMs], ["filtered search", famMs], ["staff list", staffMs], ["overview", overviewMs]]) {
        assert.ok(ms < 1000, `${name} took ${ms} ms`);
    }
    console.log(`scale: inserted ${total} roles in ${inserted} ms; public ${pubMs} ms, filtered ${famMs} ms, staff ${staffMs} ms, overview ${overviewMs} ms`);
});
