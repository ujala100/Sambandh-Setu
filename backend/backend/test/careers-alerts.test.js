/**
 * Job alerts and the talent community (services/hiring/alerts.js and talent.js, routes/careers.js and
 * routes/hiring.js): saving searches and counting new roles, the daily email and the link that stops
 * it, joining and leaving the talent community, who on the hiring team can see it, and both in the
 * candidate's data copy, in erasure and in retention.
 *
 * No email provider is configured, except inside withEmail, where messages are printed to the log.
 */
process.env.EMAIL_PROVIDER = "";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");
const { getDb } = require("../db");
const Jobs = require("../services/hiring/jobs");
const Features = require("../services/features");
const { kit, must, refused, DAY } = require("./careers-support");

let api;
let k;
before(async () => { api = await start(); k = kit(api); });
after(async () => { await api.stop(); });

const call = (...args) => api.call(...args);
const alertsOf = async (c) => must(await call("GET", "/careers/me/alerts", { token: c.token }), 200, "alerts");
const addAlert = (c, body) => call("POST", "/careers/me/alerts", { token: c.token, body });
const candidateOf = (c) => getDb().prepare("SELECT * FROM candidates WHERE account_id = ?").get(c.accountId);
const notice = async () => must(await call("GET", "/careers/privacy-notice"), 200, "privacy notice").version;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const settings = async (body) => must(await call("PUT", "/hiring/settings", { token: (await k.owner()).token, body }), 200, "settings");
/** A careers account whose address is confirmed, as after the emailed code. */
const confirmed = async (first) => {
    const c = await k.account(first);
    await getDb().prepare("UPDATE careers_accounts SET email_verified = 1, last_active_at = ? WHERE id = ?").run(new Date().toISOString(), c.accountId);
    return c;
};

/** Runs `fn` with an email provider that prints messages to the log, and the site's public address. Returns what was printed. */
const withEmail = async (fn) => {
    const saved = { provider: process.env.EMAIL_PROVIDER, url: process.env.APP_URL };
    const printed = [];
    const info = console.info;
    process.env.EMAIL_PROVIDER = "console";
    process.env.APP_URL = "https://www.sambandh.online";
    console.info = (...args) => { printed.push(args.join(" ")); };
    try {
        await fn(printed);
    } finally {
        console.info = info;
        for (const [key, value] of [["EMAIL_PROVIDER", saved.provider], ["APP_URL", saved.url]]) {
            if (value === undefined) delete process.env[key]; else process.env[key] = value;
        }
    }
    return printed;
};

test("a saved search counts the roles published after it, for its owner only", async () => {
    const asha = await k.account("Asha");
    refused(await addAlert(asha, { filters: { family: "nope" } }), 400, null, "an unknown department");
    refused(await addAlert(asha, { filters: { currency: "INR" } }), 400, null, "pay without an amount");
    refused(await addAlert(asha, { filters: { country: "WW" } }), 400, null, "worldwide is not a country to search");
    refused(await addAlert(asha, { filters: { colour: "blue" } }), 400, null, "an unknown filter");
    refused(await addAlert(asha, { filters: { family: "engineering" }, name: "x" }), 400, null, "a one-letter name");

    const made = must(await addAlert(asha, { filters: { family: "engineering", level: "mid" } }), 201, "save a search");
    assert.equal(made.items.length, 1);
    const alert = made.items[0];
    assert.equal(alert.id, made.created);
    assert.equal(alert.name, "Product Engineering · Mid level", "named after the search when no name is given");
    assert.equal(alert.search, "Product Engineering · Mid level");
    assert.deepEqual([alert.email, alert.newRoles, made.max, made.email], [true, 0, 10, "not_offered"]);
    const again = must(await addAlert(asha, { filters: { level: "mid", family: "engineering" } }), 200, "the same search again");
    assert.equal(again.existing, alert.id);
    assert.equal(again.items.length, 1, "not saved twice");

    // A matching role is published after the alert; one at another level is not counted.
    const role = await k.openRole();
    await k.openRole({ extra: { level: "senior" } });
    let mine = (await alertsOf(asha)).items[0];
    assert.equal(mine.newRoles, 1);
    assert.deepEqual(mine.latest.map((r) => r.slug), [role.slug]);
    assert.ok(!("applications" in mine.latest[0]) && mine.latest[0].title, "public role cards only");

    mine = must(await call("POST", `/careers/me/alerts/${alert.id}/seen`, { token: asha.token }), 200, "seen").items[0];
    assert.equal(mine.newRoles, 0, "seen roles stop counting as new");

    mine = must(await call("PATCH", `/careers/me/alerts/${alert.id}`, { token: asha.token, body: { name: "Engineering, mid level", email: false } }), 200, "rename").items[0];
    assert.deepEqual([mine.name, mine.email], ["Engineering, mid level", false]);
    refused(await call("PATCH", `/careers/me/alerts/${alert.id}`, { token: asha.token, body: { email: "no" } }), 400, null, "email must be true or false");
    mine = must(await call("PATCH", `/careers/me/alerts/${alert.id}`, { token: asha.token, body: { filters: { family: "engineering", level: "senior" } } }), 200, "a new search").items[0];
    assert.deepEqual([mine.filters, mine.newRoles], [{ family: "engineering", level: "senior" }, 0], "a new search counts from now");

    // Another candidate sees and changes none of it.
    const bina = await k.account("Bina");
    assert.equal((await alertsOf(bina)).items.length, 0);
    refused(await call("PATCH", `/careers/me/alerts/${alert.id}`, { token: bina.token, body: { name: "Mine now" } }), 404, null, "someone else's alert");
    refused(await call("DELETE", `/careers/me/alerts/${alert.id}`, { token: bina.token }), 404, null, "delete someone else's alert");
    refused(await call("GET", "/careers/me/alerts"), 401, null, "signed out");

    // Up to ten.
    for (let i = 0; i < 9; i += 1) must(await addAlert(asha, { filters: { q: `word${i}` } }), 201, `alert ${i + 2}`);
    refused(await addAlert(asha, { filters: { q: "eleventh" } }), 409, "TOO_MANY_ALERTS", "an eleventh alert");
    refused(await call("PATCH", `/careers/me/alerts/${alert.id}`, { token: asha.token, body: { filters: { q: "word3" } } }), 409, "ALERT_EXISTS", "a search another alert has");
    const left = must(await call("DELETE", `/careers/me/alerts/${alert.id}`, { token: asha.token }), 200, "delete");
    assert.equal(left.items.length, 9);
    assert.ok(!left.items.some((a) => a.id === alert.id));
});

test("alert emails go out at most once a day, only when switched on, and their link stops them", async () => {
    const owner = await k.owner();
    const chitra = await confirmed("Chitra");
    const dev = await k.account("Dev");
    const esha = await confirmed("Esha");
    const filters = { q: "zephyr" };
    const id = must(await addAlert(chitra, { filters }), 201, "Chitra's alert").created;
    must(await addAlert(dev, { filters }), 201, "Dev's alert");
    must(await addAlert(esha, { filters }), 201, "Esha's alert");
    must(await call("PATCH", "/careers/me", { token: esha.token, body: { communicationPreferences: { email: false } } }), 200, "Esha turns email off");
    const role = await k.openRole({ extra: { title: "Backend engineer Zephyr" } });

    // Off until a person switches it on, and nothing to send with without email delivery.
    assert.equal((await alertsOf(chitra)).email, "not_offered");
    assert.equal((await Jobs.run("job-alerts")).skipped, "off");
    await settings({ alertEmails: true });
    try {
        assert.equal((await Jobs.run("job-alerts")).skipped, "unavailable");
        assert.equal((await alertsOf(chitra)).email, "not_offered");

        const printed = await withEmail(async () => {
            assert.equal((await alertsOf(chitra)).email, "on");
            assert.equal((await alertsOf(dev)).email, "unconfirmed");
            assert.equal((await alertsOf(esha)).email, "turned_off");
            await Features.update("careers", { enabled: false }, owner.userId);
            try {
                assert.equal((await Jobs.run("job-alerts")).skipped, "paused", "no emails while careers is paused");
            } finally {
                await Features.update("careers", { enabled: true }, owner.userId);
            }
            const run = await Jobs.run("job-alerts");
            assert.deepEqual([run.emails, run.failed, run.more], [1, 0, false], "only Chitra: Dev's address is not confirmed, Esha turned email off");
            assert.equal((await Jobs.run("job-alerts")).emails, 0, "not twice in a day");
        });
        const mail = printed.find((line) => line.includes("[email:console]"));
        assert.ok(mail.includes(`to=${chitra.email}`) && mail.includes('subject="A new role matches your job alert"'));
        assert.ok(mail.includes(`https://www.sambandh.online/careers/roles/${role.slug}`), "links to the role page");
        assert.ok(mail.includes("https://www.sambandh.online/careers/jobs?q=zephyr"), "links to the saved search");
        assert.ok(mail.includes("https://www.sambandh.online/careers/me/alerts"), "links to the alerts in the account");
        const stop = new URL(/Stop emails for this alert: (\S+)/.exec(mail)[1]);
        assert.equal(stop.pathname, `/careers/alerts/${id}/stop`);
        const token = stop.searchParams.get("t");
        const row = await getDb().prepare("SELECT emailed_at, since_at, seen_at FROM job_alerts WHERE id = ?").get(id);
        assert.ok(row.emailed_at && row.since_at === row.emailed_at, "the next email starts after this one");
        assert.equal((await alertsOf(chitra)).items[0].newRoles, 1, "the account still shows the role as new until Chitra looks");

        // The link: GET only says which alert (mail scanners open links), POST stops it.
        refused(await call("GET", `/careers/alerts/${id}/stop?t=wrong`), 404, null, "a wrong token");
        refused(await call("GET", `/careers/alerts/${"0".repeat(24)}/stop?t=${token}`), 404, null, "another alert's token");
        assert.deepEqual(must(await call("GET", `/careers/alerts/${id}/stop?t=${token}`), 200, "what the link is about"), { name: "“zephyr”", email: true });
        assert.equal((await alertsOf(chitra)).items[0].email, true, "opening the link changes nothing");
        refused(await call("POST", `/careers/alerts/${id}/stop`, { body: { token: "wrong" } }), 404, null, "stop with a wrong token");
        assert.equal(must(await call("POST", `/careers/alerts/${id}/stop`, { body: { token } }), 200, "stop").stopped, true);
        assert.equal((await alertsOf(chitra)).items[0].email, false);

        // Accounts nobody signed in to for a year get no more alert emails.
        await getDb().prepare("UPDATE job_alerts SET email = 1, emailed_at = NULL, since_at = ? WHERE id = ?").run(ago(30), id);
        await getDb().prepare("UPDATE careers_accounts SET last_active_at = ? WHERE id = ?").run(ago(400), chitra.accountId);
        const quiet = await withEmail(async () => { assert.equal((await Jobs.run("job-alerts")).emails, 0); });
        assert.ok(!quiet.some((line) => line.includes("[email:console]")));
        assert.ok(owner.token);
    } finally {
        await settings({ alertEmails: false });
    }
});

test("the talent community: joining, who on the hiring team sees it, leaving and retention", async () => {
    const { token } = await k.owner();
    const version = await notice();
    const farah = await k.account("Farah");
    const gita = await k.account("Gita");
    const join = (c, body) => call("PUT", "/careers/me/talent", { token: c.token, body: { consent: true, noticeVersion: version, ...body } });

    assert.equal(must(await call("GET", "/careers/me/talent", { token: farah.token }), 200).member, false);
    refused(await join(farah, { families: ["engineering"], consent: false }), 400, null, "without reading the notice");
    refused(await join(farah, { families: ["engineering"], noticeVersion: "2001-01-01" }), 409, "NOTICE_CHANGED", "an old notice");
    refused(await join(farah, { families: [] }), 400, null, "no department");
    refused(await join(farah, { families: ["engineering", "nope"] }), 400, null, "an unknown department");
    refused(await join(farah, { families: ["engineering"], cvLink: "http://example.com/cv" }), 400, null, "a CV link without https");
    const joined = must(await join(farah, {
        families: ["engineering", "platform"], levels: ["mid", "senior"], modes: ["remote"], countries: ["IN"],
        note: "Backend systems at scale", cvLink: "https://drive.google.com/file/d/abc123/view"
    }), 200, "join");
    assert.equal(joined.member, true);
    assert.deepEqual(joined.interests.families.map((f) => f.key), ["engineering", "platform"]);
    assert.equal(joined.interests.families[0].name, "Product Engineering");
    assert.equal(joined.interests.note, "Backend systems at scale");
    assert.ok(Math.abs(Date.parse(joined.until) - Date.parse(joined.joinedAt) - 365 * DAY) < 2 * DAY, "for twelve months");
    must(await join(gita, { families: ["design_research"], modes: ["hybrid"] }), 200, "Gita joins");

    // Owners and recruiters see it; hiring managers and hiring partners do not.
    const list = (query = "", who = token) => call("GET", `/hiring/talent${query}`, { token: who });
    let page = must(await list(), 200, "talent community");
    assert.equal(page.total, 2);
    const row = page.items.find((p) => p.name === farah.name);
    assert.deepEqual([row.email, row.hasCvLink, row.cvService, row.applications], [farah.email, true, "Google Drive", 0]);
    assert.ok(!("cvLink" in row), "the CV link itself is opened one at a time, logged");
    assert.deepEqual((await list("?family=engineering")).data.items.map((p) => p.name), [farah.name]);
    assert.deepEqual((await list("?level=senior")).data.items.map((p) => p.name), [farah.name]);
    assert.deepEqual((await list("?mode=hybrid")).data.items.map((p) => p.name), [gita.name]);
    assert.deepEqual((await list("?country=IN")).data.items.map((p) => p.name), [farah.name]);
    assert.deepEqual((await list("?q=scale")).data.items.map((p) => p.name), [farah.name], "words in the note");
    assert.deepEqual((await list(`?q=${encodeURIComponent(gita.first)}`)).data.items.map((p) => p.name), [gita.name], "words in the name");
    assert.equal((await list("?q=families")).data.total, 0, "the stored field names are not searched");
    refused(await list("?family=nope"), 400, null, "an unknown department");
    const link = must(await call("GET", `/hiring/talent/${row.candidateId}/cv-link`, { token }), 200, "open the CV link");
    assert.deepEqual(link, { url: "https://drive.google.com/file/d/abc123/view", service: "Google Drive" });
    const logged = (await getDb().prepare("SELECT action FROM hiring_audit WHERE action LIKE 'talent.%'").all()).map((r) => r.action);
    assert.ok(logged.includes("talent.view") && logged.includes("talent.cv_link") && logged.includes("talent.join"));

    const recruiter = await k.staff("Hari", "recruiter");
    assert.equal(must(await list("", recruiter.token), 200, "a recruiter").total, 2);
    const manager = await k.staff("Indu", "hiring_manager");
    refused(await list("", manager.token), 403, null, "a hiring manager");
    const agency = await k.partner("Agency");
    const partnerMember = await k.staff("Jaya", "partner", { partnerId: agency.id });
    refused(await list("", partnerMember.token), 403, null, "a hiring partner");
    refused(await call("GET", `/hiring/talent/${row.candidateId}/cv-link`, { token: partnerMember.token }), 403, null, "a hiring partner opening a CV link");

    // A restriction hides the person, and stops them joining again until it is lifted.
    const gitaId = (await candidateOf(gita)).id;
    await getDb().prepare("UPDATE candidates SET restricted_at = ? WHERE id = ?").run(new Date().toISOString(), gitaId);
    assert.equal((await list()).data.total, 1);
    refused(await join(gita, { families: ["design_research"] }), 409, "RESTRICTED", "join while restricted");
    await getDb().prepare("UPDATE candidates SET restricted_at = NULL WHERE id = ?").run(gitaId);

    // Leaving deletes the interests at once, and is recorded with the consent.
    const left = must(await call("DELETE", "/careers/me/talent", { token: farah.token }), 200, "leave");
    assert.deepEqual([left.member, left.interests], [false, null]);
    assert.equal((await candidateOf(farah)).talent_interests, "{}");
    const consents = (await getDb().prepare("SELECT granted FROM candidate_consents WHERE candidate_id = ? AND kind = 'talent_community' ORDER BY created_at, id").all((await candidateOf(farah)).id)).map((c) => Number(c.granted));
    assert.deepEqual(consents, [1, 0]);
    refused(await call("GET", `/hiring/talent/${row.candidateId}/cv-link`, { token }), 404, null, "after leaving");
    assert.deepEqual((await list()).data.items.map((p) => p.name), [gita.name]);

    // Twelve months on, retention removes it.
    await getDb().prepare("UPDATE candidates SET talent_until = ? WHERE id = ?").run(ago(1), gitaId);
    assert.equal((await list()).data.total, 0, "not listed once it has run out");
    const run = must(await call("POST", "/hiring/privacy/retention/run", { token }), 200, "retention");
    assert.equal(run.talent, 1);
    const after = await candidateOf(gita);
    assert.deepEqual([after.talent_joined_at, after.talent_until, after.talent_interests], [null, null, "{}"]);
});

test("the data copy holds alerts and talent details, and deleting the data removes both", async () => {
    const version = await notice();
    const hema = await k.account("Hema");
    must(await addAlert(hema, { filters: { family: "engineering", mode: "remote" }, name: "Remote engineering" }), 201, "alert");
    must(await call("PUT", "/careers/me/talent", { token: hema.token, body: { families: ["engineering"], consent: true, noticeVersion: version } }), 200, "join");
    const copy = must(await call("GET", "/careers/me/export", { token: hema.token }), 200, "export");
    assert.deepEqual(copy.jobAlerts.map((a) => [a.name, a.search, a.email]), [["Remote engineering", "Product Engineering · Remote", true]]);
    assert.equal(copy.talentCommunity.member, true);
    assert.deepEqual(copy.talentCommunity.interests.families.map((f) => f.key), ["engineering"]);
    assert.ok(copy.consents.some((c) => c.what.startsWith("Talent community") && c.noticeVersion === version && c.given));

    const candidateId = (await candidateOf(hema)).id;
    const gone = must(await call("POST", "/careers/me/privacy-requests", { token: hema.token, body: { kind: "delete" } }), 201, "delete my data");
    assert.equal(gone.erased, true);
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM job_alerts WHERE candidate_id = ?").get(candidateId)).n), 0, "alerts deleted");
    const erased = await getDb().prepare("SELECT talent_interests, talent_joined_at FROM candidates WHERE id = ?").get(candidateId);
    assert.deepEqual([erased.talent_interests, erased.talent_joined_at], ["{}", null], "talent details deleted");
});
