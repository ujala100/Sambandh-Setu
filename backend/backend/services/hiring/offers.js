/**
 * Offers: what the hiring team offers a candidate, approved by a second person before the candidate
 * sees it.
 *
 * 1. At the Offer stage, someone who records decisions (applications.decide) prepares the offer: job
 *    title, start date, pay, work mode and place, other terms, and the date to reply by.
 * 2. They send it for approval. The pay is compared with the role's approved pay ranges in the same
 *    currency and period; outside them, or with no such range, the person must say why.
 * 3. Another person who records decisions approves it, or sends it back with a reason. The platform
 *    owner may approve their own, and the audit log says so, as for roles and pay.
 * 4. Someone sends the approved offer to the candidate, who sees it in their careers account and
 *    accepts or declines it there. The team can also record an answer the candidate gave another way.
 * 5. "Hired" needs the latest offer to be accepted (pipeline.js decide). Any other decision, and the
 *    candidate withdrawing, withdraws an offer that is still open.
 *
 * One open offer per application at a time. A changed offer is a new version; old ones stay for the
 * record. Offer terms are seen by people who manage applications or record decisions, and by the
 * candidate once sent; interview panels and auditors see only the status. Nothing here is a contract:
 * any formal offer letter comes from the hiring team.
 *
 * Seats: a role's openings are its seats. A sent offer holds a seat until its reply date, an accepted
 * one until the hire is recorded (then the seat is filled). An offer is sent only while a seat is free,
 * checked inside the same transaction with the role row locked, so two people cannot give away the
 * last seat at once. When every seat is taken an approved offer can wait on a waitlist, and the
 * candidate is told their place. Offers that lapse (no reply by the date, run daily), are declined or
 * withdrawn, and applications that close without a hire give their seat back; the people behind the
 * first offer on the waitlist are then told. Offers never close a role: only people do.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const Roles = require("./roles");
const { can, need } = require("./access");
const { audit, asCandidate, notify, notifyStaff, staffWithRole, today, addDays } = require("./common");

// pipeline.js and applications.js use this module, so they are loaded when first needed.
const Pipeline = () => require("./pipeline");
const Apps = () => require("./applications");
const Messages = () => require("./messages");

const OPEN = ["draft", "pending", "approved", "extended"];
const STATUS_NAMES = {
    draft: "Being prepared", pending: "Waiting for approval", approved: "Approved, not sent yet", rejected: "Sent back for changes",
    extended: "Sent to the candidate", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn", expired: "Lapsed: no reply by the date"
};
/** The furthest reply date an offer may give. */
const MAX_REPLY_DAYS = 60;
const MAX_AMOUNT = 1e12;

const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
/** Optional text: '' when empty, else trimmed and checked. */
const text = (value, field, { max, min = 0 }) => {
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") throw bad(`${field} must be text`, field);
    const v = value.trim();
    if (v.length > max) throw bad(`${field} must be at most ${max} characters`, field);
    if (v && min && v.length < min) throw bad(`${field} must be at least ${min} characters`, field);
    return v;
};
const reason = (value, field, what) => {
    const v = text(value, field, { max: 1000 });
    if (v.length < 10) throw bad(`${what} (at least 10 characters)`, field);
    return v;
};

// ---------------- Loading ----------------

const offerRow = async (actor, offerId, db = getDb()) => {
    const row = await db.prepare("SELECT * FROM application_offers WHERE id = ?").get(H.id(offerId, "offerId"));
    if (!row) throw ApiError.notFound("Offer not found");
    // The application decides who may see it: scope, partner and so on.
    const app = await Pipeline().loadApplication(actor, row.application_id, db);
    return { offer: row, app };
};

const latest = (applicationId, db = getDb()) => db.prepare("SELECT * FROM application_offers WHERE application_id = ? ORDER BY version DESC LIMIT 1").get(applicationId);

const assertOpenApplication = (app) => {
    if (app.erased_at) throw new ApiError(409, "ERASED", "This candidate's data has been erased.");
    if (app.status !== "active") throw new ApiError(409, "NOT_ACTIVE", "This application is closed.");
    if (app.restricted_at) {
        throw new ApiError(409, "PROCESSING_RESTRICTED", "The candidate asked us to restrict the use of their data. Offers are paused until a privacy administrator lifts the restriction.");
    }
};

// ---------------- Seats ----------------

/** A role's seats: total (openings), filled (hired), reserved (offers holding a seat), available, and approved offers waiting for one. */
const seats = async (roleId, db = getDb()) => {
    const role = await db.prepare("SELECT openings FROM job_roles WHERE id = ?").get(roleId);
    const total = Number(role?.openings || 0);
    const filled = Number((await db.prepare("SELECT COUNT(*) AS n FROM applications WHERE role_id = ? AND status = 'hired'").get(roleId)).n);
    const reserved = Number((await db.prepare(`SELECT COUNT(DISTINCT o.application_id) AS n FROM application_offers o JOIN applications a ON a.id = o.application_id
        WHERE o.role_id = ? AND a.status = 'active' AND (o.status = 'accepted' OR (o.status = 'extended' AND o.respond_by >= ?))`).get(roleId, today())).n);
    const waitlisted = Number((await db.prepare(`SELECT COUNT(*) AS n FROM application_offers o JOIN applications a ON a.id = o.application_id
        WHERE o.role_id = ? AND a.status = 'active' AND o.status = 'approved' AND o.waitlisted_at IS NOT NULL`).get(roleId)).n);
    return { total, filled, reserved, available: Math.max(0, total - filled - reserved), waitlisted };
};

/** Inside a transaction: on Postgres, lock the role row so two offers cannot take the last seat at once. SQLite runs one transaction at a time. */
const lockRole = async (roleId, tx) => {
    if (tx.isPostgres) await tx.prepare("SELECT id FROM job_roles WHERE id = ? FOR UPDATE").get(roleId);
};

const WAITING = "o.role_id = ? AND a.status = 'active' AND o.status = 'approved' AND o.waitlisted_at IS NOT NULL";

/** An offer's place on its role's waitlist, from 1. */
const waitPosition = async (offer, db = getDb()) => 1 + Number((await db.prepare(`SELECT COUNT(*) AS n FROM application_offers o JOIN applications a ON a.id = o.application_id
    WHERE ${WAITING} AND (o.waitlisted_at < ? OR (o.waitlisted_at = ? AND o.id < ?))`).get(offer.role_id, offer.waitlisted_at, offer.waitlisted_at, offer.id)).n);

/** A seat came back: tell the people behind the first offer on the waitlist. Returns whether anyone was told. */
const seatFreed = async (roleId, db = getDb()) => {
    const first = await db.prepare(`SELECT o.id, o.prepared_by, a.id AS application_id, a.ref, a.recruiter_id, r.title FROM application_offers o
        JOIN applications a ON a.id = o.application_id JOIN job_roles r ON r.id = o.role_id WHERE ${WAITING} ORDER BY o.waitlisted_at, o.id LIMIT 1`).get(roleId);
    if (!first || (await seats(roleId, db)).available < 1) return false;
    await notifyStaff([first.prepared_by, first.recruiter_id], {
        type: "offer_seat", title: `A seat is free: ${first.title}`, body: `${first.ref} is first on the waitlist. Send the offer when you are ready.`, refType: "application", refId: first.application_id
    }, db);
    return true;
};

// ---------------- Terms ----------------

const roleDefaults = async (app, db) => {
    const role = await db.prepare("SELECT title, work_mode FROM job_roles WHERE id = ?").get(app.role_id);
    const places = await db.prepare("SELECT city, country, details FROM job_role_locations WHERE role_id = ? ORDER BY position").all(app.role_id);
    const location = places.map((p) => p.details || [p.city, C.countryName(p.country)].filter(Boolean).join(", ")).filter(Boolean).join("; ").slice(0, 200);
    return { job_title: role?.title || app.role_title, work_mode: role?.work_mode || "", location };
};

/** The fields a draft may set. Anything left out keeps its value. */
const cleanTerms = (body = {}) => {
    const f = {};
    if (body.jobTitle !== undefined) f.job_title = H.str(body.jobTitle, "jobTitle", { min: 2, max: 120 });
    if (body.startDate !== undefined) {
        const v = text(body.startDate, "startDate", { max: 10 });
        if (v && !isDate(v)) throw bad("Enter the start date as YYYY-MM-DD", "startDate");
        f.start_date = v;
    }
    if (body.payAmount !== undefined) {
        if (body.payAmount === null || body.payAmount === "") f.pay_amount = null;
        else {
            const n = Number(String(body.payAmount).replace(/[\s,]/g, ""));
            if (!Number.isInteger(n) || n < 1 || n > MAX_AMOUNT) throw bad("Enter the pay as a whole number", "payAmount");
            f.pay_amount = n;
        }
    }
    if (body.payCurrency !== undefined) {
        const v = text(body.payCurrency, "payCurrency", { max: 3 }).toUpperCase();
        if (v && !C.CURRENCIES.has(v)) throw bad("Choose a currency from the list", "payCurrency");
        f.pay_currency = v;
    }
    if (body.payPeriod !== undefined) {
        const v = text(body.payPeriod, "payPeriod", { max: 10 });
        if (v && !C.keysOf(C.PAY_PERIODS).includes(v)) throw bad("Choose how often the pay is counted", "payPeriod");
        f.pay_period = v;
    }
    if (body.payNote !== undefined) f.pay_note = text(body.payNote, "payNote", { max: 500 });
    if (body.workMode !== undefined) {
        const v = text(body.workMode, "workMode", { max: 20 });
        if (v && !C.keysOf(C.WORK_MODES).includes(v)) throw bad("Choose a work mode from the list", "workMode");
        f.work_mode = v;
    }
    if (body.location !== undefined) f.location = text(body.location, "location", { max: 200 });
    if (body.terms !== undefined) f.terms = text(body.terms, "terms", { max: 2000 });
    if (body.internalNote !== undefined) f.internal_note = text(body.internalNote, "internalNote", { max: 1000 });
    if (body.respondBy !== undefined) {
        const v = text(body.respondBy, "respondBy", { max: 10 });
        if (v && !isDate(v)) throw bad("Enter the reply date as YYYY-MM-DD", "respondBy");
        f.respond_by = v;
    }
    return f;
};

/** How the offer's pay compares with the role's approved ranges in the same currency and period. */
const payCheck = async (offer, db = getDb()) => {
    if (!offer.pay_amount || !offer.pay_currency || !offer.pay_period) return { state: "incomplete", ranges: [] };
    const ranges = await db.prepare("SELECT country, min_amount, max_amount FROM job_compensations WHERE role_id = ? AND status = 'approved' AND currency = ? AND period = ? ORDER BY min_amount")
        .all(offer.role_id, offer.pay_currency, offer.pay_period);
    const list = ranges.map((r) => ({ country: r.country ? C.countryName(r.country) : "", min: Number(r.min_amount), max: Number(r.max_amount) }));
    if (!list.length) return { state: "no_range", ranges: [] };
    const amount = Number(offer.pay_amount);
    return { state: list.some((r) => amount >= r.min && amount <= r.max) ? "within" : "outside", ranges: list };
};

/** What must be there before an offer goes for approval or to the candidate. */
const assertComplete = async (offer, db) => {
    const now = today();
    if (!offer.start_date) throw bad("Add the start date", "startDate");
    if (offer.start_date < now) throw bad("The start date has passed. Choose a later one.", "startDate");
    if (!offer.pay_amount || !offer.pay_currency || !offer.pay_period) throw bad("Add the pay: amount, currency and how often it is counted", "payAmount");
    if (!offer.respond_by) throw bad("Add the date the candidate should reply by", "respondBy");
    if (offer.respond_by < now) throw bad("The reply date has passed. Choose a later one.", "respondBy");
    if (offer.respond_by > addDays(MAX_REPLY_DAYS).slice(0, 10)) throw bad(`Give the candidate at most ${MAX_REPLY_DAYS} days to reply`, "respondBy");
    const check = await payCheck(offer, db);
    if (check.state !== "within" && String(offer.pay_note || "").length < 10) {
        throw bad(check.state === "no_range"
            ? "This role has no approved pay range in this currency and period. Say why this pay is right (at least 10 characters); the approver will see it."
            : "This pay is outside the role's approved range. Say why (at least 10 characters); the approver will see it.", "payNote");
    }
    return check;
};

// ---------------- Views ----------------

const payView = (o) => (o.pay_amount ? { amount: Number(o.pay_amount), currency: o.pay_currency, period: o.pay_period, periodName: C.nameOf(C.PAY_PERIODS, o.pay_period) } : null);

/** Offers on an application for the hiring team, newest first. Terms only for people who manage applications or record decisions. */
const forStaff = async (actor, app, db = getDb()) => {
    const rows = await db.prepare("SELECT * FROM application_offers WHERE application_id = ? ORDER BY version DESC").all(app.id);
    if (!rows.length) return [];
    const terms = !app.erased_at && (can(actor, "applications.manage") || can(actor, "applications.decide"));
    const decide = can(actor, "applications.decide");
    const names = await Roles.nameMap(rows.flatMap((o) => [o.prepared_by, o.reviewed_by, o.extended_by, o.answer_recorded_by, o.withdrawn_by, o.waitlisted_by]));
    const open = app.status === "active" && !app.erased_at && !app.restricted_at;
    const free = (await seats(app.role_id, db)).available;
    const out = [];
    for (const o of rows) {
        const waiting = o.status === "approved" && Boolean(o.waitlisted_at) && app.status === "active";
        const base = {
            id: o.id, version: o.version, status: o.status, statusName: waiting ? "Approved, on the waitlist" : STATUS_NAMES[o.status],
            preparedBy: names[o.prepared_by] || "", preparedAt: o.prepared_at, submittedAt: o.submitted_at, reviewedBy: names[o.reviewed_by] || "", reviewedAt: o.reviewed_at,
            extendedAt: o.extended_at, answeredAt: o.answered_at, answeredVia: o.answered_via, withdrawnAt: o.withdrawn_at, expiredAt: o.expired_at,
            waitlist: waiting ? { since: o.waitlisted_at, position: await waitPosition(o, db), by: names[o.waitlisted_by] || "" } : null
        };
        if (!terms) { out.push(base); continue; }
        const own = o.prepared_by === actor.id;
        out.push({
            ...base,
            jobTitle: o.job_title, startDate: o.start_date, pay: payView(o), payCheck: await payCheck(o, db), payNote: o.pay_note,
            workMode: o.work_mode, workModeName: C.nameOf(C.WORK_MODES, o.work_mode), location: o.location, terms: o.terms, internalNote: o.internal_note,
            respondBy: o.respond_by, reviewNote: o.review_note, answerNote: o.answer_note, answerRecordedBy: names[o.answer_recorded_by] || "", withdrawnBy: names[o.withdrawn_by] || "",
            can: {
                edit: decide && open && ["draft", "rejected"].includes(o.status),
                submit: decide && open && o.status === "draft",
                approve: decide && open && o.status === "pending" && (!own || actor.role === "owner"),
                approveOwn: decide && open && o.status === "pending" && own && actor.role === "owner",
                extend: decide && open && o.status === "approved" && free > 0,
                waitlist: decide && open && o.status === "approved" && !o.waitlisted_at && free < 1,
                record: decide && open && o.status === "extended",
                withdraw: decide && [...OPEN, "accepted"].includes(o.status) && app.status === "active"
            }
        });
    }
    return out;
};

/** Offers the candidate was sent, newest first. Drafts, approvals and internal notes are never shown. */
const forCandidate = async (applicationId, { active = true } = {}, db = getDb()) => {
    const rows = await db.prepare("SELECT * FROM application_offers WHERE application_id = ? AND extended_at IS NOT NULL ORDER BY version DESC").all(applicationId);
    const now = today();
    return rows.map((o) => ({
        id: o.id, version: o.version, status: o.status,
        statusName: o.status === "extended" && o.respond_by < now ? "The date to reply has passed"
            : { extended: "Waiting for your reply", accepted: "You accepted", declined: "You declined", withdrawn: "Withdrawn by the hiring team", expired: "The date to reply passed" }[o.status] || STATUS_NAMES[o.status],
        jobTitle: o.job_title, startDate: o.start_date, pay: payView(o), workModeName: C.nameOf(C.WORK_MODES, o.work_mode), location: o.location, terms: o.terms,
        respondBy: o.respond_by, sentAt: o.extended_at, answeredAt: o.answered_at, yourNote: o.answered_via === "candidate" ? o.answer_note : "",
        canAnswer: active && o.status === "extended" && o.respond_by >= now
    }));
};

/** The candidate's place on the waitlist, when an offer for them is approved but every seat is taken. */
const waitlistFor = async (applicationId, db = getDb()) => {
    const o = await latest(applicationId, db);
    if (!o || o.status !== "approved" || !o.waitlisted_at) return null;
    return { since: o.waitlisted_at, position: await waitPosition(o, db) };
};

// ---------------- The hiring team ----------------

const view = async (actor, applicationId) => Pipeline().getApplication(actor, applicationId);

const history = (app, actor, toStatus, note, tx) => Apps().addHistory(app.id, { type: "offer", fromStatus: "", toStatus, actorKind: actor.kind === "candidate" ? "candidate" : "staff", actorId: actor.id, note }, tx);

/** Starts an offer at the Offer stage. body: any of the terms. */
const prepare = async (actor, applicationId, body = {}) => {
    need(actor, "applications.decide");
    const db = getDb();
    const app = await Pipeline().loadApplication(actor, applicationId, db);
    assertOpenApplication(app);
    const stage = (await Apps().stagesById(app.role_id, db))[app.stage_id];
    if (stage?.kind !== "offer") throw new ApiError(409, "WRONG_STAGE", "Move the application to the Offer stage first.");
    const f = { ...(await roleDefaults(app, db)), ...cleanTerms(body) };
    // A sent offer whose reply date passed lapses now, rather than at the next daily run.
    await expireLapsed({ applicationId: app.id }, db);
    const now = nowIso();
    await db.transaction(async (tx) => {
        const open = await tx.prepare(`SELECT id FROM application_offers WHERE application_id = ? AND status IN (${OPEN.map(() => "?").join(", ")})`).get(app.id, ...OPEN);
        if (open) throw new ApiError(409, "OFFER_OPEN", "This application already has an offer in progress. Change it, or withdraw it first.");
        const version = Number((await tx.prepare("SELECT COALESCE(MAX(version), 0) AS n FROM application_offers WHERE application_id = ?").get(app.id)).n) + 1;
        const id = generateId();
        await tx.prepare(`INSERT INTO application_offers (id, application_id, role_id, version, status, job_title, start_date, pay_amount, pay_currency, pay_period, pay_note, work_mode, location,
                terms, internal_note, respond_by, prepared_by, prepared_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(id, app.id, app.role_id, version, f.job_title, f.start_date || "", f.pay_amount ?? null, f.pay_currency || "", f.pay_period || "", f.pay_note || "", f.work_mode || "",
                f.location || "", f.terms || "", f.internal_note || "", f.respond_by || "", actor.id, now, now, now);
        await history(app, actor, "draft", "", tx);
        await audit(actor, "offer.prepare", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, offer: id, version } }, tx);
    });
    return view(actor, app.id);
};

/** Changes a draft, or an offer that was sent back (which makes it a draft again). */
const update = async (actor, offerId, body = {}) => {
    need(actor, "applications.decide");
    const db = getDb();
    const { offer, app } = await offerRow(actor, offerId, db);
    assertOpenApplication(app);
    if (!["draft", "rejected"].includes(offer.status)) throw new ApiError(409, "OFFER_LOCKED", "Only an offer being prepared, or one sent back, can be changed. Withdraw it and prepare a new one.");
    const f = cleanTerms(body);
    const keys = Object.keys(f);
    const now = nowIso();
    const done = await db.prepare(`UPDATE application_offers SET ${[...keys.map((k) => `${k} = ?`), "status = 'draft'", "updated_at = ?"].join(", ")} WHERE id = ? AND status = ?`)
        .run(...keys.map((k) => f[k]), now, offer.id, offer.status);
    if (Number(done.changes) !== 1) throw new ApiError(409, "CHANGED", "Someone else just changed this offer. Reload the page.");
    await audit(actor, "offer.update", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, offer: offer.id, fields: keys } });
    return view(actor, app.id);
};

/** Who is asked to approve: the application's recruiter and hiring manager, owners and recruiting administrators; not the person who prepared it. */
const approvers = async (app, preparedBy, db) => {
    const leads = await staffWithRole(["owner", "recruiting_admin"], db);
    return [app.recruiter_id, app.manager_id, ...leads].filter((id) => id && id !== preparedBy);
};

/**
 * Moves an offer from one status to another. `set` gives the other fields (or throws); `guard` runs
 * inside the transaction, before the change (the seat check); `after` runs inside it, after.
 */
const transition = async (actor, offerId, from, to, set, { auditAction, detail = {}, guard = null, after = null, note = "" } = {}) => {
    const db = getDb();
    const { offer, app } = await offerRow(actor, offerId, db);
    if (to !== "withdrawn") assertOpenApplication(app);
    if (![].concat(from).includes(offer.status)) throw new ApiError(409, "OFFER_STATUS", `This offer is ${STATUS_NAMES[offer.status].toLowerCase()}, so it cannot be ${{ pending: "sent for approval", approved: "approved", rejected: "sent back", extended: "sent", accepted: "marked accepted", declined: "marked declined", withdrawn: "withdrawn" }[to]}.`);
    const extra = typeof set === "function" ? await set(offer, app, db) : set;
    const now = nowIso();
    const fields = { ...extra, status: to, updated_at: now };
    const keys = Object.keys(fields);
    await db.transaction(async (tx) => {
        if (guard) await guard(offer, app, tx);
        const done = await tx.prepare(`UPDATE application_offers SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ? AND status = ?`).run(...keys.map((k) => fields[k]), offer.id, offer.status);
        if (Number(done.changes) !== 1) throw new ApiError(409, "CHANGED", "Someone else just changed this offer. Reload the page.");
        await history(app, actor, to, note, tx);
        await audit(actor, auditAction, { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, offer: offer.id, version: offer.version, ...detail } }, tx);
        if (after) await after(offer, app, tx);
    });
    return { offer, app };
};

const submit = async (actor, offerId) => {
    need(actor, "applications.decide");
    let check = null;
    const { app } = await transition(actor, offerId, "draft", "pending", async (offer, _app, db) => {
        check = await assertComplete(offer, db);
        return { submitted_at: nowIso(), reviewed_by: null, reviewed_at: null, review_note: "" };
    }, {
        auditAction: "offer.submit",
        after: async (offer, a, tx) => {
            await notifyStaff(await approvers(a, offer.prepared_by, tx), { type: "offer_approval", title: `An offer needs approval: ${a.role_title}`, body: a.ref, refType: "application", refId: a.id }, tx);
        }
    });
    return { ...(await view(actor, app.id)), payCheck: check };
};

const approve = async (actor, offerId, body = {}) => {
    need(actor, "applications.decide");
    const note = text(body.note, "note", { max: 1000 });
    // Filled in before the change is written, so the audit entry says whether it was their own offer.
    const detail = {};
    const { app } = await transition(actor, offerId, "pending", "approved", async (offer) => {
        const own = offer.prepared_by === actor.id;
        if (own && actor.role !== "owner") throw ApiError.forbidden("Someone other than the person who prepared the offer must approve it");
        detail.approvedOwnOffer = own;
        return { reviewed_by: actor.id, reviewed_at: nowIso(), review_note: note };
    }, {
        auditAction: "offer.approve", detail, note,
        after: async (offer, a, tx) => {
            if (!detail.approvedOwnOffer) await notify("staff", offer.prepared_by, { type: "offer_approved", title: `Offer approved: ${a.role_title}`, body: a.ref, refType: "application", refId: a.id }, tx);
        }
    });
    return view(actor, app.id);
};

const reject = async (actor, offerId, body = {}) => {
    need(actor, "applications.decide");
    const note = reason(body.note, "note", "Say what should change");
    const { app } = await transition(actor, offerId, "pending", "rejected", { reviewed_by: actor.id, reviewed_at: nowIso(), review_note: note }, {
        auditAction: "offer.reject", note,
        after: async (offer, a, tx) => {
            await notify("staff", offer.prepared_by, { type: "offer_rejected", title: `Offer sent back: ${a.role_title}`, body: note.slice(0, 200), refType: "application", refId: a.id }, tx);
        }
    });
    return view(actor, app.id);
};

/** Sends the approved offer to the candidate, if a seat is free (checked with the role locked). */
const extend = async (actor, offerId) => {
    need(actor, "applications.decide");
    const detail = {};
    const { offer, app } = await transition(actor, offerId, "approved", "extended", async (o) => {
        if (o.respond_by < today()) throw new ApiError(409, "REPLY_DATE_PASSED", "The reply date has passed. Withdraw this offer and prepare a new one.");
        return { extended_by: actor.id, extended_at: nowIso() };
    }, {
        auditAction: "offer.extend", detail,
        guard: async (_o, a, tx) => {
            await lockRole(a.role_id, tx);
            const s = await seats(a.role_id, tx);
            if (s.available < 1) {
                throw new ApiError(409, "SEATS_FULL", `${s.total === 1 ? "The role's one seat is" : `All ${s.total} seats are`} taken: ${s.filled} filled, ${s.reserved} held by offers. Put this offer on the waitlist, or wait for a seat to come back.`);
            }
            detail.seats = { total: s.total, filled: s.filled, reserved: s.reserved + 1 };
        }
    });
    await Messages().confirmation(app, {
        type: "offer", title: `You have an offer for ${app.role_title}`,
        body: `The hiring team has sent you an offer. Read it in your careers account and reply by ${offer.respond_by}.`
    });
    return view(actor, app.id);
};

/** The candidate answered another way (by email or phone): record it, with how they said it. */
const recordAnswer = async (actor, offerId, body = {}) => {
    need(actor, "applications.decide");
    const answer = H.oneOf(body.answer, "answer", ["accepted", "declined"]);
    const note = reason(body.note, "note", "Say how the candidate gave their answer");
    const { app } = await transition(actor, offerId, "extended", answer, { answered_at: nowIso(), answered_via: "staff", answer_note: note, answer_recorded_by: actor.id },
        { auditAction: "offer.answer_recorded", detail: { answer }, note });
    if (answer === "declined") await seatFreed(app.role_id);
    return view(actor, app.id);
};

const withdraw = async (actor, offerId, body = {}) => {
    need(actor, "applications.decide");
    const note = reason(body.note, "note", "Say why the offer is withdrawn");
    const { offer, app } = await transition(actor, offerId, [...OPEN, "accepted"], "withdrawn", { withdrawn_at: nowIso(), withdrawn_by: actor.id }, { auditAction: "offer.withdraw", note });
    if (["extended", "accepted"].includes(offer.status) && app.status === "active") {
        await Messages().confirmation(app, { type: "offer", title: `The offer for ${app.role_title} was withdrawn`, body: "The hiring team withdrew the offer they sent you. Your application is still open; they will tell you what happens next." });
        await seatFreed(app.role_id);
    }
    return view(actor, app.id);
};

/** Every seat is taken: the approved offer waits, and the candidate is told their place. */
const waitlist = async (actor, offerId) => {
    need(actor, "applications.decide");
    const db = getDb();
    const { offer, app } = await offerRow(actor, offerId, db);
    assertOpenApplication(app);
    if (offer.status !== "approved") throw new ApiError(409, "OFFER_STATUS", "Only an approved offer that has not been sent can wait for a seat.");
    if (offer.waitlisted_at) throw new ApiError(409, "ALREADY_WAITLISTED", "This offer is already on the waitlist.");
    const s = await seats(app.role_id, db);
    if (s.available > 0) throw new ApiError(409, "SEAT_AVAILABLE", "A seat is free: send the offer instead.");
    const now = nowIso();
    await db.transaction(async (tx) => {
        const done = await tx.prepare("UPDATE application_offers SET waitlisted_at = ?, waitlisted_by = ?, updated_at = ? WHERE id = ? AND status = 'approved' AND waitlisted_at IS NULL")
            .run(now, actor.id, now, offer.id);
        if (Number(done.changes) !== 1) throw new ApiError(409, "CHANGED", "Someone else just changed this offer. Reload the page.");
        await history(app, actor, "waitlisted", "", tx);
        await audit(actor, "offer.waitlist", { type: "application", id: app.id, roleId: app.role_id, partnerId: app.partner_id, detail: { ref: app.ref, offer: offer.id, version: offer.version, seats: { total: s.total, filled: s.filled, reserved: s.reserved } } }, tx);
    });
    const position = await waitPosition({ ...offer, waitlisted_at: now }, db);
    await Messages().confirmation(app, {
        type: "offer", title: `You are on the waitlist for ${app.role_title}`,
        body: `The hiring team would like to offer you a place, but every seat is taken for now. You are number ${position} on the waitlist. If a seat comes back, they will send you the offer.`
    });
    return view(actor, app.id);
};

/**
 * Offers sent and not answered by their reply date lapse and give their seat back. Run daily by the
 * roles-expire job, and for one application when a new offer is prepared. Returns how many lapsed.
 */
const expireLapsed = async ({ applicationId = null } = {}, db = getDb()) => {
    const rows = await db.prepare(`SELECT o.id, o.role_id, o.application_id, o.version, o.prepared_by, o.extended_by, a.ref, a.candidate_id, a.recruiter_id, a.manager_id, a.status AS app_status, r.title AS role_title, r.partner_id
        FROM application_offers o JOIN applications a ON a.id = o.application_id JOIN job_roles r ON r.id = o.role_id
        WHERE o.status = 'extended' AND o.respond_by < ?${applicationId ? " AND o.application_id = ?" : ""}`).all(today(), ...(applicationId ? [applicationId] : []));
    const roles = new Set();
    let lapsed = 0;
    for (const o of rows) {
        const now = nowIso();
        const done = await db.transaction(async (tx) => {
            const changed = await tx.prepare("UPDATE application_offers SET status = 'expired', expired_at = ?, updated_at = ? WHERE id = ? AND status = 'extended'").run(now, now, o.id);
            if (Number(changed.changes) !== 1) return false;
            await Apps().addHistory(o.application_id, { type: "offer", toStatus: "expired", actorKind: "system" }, tx);
            await audit("system", "offer.expire", { type: "application", id: o.application_id, roleId: o.role_id, partnerId: o.partner_id, detail: { ref: o.ref, offer: o.id, version: o.version } }, tx);
            await notifyStaff([o.prepared_by, o.extended_by, o.recruiter_id, o.manager_id], {
                type: "offer_expired", title: `Offer lapsed: ${o.role_title}`, body: `${o.ref}: no reply by the date, so the seat is free again.`, refType: "application", refId: o.application_id
            }, tx);
            return true;
        });
        if (!done) continue;
        lapsed += 1;
        roles.add(o.role_id);
        if (o.app_status === "active") {
            await Messages().confirmation({ id: o.application_id, candidate_id: o.candidate_id }, {
                type: "offer", title: `The offer for ${o.role_title} has lapsed`,
                body: "The date to reply to the offer has passed. Your application is still open: send the hiring team a message if you would still like the role."
            });
        }
    }
    for (const roleId of roles) await seatFreed(roleId, db);
    return lapsed;
};

// ---------------- The candidate ----------------

/** body: { offerId, answer: accepted | declined, note? } */
const answer = async (candidate, applicationId, body = {}) => {
    const app = await Apps().ownApplication(candidate, applicationId);
    if (app.status !== "active") throw new ApiError(409, "NOT_ACTIVE", "This application is closed.");
    const choice = H.oneOf(body.answer, "answer", ["accepted", "declined"]);
    const note = text(body.note, "note", { max: 1000 });
    const db = getDb();
    const offer = await db.prepare("SELECT * FROM application_offers WHERE id = ? AND application_id = ?").get(H.id(body.offerId, "offerId"), app.id);
    if (!offer || !offer.extended_at) throw ApiError.notFound("Offer not found");
    if (offer.status !== "extended") throw new ApiError(409, "OFFER_STATUS", "This offer has already been answered or withdrawn.");
    if (offer.respond_by < today()) throw new ApiError(409, "REPLY_DATE_PASSED", "The date to reply by has passed. Send the hiring team a message.");
    const role = await db.prepare("SELECT title, partner_id FROM job_roles WHERE id = ?").get(app.role_id);
    const now = nowIso();
    await db.transaction(async (tx) => {
        const done = await tx.prepare("UPDATE application_offers SET status = ?, answered_at = ?, answered_via = 'candidate', answer_note = ?, updated_at = ? WHERE id = ? AND status = 'extended'")
            .run(choice, now, note, now, offer.id);
        if (Number(done.changes) !== 1) throw new ApiError(409, "OFFER_STATUS", "This offer has already been answered or withdrawn.");
        await Apps().addHistory(app.id, { type: "offer", toStatus: choice, actorKind: "candidate", actorId: candidate.id, note }, tx);
        await audit(asCandidate(candidate), "offer.answer", { type: "application", id: app.id, roleId: app.role_id, partnerId: role.partner_id, detail: { ref: app.ref, offer: offer.id, answer: choice } }, tx);
        await notifyStaff([app.recruiter_id, app.manager_id, offer.prepared_by, offer.extended_by], {
            type: "offer_answer", title: `${choice === "accepted" ? "Offer accepted" : "Offer declined"}: ${role.title}`, body: app.ref, refType: "application", refId: app.id
        }, tx);
    });
    if (choice === "declined") await seatFreed(app.role_id);
    return Apps().candidateView(candidate, app.id);
};

// ---------------- Used by decisions, withdrawal and privacy ----------------

/** "Hired" needs the latest offer accepted. */
const assertAccepted = async (applicationId, db = getDb()) => {
    const last = await latest(applicationId, db);
    if (last?.status === "accepted") return last;
    throw new ApiError(409, "OFFER_NOT_ACCEPTED", last
        ? `The latest offer is ${STATUS_NAMES[last.status].toLowerCase()}. Hired needs an offer that was approved, sent and accepted.`
        : "Hired needs an offer that was approved, sent and accepted. Prepare the offer first.");
};

/**
 * Closes offers still in progress, and an accepted one not yet turned into a hire, when the
 * application closes another way. Returns how many. Call seatFreed for the role afterwards.
 */
const closeOpen = async (applicationId, { actorId = null } = {}, db = getDb()) => {
    const statuses = [...OPEN, "accepted"];
    const done = await db.prepare(`UPDATE application_offers SET status = 'withdrawn', withdrawn_at = ?, withdrawn_by = ?, updated_at = ? WHERE application_id = ? AND status IN (${statuses.map(() => "?").join(", ")})`)
        .run(nowIso(), actorId, nowIso(), applicationId, ...statuses);
    return Number(done.changes || 0);
};

/**
 * For a data copy, by application reference: the offers the candidate was sent. A full copy made by
 * staff (staff: true) also holds offers never sent and the internal notes.
 */
const exportFor = async (applicationIds, refOf, db = getDb(), { staff = false } = {}) => {
    if (!applicationIds.length) return [];
    const rows = await db.prepare(`SELECT * FROM application_offers WHERE ${staff ? "" : "extended_at IS NOT NULL AND "}application_id IN (${applicationIds.map(() => "?").join(", ")})
        ORDER BY application_id, version`).all(...applicationIds);
    return rows.map((o) => ({
        application: refOf[o.application_id] || "", version: o.version, status: STATUS_NAMES[o.status], jobTitle: o.job_title, startDate: o.start_date, pay: payView(o),
        workMode: C.nameOf(C.WORK_MODES, o.work_mode), location: o.location, terms: o.terms, respondBy: o.respond_by, sentAt: o.extended_at, answeredAt: o.answered_at,
        yourNote: o.answered_via === "candidate" ? o.answer_note : "", lapsedAt: o.expired_at,
        ...(staff ? { internal: { payNote: o.pay_note, note: o.internal_note, reviewNote: o.review_note, answerNote: o.answer_note, preparedAt: o.prepared_at, reviewedAt: o.reviewed_at, withdrawnAt: o.withdrawn_at, waitlistedAt: o.waitlisted_at } } : {})
    }));
};

module.exports = {
    OPEN, STATUS_NAMES, MAX_REPLY_DAYS, cleanTerms, payCheck, seats, seatFreed, forStaff, forCandidate, waitlistFor, prepare, update, submit, approve, reject, extend,
    waitlist, recordAnswer, withdraw, answer, expireLapsed, assertAccepted, closeOpen, exportFor
};
