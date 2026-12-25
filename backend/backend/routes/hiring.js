/**
 * The hiring console API, mounted at /api/hiring by routes/index.js before the dating sign-in.
 *
 * Callers are hiring staff signed in with a careers account, or a dating team member whose console
 * role holds "hiring.admin" (services/hiring/access.js actorFromToken). Each route names the hiring
 * permissions that may use it (any one of them is enough); the services check the exact permission,
 * the actor's scope (assigned roles, partner, interview panel) and the record's state again.
 * Nothing here is cached by browsers or proxies.
 */
const express = require("express");
const h = require("../controllers/hiringController");
const { requireHiring } = require("../services/hiring/access");
const { noStore, withCatalog } = require("../utils/careersHttp");
const { asyncHandler: a } = require("../utils/helpers");

const router = express.Router();
router.use(noStore, withCatalog);

const staff = requireHiring();
const can = (...perms) => requireHiring(...perms);

// Who is signed in, taxonomy, dashboard, notifications
router.get("/me", staff, a(h.me));
router.get("/meta", staff, a(h.meta));
router.get("/dashboard", can("metrics.view"), a(h.dashboard));
router.get("/notifications", staff, a(h.notifications));
router.post("/notifications/read", staff, a(h.readNotifications));

// Bulk status changes and role templates (before /roles/:id)
router.post("/bulk/preview", can("roles.bulk"), a(h.bulkPreview));
router.post("/bulk/apply", can("roles.bulk"), a(h.bulkApply));
router.get("/role-templates", can("roles.edit", "roles.request"), a(h.roleTemplates));
router.get("/teams", can("roles.view"), a(h.teams));
router.post("/teams", can("roles.edit"), a(h.addTeam));

// Roles
const editRole = can("roles.edit", "roles.approve", "roles.publish");
router.get("/roles", can("roles.view"), a(h.listRoles));
router.post("/roles", can("roles.edit"), a(h.createRole));
router.post("/roles/requests", can("roles.request"), a(h.requestRole));
router.get("/roles/:id", can("roles.view"), a(h.getRole));
router.patch("/roles/:id", editRole, a(h.updateRole));
router.delete("/roles/:id", can("roles.edit"), a(h.deleteRole));
router.post("/roles/:id/duplicate", can("roles.edit"), a(h.duplicateRole));
router.post("/roles/:id/transition", can("roles.request", "roles.edit", "roles.approve", "roles.publish", "listings.moderate"), a(h.transitionRole));
router.put("/roles/:id/pay", can("roles.edit", "pay.approve"), a(h.savePay));
router.post("/roles/:id/pay/approve", can("pay.approve"), a(h.approvePay));
router.put("/roles/:id/stages", editRole, a(h.saveStages));
router.put("/roles/:id/questions", editRole, a(h.saveQuestions));
router.put("/roles/:id/criteria", editRole, a(h.saveCriteria));
router.put("/roles/:id/team", editRole, a(h.saveTeam));
router.put("/roles/:id/translations/:language", editRole, a(h.saveTranslation));
router.delete("/roles/:id/translations/:language", editRole, a(h.removeTranslation));
router.get("/roles/:id/preview", can("roles.view"), a(h.previewRole));
router.get("/roles/:id/board", can("applications.view"), a(h.board));

// CSV imports and exports (every export is logged by the service)
router.get("/imports/template.csv", can("roles.bulk"), a(h.importTemplate));
router.get("/imports/columns", can("roles.bulk"), a(h.importColumns));
router.get("/imports", can("roles.bulk"), a(h.listImports));
router.post("/imports", can("roles.bulk"), a(h.previewImport));
router.get("/imports/:id", can("roles.bulk"), a(h.getImport));
router.get("/imports/:id/errors.csv", can("roles.bulk"), a(h.importErrors));
router.post("/imports/:id/apply", can("roles.bulk"), a(h.applyImport));
router.post("/imports/:id/rollback", can("roles.bulk"), a(h.rollbackImport));
router.get("/exports/roles.csv", can("roles.view"), a(h.exportRoles));
router.post("/exports/applications", can("applications.export"), a(h.exportApplications));

// Applications (interviewers reach the applications of their own panels through scorecards.write)
const seeApplication = can("applications.view", "scorecards.write");
router.get("/applications", can("applications.view"), a(h.listApplications));
router.get("/applications/:id", seeApplication, a(h.getApplication));
router.patch("/applications/:id", can("applications.manage"), a(h.updateApplication));
router.post("/applications/:id/notes", can("applications.manage", "scorecards.write"), a(h.addNote));
router.post("/applications/:id/move", can("applications.decide"), a(h.moveStage));
router.post("/applications/:id/decision", can("applications.decide"), a(h.decide));
router.post("/applications/:id/reopen", can("applications.decide"), a(h.reopen));
router.put("/applications/:id/handoff", can("applications.decide"), a(h.saveHandoff));
router.post("/applications/:id/offers", can("applications.decide"), a(h.prepareOffer));
router.patch("/offers/:offerId", can("applications.decide"), a(h.updateOffer));
router.post("/offers/:offerId/submit", can("applications.decide"), a(h.submitOffer));
router.post("/offers/:offerId/approve", can("applications.decide"), a(h.approveOffer));
router.post("/offers/:offerId/reject", can("applications.decide"), a(h.rejectOffer));
router.post("/offers/:offerId/extend", can("applications.decide"), a(h.extendOffer));
router.post("/offers/:offerId/waitlist", can("applications.decide"), a(h.waitlistOffer));
router.post("/offers/:offerId/answer", can("applications.decide"), a(h.recordOfferAnswer));
router.post("/offers/:offerId/withdraw", can("applications.decide"), a(h.withdrawOffer));
router.get("/applications/:id/documents/:docId/link", seeApplication, a(h.documentLink));
router.get("/applications/:id/cv-link", seeApplication, a(h.cvLink));
router.get("/applications/:id/templates", can("applications.manage"), a(h.applicationTemplates));
router.post("/applications/:id/messages", can("applications.manage"), a(h.composeMessage));
router.patch("/applications/:id/messages/:messageId", can("applications.manage"), a(h.updateMessage));
router.post("/applications/:id/interviews", can("applications.manage"), a(h.scheduleInterview));
router.put("/applications/:id/scorecard", can("scorecards.write"), a(h.saveScorecard));

// Interviews
router.get("/interviews/mine", staff, a(h.myInterviews));
router.patch("/interviews/:id", can("applications.manage"), a(h.updateInterview));
router.post("/interviews/:id/conflict", staff, a(h.answerConflict));

// Message templates
router.get("/message-templates", can("applications.manage", "templates.manage"), a(h.messageTemplates));
router.put("/message-templates/:key", can("templates.manage"), a(h.saveMessageTemplate));

// Hiring team and partners (a partner member may read their own partner)
router.get("/team", can("team.manage"), a(h.listMembers));
router.post("/team", can("team.manage"), a(h.inviteMember));
router.post("/team/:id/resend", can("team.manage"), a(h.resendInvite));
router.patch("/team/:id", can("team.manage"), a(h.updateMember));
router.delete("/team/:id", can("team.manage"), a(h.removeMember));
router.get("/partners", staff, a(h.listPartners));
router.post("/partners", can("partners.manage"), a(h.createPartner));
router.get("/partners/:id", staff, a(h.getPartner));
router.patch("/partners/:id", can("partners.manage"), a(h.updatePartner));
router.post("/partners/:id/status", can("partners.manage"), a(h.setPartnerStatus));

// Reports about public listings
router.get("/reports", can("listings.moderate"), a(h.listReports));
router.post("/reports/:id/resolve", can("listings.moderate"), a(h.resolveReport));

// Candidate privacy requests and retention
router.get("/privacy/requests", can("privacy.manage"), a(h.listPrivacyRequests));
router.get("/privacy/requests/:id", can("privacy.manage"), a(h.getPrivacyRequest));
router.post("/privacy/requests/:id/resolve", can("privacy.manage"), a(h.resolvePrivacyRequest));
router.post("/privacy/candidates/:candidateId/lift-restriction", can("privacy.manage"), a(h.liftRestriction));
router.get("/privacy/retention", can("privacy.manage"), a(h.retentionDue));
router.post("/privacy/retention/run", can("privacy.manage"), a(h.runRetention));

// Talent community: people who joined to hear about future roles (not hiring partners; every view is logged)
router.get("/talent", can("applications.manage"), a(h.listTalent));
router.get("/talent/:candidateId/cv-link", can("applications.manage"), a(h.talentCvLink));

// Saved views, audit log, settings
router.get("/views", staff, a(h.listViews));
router.post("/views", staff, a(h.saveView));
router.delete("/views/:id", staff, a(h.deleteView));
router.get("/audit", can("audit.view"), a(h.listAudit));
router.post("/audit/export", can("audit.view"), a(h.exportAudit));
router.get("/settings", staff, a(h.getSettings));
router.put("/settings", can("settings.manage"), a(h.saveSettings));

module.exports = router;
