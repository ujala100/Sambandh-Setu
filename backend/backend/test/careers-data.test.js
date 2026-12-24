/**
 * Hiring data in bulk and over time (services/hiring/imports.js, csv.js, privacy.js and jobs.js):
 * CSV imports that only ever create drafts, role and application exports, signed bulk changes, the
 * audit export, staff handling of privacy requests, restriction, retention and the cron jobs.
 */
process.env.EMAIL_PROVIDER = "";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");
const { getDb } = require("../db");
const { toCsv, parseCsv } = require("../services/hiring/csv");
const { kit, must, refused, dateIn } = require("./careers-support");

let api;
let k;
before(async () => { api = await start(); k = kit(api); });
after(async () => { await api.stop(); });

const call = (...args) => api.call(...args);
const tag = Date.now().toString(36);

/** A file response (CSV) as text, with its headers. */
const raw = async (method, path, { token, body } = {}) => {
    const res = await fetch(api.base + path, {
        method,
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    const bytes = Buffer.from(await res.arrayBuffer());
    const text = bytes.toString("utf8");
    let json = null;
    try { json = JSON.parse(text); } catch { /* CSV */ }
    return { status: res.status, bytes, text, json, type: res.headers.get("content-type") || "", disposition: res.headers.get("content-disposition") || "" };
};
/** CSV text as objects keyed by heading (formula guards removed, as on import). */
const rowsOf = (text) => {
    const { headers, rows } = parseCsv(text);
    return rows.map((r) => Object.fromEntries(headers.map((h, i) => [h, r.cells[i] ?? ""])));
};
const auditCount = async (action) => Number((await getDb().prepare("SELECT COUNT(*) AS n FROM hiring_audit WHERE action = ?").get(action)).n);

const ROW = {
    external_id: "", title: "", family: "engineering", team: "Backend", level: "mid", employment_type: "full_time", work_mode: "hybrid",
    locations: "IN:Pune:Maharashtra", region: "South Asia", language: "en",
    summary: "Build and run the data services behind Sambandh Setu, with care for reliability and the privacy of members.",
    responsibilities: "Design data pipelines | Review code with the team | Improve monitoring and alerts",
    requirements: "Three years of data engineering | Working knowledge of SQL",
    outcomes: "Reliable daily reports for the hiring team", preferred: "Experience with PostgreSQL",
    reports_to: "Engineering manager", hours: "40 hours a week", start_timing: "Within two months", openings: "1", deadline: dateIn(60),
    contact_email: "hiring@example.com", cv_required: "no",
    pay_country: "IN", pay_kind: "salary", pay_currency: "INR", pay_min: "1,500,000", pay_max: "2,100,000", pay_period: "year", pay_public: "yes"
};
const csvOf = (rows) => toCsv(Object.keys(ROW), rows.map((r) => ({ ...ROW, ...r })));

test("imports: the template's example row is refused, every row is checked, and applying creates unapproved drafts only", async () => {
    const { token } = await k.owner();
    const template = await raw("GET", "/hiring/imports/template.csv", { token });
    assert.equal(template.status, 200);
    assert.match(template.type, /^text\/csv/);
    assert.match(template.disposition, /attachment; filename="role-import-template.csv"/);
    const fromTemplate = must(await call("POST", "/hiring/imports", { token, body: { csv: template.text, filename: "role-import-template.csv" } }), 201, "preview the template");
    assert.equal(fromTemplate.counts.invalid, 1);
    assert.match(fromTemplate.rows[0].messages[0], /example row/);
    refused(await call("POST", `/hiring/imports/${fromTemplate.importId}/apply`, { token }), 409, "NOTHING_TO_IMPORT", "apply the template");

    // Files that cannot be read as role lists are refused as a whole.
    refused(await call("POST", "/hiring/imports", { token, body: { csv: "title,family,salary_band\nA,engineering,5", filename: "x.csv" } }), 400, "VALIDATION_ERROR", "unknown heading");
    assert.match(refused(await call("POST", "/hiring/imports", { token, body: { csv: "family,level\nengineering,mid", filename: "x.csv" } }), 400, null, "no title column").message, /title/);
    refused(await call("POST", "/hiring/imports", { token, body: { csv: "title,family\n", filename: "x.csv" } }), 400, null, "headings only");
    refused(await call("POST", "/hiring/imports", { token, body: { csv: "title,family\n\"Unclosed,engineering", filename: "x.csv" } }), 400, null, "a quote never closed");

    const file = csvOf([
        { external_id: `EXT-${tag}-1`, title: `Data engineer ${tag}` },
        { external_id: `EXT-${tag}-2`, title: `Data engineer ${tag}` },
        { external_id: `EXT-${tag}-1`, title: `Analytics engineer ${tag}` },
        { external_id: `EXT-${tag}-5`, title: `Broken row ${tag}`, family: "astrology", level: "guru", deadline: "31/12/2027" },
        { external_id: `EXT-${tag}-6`, title: `Formula row ${tag}`, hours: "=HYPERLINK(\"https://evil.example\",\"x\")" },
        { external_id: `EXT-${tag}-7`, title: `Sparse role ${tag}`, responsibilities: "", requirements: "" },
        { external_id: `EXT-${tag}-8`, title: `Fee role ${tag}`, summary: "Join the data team. A registration fee of 5000 rupees is collected before the interview round begins." }
    ]);
    const preview = must(await call("POST", "/hiring/imports", { token, body: { csv: file, filename: "../roles\u0000.csv" } }), 201, "preview");
    assert.equal(preview.filename, "roles.csv", "the file name is cleaned");
    const byLine = Object.fromEntries(preview.rows.map((r) => [r.line, r]));
    assert.deepEqual(Object.fromEntries(preview.rows.map((r) => [r.line, r.status])), { 2: "ok", 3: "duplicate", 4: "duplicate", 5: "error", 6: "error", 7: "warning", 8: "warning" });
    assert.match(byLine[3].messages.join(" "), /line 2: same title/);
    assert.match(byLine[4].messages.join(" "), /line 2: same external ID/);
    const broken = byLine[5].messages.join(" ");
    for (const hint of [/family/, /level/, /deadline|date/i]) assert.match(broken, hint);
    assert.match(byLine[6].messages.join(" "), /spreadsheet formula/);
    assert.match(byLine[7].messages.join(" "), /Needed before the role can be submitted/);
    assert.match(byLine[8].messages.join(" "), /Must change before publishing/);
    assert.deepEqual(preview.counts, { rows: 7, valid: 3, invalid: 2, duplicates: 2, warnings: 2 });
    assert.equal((await getDb().prepare("SELECT COUNT(*) AS n FROM job_roles WHERE title LIKE ?").get(`%${tag}%`)).n, 0, "a preview creates nothing");

    const problems = await raw("GET", `/hiring/imports/${preview.importId}/errors.csv`, { token });
    assert.equal(problems.status, 200);
    assert.deepEqual(rowsOf(problems.text).map((r) => Number(r.line)), [3, 4, 5, 6]);
    assert.ok(rowsOf(problems.text).every((r) => r.problems.length > 10));

    const applied = must(await call("POST", `/hiring/imports/${preview.importId}/apply`, { token }), 200, "apply");
    assert.deepEqual(applied.created.map((c) => c.line), [2, 7, 8]);
    assert.deepEqual(applied.skipped.map((s) => s.line), [3, 4, 5, 6]);
    refused(await call("POST", `/hiring/imports/${preview.importId}/apply`, { token }), 409, "IMPORT_CLOSED", "apply twice");
    const made = await getDb().prepare("SELECT r.id, r.status, r.source, r.published_at, (SELECT COUNT(*) FROM job_compensations p WHERE p.role_id = r.id AND p.status <> 'draft') AS approved_pay FROM job_roles r WHERE r.import_id = ?").all(preview.importId);
    assert.equal(made.length, 3);
    for (const r of made) {
        assert.equal(r.status, "draft", "an imported role is a draft");
        assert.equal(r.source, "import");
        assert.equal(r.published_at, null);
        assert.equal(Number(r.approved_pay), 0, "imported pay waits for approval");
    }
    assert.equal(must(await call("GET", `/careers/roles?q=${encodeURIComponent(tag)}`), 200, "public search").total, 0, "nothing imported is public");
    for (const c of applied.created) refused(await call("GET", `/careers/roles/${(await getDb().prepare("SELECT slug FROM job_roles WHERE id = ?").get(c.id)).slug}`), 404, null, "public page of an imported draft");

    // The same file again: what now exists is spotted.
    const again = must(await call("POST", "/hiring/imports", { token, body: { csv: file, filename: "roles.csv" } }), 201, "preview again");
    const first = again.rows.find((r) => r.line === 2);
    assert.equal(first.status, "duplicate");
    assert.match(first.messages.join(" "), new RegExp(`${applied.created[0].ref} \\(draft\\): same external ID`));
    refused(await call("POST", `/hiring/imports/${again.importId}/apply`, { token }), 409, "NOTHING_TO_IMPORT", "only duplicates and errors");

    // Rolling back removes the drafts nobody touched and keeps the rest, saying why.
    const sparse = applied.created.find((c) => c.line === 7);
    must(await call("PATCH", `/hiring/roles/${sparse.id}`, { token, body: { openings: 2 } }), 200, "edit one draft");
    const rolled = must(await call("POST", `/hiring/imports/${preview.importId}/rollback`, { token }), 200, "roll back");
    assert.deepEqual(rolled.removed.map((r) => r.ref).sort(), applied.created.filter((c) => c.line !== 7).map((c) => c.ref).sort());
    assert.equal(rolled.kept.length, 1);
    assert.equal(rolled.kept[0].id, sparse.id);
    assert.match(rolled.kept[0].reason, /edited after the import/);
    for (const r of rolled.removed) refused(await call("GET", `/hiring/roles/${r.id}`, { token }), 404, null, "a removed draft");
    must(await call("GET", `/hiring/roles/${sparse.id}`, { token }), 200, "the edited draft stays");
    refused(await call("POST", `/hiring/imports/${preview.importId}/rollback`, { token }), 409, "IMPORT_NOT_APPLIED", "roll back twice");
    const history = must(await call("GET", "/hiring/imports", { token }), 200, "imports");
    assert.ok(history.items.some((i) => i.id === preview.importId && i.status === "rolled_back"));
    for (const action of ["roles.import_preview", "roles.import", "roles.import_rollback", "roles.import_problems_export"]) assert.ok(await auditCount(action) >= 1, `${action} is logged`);
});

test("role export: formula-like text is written as text, owner emails need bulk rights, and an edited export imports back as duplicates", async () => {
    const { token } = await k.owner();
    const role = await k.draftRole(null, { title: `Export check ${tag}`, externalId: `EXP-${tag}`, hours: "+40 hours a week, flexible" });
    const before = await auditCount("roles.export");
    const file = await raw("GET", `/hiring/exports/roles.csv?q=${encodeURIComponent(`Export check ${tag}`)}`, { token });
    assert.equal(file.status, 200);
    assert.match(file.type, /^text\/csv/);
    assert.equal(file.bytes.subarray(0, 3).toString("hex"), "efbbbf", "starts with a byte-order mark for spreadsheets");
    assert.ok(file.text.includes("'+40 hours a week"), "a cell starting with + is guarded with an apostrophe");
    const [row] = rowsOf(file.text);
    assert.equal(row.ref, role.ref);
    assert.equal(row.status, "draft");
    assert.equal(row.external_id, `EXP-${tag}`);
    assert.equal(row.hours, "+40 hours a week, flexible", "the guard comes off on reading");
    assert.ok(row.owner_email.includes("@"), "the owner sees owner emails");
    assert.equal(await auditCount("roles.export"), before + 1, "the export is logged");

    const auditor = await k.staff("Ravi", "auditor");
    const seen = await raw("GET", `/hiring/exports/roles.csv?q=${encodeURIComponent(`Export check ${tag}`)}`, { token: auditor.token });
    assert.equal(seen.status, 200);
    assert.equal(rowsOf(seen.text)[0].owner_email, "", "no owner emails without bulk rights");

    // Importing the export again: the extra columns are ignored, and the role is recognised.
    const back = must(await call("POST", "/hiring/imports", { token, body: { csv: file.text, filename: "roles-export.csv" } }), 201, "import the export");
    assert.ok(back.columns.find((c) => c.key === "ref").ignored);
    assert.ok(back.columns.find((c) => c.key === "status").ignored);
    assert.equal(back.rows[0].status, "duplicate");
    assert.match(back.rows[0].messages.join(" "), new RegExp(role.ref));
});

test("bulk changes: the preview's token binds the person, action, note and roles, expires, and never forces a role", async () => {
    const { token } = await k.owner();
    const a = await k.openRole();
    const b = await k.openRole();
    const draft = await k.draftRole();
    const note = "Hiring freeze until the next quarter.";
    refused(await call("POST", "/hiring/bulk/preview", { token, body: { roleIds: [a.id, b.id], action: "pause" } }), 400, null, "pause without a reason");
    refused(await call("POST", "/hiring/bulk/preview", { token, body: { roleIds: [a.id], action: "explode" } }), 400, null, "unknown action");
    const preview = must(await call("POST", "/hiring/bulk/preview", { token, body: { roleIds: [a.id, b.id, draft.id], action: "pause", note } }), 200, "preview");
    assert.deepEqual(preview.eligible.map((r) => r.id).sort(), [a.id, b.id].sort());
    assert.equal(preview.skipped.length, 1);
    assert.equal(preview.skipped[0].id, draft.id);
    assert.match(preview.token, /^\d{13}\.[0-9a-f]{64}$/);
    const ids = preview.eligible.map((r) => r.id);
    const apply = (who, body) => call("POST", "/hiring/bulk/apply", { token: who, body: { token: preview.token, action: "pause", note, roleIds: ids, ...body } });
    refused(await apply(token, { note: "A different reason entirely." }), 400, "BULK_TOKEN_INVALID", "another note");
    refused(await apply(token, { roleIds: [...ids, draft.id] }), 400, "BULK_TOKEN_INVALID", "another role added");
    refused(await apply(token, { action: "close", note }), 400, "BULK_TOKEN_INVALID", "another action");
    refused(await apply(token, { token: "123.abc" }), 400, "BULK_TOKEN_INVALID", "a made-up token");
    const admin = await k.staff("Sana", "recruiting_admin");
    refused(await apply(admin.token), 400, "BULK_TOKEN_INVALID", "someone else's token");
    const recruiter = await k.staff("Tara", "recruiter");
    refused(await apply(recruiter.token), 403, null, "a recruiter cannot bulk change");
    assert.equal(must(await call("GET", `/hiring/roles/${a.id}`, { token }), 200).status, "open", "nothing changed yet");

    // A preview made 20 minutes ago has expired.
    const realNow = Date.now;
    let stale;
    try {
        Date.now = () => realNow() - 20 * 60 * 1000;
        stale = must(await call("POST", "/hiring/bulk/preview", { token, body: { roleIds: ids, action: "pause", note } }), 200, "old preview");
    } finally { Date.now = realNow; }
    refused(await apply(token, { token: stale.token }), 409, "BULK_TOKEN_EXPIRED", "expired token");

    const done = must(await apply(token), 200, "apply");
    assert.deepEqual(done.counts, { requested: 2, changed: 2, failed: 0 });
    for (const r of [a, b]) assert.equal(must(await call("GET", `/hiring/roles/${r.id}`, { token }), 200).status, "paused");
    const replay = must(await apply(token), 200, "apply the same token again");
    assert.equal(replay.counts.changed, 0, "roles that no longer qualify are reported, not forced");
    assert.equal(replay.counts.failed, 2);
    assert.ok(await auditCount("roles.bulk") >= 2);
});

test("application export: a stated purpose, contact details only when asked, restricted and erased candidates left out, and every export logged", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const amy = await k.apply(role, "Amy");
    const bo = await k.apply(role, "Bo");
    const cy = await k.apply(role, "Cy");
    // A name typed to look like a spreadsheet formula.
    await getDb().prepare("UPDATE applications SET full_name = ? WHERE id = ?").run("=cmd|' /C calc'!A0", cy.appId);
    must(await call("POST", `/hiring/applications/${amy.appId}/notes`, { token, body: { body: "Secret reviewer note for the export test." } }), 201, "note");

    const exportOf = (who, body) => raw("POST", "/hiring/exports/applications", { token: who, body: { roleId: role.id, ...body } });
    assert.equal((await exportOf(token, {})).status, 400, "no purpose");
    assert.equal((await exportOf(token, { purpose: "stats" })).status, 400, "a purpose too short");
    assert.equal((await exportOf(token, { purpose: "x".repeat(301) })).status, 400, "a purpose too long");
    const before = await auditCount("applications.export");
    const plain = await exportOf(token, { purpose: "Monthly pipeline report for the hiring review." });
    assert.equal(plain.status, 200);
    assert.match(plain.disposition, /attachment; filename="applications-\d{4}-\d{2}-\d{2}.csv"/);
    let rows = rowsOf(plain.text);
    assert.equal(rows.length, 3);
    assert.ok(!("candidate_email" in rows[0]) && !("candidate_name" in rows[0]), "no contact columns unless asked");
    for (const hidden of [amy.email, "Secret reviewer note", "Five years building"]) assert.ok(!plain.text.includes(hidden), `leaves out ${hidden}`);
    assert.equal(await auditCount("applications.export"), before + 1);
    const logged = must(await call("GET", "/hiring/audit?action=applications.export", { token }), 200, "audit").items[0];
    assert.match(JSON.stringify(logged), /Monthly pipeline report/);

    const contact = await exportOf(token, { purpose: "Contact list for the onsite interview day.", includeContact: true });
    rows = rowsOf(contact.text);
    assert.ok(rows.some((r) => r.candidate_email === amy.email));
    assert.ok(contact.text.includes("'=cmd|"), "a name that looks like a formula is written as text");
    const admin = await k.staff("Dev", "recruiting_admin");
    assert.equal((await exportOf(admin.token, { purpose: "Second check of the contact list.", includeContact: true })).status, 200, "a recruiting administrator can export contact details");
    const ownerInbox = must(await call("GET", "/hiring/notifications", { token }), 200).items;
    assert.ok(ownerInbox.some((n) => n.type === "candidate_export"), "other administrators are told about a contact export");

    // Roles without the export permission are refused.
    for (const roleKey of ["recruiter", "auditor", "moderator"]) {
        const who = await k.staff(`Ex${roleKey}`, roleKey);
        assert.equal((await exportOf(who.token, { purpose: "Trying an export without the right." })).status, 403, roleKey);
    }

    // Bo restricts the use of their data: the team cannot act on the application, and exports leave it out.
    must(await call("POST", "/careers/me/privacy-requests", { token: bo.token, body: { kind: "restrict" } }), 201, "restrict");
    const request = must(await call("GET", "/hiring/privacy/requests?status=open", { token }), 200).items.find((p) => p.kind === "restrict" && p.application === null && p.candidate.name.startsWith("Bo"));
    must(await call("POST", `/hiring/privacy/requests/${request.id}/resolve`, { token, body: { action: "complete", note: "Restricted as you asked." } }), 200, "complete the restriction");
    refused(await call("POST", "/careers/me/privacy-requests", { token: bo.token, body: { kind: "restrict" } }), 409, "ALREADY_RESTRICTED", "restrict twice");
    const staffView = must(await call("GET", `/hiring/applications/${bo.appId}`, { token }), 200, "staff view");
    const review = staffView.stages.find((s) => s.kind === "review").id;
    refused(await call("POST", `/hiring/applications/${bo.appId}/move`, { token, body: { stageId: review } }), 409, "PROCESSING_RESTRICTED", "move");
    refused(await call("POST", `/hiring/applications/${bo.appId}/messages`, { token, body: { subject: "Hello", body: "Checking in about your application and next steps.", send: true } }), 409, "PROCESSING_RESTRICTED", "message");
    refused(await call("POST", `/hiring/applications/${bo.appId}/interviews`, { token, body: k.interviewAt([]) }), 409, "PROCESSING_RESTRICTED", "interview");
    rows = rowsOf((await exportOf(token, { purpose: "Pipeline report after the restriction." })).text);
    assert.equal(rows.length, 2, "the restricted candidate is left out");
    assert.ok(!rows.some((r) => r.application_ref === staffView.ref));
    const candidateId = (await getDb().prepare("SELECT candidate_id FROM applications WHERE id = ?").get(bo.appId)).candidate_id;
    refused(await call("POST", `/hiring/privacy/candidates/${candidateId}/lift-restriction`, { token, body: { note: "ok" } }), 400, null, "lifting needs a reason");
    must(await call("POST", `/hiring/privacy/candidates/${candidateId}/lift-restriction`, { token, body: { note: "You asked us to continue with your application." } }), 200, "lift");
    must(await call("POST", `/hiring/applications/${bo.appId}/move`, { token, body: { stageId: review } }), 200, "move after lifting");
});

test("audit export: needs a stated purpose and is itself logged", async () => {
    const { token } = await k.owner();
    await k.openRole();
    assert.equal((await raw("POST", "/hiring/audit/export", { token, body: {} })).status, 400);
    assert.equal((await raw("POST", "/hiring/audit/export", { token, body: { purpose: "why" } })).status, 400);
    const file = await raw("POST", "/hiring/audit/export", { token, body: { purpose: "Quarterly access review for the board.", action: "role" } });
    assert.equal(file.status, 200);
    assert.match(file.type, /^text\/csv/);
    const rows = rowsOf(file.text);
    assert.ok(rows.length >= 1 && rows.every((r) => r.action.startsWith("role")), "the filter applies");
    const auditor = await k.staff("Uma", "auditor");
    assert.equal((await raw("POST", "/hiring/audit/export", { token: auditor.token, body: { purpose: "Auditor's own review of role changes." } })).status, 200, "an auditor can export");
    const recruiter = await k.staff("Vik", "recruiter");
    assert.equal((await raw("POST", "/hiring/audit/export", { token: recruiter.token, body: { purpose: "Trying without the right to." } })).status, 403);
    const entries = must(await call("GET", "/hiring/audit?action=audit.export", { token }), 200).items;
    assert.equal(entries.length, 2);
    assert.match(JSON.stringify(entries), /Quarterly access review/);
});

test("privacy requests handled by staff: a full copy first, then deletion erases the candidate everywhere; declining needs a reason", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const eve = await k.apply(role, "Eve");
    must(await call("POST", `/hiring/applications/${eve.appId}/notes`, { token, body: { body: "Thoughtful answers on data modelling." } }), 201, "note");
    const access = must(await call("POST", "/careers/me/privacy-requests", { token: eve.token, body: { kind: "access" } }), 201, "ask for a copy").request;
    const del = must(await call("POST", "/careers/me/privacy-requests", { token: eve.token, body: { kind: "delete" } }), 201, "ask for deletion");
    assert.equal(del.erased, false);
    assert.equal(del.withdrawn, 1, "the application stops at once");
    const resolve = (id, body) => call("POST", `/hiring/privacy/requests/${id}/resolve`, { token, body });
    refused(await resolve(del.request.id, { action: "complete" }), 409, "ACCESS_REQUEST_OPEN", "delete before the copy");
    refused(await resolve(access.id, { action: "complete", note: "ok" }), 400, null, "a copy needs a note");
    const copy = must(await resolve(access.id, { action: "complete", note: "We will email your copy within two days." }), 200, "complete the copy");
    assert.equal(copy.export.kind, "full_copy");
    assert.match(JSON.stringify(copy.export), /Thoughtful answers on data modelling/, "the full copy holds the team's notes");
    refused(await resolve(access.id, { action: "complete", note: "Again, just to be sure." }), 409, "ALREADY_HANDLED", "handled twice");

    must(await resolve(del.request.id, { action: "complete" }), 200, "complete the deletion");
    const app = await getDb().prepare("SELECT full_name, email, phone, experience, erased_at FROM applications WHERE id = ?").get(eve.appId);
    assert.ok(app.erased_at, "the application is erased");
    assert.deepEqual([app.full_name, app.email, app.phone, app.experience], ["", "", "", ""]);
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM application_notes WHERE application_id = ?").get(eve.appId)).n), 0, "notes are deleted");
    refused(await call("GET", "/careers/me", { token: eve.token }), 401, null, "the account is closed");
    assert.ok(!(await getDb().prepare("SELECT id FROM careers_accounts WHERE email = ?").get(eve.email)), "the address is gone");
    const export2 = await raw("POST", "/hiring/exports/applications", { token, body: { roleId: role.id, purpose: "Checking that erased people are left out.", includeContact: true } });
    assert.ok(!export2.text.includes(eve.email));
    assert.equal(rowsOf(export2.text).length, 0);
    assert.ok(await auditCount("candidate.erase") >= 1);

    const fay = await k.apply(role, "Fay");
    const fix = must(await call("POST", "/careers/me/privacy-requests", { token: fay.token, body: { kind: "correct", detail: "My phone number is now +91 98111 22233." } }), 201, "correction").request;
    refused(await resolve(fix.id, { action: "decline", note: "no" }), 400, null, "declining needs a reason");
    must(await resolve(fix.id, { action: "complete", note: "We updated your phone number.", corrections: { phone: "+91 98111 22233" } }), 200, "correct");
    assert.equal((await getDb().prepare("SELECT phone FROM applications WHERE id = ?").get(fay.appId)).phone.replace(/\s/g, ""), "+919811122233");
    const inbox = must(await call("GET", "/careers/me/notifications", { token: fay.token }), 200).items;
    assert.ok(inbox.some((n) => n.type === "privacy_request" && /correction/.test(n.title)));
    const second = must(await call("POST", "/careers/me/privacy-requests", { token: fay.token, body: { kind: "access" } }), 201, "another copy").request;
    must(await resolve(second.id, { action: "decline", note: "We sent your full copy last week, see your email." }), 200, "decline");
    assert.equal(must(await call("GET", "/careers/me/privacy-requests", { token: fay.token }), 200).items.find((p) => p.id === second.id).status, "declined");
});

test("retention: closed applications past their date and old drafts are erased by the run and the cron job; restricted candidates are held", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const past = dateIn(-1);
    const gone = await k.apply(role, "Gil");
    must(await call("POST", `/careers/me/applications/${gone.appId}/withdraw`, { token: gone.token }), 200, "withdraw");
    await getDb().prepare("UPDATE applications SET retain_until = ? WHERE id = ?").run(past, gone.appId);
    const held = await k.apply(role, "Hal");
    must(await call("POST", `/careers/me/applications/${held.appId}/withdraw`, { token: held.token }), 200, "withdraw");
    await getDb().prepare("UPDATE applications SET retain_until = ? WHERE id = ?").run(past, held.appId);
    await getDb().prepare("UPDATE candidates SET restricted_at = ? WHERE id = (SELECT candidate_id FROM applications WHERE id = ?)").run(new Date().toISOString(), held.appId);
    const kept = await k.apply(role, "Ivo");
    const stale = await k.account("Jai");
    const draft = must(await call("POST", "/careers/me/applications", { token: stale.token, body: { roleSlug: role.slug } }), 201, "a draft").id;
    await getDb().prepare("UPDATE applications SET updated_at = ? WHERE id = ?").run(new Date(Date.now() - 400 * 864e5).toISOString(), draft);

    const due = must(await call("GET", "/hiring/privacy/retention", { token }), 200, "due");
    const ref = async (id) => (await getDb().prepare("SELECT ref FROM applications WHERE id = ?").get(id)).ref;
    assert.ok(due.applications.items.some((i) => i.id === gone.appId));
    assert.ok(!due.applications.items.some((i) => i.id === held.appId), "a restricted candidate is held");
    assert.ok(due.drafts.items.some((i) => i.id === draft));
    assert.ok(due.held >= 1);
    assert.ok(!JSON.stringify(due).includes(gone.email), "the list has no contact details");
    const recruiter = await k.staff("Kai", "recruiter");
    refused(await call("POST", "/hiring/privacy/retention/run", { token: recruiter.token }), 403, null, "a recruiter cannot run retention");

    const run = must(await call("POST", "/hiring/privacy/retention/run", { token }), 200, "run");
    assert.ok(run.applications >= 1 && run.drafts >= 1);
    assert.equal(run.failed, 0);
    assert.ok((await getDb().prepare("SELECT erased_at FROM applications WHERE id = ?").get(gone.appId)).erased_at, "the closed application is erased");
    assert.ok(!(await getDb().prepare("SELECT id FROM applications WHERE id = ? AND erased_at IS NULL").get(draft)), "the old draft is gone");
    assert.ok(!(await getDb().prepare("SELECT erased_at FROM applications WHERE id = ?").get(held.appId)).erased_at, "the restricted candidate's application stays");
    const active = await getDb().prepare("SELECT status, erased_at, full_name FROM applications WHERE id = ?").get(kept.appId);
    assert.equal(active.status, "active");
    assert.equal(active.erased_at, null);
    assert.ok(active.full_name, "an active application is untouched");
    assert.ok(await ref(gone.appId), "the reference stays, without the person");

    // The daily cron job does the same, behind its secret.
    const later = await k.apply(role, "Lal");
    must(await call("POST", `/careers/me/applications/${later.appId}/withdraw`, { token: later.token }), 200, "withdraw");
    await getDb().prepare("UPDATE applications SET retain_until = ? WHERE id = ?").run(past, later.appId);
    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "a-long-enough-secret-for-tests";
    try {
        refused(await call("GET", "/cron/hiring-retention", { token: "not-the-secret-at-all" }), 401, null, "wrong secret");
        const job = must(await call("GET", "/cron/hiring-retention", { token: process.env.CRON_SECRET }), 200, "cron");
        assert.equal(job.job, "hiring-retention");
        assert.ok(job.result.applications >= 1);
        assert.ok((await getDb().prepare("SELECT erased_at FROM applications WHERE id = ?").get(later.appId)).erased_at);
        const expire = must(await call("GET", "/cron/roles-expire", { token: process.env.CRON_SECRET }), 200, "expiry cron");
        assert.equal(expire.job, "roles-expire");
    } finally {
        if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved;
    }
    assert.ok(await auditCount("retention.run") >= 1);
});
