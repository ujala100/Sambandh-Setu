/**
 * The talent community: candidates who would like to hear about future roles, and the kind of work
 * they are interested in.
 *
 * Joining is the candidate's own choice, made after reading the privacy notice (the consent is kept
 * with its version). It lasts TALENT_MONTHS from joining or the last renewal, then retention removes
 * it (privacy.js); the candidate can leave at any time. Recruiters, recruiting administrators and
 * owners can list it to contact people about roles that fit; hiring partners, hiring managers,
 * interviewers and auditors cannot. Every list view and every CV link opened is logged. Nothing here
 * ranks people: the list is in the order people joined, filtered only by what they chose.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./catalog");
const Notice = require("./privacyNotice");
const { need } = require("./access");
const { audit, asCandidate, addMonths, marks, pageOf, paged, cvLink, cloudService, likeEscape } = require("./common");

const TALENT_MONTHS = 12;
const NOTE_MAX = 500;
const LIMITS = { families: 5, levels: 4, modes: 3, countries: 5 };

const bad = (message, field) => ApiError.badRequest(message, field ? [{ field }] : []);
const nowStr = () => nowIso();

const pick = (value, field, allowed, max) => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) throw bad(`${field} must be a list`, field);
    const items = [...new Set(value.map((v) => String(v)))];
    if (items.length > max) throw bad(`Choose up to ${max}`, field);
    const wrong = items.find((v) => !allowed.includes(v));
    if (wrong) throw bad(`"${wrong.slice(0, 40)}" is not one of the choices`, field);
    return items;
};

/** What a candidate is interested in. At least one department; the rest is optional. */
const cleanInterests = (body = {}) => {
    const countries = C.COUNTRY_CODES.filter((c) => c !== C.WORLDWIDE);
    // Key order matters: listForStaff matches each list up to the next key.
    const out = {
        families: pick(body.families, "families", C.keysOf(C.FAMILIES), LIMITS.families),
        levels: pick(body.levels, "levels", C.keysOf(C.LEVELS), LIMITS.levels),
        modes: pick(body.modes, "modes", C.keysOf(C.WORK_MODES), LIMITS.modes),
        countries: pick(body.countries, "countries", countries, LIMITS.countries),
        note: body.note === undefined || body.note === null ? "" : H.str(body.note, "note", { max: NOTE_MAX })
    };
    if (!out.families.length) throw bad("Choose at least one department you are interested in", "families");
    return out;
};

const named = (interests) => ({
    families: interests.families.map((k) => ({ key: k, name: C.nameOf(C.FAMILIES, k) || k })),
    levels: interests.levels.map((k) => ({ key: k, name: C.nameOf(C.LEVELS, k) || k })),
    modes: interests.modes.map((k) => ({ key: k, name: C.nameOf(C.WORK_MODES, k) || k })),
    countries: interests.countries.map((k) => ({ key: k, name: C.countryName(k) })),
    note: interests.note || ""
});

const interestsOf = (candidate) => {
    const raw = H.parseJson(candidate.talent_interests, {});
    return { families: raw.families || [], levels: raw.levels || [], modes: raw.modes || [], countries: raw.countries || [], note: raw.note || "" };
};

const isMember = (candidate, now = nowStr()) => Boolean(candidate.talent_joined_at && candidate.talent_until && candidate.talent_until > now);

// ---------------- The candidate's side ----------------

const mine = (candidate) => {
    const member = isMember(candidate);
    return {
        member, months: TALENT_MONTHS, noticeVersion: Notice.VERSION,
        interests: member ? named(interestsOf(candidate)) : null, joinedAt: member ? candidate.talent_joined_at : null, until: member ? candidate.talent_until : null,
        cvLink: candidate.cv_link || ""
    };
};

const reload = (id) => getDb().prepare("SELECT * FROM candidates WHERE id = ?").get(id);

/**
 * Joins, changes interests or renews: body { families, levels?, modes?, countries?, note?, cvLink?,
 * consent: true, noticeVersion }. Every save runs TALENT_MONTHS from now.
 */
const join = async (candidate, body = {}) => {
    if (candidate.restricted_at) throw new ApiError(409, "RESTRICTED", "The use of your data is restricted, so you cannot join the talent community until the restriction is lifted.");
    if (body.consent !== true) throw bad("Confirm that you have read the privacy notice", "consent");
    if (body.noticeVersion !== Notice.VERSION) throw new ApiError(409, "NOTICE_CHANGED", "The privacy notice has changed. Please read the current version.", [{ field: "noticeVersion" }]);
    const interests = cleanInterests(body);
    const link = body.cvLink === undefined ? undefined : cvLink(body.cvLink);
    const now = nowStr();
    const joined = isMember(candidate) ? candidate.talent_joined_at : now;
    await getDb().transaction(async (tx) => {
        await tx.prepare(`UPDATE candidates SET talent_interests = ?, talent_joined_at = ?, talent_until = ?${link !== undefined ? ", cv_link = ?" : ""}, updated_at = ? WHERE id = ?`)
            .run(JSON.stringify(interests), joined, addMonths(TALENT_MONTHS), ...(link !== undefined ? [link] : []), now, candidate.id);
        await tx.prepare("INSERT INTO candidate_consents (id, candidate_id, application_id, kind, version, granted, created_at) VALUES (?, ?, NULL, 'talent_community', ?, 1, ?)")
            .run(generateId(), candidate.id, Notice.VERSION, now);
        await audit(asCandidate(candidate), isMember(candidate) ? "talent.update" : "talent.join", { type: "candidate", id: candidate.id, detail: { families: interests.families.length } }, tx);
    });
    return mine(await reload(candidate.id));
};

/** Leaves the talent community: the interests are deleted straight away. */
const leave = async (candidate) => {
    if (!candidate.talent_joined_at) return mine(candidate);
    const now = nowStr();
    await getDb().transaction(async (tx) => {
        await tx.prepare("UPDATE candidates SET talent_interests = '{}', talent_joined_at = NULL, talent_until = NULL, updated_at = ? WHERE id = ?").run(now, candidate.id);
        await tx.prepare("INSERT INTO candidate_consents (id, candidate_id, application_id, kind, version, granted, created_at) VALUES (?, ?, NULL, 'talent_community', ?, 0, ?)")
            .run(generateId(), candidate.id, Notice.VERSION, now);
        await audit(asCandidate(candidate), "talent.leave", { type: "candidate", id: candidate.id }, tx);
    });
    return mine(await reload(candidate.id));
};

// ---------------- The hiring team's side ----------------

/** Staff who may see the talent community: they manage applications, and are not a hiring partner. */
const canSee = (actor) => actor.permissions.has("applications.manage") && actor.scope !== "partner";
const needSee = (actor) => {
    need(actor, "applications.manage");
    if (!canSee(actor)) throw ApiError.forbidden("Hiring partners do not see the talent community");
};

const MEMBER_WHERE = "c.talent_joined_at IS NOT NULL AND c.talent_until > ? AND c.erased_at IS NULL AND c.restricted_at IS NULL";
/**
 * Interests are stored as JSON written by cleanInterests, always with the keys in this order. A key
 * matches only between its list's opening and the next key, so a value never matches another list.
 */
const NEXT_KEY = { families: "levels", levels: "modes", modes: "countries", countries: "note" };
const inList = (list, value) => `%"${list}":[%"${likeEscape(value)}"%],"${NEXT_KEY[list]}":%`;

/**
 * query: family, level, mode, country (one key each), q (words in the name or note), page. In the
 * order people joined, newest first. Each view is logged with its filters.
 */
const listForStaff = async (actor, query = {}) => {
    needSee(actor);
    const where = [MEMBER_WHERE];
    const params = [nowStr()];
    const filter = (key, list, column) => {
        const v = typeof query[key] === "string" ? query[key] : "";
        if (!v) return;
        if (!list.includes(v)) throw bad("Choose one of the options", key);
        where.push("c.talent_interests LIKE ? ESCAPE '\\'");
        params.push(inList(column, v));
    };
    filter("family", C.keysOf(C.FAMILIES), "families");
    filter("level", C.keysOf(C.LEVELS), "levels");
    filter("mode", C.keysOf(C.WORK_MODES), "modes");
    filter("country", C.COUNTRY_CODES, "countries");
    for (const term of String(query.q || "").toLowerCase().trim().slice(0, 80).split(/\s+/).filter(Boolean).slice(0, 5)) {
        // The name, or the note (the last key of the interests).
        where.push("(LOWER(c.full_name) LIKE ? ESCAPE '\\' OR LOWER(c.talent_interests) LIKE ? ESCAPE '\\')");
        params.push(`%${likeEscape(term)}%`, `%"note":"%${likeEscape(term)}%`);
    }
    const db = getDb();
    const p = pageOf(query, 25);
    const total = Number((await db.prepare(`SELECT COUNT(*) AS n FROM candidates c WHERE ${where.join(" AND ")}`).get(...params)).n);
    const rows = await db.prepare(`SELECT c.id, c.full_name, c.email, c.phone, c.country, c.timezone, c.links, c.cv_link, c.talent_interests, c.talent_joined_at, c.talent_until,
            (SELECT COUNT(*) FROM applications a WHERE a.candidate_id = c.id AND a.status <> 'draft' AND a.erased_at IS NULL) AS applications
        FROM candidates c WHERE ${where.join(" AND ")} ORDER BY c.talent_joined_at DESC, c.id LIMIT ? OFFSET ?`).all(...params, p.pageSize, p.offset);
    await audit(actor, "talent.view", {
        type: "talent", id: "list",
        detail: { filters: ["family", "level", "mode", "country", "q"].filter((k) => query[k]), shown: rows.length, page: p.page }
    });
    return paged(rows.map((r) => ({
        candidateId: r.id, name: r.full_name, email: r.email, phone: r.phone, country: C.countryName(r.country), timezone: r.timezone,
        links: H.parseJson(r.links, []), hasCvLink: Boolean(r.cv_link), cvService: r.cv_link ? cloudService(r.cv_link) : "",
        interests: named(interestsOf({ talent_interests: r.talent_interests })), joinedAt: r.talent_joined_at, until: r.talent_until,
        applications: Number(r.applications)
    })), total, p);
};

/** The CV link of someone in the talent community, for a person to open. Logged. */
const cvLinkFor = async (actor, candidateId) => {
    needSee(actor);
    const row = await getDb().prepare(`SELECT c.id, c.cv_link FROM candidates c WHERE c.id = ? AND ${MEMBER_WHERE}`).get(H.id(candidateId, "candidateId"), nowStr());
    if (!row) throw ApiError.notFound("This person is not in the talent community");
    if (!row.cv_link) throw ApiError.notFound("This person has not added a CV link");
    await audit(actor, "talent.cv_link", { type: "candidate", id: row.id });
    return { url: row.cv_link, service: cloudService(row.cv_link) };
};

// ---------------- Privacy ----------------

/** For the candidate's data copy. */
const exportFor = (candidate) => (candidate.talent_joined_at
    ? { member: isMember(candidate), interests: named(interestsOf(candidate)), joinedAt: candidate.talent_joined_at, until: candidate.talent_until }
    : { member: false });

/** Retention: membership that ran out is removed. Returns how many. */
const expire = async () => {
    const now = nowStr();
    const res = await getDb().prepare("UPDATE candidates SET talent_interests = '{}', talent_joined_at = NULL, talent_until = NULL, updated_at = ? WHERE talent_joined_at IS NOT NULL AND (talent_until IS NULL OR talent_until <= ?)")
        .run(now, now);
    return Number(res.changes || 0);
};

module.exports = { TALENT_MONTHS, LIMITS, cleanInterests, mine, join, leave, canSee, listForStaff, cvLinkFor, exportFor, expire, isMember };
