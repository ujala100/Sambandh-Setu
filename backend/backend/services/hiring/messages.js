/**
 * Messages between the hiring team and a candidate.
 *
 * Staff write or edit every message themselves: a template only fills the editor. Messages always
 * appear in the candidate's careers account. An email copy goes out only when a person has
 * switched it on in hiring settings, an email provider is configured, and the candidate wants email.
 */
const { getDb, generateId, nowIso } = require("../../db");
const { isEmailConfigured, sendEmail } = require("../mailer");
const ApiError = require("../../utils/ApiError");
const H = require("../../utils/helpers");
const { audit, notify, getSettings } = require("./common");

const appUrl = () => String(process.env.APP_URL || "").replace(/\/+$/, "");
/** The candidate's own page for an application, in their careers account. */
const applicationLink = (id) => (appUrl() ? `${appUrl()}/careers/me/applications/${id}` : "");

/** Sends the email copy if every condition is met. Returns what happened, for the staff view. */
const emailCopy = async (application, subject, body) => {
    const settings = await getSettings();
    if (!settings.emailCandidates) return "off";
    if (!isEmailConfigured()) return "unavailable";
    const candidate = await getDb().prepare("SELECT c.comm_prefs, a.email FROM candidates c LEFT JOIN careers_accounts a ON a.id = c.account_id WHERE c.id = ?").get(application.candidate_id);
    if (!candidate?.email) return "unavailable";
    if (H.parseJson(candidate.comm_prefs, {}).email === false) return "opted_out";
    const link = applicationLink(application.id) ? `\n\nReply or see your application: ${applicationLink(application.id)}` : "";
    try {
        await sendEmail({ to: candidate.email, subject, text: `${body}${link}\n\nSambandh Setu never asks applicants for money, ID documents or bank details by message.` });
        return "sent";
    } catch {
        return "failed";
    }
};

const view = (m) => ({
    id: m.id, direction: m.direction, subject: m.subject, body: m.body, status: m.status, emailStatus: m.email_status, templateKey: m.template_key,
    readAt: m.read_at, sentAt: m.sent_at, createdAt: m.created_at
});

const cleanMessage = (input, { draft = false } = {}) => {
    const subject = H.str(input?.subject, "subject", { max: 160, min: draft ? 1 : 3 });
    const body = H.str(input?.body, "message", { max: 5000, min: draft ? 1 : 10 });
    if (!draft && /\[[^\]\n]{2,}\]|\{\{[^}]*\}\}/.test(`${subject}\n${body}`)) {
        throw new ApiError(400, "UNFINISHED_MESSAGE", "Replace the text in [square brackets] before sending.", [{ field: "message" }]);
    }
    return { subject, body, templateKey: typeof input.templateKey === "string" ? input.templateKey.slice(0, 40) : "" };
};

/** Sends a message a person has written or reviewed. `draftId` turns a saved draft into the sent message. */
const send = async (actor, application, input, { draftId = null } = {}) => {
    if (application.erased_at) throw ApiError.conflict("This candidate's data has been erased");
    if (application.status === "draft") throw ApiError.conflict("This application has not been submitted");
    const { subject, body, templateKey } = cleanMessage(input);
    const now = nowIso();
    const id = draftId || generateId();
    await getDb().transaction(async (tx) => {
        if (draftId) {
            const done = await tx.prepare("UPDATE candidate_messages SET subject = ?, body = ?, status = 'sent', author_id = ?, sent_at = ?, updated_at = ? WHERE id = ? AND application_id = ? AND status = 'draft'")
                .run(subject, body, actor.id, now, now, id, application.id);
            if (Number(done.changes) !== 1) throw ApiError.conflict("This message was already sent");
        } else {
            await tx.prepare(`INSERT INTO candidate_messages (id, application_id, direction, template_key, subject, body, status, author_id, sent_at, created_at, updated_at)
                VALUES (?, ?, 'to_candidate', ?, ?, ?, 'sent', ?, ?, ?, ?)`).run(id, application.id, templateKey, subject, body, actor.id, now, now, now);
        }
        await notify("candidate", application.candidate_id, { type: "message", title: `Message about your application: ${subject}`, refType: "application", refId: application.id }, tx);
        await audit(actor, "message.send", { type: "application", id: application.id, roleId: application.role_id, detail: { ref: application.ref, template: templateKey } }, tx);
    });
    const emailStatus = await emailCopy(application, subject, body);
    await getDb().prepare("UPDATE candidate_messages SET email_status = ? WHERE id = ?").run(emailStatus, id);
    return view(await getDb().prepare("SELECT * FROM candidate_messages WHERE id = ?").get(id));
};

const saveDraft = async (actor, application, input, draftId = null) => {
    const { subject, body, templateKey } = cleanMessage(input, { draft: true });
    const now = nowIso();
    const id = draftId || generateId();
    if (draftId) {
        const done = await getDb().prepare("UPDATE candidate_messages SET subject = ?, body = ?, author_id = ?, updated_at = ? WHERE id = ? AND application_id = ? AND status = 'draft'").run(subject, body, actor.id, now, id, application.id);
        if (Number(done.changes) !== 1) throw ApiError.notFound("Draft not found");
    } else {
        await getDb().prepare(`INSERT INTO candidate_messages (id, application_id, direction, template_key, subject, body, status, author_id, created_at, updated_at)
            VALUES (?, ?, 'to_candidate', ?, ?, ?, 'draft', ?, ?, ?)`).run(id, application.id, templateKey, subject, body, actor.id, now, now);
    }
    return view(await getDb().prepare("SELECT * FROM candidate_messages WHERE id = ?").get(id));
};

/** An automatic confirmation (application received or withdrawn). Fixed text, no decision in it. */
const confirmation = async (application, { type, title, body }) => {
    await notify("candidate", application.candidate_id, { type, title, body, refType: "application", refId: application.id });
    await emailCopy(application, title, body);
};

// ---------------- Templates ----------------

const templates = async () => (await getDb().prepare("SELECT * FROM message_templates ORDER BY name").all())
    .map((t) => ({ key: t.key, name: t.name, subject: t.subject, body: t.body, builtIn: Boolean(t.built_in), updatedAt: t.updated_at }));

const saveTemplate = async (actor, key, input) => {
    if (!/^[a-z][a-z0-9_]{2,39}$/.test(String(key))) throw ApiError.badRequest("Template key: 3 to 40 lowercase letters, numbers or underscores");
    const name = H.str(input?.name, "name", { max: 60, min: 3 });
    const { subject, body } = cleanMessage(input, { draft: true });
    await getDb().prepare(`INSERT INTO message_templates (key, name, subject, body, built_in, updated_by, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)
        ON CONFLICT (key) DO UPDATE SET name = excluded.name, subject = excluded.subject, body = excluded.body, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
        .run(key, name, subject, body, actor.id, nowIso());
    await audit(actor, "template.message", { type: "message_template", id: key, detail: { name } });
    return templates();
};

/** Fills the simple placeholders. Text in [square brackets] is left for the person to complete. */
const fill = (template, values) => {
    const put = (s) => s.replace(/\{\{(\w+)\}\}/g, (m, k) => (values[k] ? String(values[k]) : `[${k}]`));
    return { key: template.key, name: template.name, subject: put(template.subject), body: put(template.body) };
};

module.exports = { cleanMessage, send, saveDraft, confirmation, templates, saveTemplate, fill, view, emailCopy, applicationLink };
