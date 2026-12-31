/**
 * The centrally approved catalogue (B4, B17, B54) and the assessment rubrics (C61).
 *
 * Formats are versioned: editing makes a new draft version, and an instance always keeps the version it
 * was made from. A version is approved by someone with utsav.approve who did not write it, after its
 * purpose and central rules are written, its rubric is approved and its words pass the safety screen (or a
 * safety reviewer cleared them). Separately funded initiatives (group S) also need a Super admin and the
 * funding, judging and fulfilment arrangements recorded. Nothing here publishes anything: an approved
 * format only allows instances, and an instance needs its own readiness and approval.
 */
const crypto = require("crypto");
const { getDb, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const C = require("./catalogue");
const Safety = require("./safety");
const Decisions = require("./decisions");

const parse = (v, fallback) => {
    if (v === null || v === undefined || v === "") return fallback;
    try { return JSON.parse(v); } catch { return fallback; }
};
const SEED_VERSION = crypto.createHash("sha256").update(JSON.stringify([C.TEMPLATES.map((t) => t.key), C.RUBRICS.map((r) => r.key)])).digest("hex").slice(0, 12);

let seeding = null;
/** Writes the seeded formats and rubrics once per database, as drafts. Never changes rows that exist. */
const ensureSeeded = () => {
    if (!seeding) seeding = (async () => {
        const db = getDb();
        const marker = `utsav.seeded:${SEED_VERSION}`;
        if (await db.prepare("SELECT 1 AS x FROM app_config WHERE key = ?").get(marker)) return;
        const now = nowIso();
        for (const r of C.RUBRICS) {
            await db.prepare(`INSERT INTO utsav_rubrics (key, version, genre, name, criteria, thresholds, status, created_by, created_at, updated_at)
                VALUES (?, 1, ?, ?, ?, NULL, 'draft', 'system', ?, ?) ON CONFLICT (key, version) DO NOTHING`).run(r.key, r.genre, r.name, JSON.stringify(r.criteria), now, now);
        }
        for (const t of C.TEMPLATES) {
            const def = { title: t.title, ...C.seedDefinition(t) };
            await db.prepare(`INSERT INTO utsav_templates (key, group_key, kind, title, version, status, approved_version, first_catalogue, restricted, seeded, created_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, 'draft', NULL, ?, ?, 1, 'system', ?, ?) ON CONFLICT (key) DO NOTHING`)
                .run(t.key, t.group, t.kind || "competition", t.title, t.first ? 1 : 0, t.restricted || null, now, now);
            await db.prepare(`INSERT INTO utsav_template_versions (template_key, version, definition, safety, change_note, created_by, created_at)
                VALUES (?, 1, ?, ?, 'Seeded from the directive', 'system', ?) ON CONFLICT (template_key, version) DO NOTHING`)
                .run(t.key, JSON.stringify(def), JSON.stringify(screenOf(def)), now);
        }
        await db.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, ?, 'system', ?) ON CONFLICT (key) DO NOTHING").run(marker, String(C.TEMPLATES.length), now);
    })().catch((e) => { seeding = null; throw e; });
    return seeding;
};

const screenOf = (def) => {
    const s = Safety.screen(def.title, def.purpose, def.brief, def.rules);
    return { flags: s.flags, labels: s.labels };
};

const shape = (row, version) => {
    const def = version ? parse(version.definition, {}) : {};
    return {
        key: row.key, group: row.group_key, kind: row.kind, title: row.title, status: row.status, version: row.version, approvedVersion: row.approved_version,
        firstCatalogue: Boolean(row.first_catalogue), restricted: row.restricted || null, seeded: Boolean(row.seeded), approvedBy: row.approved_by, approvedAt: row.approved_at,
        definition: def, safety: version ? parse(version.safety, {}) : {}, versionNote: version?.change_note || "", versionBy: version?.created_by || null, updatedAt: row.updated_at
    };
};

const versionRow = (key, version) => getDb().prepare("SELECT * FROM utsav_template_versions WHERE template_key = ? AND version = ?").get(key, version);

/** Staff list: every format with its current version. */
const list = async ({ status, group } = {}) => {
    await ensureSeeded();
    const where = [];
    const args = [];
    if (status) { where.push("t.status = ?"); args.push(status); }
    if (group) { where.push("t.group_key = ?"); args.push(group); }
    const rows = await getDb().prepare(`SELECT t.*, v.definition, v.safety, v.change_note, v.created_by AS v_by FROM utsav_templates t
        JOIN utsav_template_versions v ON v.template_key = t.key AND v.version = t.version ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY t.group_key, t.first_catalogue DESC, t.title`).all(...args);
    return rows.map((r) => shape(r, { definition: r.definition, safety: r.safety, change_note: r.change_note, created_by: r.v_by }));
};

const get = async (key, { versions = false } = {}) => {
    await ensureSeeded();
    const row = await getDb().prepare("SELECT * FROM utsav_templates WHERE key = ?").get(String(key));
    if (!row) throw ApiError.notFound("Format not found");
    const out = shape(row, await versionRow(row.key, row.version));
    if (row.approved_version && row.approved_version !== row.version) out.approvedDefinition = parse((await versionRow(row.key, row.approved_version))?.definition, {});
    if (versions) {
        out.versions = (await getDb().prepare("SELECT version, change_note, created_by, created_at, safety FROM utsav_template_versions WHERE template_key = ? ORDER BY version DESC").all(row.key))
            .map((v) => ({ version: v.version, note: v.change_note, by: v.created_by, at: v.created_at, safety: parse(v.safety, {}) }));
    }
    return out;
};

/** The approved version an instance can be made from, or a 409 saying why not. */
const approvedFor = async (key) => {
    const t = await get(key);
    if (t.status === "retired") throw new ApiError(409, "FORMAT_RETIRED", "This format is retired.");
    if (!t.approvedVersion) throw new ApiError(409, "FORMAT_NOT_APPROVED", "Only approved formats can be hosted. This one is still a draft.");
    const def = t.approvedVersion === t.version ? t.definition : t.approvedDefinition;
    return { ...t, version: t.approvedVersion, definition: def };
};

/** Public: approved formats, without anything internal. */
const publicFormats = async () => {
    const rows = await getDb().prepare(`SELECT t.*, v.definition FROM utsav_templates t JOIN utsav_template_versions v ON v.template_key = t.key AND v.version = t.approved_version
        WHERE t.approved_version IS NOT NULL AND t.status <> 'retired' AND t.restricted IS NULL ORDER BY t.group_key, t.title`).all();
    return rows.map((r) => {
        const d = parse(r.definition, {});
        return { key: r.key, group: r.group_key, title: d.title || r.title, purpose: d.purpose || "", formats: d.formats || [], participation: d.participation || [], hostable: Boolean(d.hostable), frequency: d.frequency || "once" };
    });
};

const SLUG_RE = /^[a-z][a-z0-9_]{1,60}$/;
const text = (v, field, min, max) => {
    const s = typeof v === "string" ? v.trim() : "";
    if (s.length < min) throw ApiError.badRequest(min > 1 ? `${field} needs at least ${min} characters` : `${field} is required`, [{ field }]);
    if (s.length > max) throw ApiError.badRequest(`${field} must be at most ${max} characters`, [{ field }]);
    return s;
};
const subset = (v, field, allowed, { min = 1, max = 20 } = {}) => {
    if (!Array.isArray(v)) throw ApiError.badRequest(`${field} must be a list`, [{ field }]);
    const list = [...new Set(v.map(String))];
    if (list.length < min) throw ApiError.badRequest(`Choose at least ${min} for ${field}`, [{ field }]);
    if (list.length > max) throw ApiError.badRequest(`${field} has too many items`, [{ field }]);
    for (const x of list) if (!allowed.includes(x)) throw ApiError.badRequest(`${field}: "${x}" is not one of the choices`, [{ field }]);
    return list;
};

/** Checks a definition (for a new version). Adults only in Phase I. */
const checkDefinition = async (input, base = {}) => {
    const d = { ...base, ...input };
    const out = {
        title: text(d.title, "Title", 3, 120),
        purpose: text(d.purpose, "Purpose", 20, 600),
        brief: typeof d.brief === "string" ? text(d.brief, "Brief", 0, 3000) : "",
        formats: subset(d.formats || [], "Formats", C.FORMAT_KEYS, { min: 0, max: 8 }),
        participation: subset(d.participation || ["individual"], "Participation", C.PARTICIPATION_KEYS, { max: 4 }),
        rubric: d.rubric === null || d.rubric === undefined || d.rubric === "" ? null : String(d.rubric),
        themes: subset((d.themes || []).filter((x) => SLUG_RE.test(String(x))), "Themes", (d.themes || []).map(String), { min: 0, max: 12 }),
        frequency: C.FREQUENCY_KEYS.includes(d.frequency) ? d.frequency : "once",
        hostable: Boolean(d.hostable),
        adultsOnly: true,
        rules: typeof d.rules === "string" ? text(d.rules, "Rules", 0, 6000) : "",
        source: typeof d.source === "string" ? d.source.slice(0, 40) : "team"
    };
    if (out.rubric && !(await getDb().prepare("SELECT 1 AS x FROM utsav_rubrics WHERE key = ?").get(out.rubric))) throw ApiError.badRequest("That rubric does not exist", [{ field: "rubric" }]);
    return out;
};

/** A new format, as a draft (utsav.manage). */
const create = async (input, actor, authority) => {
    await ensureSeeded();
    const group = C.GROUP_KEYS.includes(input?.group) && input.group !== "S" ? input.group : null;
    if (!group) throw ApiError.badRequest("Choose the catalogue group", [{ field: "group" }]);
    const def = await checkDefinition(input, { formats: C.GROUP_DEFAULTS[group].formats, rubric: C.GROUP_DEFAULTS[group].rubric, themes: C.GROUP_DEFAULTS[group].themes });
    let key = def.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50) || "format";
    if (!/^[a-z]/.test(key)) key = `f_${key}`;
    const db = getDb();
    for (let i = 2; await db.prepare("SELECT 1 AS x FROM utsav_templates WHERE key = ?").get(key); i += 1) key = `${key.replace(/_\d+$/, "")}_${i}`;
    const now = nowIso();
    await db.prepare(`INSERT INTO utsav_templates (key, group_key, kind, title, version, status, first_catalogue, seeded, created_by, created_at, updated_at)
        VALUES (?, ?, 'competition', ?, 1, 'draft', 0, 0, ?, ?, ?)`).run(key, group, def.title, actor, now, now);
    await db.prepare("INSERT INTO utsav_template_versions (template_key, version, definition, safety, change_note, created_by, created_at) VALUES (?, 1, ?, ?, ?, ?, ?)")
        .run(key, JSON.stringify(def), JSON.stringify(screenOf(def)), "Created", actor, now);
    await Decisions.record({ subjectType: "template", subjectId: key, action: "created", actor, authority, evidence: { version: 1 } });
    return get(key);
};

/** Edits make a new draft version; the approved version (if any) stays usable until the new one is approved. */
const update = async (key, input, actor, authority, note = "") => {
    const t = await get(key);
    if (t.status === "retired") throw new ApiError(409, "FORMAT_RETIRED", "This format is retired.");
    const def = await checkDefinition(input, t.definition);
    const version = t.version + 1;
    const now = nowIso();
    const db = getDb();
    await db.prepare("INSERT INTO utsav_template_versions (template_key, version, definition, safety, change_note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(t.key, version, JSON.stringify(def), JSON.stringify(screenOf(def)), String(note || "").slice(0, 300), actor, now);
    await db.prepare("UPDATE utsav_templates SET version = ?, title = ?, status = 'draft', updated_at = ? WHERE key = ?").run(version, def.title, now, t.key);
    await Decisions.record({ subjectType: "template", subjectId: t.key, action: "new_version", actor, authority, reason: note, evidence: { version, safety: screenOf(def).flags } });
    return get(t.key, { versions: true });
};

/** A safety reviewer (utsav.review) clears the words the screen held: literature, history or reflection. */
const clearSafety = async (key, note, actor, authority) => {
    const t = await get(key);
    const v = await versionRow(t.key, t.version);
    const safety = parse(v.safety, {});
    if (!(safety.flags || []).length) throw new ApiError(409, "NOTHING_HELD", "The safety screen found nothing in this version.");
    const reason = text(note, "Note", 20, 600);
    if (actor === v.created_by) throw new ApiError(409, "SECOND_PERSON", "Someone other than the author of this version must clear it.");
    const next = { ...safety, clearedBy: actor, clearedAt: nowIso(), note: reason };
    await getDb().prepare("UPDATE utsav_template_versions SET safety = ? WHERE template_key = ? AND version = ?").run(JSON.stringify(next), t.key, t.version);
    await Decisions.record({ subjectType: "template", subjectId: t.key, action: "safety_cleared", actor, authority, reason, evidence: { version: t.version, flags: safety.flags } });
    return get(t.key, { versions: true });
};

/** What still stops the current version from being approved, in words. */
const approvalGaps = async (t) => {
    const d = t.definition;
    const gaps = [];
    if (t.status === "retired") gaps.push("The format is retired.");
    if (t.status === "approved" && t.approvedVersion === t.version) gaps.push("This version is already approved.");
    if (!d.purpose || d.purpose.length < 20) gaps.push("Write the purpose.");
    if (!d.rules || d.rules.length < 40) gaps.push("Write the central rules (at least 40 characters): participation requirements, what is judged, what is not allowed.");
    if (t.kind === "competition") {
        if (!d.formats?.length) gaps.push("Choose at least one format.");
        if (!d.rubric) gaps.push("Choose the rubric.");
        else if (!(await getDb().prepare("SELECT 1 AS x FROM utsav_rubrics WHERE key = ? AND status = 'approved'").get(d.rubric))) gaps.push("Approve the rubric first.");
    }
    const s = t.safety || {};
    if ((s.flags || []).length && !s.clearedBy) gaps.push(`The safety screen held this version (${(s.labels || s.flags).join(", ")}); a safety reviewer must clear it or the words must change.`);
    return gaps;
};

/**
 * Approves the current version (utsav.approve). Restricted initiatives: a Super admin, with the funding,
 * judging and fulfilment arrangements described (each at least 20 characters).
 */
const approve = async (key, { note, arrangements } = {}, actor, authority, { superAdmin }) => {
    const t = await get(key);
    const gaps = await approvalGaps(t);
    if (gaps.length) throw new ApiError(409, "NOT_READY", gaps.join(" "), gaps.map((g) => ({ message: g })));
    if (t.versionBy === actor) throw new ApiError(409, "SECOND_PERSON", "Someone other than the author of this version must approve it.");
    let evidence = { version: t.version };
    if (t.restricted) {
        if (!superAdmin) throw new ApiError(403, "SUPER_ADMIN_ONLY", "Only a Super admin can approve a separately funded initiative.");
        const a = arrangements || {};
        evidence = { ...evidence, arrangements: { funding: text(a.funding, "Funding arrangements", 20, 1000), judging: text(a.judging, "Selection or judging arrangements", 20, 1000), fulfilment: text(a.fulfilment, "Fulfilment arrangements", 20, 1000) } };
    }
    const now = nowIso();
    await getDb().prepare("UPDATE utsav_templates SET status = 'approved', approved_version = ?, approved_by = ?, approved_at = ?, updated_at = ? WHERE key = ?").run(t.version, actor, now, now, t.key);
    await Decisions.record({ subjectType: "template", subjectId: t.key, action: "approved", actor, authority, reason: note || "", evidence });
    return get(t.key, { versions: true });
};

const retire = async (key, reason, actor, authority) => {
    const t = await get(key);
    if (t.status === "retired") return t;
    const why = text(reason, "Reason", 10, 600);
    await getDb().prepare("UPDATE utsav_templates SET status = 'retired', updated_at = ? WHERE key = ?").run(nowIso(), t.key);
    await Decisions.record({ subjectType: "template", subjectId: t.key, action: "retired", actor, authority, reason: why });
    return get(t.key, { versions: true });
};

// ---------------- Rubrics ----------------

const rubricShape = (r) => ({ key: r.key, version: r.version, genre: r.genre, name: r.name, criteria: parse(r.criteria, []), thresholds: parse(r.thresholds, null), status: r.status, createdBy: r.created_by, approvedBy: r.approved_by, approvedAt: r.approved_at, updatedAt: r.updated_at });

/** Every rubric version, newest first per key. */
const rubrics = async () => {
    await ensureSeeded();
    const rows = await getDb().prepare("SELECT * FROM utsav_rubrics ORDER BY key, version DESC").all();
    const byKey = new Map();
    for (const r of rows) {
        if (!byKey.has(r.key)) byKey.set(r.key, { key: r.key, genre: r.genre, current: rubricShape(r), approved: null, versions: [] });
        const entry = byKey.get(r.key);
        entry.versions.push(rubricShape(r));
        if (!entry.approved && r.status === "approved") entry.approved = rubricShape(r);
    }
    return [...byKey.values()];
};
const rubric = async (key, version) => {
    const r = await getDb().prepare("SELECT * FROM utsav_rubrics WHERE key = ? AND version = ?").get(String(key), Number(version));
    return r ? rubricShape(r) : null;
};
const latestApprovedRubric = async (key) => {
    if (!key) return null;
    const r = await getDb().prepare("SELECT * FROM utsav_rubrics WHERE key = ? AND status = 'approved' ORDER BY version DESC LIMIT 1").get(String(key));
    return r ? rubricShape(r) : null;
};

const checkCriteria = (list) => {
    if (!Array.isArray(list) || list.length < 2 || list.length > 10) throw ApiError.badRequest("A rubric has 2 to 10 criteria", [{ field: "criteria" }]);
    const seen = new Set();
    const out = list.map((c, i) => {
        const key = String(c?.key || "").trim();
        if (!SLUG_RE.test(key) || seen.has(key)) throw ApiError.badRequest(`Criterion ${i + 1} needs a short unique key (letters, numbers, _)`, [{ field: "criteria" }]);
        seen.add(key);
        const weight = Number(c.weight);
        if (!Number.isInteger(weight) || weight < 1 || weight > 100) throw ApiError.badRequest(`Criterion ${i + 1}: the weight is a whole percentage from 1 to 100`, [{ field: "criteria" }]);
        return { key, label: text(c.label, `Criterion ${i + 1}`, 3, 80), weight };
    });
    const sum = out.reduce((a, c) => a + c.weight, 0);
    if (sum !== 100) throw ApiError.badRequest(`The weights add up to ${sum}; they must add up to 100.`, [{ field: "criteria" }]);
    return out;
};

/** A new draft version of a rubric (utsav.manage). */
const saveRubric = async (key, { name, criteria, note }, actor, authority) => {
    await ensureSeeded();
    const last = await getDb().prepare("SELECT * FROM utsav_rubrics WHERE key = ? ORDER BY version DESC LIMIT 1").get(String(key));
    if (!last) throw ApiError.notFound("Rubric not found");
    const list = checkCriteria(criteria);
    const version = last.version + 1;
    const now = nowIso();
    await getDb().prepare("INSERT INTO utsav_rubrics (key, version, genre, name, criteria, thresholds, status, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, 'draft', ?, ?, ?)")
        .run(last.key, version, last.genre, name ? text(name, "Name", 3, 80) : last.name, JSON.stringify(list), actor, now, now);
    await Decisions.record({ subjectType: "rubric", subjectId: last.key, action: "new_version", actor, authority, reason: note || "", evidence: { version, criteria: list } });
    return rubric(last.key, version);
};

const approveRubric = async (key, version, actor, authority) => {
    const r = await rubric(key, version);
    if (!r) throw ApiError.notFound("Rubric not found");
    if (r.status === "approved") return r;
    if (r.createdBy === actor) throw new ApiError(409, "SECOND_PERSON", "Someone other than the author of this version must approve it.");
    checkCriteria(r.criteria);
    const now = nowIso();
    await getDb().prepare("UPDATE utsav_rubrics SET status = 'approved', approved_by = ?, approved_at = ?, updated_at = ? WHERE key = ? AND version = ?").run(actor, now, now, r.key, r.version);
    await Decisions.record({ subjectType: "rubric", subjectId: r.key, action: "approved", actor, authority, evidence: { version: r.version } });
    return rubric(r.key, r.version);
};

/** How consistent reviewers have been with this rubric: the basis for any threshold (C61). */
const CALIBRATION_MIN_REVIEWS = 30;
const CALIBRATION_MIN_ENTRIES = 10;
const calibration = async (key) => {
    const rows = await getDb().prepare("SELECT submission_id, total FROM utsav_reviews WHERE rubric_key = ? AND status = 'submitted' AND total IS NOT NULL").all(String(key));
    const byEntry = new Map();
    for (const r of rows) byEntry.set(r.submission_id, [...(byEntry.get(r.submission_id) || []), Number(r.total)]);
    const multi = [...byEntry.values()].filter((l) => l.length >= 2);
    const spread = multi.length ? Math.round(multi.reduce((a, l) => a + (Math.max(...l) - Math.min(...l)), 0) / multi.length) : null;
    return {
        reviews: rows.length, entries: byEntry.size, entriesWithTwoOrMore: multi.length, meanSpread: spread === null ? null : spread / 100,
        enough: rows.length >= CALIBRATION_MIN_REVIEWS && multi.length >= CALIBRATION_MIN_ENTRIES, needs: { reviews: CALIBRATION_MIN_REVIEWS, entriesWithTwoOrMore: CALIBRATION_MIN_ENTRIES }
    };
};

/** Distinction thresholds, only after calibration and only by a Super admin (C61). */
const setThresholds = async (key, version, thresholds, actor, authority, { superAdmin }) => {
    if (!superAdmin) throw new ApiError(403, "SUPER_ADMIN_ONLY", "Only a Super admin can set distinction thresholds.");
    const r = await rubric(key, version);
    if (!r) throw ApiError.notFound("Rubric not found");
    if (r.status !== "approved") throw new ApiError(409, "NOT_APPROVED", "Approve this rubric version first.");
    const cal = await calibration(r.key);
    if (!cal.enough) throw new ApiError(409, "NOT_CALIBRATED", `Thresholds wait for calibration: ${cal.reviews} of ${CALIBRATION_MIN_REVIEWS} reviews and ${cal.entriesWithTwoOrMore} of ${CALIBRATION_MIN_ENTRIES} entries with two or more reviews so far.`);
    const order = C.DISTINCTIONS.map((d) => d.key);
    if (!Array.isArray(thresholds) || !thresholds.length) throw ApiError.badRequest("Give at least one threshold", [{ field: "thresholds" }]);
    const list = thresholds.map((t) => {
        if (!order.includes(t?.key)) throw ApiError.badRequest("Unknown distinction", [{ field: "thresholds" }]);
        const min = Number(t.min);
        if (!Number.isFinite(min) || min < 0 || min > 100) throw ApiError.badRequest("A threshold is a score from 0 to 100", [{ field: "thresholds" }]);
        return { key: t.key, label: C.DISTINCTIONS.find((d) => d.key === t.key).label, min: Math.round(min * 100) / 100 };
    }).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    for (let i = 1; i < list.length; i += 1) if (list[i].min <= list[i - 1].min) throw ApiError.badRequest("Each higher distinction needs a higher threshold", [{ field: "thresholds" }]);
    await getDb().prepare("UPDATE utsav_rubrics SET thresholds = ?, updated_at = ? WHERE key = ? AND version = ?").run(JSON.stringify(list), nowIso(), r.key, r.version);
    await Decisions.record({ subjectType: "rubric", subjectId: r.key, action: "thresholds_set", actor, authority, evidence: { version: r.version, thresholds: list, calibration: cal } });
    return rubric(r.key, r.version);
};

module.exports = {
    ensureSeeded, list, get, approvedFor, publicFormats, checkDefinition, create, update, clearSafety, approvalGaps, approve, retire,
    rubrics, rubric, latestApprovedRubric, saveRubric, approveRubric, calibration, setThresholds, CALIBRATION_MIN_REVIEWS, text, subset
};
