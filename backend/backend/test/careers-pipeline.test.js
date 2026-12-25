/**
 * The hiring pipeline over HTTP (routes/hiring.js, services/hiring/pipeline.js and messages.js): what the
 * hiring team does with a submitted application, and what the candidate sees of it.
 *
 * Who is who: the platform owner is a dating member whose console role (super_admin) holds hiring.admin
 * and reaches /api/hiring through the access.js bridge; other staff are careers accounts the owner
 * invites; candidates are careers accounts. No email provider is configured in this file, so no email is
 * sent and careers accounts need no email confirmation (services/mailer.js).
 */
// Before the app loads: a provider set in the shell or in a local .env is never used by these tests.
process.env.EMAIL_PROVIDER = "";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start, member, PW } = require("./helpers");
const { getDb } = require("../db");
const { acceptOffer } = require("./careers-support");

let api;
before(async () => { api = await start(); });
after(async () => { await api.stop(); });

const DAY = 864e5;
let seq = 0;
const next = () => { seq += 1; return seq; };
const inDays = (days) => new Date(Date.now() + days * DAY).toISOString();
const dateIn = (days) => inDays(days).slice(0, 10);

/** Asserts the status and returns the data; a failing step shows the response body. */
const must = (res, status, step = "") => {
    assert.equal(res.status, status, `${step} answered ${res.status}: ${JSON.stringify(res.body)}`);
    return res.data;
};
/** Asserts an error status (and code, when given) and returns the error. */
const refused = (res, status, code, step = "") => {
    assert.equal(res.status, status, `${step} answered ${res.status}: ${JSON.stringify(res.body)}`);
    if (code) assert.equal(res.error?.code, code, step);
    return res.error;
};

// ---------------- People ----------------

let boss = null;
/** The platform owner: a dating member whose console role holds hiring.admin (services/hiring/access.js). */
const owner = () => boss || (boss = (async () => {
    const m = await member(api.call);
    await getDb().prepare("UPDATE users SET role = 'super_admin' WHERE id = ?").run(m.id);
    const me = must(await api.call("GET", "/hiring/me", { token: m.token }), 200, "owner bridge");
    assert.equal(me.actor.role, "owner");
    return { token: m.token, memberId: me.actor.id, name: me.actor.name };
})());

/** A careers account, registered and signed in. `first` is the first name that message templates use. */
const account = async (first) => {
    const i = next();
    const name = `${first} Tester${i}`;
    const email = `${first.toLowerCase()}.${i}.${crypto.randomBytes(3).toString("hex")}@example.com`;
    must(await api.call("POST", "/careers/auth/register", { body: { name, email, password: PW } }), 202, "register");
    const session = must(await api.call("POST", "/careers/auth/login", { body: { email, password: PW } }), 200, "sign in");
    return { token: session.token, email, name, first };
};

const team = new Map();
/** A hiring-team member with this hiring role, invited by the owner and accepted. One per first name, shared by the tests. */
const staff = (first, role) => {
    if (!team.has(first)) {
        team.set(first, (async () => {
            const { token } = await owner();
            const person = await account(first);
            const invite = must(await api.call("POST", "/hiring/team", { token, body: { email: person.email, name: person.name, role } }), 201, `invite ${first}`);
            const inviteToken = new URL(invite.inviteUrl).pathname.split("/").pop();
            must(await api.call("POST", `/careers/invitations/${inviteToken}/accept`, { token: person.token }), 200, `${first} accepts`);
            return { ...person, memberId: invite.member.id, role };
        })());
    }
    return team.get(first);
};

// ---------------- Roles and applications ----------------

const LISTING = {
    family: "engineering", level: "mid", employmentType: "full_time", workMode: "remote",
    locations: [{ country: "IN", timezone: "Asia/Kolkata" }],
    summary: "Build and run the backend services behind Sambandh Setu, with care for reliability, privacy and the people who use them.",
    responsibilities: ["Design, build and run backend services", "Review code and share what you learn", "Improve monitoring and incident response"],
    requirements: ["Three or more years of backend development", "Working knowledge of SQL databases"],
    outcomes: ["Services that are reliable and easy to change"], preferred: ["Experience with Node.js"],
    reportsTo: "Engineering manager", hours: "40 hours a week", startTiming: "Within two months",
    contactEmail: "hiring@example.com", cvRequired: false
};

/**
 * An open role owned by the platform owner, with approved pay and two scorecard criteria, published
 * through the normal approval steps. Each role has its own title, so none looks like a duplicate.
 * `stages` and `members` (the role's hiring team) are saved before the role is submitted.
 */
const openRole = async ({ stages, members, openings } = {}) => {
    const { token } = await owner();
    const role = must(await api.call("POST", "/hiring/roles", {
        token, body: { ...LISTING, title: `Backend engineer ${next()}`, deadline: dateIn(60), ...(openings ? { openings } : {}) }
    }), 201, "create role");
    const at = `/hiring/roles/${role.id}`;
    must(await api.call("PUT", `${at}/pay`, { token, body: { pay: [{ country: "IN", kind: "salary", currency: "INR", min: 1800000, max: 2600000, period: "year" }] } }), 200, "pay");
    must(await api.call("POST", `${at}/pay/approve`, { token }), 200, "approve pay");
    must(await api.call("PUT", `${at}/criteria`, { token, body: { criteria: [{ name: "Problem solving" }, { name: "Communication" }] } }), 200, "criteria");
    if (stages) must(await api.call("PUT", `${at}/stages`, { token, body: { stages } }), 200, "stages");
    if (members) must(await api.call("PUT", `${at}/team`, { token, body: { team: members } }), 200, "hiring team");
    for (const action of ["submit", "approve", "publish"]) must(await api.call("POST", `${at}/transition`, { token, body: { action } }), 200, action);
    const live = must(await api.call("GET", at, { token }), 200, "role");
    assert.equal(live.status, "open");
    return live;
};

let noticeVersion = null;
/** A candidate who applied to `role`: a draft, their details, consent to the current privacy notice, submitted. */
const apply = async (role, first) => {
    noticeVersion = noticeVersion || must(await api.call("GET", "/careers/privacy-notice"), 200, "privacy notice").version;
    const c = await account(first);
    const draft = must(await api.call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } }), 201, "start application");
    const at = `/careers/me/applications/${draft.id}`;
    must(await api.call("PATCH", at, {
        token: c.token,
        body: {
            phone: `+91 98${String(10000000 + next()).slice(-8)}`, country: "IN", timezone: "Asia/Kolkata",
            experience: "Five years building and running web services in Node.js and PostgreSQL for consumer products.", details: { workAuthorisation: "yes" }
        }
    }), 200, "save application");
    must(await api.call("POST", `${at}/submit`, { token: c.token, body: { consent: true, noticeVersion } }), 200, "submit application");
    return { ...c, appId: draft.id };
};

// ---------------- Hiring console helpers ----------------

const openApp = async (token, id) => must(await api.call("GET", `/hiring/applications/${id}`, { token }), 200, "open application");
const stageOf = (app, kind) => app.stages.find((s) => s.kind === kind).id;
const move = (token, id, body) => api.call("POST", `/hiring/applications/${id}/move`, { token, body });
const decide = (token, id, body) => api.call("POST", `/hiring/applications/${id}/decision`, { token, body });
const interviewAt = (panel, extra = {}) => ({
    title: "Technical interview", kind: "interview", mode: "video", startsAt: inDays(3), durationMin: 60, timezone: "Asia/Kolkata",
    location: "Video call", instructions: "The joining link arrives a day before.", panel, ...extra
});
const staffInbox = async (token) => must(await api.call("GET", "/hiring/notifications", { token }), 200, "staff notifications").items;
const inbox = async (c) => must(await api.call("GET", "/careers/me/notifications", { token: c.token }), 200, "candidate notifications").items;
const candidateView = async (c) => must(await api.call("GET", `/careers/me/applications/${c.appId}`, { token: c.token }), 200, "candidate view");
const myInterviews = async (person) => must(await api.call("GET", "/hiring/interviews/mine", { token: person.token }), 200, "my interviews").items;
const scorecard = (role, extra = {}) => ({
    recommendation: "yes", summary: "Solved the design task cleanly and explained the trade-offs well.",
    ratings: [
        { criterionId: role.criteria[0].id, score: 3, evidence: "Broke the problem into small steps and tested each one." },
        { criterionId: role.criteria[1].id, score: 4, evidence: "Explained the caching choice clearly when asked." }
    ],
    submit: true, ...extra
});
const OFFER_REASON = "The hiring panel agreed at the final review.";

// ---------------- Lists and boards ----------------

test("the application list and a role's board show only applications in the viewer's scope", async () => {
    const { token } = await owner();
    const ravi = await staff("Ravi", "recruiter");
    const imran = await staff("Imran", "interviewer");
    const assigned = await openRole({ members: [{ memberId: ravi.memberId, duty: "recruiter" }] });
    const elsewhere = await openRole();
    const anita = await apply(assigned, "Anita");
    const bina = await apply(elsewhere, "Bina");
    const list = (who, query = "") => api.call("GET", `/hiring/applications${query}`, { token: who });

    // A recruiter sees the applications of the roles they recruit for, and nothing else.
    const theirs = must(await list(ravi.token, `?role=${assigned.id}`), 200, "recruiter list");
    assert.deepEqual(theirs.items.map((i) => i.id), [anita.appId]);
    assert.equal(theirs.items[0].name, anita.name);
    assert.equal(theirs.items[0].recruiter, ravi.name, "new applications go to the role's recruiter");
    assert.equal(theirs.items[0].stage.kind, "applied");
    assert.equal(must(await list(ravi.token, `?role=${elsewhere.id}`), 200).total, 0);
    const everything = must(await list(ravi.token, "?pageSize=100"), 200).items.map((i) => i.id);
    assert.ok(everything.includes(anita.appId));
    assert.ok(!everything.includes(bina.appId));
    refused(await api.call("GET", `/hiring/applications/${bina.appId}`, { token: ravi.token }), 404, "NOT_FOUND", "another role's application");
    assert.ok(must(await list(ravi.token, "?recruiter=me&pageSize=100"), 200).items.some((i) => i.id === anita.appId));

    // The platform owner sees every role; filters narrow the list.
    assert.deepEqual(must(await list(token, `?role=${elsewhere.id}`), 200).items.map((i) => i.id), [bina.appId]);
    assert.deepEqual(must(await list(token, `?q=${encodeURIComponent(bina.name)}`), 200).items.map((i) => i.id), [bina.appId]);

    // A board has one column per stage, holds active applications only, and opens only for roles in scope.
    must(await move(ravi.token, anita.appId, { stageId: stageOf(await openApp(ravi.token, anita.appId), "review") }), 200, "recruiter moves");
    const board = must(await api.call("GET", `/hiring/roles/${assigned.id}/board`, { token: ravi.token }), 200, "board");
    assert.deepEqual(board.stages.map((s) => s.kind), ["applied", "eligibility", "review", "assessment", "interview", "decision", "offer"]);
    const column = (kind) => board.stages.find((s) => s.kind === kind);
    assert.equal(column("applied").count, 0);
    assert.equal(column("review").count, 1);
    assert.deepEqual(column("review").items.map((i) => i.id), [anita.appId]);
    refused(await api.call("GET", `/hiring/roles/${elsewhere.id}/board`, { token: ravi.token }), 404, "NOT_FOUND", "board of another role");

    // Interviewers reach applications only through their own panels; a candidate account is not staff at all.
    refused(await list(imran.token), 403, "FORBIDDEN", "interviewer list");
    refused(await api.call("GET", `/hiring/roles/${assigned.id}/board`, { token: imran.token }), 403, "FORBIDDEN", "interviewer board");
    refused(await list(anita.token), 404, "NOT_FOUND", "candidate list");
});

// ---------------- Stages ----------------

test("moving to Decision or Offer needs a submitted scorecard or a written reason", async () => {
    const { token, name } = await owner();
    const role = await openRole();
    const kavya = await apply(role, "Kavya");
    let app = await openApp(token, kavya.appId);
    must(await move(token, kavya.appId, { stageId: stageOf(app, "review") }), 200, "to review");
    for (const kind of ["decision", "offer"]) {
        refused(await move(token, kavya.appId, { stageId: stageOf(app, kind) }), 409, "SCORECARD_NEEDED", kind);
        refused(await move(token, kavya.appId, { stageId: stageOf(app, kind), withoutScorecardReason: "No time." }), 409, "SCORECARD_NEEDED", `${kind} with a short reason`);
    }
    assert.equal((await openApp(token, kavya.appId)).stage.kind, "review");

    const reason = "The pair-programming exercise already covered every criterion.";
    app = must(await move(token, kavya.appId, { stageId: stageOf(app, "decision"), withoutScorecardReason: reason }), 200, "with a reason");
    assert.equal(app.stage.kind, "decision");
    const step = app.history.at(-1);
    assert.deepEqual([step.type, step.from, step.to, step.note, step.by], ["stage", "Recruiter review", "Decision", reason, name]);
    // The append-only log records that a reason was given; the text stays in the history, which erasure clears.
    const logged = must(await api.call("GET", `/hiring/audit?action=application.stage&objectId=${kavya.appId}`, { token }), 200, "audit").items;
    assert.equal(logged.find((e) => e.detail.to === "Decision").detail.withoutScorecard, true);
    assert.ok(!JSON.stringify(logged).includes(reason));
    refused(await move(token, kavya.appId, { stageId: stageOf(app, "decision") }), 409, "CONFLICT", "the stage it is already in");
    refused(await move(token, kavya.appId, { stageId: role.id }), 400, "VALIDATION_ERROR", "not a stage of this role");

    // A pipeline without a scorecard stage has no gate.
    const plain = await openRole({
        stages: [
            { kind: "applied", name: "Applied", candidateLabel: "Application received" },
            { kind: "review", name: "Hiring manager review", candidateLabel: "Being reviewed" },
            { kind: "decision", name: "Decision", candidateLabel: "Final decision" }
        ]
    });
    const lena = await apply(plain, "Lena");
    must(await move(token, lena.appId, { stageId: stageOf(await openApp(token, lena.appId), "decision") }), 200, "no scorecard stage in the pipeline");

    // Moving to Offer is a decision: a hiring manager may make it, while other moves need applications.manage.
    const hema = await staff("Hema", "hiring_manager");
    const managed = await openRole({ members: [{ memberId: hema.memberId, duty: "hiring_manager" }] });
    const mona = await apply(managed, "Mona");
    app = await openApp(hema.token, mona.appId);
    refused(await move(hema.token, mona.appId, { stageId: stageOf(app, "review") }), 403, "FORBIDDEN", "hiring manager to review");
    must(await move(hema.token, mona.appId, { stageId: stageOf(app, "offer"), withoutScorecardReason: OFFER_REASON }), 200, "hiring manager to offer");
});

test("the candidate hears about a move only when the step they see changes", async () => {
    const { token } = await owner();
    const role = await openRole();
    const divya = await apply(role, "Divya");
    const moves = async () => (await inbox(divya)).filter((x) => x.type === "stage" && x.refId === divya.appId).map((x) => x.title);
    const app = await openApp(token, divya.appId);
    assert.deepEqual(await moves(), []);

    must(await move(token, divya.appId, { stageId: stageOf(app, "eligibility"), note: "Meets every essential requirement." }), 200, "to eligibility");
    assert.deepEqual(await moves(), [`Your application for ${role.title} moved to: Being reviewed`]);
    // Eligibility review and Recruiter review are both "Being reviewed" to the candidate.
    must(await move(token, divya.appId, { stageId: stageOf(app, "review") }), 200, "to review");
    assert.equal((await moves()).length, 1);
    must(await move(token, divya.appId, { stageId: stageOf(app, "interview") }), 200, "to interview");
    const titles = await moves();
    assert.equal(titles.length, 2);
    assert.ok(titles.includes(`Your application for ${role.title} moved to: Interviews`));

    // The candidate sees their step and timeline in candidate words, never internal stage names or notes.
    const mine = await candidateView(divya);
    assert.equal(mine.stage, "Interviews");
    assert.deepEqual(mine.timeline.map((s) => s.title), ["Application received", "Being reviewed", "Interviews"]);
    const text = JSON.stringify(mine);
    for (const internal of ["Eligibility review", "Recruiter review", "Meets every essential requirement."]) assert.ok(!text.includes(internal), internal);
    // Staff see every move.
    const history = (await openApp(token, divya.appId)).history.filter((h) => h.type === "stage");
    assert.deepEqual(history.map((h) => h.to), ["Eligibility review", "Recruiter review", "Interview"]);
});

// ---------------- Decisions ----------------

test("not selected needs a listed reason and written evidence; hired and offer declined need the Offer stage", async () => {
    const { token, name } = await owner();
    const role = await openRole({ openings: 1 });
    const ana = await apply(role, "Ana");
    const ben = await apply(role, "Ben");
    const cai = await apply(role, "Cai");

    for (const outcome of ["hired", "offer_declined"]) refused(await decide(token, ana.appId, { outcome, reason: "timing" }), 409, "WRONG_STAGE", outcome);
    refused(await decide(token, ana.appId, { outcome: "rejected" }), 400, "VALIDATION_ERROR", "unknown outcome");
    const evidence = "Needs more experience running production services at this level.";
    assert.equal(refused(await decide(token, ana.appId, { outcome: "not_selected", note: evidence }), 400, "VALIDATION_ERROR").details[0].field, "reason");
    assert.equal(refused(await decide(token, ana.appId, { outcome: "not_selected", reason: "personality", note: evidence }), 400, "VALIDATION_ERROR").details[0].field, "reason");
    assert.equal(refused(await decide(token, ana.appId, { outcome: "not_selected", reason: "experience_level", note: "No." }), 400, "VALIDATION_ERROR").details[0].field, "note");

    // An interview still to come is cancelled by the decision.
    must(await api.call("POST", `/hiring/applications/${ana.appId}/interviews`, { token, body: interviewAt([]) }), 201, "schedule");
    let app = must(await decide(token, ana.appId, { outcome: "not_selected", reason: "experience_level", note: evidence }), 200, "not selected");
    assert.equal(app.status, "not_selected");
    assert.deepEqual([app.decision.code, app.decision.note, app.decision.by], ["experience_level", evidence, name]);
    assert.equal(app.interviews[0].status, "cancelled");
    assert.equal(app.history.at(-1).type, "decision");
    assert.equal(app.roleFilled, false);
    refused(await decide(token, ana.appId, { outcome: "not_selected", reason: "duplicate", note: evidence }), 409, "NOT_ACTIVE", "decided twice");
    // The candidate is told there is a decision, never the internal reason or evidence.
    assert.ok((await inbox(ana)).some((x) => x.type === "decision" && x.refId === ana.appId));
    const seen = await candidateView(ana);
    assert.equal(seen.statusName, "Not selected");
    assert.equal(seen.interviews.length, 0);
    for (const internal of [evidence, "experience_level", "Experience does not match"]) assert.ok(!JSON.stringify(seen).includes(internal), internal);
    // Closed applications leave the board.
    const board = must(await api.call("GET", `/hiring/roles/${role.id}/board`, { token }), 200, "board");
    assert.ok(!board.stages.flatMap((s) => s.items).some((i) => i.id === ana.appId));

    // Hired, from the Offer stage. The answer says the openings are filled; the role stays open until a person closes it.
    app = await openApp(token, ben.appId);
    must(await move(token, ben.appId, { stageId: stageOf(app, "offer"), withoutScorecardReason: OFFER_REASON }), 200, "to offer");
    // Hired needs an accepted offer (careers-offers.test.js covers offers in full).
    refused(await decide(token, ben.appId, { outcome: "hired" }), 409, "OFFER_NOT_ACCEPTED", "hired without an offer");
    await acceptOffer(api, token, ben.appId, { candidate: ben });
    app = must(await decide(token, ben.appId, { outcome: "hired" }), 200, "hired");
    assert.equal(app.status, "hired");
    assert.equal(app.roleFilled, true);
    assert.equal(must(await api.call("GET", `/hiring/roles/${role.id}`, { token }), 200).status, "open");

    // Offer declined, from the Offer stage, with one of the listed reasons.
    must(await move(token, cai.appId, { stageId: stageOf(app, "offer"), withoutScorecardReason: OFFER_REASON }), 200, "to offer");
    refused(await decide(token, cai.appId, { outcome: "offer_declined" }), 400, "VALIDATION_ERROR", "no reason");
    app = must(await decide(token, cai.appId, { outcome: "offer_declined", reason: "another_offer" }), 200, "offer declined");
    assert.deepEqual([app.status, app.decision.reason], ["offer_declined", "Accepted another offer"]);
});

test("a decision can be reopened with a reason; a withdrawn application stays withdrawn", async () => {
    const { token, name } = await owner();
    const role = await openRole();
    const esha = await apply(role, "Esha");
    const faiz = await apply(role, "Faiz");
    const reopen = (id, body) => api.call("POST", `/hiring/applications/${id}/reopen`, { token, body });
    let app = await openApp(token, esha.appId);
    must(await move(token, esha.appId, { stageId: stageOf(app, "review") }), 200, "to review");
    refused(await reopen(esha.appId, { reason: "The candidate asked us to look again." }), 409, "WRONG_STATUS", "still active");
    must(await decide(token, esha.appId, { outcome: "not_selected", reason: "essential_requirement", note: "No evidence of SQL experience in the application." }), 200, "not selected");

    refused(await reopen(esha.appId, {}), 400, "VALIDATION_ERROR", "no reason");
    refused(await reopen(esha.appId, { reason: "Asked." }), 400, "VALIDATION_ERROR", "reason too short");
    const why = "The candidate sent evidence of SQL work we missed.";
    app = must(await reopen(esha.appId, { reason: why }), 200, "reopen");
    assert.equal(app.status, "active");
    assert.equal(app.decision, null);
    assert.equal(app.stage.kind, "review", "back in the stage it was decided in");
    const last = app.history.at(-1);
    assert.deepEqual([last.type, last.by, last.note], ["reopened", name, why]);
    assert.ok((await inbox(esha)).some((x) => x.title === `Your application for ${role.title} is being looked at again`));
    const mine = await candidateView(esha);
    assert.deepEqual([mine.status, mine.canWithdraw], ["active", true]);

    // A withdrawal is the candidate's choice: staff cannot reopen it or decide on it.
    must(await api.call("POST", `/careers/me/applications/${faiz.appId}/withdraw`, { token: faiz.token, body: { reason: "I accepted another offer." } }), 200, "withdraw");
    refused(await reopen(faiz.appId, { reason: "We would still like to talk to them." }), 409, "WRONG_STATUS", "withdrawn");
    refused(await decide(token, faiz.appId, { outcome: "not_selected", reason: "no_response", note: "Did not reply to two messages." }), 409, "NOT_ACTIVE", "decide after withdrawal");
});

// ---------------- Interviews ----------------

test("interviews: a panel, the conflict question first, the candidate's answer, and cancelling", async () => {
    const { token } = await owner();
    const imran = await staff("Imran", "interviewer");
    const isha = await staff("Isha", "interviewer");
    const role = await openRole();
    const nisha = await apply(role, "Nisha");
    const schedule = (body, who = token) => api.call("POST", `/hiring/applications/${nisha.appId}/interviews`, { token: who, body });

    // Checked before anything is saved.
    refused(await schedule(interviewAt([imran.memberId], { startsAt: inDays(-1) })), 400, "VALIDATION_ERROR", "in the past");
    refused(await schedule(interviewAt([imran.memberId], { timezone: "Mars/Olympus" })), 400, "VALIDATION_ERROR", "time zone");
    refused(await schedule(interviewAt([crypto.randomBytes(12).toString("hex")])), 400, "VALIDATION_ERROR", "not on the hiring team");
    refused(await schedule(interviewAt(Array.from({ length: 9 }, () => crypto.randomBytes(12).toString("hex")))), 400, "VALIDATION_ERROR", "more than 8 people");
    refused(await schedule(interviewAt([]), imran.token), 403, "FORBIDDEN", "interviewers do not schedule");
    assert.equal((await openApp(token, nisha.appId)).interviews.length, 0);

    let app = must(await schedule(interviewAt([imran.memberId, isha.memberId])), 201, "schedule");
    const iv = app.interviews[0];
    assert.deepEqual([iv.status, iv.candidateResponse, iv.timezone], ["scheduled", "waiting", "Asia/Kolkata"]);
    assert.deepEqual(iv.panel.map((p) => p.conflict), ["unanswered", "unanswered"]);
    assert.ok((await staffInbox(imran.token)).some((x) => x.type === "interview_assigned" && x.refId === iv.id));
    assert.ok((await inbox(nisha)).some((x) => x.type === "interview" && x.refId === nisha.appId));
    let mine = await candidateView(nisha);
    assert.deepEqual(mine.interviews.map((i) => [i.id, i.response]), [[iv.id, "waiting"]]);

    // Until they answer the conflict question, a panel member does not see who the candidate is.
    assert.equal((await myInterviews(imran)).find((x) => x.id === iv.id).candidate, "");
    let theirs = await openApp(imran.token, nisha.appId);
    assert.equal(theirs.candidate.name, "Hidden until you answer the conflict question");
    assert.deepEqual(theirs.conflictQuestion, [iv.id]);
    assert.equal(theirs.can.score, false);
    must(await api.call("POST", `/hiring/interviews/${iv.id}/conflict`, { token: imran.token, body: { conflict: "none" } }), 200, "no conflict");
    theirs = await openApp(imran.token, nisha.appId);
    assert.equal(theirs.candidate.name, nisha.name);
    assert.equal(theirs.candidate.email, undefined, "interviewers never see contact details");
    assert.equal(theirs.contactHidden, true);
    assert.equal(theirs.can.score, true);
    assert.equal((await myInterviews(imran)).find((x) => x.id === iv.id).candidate, nisha.name);

    // A declared conflict ends that person's access and tells the recruiter.
    must(await api.call("POST", `/hiring/interviews/${iv.id}/conflict`, { token: isha.token, body: { conflict: "declared", note: "We worked together last year." } }), 200, "declare");
    refused(await api.call("GET", `/hiring/applications/${nisha.appId}`, { token: isha.token }), 404, "NOT_FOUND", "after declaring");
    assert.ok(!(await myInterviews(isha)).some((x) => x.id === iv.id));
    refused(await api.call("POST", `/hiring/interviews/${iv.id}/conflict`, { token: isha.token, body: { conflict: "none" } }), 409, "CONFLICT", "taking it back");
    assert.ok((await staffInbox(token)).some((x) => x.type === "interview_conflict" && x.refId === nisha.appId));
    const seat = (await openApp(token, nisha.appId)).interviews[0].panel.find((p) => p.memberId === isha.memberId);
    assert.deepEqual([seat.conflict, seat.conflictNote], ["declared", "We worked together last year."]);

    // The candidate asks for another time, the recruiter moves it, the candidate accepts.
    const respond = (body) => api.call("POST", `/careers/me/interviews/${iv.id}/respond`, { token: nisha.token, body });
    refused(await respond({ response: "change_requested" }), 400, "VALIDATION_ERROR", "without saying which times work");
    const times = "Any weekday after 4 pm IST works for me.";
    mine = must(await respond({ response: "change_requested", note: times }), 200, "ask for a change");
    assert.equal(mine.interviews[0].response, "change_requested");
    app = await openApp(token, nisha.appId);
    assert.deepEqual([app.interviews[0].candidateResponse, app.interviews[0].candidateNote], ["change_requested", times]);
    assert.ok((await staffInbox(token)).some((x) => x.type === "interview_response" && x.title === "New time requested: Technical interview"));
    app = must(await api.call("PATCH", `/hiring/interviews/${iv.id}`, { token, body: { startsAt: inDays(5) } }), 200, "new time");
    assert.equal(app.interviews[0].candidateResponse, "waiting", "a new time needs a new answer");
    assert.ok((await inbox(nisha)).some((x) => x.title === "New details for Technical interview: please confirm"));
    mine = must(await respond({ response: "accepted" }), 200, "accept");
    assert.equal(mine.interviews[0].response, "accepted");
    assert.ok((await staffInbox(token)).some((x) => x.type === "interview_response" && x.title === "Confirmed: Technical interview"));

    // Cancelling tells the candidate and the panel, and the seat no longer opens the application.
    app = must(await api.call("PATCH", `/hiring/interviews/${iv.id}`, { token, body: { status: "cancelled" } }), 200, "cancel");
    assert.equal(app.interviews[0].status, "cancelled");
    assert.ok((await inbox(nisha)).some((x) => x.title === "Cancelled: Technical interview"));
    assert.ok((await staffInbox(imran.token)).some((x) => x.type === "interview_cancelled" && x.refId === iv.id));
    assert.equal((await candidateView(nisha)).interviews.length, 0);
    refused(await respond({ response: "accepted" }), 404, "NOT_FOUND", "answer a cancelled interview");
    refused(await api.call("GET", `/hiring/applications/${nisha.appId}`, { token: imran.token }), 404, "NOT_FOUND", "panel of a cancelled interview");
    refused(await api.call("PATCH", `/hiring/interviews/${iv.id}`, { token, body: { status: "cancelled" } }), 409, "CONFLICT", "cancel twice");
});

test("panel seats and assignments go only to people who can open the application", async () => {
    const { token } = await owner();
    const rekha = await staff("Rekha", "recruiter");
    const role = await openRole();
    const zoya = await apply(role, "Zoya");
    const at = `/hiring/applications/${zoya.appId}`;

    // Rekha recruits for other roles. She cannot open this application, so she is not given a seat or the application.
    refused(await api.call("GET", at, { token: rekha.token }), 404, "NOT_FOUND", "outside her roles");
    assert.equal(refused(await api.call("POST", `${at}/interviews`, { token, body: interviewAt([rekha.memberId]) }), 400, "VALIDATION_ERROR", "panel seat").details[0].field, "panel");
    assert.equal(refused(await api.call("PATCH", at, { token, body: { recruiterId: rekha.memberId } }), 400, "VALIDATION_ERROR", "assignment").details[0].field, "recruiterId");
    assert.equal((await openApp(token, zoya.appId)).interviews.length, 0);

    // On the role's hiring team she can interview, score and take it over.
    must(await api.call("PUT", `/hiring/roles/${role.id}/team`, { token, body: { team: [{ memberId: rekha.memberId, duty: "interviewer" }] } }), 200, "add to the team");
    const interviewId = must(await api.call("POST", `${at}/interviews`, { token, body: interviewAt([rekha.memberId]) }), 201, "schedule").interviews[0].id;
    must(await api.call("POST", `/hiring/interviews/${interviewId}/conflict`, { token: rekha.token, body: { conflict: "none" } }), 200, "no conflict");
    const scored = must(await api.call("PUT", `${at}/scorecard`, { token: rekha.token, body: scorecard(role, { interviewId }) }), 200, "scorecard");
    assert.equal(scored.myScorecards[0].status, "submitted");
    must(await api.call("PATCH", at, { token, body: { recruiterId: rekha.memberId } }), 200, "assign");
    assert.ok((await staffInbox(rekha.token)).some((x) => x.type === "application_assigned" && x.refId === zoya.appId));
});

// ---------------- Scorecards ----------------

test("scorecards: complete before submitting, fixed once submitted, others hidden until yours is in", async () => {
    const { token } = await owner();
    const imran = await staff("Imran", "interviewer");
    const isha = await staff("Isha", "interviewer");
    const role = await openRole();
    const pooja = await apply(role, "Pooja");
    const interviewId = must(await api.call("POST", `/hiring/applications/${pooja.appId}/interviews`, { token, body: interviewAt([imran.memberId, isha.memberId]) }), 201, "schedule").interviews[0].id;
    for (const p of [imran, isha]) must(await api.call("POST", `/hiring/interviews/${interviewId}/conflict`, { token: p.token, body: { conflict: "none" } }), 200, "no conflict");
    const save = (who, body) => api.call("PUT", `/hiring/applications/${pooja.appId}/scorecard`, { token: who.token, body });
    const complete = scorecard(role, { interviewId });
    const [solving] = role.criteria;

    const field = async (body, expected) => {
        assert.equal(refused(await save(imran, body), 400, "VALIDATION_ERROR", expected).details[0]?.field, expected);
    };
    await field({ ...complete, interviewId: undefined }, "interviewId");
    await field({ ...complete, recommendation: undefined }, "recommendation");
    await field({ ...complete, ratings: [] }, "ratings");
    await field({ ...complete, ratings: [{ criterionId: solving.id, score: 3, evidence: "Good." }] }, "ratings");
    await field({ ...complete, ratings: [{ criterionId: solving.id, score: 5, evidence: "Broke the problem into small steps." }] }, "ratings");
    await field({ ...complete, ratings: [{ criterionId: role.id, score: 3, evidence: "Broke the problem into small steps." }] }, "ratings");
    await field({ ...complete, summary: "Good fit." }, "summary");

    // A draft may be half done, and it does not count as a submitted scorecard.
    let app = must(await save(imran, { interviewId, recommendation: "yes", ratings: [{ criterionId: solving.id, score: 3 }] }), 200, "draft");
    assert.deepEqual(app.myScorecards.map((s) => s.status), ["draft"]);
    refused(await move(token, pooja.appId, { stageId: stageOf(app, "decision") }), 409, "SCORECARD_NEEDED", "a draft is not enough");

    app = must(await save(imran, complete), 200, "submit");
    assert.deepEqual(app.myScorecards.map((s) => s.status), ["submitted"]);
    refused(await save(imran, { ...complete, recommendation: "strong_yes" }), 409, "ALREADY_SUBMITTED", "change after submitting");
    assert.ok((await staffInbox(token)).some((x) => x.type === "scorecard" && x.refId === pooja.appId));

    // Isha still owes hers, so Imran's stays hidden from her; she sees only that one exists.
    let hers = await openApp(isha.token, pooja.appId);
    assert.deepEqual([hers.scorecards, hers.scorecardsHidden, hers.scorecardCount], [[], 1, 1]);
    hers = must(await save(isha, { ...complete, recommendation: "mixed", summary: "Good design sense; the testing approach needs more depth." }), 200, "Isha submits");
    assert.deepEqual(hers.scorecards.map((s) => s.reviewer.id), [imran.memberId]);
    assert.equal(hers.scorecardsHidden, 0);
    assert.deepEqual((await openApp(imran.token, pooja.appId)).scorecards.map((s) => s.reviewer.id), [isha.memberId]);
    // The recruiter, who is not on the panel, sees both.
    app = await openApp(token, pooja.appId);
    assert.deepEqual(app.scorecards.map((s) => s.recommendation).sort(), ["mixed", "yes"]);
    assert.equal(app.scorecards.find((s) => s.reviewer.id === imran.memberId).ratings[0].evidence, complete.ratings[0].evidence);

    // With a submitted scorecard, Decision needs no extra reason.
    must(await move(token, pooja.appId, { stageId: stageOf(app, "decision") }), 200, "to decision");
});

// ---------------- Messages ----------------

test("messages: templates fill in the details, unfinished text is refused, drafts stay private, email copies are off by default", async () => {
    const { token } = await owner();
    const role = await openRole();
    const ritu = await apply(role, "Ritu");
    const at = `/hiring/applications/${ritu.appId}`;

    const templates = must(await api.call("GET", `${at}/templates`, { token }), 200, "templates").items;
    const update = templates.find((t) => t.key === "stage_update");
    assert.equal(update.subject, `Your application for ${role.title}`);
    assert.ok(update.body.startsWith(`Hello ${ritu.first},`));
    assert.ok(update.body.includes("has moved to: Application received."), "the step the candidate sees");
    assert.ok(update.body.includes("[What happens next, and when they will hear from you]"), "left for a person to write");
    assert.ok(templates.find((t) => t.key === "interview_invite").body.includes("When: [when]"), "no interview scheduled yet");

    const send = (body) => api.call("POST", `${at}/messages`, { token, body: { ...body, send: true } });
    refused(await send({ subject: update.subject, body: update.body, templateKey: "stage_update" }), 400, "UNFINISHED_MESSAGE", "template as it is");
    refused(await send({ subject: update.subject, body: "Hello {{name}}, thank you for applying to us." }), 400, "UNFINISHED_MESSAGE", "placeholder left in");
    refused(await send({ subject: "Hi", body: "Thank you for applying to us." }), 400, "VALIDATION_ERROR", "subject too short");

    // A draft may hold unfinished text; the candidate sees nothing until it is sent.
    let app = must(await api.call("POST", `${at}/messages`, { token, body: { subject: update.subject, body: update.body, templateKey: "stage_update" } }), 201, "draft");
    const draft = app.messages.find((m) => m.status === "draft");
    assert.equal(draft.templateKey, "stage_update");
    assert.equal((await candidateView(ritu)).messages.length, 0);
    assert.ok(!(await inbox(ritu)).some((x) => x.type === "message"));
    const finished = update.body.replace("[What happens next, and when they will hear from you]", "We will reply within five working days.");
    const edit = (body) => api.call("PATCH", `${at}/messages/${draft.id}`, { token, body });
    app = must(await edit({ subject: update.subject, body: finished }), 200, "edit draft");
    assert.equal(app.messages.find((m) => m.id === draft.id).body, finished);
    refused(await edit({ subject: update.subject, body: update.body, send: true }), 400, "UNFINISHED_MESSAGE", "send unfinished draft");
    app = must(await edit({ subject: update.subject, body: finished, send: true }), 200, "send draft");
    const sent = app.messages.find((m) => m.id === draft.id);
    assert.equal(sent.status, "sent");
    assert.equal(sent.emailStatus, "off", "email copies stay off until a person switches them on");
    refused(await edit({ subject: update.subject, body: finished, send: true }), 409, "CONFLICT", "send twice");

    const mine = await candidateView(ritu);
    assert.deepEqual(mine.messages.map((m) => [m.subject, m.body, m.read]), [[update.subject, finished, false]]);
    assert.ok((await inbox(ritu)).some((x) => x.type === "message" && x.title === `Message about your application: ${update.subject}`));
    const listed = must(await api.call("GET", "/careers/me/applications", { token: ritu.token }), 200).items.find((a) => a.id === ritu.appId);
    assert.equal(listed.unreadMessages, 1);
    must(await api.call("POST", `/careers/me/applications/${ritu.appId}/messages/read`, { token: ritu.token }), 200, "read");
    assert.ok((await openApp(token, ritu.appId)).messages.find((m) => m.id === draft.id).readAt, "staff see that it was read");

    // A deleted draft is gone.
    app = must(await api.call("POST", `${at}/messages`, { token, body: { subject: "Draft to delete", body: "Not needed after all." } }), 201, "second draft");
    const scrap = app.messages.find((m) => m.subject === "Draft to delete");
    app = must(await api.call("PATCH", `${at}/messages/${scrap.id}`, { token, body: { remove: true } }), 200, "delete draft");
    assert.ok(!app.messages.some((m) => m.id === scrap.id));

    // Switched on, an email copy still needs an email provider. There is none here, so nothing is sent.
    try {
        const saved = must(await api.call("PUT", "/hiring/settings", { token, body: { emailCandidates: true } }), 200, "switch on");
        assert.deepEqual([saved.settings.emailCandidates, saved.emailConfigured], [true, false]);
        app = must(await send({ subject: "Interview dates", body: "We will share interview dates next week." }), 201, "send with copies on");
        assert.equal(app.messages.find((m) => m.subject === "Interview dates").emailStatus, "unavailable");

        // With a provider, the copy goes out and links to the candidate's own page for the application.
        const before = { provider: process.env.EMAIL_PROVIDER, url: process.env.APP_URL };
        const printed = [];
        const info = console.info;
        process.env.EMAIL_PROVIDER = "console";
        process.env.APP_URL = "https://www.sambandh.online/";
        console.info = (...args) => { printed.push(args.join(" ")); };
        try {
            app = must(await send({ subject: "Interview venue", body: "The interview will be held online." }), 201, "send with a provider");
        } finally {
            console.info = info;
            for (const [key, value] of [["EMAIL_PROVIDER", before.provider], ["APP_URL", before.url]]) {
                if (value === undefined) delete process.env[key]; else process.env[key] = value;
            }
        }
        assert.equal(app.messages.find((m) => m.subject === "Interview venue").emailStatus, "sent");
        const mail = printed.find((line) => line.includes('subject="Interview venue"'));
        assert.ok(mail, "the email copy was sent");
        assert.ok(mail.includes(`https://www.sambandh.online/careers/me/applications/${ritu.appId}`), "it links to the page the app serves");
        assert.ok(!mail.includes("/careers/applications/"), "never the old path, which the app does not serve");
    } finally {
        must(await api.call("PUT", "/hiring/settings", { token, body: { emailCandidates: false } }), 200, "switch off");
    }
});

test("wording about protected traits, ID documents, bank details or payment needs a second look", async () => {
    const { token } = await owner();
    const role = await openRole();
    const sana = await apply(role, "Sana");
    const at = `/hiring/applications/${sana.appId}`;
    const checked = (res, step) => refused(res, 409, "CHECK_WORDING", step);
    let app = await openApp(token, sana.appId);

    // Notes: a person can confirm wording that is about the job.
    checked(await api.call("POST", `${at}/notes`, { token, body: { body: "Not a culture fit because of her religion." } }), "note");
    const benefits = "Asked whether medical insurance is included; told them it is shared at the offer stage.";
    checked(await api.call("POST", `${at}/notes`, { token, body: { body: benefits } }), "note about benefits");
    app = must(await api.call("POST", `${at}/notes`, { token, body: { body: benefits, confirmWording: true } }), 201, "confirmed note");
    assert.deepEqual(app.notes.map((x) => x.body), [benefits]);

    // Stage notes, decision notes and scorecards: nothing changes until the wording is fixed or confirmed.
    checked(await move(token, sana.appId, { stageId: stageOf(app, "review"), note: "Same caste as the team lead, so a good fit." }), "stage note");
    checked(await decide(token, sana.appId, { outcome: "not_selected", reason: "stronger_evidence", note: "Not selected because she is pregnant." }), "decision note");
    checked(await api.call("PUT", `${at}/scorecard`, { token, body: scorecard(role, { recommendation: "no", summary: "Strong engineer, but she has young children and may need flexible hours." }) }), "scorecard");
    app = await openApp(token, sana.appId);
    assert.deepEqual([app.status, app.stage.kind, app.myScorecards.length], ["active", "applied", 0]);

    // Messages reach the candidate, so they are checked when sent. A draft may hold the text while it is reworded.
    checked(await api.call("POST", `${at}/messages`, { token, body: { subject: "A few more details", body: "Before we continue, please tell us your religion and your date of birth.", send: true } }), "message");
    checked(await api.call("POST", `${at}/messages`, { token, body: { subject: "Interview slot", body: "Please pay the registration fee of 2000 rupees to book your interview slot.", send: true } }), "payment");
    app = must(await api.call("POST", `${at}/messages`, { token, body: { subject: "Payroll", body: "Please send your bank account number for payroll." } }), 201, "draft");
    const draft = app.messages.find((m) => m.subject === "Payroll");
    checked(await api.call("PATCH", `${at}/messages/${draft.id}`, { token, body: { subject: "Payroll", body: "Please send your bank account number for payroll.", send: true } }), "sending the draft");
    const reassurance = "We will never ask you for a registration fee. Your interview is free of charge.";
    checked(await api.call("POST", `${at}/messages`, { token, body: { subject: "About your interview", body: reassurance, send: true } }), "reassurance");
    must(await api.call("POST", `${at}/messages`, { token, body: { subject: "About your interview", body: reassurance, send: true, confirmWording: true } }), 201, "confirmed message");
    assert.deepEqual((await candidateView(sana)).messages.map((m) => m.body), [reassurance]);
});

test("a message sent with a move, a decision or an interview is checked before anything changes", async () => {
    const { token } = await owner();
    const role = await openRole();
    const gita = await apply(role, "Gita");
    const app = await openApp(token, gita.appId);
    const unfinished = { subject: "Next step", body: "Hello Gita, [say what happens next] and when." };
    const sensitive = { subject: "Next step", body: "Please send your passport number and bank account details before the interview." };
    const finished = { subject: "Next step", body: "Hello Gita, we would like to invite you to an interview next week." };

    refused(await move(token, gita.appId, { stageId: stageOf(app, "review"), message: unfinished }), 400, "UNFINISHED_MESSAGE", "move, unfinished message");
    refused(await move(token, gita.appId, { stageId: stageOf(app, "review"), message: sensitive }), 409, "CHECK_WORDING", "move, message to check");
    refused(await api.call("POST", `/hiring/applications/${gita.appId}/interviews`, { token, body: { ...interviewAt([]), message: unfinished } }), 400, "UNFINISHED_MESSAGE", "interview, unfinished message");
    refused(await decide(token, gita.appId, { outcome: "not_selected", reason: "stronger_evidence", note: "Another candidate showed deeper SQL experience.", message: unfinished }), 400, "UNFINISHED_MESSAGE", "decision, unfinished message");
    let now = await openApp(token, gita.appId);
    assert.deepEqual([now.status, now.stage.kind, now.interviews.length, now.messages.length], ["active", "applied", 0, 0], "nothing changed");
    assert.ok(!(await inbox(gita)).some((x) => ["stage", "interview", "decision", "message"].includes(x.type)), "and nobody was told");

    // A finished message goes out with the move.
    now = must(await move(token, gita.appId, { stageId: stageOf(app, "review"), message: finished }), 200, "move with a message");
    assert.equal(now.stage.kind, "review");
    assert.equal(now.messages.find((m) => m.subject === "Next step").status, "sent");
    assert.deepEqual((await candidateView(gita)).messages.map((m) => m.body), [finished.body]);
});

// ---------------- Notifications ----------------

test("staff are told about new applications, assignments, replies and withdrawals, and can mark them read", async () => {
    const { token } = await owner();
    const ravi = await staff("Ravi", "recruiter");
    const hema = await staff("Hema", "hiring_manager");
    const rekha = await staff("Rekha", "recruiter");
    const imran = await staff("Imran", "interviewer");
    const role = await openRole({
        members: [{ memberId: ravi.memberId, duty: "recruiter" }, { memberId: hema.memberId, duty: "hiring_manager" }, { memberId: rekha.memberId, duty: "interviewer" }]
    });
    const hana = await apply(role, "Hana");
    const about = async (who, type) => (await staffInbox(who.token)).filter((x) => x.type === type && x.refId === hana.appId);

    // A new application goes to the role's recruiter and hiring manager.
    assert.equal((await about(ravi, "application_new")).length, 1);
    assert.equal((await about(hema, "application_new")).length, 1);
    assert.equal((await about(await owner(), "application_new")).length, 0, "the role owner is not its recruiter here");
    let app = await openApp(token, hana.appId);
    assert.deepEqual([app.recruiter.id, app.manager.id], [ravi.memberId, hema.memberId]);

    // Reassigning tells the new recruiter.
    refused(await api.call("PATCH", `/hiring/applications/${hana.appId}`, { token, body: { recruiterId: imran.memberId } }), 400, "VALIDATION_ERROR", "interviewers do not recruit");
    app = must(await api.call("PATCH", `/hiring/applications/${hana.appId}`, { token, body: { recruiterId: rekha.memberId, nextAction: "Check the portfolio link", nextActionAt: dateIn(2) } }), 200, "assign");
    assert.deepEqual([app.recruiter.id, app.nextAction], [rekha.memberId, "Check the portfolio link"]);
    assert.equal((await about(rekha, "application_assigned")).length, 1);

    // The candidate's reply and withdrawal reach the people looking after the application.
    must(await api.call("POST", `/careers/me/applications/${hana.appId}/messages`, { token: hana.token, body: { body: "Here is the portfolio link you asked about." } }), 201, "reply");
    assert.equal((await about(rekha, "candidate_message")).length, 1);
    assert.equal((await about(ravi, "candidate_message")).length, 0);
    must(await api.call("POST", `/careers/me/applications/${hana.appId}/withdraw`, { token: hana.token, body: {} }), 200, "withdraw");
    assert.equal((await about(rekha, "application_withdrawn")).length, 1);
    assert.equal((await about(hema, "application_withdrawn")).length, 1);

    // Reading clears the count. Staff and candidate notifications never mix.
    assert.ok(must(await api.call("GET", "/hiring/notifications", { token: rekha.token }), 200).unread > 0);
    must(await api.call("POST", "/hiring/notifications/read", { token: rekha.token }), 200, "staff read");
    assert.equal(must(await api.call("GET", "/hiring/notifications", { token: rekha.token }), 200).unread, 0);
    const own = must(await api.call("GET", "/careers/me/notifications", { token: hana.token }), 200);
    assert.deepEqual(own.items.map((x) => x.type).sort(), ["application_received", "application_withdrawn"]);
    must(await api.call("POST", "/careers/me/notifications/read", { token: hana.token }), 200, "candidate read");
    assert.equal(must(await api.call("GET", "/careers/me/notifications", { token: hana.token }), 200).unread, 0);
});

// ---------------- Dashboard ----------------

test("the dashboard counts applications and times for the viewer's scope, without ranking people", async () => {
    const { token } = await owner();
    const ravi = await staff("Ravi", "recruiter");
    const imran = await staff("Imran", "interviewer");
    const dashboard = async (who, query = "?days=30") => must(await api.call("GET", `/hiring/dashboard${query}`, { token: who }), 200, "dashboard");
    const before = await dashboard(token);
    const role = await openRole({ members: [{ memberId: ravi.memberId, duty: "recruiter" }] });
    const ira = await apply(role, "Ira");
    const jaya = await apply(role, "Jaya");
    const kiran = await apply(role, "Kiran");
    const app = await openApp(token, ira.appId);
    must(await move(token, ira.appId, { stageId: stageOf(app, "review") }), 200, "to review");
    must(await move(token, jaya.appId, { stageId: stageOf(app, "offer"), withoutScorecardReason: OFFER_REASON }), 200, "to offer");
    await acceptOffer(api, token, jaya.appId);
    must(await decide(token, jaya.appId, { outcome: "hired" }), 200, "hired");
    // Kiran has waited in Applied longer than its three-day target.
    await getDb().prepare("UPDATE applications SET stage_since = ? WHERE id = ?").run(inDays(-10), kiran.appId);

    const after = await dashboard(token);
    const delta = (pick) => pick(after) - pick(before);
    const reached = (key) => (d) => d.conversion.find((c) => c.key === key)?.count || 0;
    const load = (d) => d.workload.find((w) => w.name === ravi.name) || { active: 0, overdue: 0 };
    assert.equal(after.days, 30);
    assert.equal(delta((d) => d.roles.open), 1);
    assert.equal(delta((d) => d.applications.newThisWeek), 3);
    assert.equal(delta((d) => d.applications.active), 2);
    assert.equal(delta((d) => d.applications.overdue), 1);
    for (const [key, count] of [["applied", 3], ["review", 1], ["offer", 1], ["hired", 1]]) assert.equal(delta(reached(key)), count, key);
    assert.equal(delta((d) => d.sources.find((s) => s.key === "careers_page")?.count || 0), 3);
    assert.equal(delta((d) => d.timeInStage.find((t) => t.key === "applied")?.samples || 0), 2);
    assert.equal(delta((d) => load(d).active), 2);
    assert.equal(delta((d) => load(d).overdue), 1);
    assert.deepEqual(must(await api.call("GET", `/hiring/applications?overdue=1&role=${role.id}`, { token }), 200).items.map((i) => i.id), [kiran.appId]);
    // Counts and times only: no candidate's name or contact details.
    const text = JSON.stringify(after);
    for (const c of [ira, jaya, kiran]) for (const value of [c.name, c.email]) assert.ok(!text.includes(value), value);

    // A recruiter's numbers cover only their roles: the same applications their list shows.
    const theirs = await dashboard(ravi.token);
    assert.equal(theirs.applications.active, must(await api.call("GET", "/hiring/applications?status=active", { token: ravi.token }), 200).total);
    assert.ok(theirs.applications.active < after.applications.active);
    assert.equal((await dashboard(token, "?days=7")).days, 90, "an unknown period falls back to 90 days");
    refused(await api.call("GET", "/hiring/dashboard", { token: imran.token }), 403, "FORBIDDEN", "interviewer");
});

// ---------------- People decide ----------------

test("people make every move and decision; closing a role or its deadline passing decides nothing", async () => {
    const { token, memberId, name } = await owner();
    const role = await openRole();
    const lata = await apply(role, "Lata");
    const mira = await apply(role, "Mira");

    // Closing the role leaves its applications for a person to decide.
    must(await api.call("POST", `/hiring/roles/${role.id}/transition`, { token, body: { action: "close", note: "The budget moved to next quarter." } }), 200, "close");
    assert.deepEqual(must(await api.call("GET", `/hiring/applications?role=${role.id}`, { token }), 200).byStatus, { active: 2 });

    // So does the scheduled job that closes roles at their deadline.
    const late = await openRole();
    const nina = await apply(late, "Nina");
    await getDb().prepare("UPDATE job_roles SET deadline = ? WHERE id = ?").run(dateIn(-1), late.id);
    process.env.CRON_SECRET = crypto.randomBytes(24).toString("hex");
    try {
        assert.ok(must(await api.call("GET", "/cron/roles-expire", { token: process.env.CRON_SECRET }), 200, "expiry job").result.closed >= 1);
    } finally {
        delete process.env.CRON_SECRET;
    }
    assert.equal(must(await api.call("GET", `/hiring/roles/${late.id}`, { token }), 200).status, "closed");
    assert.equal((await openApp(token, nina.appId)).status, "active");

    // Each move, decision and reopening is recorded against the person who made it.
    const app = await openApp(token, lata.appId);
    must(await move(token, lata.appId, { stageId: stageOf(app, "offer"), withoutScorecardReason: OFFER_REASON }), 200, "to offer");
    await acceptOffer(api, token, lata.appId);
    must(await decide(token, lata.appId, { outcome: "hired" }), 200, "hired");
    const evidence = "Another candidate showed stronger evidence for the role.";
    must(await decide(token, mira.appId, { outcome: "not_selected", reason: "stronger_evidence", note: evidence }), 200, "not selected");
    must(await api.call("POST", `/hiring/applications/${mira.appId}/reopen`, { token, body: { reason: "The other offer fell through, so we look again." } }), 200, "reopen");
    must(await decide(token, mira.appId, { outcome: "not_selected", reason: "role_filled", note: "The role was filled by an earlier offer." }), 200, "not selected again");
    const PERSON_ACTIONS = ["application.stage", "application.decision", "application.reopen"];
    for (const c of [lata, mira]) {
        const log = must(await api.call("GET", `/hiring/audit?objectId=${c.appId}&pageSize=100`, { token }), 200, "audit").items;
        const made = log.filter((e) => PERSON_ACTIONS.includes(e.action));
        assert.ok(made.length >= 1, c.name);
        for (const e of made) assert.deepEqual([e.actor.kind, e.actor.id, e.actor.name, e.actor.role], ["staff", memberId, name, "owner"], e.action);
        const history = (await openApp(token, c.appId)).history.filter((h) => ["stage", "decision", "reopened"].includes(h.type));
        for (const h of history) assert.equal(h.by, name, h.type);
    }
    const miraLog = must(await api.call("GET", `/hiring/audit?objectId=${mira.appId}&action=application`, { token }), 200).items.map((e) => e.action);
    assert.deepEqual(miraLog.filter((a) => PERSON_ACTIONS.includes(a)).sort(), ["application.decision", "application.decision", "application.reopen"]);

    // Nothing but a person moves, decides or scores, anywhere in the log.
    for (const kind of ["system", "candidate"]) {
        for (const action of [...PERSON_ACTIONS, "scorecard.submit"]) {
            assert.equal(must(await api.call("GET", `/hiring/audit?actorKind=${kind}&action=${action}`, { token }), 200).total, 0, `${kind} ${action}`);
        }
    }
    // There is no score to sort by: lists offer newest, oldest and waiting only, and cards carry no rank.
    const sorted = must(await api.call("GET", `/hiring/applications?role=${role.id}&sort=score`, { token }), 200, "unknown sort");
    for (const item of sorted.items) for (const key of Object.keys(item)) assert.ok(!/score|rank|match/i.test(key), key);
});
