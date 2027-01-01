/**
 * Writing on Pen: drafts with autosave, publishing now or at a set time, editing with revision
 * history, unpublishing and deleting. Only the author changes settings and the audience; accepted
 * co-authors may edit the text.
 *
 * Statuses: draft -> published | scheduled (published_at in the future) -> draft (unpublished).
 * 'removed' is set only by the team after a report; the author sees why and can ask for a review.
 * Deleting leaves a tombstone (deleted_at, empty text) so every device drops the item.
 */
const { getDb, generateId, nowIso } = require("../../db");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const C = require("./constants");
const Md = require("./markdown");
const Profiles = require("./profiles");
const Themes = require("../heritage/links");

const ph = (n) => Array.from({ length: n }, () => "?").join(", ");
const TITLE_REQUIRED = C.TITLE_REQUIRED;
/** A draft keeps at most one automatic revision per this many minutes. */
const DRAFT_REVISION_MINUTES = 10;

const normalizeTopic = (raw) => String(raw || "").normalize("NFKC").trim().replace(/^#+/, "").toLowerCase()
    .replace(/[\s_]+/g, "-").replace(/[^\p{L}\p{M}\p{N}-]+/gu, "").replace(/-+/g, "-").replace(/^-|-$/g, "");

const topicsFrom = (value) => {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) throw ApiError.badRequest("topics must be a list", [{ field: "topics" }]);
    const out = [];
    for (const raw of value) {
        const t = normalizeTopic(raw);
        if (!t) continue;
        if (t.length > C.LIMITS.topic) throw ApiError.badRequest(`Topics can have at most ${C.LIMITS.topic} characters`, [{ field: "topics" }]);
        if (!out.includes(t)) out.push(t);
    }
    if (out.length > C.LIMITS.topics) throw ApiError.badRequest(`Choose at most ${C.LIMITS.topics} topics`, [{ field: "topics" }]);
    return out;
};

/** Loads a publication the member may edit. role: 'author' | 'coauthor'. */
const editable = async (userId, id, { authorOnly = false } = {}) => {
    const row = await getDb().prepare("SELECT * FROM pen_publications WHERE id = ? AND deleted_at IS NULL").get(H.id(id));
    if (!row) throw ApiError.notFound("Publication not found");
    if (row.author_id === String(userId)) return { row, role: "author" };
    if (!authorOnly) {
        const c = await getDb().prepare("SELECT role FROM pen_contributors WHERE publication_id = ? AND user_id = ? AND status = 'accepted'").get(row.id, String(userId));
        if (c && c.role === "coauthor") return { row, role: "coauthor" };
    }
    throw ApiError.notFound("Publication not found");
};

/** Member ids for "Selected people", from handles. Unknown handles are an error the author can fix. */
const idsForHandles = async (handles, ownerId) => {
    if (!Array.isArray(handles)) throw ApiError.badRequest("selected must be a list of handles", [{ field: "selected" }]);
    const list = [...new Set(handles.map(Profiles.normalizeHandle).filter(Boolean))];
    if (list.length > C.LIMITS.selected) throw ApiError.badRequest(`Choose at most ${C.LIMITS.selected} people`, [{ field: "selected" }]);
    if (!list.length) return [];
    const rows = await getDb().prepare(`SELECT pp.user_id, pp.handle FROM pen_profiles pp JOIN users u ON u.id = pp.user_id
        WHERE u.status = 'active' AND pp.handle IN (${ph(list.length)})`).all(...list);
    const found = new Set(rows.map((r) => r.handle));
    const missing = list.filter((h) => !found.has(h));
    if (missing.length) throw ApiError.badRequest(`No member uses ${missing.map((h) => `@${h}`).join(", ")} on Pen`, [{ field: "selected" }]);
    return rows.map((r) => r.user_id).filter((id) => id !== String(ownerId));
};

/** Checks and normalises the fields a client may send. Returns a column patch plus side data. */
const fieldsFrom = async (body, { author, current }) => {
    const patch = {};
    const side = {};
    if (body.kind !== undefined) patch.kind = H.oneOf(body.kind, "kind", C.KIND_KEYS);
    if (body.title !== undefined) patch.title = H.str(body.title, "title", { max: C.LIMITS.title, optional: true }) || "";
    if (body.body !== undefined) {
        if (typeof body.body !== "string") throw ApiError.badRequest("body must be text", [{ field: "body" }]);
        if (body.body.length > C.LIMITS.body) throw ApiError.badRequest(`The text can have at most ${C.LIMITS.body} characters`, [{ field: "body" }]);
        patch.body = body.body.replace(/\r\n/g, "\n");
    }
    if (body.summary !== undefined) patch.summary = H.str(body.summary, "summary", { max: C.LIMITS.summary, optional: true }) || "";
    if (body.language !== undefined) patch.language = H.oneOf(body.language, "language", C.LANGUAGE_KEYS);
    const topics = topicsFrom(body.topics);
    if (topics) { patch.topics = JSON.stringify(topics); side.topics = topics; }
    // Themes: up to three approved concepts of Knowledge & traditions (services/heritage/links.js), optional.
    const themes = await Themes.themesFrom(body.themes, { attached: current && body.themes !== undefined ? await Themes.keysOf(current.id) : [] });
    if (themes) side.themes = themes;
    if (body.template !== undefined) patch.template = body.template === null ? null : H.oneOf(body.template, "template", C.TEMPLATE_KEYS);
    if (body.responses !== undefined) patch.responses = H.oneOf(body.responses, "responses", C.RESPONSE_KEYS);
    if (body.ownership !== undefined) patch.ownership = H.oneOf(body.ownership, "ownership", C.OWNERSHIP_KEYS);
    if (body.sourceCredit !== undefined) patch.source_credit = H.str(body.sourceCredit, "sourceCredit", { max: C.LIMITS.sourceCredit, optional: true }) || "";
    if (body.aiAssistance !== undefined) patch.ai_assistance = H.oneOf(body.aiAssistance, "aiAssistance", C.AI_KEYS);
    if (body.audience !== undefined) {
        patch.audience = H.oneOf(body.audience, "audience", C.AUDIENCE_KEYS);
        if (C.PUBLIC_AUDIENCES.includes(patch.audience) && !author.public_consent_at) {
            throw new ApiError(409, "PUBLIC_CONSENT_REQUIRED", "Confirm that you understand what public means first", [{ field: "audience" }]);
        }
    }
    const audience = patch.audience || current?.audience;
    if (audience === "public_indexed") {
        // Consent to search indexing is asked for each publication.
        if (body.indexConsent === true) patch.index_consent_at = current?.index_consent_at || nowIso();
        else if (body.indexConsent === false || !current?.index_consent_at) {
            throw new ApiError(409, "INDEX_CONSENT_REQUIRED", "Confirm that search engines may list this publication", [{ field: "indexConsent" }]);
        }
    } else if (patch.audience) {
        patch.index_consent_at = null;
    }
    if (body.selected !== undefined) side.selected = await idsForHandles(body.selected, author.user_id);
    const ownership = patch.ownership || current?.ownership;
    const credit = patch.source_credit !== undefined ? patch.source_credit : current?.source_credit;
    if ((ownership === "permission" || ownership === "quoted") && !credit && (patch.ownership || patch.source_credit !== undefined)) {
        throw ApiError.badRequest("Name the original creator or source", [{ field: "sourceCredit" }]);
    }
    return { patch, side };
};

const writeSide = async (tx, publicationId, side) => {
    if (side.topics) {
        await tx.prepare("DELETE FROM pen_publication_topics WHERE publication_id = ?").run(publicationId);
        for (const t of side.topics) await tx.prepare("INSERT INTO pen_publication_topics (publication_id, topic) VALUES (?, ?)").run(publicationId, t);
    }
    if (side.themes) await Themes.writeThemes(tx, publicationId, side.themes);
    if (side.selected) {
        await tx.prepare("DELETE FROM pen_audience_members WHERE publication_id = ?").run(publicationId);
        for (const uid of side.selected) await tx.prepare("INSERT INTO pen_audience_members (publication_id, user_id) VALUES (?, ?)").run(publicationId, uid);
    }
};

const snapshot = async (tx, row, note) => {
    await tx.prepare("INSERT INTO pen_revisions (id, publication_id, title, body, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(generateId(), row.id, row.title || "", row.body || "", note, nowIso());
    const extra = await tx.prepare("SELECT id FROM pen_revisions WHERE publication_id = ? ORDER BY created_at DESC, id DESC LIMIT 1000 OFFSET ?").all(row.id, C.LIMITS.revisions);
    for (const r of extra) await tx.prepare("DELETE FROM pen_revisions WHERE id = ?").run(r.id);
};

const create = async (userId, body = {}) => {
    const author = await Profiles.requireProfile(userId);
    const kind = H.oneOf(body.kind || "post", "kind", C.KIND_KEYS);
    const defaults = {
        kind,
        audience: C.PRIVATE_BY_DEFAULT.includes(kind) ? "only_me" : author.default_audience,
        responses: author.default_responses,
        language: "en",
        ownership: "original",
        ai_assistance: "none"
    };
    if (C.PUBLIC_AUDIENCES.includes(defaults.audience) && !author.public_consent_at) defaults.audience = "members";
    if (defaults.audience === "public_indexed" && body.audience === undefined) defaults.audience = "public"; // indexing needs its own consent each time
    const { patch, side } = await fieldsFrom(body, { author, current: null });
    const row = { ...defaults, ...patch };
    const id = generateId();
    const now = nowIso();
    await getDb().transaction(async (tx) => {
        await tx.prepare(`INSERT INTO pen_publications (id, author_id, kind, title, slug, body, summary, language, topics, template, audience, index_consent_at,
            responses, ownership, source_credit, ai_assistance, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`)
            .run(id, String(userId), row.kind, row.title || "", Md.slugify(row.title, ""), row.body || "", row.summary || "", row.language, row.topics || "[]",
                row.template ?? null, row.audience, row.index_consent_at || null, row.responses, row.ownership, row.source_credit || "", row.ai_assistance, now, now);
        await writeSide(tx, id, side);
    });
    return getDb().prepare("SELECT * FROM pen_publications WHERE id = ?").get(id);
};

/** PATCH: autosave of a draft, or an edit of a live publication (the previous text becomes a revision). */
const update = async (userId, id, body = {}) => {
    const { row, role } = await editable(userId, id);
    if (row.status === "removed") throw new ApiError(409, "REMOVED", "Our team removed this publication. You can ask for a review from Requests for review.");
    const author = await Profiles.byUser(row.author_id);
    if (role === "coauthor") {
        const allowed = ["title", "body", "summary", "topics", "themes"];
        const extra = Object.keys(body).filter((k) => !allowed.includes(k));
        if (extra.length) throw ApiError.forbidden("Only the author can change these settings");
    }
    const { patch, side } = await fieldsFrom(body, { author, current: row });
    if (patch.title !== undefined) patch.slug = Md.slugify(patch.title, "");
    const live = row.status === "published" || row.status === "scheduled";
    const textChanged = (patch.title !== undefined && patch.title !== row.title) || (patch.body !== undefined && patch.body !== row.body);
    const now = nowIso();
    await getDb().transaction(async (tx) => {
        if (textChanged) {
            if (live) {
                await snapshot(tx, row, "Before an edit");
                patch.edited_at = now;
            } else {
                const last = await tx.prepare("SELECT created_at FROM pen_revisions WHERE publication_id = ? ORDER BY created_at DESC LIMIT 1").get(row.id);
                if (!last || Date.parse(now) - Date.parse(last.created_at) > DRAFT_REVISION_MINUTES * 60000) await snapshot(tx, row, "Draft");
            }
        }
        const cols = Object.keys(patch);
        if (cols.length) {
            await tx.prepare(`UPDATE pen_publications SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
                .run(...cols.map((c) => patch[c]), now, row.id);
        } else {
            await tx.prepare("UPDATE pen_publications SET updated_at = ? WHERE id = ?").run(now, row.id);
        }
        await writeSide(tx, row.id, side);
    });
    return getDb().prepare("SELECT * FROM pen_publications WHERE id = ?").get(row.id);
};

/** Publish now, or at `at` (ISO time within a year). */
const publish = async (userId, id, { at } = {}) => {
    const { row } = await editable(userId, id, { authorOnly: true });
    if (row.status === "removed") throw new ApiError(409, "REMOVED", "Our team removed this publication. You can ask for a review from Requests for review.");
    if (!Md.toText(row.body).trim()) throw ApiError.badRequest("Write something before publishing", [{ field: "body" }]);
    if (TITLE_REQUIRED.includes(row.kind) && !row.title.trim()) throw ApiError.badRequest("Give it a title before publishing", [{ field: "title" }]);
    if ((row.ownership === "permission" || row.ownership === "quoted") && !row.source_credit) throw ApiError.badRequest("Name the original creator or source", [{ field: "sourceCredit" }]);
    if (row.audience === "selected") {
        const n = await getDb().prepare("SELECT COUNT(*) AS n FROM pen_audience_members WHERE publication_id = ?").get(row.id);
        if (!Number(n.n)) throw ApiError.badRequest("Choose at least one person", [{ field: "selected" }]);
    }
    if (row.audience === "public_indexed" && !row.index_consent_at) throw new ApiError(409, "INDEX_CONSENT_REQUIRED", "Confirm that search engines may list this publication", [{ field: "indexConsent" }]);
    const now = nowIso();
    let when = now;
    let status = "published";
    if (at !== undefined && at !== null && at !== "") {
        const t = Date.parse(at);
        if (!Number.isFinite(t)) throw ApiError.badRequest("Choose a valid date and time", [{ field: "at" }]);
        if (t > Date.now() + 366 * 864e5) throw ApiError.badRequest("Schedule at most a year ahead", [{ field: "at" }]);
        if (t > Date.now() + 60000) { when = new Date(t).toISOString(); status = "scheduled"; }
    }
    const wasLive = row.status === "published" || row.status === "scheduled";
    await getDb().transaction(async (tx) => {
        if (!wasLive) await snapshot(tx, row, status === "scheduled" ? "Scheduled" : "Published");
        await tx.prepare("UPDATE pen_publications SET status = ?, published_at = ?, first_published_at = COALESCE(first_published_at, ?), updated_at = ? WHERE id = ?")
            .run(status, when, when, now, row.id);
    });
    return getDb().prepare("SELECT * FROM pen_publications WHERE id = ?").get(row.id);
};

/** Back to draft: off every page, feed, sitemap and profile at once. */
const unpublish = async (userId, id) => {
    const { row } = await editable(userId, id, { authorOnly: true });
    if (row.status === "removed") throw new ApiError(409, "REMOVED", "Our team removed this publication.");
    await getDb().prepare("UPDATE pen_publications SET status = 'draft', published_at = NULL, updated_at = ? WHERE id = ?").run(nowIso(), row.id);
    await getDb().prepare("DELETE FROM pen_featured WHERE publication_id = ?").run(row.id);
    return getDb().prepare("SELECT * FROM pen_publications WHERE id = ?").get(row.id);
};

/** Deletes the text, revisions, responses and everything attached; keeps a tombstone row. */
const remove = async (userId, id) => {
    const { row } = await editable(userId, id, { authorOnly: true });
    const now = nowIso();
    await getDb().transaction(async (tx) => {
        for (const table of ["pen_revisions", "pen_publication_topics", "pen_publication_themes", "pen_audience_members", "pen_contributors", "pen_appreciations",
            "pen_responses", "pen_reposts", "pen_hidden", "pen_saves", "pen_collection_items", "pen_featured"]) {
            await tx.prepare(`DELETE FROM ${table} WHERE publication_id = ?`).run(row.id);
        }
        await tx.prepare(`UPDATE pen_publications SET title = '', slug = '', body = '', summary = '', topics = '[]', status = 'draft', published_at = NULL,
            appreciations_count = 0, responses_count = 0, deleted_at = ?, updated_at = ? WHERE id = ?`).run(now, now, row.id);
    });
    // Notifications about it go too.
    await getDb().prepare("DELETE FROM notifications WHERE ref_id = ? AND substr(type, 1, 4) = 'pen_'").run(row.id);
    return { id: row.id, deleted: true };
};

/** The editor's view: everything, including who it is shared with. */
const editorView = async (row) => {
    const db = getDb();
    const selected = await db.prepare(`SELECT pp.handle FROM pen_audience_members am JOIN pen_profiles pp ON pp.user_id = am.user_id
        WHERE am.publication_id = ? ORDER BY pp.handle`).all(row.id);
    const contributors = await db.prepare(`SELECT c.role, c.status, pp.handle, pp.display_name FROM pen_contributors c JOIN pen_profiles pp ON pp.user_id = c.user_id
        WHERE c.publication_id = ? ORDER BY c.created_at`).all(row.id);
    const Views = require("./views");
    const themes = (await Themes.themesOf([row.id]))[row.id] || [];
    return {
        id: row.id,
        path: Views.pathOf(row),
        kind: row.kind,
        title: row.title,
        body: row.body,
        summary: row.summary,
        language: row.language,
        topics: H.parseJson(row.topics, []),
        themes: themes.map((t) => t.key),
        template: row.template || null,
        audience: row.audience,
        selected: selected.map((s) => s.handle),
        indexConsent: Boolean(row.index_consent_at),
        responses: row.responses,
        ownership: row.ownership,
        sourceCredit: row.source_credit,
        aiAssistance: row.ai_assistance,
        status: row.status,
        removedReason: row.status === "removed" ? row.removed_reason || "" : null,
        publishedAt: row.published_at,
        firstPublishedAt: row.first_published_at,
        editedAt: row.edited_at,
        updatedAt: row.updated_at,
        indexEligible: Views.indexEligible(row),
        contributors: contributors.map((c) => ({ handle: c.handle, displayName: c.display_name, role: c.role, status: c.status }))
    };
};

const MINE_STATUSES = ["draft", "scheduled", "published", "removed"];

/** The member's own publications by status (drafts newest-edited first, others newest-published first). */
const mine = async (userId, status) => {
    const s = MINE_STATUSES.includes(status) ? status : null;
    const where = ["author_id = ?", "deleted_at IS NULL"];
    const params = [String(userId)];
    if (s === "published") where.push("status = 'published'");
    else if (s) { where.push("status = ?"); params.push(s); }
    const order = s === "draft" ? "updated_at DESC" : "COALESCE(published_at, updated_at) DESC";
    return getDb().prepare(`SELECT * FROM pen_publications WHERE ${where.join(" AND ")} ORDER BY ${order}, id DESC LIMIT 200`).all(...params);
};

const revisions = async (userId, id) => {
    const { row } = await editable(userId, id);
    const rows = await getDb().prepare("SELECT id, title, body, note, created_at FROM pen_revisions WHERE publication_id = ? ORDER BY created_at DESC, id DESC").all(row.id);
    return rows.map((r) => ({ id: r.id, title: r.title, body: r.body, note: r.note, createdAt: r.created_at }));
};

const restoreRevision = async (userId, id, revisionId) => {
    const { row } = await editable(userId, id);
    const rev = await getDb().prepare("SELECT * FROM pen_revisions WHERE id = ? AND publication_id = ?").get(H.id(revisionId, "revisionId"), row.id);
    if (!rev) throw ApiError.notFound("Revision not found");
    return update(userId, row.id, { title: rev.title, body: rev.body });
};

// ---------------- Co-authors ----------------

const CONTRIBUTOR_ROLES = ["coauthor", "contributor"];

const inviteContributor = async (userId, id, { handle, role = "coauthor" }) => {
    const { row } = await editable(userId, id, { authorOnly: true });
    const r = H.oneOf(role, "role", CONTRIBUTOR_ROLES);
    const target = await Profiles.byHandle(handle);
    if (!target || target.user_id === String(userId)) throw ApiError.notFound("No member uses that handle on Pen");
    const Access = require("../access");
    if (await Access.isBlockedEitherWay(userId, target.user_id)) throw ApiError.notFound("No member uses that handle on Pen");
    const count = await getDb().prepare("SELECT COUNT(*) AS n FROM pen_contributors WHERE publication_id = ?").get(row.id);
    if (Number(count.n) >= 10) throw ApiError.badRequest("A publication can have at most 10 contributors");
    const existing = await getDb().prepare("SELECT status FROM pen_contributors WHERE publication_id = ? AND user_id = ?").get(row.id, target.user_id);
    if (existing && existing.status !== "declined") throw ApiError.conflict("Already invited");
    await getDb().prepare(`INSERT INTO pen_contributors (publication_id, user_id, role, status, created_at) VALUES (?, ?, ?, 'invited', ?)
        ON CONFLICT (publication_id, user_id) DO UPDATE SET role = excluded.role, status = 'invited', created_at = excluded.created_at, responded_at = NULL`)
        .run(row.id, target.user_id, r, nowIso());
    const author = await Profiles.byUser(userId);
    await require("../notify").notify(target.user_id, { actorId: userId, type: "pen_invite", refId: row.id, payload: { penName: author.display_name, handle: author.handle, title: row.title || "" } });
    return { handle: target.handle, role: r, status: "invited" };
};

const removeContributor = async (userId, id, handle) => {
    const target = await Profiles.byHandle(handle);
    if (!target) throw ApiError.notFound("Contributor not found");
    const row = await getDb().prepare("SELECT * FROM pen_publications WHERE id = ? AND deleted_at IS NULL").get(H.id(id));
    // The author removes anyone; a contributor can take themselves off.
    if (!row || (row.author_id !== String(userId) && target.user_id !== String(userId))) throw ApiError.notFound("Contributor not found");
    await getDb().prepare("DELETE FROM pen_contributors WHERE publication_id = ? AND user_id = ?").run(row.id, target.user_id);
    return { removed: true };
};

const invitations = async (userId) => getDb().prepare(`SELECT p.*, c.role AS invited_role, c.created_at AS invited_at FROM pen_contributors c
    JOIN pen_publications p ON p.id = c.publication_id JOIN users au ON au.id = p.author_id
    WHERE c.user_id = ? AND c.status = 'invited' AND p.deleted_at IS NULL AND au.status = 'active' ORDER BY c.created_at DESC`).all(String(userId));

const answerInvitation = async (userId, id, accept) => {
    const pid = H.id(id);
    const inv = await getDb().prepare("SELECT * FROM pen_contributors WHERE publication_id = ? AND user_id = ? AND status = 'invited'").get(pid, String(userId));
    if (!inv) throw ApiError.notFound("Invitation not found");
    await Profiles.requireProfile(userId);
    await getDb().prepare("UPDATE pen_contributors SET status = ?, responded_at = ? WHERE publication_id = ? AND user_id = ?")
        .run(accept ? "accepted" : "declined", nowIso(), pid, String(userId));
    return { status: accept ? "accepted" : "declined" };
};

module.exports = {
    normalizeTopic, create, update, publish, unpublish, remove, editorView, mine, revisions, restoreRevision,
    inviteContributor, removeContributor, invitations, answerInvitation, MINE_STATUSES, TITLE_REQUIRED
};
