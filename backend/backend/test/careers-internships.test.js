/**
 * The HR internship programme (services/hiring/internships.js): 17 specialisations, each opened as one
 * listing with 8 seats; every template passes the publication checks once a person adds the place,
 * deadline and contact; a published internship shows its terms and its 8 seats.
 */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");
const { kit, must, dateIn } = require("./careers-support");
const { HR_INTERNSHIPS, SEATS_PER_INTERNSHIP } = require("../services/hiring/internships");

let api;
let k;
before(async () => { api = await start(); k = kit(api); });
after(async () => { await api.stop(); });

const call = (...args) => api.call(...args);

test("there are 17 distinct HR internship specialisations, each an internship template", async () => {
    assert.equal(HR_INTERNSHIPS.length, 17);
    assert.equal(new Set(HR_INTERNSHIPS.map((t) => t.name)).size, 17);
    assert.equal(SEATS_PER_INTERNSHIP, 8);
    const { token } = await k.owner();
    const templates = must(await call("GET", "/hiring/role-templates", { token }), 200, "templates").items;
    for (const t of HR_INTERNSHIPS) {
        const found = templates.filter((x) => x.name === t.name);
        assert.equal(found.length, 1, `${t.name} is offered once`);
        assert.equal(found[0].level, "intern");
    }
});

test("every internship template becomes a ready listing with 8 seats, and one publishes with its terms", async () => {
    const { token } = await k.owner();
    const templates = must(await call("GET", "/hiring/role-templates", { token }), 200, "templates").items;
    const made = [];
    for (const t of HR_INTERNSHIPS) {
        const tpl = templates.find((x) => x.name === t.name);
        const role = must(await call("POST", "/hiring/roles", { token, body: {
            templateId: tpl.id, workMode: "remote", openings: SEATS_PER_INTERNSHIP, cvRequired: false, deadline: dateIn(90),
            contactEmail: "careers.internships@example.com", locations: [{ country: "IN", timezone: "Asia/Kolkata", details: "Remote within India" }]
        } }), 201, `create ${t.name}`);
        assert.equal(role.employmentType, "internship", t.name);
        assert.equal(role.level, "intern", t.name);
        assert.equal(role.openings, 8, t.name);
        assert.equal(role.cvRequired, false, t.name);
        assert.match(role.duration, /3 to 6 months/, t.name);
        assert.match(role.hours, /40 hours a week, including training/, t.name);
        assert.match(role.summary, /named mentor/, t.name);
        assert.match(role.summary, /never pay/, t.name);
        assert.equal(role.questions.length, 3, t.name);
        assert.equal(role.criteria.length, 3, t.name);
        assert.ok(role.team && role.team.name, `${t.name} has a team`);
        assert.deepEqual(role.readiness.blockers, [], `${t.name} blockers`);
        assert.deepEqual(role.readiness.missing, [], `${t.name} missing`);
        assert.equal(role.readiness.ready, true, t.name);
        assert.deepEqual(role.seats, { total: 8, filled: 0, reserved: 0, available: 8, waitlisted: 0 }, t.name);
        made.push(role);
    }
    const first = made[0];
    for (const action of ["submit", "approve", "publish"]) must(await call("POST", `/hiring/roles/${first.id}/transition`, { token, body: { action } }), 200, action);
    const page = must(await call("GET", `/careers/roles/${first.slug}`), 200, "public role");
    assert.equal(page.title, HR_INTERNSHIPS[0].name);
    assert.equal(page.employmentType, "internship");
    assert.match(page.summary, /completion letter/);
    assert.equal(page.contactEmail, "careers.internships@example.com");
    assert.equal(must(await call("GET", `/hiring/roles/${first.id}`, { token }), 200, "role").seats.total, 8);
});
