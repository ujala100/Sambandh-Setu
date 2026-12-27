/**
 * Pen handles: who may use which @handle.
 *
 * - Format: 3 to 30 lowercase letters, numbers and underscores, with at least one letter, not
 *   starting or ending with an underscore and without two in a row. Handles saved before these rules
 *   keep working; the rules apply when a handle is chosen or changed.
 * - One member per handle: pen_profiles.handle is unique in the database, so two people choosing the
 *   same handle at the same moment cannot both get it.
 * - Lookalikes: a new handle may not copy another member's with a digit for a letter (0 for o, 1 for
 *   l or i), "rn" for "m" or an underscore added (lookalikeKey). Same idea as Unicode's confusable
 *   "skeletons" (UTS #39), for the characters a handle can hold. The stored key reads 1 as l, the
 *   way it looks; a new handle is also read with 1 as i, the way people swap letters for numbers
 *   (lookalikeKeys). Not caught: a new plain handle when an older one has the 1 (v1rat, then virat):
 *   the copy is then the older handle, not the new one.
 * - Kept back (pen_handle_rules, data/pen_handles.js): system words and Sambandh's names are never
 *   given out; well-known people's and organisations' names are kept for them, also with "real",
 *   "official", "the" or a number added; much-wanted ordinary words and every three-letter handle are
 *   reserved and can be asked for; abusive words are refused.
 * - Asking: a member with a Pen profile can ask for a protected or reserved handle. The team decides
 *   in the Team console. A protected name goes only to a member whose identity Sambandh has verified
 *   and whom the team has confirmed is that person or organisation. Nothing is charged.
 * - Suggestions come from the pen name the member types ("Ink and Rain" gives inkandrain,
 *   ink_and_rain, inkandrain_writes), or from a short list of words when there is none; numbers only
 *   when nothing else is free.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const Seeds = require("../../data/pen_handles");
const C = require("./constants");

const CATEGORIES = ["system", "brand", "protected", "premium", "blocked"];
const REQUESTABLE = new Set(["protected", "premium"]);
const PRIORITY = { blocked: 0, system: 1, brand: 2, protected: 3, premium: 4 };
const HANDLE_RE = /^[a-z0-9_]{3,30}$/;

const normalize = (raw) => String(raw || "").normalize("NFKC").trim().replace(/^@+/, "").toLowerCase();

/** What is wrong with the format of a new handle, or null. */
const formatProblem = (handle) => {
    if (!HANDLE_RE.test(handle)) return "Use 3 to 30 characters: lowercase letters, numbers and underscores.";
    if (!/[a-z]/.test(handle)) return "Use at least one letter.";
    if (/^_|_$/.test(handle)) return "A handle cannot start or end with an underscore.";
    if (/__/.test(handle)) return "Use one underscore at a time.";
    return null;
};

const DIGIT_LOOKS = { 0: "o", 1: "l", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", 9: "g" };
/** Underscores removed and digits that look like letters read as those letters (for words kept out wherever they appear). */
const plainKey = (raw) => normalize(raw).replace(/_/g, "").replace(/[0-9]/g, (d) => DIGIT_LOOKS[d] || d);
/** The handle as it looks: plainKey, with rn read as m and vv as w. */
const lookalikeKey = (raw) => plainKey(raw).replace(/rn/g, "m").replace(/vv/g, "w");

/** The keys of a handle, also with each 1 read as i (v1rat for virat); every mix for up to four 1s. */
const keysOf = (raw, key = lookalikeKey) => {
    const s = normalize(raw).replace(/_/g, "");
    const ones = (s.match(/1/g) || []).length;
    if (!ones) return [key(s)];
    const out = new Set();
    if (ones <= 4) {
        for (let mask = 0; mask < 2 ** ones; mask += 1) {
            let n = 0;
            out.add(key(s.replace(/1/g, () => ((mask >> n++) & 1 ? "i" : "l"))));
        }
    } else {
        out.add(key(s.replace(/1/g, "l")));
        out.add(key(s.replace(/1/g, "i")));
    }
    return [...out];
};
const lookalikeKeys = (raw) => keysOf(raw, lookalikeKey);

// Words that make a handle look like the person's own account. "fan" is not among them: a fan
// account that says so is allowed, as on Instagram and X.
const PREFIXES = ["official", "thereal", "real", "the", "its", "iam", "im", "mr", "mrs", "ms", "team"];
const SUFFIXES = ["official", "officials", "real", "hq", "india", "ind", "in", "team", "page", "updates", "news", "online", "tv", "ji"];
/**
 * The names a handle may hide once "real", "official", "the" or trailing numbers are taken away,
 * each way of taking them away (imrankhan18 gives imrankhan18, imrankhan, rankhan18, rankhan...).
 */
const coreTexts = (raw) => {
    const start = normalize(raw).replace(/_/g, "");
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length && seen.size < 60) {
        const s = queue.shift();
        const next = [s.replace(/[0-9]+$/, "")];
        for (const p of PREFIXES) if (s.startsWith(p)) next.push(s.slice(p.length));
        for (const x of SUFFIXES) if (s.endsWith(x)) next.push(s.slice(0, -x.length));
        for (const t of next) if (t.length >= 3 && !seen.has(t)) { seen.add(t); queue.push(t); }
    }
    return [...seen];
};
/** Every lookalike key of every name the handle may hide. */
const coreKeys = (raw) => [...new Set(coreTexts(raw).flatMap(lookalikeKeys))];

// ---------------------------------------------------------------- rules

let cache = { at: 0, rules: null };
const invalidate = () => { cache = { at: 0, rules: null }; };

/** Fills an empty rules table once per seed version, and gives older profiles their lookalike key. */
let seeded = null;
const ensureSeeded = () => {
    if (!seeded) seeded = seed().catch((e) => { seeded = null; throw e; });
    return seeded;
};
async function seed() {
    const db = getDb();
    const marker = `pen_handles_seed:${Seeds.SEED_VERSION}`;
    if (!(await db.prepare("SELECT 1 AS x FROM app_config WHERE key = ?").get(marker))) {
        const now = nowIso();
        await db.transaction(async (tx) => {
            for (const { handle, match, category, label } of seedRows()) {
                await tx.prepare(`INSERT INTO pen_handle_rules (id, handle, match, category, label, note, created_by, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, '', NULL, ?, ?) ON CONFLICT (handle) DO NOTHING`).run(generateId(), handle, match, category, label, now, now);
            }
            await tx.prepare("INSERT INTO app_config (key, value, updated_by, updated_at) VALUES (?, '1', 'system', ?) ON CONFLICT (key) DO NOTHING").run(marker, now);
        });
    }
    const missing = await db.prepare("SELECT user_id, handle FROM pen_profiles WHERE handle_key = '' LIMIT 5000").all();
    for (const r of missing) await db.prepare("UPDATE pen_profiles SET handle_key = ? WHERE user_id = ?").run(lookalikeKey(r.handle), r.user_id);
    invalidate();
}

/** Rules with the key each is compared by, most serious first. */
const prepareRules = (rows) => rows.map((r) => ({ ...r, key: r.match === "contains" ? plainKey(r.handle) : lookalikeKey(r.handle) }))
    .sort((a, b) => PRIORITY[a.category] - PRIORITY[b.category]);

const loadRules = async () => {
    await ensureSeeded();
    if (cache.rules && Date.now() - cache.at < 60 * 1000) return cache.rules;
    const rules = prepareRules(await getDb().prepare("SELECT * FROM pen_handle_rules").all());
    cache = { at: Date.now(), rules };
    return rules;
};

/** The rule in `rules` (from prepareRules) that keeps a normalised handle back, or null. */
const matchRule = (handle, rules) => {
    const exact = new Set(lookalikeKeys(handle));
    const cores = new Set(coreKeys(handle));
    // Words kept out wherever they appear are looked for without reading rn as m, which would find
    // "porn" in "pomegranate".
    const plain = keysOf(handle, plainKey);
    let found = null;
    for (const r of rules) {
        if (r.match === "contains") {
            if (plain.some((k) => k.includes(r.key))) { found = r; break; }
            continue;
        }
        // Names of people, organisations and Sambandh itself also with "real", "official", a number...
        if (exact.has(r.key) || ((r.category === "protected" || r.category === "brand") && cores.has(r.key))) { found = r; break; }
    }
    // Pen's own section names (poetry, stories, letters...) and the site's words, as before; and
    // anything that looks like a member ID, so a handle can never pass for someone's account. A rule
    // that says more (Sambandh's own names, abusive words) is the one reported.
    if ((C.RESERVED_HANDLES.has(handle) || /^[0-9a-f]{24}$/.test(handle)) && !(found && PRIORITY[found.category] <= PRIORITY.brand)) {
        return { category: "system", handle, synthetic: true };
    }
    if (found) return found;
    if (handle.length === 3) return { category: "premium", handle, synthetic: true };
    return null;
};
const ruleFor = async (handle) => matchRule(handle, await loadRules());

/** The starting rules as rows, as the seed writes them (also for checking the lists without a database). */
const seedRows = () => [
    ...Seeds.SYSTEM.map((h) => ({ handle: normalize(h), match: "exact", category: "system", label: "" })),
    ...Seeds.BRAND.map(([h, m]) => ({ handle: normalize(h), match: m, category: "brand", label: "Sambandh" })),
    ...Seeds.PROTECTED.map(([h, label]) => ({ handle: normalize(h), match: "exact", category: "protected", label })),
    ...Seeds.PREMIUM.map((h) => ({ handle: normalize(h), match: "exact", category: "premium", label: "" })),
    ...Seeds.BLOCKED.map(([h, m]) => ({ handle: normalize(h), match: m, category: "blocked", label: "" })),
];

const MESSAGES = {
    invalid: null,
    taken: "That handle is taken.",
    similar: "That handle looks too much like one another member already uses.",
    system: "That handle is not available.",
    brand: "That handle is kept for Sambandh's own accounts.",
    blocked: "That handle is not available.",
    protected: "That name is kept for the person or organisation it belongs to. If it is yours, you can ask for it: the team confirms who you are first.",
    premium: "That is a reserved handle. You can ask for it, and the team decides who gets reserved handles.",
};

/**
 * Whether `userId` may use `raw` as their handle: { handle, status, message, canRequest }.
 * status: available, yours, invalid, taken, similar, or the category of the rule that keeps it back.
 */
const classify = async (raw, userId = null) => {
    const handle = normalize(raw);
    const db = getDb();
    const owner = HANDLE_RE.test(handle) ? await db.prepare("SELECT user_id FROM pen_profiles WHERE handle = ?").get(handle) : null;
    if (owner && userId && owner.user_id === String(userId)) return { handle, status: "yours", message: null, canRequest: false };
    const problem = formatProblem(handle);
    if (problem) return { handle, status: "invalid", message: problem, canRequest: false };
    if (owner) return { handle, status: "taken", message: MESSAGES.taken, canRequest: false };
    const rule = await ruleFor(handle);
    if (rule && !(rule.assigned_to && userId && rule.assigned_to === String(userId))) {
        return { handle, status: rule.category, message: MESSAGES[rule.category], canRequest: REQUESTABLE.has(rule.category) };
    }
    await ensureSeeded();
    const keys = lookalikeKeys(handle);
    const twin = await db.prepare(`SELECT user_id FROM pen_profiles WHERE handle_key IN (${keys.map(() => "?").join(", ")}) AND user_id <> ? LIMIT 1`)
        .get(...keys, String(userId || ""));
    if (twin) return { handle, status: "similar", message: MESSAGES.similar, canRequest: false };
    return { handle, status: "available", message: null, canRequest: false };
};

const STATUS_CODES = { invalid: [400, "VALIDATION_ERROR"], taken: [409, "HANDLE_TAKEN"], similar: [409, "HANDLE_SIMILAR"], system: [409, "HANDLE_TAKEN"],
    brand: [409, "HANDLE_RESERVED"], blocked: [409, "HANDLE_TAKEN"], protected: [409, "HANDLE_PROTECTED"], premium: [409, "HANDLE_RESERVED"] };

/** Throws unless `userId` may take `raw` now; returns the normalised handle. */
const assertClaimable = async (raw, userId) => {
    const c = await classify(raw, userId);
    if (c.status === "available" || c.status === "yours") return c.handle;
    const [status, code] = STATUS_CODES[c.status] || [409, "HANDLE_TAKEN"];
    throw new ApiError(status, code, c.message || "That handle is not available", [{ field: "handle" }]);
};

// ---------------------------------------------------------------- suggestions

const WORDS_A = ["quiet", "amber", "monsoon", "midnight", "silver", "gentle", "wandering", "golden", "velvet", "morning", "distant", "paper",
    "saffron", "indigo", "evening", "little", "winter", "summer", "hidden", "open"];
const WORDS_B = ["river", "ink", "pages", "verses", "lantern", "sparrow", "raindrop", "letters", "stories", "quill", "moon", "lotus",
    "breeze", "notebook", "margins", "window", "harbour", "meadow", "chapters", "skies"];
const ENDINGS = ["writes", "words", "pen", "ink", "pages", "verses", "stories", "notes"];

/** Up to `n` free handles built from what the member typed as their pen name (or poetic words when nothing was typed). */
const suggest = async (seedText, userId = null, n = 4) => {
    let words = String(seedText || "").normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "")
        .split(/[^a-z0-9]+/).filter(Boolean).slice(0, 4);
    // Nothing is built around a name that is kept back (a well-known person's, Sambandh's, an abusive word).
    const kept = words.length ? await ruleFor(words.join("").slice(0, 30)) : null;
    if (kept && kept.category !== "premium") words = [];
    const candidates = [];
    if (words.length) {
        const joined = words.join("").slice(0, 24);
        const snake = words.join("_").slice(0, 24);
        candidates.push(joined, snake);
        if (words.length > 1) candidates.push(`${words[0]}_${words[words.length - 1][0]}`, `${words[0]}${words[words.length - 1]}`.slice(0, 24));
        for (const e of ENDINGS) candidates.push(`${joined.slice(0, 20)}_${e}`);
        candidates.push(`the_${joined.slice(0, 22)}`);
    } else {
        const shuffled = (list) => list.map((w) => [Math.random(), w]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
        const a = shuffled(WORDS_A);
        const b = shuffled(WORDS_B);
        for (let i = 0; i < 12; i += 1) candidates.push(`${a[i % a.length]}_${b[(i * 7) % b.length]}`);
    }
    const out = [];
    const seen = new Set();
    for (const c of candidates) {
        const h = normalize(c).replace(/[^a-z0-9_]/g, "").replace(/__+/g, "_").replace(/^_|_$/g, "");
        if (seen.has(h) || formatProblem(h)) continue;
        seen.add(h);
        if ((await classify(h, userId)).status === "available") out.push(h);
        if (out.length >= n) return out;
    }
    // Last resort: a short number after the name.
    const base = (words.join("") || "writer").slice(0, 22);
    for (let i = 0; i < 20 && out.length < n; i += 1) {
        const h = `${base}${Math.floor(10 + Math.random() * 90)}`;
        if (!seen.has(h) && (await classify(h, userId)).status === "available") { seen.add(h); out.push(h); }
    }
    return out;
};

// ---------------------------------------------------------------- requests

const requestView = (r) => ({ id: r.id, handle: r.handle, category: r.category, message: r.message, status: r.status,
    decisionNote: r.status === "pending" ? "" : r.decision_note, createdAt: r.created_at, decidedAt: r.decided_at });

const myRequests = async (userId) => (await getDb().prepare("SELECT * FROM pen_handle_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 20")
    .all(String(userId))).map(requestView);

/** A member asks for a protected or reserved handle. At most three open requests at a time. */
const requestHandle = async (userId, body = {}) => {
    const uid = String(userId);
    const db = getDb();
    if (!(await db.prepare("SELECT 1 AS x FROM pen_profiles WHERE user_id = ?").get(uid))) {
        throw new ApiError(409, "PEN_PROFILE_REQUIRED", "Choose how you appear on Pen first");
    }
    const c = await classify(body.handle, uid);
    if (!c.canRequest) {
        if (c.status === "available") throw new ApiError(409, "HANDLE_AVAILABLE", "That handle is free: you can simply choose it", [{ field: "handle" }]);
        throw new ApiError(409, "HANDLE_NOT_REQUESTABLE", c.message || "That handle cannot be asked for", [{ field: "handle" }]);
    }
    const message = H.str(body.message, "message", { max: 500, optional: true }) || "";
    if (c.status === "protected" && message.trim().length < 10) {
        throw ApiError.badRequest("Tell the team briefly why this name is yours, for example your official website or profile", [{ field: "message" }]);
    }
    const open = await db.prepare("SELECT handle FROM pen_handle_requests WHERE user_id = ? AND status = 'pending'").all(uid);
    if (open.some((r) => r.handle === c.handle)) throw new ApiError(409, "REQUEST_EXISTS", "You have already asked for this handle");
    if (open.length >= 3) throw new ApiError(409, "TOO_MANY_REQUESTS", "You can have three requests waiting at a time");
    const now = nowIso();
    const id = generateId();
    await db.prepare(`INSERT INTO pen_handle_requests (id, user_id, handle, category, message, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`).run(id, uid, c.handle, c.status, message, now, now);
    return requestView(await db.prepare("SELECT * FROM pen_handle_requests WHERE id = ?").get(id));
};

const withdrawRequest = async (userId, id) => {
    const r = await getDb().prepare("UPDATE pen_handle_requests SET status = 'withdrawn', updated_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'")
        .run(nowIso(), String(id), String(userId));
    if (!r.changes) throw ApiError.notFound("No such request waiting");
    return { withdrawn: true };
};

// ---------------------------------------------------------------- team

const ruleView = (r, owners = {}) => ({ id: r.id, handle: r.handle, match: r.match, category: r.category, label: r.label, note: r.note,
    assignedTo: r.assigned_to ? { userId: r.assigned_to, name: owners[r.assigned_to] || null } : null, assignedAt: r.assigned_at, createdAt: r.created_at });

const listRules = async ({ category, q } = {}) => {
    await ensureSeeded();
    const where = [];
    const params = [];
    if (CATEGORIES.includes(category)) { where.push("r.category = ?"); params.push(category); }
    if (q) { where.push("(r.handle LIKE ? OR LOWER(r.label) LIKE ?)"); const like = `%${String(q).toLowerCase().slice(0, 40)}%`; params.push(like, like); }
    const rows = await getDb().prepare(`SELECT r.*, u.display_name AS owner_name FROM pen_handle_rules r LEFT JOIN users u ON u.id = r.assigned_to
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY r.category, r.handle LIMIT 500`).all(...params);
    const counts = await getDb().prepare("SELECT category, COUNT(*) AS n FROM pen_handle_rules GROUP BY category").all();
    return {
        items: rows.map((r) => ruleView(r, { [r.assigned_to]: r.owner_name })),
        counts: Object.fromEntries(CATEGORIES.map((c) => [c, Number(counts.find((x) => x.category === c)?.n || 0)])),
    };
};

const addRule = async (staffId, body = {}) => {
    const handle = normalize(body.handle);
    if (!/^[a-z0-9_]{2,30}$/.test(handle)) throw ApiError.badRequest("Use 2 to 30 lowercase letters, numbers and underscores", [{ field: "handle" }]);
    const category = H.oneOf(body.category, "category", CATEGORIES);
    const match = body.match === undefined ? "exact" : H.oneOf(body.match, "match", ["exact", "contains"]);
    const label = H.str(body.label, "label", { max: 120, optional: true }) || "";
    const note = H.str(body.note, "note", { max: 300, optional: true }) || "";
    if (category === "protected" && !label.trim()) throw ApiError.badRequest("Say whose name this is (seen by the team only)", [{ field: "label" }]);
    const db = getDb();
    if (await db.prepare("SELECT 1 AS x FROM pen_handle_rules WHERE handle = ?").get(handle)) throw new ApiError(409, "RULE_EXISTS", "There is already a rule for that handle");
    const now = nowIso();
    const id = generateId();
    await db.prepare(`INSERT INTO pen_handle_rules (id, handle, match, category, label, note, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, handle, match, category, label, note, staffId ? String(staffId) : null, now, now);
    invalidate();
    return ruleView(await db.prepare("SELECT * FROM pen_handle_rules WHERE id = ?").get(id));
};

/** Removes a rule. A handle the team gave to a member stays theirs: only the rule goes. */
const removeRule = async (id) => {
    const db = getDb();
    const r = await db.prepare("SELECT * FROM pen_handle_rules WHERE id = ?").get(String(id));
    if (!r) throw ApiError.notFound("No such rule");
    await db.prepare("DELETE FROM pen_handle_rules WHERE id = ?").run(r.id);
    invalidate();
    return r;
};

const listRequests = async ({ status = "pending" } = {}) => {
    const st = ["pending", "approved", "declined", "withdrawn"].includes(status) ? status : "pending";
    const rows = await getDb().prepare(`SELECT q.*, u.display_name AS member_name, pp.handle AS current_handle,
            r.label AS rule_label, v.user_id AS verified_user
        FROM pen_handle_requests q JOIN users u ON u.id = q.user_id
        LEFT JOIN pen_profiles pp ON pp.user_id = q.user_id
        LEFT JOIN pen_handle_rules r ON r.handle = q.handle
        LEFT JOIN (SELECT DISTINCT user_id FROM verifications WHERE type = 'identity' AND status = 'verified') v ON v.user_id = q.user_id
        WHERE q.status = ? ORDER BY q.created_at ${st === "pending" ? "ASC" : "DESC"} LIMIT 200`).all(st);
    return {
        // No email: the team decides on the member's verified identity and their message, and can open
        // the member from Members when their role allows.
        items: rows.map((r) => ({ ...requestView(r), decisionNote: r.decision_note, member: { userId: r.user_id, name: r.member_name,
            currentHandle: r.current_handle || null, identityVerified: Boolean(r.verified_user) }, label: r.rule_label || "" })),
    };
};

/** Gives `handle` to the member: their Pen handle changes, and the rule records who has it. */
const giveHandle = async (tx, rule, userId, handle, { confirm = false } = {}) => {
    const now = nowIso();
    const taken = await tx.prepare("SELECT user_id FROM pen_profiles WHERE handle = ?").get(handle);
    if (taken && taken.user_id !== userId) throw new ApiError(409, "HANDLE_TAKEN", "Another member already has that handle");
    await tx.prepare(`UPDATE pen_profiles SET handle = ?, handle_key = ?, ${confirm ? "confirmed_at = ?," : ""} updated_at = ? WHERE user_id = ?`)
        .run(...[handle, lookalikeKey(handle), ...(confirm ? [now] : []), now, userId]);
    if (rule && !rule.synthetic) await tx.prepare("UPDATE pen_handle_rules SET assigned_to = ?, assigned_at = ?, updated_at = ? WHERE id = ?").run(userId, now, now, rule.id);
};

/**
 * The team decides a request. Approving a protected name needs a member whose identity Sambandh has
 * verified, and the team's note on how they confirmed it is that person or organisation.
 */
const decideRequest = async (staffId, id, body = {}) => {
    const approve = body.approve === true;
    const note = H.str(body.note, "note", { max: 300, optional: true }) || "";
    const db = getDb();
    const q = await db.prepare("SELECT * FROM pen_handle_requests WHERE id = ? AND status = 'pending'").get(String(id));
    if (!q) throw ApiError.notFound("No such request waiting");
    if (approve) {
        const profile = await db.prepare("SELECT user_id FROM pen_profiles WHERE user_id = ?").get(q.user_id);
        if (!profile) throw new ApiError(409, "PEN_PROFILE_REQUIRED", "The member has left Pen");
        const rule = await ruleFor(q.handle);
        if (q.category === "protected") {
            const verified = await db.prepare("SELECT 1 AS x FROM verifications WHERE user_id = ? AND type = 'identity' AND status = 'verified' LIMIT 1").get(q.user_id);
            if (!verified) throw new ApiError(409, "IDENTITY_NOT_VERIFIED", "A protected name goes only to a member whose identity Sambandh has verified");
            if (note.trim().length < 10) throw ApiError.badRequest("Write how you confirmed this is their name (kept in the audit log)", [{ field: "note" }]);
        }
        await db.transaction(async (tx) => {
            await giveHandle(tx, rule, q.user_id, q.handle, { confirm: q.category === "protected" });
            await tx.prepare("UPDATE pen_handle_requests SET status = 'approved', decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?")
                .run(staffId ? String(staffId) : null, nowIso(), note, nowIso(), q.id);
            // Other members' requests for the same handle are answered too.
            await tx.prepare(`UPDATE pen_handle_requests SET status = 'declined', decided_by = ?, decided_at = ?, decision_note = 'The handle was given to another member.', updated_at = ?
                WHERE handle = ? AND status = 'pending' AND id <> ?`).run(staffId ? String(staffId) : null, nowIso(), nowIso(), q.handle, q.id);
        });
        invalidate();
    } else {
        await db.prepare("UPDATE pen_handle_requests SET status = 'declined', decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?")
            .run(staffId ? String(staffId) : null, nowIso(), note, nowIso(), q.id);
    }
    return { ...q, status: approve ? "approved" : "declined" };
};

/**
 * For "Download my data" (services/memberExport.js): every handle the member asked for, with the
 * team's answer once there is one, and the kept-back handles the team gave them. Who decided, and the
 * team's own label and note on a kept-back name, are left out.
 */
const exportFor = async (userId) => {
    const db = getDb();
    const uid = String(userId);
    return {
        requests: (await db.prepare("SELECT * FROM pen_handle_requests WHERE user_id = ? ORDER BY created_at, id").all(uid)).map(requestView),
        given: (await db.prepare("SELECT handle, assigned_at FROM pen_handle_rules WHERE assigned_to = ? ORDER BY assigned_at, handle").all(uid))
            .map((r) => ({ handle: r.handle, givenAt: r.assigned_at }))
    };
};

/** Pen data a member removes when leaving Pen (services/pen/forget.js). Handles the team gave them go back to being kept. */
const forgetMember = async (tx, uid) => {
    await tx.prepare("DELETE FROM pen_handle_requests WHERE user_id = ?").run(uid);
    await tx.prepare("UPDATE pen_handle_rules SET assigned_to = NULL, assigned_at = NULL WHERE assigned_to = ?").run(uid);
};

module.exports = {
    CATEGORIES, HANDLE_RE, normalize, formatProblem, lookalikeKey, lookalikeKeys, coreKeys, prepareRules, matchRule, seedRows, classify, assertClaimable, suggest, ensureSeeded,
    myRequests, requestHandle, withdrawRequest, listRules, addRule, removeRule, listRequests, decideRequest, forgetMember, exportFor, invalidate,
};
