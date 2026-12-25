/**
 * The candidate's side of careers (routes/careers.js, services/hiring/applications.js, documents.js and
 * privacy.js): accounts, applying, files and signed links, messages, saved roles, the data export,
 * deletion, and what keeps working while the careers feature is paused.
 *
 * No email provider is configured in this file, so careers accounts need no email confirmation.
 */
process.env.EMAIL_PROVIDER = "";

const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const { before, after, test } = require("node:test");
const { start, PW } = require("./helpers");
const { getDb } = require("../db");
const Documents = require("../services/hiring/documents");
const Features = require("../services/features");
const { kit, must, refused } = require("./careers-support");

let api;
let k;
before(async () => { api = await start(); k = kit(api); });
after(async () => { await api.stop(); });

const call = (...args) => api.call(...args);
const origin = () => api.base.replace(/\/api$/, "");
const mine = (c, id) => `/careers/me/applications/${id || c.appId}`;
const view = async (c, id) => must(await call("GET", mine(c, id), { token: c.token }), 200, "candidate view");
const notice = async () => must(await call("GET", "/careers/privacy-notice"), 200, "privacy notice").version;
/** Every object key anywhere in a response. */
const keysIn = (value, out = new Set()) => {
    if (Array.isArray(value)) value.forEach((v) => keysIn(v, out));
    else if (value && typeof value === "object") for (const [key, v] of Object.entries(value)) { out.add(key); keysIn(v, out); }
    return out;
};
const candidateIdOf = async (appId) => (await getDb().prepare("SELECT candidate_id FROM applications WHERE id = ?").get(appId)).candidate_id;

/** A draft for `role`, with the contact details filled in. */
const draftFor = async (c, role) => {
    const draft = must(await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } }), 201, "start application");
    must(await call("PATCH", mine(c, draft.id), {
        token: c.token,
        body: { phone: "+91 98765 43210", country: "IN", timezone: "Asia/Kolkata", experience: "Six years of backend work on payments and messaging systems in Node.js.", details: { workAuthorisation: "yes" } }
    }), 200, "save draft");
    return draft.id;
};

// ---------------- Files ----------------

const pdf = (extra = "") => Buffer.from(`%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R ${extra}>> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`, "latin1");

/** A zip with stored (uncompressed) entries, enough for documents.js to read its central directory. */
const zip = (entries) => {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [name, text] of Object.entries(entries)) {
        const data = Buffer.from(text, "utf8");
        const nameBuf = Buffer.from(name, "utf8");
        const crc = typeof zlib.crc32 === "function" ? zlib.crc32(data) : 0;
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
        locals.push(local, nameBuf, data);
        centrals.push(central, nameBuf);
        offset += 30 + nameBuf.length + data.length;
    }
    const cd = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10);
    end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, cd, end]);
};
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const docx = (extra = {}, rels = "") => zip({
    "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    "word/document.xml": '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Curriculum vitae</w:t></w:r></w:p></w:body></w:document>',
    "word/_rels/document.xml.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/hyperlink" Target="https://example.com/portfolio" TargetMode="External"/>${rels}</Relationships>`,
    ...extra
});
const upload = (c, id, buf, { kind = "cv", name = "cv.pdf" } = {}) => call("POST", `${mine(c, id)}/documents`, { token: c.token, body: { kind, name, data: buf.toString("base64") } });

// ---------------- Tests ----------------

test("careers accounts: signing up never reveals who has an account, a wrong password is refused, and signing out everywhere ends old sessions", async () => {
    const email = `una.${Date.now()}@example.com`;
    const first = must(await call("POST", "/careers/auth/register", { body: { name: "Una Tester", email, password: PW } }), 202, "register");
    const again = must(await call("POST", "/careers/auth/register", { body: { name: "Someone Else", email, password: `${PW}-other` } }), 202, "register again");
    assert.deepEqual(again, first, "the same answer for a new and a known address");
    // The second sign-up changed nothing: the first password still works, the second does not.
    refused(await call("POST", "/careers/auth/login", { body: { email, password: `${PW}-other` } }), 401, null, "second password");
    const session = must(await call("POST", "/careers/auth/login", { body: { email: email.toUpperCase(), password: PW } }), 200, "sign in, any letter case");
    assert.equal(session.account.name || session.account.fullName, "Una Tester");

    const wrong = refused(await call("POST", "/careers/auth/login", { body: { email, password: "not-the-password" } }), 401, null, "wrong password");
    const unknown = refused(await call("POST", "/careers/auth/login", { body: { email: `nobody.${Date.now()}@example.com`, password: PW } }), 401, null, "unknown address");
    assert.equal(wrong.message, unknown.message, "the same answer whether or not the address has an account");
    refused(await call("POST", "/careers/auth/login", { body: { email, password: "" } }), 400, null, "empty password");
    refused(await call("POST", "/careers/auth/register", { body: { name: "Una", email: "not-an-email", password: PW } }), 400, null, "bad address");

    // Without an email provider, code sign-in and resets say so instead of pretending to send.
    refused(await call("POST", "/careers/auth/code", { body: { email } }), 503, "EMAIL_UNAVAILABLE", "code sign-in");
    refused(await call("POST", "/careers/auth/password/forgot", { body: { email } }), 503, "EMAIL_UNAVAILABLE", "password reset");

    must(await call("GET", "/careers/me", { token: session.token }), 200, "me");
    must(await call("POST", "/careers/auth/logout", { token: session.token, body: { everywhere: true } }), 200, "sign out everywhere");
    refused(await call("GET", "/careers/me", { token: session.token }), 401, null, "old session after signing out everywhere");
    must(await call("GET", "/careers/me", { token: must(await call("POST", "/careers/auth/login", { body: { email, password: PW } }), 200, "sign in again").token }), 200, "new session");
});

test("applying: open roles only, one live application per role, answers checked, consent to the current notice, and no editing after submitting", async () => {
    const { token } = await k.owner();
    // Questions that ask for protected or unnecessary data are refused when the role is written.
    const draftRole = await k.draftRole();
    for (const prompt of ["What is your date of birth?", "Are you married?", "Please share your Aadhaar number", "Are you willing to pay a registration fee?", "What is your current salary?"]) {
        refused(await call("PUT", `/hiring/roles/${draftRole.id}/questions`, { token, body: { questions: [{ prompt, type: "short_text" }] } }), 400, "SENSITIVE_QUESTION", prompt);
    }
    must(await call("PUT", `/hiring/roles/${draftRole.id}/questions`, {
        token,
        body: {
            questions: [
                { prompt: "Are you allowed to work in India?", type: "yes_no", required: true },
                { prompt: "Which area interests you most?", type: "single_choice", options: ["Payments", "Messaging", "Search"], required: true },
                { prompt: "How many years have you worked with PostgreSQL?", type: "number" }
            ]
        }
    }), 200, "questions");

    const c = await k.account("Asha");
    // A draft role is not there for candidates.
    refused(await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: draftRole.slug } }), 404, null, "apply to a draft role");
    const role = await k.publish(draftRole);
    const started = must(await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } }), 201, "start");
    assert.equal(started.status, "draft");
    assert.equal(started.existing, false);
    const [workQ, areaQ, yearsQ] = started.questions;
    assert.equal(started.questions.length, 3);
    const again = must(await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } }), 200, "start again");
    assert.equal(again.id, started.id, "the same draft comes back");
    assert.equal(again.existing, true);
    c.appId = started.id;

    const save = (body) => call("PATCH", mine(c), { token: c.token, body });
    assert.equal(refused(await save({ country: "XX" }), 400, null, "unknown country").details[0].field, "country");
    refused(await save({ country: "WW" }), 400, null, "worldwide is not a country");
    assert.equal(refused(await save({ timezone: "Mars/Olympus" }), 400, null, "time zone").details[0].field, "timezone");
    assert.equal(refused(await save({ answers: { [workQ.id]: "maybe" } }), 400, null, "yes/no").details[0].field, `answers.${workQ.id}`);
    refused(await save({ answers: { [areaQ.id]: "Hardware" } }), 400, null, "choice outside the options");
    refused(await save({ answers: { [yearsQ.id]: "lots" } }), 400, null, "number");

    const version = await notice();
    const submit = (body) => call("POST", `${mine(c)}/submit`, { token: c.token, body });
    refused(await submit({ noticeVersion: version }), 400, null, "no consent");
    refused(await submit({ consent: true, noticeVersion: "2001-01-01" }), 400, null, "an old notice version");
    const incomplete = refused(await submit({ consent: true, noticeVersion: version }), 400, "INCOMPLETE", "nothing filled in");
    const missing = incomplete.details.map((d) => d.field);
    for (const field of ["phone", "country", "timezone", "experience", `answers.${workQ.id}`, `answers.${areaQ.id}`, "details.workAuthorisation"]) assert.ok(missing.includes(field), `lists ${field}`);
    assert.ok(!missing.includes(`answers.${yearsQ.id}`), "an optional question is not required");

    const saved = must(await save({
        phone: "+91 98765 43210", country: "IN", timezone: "Asia/Kolkata", links: ["https://example.com/asha"],
        experience: "Seven years building payment and messaging services in Node.js and PostgreSQL.",
        answers: { [workQ.id]: true, [areaQ.id]: "Payments", [yearsQ.id]: 5 }, details: { workAuthorisation: "yes" }
    }), 200, "fill in");
    assert.equal(saved.form.answers[workQ.id], "yes");
    assert.equal(saved.form.answers[yearsQ.id], "5");
    const sent = must(await submit({ consent: true, noticeVersion: version }), 200, "submit");
    assert.equal(sent.status, "active");
    assert.equal(sent.stage, "Application received");
    assert.equal(sent.noticeAccepted, version);
    assert.equal(sent.canEdit, false);
    assert.equal(sent.canWithdraw, true);
    const consent = await getDb().prepare("SELECT version, granted FROM candidate_consents WHERE application_id = ?").get(c.appId);
    assert.equal(consent.version, version);
    assert.equal(Number(consent.granted), 1);

    refused(await submit({ consent: true, noticeVersion: version }), 409, "ALREADY_SUBMITTED", "submit twice");
    refused(await save({ experience: "Something else that is long enough to count as experience." }), 409, "ALREADY_SUBMITTED", "edit after submitting");
    refused(await upload(c, c.appId, pdf()), 409, "ALREADY_SUBMITTED", "add a file after submitting");
    refused(await call("DELETE", mine(c), { token: c.token }), 409, "ALREADY_SUBMITTED", "delete a submitted application");
    const once = must(await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } }), 200, "start a second one for the same role");
    assert.equal(once.id, c.appId, "one live application per role");
    assert.equal((await getDb().prepare("SELECT COUNT(*) AS n FROM applications WHERE role_id = ?").get(role.id)).n, 1);

    // Another candidate cannot see or touch it.
    const other = await k.account("Omar");
    refused(await call("GET", mine(c), { token: other.token }), 404, null, "someone else's application");
    refused(await call("PATCH", mine(c), { token: other.token, body: { experience: "x".repeat(50) } }), 404, null, "edit someone else's");
    refused(await call("POST", `${mine(c)}/withdraw`, { token: other.token }), 404, null, "withdraw someone else's");
    refused(await call("POST", `${mine(c)}/messages`, { token: other.token, body: { body: "Hello there" } }), 404, null, "message on someone else's");
    assert.equal(must(await call("GET", "/careers/me/applications", { token: other.token }), 200).items.length, 0);

    // The hiring team's work stays internal: the candidate sees the step in candidate words only.
    const staffView = must(await call("GET", `/hiring/applications/${c.appId}`, { token }), 200, "staff view");
    const review = staffView.stages.find((s) => s.kind === "review");
    must(await call("POST", `/hiring/applications/${c.appId}/notes`, { token, body: { body: "Strong on SQL; check the queue design answer." } }), 201, "note");
    must(await call("POST", `/hiring/applications/${c.appId}/move`, { token, body: { stageId: review.id } }), 200, "move");
    const seen = await view(c);
    assert.equal(seen.stage, "Being reviewed");
    const text = JSON.stringify(seen);
    for (const hidden of ["Recruiter review", "Strong on SQL"]) assert.ok(!text.includes(hidden), `candidate view leaves out ${hidden}`);
    const keys = keysIn(seen);
    for (const key of ["notes", "scorecards", "ratings", "recruiterId", "managerId", "internal", "decisionNote"]) assert.ok(!keys.has(key), `candidate view has no ${key}`);
    assert.ok(seen.timeline.some((t) => t.title === "Being reviewed"));
});

test("a role that stops taking applications keeps drafts but refuses to submit them", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const c = await k.account("Bela");
    const id = await draftFor(c, role);
    must(await call("POST", `/hiring/roles/${role.id}/transition`, { token, body: { action: "pause", note: "Holding while the team reviews the budget." } }), 200, "pause");
    const paused = await view(c, id);
    assert.equal(paused.canEdit, false);
    assert.equal(paused.role.canApply, false);
    refused(await call("POST", `${mine(c, id)}/submit`, { token: c.token, body: { consent: true, noticeVersion: await notice() } }), 409, "ROLE_NOT_OPEN", "submit to a paused role");
    refused(await call("POST", "/careers/me/applications", { token: (await k.account("Chen")).token, body: { roleSlug: role.slug } }), 409, "ROLE_NOT_OPEN", "start on a paused role");
    must(await call("POST", `/hiring/roles/${role.id}/transition`, { token, body: { action: "resume" } }), 200, "resume");
    assert.equal(must(await call("POST", `${mine(c, id)}/submit`, { token: c.token, body: { consent: true, noticeVersion: await notice() } }), 200, "submit after resuming").status, "active");
    // A draft can be deleted, and then it is gone.
    const d = await k.account("Dara");
    const draft = await draftFor(d, role);
    must(await call("DELETE", mine(d, draft), { token: d.token }), 200, "delete draft");
    refused(await call("GET", mine(d, draft), { token: d.token }), 404, null, "deleted draft");
});

test("withdrawing closes the application, cancels its interviews and stops messages; the candidate can apply again", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const c = await k.apply(role, "Esha");
    const scheduled = must(await call("POST", `/hiring/applications/${c.appId}/interviews`, { token, body: k.interviewAt([]) }), 201, "schedule");
    const interviewId = (scheduled.interviews || []).find((i) => i.status === "scheduled")?.id
        || (await getDb().prepare("SELECT id FROM interviews WHERE application_id = ?").get(c.appId)).id;
    let seen = await view(c);
    assert.equal(seen.interviews.length, 1);
    assert.equal(seen.interviews[0].modeName, "Video call");
    refused(await call("POST", `/careers/me/interviews/${interviewId}/respond`, { token: c.token, body: { response: "change_requested", note: "no" } }), 400, null, "a new time needs a note");
    seen = must(await call("POST", `/careers/me/interviews/${interviewId}/respond`, { token: c.token, body: { response: "accepted" } }), 200, "accept");
    assert.equal(seen.interviews[0].response, "accepted");
    refused(await call("POST", `/careers/me/interviews/${interviewId}/respond`, { token: (await k.account("Faye")).token, body: { response: "accepted" } }), 404, null, "someone else's interview");

    seen = must(await call("POST", `${mine(c)}/withdraw`, { token: c.token, body: { reason: "I accepted another offer." } }), 200, "withdraw");
    assert.equal(seen.status, "withdrawn");
    assert.equal(seen.canWithdraw, false);
    assert.equal(seen.canMessage, false);
    assert.equal(seen.interviews.length, 0);
    assert.equal((await getDb().prepare("SELECT status FROM interviews WHERE id = ?").get(interviewId)).status, "cancelled");
    assert.ok(seen.timeline.some((t) => t.title === "You withdrew your application"));
    refused(await call("POST", `${mine(c)}/withdraw`, { token: c.token }), 409, "NOT_ACTIVE", "withdraw twice");
    refused(await call("POST", `${mine(c)}/messages`, { token: c.token, body: { body: "One more thing" } }), 409, "NOT_ACTIVE", "message after withdrawing");
    refused(await call("POST", `/careers/me/interviews/${interviewId}/respond`, { token: c.token, body: { response: "accepted" } }), 404, null, "respond to a cancelled interview");
    const staffInbox = must(await call("GET", "/hiring/notifications", { token }), 200).items;
    assert.ok(staffInbox.some((n) => n.type === "application_withdrawn" && n.refId === c.appId), "the team is told");
    const fresh = must(await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } }), 201, "apply again");
    assert.notEqual(fresh.id, c.appId);
    assert.equal(fresh.status, "draft");
});

test("files: plain PDF and Word only, one of each kind, clean names, and signed links that work for their owner only", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const c = await k.account("Gita");
    const id = await draftFor(c, role);
    const refuse = async (buf, reason, opts) => {
        const error = refused(await upload(c, id, buf, opts), 400, "FILE_REFUSED", reason);
        assert.equal(error.details[0].field, "file");
        return error.message;
    };
    assert.match(await refuse(Buffer.from("%PDF-1.4 tiny"), "empty"), /empty/);
    assert.match(await refuse(Buffer.concat([pdf(), Buffer.alloc(2.6 * 1024 * 1024, 32)]), "too large"), /too large/);
    assert.match(await refuse(pdf("/Encrypt 5 0 R"), "password"), /password/);
    assert.match(await refuse(pdf("/OpenAction << /S /JavaScript /JS (app.alert(1)) >>"), "script"), /scripts/);
    assert.match(await refuse(pdf("/OpenAction << /S /Java#53cript >>"), "hidden script name"), /scripts/);
    assert.match(await refuse(pdf("/Names << /EmbeddedFiles 3 0 R >> /EmbeddedFile"), "attachment"), /attachments/);
    assert.match(await refuse(Buffer.from("MZ".padEnd(300, "\0"), "latin1"), "a program"), /PDF or Word/);
    assert.match(await refuse(Buffer.from("Hello, this is plain text pretending to be a CV. ".repeat(5)), "plain text"), /PDF or Word/);
    assert.match(await refuse(zip({ "notes.txt": "x".repeat(200) }), "a zip that is not a Word file"), /PDF or Word/);
    assert.match(await refuse(docx({ "word/vbaProject.bin": "x".repeat(50) }), "macros"), /macros/);
    assert.match(await refuse(docx({}, `<Relationship Id="rId9" Type="${REL}/attachedTemplate" Target="https://evil.example/t.dotm" TargetMode="External"/>`), "remote template"), /another website/);
    refused(await call("POST", `${mine(c, id)}/documents`, { token: c.token, body: { kind: "cv", name: "cv.pdf", data: "not base64!" } }), 400, "FILE_REFUSED", "unreadable");
    refused(await upload(c, id, pdf(), { kind: "passport" }), 400, null, "unknown kind");
    assert.equal((await view(c, id)).documents.length, 0, "nothing refused was kept");

    let docs = must(await upload(c, id, pdf(), { name: "../../etc/<b>passwd.pdf" }), 201, "a plain PDF").documents;
    assert.equal(docs.length, 1);
    assert.equal(docs[0].filename, "bpasswd.pdf", "folders and unsafe characters are dropped");
    assert.equal(docs[0].type, "PDF");
    docs = must(await upload(c, id, docx(), { name: "My CV.docx" }), 201, "a Word file replaces the CV").documents;
    assert.equal(docs.length, 1, "one CV at a time");
    assert.equal(docs[0].type, "Word");
    assert.equal(docs[0].filename, "My CV.docx");
    docs = must(await upload(c, id, pdf(), { kind: "cover_letter", name: "letter.pdf" }), 201, "a cover letter").documents;
    assert.equal(docs.length, 2);
    const letter = docs.find((d) => d.kind === "cover_letter");
    const cv = docs.find((d) => d.kind === "cv");
    assert.equal(must(await call("DELETE", `${mine(c, id)}/documents/${letter.id}`, { token: c.token }), 200, "remove a file").documents.length, 1);

    // The candidate's link downloads the file with safe headers.
    const { url } = must(await call("GET", `${mine(c, id)}/documents/${cv.id}/link`, { token: c.token }), 200, "link");
    assert.match(url, /^\/api\/careers\/files\/[0-9a-f]{24}\?for=candidate&by=[0-9a-f]+&exp=\d+&sig=[0-9a-f]{64}$/);
    const res = await fetch(origin() + url);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("content-type").includes("wordprocessingml"));
    assert.match(res.headers.get("content-disposition"), /^attachment; filename="My CV.docx"/);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.match(res.headers.get("content-security-policy"), /sandbox/);
    assert.ok(Buffer.from(await res.arrayBuffer()).equals(docx()), "the same bytes come back");

    const gone = async (link, why) => {
        const r = await fetch(origin() + link);
        assert.equal(r.status, 404, why);
        assert.equal((await r.json()).error.code, "LINK_EXPIRED", why);
    };
    const flip = (s) => s.replace(/sig=([0-9a-f])/, (_, ch) => `sig=${ch === "0" ? "1" : "0"}`);
    await gone(flip(url), "a changed signature");
    await gone(url.replace(/exp=(\d+)/, (_, n) => `exp=${Number(n) + 3600}`), "a later expiry");
    await gone(url.replace("for=candidate", "for=staff"), "another audience");
    const other = await k.account("Hari");
    const otherApp = await draftFor(other, await k.openRole());
    await gone(Documents.downloadLink(cv.id, "candidate", await candidateIdOf(otherApp)), "a signed link for someone who does not own the file");
    const realNow = Date.now;
    let old;
    try { Date.now = () => realNow() - 10 * 60 * 1000; old = Documents.downloadLink(cv.id, "candidate", await candidateIdOf(id)); } finally { Date.now = realNow; }
    await gone(old, "an expired link");
    refused(await call("GET", `${mine(c, id)}/documents/${cv.id}/link`, { token: other.token }), 404, null, "someone else's file");

    // After submitting, the hiring team gets its own link; it stops working when the member loses access.
    must(await call("POST", `${mine(c, id)}/submit`, { token: c.token, body: { consent: true, noticeVersion: await notice() } }), 200, "submit");
    const staffLink = must(await call("GET", `/hiring/applications/${id}/documents/${cv.id}/link`, { token }), 200, "staff link").url;
    assert.match(staffLink, /for=staff/);
    assert.equal((await fetch(origin() + staffLink)).status, 200);
    const recruiter = await k.staff("Indu", "recruiter");
    const forRecruiter = Documents.downloadLink(cv.id, "staff", recruiter.memberId);
    assert.equal((await fetch(origin() + forRecruiter)).status, 200, "an active member's link");
    must(await call("DELETE", `/hiring/team/${recruiter.memberId}`, { token }), 200, "remove the member");
    await gone(forRecruiter, "a removed member's link");
    refused(await call("DELETE", `${mine(c, id)}/documents/${cv.id}`, { token: c.token }), 409, "ALREADY_SUBMITTED", "remove a file after submitting");
});

test("a CV link: secure links to cloud storage only, required when the role asks for a CV, carried over, opened by the hiring team through a logged call, erased on request", async () => {
    const { token } = await k.owner();
    const role = await k.openRole({ extra: { cvRequired: true } });
    const c = await k.account("Lina");
    const id = await draftFor(c, role);
    const save = (body) => call("PATCH", mine(c, id), { token: c.token, body });
    for (const bad of ["http://drive.google.com/file/d/abc/view", "https://drive.google.com/drive/my-drive", "javascript:alert(1)", "https://127.0.0.1/cv.pdf",
        "https://user:secret@dropbox.com/s/cv.pdf", `https://example.com/${"x".repeat(600)}`]) {
        assert.equal(refused(await save({ cvLink: bad }), 400, null, bad.slice(0, 40)).details[0].field, "cvLink", bad.slice(0, 40));
    }
    const version = await notice();
    const submit = () => call("POST", `${mine(c, id)}/submit`, { token: c.token, body: { consent: true, noticeVersion: version } });
    const missing = refused(await submit(), 400, "INCOMPLETE", "no CV yet");
    assert.deepEqual(missing.details.map((d) => d.field), ["cvLink"]);

    const link = "https://drive.google.com/file/d/1AbCdEfGh/view?usp=sharing";
    const saved = must(await save({ cvLink: ` ${link} ` }), 200, "save the link");
    assert.equal(saved.form.cvLink, link);
    assert.equal(saved.form.cvService, "Google Drive");
    must(await submit(), 200, "submit with a CV link");

    // The record says where the CV is; the link itself comes from a call that is logged.
    const staffView = must(await call("GET", `/hiring/applications/${id}`, { token }), 200, "staff view");
    assert.deepEqual(staffView.cv, { service: "Google Drive", host: "drive.google.com" });
    assert.ok(!JSON.stringify(staffView).includes("1AbCdEfGh"), "the link is not in the record itself");
    const opened = must(await call("GET", `/hiring/applications/${id}/cv-link`, { token }), 200, "open the CV link");
    assert.equal(opened.url, link);
    assert.ok(await getDb().prepare("SELECT 1 AS x FROM hiring_audit WHERE action = 'cv_link.open' AND object_id = ?").get(id), "opening it is logged");
    const auditor = await k.staff("Audra", "auditor");
    refused(await call("GET", `/hiring/applications/${id}/cv-link`, { token: auditor.token }), 403, null, "an auditor");

    // The next application starts with the same link, and the export includes it.
    const second = must(await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: (await k.openRole()).slug } }), 201, "a second application");
    assert.equal(second.form.cvLink, link);
    const data = must(await call("GET", "/careers/me/export", { token: c.token }), 200, "export");
    assert.equal(data.profile.cvLink, link);
    assert.ok(data.applications.some((a) => a.cvLink === link));

    // Deleting the candidate's data removes the link everywhere.
    const asked = must(await call("POST", "/careers/me/privacy-requests", { token: c.token, body: { kind: "delete" } }), 201, "ask for deletion");
    must(await call("POST", `/hiring/privacy/requests/${asked.request.id}/resolve`, { token, body: { action: "complete", note: "Deleted as you asked." } }), 200, "complete the deletion");
    const left = await getDb().prepare("SELECT COUNT(*) AS n FROM applications WHERE cv_link <> '' AND candidate_id = ?").get(await candidateIdOf(id));
    assert.equal(Number(left.n), 0);
    assert.ok(!(await getDb().prepare("SELECT id FROM candidates WHERE cv_link <> '' AND id = ?").get(await candidateIdOf(id))));
    refused(await call("GET", `/hiring/applications/${id}/cv-link`, { token }), 404, null, "no link after deletion");
});

test("background: work authorisation is required, notice period and the rest are optional; reviewers see it, pay expectations stay with the people running the process, and it is exported and erased", async () => {
    const { token } = await k.owner();
    const manager = await k.staff("Hari", "hiring_manager");
    const role = await k.openRole({ members: [{ memberId: manager.memberId, duty: "hiring_manager" }] });
    const c = await k.account("Mira");
    const draft = must(await call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } }), 201, "start");
    const id = draft.id;
    assert.deepEqual(draft.form.details, { workAuthorisation: "", noticePeriod: "", availability: "", payExpectation: "", education: "", employment: "", publications: "", certifications: "" });
    const save = (body) => call("PATCH", mine(c, id), { token: c.token, body });
    must(await save({ phone: "+91 98765 11111", country: "IN", timezone: "Asia/Kolkata", experience: "Four years running member support and safety operations for a consumer app." }), 200, "contact");

    assert.equal(refused(await save({ details: { workAuthorisation: "citizen" } }), 400, null, "unknown choice").details[0].field, "details.workAuthorisation");
    assert.equal(refused(await save({ details: { noticePeriod: "tomorrow" } }), 400, null, "unknown notice").details[0].field, "details.noticePeriod");
    assert.equal(refused(await save({ details: { education: "x".repeat(2001) } }), 400, null, "too long").details[0].field, "details.education");
    refused(await save({ details: "yes" }), 400, null, "not an object");

    const version = await notice();
    const submit = () => call("POST", `${mine(c, id)}/submit`, { token: c.token, body: { consent: true, noticeVersion: version } });
    assert.deepEqual(refused(await submit(), 400, "INCOMPLETE", "no work authorisation").details.map((d) => d.field), ["details.workAuthorisation"]);

    // Saved a piece at a time, as the form does: earlier answers stay.
    must(await save({ details: { workAuthorisation: "needs_permit", noticePeriod: "1_month" } }), 200, "choices");
    const saved = must(await save({ details: { education: "B.Tech, Computer Science, Jadavpur University, 2019", employment: "Support lead, 2021 to now", payExpectation: "To discuss" } }), 200, "text");
    assert.equal(saved.form.details.workAuthorisation, "needs_permit");
    assert.equal(saved.form.details.noticePeriod, "1_month");
    assert.equal(saved.form.details.education, "B.Tech, Computer Science, Jadavpur University, 2019");
    must(await submit(), 200, "submit");

    const owner = must(await call("GET", `/hiring/applications/${id}`, { token }), 200, "owner view").candidate;
    assert.equal(owner.background.workAuthorisation, "I would need a visa or work permit");
    assert.equal(owner.background.noticePeriod, "About 1 month");
    assert.equal(owner.background.employment, "Support lead, 2021 to now");
    assert.equal(owner.payExpectation, "To discuss");
    const theirs = must(await call("GET", `/hiring/applications/${id}`, { token: manager.token }), 200, "hiring manager view").candidate;
    assert.equal(theirs.background.education, "B.Tech, Computer Science, Jadavpur University, 2019");
    assert.equal(theirs.payExpectation, undefined, "a hiring manager does not see pay expectations");
    const auditor = await k.staff("Ayan", "auditor");
    assert.equal(must(await call("GET", `/hiring/applications/${id}`, { token: auditor.token }), 200, "auditor view").candidate.background, undefined, "an auditor sees no content");

    const data = must(await call("GET", "/careers/me/export", { token: c.token }), 200, "export");
    const mineOut = data.applications.find((a) => a.ref === saved.ref || a.background?.payExpectation === "To discuss");
    assert.equal(mineOut.background.workAuthorisation, "I would need a visa or work permit");
    assert.equal(mineOut.background.payExpectation, "To discuss");

    const asked = must(await call("POST", "/careers/me/privacy-requests", { token: c.token, body: { kind: "delete" } }), 201, "ask for deletion");
    must(await call("POST", `/hiring/privacy/requests/${asked.request.id}/resolve`, { token, body: { action: "complete", note: "Deleted as you asked." } }), 200, "complete the deletion");
    assert.equal((await getDb().prepare("SELECT details FROM applications WHERE id = ?").get(id)).details, "{}");
});

test("messages and notifications: replies after submitting, a daily limit, and read receipts", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const c = await k.apply(role, "Jaya");
    const draft = await draftFor(c, await k.openRole());
    refused(await call("POST", `${mine(c, draft)}/messages`, { token: c.token, body: { body: "Hello before submitting" } }), 409, "NOT_ACTIVE", "message on a draft");
    refused(await call("POST", `${mine(c)}/messages`, { token: c.token, body: { body: "x" } }), 400, null, "too short");

    const inbox = must(await call("GET", "/careers/me/notifications", { token: c.token }), 200, "notifications");
    assert.ok(inbox.items.some((n) => n.type === "application_received" && n.title.includes(role.title)));
    assert.ok(inbox.unread >= 1);
    must(await call("POST", "/careers/me/notifications/read", { token: c.token }), 200, "read all");
    assert.equal(must(await call("GET", "/careers/me/notifications", { token: c.token }), 200).unread, 0);

    must(await call("POST", `/hiring/applications/${c.appId}/messages`, {
        token, body: { subject: "About your application", body: "Thank you for applying. We will write again within a week about the next step.", send: true }
    }), 201, "the team writes");
    let list = must(await call("GET", "/careers/me/applications", { token: c.token }), 200).items;
    assert.equal(list.find((a) => a.id === c.appId).unreadMessages, 1);
    let seen = await view(c);
    assert.equal(seen.messages.length, 1);
    assert.equal(seen.messages[0].read, false);
    assert.ok(!("author" in seen.messages[0]) && !("authorId" in seen.messages[0]), "the candidate does not see who wrote it");
    must(await call("POST", `${mine(c)}/messages/read`, { token: c.token }), 200, "mark read");
    list = must(await call("GET", "/careers/me/applications", { token: c.token }), 200).items;
    assert.equal(list.find((a) => a.id === c.appId).unreadMessages, 0);

    seen = must(await call("POST", `${mine(c)}/messages`, { token: c.token, body: { body: "Thank you, I look forward to it." } }), 201, "reply");
    assert.equal(seen.messages.at(-1).direction, "from_candidate");
    const staffInbox = must(await call("GET", "/hiring/notifications", { token }), 200).items;
    assert.ok(staffInbox.some((n) => n.type === "candidate_message" && n.refId === c.appId));
    for (let i = 0; i < 19; i++) must(await call("POST", `${mine(c)}/messages`, { token: c.token, body: { body: `Follow-up number ${i}` } }), 201, `reply ${i}`);
    refused(await call("POST", `${mine(c)}/messages`, { token: c.token, body: { body: "One too many" } }), 429, "RATE_LIMITED", "21st reply in a day");
});

test("saved roles: public roles only, no duplicates, and a listing that is taken down drops out", async () => {
    const role = await k.openRole();
    const c = await k.account("Kiran");
    let saved = must(await call("POST", "/careers/me/saved-roles", { token: c.token, body: { roleSlug: role.slug } }), 201, "save");
    assert.equal(saved.items.length, 1);
    assert.equal(saved.items[0].roleId, role.id);
    saved = must(await call("POST", "/careers/me/saved-roles", { token: c.token, body: { roleSlug: role.slug } }), 201, "save again");
    assert.equal(saved.items.length, 1, "no duplicate");
    refused(await call("POST", "/careers/me/saved-roles", { token: c.token, body: { roleSlug: (await k.draftRole()).slug } }), 404, null, "a draft role");
    assert.equal(must(await call("DELETE", `/careers/me/saved-roles/${role.id}`, { token: c.token }), 200, "unsave").items.length, 0);

    must(await call("POST", "/careers/me/saved-roles", { token: c.token, body: { roleSlug: role.slug } }), 201, "save once more");
    await getDb().prepare("UPDATE job_roles SET moderation_hold = 1 WHERE id = ?").run(role.id);
    saved = must(await call("GET", "/careers/me/saved-roles", { token: c.token }), 200, "list");
    assert.equal(saved.items.length, 0, "a held listing is not shown");
    assert.equal(saved.hidden, 1);
    await getDb().prepare("UPDATE job_roles SET moderation_hold = 0 WHERE id = ?").run(role.id);
});

test("your data: the export holds only your own records, and deleting with nothing submitted erases at once so the address can sign up again", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const asha = await k.apply(role, "Lata");
    const ben = await k.account("Mohan");
    must(await call("POST", `/hiring/applications/${asha.appId}/notes`, { token, body: { body: "Private reviewer note about Lata." } }), 201, "note");
    must(await call("POST", "/careers/me/saved-roles", { token: asha.token, body: { roleSlug: role.slug } }), 201, "save");

    const data = must(await call("GET", "/careers/me/export", { token: asha.token }), 200, "export");
    assert.equal(data.kind, "careers_data");
    assert.equal(data.account.email, asha.email);
    assert.equal(data.applications.length, 1);
    assert.equal(data.savedRoles.length, 1);
    assert.equal(data.consents.length, 1);
    assert.equal(data.consents[0].noticeVersion, k.noticeVersion());
    const text = JSON.stringify(data);
    for (const hidden of [ben.email, "Private reviewer note"]) assert.ok(!text.includes(hidden), `the export leaves out ${hidden}`);
    const keys = keysIn(data);
    for (const key of ["internal", "activity", "notes", "scorecards", "author"]) assert.ok(!keys.has(key), `the export has no ${key}`);
    const exported = await getDb().prepare("SELECT COUNT(*) AS n FROM hiring_audit WHERE action = 'candidate.export'").get();
    assert.ok(Number(exported.n) >= 1, "the export is logged");

    // Asking for something to be corrected needs to say what.
    refused(await call("POST", "/careers/me/privacy-requests", { token: asha.token, body: { kind: "correct", detail: "wrong" } }), 400, null, "correction without detail");
    must(await call("POST", "/careers/me/privacy-requests", { token: asha.token, body: { kind: "correct", detail: "My phone number has changed to +91 98111 22233." } }), 201, "correction");
    refused(await call("POST", "/careers/me/privacy-requests", { token: asha.token, body: { kind: "correct", detail: "And my time zone is now Europe/London." } }), 409, "REQUEST_OPEN", "a second open correction");

    // Ben has only a draft: deleting needs no review, so it happens at once and closes the account.
    const draft = await draftFor(ben, role);
    const gone = must(await call("POST", "/careers/me/privacy-requests", { token: ben.token, body: { kind: "delete" } }), 201, "delete everything");
    assert.equal(gone.erased, true);
    assert.equal(gone.accountClosed, true);
    assert.equal(gone.request.status, "completed");
    refused(await call("GET", "/careers/me", { token: ben.token }), 401, null, "the old session");
    refused(await call("POST", "/careers/auth/login", { body: { email: ben.email, password: PW } }), 401, null, "the old password");
    assert.ok(!(await getDb().prepare("SELECT id FROM applications WHERE id = ? AND erased_at IS NULL AND full_name <> ''").get(draft)), "the draft is gone");
    assert.ok(!(await getDb().prepare("SELECT id FROM careers_accounts WHERE email = ?").get(ben.email)), "the address is no longer stored");
    must(await call("POST", "/careers/auth/register", { body: { name: ben.name, email: ben.email, password: PW } }), 202, "sign up again");
    const back = must(await call("POST", "/careers/auth/login", { body: { email: ben.email, password: PW } }), 200, "sign in to the new account");
    assert.notEqual(back.account.id, ben.accountId);
    assert.equal(must(await call("GET", "/careers/me/applications", { token: back.token }), 200).items.length, 0, "a fresh start");

    // Asha has submitted: deletion waits for a person, but her application stops at once.
    const asked = must(await call("POST", "/careers/me/privacy-requests", { token: asha.token, body: { kind: "delete" } }), 201, "delete with a submitted application");
    assert.equal(asked.erased, false);
    assert.equal(asked.withdrawn, 1);
    assert.equal(asked.request.status, "received");
    assert.equal((await view(asha)).status, "withdrawn");
    refused(await call("POST", "/careers/me/privacy-requests", { token: asha.token, body: { kind: "delete" } }), 409, "REQUEST_OPEN", "a second deletion request");
    const requests = must(await call("GET", "/careers/me/privacy-requests", { token: asha.token }), 200, "requests");
    assert.equal(requests.items.length, 2);
    assert.equal(requests.kinds.find((x) => x.key === "delete").open, true);
    const staffInbox = must(await call("GET", "/hiring/notifications", { token }), 200).items;
    assert.ok(staffInbox.some((n) => n.type === "privacy_request"), "the privacy team is told");
});

test("with careers paused, listings and new applications stop, but people can still sign in, follow, withdraw and use their privacy rights", async () => {
    const { token, userId } = await k.owner();
    const role = await k.openRole();
    const c = await k.apply(role, "Nila");
    const other = await k.openRole();
    const draft = await draftFor(c, other);
    await Features.update("careers", { enabled: false }, userId);
    try {
        for (const [method, path, body] of [
            ["GET", "/careers/overview"], ["GET", "/careers/roles"], ["GET", `/careers/roles/${role.slug}`], ["GET", "/careers/sitemap.xml"],
            ["POST", "/careers/me/applications", { roleSlug: other.slug }], ["PATCH", mine(c, draft), { experience: "y".repeat(60) }],
            ["POST", `${mine(c, draft)}/submit`, { consent: true, noticeVersion: k.noticeVersion() }], ["POST", `${mine(c, draft)}/documents`, { kind: "cv", name: "cv.pdf", data: pdf().toString("base64") }],
            ["GET", "/careers/me/saved-roles"], ["POST", "/careers/me/saved-roles", { roleSlug: role.slug }]
        ]) refused(await call(method, path, { token: c.token, body }), 403, "FEATURE_OFF", `${method} ${path}`);

        must(await call("GET", "/careers/privacy-notice"), 200, "the privacy notice stays readable");
        const again = must(await call("POST", "/careers/auth/login", { body: { email: c.email, password: PW } }), 200, "sign in");
        must(await call("GET", "/careers/me", { token: again.token }), 200, "me");
        assert.equal(must(await call("GET", "/careers/me/applications", { token: again.token }), 200).items.length, 2);
        assert.equal((await view({ ...c, token: again.token })).status, "active");
        must(await call("POST", `${mine(c)}/messages`, { token: again.token, body: { body: "Is the process paused for now?" } }), 201, "reply");
        must(await call("GET", "/careers/me/notifications", { token: again.token }), 200, "notifications");
        must(await call("GET", "/careers/me/export", { token: again.token }), 200, "export");
        must(await call("GET", "/careers/me/privacy-requests", { token: again.token }), 200, "privacy requests");
        must(await call("DELETE", mine(c, draft), { token: again.token }), 200, "delete a draft");
        assert.equal(must(await call("POST", `${mine(c)}/withdraw`, { token: again.token }), 200, "withdraw").status, "withdrawn");
        // The hiring console keeps working, so the team can finish what is in progress.
        must(await call("GET", "/hiring/roles", { token }), 200, "console");
        must(await call("GET", `/hiring/applications/${c.appId}`, { token }), 200, "console application");
    } finally {
        await Features.update("careers", { enabled: true }, userId);
    }
    must(await call("GET", "/careers/roles"), 200, "listings are back");
});
