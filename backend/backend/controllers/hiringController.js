/**
 * The hiring console (services/hiring/*). Every route in routes/hiring.js names the hiring permission
 * it needs (access.requireHiring), and every service checks its own permissions and the actor's scope
 * again, so neither layer depends on the other. `req.actor` is the hiring identity of the caller.
 *
 * Query strings reach the services as plain text only (utils/careersHttp.js plainQuery). Every
 * response is sent with Cache-Control: no-store (routes/hiring.js), CSV files as attachments.
 */
const { getDb } = require("../db");
const ApiError = require("../utils/ApiError");
const H = require("../utils/helpers");
const { plainQuery, sendCsv, APPLICATION_SORTS } = require("../utils/careersHttp");
const Access = require("../services/hiring/access");
const C = require("../services/hiring/catalog");
const Roles = require("../services/hiring/roles");
const Pipeline = require("../services/hiring/pipeline");
const Messages = require("../services/hiring/messages");
const Privacy = require("../services/hiring/privacy");
const Staff = require("../services/hiring/staff");
const Imports = require("../services/hiring/imports");
const Talent = require("../services/hiring/talent");
const Offers = require("../services/hiring/offers");
const { listNotifications, markNotificationsRead, audit } = require("../services/hiring/common");

const ok = H.ok;
const body = (req) => (req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {});
const roleQuery = (req) => plainQuery(req.query, { sorts: Roles.ROLE_SORTS });

// ---------------- Who is signed in ----------------

const me = async (req, res) => {
    const a = req.actor;
    const member = await Access.memberById(a.id);
    ok(res, {
        actor: { id: a.id, name: a.name, email: a.email, role: a.role, roleName: a.roleName, scope: a.scope, partnerId: a.partnerId, platformAdmin: Boolean(member?.platform_user_id) },
        permissions: [...a.permissions].sort(),
        permissionNames: Access.PERMISSIONS,
        roles: Staff.roleOptions(a)
    });
};

const meta = async (req, res) => ok(res, { ...C.staffMeta(), families: await C.families(), teams: await C.teams(), transitions: Object.entries(Roles.TRANSITIONS).map(([key, t]) => ({ key, label: t.label, from: t.from, to: t.to, needsNote: Boolean(t.note) })) });

const dashboard = async (req, res) => ok(res, await Pipeline.metrics(req.actor, plainQuery(req.query)));

const notifications = async (req, res) => ok(res, await listNotifications("staff", req.actor.id));
const readNotifications = async (req, res) => {
    await markNotificationsRead("staff", req.actor.id);
    ok(res, { read: true });
};

// ---------------- Roles ----------------

const listRoles = async (req, res) => ok(res, await Roles.listRoles(req.actor, roleQuery(req)));
const createRole = async (req, res) => ok(res, await Roles.createRole(req.actor, body(req)), 201);
const requestRole = async (req, res) => ok(res, await Roles.createRole(req.actor, body(req), { request: true }), 201);
const getRole = async (req, res) => ok(res, await Roles.getRole(req.actor, req.params.id));
/** body: the fields to change, with `version` from getRole (409 STALE_VERSION when someone else saved first). */
const updateRole = async (req, res) => ok(res, await Roles.updateRole(req.actor, req.params.id, body(req)));
const deleteRole = async (req, res) => ok(res, await Roles.deleteDraft(req.actor, req.params.id));
const duplicateRole = async (req, res) => ok(res, await Roles.duplicateRole(req.actor, req.params.id), 201);
/** body: { action (a roles.js TRANSITIONS key), note, confirmDuplicate }. */
const transitionRole = async (req, res) => {
    const b = body(req);
    if (typeof b.action !== "string" || !Object.hasOwn(Roles.TRANSITIONS, b.action)) throw ApiError.badRequest("Choose an action from the list", [{ field: "action" }]);
    ok(res, await Roles.transition(req.actor, req.params.id, b.action, { note: b.note, confirmDuplicate: b.confirmDuplicate === true }));
};
const savePay = async (req, res) => ok(res, await Roles.savePay(req.actor, req.params.id, body(req).pay));
const approvePay = async (req, res) => ok(res, await Roles.approvePay(req.actor, req.params.id));
const saveStages = async (req, res) => ok(res, await Roles.saveStages(req.actor, req.params.id, body(req).stages));
const saveQuestions = async (req, res) => ok(res, await Roles.saveQuestions(req.actor, req.params.id, body(req).questions));
const saveCriteria = async (req, res) => ok(res, await Roles.saveCriteria(req.actor, req.params.id, body(req).criteria));
const saveTeam = async (req, res) => ok(res, await Roles.saveTeam(req.actor, req.params.id, body(req).team));
const saveTranslation = async (req, res) => ok(res, await Roles.saveTranslation(req.actor, req.params.id, req.params.language, body(req)));
const removeTranslation = async (req, res) => ok(res, await Roles.saveTranslation(req.actor, req.params.id, req.params.language, { remove: true }));
const previewRole = async (req, res) => {
    const language = typeof req.query.language === "string" && C.LANGUAGES.some((l) => l.key === req.query.language) ? req.query.language : "";
    ok(res, await Roles.previewRole(req.actor, req.params.id, language));
};
const board = async (req, res) => ok(res, await Pipeline.board(req.actor, req.params.id));

/** Starting points for new roles. They hold no pay, location or deadline: staff add the real ones. */
const roleTemplates = async (req, res) => {
    const rows = await getDb().prepare(`SELECT t.id, t.name, t.family_key, t.level, t.data, t.built_in, f.name AS family_name FROM job_templates t
        JOIN job_families f ON f.key = t.family_key AND f.active = 1 WHERE t.deleted_at IS NULL ORDER BY f.position, t.name`).all();
    ok(res, {
        items: rows.map((t) => {
            const data = H.parseJson(t.data, {});
            return { id: t.id, name: t.name, family: { key: t.family_key, name: t.family_name }, level: t.level, levelName: C.nameOf(C.LEVELS, t.level), builtIn: Boolean(t.built_in), summary: data.summary || "", employmentType: data.employmentType || "" };
        })
    });
};

const teams = async (req, res) => ok(res, { items: await C.teams() });
/** body: { family, name }. Adds a team to the shared list of teams; audited. */
const addTeam = async (req, res) => {
    Access.need(req.actor, "templates.manage");
    const team = await C.addTeam(body(req));
    await audit(req.actor, "catalog.team", { type: "team", id: team.id, detail: { family: team.family, name: team.name } });
    ok(res, team, 201);
};

// ---------------- Bulk, imports and exports ----------------

const bulkPreview = async (req, res) => ok(res, await Imports.bulkPreview(req.actor, body(req)));
const bulkApply = async (req, res) => ok(res, await Imports.bulkApply(req.actor, body(req)));

const importTemplate = async (req, res) => {
    Access.need(req.actor, "roles.bulk");
    sendCsv(res, Imports.templateCsv());
};
const importColumns = async (req, res) => {
    Access.need(req.actor, "roles.bulk");
    ok(res, { columns: Imports.ROLE_CSV_COLUMNS, exportOnly: Imports.EXPORT_ONLY_COLUMNS, limits: Imports.LIMITS, exampleMark: Imports.EXAMPLE_MARK });
};
/** body: { csv (the file's text), filename }. */
const previewImport = async (req, res) => ok(res, await Imports.previewImport(req.actor, body(req)), 201);
const listImports = async (req, res) => ok(res, await Imports.listImports(req.actor, plainQuery(req.query)));
const getImport = async (req, res) => ok(res, await Imports.getImport(req.actor, req.params.id));
const importErrors = async (req, res) => sendCsv(res, await Imports.importErrorsCsv(req.actor, req.params.id));
const applyImport = async (req, res) => ok(res, await Imports.applyImport(req.actor, req.params.id, { includeDuplicates: body(req).includeDuplicates === true }));
const rollbackImport = async (req, res) => ok(res, await Imports.rollbackImport(req.actor, req.params.id));

const exportRoles = async (req, res) => sendCsv(res, await Imports.exportRoles(req.actor, roleQuery(req)));
/** POST, so the purpose is not written into URLs and server logs. body: { purpose, roleId, status, stageKind, from, to, includeContact }. */
const exportApplications = async (req, res) => sendCsv(res, await Imports.exportApplications(req.actor, body(req)));

// ---------------- Applications ----------------

const listApplications = async (req, res) => ok(res, await Pipeline.listApplications(req.actor, plainQuery(req.query, { sorts: APPLICATION_SORTS })));
/** Opening a record is logged (candidate.view). */
const getApplication = async (req, res) => ok(res, await Pipeline.getApplication(req.actor, req.params.id));
const updateApplication = async (req, res) => ok(res, await Pipeline.updateApplication(req.actor, req.params.id, body(req)));
const addNote = async (req, res) => ok(res, await Pipeline.addNote(req.actor, req.params.id, body(req)), 201);
const moveStage = async (req, res) => ok(res, await Pipeline.moveStage(req.actor, req.params.id, body(req)));
const decide = async (req, res) => ok(res, await Pipeline.decide(req.actor, req.params.id, body(req)));
const reopen = async (req, res) => ok(res, await Pipeline.reopen(req.actor, req.params.id, body(req)));
const saveHandoff = async (req, res) => ok(res, await Pipeline.saveHandoff(req.actor, req.params.id, body(req)));
const documentLink = async (req, res) => ok(res, await Pipeline.documentLink(req.actor, req.params.id, req.params.docId));
const cvLink = async (req, res) => ok(res, await Pipeline.cvLink(req.actor, req.params.id));
const composeMessage = async (req, res) => ok(res, await Pipeline.composeMessage(req.actor, req.params.id, body(req)), 201);
const updateMessage = async (req, res) => ok(res, await Pipeline.updateMessage(req.actor, req.params.id, req.params.messageId, body(req)));
const applicationTemplates = async (req, res) => ok(res, await Pipeline.messageTemplates(req.actor, req.params.id));
const scheduleInterview = async (req, res) => ok(res, await Pipeline.scheduleInterview(req.actor, req.params.id, body(req)), 201);
const saveScorecard = async (req, res) => ok(res, await Pipeline.saveScorecard(req.actor, req.params.id, body(req)));

const messageTemplates = async (req, res) => {
    if (!Access.can(req.actor, "applications.manage") && !Access.can(req.actor, "templates.manage")) throw ApiError.forbidden("Your hiring role does not allow this");
    ok(res, { items: await Messages.templates() });
};
/** body: { name, subject, body }. Placeholders such as {{name}} are filled when a person uses the template. */
const saveMessageTemplate = async (req, res) => {
    Access.need(req.actor, "templates.manage");
    ok(res, { items: await Messages.saveTemplate(req.actor, req.params.key, body(req)) });
};

// ---------------- Interviews ----------------

const updateInterview = async (req, res) => ok(res, await Pipeline.updateInterview(req.actor, req.params.id, body(req)));
const answerConflict = async (req, res) => ok(res, await Pipeline.answerConflict(req.actor, req.params.id, body(req)));
const myInterviews = async (req, res) => ok(res, await Pipeline.myInterviews(req.actor));

// ---------------- Team and partners ----------------

const listMembers = async (req, res) => ok(res, await Staff.listMembers(req.actor, plainQuery(req.query)));
/** Returns { member, inviteUrl, emailed, emailStatus, notice }: share inviteUrl when it was not emailed. */
const inviteMember = async (req, res) => ok(res, await Staff.inviteMember(req.actor, body(req)), 201);
const resendInvite = async (req, res) => ok(res, await Staff.resendInvite(req.actor, req.params.id));
const updateMember = async (req, res) => ok(res, await Staff.updateMember(req.actor, req.params.id, body(req)));
const removeMember = async (req, res) => ok(res, await Staff.removeMember(req.actor, req.params.id));

const listPartners = async (req, res) => ok(res, await Staff.listPartners(req.actor, plainQuery(req.query)));
const getPartner = async (req, res) => ok(res, await Staff.getPartner(req.actor, req.params.id));
const createPartner = async (req, res) => ok(res, await Staff.createPartner(req.actor, body(req)), 201);
const updatePartner = async (req, res) => ok(res, await Staff.updatePartner(req.actor, req.params.id, body(req)));
const setPartnerStatus = async (req, res) => ok(res, await Staff.setPartnerStatus(req.actor, req.params.id, body(req)));

// ---------------- Listing reports ----------------

const listReports = async (req, res) => ok(res, await Staff.listReports(req.actor, plainQuery(req.query)));
/** body: { action: 'dismiss' | 'hold' | 'release' | 'close_role', note }. */
const resolveReport = async (req, res) => ok(res, await Staff.resolveReport(req.actor, req.params.id, body(req)));

// ---------------- Privacy and retention ----------------

const listPrivacyRequests = async (req, res) => ok(res, await Privacy.listRequests(req.actor, plainQuery(req.query)));
const getPrivacyRequest = async (req, res) => ok(res, await Privacy.getRequest(req.actor, req.params.id));
/** body: { action: 'complete' | 'decline', note, corrections }. Completing an access request returns the full copy as `export`. */
const resolvePrivacyRequest = async (req, res) => ok(res, await Privacy.resolveRequest(req.actor, req.params.id, body(req)));
const liftRestriction = async (req, res) => ok(res, await Privacy.liftRestriction(req.actor, req.params.candidateId, body(req).note));
const retentionDue = async (req, res) => ok(res, await Privacy.retentionDue(req.actor));
const runRetention = async (req, res) => ok(res, await Privacy.runRetention(req.actor));

// ---------------- Talent community ----------------

/** query: family, level, mode, country, q, page. Logged. */
const listTalent = async (req, res) => ok(res, await Talent.listForStaff(req.actor, plainQuery(req.query)));
const talentCvLink = async (req, res) => ok(res, await Talent.cvLinkFor(req.actor, req.params.candidateId));

// Offers (services/hiring/offers.js). Each answer is the whole application, as the console shows it.
const prepareOffer = async (req, res) => ok(res, await Offers.prepare(req.actor, req.params.id, body(req)), 201);
const updateOffer = async (req, res) => ok(res, await Offers.update(req.actor, req.params.offerId, body(req)));
const offerStep = (fn) => async (req, res) => ok(res, await fn(req.actor, req.params.offerId, body(req)));
const submitOffer = offerStep(Offers.submit);
const approveOffer = offerStep(Offers.approve);
const rejectOffer = offerStep(Offers.reject);
const extendOffer = offerStep(Offers.extend);
const waitlistOffer = offerStep(Offers.waitlist);
const recordOfferAnswer = offerStep(Offers.recordAnswer);
const withdrawOffer = offerStep(Offers.withdraw);

// ---------------- Saved views, audit, settings ----------------

const listViews = async (req, res) => ok(res, await Staff.listViews(req.actor, typeof req.query.screen === "string" ? req.query.screen : ""));
const saveView = async (req, res) => ok(res, await Staff.saveView(req.actor, body(req)), 201);
const deleteView = async (req, res) => ok(res, await Staff.deleteView(req.actor, req.params.id));

const listAudit = async (req, res) => ok(res, await Staff.listAudit(req.actor, plainQuery(req.query)));
/** POST, so the purpose stays out of URLs. body: { purpose, ...the same filters as the list }. */
const exportAudit = async (req, res) => {
    const { purpose, ...filters } = body(req);
    sendCsv(res, await Staff.exportAudit(req.actor, plainQuery(filters), { purpose }));
};

const getSettings = async (req, res) => ok(res, await Staff.getSettingsForStaff(req.actor));
const saveSettings = async (req, res) => ok(res, await Staff.saveSettings(req.actor, req.body));

module.exports = {
    me, meta, dashboard, notifications, readNotifications,
    listRoles, createRole, requestRole, getRole, updateRole, deleteRole, duplicateRole, transitionRole, savePay, approvePay,
    saveStages, saveQuestions, saveCriteria, saveTeam, saveTranslation, removeTranslation, previewRole, board, roleTemplates, teams, addTeam,
    bulkPreview, bulkApply, importTemplate, importColumns, previewImport, listImports, getImport, importErrors, applyImport, rollbackImport,
    exportRoles, exportApplications,
    listApplications, getApplication, updateApplication, addNote, moveStage, decide, reopen, saveHandoff, documentLink, cvLink,
    composeMessage, updateMessage, applicationTemplates, scheduleInterview, saveScorecard, messageTemplates, saveMessageTemplate,
    updateInterview, answerConflict, myInterviews,
    listMembers, inviteMember, resendInvite, updateMember, removeMember,
    listPartners, getPartner, createPartner, updatePartner, setPartnerStatus,
    listReports, resolveReport,
    listPrivacyRequests, getPrivacyRequest, resolvePrivacyRequest, liftRestriction, retentionDue, runRetention, listTalent, talentCvLink, prepareOffer, updateOffer, submitOffer, approveOffer, rejectOffer, extendOffer, waitlistOffer, recordOfferAnswer, withdrawOffer,
    listViews, saveView, deleteView, listAudit, exportAudit, getSettings, saveSettings
};
