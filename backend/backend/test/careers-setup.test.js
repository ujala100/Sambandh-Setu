/**
 * Starting the hiring team and publishing a hiring list: the setup key makes a careers account the
 * first hiring owner, and that owner imports roles that go live through the normal submit, approve and
 * publish steps. Pay is shown only once a range is approved; a role without one says compensation is
 * shared during the hiring process, and a role with an unapproved range cannot be submitted.
 */
process.env.EMAIL_PROVIDER = "";
process.env.ADMIN_API_KEY = require("crypto").randomBytes(24).toString("hex");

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
const csvOf = (rows) => {
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    return [keys.join(","), ...rows.map((r) => keys.map((k) => csvCell(r[k] ?? "")).join(","))].join("\n");
};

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

test("roles from the hiring list go live with or without pay; an entered range must be approved first; withdrawn families are refused", async () => {
    const session = await careersAccount("owner.two@example.com", "Owner Two");
    assert.equal((await withKey("POST", "/admin/hiring/owner", { email: "owner.two@example.com", note: "second test owner" })).status, 201);
    const token = session.token;

    const base = {
        level: "mid", employment_type: "full_time", work_mode: "hybrid", locations: "IN:Bengaluru:Karnataka", region: "South Asia",
        requirements: "Professional experience in this kind of work | Clear written English", deadline: dateIn(90), contact_email: "careers@example.com"
    };
    const pay = { pay_country: "IN", pay_kind: "salary", pay_currency: "INR", pay_min: "1800000", pay_max: "2600000", pay_period: "year", pay_public: "yes" };
    const rows = [
        {
            ...base, ...pay, external_id: "eng-1", title: "Full-stack Engineer", family: "full_stack", team: "Member experience",
            summary: "Builds features end to end across the Expo app, the web app and the Node.js API, with tests and careful releases.",
            responsibilities: "Build features in TypeScript | Write tests and keep releases safe | Review code with the team"
        },
        {
            ...base, ...pay, external_id: "ts-1", title: "Trust and Safety Specialist", family: "trust_safety", team: "Safety operations",
            summary: "Reviews reports from members, applies the community rules fairly and makes sure people at risk get help quickly.",
            responsibilities: "Review reports against the community rules | Escalate urgent safety cases | Improve the guidance reviewers use"
        },
        {
            ...base, external_id: "ts-2", title: "Fraud and Scam Analyst", family: "fraud_prevention", team: "Romance scam prevention",
            summary: "Finds scam patterns in reports and account signals, and works with engineers on the protections that stop them early.",
            responsibilities: "Investigate scam reports | Spot patterns across accounts | Work with engineers on protections"
        }
    ];
    const preview = must(await api.call("POST", "/hiring/imports", { token, body: { csv: csvOf(rows), filename: "list.csv" } }), 201, "preview");
    const noPay = preview.rows.find((r) => r.title === "Fraud and Scam Analyst");
    assert.match(noPay.messages.join(" "), /compensation is shared during the hiring process/i, "the recruiter is told the listing will have no pay");
    const applied = must(await api.call("POST", `/hiring/imports/${preview.importId}/apply`, { token, body: {} }), 200, "apply");
    assert.equal(applied.counts.created, 3, JSON.stringify(preview.rows).slice(0, 600));

    const list = must(await api.call("GET", "/hiring/roles?status=draft", { token }), 200, "drafts");
    const byTitle = Object.fromEntries(list.items.map((r) => [r.title, r.id]));
    const paid = [byTitle["Full-stack Engineer"], byTitle["Trust and Safety Specialist"]];
    const unpaid = byTitle["Fraud and Scam Analyst"];
    assert.ok(paid.every(Boolean) && unpaid);

    const note = "Approved for publication on the platform owner's instruction";
    const waiting = must(await api.call("POST", "/hiring/bulk/preview", { token, body: { roleIds: [...paid, unpaid], action: "submit", note } }), 200, "submit before pay approval");
    assert.deepEqual(waiting.eligible.map((r) => r.id), [unpaid], "only the role without a range can go ahead");
    for (const s of waiting.skipped) assert.match(s.reason, /waiting for approval/i, "an entered range waits for approval");
    for (const id of paid) must(await api.call("POST", `/hiring/roles/${id}/pay/approve`, { token }), 200, "approve pay");

    for (const action of ["submit", "approve", "publish"]) {
        const p = must(await api.call("POST", "/hiring/bulk/preview", { token, body: { roleIds: [...paid, unpaid], action, note } }), 200, `${action} preview`);
        assert.equal(p.eligible.length, 3, `${action}: ${JSON.stringify(p.skipped)}`);
        const done = must(await api.call("POST", "/hiring/bulk/apply", { token, body: { token: p.token, action, note, roleIds: p.eligible.map((r) => r.id) } }), 200, `${action} apply`);
        assert.equal(done.counts.changed, 3);
    }

    const found = must(await api.call("GET", `/careers/roles?${new URLSearchParams({ q: "trust and safety specialist" })}`), 200, "public search");
    assert.equal(found.total, 1);
    const detail = must(await api.call("GET", `/careers/roles/${found.items[0].slug}`), 200, "public role");
    assert.equal(detail.jobPosting?.baseSalary?.currency, "INR", "the approved range is in the structured data");
    assert.equal(detail.jobPosting.baseSalary.value.minValue, 1800000);
    assert.ok(!JSON.stringify(detail).includes(COMPENSATION));
    const scam = must(await api.call("GET", `/careers/roles?${new URLSearchParams({ q: "fraud and scam analyst" })}`), 200, "public search, no pay");
    assert.equal(scam.total, 1, "a role without a pay range is published");
    const plain = must(await api.call("GET", `/careers/roles/${scam.items[0].slug}`), 200, "public role without pay");
    assert.ok(JSON.stringify(plain).includes(COMPENSATION), "it says compensation is shared during the hiring process");
    assert.equal(plain.jobPosting?.baseSalary, undefined, "and the structured data has no salary");
    assert.equal(plain.pay.shown, false);
    assert.deepEqual([plain.family?.name, plain.team], ["Fraud Prevention", "Romance scam prevention"], "it is listed under its department and team");

    const withdrawn = must(await api.call("POST", "/hiring/imports", { token, body: { csv: csvOf([{ ...base, ...pay, title: "ESG Reporting Lead", family: "sustainability", summary: rows[0].summary, responsibilities: rows[0].responsibilities }]), filename: "old.csv" } }), 201, "withdrawn family preview");
    assert.equal(withdrawn.rows[0].status, "error");
    assert.match(withdrawn.rows[0].messages.join(" "), /not a role family/);
    const overview = JSON.stringify(must(await api.call("GET", "/careers/overview"), 200, "overview"));
    assert.ok(!/Sustainability, ESG|Facilities, infrastructure/.test(overview), "withdrawn families are not offered");
    const teams = JSON.stringify(must(await api.call("GET", "/hiring/meta", { token }), 200, "meta"));
    assert.ok(!/ESG Strategy|Corporate Real Estate/.test(teams), "nor their teams");
});
