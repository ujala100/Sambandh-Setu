/**
 * Starting the hiring team and publishing a hiring list: the setup key makes a careers account the
 * first hiring owner, and that owner imports roles without a pay range, which go live through the
 * normal submit, approve and publish steps and say that pay is shared during the hiring process.
 */
process.env.EMAIL_PROVIDER = "";
process.env.ADMIN_API_KEY = "setup-key-for-tests-0123456789abcdef";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start, PW } = require("./helpers");
const { getDb } = require("../db");
const { must, refused, dateIn } = require("./careers-support");

let api;
before(async () => { api = await start(); });
after(async () => { await api.stop(); });

const KEY = { "x-admin-key": process.env.ADMIN_API_KEY };
const withKey = async (method, path, body) => {
    const res = await fetch(api.base + path, { method, headers: { "content-type": "application/json", ...KEY }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
};
const COMPENSATION = "Compensation shared during the hiring process";

const careersAccount = async (email, name) => {
    must(await api.call("POST", "/careers/auth/register", { body: { name, email, password: PW } }), 202, "register");
    return must(await api.call("POST", "/careers/auth/login", { body: { email, password: PW } }), 200, "sign in");
};

const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csvOf = (rows) => [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).map(csvCell).join(","))].join("\n");

test("the setup key makes a careers account the first hiring owner, once, and it is audited", async () => {
    const session = await careersAccount("hiring.team@example.com", "Hiring Team");
    refused(await api.call("GET", "/hiring/me", { token: session.token }), 404, "NOT_FOUND", "not on the team yet");

    const noKey = await api.call("POST", "/admin/hiring/owner", { body: { email: "hiring.team@example.com", note: "first owner" } });
    assert.equal(noKey.status, 404, "invisible without the key");
    assert.equal((await withKey("POST", "/admin/hiring/owner", { email: "nobody@example.com", note: "first owner" })).status, 404);
    assert.equal((await withKey("POST", "/admin/hiring/owner", { email: "hiring.team@example.com" })).status, 400, "a note is required");

    const made = await withKey("POST", "/admin/hiring/owner", { email: "hiring.team@example.com", note: "Owner instruction: start the hiring team" });
    assert.equal(made.status, 201);
    assert.equal(made.body.data.created, true);
    const again = await withKey("POST", "/admin/hiring/owner", { email: "hiring.team@example.com", note: "again" });
    assert.equal(again.status, 200);
    assert.equal(again.body.data.created, false);

    const me = must(await api.call("GET", "/hiring/me", { token: session.token }), 200, "hiring me");
    assert.equal(me.actor.role, "owner");
    const db = getDb();
    assert.ok(await db.prepare("SELECT 1 AS x FROM hiring_audit WHERE action = 'team.owner_by_setup_key' AND actor_kind = 'system'").get());
    assert.ok(await db.prepare("SELECT 1 AS x FROM admin_audit WHERE action = 'hiring_owner'").get());
});

test("roles imported without pay go live through submit, approve and publish, in the organisation's own departments", async () => {
    const session = await careersAccount("owner.two@example.com", "Owner Two");
    assert.equal((await withKey("POST", "/admin/hiring/owner", { email: "owner.two@example.com", note: "second test owner" })).status, 201);
    const token = session.token;

    const base = {
        level: "manager", employment_type: "full_time", work_mode: "onsite", locations: "IN::", region: "South Asia",
        responsibilities: "Run the site's daily operations | Keep maintenance records ready for audit | Work with vendors to agreed service levels",
        requirements: "Experience running facilities in an Indian city | Clear written English", deadline: dateIn(90), contact_email: "careers@example.com"
    };
    const rows = [
        { ...base, external_id: "fac-1", title: "Facilities Operations Manager", family: "facilities", team: "Facilities Operations", summary: "Runs day-to-day operations across the company's offices and keeps maintenance, safety and vendor work on schedule." },
        { ...base, external_id: "esg-1", title: "Accessibility Programme Lead", family: "sustainability", team: "Accessibility", level: "lead", work_mode: "hybrid", summary: "Leads the accessibility programme, so the app and website work for members who use assistive technology." }
    ];
    const preview = must(await api.call("POST", "/hiring/imports", { token, body: { csv: csvOf(rows), filename: "list.csv" } }), 201, "preview");
    const applied = must(await api.call("POST", `/hiring/imports/${preview.importId}/apply`, { token, body: {} }), 200, "apply");
    assert.equal(applied.counts.created, 2, JSON.stringify(preview.rows).slice(0, 600));

    const list = must(await api.call("GET", "/hiring/roles?status=draft", { token }), 200, "drafts");
    const ids = list.items.filter((r) => ["fac-1", "esg-1"].includes(r.externalId) || /Facilities Operations Manager|Accessibility Programme Lead/.test(r.title)).map((r) => r.id);
    assert.equal(ids.length, 2);

    const note = "Approved for publication on the platform owner's instruction";
    for (const action of ["submit", "approve", "publish"]) {
        const p = must(await api.call("POST", "/hiring/bulk/preview", { token, body: { roleIds: ids, action, note } }), 200, `${action} preview`);
        assert.equal(p.eligible.length, 2, `${action}: ${JSON.stringify(p.skipped)}`);
        const done = must(await api.call("POST", "/hiring/bulk/apply", { token, body: { token: p.token, action, note, roleIds: p.eligible.map((r) => r.id) } }), 200, `${action} apply`);
        assert.equal(done.counts.changed, 2);
    }

    const found = must(await api.call("GET", `/careers/roles?${new URLSearchParams({ q: "accessibility programme" })}`), 200, "public search");
    assert.equal(found.total, 1);
    const detail = must(await api.call("GET", `/careers/roles/${found.items[0].slug}`), 200, "public role");
    assert.ok(JSON.stringify(detail).includes(COMPENSATION), "pay is shared during the hiring process");
    assert.equal(detail.jobPosting?.baseSalary, undefined, "no invented salary in structured data");
    const overview = must(await api.call("GET", "/careers/overview"), 200, "overview");
    assert.match(JSON.stringify(overview), /Sustainability, ESG and social impact/);
    assert.match(JSON.stringify(overview), /Facilities, infrastructure and administration/);
});
