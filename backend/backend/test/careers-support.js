/**
 * Shared setup for the careers test files: people (platform owner, invited staff, candidates), open
 * roles and submitted applications, all made through the HTTP API like a real client.
 * Not a test file itself (node --test runs *.test.js).
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { member, PW } = require("./helpers");
const { getDb } = require("../db");

const DAY = 864e5;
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

const kit = (api) => {
    let seq = 0;
    const next = () => { seq += 1; return seq; };

    let boss = null;
    /** The platform owner: a dating member whose console role (super_admin) holds hiring.admin. */
    const owner = () => boss || (boss = (async () => {
        const m = await member(api.call);
        await getDb().prepare("UPDATE users SET role = 'super_admin' WHERE id = ?").run(m.id);
        const me = must(await api.call("GET", "/hiring/me", { token: m.token }), 200, "owner bridge");
        assert.equal(me.actor.role, "owner");
        return { token: m.token, memberId: me.actor.id, userId: m.id, name: me.actor.name };
    })());

    /** A careers account, registered and signed in. */
    const account = async (first) => {
        const i = next();
        const name = `${first} Tester${i}`;
        const email = `${first.toLowerCase()}.${i}.${crypto.randomBytes(3).toString("hex")}@example.com`;
        must(await api.call("POST", "/careers/auth/register", { body: { name, email, password: PW } }), 202, "register");
        const session = must(await api.call("POST", "/careers/auth/login", { body: { email, password: PW } }), 200, "sign in");
        return { token: session.token, email, name, first, accountId: session.account.id };
    };

    /** A hiring-team member: invited by `by` (default the owner) and accepted. */
    const staff = async (first, role, { partnerId, by } = {}) => {
        const inviter = by || await owner();
        const person = await account(first);
        const invite = must(await api.call("POST", "/hiring/team", { token: inviter.token, body: { email: person.email, name: person.name, role, ...(partnerId ? { partnerId } : {}) } }), 201, `invite ${first}`);
        const inviteToken = new URL(invite.inviteUrl).pathname.split("/").pop();
        must(await api.call("POST", `/careers/invitations/${inviteToken}/accept`, { token: person.token }), 200, `${first} accepts`);
        return { ...person, memberId: invite.member.id, role };
    };

    /** An approved hiring partner organisation. */
    const partner = async (name) => {
        const { token } = await owner();
        const p = must(await api.call("POST", "/hiring/partners", { token, body: { name: `${name} ${next()}`, kind: "agency", country: "IN", contactEmail: "partner@example.com" } }), 201, "create partner");
        must(await api.call("POST", `/hiring/partners/${p.id}/status`, { token, body: { status: "approved" } }), 200, "approve partner");
        return p;
    };

    /** A draft role made by `who` (default the owner). */
    const draftRole = async (who, extra = {}) => {
        const by = who || await owner();
        return must(await api.call("POST", "/hiring/roles", { token: by.token, body: { ...LISTING, title: `Backend engineer ${next()}`, deadline: dateIn(60), ...extra } }), 201, "create role");
    };

    /** Approved public pay (or, with pay: false, the pay already saved), two criteria, then submit, approve and publish (by the owner). */
    const publish = async (role, { members, pay = true } = {}) => {
        const { token } = await owner();
        const at = `/hiring/roles/${role.id}`;
        if (pay) must(await api.call("PUT", `${at}/pay`, { token, body: { pay: [{ country: "IN", kind: "salary", currency: "INR", min: 1800000, max: 2600000, period: "year" }] } }), 200, "pay");
        must(await api.call("POST", `${at}/pay/approve`, { token }), 200, "approve pay");
        must(await api.call("PUT", `${at}/criteria`, { token, body: { criteria: [{ name: "Problem solving" }, { name: "Communication" }] } }), 200, "criteria");
        if (members) must(await api.call("PUT", `${at}/team`, { token, body: { team: members } }), 200, "hiring team");
        for (const action of ["submit", "approve", "publish"]) must(await api.call("POST", `${at}/transition`, { token, body: { action } }), 200, action);
        const live = must(await api.call("GET", at, { token }), 200, "role");
        assert.equal(live.status, "open");
        return live;
    };

    const openRole = async (opts = {}) => publish(await draftRole(null, opts.extra), opts);

    let noticeVersion = null;
    /** A candidate who applied to `role` and submitted. */
    const apply = async (role, first) => {
        noticeVersion = noticeVersion || must(await api.call("GET", "/careers/privacy-notice"), 200, "privacy notice").version;
        const c = await account(first);
        const draft = must(await api.call("POST", "/careers/me/applications", { token: c.token, body: { roleSlug: role.slug } }), 201, "start application");
        const at = `/careers/me/applications/${draft.id}`;
        must(await api.call("PATCH", at, {
            token: c.token,
            body: { phone: `+91 98${String(10000000 + next()).slice(-8)}`, country: "IN", timezone: "Asia/Kolkata", experience: "Five years building and running web services in Node.js and PostgreSQL for consumer products.", details: { workAuthorisation: "yes" } }
        }), 200, "save application");
        must(await api.call("POST", `${at}/submit`, { token: c.token, body: { consent: true, noticeVersion } }), 200, "submit application");
        return { ...c, appId: draft.id };
    };

    const interviewAt = (panel, extra = {}) => ({
        title: "Technical interview", kind: "interview", mode: "video", startsAt: inDays(3), durationMin: 60, timezone: "Asia/Kolkata",
        location: "Video call", instructions: "The joining link arrives a day before.", panel, ...extra
    });

    return { next, owner, account, staff, partner, draftRole, publish, openRole, apply, interviewAt, noticeVersion: () => noticeVersion };
};

/** Offer terms with pay inside the test roles' approved range (INR 18-26 lakh a year). */
const OFFER_TERMS = { startDate: dateIn(30), respondBy: dateIn(10), payAmount: 2000000, payCurrency: "INR", payPeriod: "year", payNote: "Agreed with the hiring manager for this level." };

/**
 * Takes an application at the Offer stage to an accepted offer: prepared, sent for approval,
 * approved (by `approver`, default the same person: the owner may approve their own), sent, and
 * accepted by the candidate when given, else recorded by the team. Returns the offer id.
 */
const acceptOffer = async (api, token, appId, { candidate = null, approver = null, terms = {} } = {}) => {
    const app = must(await api.call("POST", `/hiring/applications/${appId}/offers`, { token, body: { ...OFFER_TERMS, ...terms } }), 201, "prepare offer");
    const offerId = app.offers[0].id;
    must(await api.call("POST", `/hiring/offers/${offerId}/submit`, { token }), 200, "submit offer");
    must(await api.call("POST", `/hiring/offers/${offerId}/approve`, { token: approver ? approver.token : token }), 200, "approve offer");
    must(await api.call("POST", `/hiring/offers/${offerId}/extend`, { token }), 200, "send offer");
    if (candidate) must(await api.call("POST", `/careers/me/applications/${appId}/offer-answer`, { token: candidate.token, body: { offerId, answer: "accepted" } }), 200, "candidate accepts");
    else must(await api.call("POST", `/hiring/offers/${offerId}/answer`, { token, body: { answer: "accepted", note: "Accepted on a call with the recruiter." } }), 200, "record acceptance");
    return offerId;
};

module.exports = { kit, must, refused, LISTING, DAY, inDays, dateIn, PW, OFFER_TERMS, acceptOffer };
