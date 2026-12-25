/**
 * Offers (services/hiring/offers.js): prepared at the Offer stage, checked against the approved pay,
 * approved by a second person, sent, answered; seats held by offers, the waitlist, lapsed offers, the
 * last seat taken by two people at once; who sees the terms; data copies and deletion.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");
const { getDb } = require("../db");
const { kit, must, refused, dateIn, OFFER_TERMS } = require("./careers-support");

let api;
let k;
before(async () => { api = await start(); k = kit(api); });
after(async () => { await api.stop(); });

const call = (...args) => api.call(...args);
const openApp = async (token, id) => must(await call("GET", `/hiring/applications/${id}`, { token }), 200, "open application");
const toOffer = async (token, appId) => {
    const app = await openApp(token, appId);
    const stageId = app.stages.find((s) => s.kind === "offer").id;
    return must(await call("POST", `/hiring/applications/${appId}/move`, { token, body: { stageId, withoutScorecardReason: "The hiring panel agreed at the final review." } }), 200, "to the offer stage");
};
const prepare = (token, appId, body = OFFER_TERMS) => call("POST", `/hiring/applications/${appId}/offers`, { token, body });
const step = (token, offerId, action, body) => call("POST", `/hiring/offers/${offerId}/${action}`, { token, body });
const change = (token, offerId, body) => call("PATCH", `/hiring/offers/${offerId}`, { token, body });
const answer = (c, offerId, choice, note) => call("POST", `/careers/me/applications/${c.appId}/offer-answer`, { token: c.token, body: { offerId, answer: choice, note } });
const top = (app) => app.offers[0];
const mine = async (c) => must(await call("GET", `/careers/me/applications/${c.appId}`, { token: c.token }), 200, "candidate view");
const staffInbox = async (token) => must(await call("GET", "/hiring/notifications", { token }), 200, "staff notifications").items;
const inbox = async (c) => must(await call("GET", "/careers/me/notifications", { token: c.token }), 200, "candidate notifications").items;
const seatsOf = async (token, roleId) => must(await call("GET", `/hiring/roles/${roleId}`, { token }), 200, "role").seats;
const lastAudit = async (action) => getDb().prepare("SELECT * FROM hiring_audit WHERE action = ? ORDER BY created_at DESC LIMIT 1").get(action);

/** An approved offer, not sent: prepared, submitted and approved by the owner (their own). */
const approved = async (token, c, terms = {}) => {
    const app = must(await prepare(token, c.appId, { ...OFFER_TERMS, ...terms }), 201, "prepare");
    const id = top(app).id;
    must(await step(token, id, "submit"), 200, "submit");
    must(await step(token, id, "approve"), 200, "approve");
    return id;
};

test("an offer is prepared at the Offer stage, checked against the approved pay, approved by someone else and seen by the candidate only once sent", async () => {
    const { token } = await k.owner();
    const rita = await k.staff("Rita", "recruiter");
    const manu = await k.staff("Manu", "hiring_manager");
    const role = await k.openRole({ members: [{ memberId: rita.memberId, duty: "recruiter" }, { memberId: manu.memberId, duty: "hiring_manager" }] });
    const asha = await k.apply(role, "Asha");

    refused(await prepare(rita.token, asha.appId), 409, "WRONG_STAGE", "before the Offer stage");
    await toOffer(token, asha.appId);
    let app = must(await prepare(rita.token, asha.appId, { startDate: dateIn(30) }), 201, "prepare");
    const offer = top(app);
    assert.equal(offer.status, "draft");
    assert.equal(offer.jobTitle, role.title, "the title comes from the role");
    assert.equal(offer.workMode, role.workMode, "so does the work mode");
    refused(await prepare(rita.token, asha.appId), 409, "OFFER_OPEN", "a second offer while one is open");

    // Not complete: no pay and no reply date.
    refused(await step(rita.token, offer.id, "submit"), 400, null, "no pay");
    // Above the approved range (INR 18-26 lakh a year): a reason is needed.
    must(await change(rita.token, offer.id, { payAmount: 3500000, payCurrency: "INR", payPeriod: "year", respondBy: dateIn(10), internalNote: "Strong case for the top of the band." }), 200, "terms");
    refused(await step(rita.token, offer.id, "submit"), 400, null, "outside the range without a reason");
    // No approved range in this currency: a reason is needed too.
    must(await change(rita.token, offer.id, { payAmount: 30000, payCurrency: "USD" }), 200, "another currency");
    refused(await step(rita.token, offer.id, "submit"), 400, null, "no range without a reason");
    must(await change(rita.token, offer.id, { payAmount: 2400000, payCurrency: "INR" }), 200, "inside the range");
    app = must(await step(rita.token, offer.id, "submit"), 200, "submit");
    assert.equal(top(app).status, "pending");
    assert.equal(app.payCheck.state, "within");
    assert.ok((await staffInbox(token)).some((n) => n.type === "offer_approval" && n.refId === asha.appId), "approvers are told");
    refused(await change(rita.token, offer.id, { startDate: dateIn(31) }), 409, "OFFER_LOCKED", "change while waiting for approval");

    // Not by the person who prepared it; another person who records decisions approves.
    refused(await step(rita.token, offer.id, "approve"), 403, "FORBIDDEN", "approving one's own offer");
    assert.equal(top(await openApp(rita.token, asha.appId)).can.approve, false);
    app = must(await step(manu.token, offer.id, "approve", { note: "Within the band for this level." }), 200, "approve");
    assert.equal(top(app).status, "approved");
    assert.equal(JSON.parse((await lastAudit("offer.approve")).detail).approvedOwnOffer, false);
    assert.ok((await staffInbox(rita.token)).some((n) => n.type === "offer_approved"), "the preparer is told");
    assert.equal((await mine(asha)).offers.length, 0, "approved, not sent: the candidate sees nothing");

    // Sent: the candidate is told and sees the terms, never the internal note or the approval note.
    app = must(await step(rita.token, offer.id, "extend"), 200, "send");
    assert.equal(top(app).status, "extended");
    assert.ok((await inbox(asha)).some((n) => n.type === "offer" && n.title.includes(role.title)), "the candidate is told");
    const seen = await mine(asha);
    assert.equal(seen.offers.length, 1);
    assert.deepEqual([seen.offers[0].pay.amount, seen.offers[0].pay.currency, seen.offers[0].canAnswer], [2400000, "INR", true]);
    for (const hidden of ["Strong case for the top of the band", "Within the band for this level"]) assert.ok(!JSON.stringify(seen).includes(hidden), hidden);
    assert.ok(seen.timeline.some((t) => t.title === "Offer sent to you"));

    // Hired needs it accepted.
    refused(await call("POST", `/hiring/applications/${asha.appId}/decision`, { token: rita.token, body: { outcome: "hired" } }), 409, "OFFER_NOT_ACCEPTED", "hired before an answer");
    must(await answer(asha, offer.id, "accepted", "Happy to join on that date."), 200, "the candidate accepts");
    assert.ok((await staffInbox(rita.token)).some((n) => n.type === "offer_answer" && n.title.startsWith("Offer accepted")));
    refused(await answer(asha, offer.id, "declined"), 409, "OFFER_STATUS", "answering twice");
    assert.deepEqual(await seatsOf(token, role.id), { total: 1, filled: 0, reserved: 1, available: 0, waitlisted: 0 });
    must(await call("POST", `/hiring/applications/${asha.appId}/decision`, { token: rita.token, body: { outcome: "hired" } }), 200, "hired");
    assert.deepEqual(await seatsOf(token, role.id), { total: 1, filled: 1, reserved: 0, available: 0, waitlisted: 0 }, "the seat is filled");
});

test("an offer sent back is changed and sent again; the owner may approve their own and the audit log says so", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const bina = await k.apply(role, "Bina");
    await toOffer(token, bina.appId);
    const id = top(must(await prepare(token, bina.appId), 201, "prepare")).id;
    must(await step(token, id, "submit"), 200, "submit");
    refused(await step(token, id, "reject", { note: "Later" }), 400, null, "sending back needs a reason");
    let app = must(await step(token, id, "reject", { note: "Start a week later, after the notice period." }), 200, "send back");
    assert.deepEqual([top(app).status, top(app).reviewNote], ["rejected", "Start a week later, after the notice period."]);
    refused(await step(token, id, "extend"), 409, "OFFER_STATUS", "sending an offer that was sent back");
    app = must(await change(token, id, { startDate: dateIn(37) }), 200, "change it");
    assert.equal(top(app).status, "draft");
    must(await step(token, id, "submit"), 200, "submit again");
    assert.equal(top(await openApp(token, bina.appId)).can.approveOwn, true);
    must(await step(token, id, "approve"), 200, "the owner approves their own");
    assert.equal(JSON.parse((await lastAudit("offer.approve")).detail).approvedOwnOffer, true);
    refused(await change(token, id, { startDate: dateIn(40) }), 409, "OFFER_LOCKED", "changing an approved offer");
});

test("seats: a sent offer holds a seat; with every seat taken the next offer waits on the waitlist; a declined offer gives the seat back", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const [ana, ben, cai] = [await k.apply(role, "Ana"), await k.apply(role, "Ben"), await k.apply(role, "Cai")];
    for (const c of [ana, ben, cai]) await toOffer(token, c.appId);

    const a = await approved(token, ana);
    must(await step(token, a, "extend"), 200, "send Ana's offer");
    assert.deepEqual(await seatsOf(token, role.id), { total: 1, filled: 0, reserved: 1, available: 0, waitlisted: 0 });

    const b = await approved(token, ben);
    let app = await openApp(token, ben.appId);
    assert.deepEqual([top(app).can.extend, top(app).can.waitlist], [false, true]);
    assert.deepEqual(app.seats, { total: 1, filled: 0, reserved: 1, available: 0, waitlisted: 0 });
    refused(await step(token, b, "extend"), 409, "SEATS_FULL", "no seat free");
    app = must(await step(token, b, "waitlist"), 200, "Ben waits");
    assert.equal(top(app).waitlist.position, 1);
    assert.equal(top(app).statusName, "Approved, on the waitlist");
    refused(await step(token, b, "waitlist"), 409, "ALREADY_WAITLISTED", "twice");
    const c = await approved(token, cai);
    must(await step(token, c, "waitlist"), 200, "Cai waits");

    // Each is told their place and sees no terms.
    const benView = await mine(ben);
    assert.deepEqual([benView.waitlist.position, benView.offers.length], [1, 0]);
    assert.equal((await mine(cai)).waitlist.position, 2);
    assert.ok((await inbox(ben)).some((n) => n.title === `You are on the waitlist for ${role.title}`));
    assert.ok(benView.timeline.some((t) => t.title === "On the waitlist for a seat"));
    assert.equal((await seatsOf(token, role.id)).waitlisted, 2);

    // Ana declines: the seat comes back, and the people behind Ben's offer (first in line) are told.
    must(await answer(ana, a, "declined", "I took another offer."), 200, "Ana declines");
    assert.deepEqual(await seatsOf(token, role.id), { total: 1, filled: 0, reserved: 0, available: 1, waitlisted: 2 });
    const benRef = (await openApp(token, ben.appId)).ref;
    assert.ok((await staffInbox(token)).some((n) => n.type === "offer_seat" && n.body.includes(benRef)), "a seat is free");
    refused(await step(token, c, "waitlist"), 409, "ALREADY_WAITLISTED");
    must(await step(token, b, "extend"), 200, "send Ben's offer");
    assert.equal((await mine(cai)).waitlist.position, 1, "Cai moves up");
    assert.equal((await mine(ben)).waitlist, null);

    // A second opening: a seat is free again and Cai's offer can go out.
    must(await call("PATCH", `/hiring/roles/${role.id}`, { token, body: { openings: 2 } }), 200, "two openings");
    const caiRef = (await openApp(token, cai.appId)).ref;
    assert.ok((await staffInbox(token)).some((n) => n.type === "offer_seat" && n.body.includes(caiRef)));
    must(await step(token, c, "extend"), 200, "send Cai's offer");
    assert.deepEqual(await seatsOf(token, role.id), { total: 2, filled: 0, reserved: 2, available: 0, waitlisted: 0 });
    // Fewer openings than seats held would overbook the role.
    refused(await call("PATCH", `/hiring/roles/${role.id}`, { token, body: { openings: 1 } }), 400, null, "fewer openings than seats held");
    assert.equal((await seatsOf(token, role.id)).total, 2);
});

test("two people sending offers for the last seat at the same moment: only one goes out", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const [xia, yan] = [await k.apply(role, "Xia"), await k.apply(role, "Yan")];
    for (const c of [xia, yan]) await toOffer(token, c.appId);
    const ids = [await approved(token, xia), await approved(token, yan)];
    const results = await Promise.all(ids.map((id) => step(token, id, "extend")));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    refused(results.find((r) => r.status === 409), 409, "SEATS_FULL", "the second");
    assert.deepEqual(await seatsOf(token, role.id), { total: 1, filled: 0, reserved: 1, available: 0, waitlisted: 0 });
});

test("an offer not answered by its reply date lapses and gives the seat back; the daily job records it and tells everyone", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const [dev, eli] = [await k.apply(role, "Dev"), await k.apply(role, "Eli")];
    for (const c of [dev, eli]) await toOffer(token, c.appId);
    const d = await approved(token, dev);
    must(await step(token, d, "extend"), 200, "send");
    const e = await approved(token, eli);
    must(await step(token, e, "waitlist"), 200, "Eli waits");

    await getDb().prepare("UPDATE application_offers SET respond_by = ? WHERE id = ?").run(dateIn(-1), d);
    refused(await answer(dev, d, "accepted"), 409, "REPLY_DATE_PASSED", "after the date");
    const view = (await mine(dev)).offers[0];
    assert.deepEqual([view.canAnswer, view.statusName], [false, "The date to reply has passed"]);
    // The seat no longer counts as held, even before the job runs.
    assert.equal((await seatsOf(token, role.id)).available, 1);

    process.env.CRON_SECRET = crypto.randomBytes(24).toString("hex");
    try {
        const run = must(await call("GET", "/cron/roles-expire", { token: process.env.CRON_SECRET }), 200, "the daily job");
        assert.ok(run.result.offersLapsed >= 1);
    } finally {
        delete process.env.CRON_SECRET;
    }
    assert.equal(top(await openApp(token, dev.appId)).status, "expired");
    assert.ok((await inbox(dev)).some((n) => n.title === `The offer for ${role.title} has lapsed`));
    assert.ok((await staffInbox(token)).some((n) => n.type === "offer_expired"));
    assert.ok((await staffInbox(token)).some((n) => n.type === "offer_seat" && n.refId === eli.appId), "the waitlist is told");
    assert.ok((await mine(dev)).timeline.some((t) => t.title === "The date to reply to the offer passed"));
    assert.equal(JSON.parse((await lastAudit("offer.expire")).detail).offer, d);
    // A new offer can be prepared for the same application.
    must(await prepare(token, dev.appId), 201, "a new version");
    assert.equal(top(await openApp(token, dev.appId)).version, 2);
});

test("answers given another way, withdrawals, decisions and candidate withdrawal all close the offer and free its seat", async () => {
    const { token } = await k.owner();
    const role = await k.openRole({ extra: { openings: 3 } });
    const [fay, gus, hal] = [await k.apply(role, "Fay"), await k.apply(role, "Gus"), await k.apply(role, "Hal")];
    for (const c of [fay, gus, hal]) await toOffer(token, c.appId);
    const [f, g, h] = [await approved(token, fay), await approved(token, gus), await approved(token, hal)];
    for (const id of [f, g, h]) must(await step(token, id, "extend"), 200, "send");
    assert.equal((await seatsOf(token, role.id)).reserved, 3);

    // Fay said yes on a call: recorded with how she said it.
    refused(await step(token, f, "answer", { answer: "accepted", note: "Yes" }), 400, null, "how the answer was given");
    let app = must(await step(token, f, "answer", { answer: "accepted", note: "Accepted on a call with the recruiter on Monday." }), 200, "record");
    assert.deepEqual([top(app).status, top(app).answeredVia], ["accepted", "staff"]);
    // Then the team withdraws it, with a reason; Fay is told and the seat comes back.
    refused(await step(token, f, "withdraw", { note: "No" }), 400, null, "a reason is needed");
    must(await step(token, f, "withdraw", { note: "The team for this role was reorganised." }), 200, "withdraw");
    assert.ok((await inbox(fay)).some((n) => n.title === `The offer for ${role.title} was withdrawn`));
    assert.equal((await mine(fay)).offers[0].statusName, "Withdrawn by the hiring team");
    assert.equal((await seatsOf(token, role.id)).reserved, 2);

    // A decision other than Hired withdraws Gus's offer.
    must(await call("POST", `/hiring/applications/${gus.appId}/decision`, { token, body: { outcome: "not_selected", reason: "stronger_evidence", note: "Another candidate showed stronger evidence for the role." } }), 200, "not selected");
    assert.equal(top(await openApp(token, gus.appId)).status, "withdrawn");
    // Hal withdraws the application.
    must(await call("POST", `/careers/me/applications/${hal.appId}/withdraw`, { token: hal.token, body: { reason: "Staying in my current job." } }), 200, "Hal withdraws");
    assert.equal(top(await openApp(token, hal.appId)).status, "withdrawn");
    assert.deepEqual(await seatsOf(token, role.id), { total: 3, filled: 0, reserved: 0, available: 3, waitlisted: 0 });
});

test("who sees the terms: decision-makers see everything, auditors only the status, interviewers cannot act on offers", async () => {
    const { token } = await k.owner();
    const audra = await k.staff("Audra", "auditor");
    const ivan = await k.staff("Ivan", "interviewer");
    const role = await k.openRole();
    const jo = await k.apply(role, "Jo");
    await toOffer(token, jo.appId);
    const id = await approved(token, jo, { internalNote: "Do not go above this figure." });
    const audited = await openApp(audra.token, jo.appId);
    assert.equal(top(audited).status, "approved");
    for (const field of ["pay", "jobTitle", "internalNote", "can"]) assert.equal(top(audited)[field], undefined, field);
    assert.equal(audited.seats, null);
    assert.ok(!JSON.stringify(audited).includes("Do not go above this figure"));
    refused(await step(audra.token, id, "extend"), 403, "FORBIDDEN", "auditor");
    refused(await step(ivan.token, id, "extend"), 403, "FORBIDDEN", "interviewer");
    refused(await prepare(ivan.token, jo.appId), 403, "FORBIDDEN", "interviewer prepares");
});

test("data copies and deletion: the candidate's copy holds only offers sent to them, the full copy holds every offer, and deletion removes them", async () => {
    const { token } = await k.owner();
    const role = await k.openRole();
    const kai = await k.apply(role, "Kai");
    await toOffer(token, kai.appId);
    const first = await approved(token, kai, { internalNote: "First figure, before the review." });
    must(await step(token, first, "withdraw", { note: "Replaced after the pay review." }), 200, "withdraw before sending");
    const second = await approved(token, kai, { payAmount: 2200000, internalNote: "Second figure, after the review." });
    must(await step(token, second, "extend"), 200, "send");

    const own = must(await call("GET", "/careers/me/export", { token: kai.token }), 200, "the candidate's copy");
    const text = JSON.stringify(own);
    assert.ok(text.includes("2200000"), "the sent offer is in the copy");
    for (const hidden of ["First figure", "Second figure", "Replaced after the pay review"]) assert.ok(!text.includes(hidden), hidden);

    const resolve = (rid, body) => call("POST", `/hiring/privacy/requests/${rid}/resolve`, { token, body });
    const access = must(await call("POST", "/careers/me/privacy-requests", { token: kai.token, body: { kind: "access" } }), 201, "ask for a copy").request;
    const copy = must(await resolve(access.id, { action: "complete", note: "We will email your copy within two days." }), 200, "the full copy");
    const full = JSON.stringify(copy.export);
    for (const shown of ["First figure, before the review.", "Second figure, after the review."]) assert.ok(full.includes(shown), shown);

    const del = must(await call("POST", "/careers/me/privacy-requests", { token: kai.token, body: { kind: "delete" } }), 201, "ask for deletion");
    must(await resolve(del.request.id, { action: "complete" }), 200, "delete");
    assert.equal(Number((await getDb().prepare("SELECT COUNT(*) AS n FROM application_offers WHERE application_id = ?").get(kai.appId)).n), 0, "offers are deleted");
});

test("the dashboard counts offers waiting for approval, approved and not sent, on the waitlist and waiting for the candidate", async () => {
    const { token } = await k.owner();
    const counts = async () => must(await call("GET", "/hiring/dashboard?days=30", { token }), 200, "dashboard").offers;
    const before = await counts();
    const role = await k.openRole();
    const people = [];
    for (const name of ["Lia", "Max", "Neo", "Oli"]) people.push(await k.apply(role, name));
    for (const c of people) await toOffer(token, c.appId);
    const pending = top(must(await prepare(token, people[0].appId), 201)).id;
    must(await step(token, pending, "submit"), 200);
    const sent = await approved(token, people[1]);
    must(await step(token, sent, "extend"), 200);
    await approved(token, people[2]);
    const waiting = await approved(token, people[3]);
    must(await step(token, waiting, "waitlist"), 200);
    const after = await counts();
    assert.deepEqual(
        [after.waitingApproval - before.waitingApproval, after.notSent - before.notSent, after.waitlisted - before.waitlisted, after.waitingCandidate - before.waitingCandidate],
        [1, 1, 1, 1]
    );

    // Each count opens the list of those applications, and the filter can be kept in a saved view.
    const listed = async (offer) => must(await call("GET", `/hiring/applications?role=${role.id}&offer=${offer}`, { token }), 200, offer).items.map((i) => i.id);
    assert.deepEqual(await listed("pending"), [people[0].appId]);
    assert.deepEqual(await listed("extended"), [people[1].appId]);
    assert.deepEqual(await listed("approved"), [people[2].appId]);
    assert.deepEqual(await listed("waitlisted"), [people[3].appId]);
    assert.equal((await listed("constructor")).length, 4, "an unknown offer filter is ignored");
    must(await call("POST", "/hiring/views", { token, body: { screen: "applications", name: "Offers to approve", filters: { offer: "pending" } } }), 201, "saved view");
});
