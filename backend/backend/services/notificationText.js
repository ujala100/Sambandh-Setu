/**
 * The words of every member notification: the bell in the app (controllers/notificationController.js)
 * and push notifications (services/push.js) use the same text, so they never disagree.
 *
 * TEXT[type](firstName, payload) gives { title, body, target }; `target` says which page opens.
 * pushMessage() shortens that for a phone's notification shade, never includes the text of a chat
 * message, and, when the member turned "Show names and details" off, says only what kind of update it
 * is ("You have a new message.").
 */
// Loaded when first used: these modules load others that send notifications.
const Matching = () => require("./matching");
const Journey = () => require("./journey");

/** " They suggested a walk." when a request suggested one of the recipient's activities. */
const suggested = (p) => (p.activity && Matching().activityPhrase(p.activity) ? ` They suggested ${Matching().activityPhrase(p.activity)}.` : "");

/**
 * The words for free access, which the Super admin sets to 1 to 3650 days (services/freeAccess.js): a
 * month only when it lasts 30 days, otherwise its days. Notifications from before the length was kept
 * carry none: those were 30 days.
 */
const freeWords = (days) => {
    const n = Number(days) || 30;
    if (n === 30) return { first: "first month", is: "is", name: "free month" };
    return { first: n === 1 ? "first day" : `first ${n} days`, is: n === 1 ? "is" : "are", name: "free access" };
};

/**
 * How many days a member's free access lasts, for freeWords: its own period (`{ startsAt, endsAt }`),
 * or the Super admin's length when there is none. A stopped countdown moves a period's end on, so a
 * free month that was on hold is still called a month.
 */
const freeAccessDays = (period, setDays) => {
    const set = Number(setDays) || 30;
    const own = period ? Math.ceil((Date.parse(period.endsAt) - Date.parse(period.startsAt)) / 86400000) : NaN;
    if (!Number.isFinite(own) || own < 1) return set;
    return set === 30 && own >= 30 ? 30 : own;
};

const TEXT = {
    // A request's mode decides the words: interest in Date, a friend request in Friends.
    request_received: (n, p) => (p.mode === "friends"
        ? { title: `${n} would like to be friends`, body: `View their profile and respond when you are ready.${suggested(p)}`, target: "requests" }
        : { title: `${n} is interested in you`, body: `View their profile and respond when you are ready.${suggested(p)}`, target: "requests" }),
    request_accepted: (n, p) => (p.mode === "friends"
        ? { title: `${n} accepted your friend request`, body: `You are connected as friends. Say hello when you are ready.${suggested(p)}`, target: "connection" }
        : { title: `${n} accepted your interest`, body: `You are now connected. Say hello when you are ready.${suggested(p)}`, target: "connection" }),
    // Starting the Setu journey together from a friends or casual connection.
    journey_invite: (n) => ({ title: `${n} suggested starting the Setu journey`, body: "Open your connection to answer.", target: "connection" }),
    journey_started: (n) => ({ title: `You and ${n} started the Setu journey`, body: "The Connect stage is open.", target: "journey" }),
    message: (n) => ({ title: `New message from ${n}`, body: "Open the chat to reply.", target: "chat" }),
    stage_completed: (n, p) => ({ title: `${n} completed the ${stageTitle(p.stage)} stage`, body: "Complete it too when you are ready to move on together.", target: "journey" }),
    stage_advanced: (n, p) => ({ title: `You both moved to ${stageTitle(p.stage)}`, body: "A new stage of your journey is open.", target: "journey" }),
    reflection_shared: (n) => ({ title: `${n} shared reflections with you`, body: "See the answers they chose to share.", target: "journey" }),
    connection_paused: (n) => ({ title: `${n} paused your connection`, body: "They are taking some time. There is no rush.", target: "connection" }),
    connection_resumed: (n) => ({ title: `${n} resumed your connection`, body: "You can continue your journey together.", target: "connection" }),
    family_accepted: (n, p) => ({ title: `Your ${String(p.relationship || "family member").toLowerCase()} accepted your invitation`, body: "They can now view the information you selected.", target: "family" }),
    family_declined: (n, p) => ({ title: `Your ${String(p.relationship || "family member").toLowerCase()} declined the invitation`, body: "You can invite them again later.", target: "family" }),
    report_reviewed: (n, p) => reportReviewed(p),
    // The Safety Centre (services/activity): never who, what or why, only that there is something to read there.
    safety_update: () => ({ title: "You have a private update in the Safety Centre.", body: "Open the Safety Centre to read it.", target: "safety_centre" }),
    // For the team members a Super admin chose (services/activity/cases.js): never which incident, who or why.
    safety_urgent: () => ({ title: "An urgent incident is waiting in Flags & cases", body: "Open the Team console to acknowledge it.", target: "admin_cases" }),
    // Free access (services/membership.js), named by its length (freeWords): `days` when it starts,
    // `introDays` when it is about to end.
    membership_intro: (n, p) => (p.paymentsOpen === false ? { title: "Your complimentary access has started", body: `It lasts ${Number(p.days) || 30} days. Nothing is charged, and you can ask for more time in Membership.`, target: "membership" } : {
        title: `Your ${freeWords(p.days).first} on Sambandh ${freeWords(p.days).is} free`,
        body: `${freeWords(p.days).name === "free month" ? `It lasts ${Number(p.days) || 30} days. ` : ""}After that, discovering people, sending interest and sending messages need a membership. Your chats, safety tools and account stay free.`,
        target: "membership"
    }),
    membership_ending: (n, p) => (p.paymentsOpen === false ? { title: "Your complimentary access ends soon", body: "After it ends, some features have limits. Nothing is charged, and you can ask for more time in Membership. Your chats, safety tools and account stay as they are.", target: "membership" } : { title: p.intro ? `Your ${freeWords(p.introDays).name} ends soon` : "Your membership ends soon", body: "After it ends, discovering people, sending interest and sending messages need a membership. Your chats, safety tools and account stay free.", target: "membership" }),
    support_reply: (n, p) => ({ title: `Support update on ${p.reference || "your request"}`, body: p.reply || "Your support request has been resolved.", target: "support" }),
    // Only identity verification shows a badge to other members.
    verification_update: (n, p) => ({ title: p.status === "verified" ? "Your verification is complete" : "Your verification needs attention", body: p.status !== "verified" ? "Open Verification to see what to do next." : p.type === "identity" || !p.type ? "A person from our team checked your document. A verified badge now shows on your profile." : "A person from our team checked the document you sent.", target: "verification" }),
    moderation_action: (n, p) => moderationText(p),
    appeal_decided: (n, p) => appealText(p),
    // Pen names come from the payload: Pen never shows the account name behind a pen name.
    pen_follow: (n, p) => ({ title: `${penName(p)} followed you on Pen`, body: "They will see your publications in their Pen feed. Following never opens chat.", target: "pen_author" }),
    pen_appreciation: (n, p) => ({ title: Number(p.count) > 1 ? `${p.count} people appreciated ${quoted(p.title, "your publication")}` : `Someone appreciated ${quoted(p.title, "your publication")}`, body: "Pen shows you a count, never names.", target: "pen_publication" }),
    pen_response: (n, p) => ({ title: `${penName(p)} responded to ${quoted(p.title, "your publication")}`, body: "Open it on Pen to read and reply.", target: "pen_publication" }),
    pen_reply: (n, p) => ({ title: `${penName(p)} replied to your response`, body: p.title ? `On ${quoted(p.title, "")}.` : "Open it on Pen to read it.", target: "pen_publication" }),
    pen_connection_request: (n, p) => ({ title: `${penName(p)} would like to connect on Pen`, body: "Connected members can share work with each other. A Pen connection does not open chat.", target: "pen_connections" }),
    pen_connection_accepted: (n, p) => ({ title: `${penName(p)} accepted your Pen connection`, body: "You can now share work with each other on Pen.", target: "pen_author" }),
    pen_invite: (n, p) => ({ title: `${penName(p)} invited you to co-author ${quoted(p.title, "a publication")}`, body: "Accept or decline in Pen > Invitations.", target: "pen_invitations" }),
    // Personalised matchmaking (services/matchmaking): never names a community, a band or the other person.
    matchmaking_update: (n, p) => matchmakingText(p),
    // Events & Competitions in Pen (services/utsav): only about the member's own participation; never a score.
    utsav_update: (n, p) => utsavText(p)
};

const utsavText = (p) => {
    const t = quoted(p.title, "an event");
    const who = p.name ? String(p.name).slice(0, 60) : p.handle ? `@${String(p.handle).slice(0, 40)}` : "A Pen writer";
    switch (p.kind) {
        case "partner_invite": return { title: `${who} asked you to take part together in ${t}`, body: "Open Events & Competitions in Pen to accept or decline. Nothing is entered in your name until you accept.", target: "pen_events" };
        case "partner_accepted": return { title: `You are registered together for ${t}`, body: "Your partner accepted. Open the event when you are ready to send your entry.", target: "pen_events" };
        case "partner_declined": return { title: `Your partner declined ${t}`, body: "The registration was not completed. You can still take part on your own if the event allows it.", target: "pen_events" };
        case "results": return { title: `Results for ${t}`, body: "Open the event to see the recognised entries and how yours did. Scores are never shown.", target: "pen_events" };
        case "appeal": return { title: "Your appeal was answered", body: "Open Events & Competitions in Pen to read the answer.", target: "pen_events" };
        case "entry_cleared": return { title: "Your entry goes on to the reviewers", body: "A person from the team read it and accepted it.", target: "pen_events" };
        case "entry_excluded": return { title: "Your entry could not be accepted", body: "A person from the team read it. Open Events & Competitions in Pen for more.", target: "pen_events" };
        case "institution": return { title: p.status === "verified" ? "Your institution was verified" : "Your institution application was decided", body: "Open Events & Competitions in Pen to see the decision.", target: "pen_events" };
        case "hosting": return p.status === "approved"
            ? { title: "Your application to host was approved", body: "A draft event is ready for you to adapt. Nothing is public until the team approves it.", target: "pen_events" }
            : { title: "Your application to host was decided", body: "Open Events & Competitions in Pen to see the decision.", target: "pen_events" };
        case "reviews_assigned": return { title: `Entries to review for ${t}`, body: "Declare any conflict first, then score each entry against the rubric.", target: "pen_event_reviews" };
        case "postponed": return { title: `${t} is postponed`, body: "Your registration and entries are kept. Open the event to read why.", target: "pen_events" };
        case "cancelled": return { title: `${t} is cancelled`, body: "Open the event to read why. Your writing stays yours.", target: "pen_events" };
        case "resumed": return { title: `${t} is open again`, body: "Your registration and entries are kept.", target: "pen_events" };
        case "rules_changed": return { title: `The rules of ${t} changed`, body: "Read them and accept them before you send an entry, or withdraw if you prefer.", target: "pen_events" };
        default: return { title: "An update about Events & Competitions", body: "Open Events & Competitions in Pen to see it.", target: "pen_events" };
    }
};

const matchmakingText = (p) => {
    switch (p.what) {
        case "credential": return { title: "Your verification was decided", body: "Open Personalised matchmaking to read the decision.", target: "matchmaking" };
        case "needs_info": return { title: "A reviewer asked for more information", body: "Open Personalised matchmaking to see what is needed.", target: "matchmaking" };
        case "introduction": return { title: "A relationship manager suggested an introduction", body: "Open Personalised matchmaking to see it and answer when you are ready.", target: "matchmaking" };
        case "introduction_connected": return { title: "You both accepted an introduction", body: "You are now connected. Say hello when you are ready.", target: "connection" };
        case "appeal": return { title: "Your request for a review was answered", body: "Open Personalised matchmaking to read the answer.", target: "matchmaking" };
        case "complimentary": return { title: "You have complimentary access", body: "Open Personalised matchmaking to see it. Nothing is charged.", target: "matchmaking" };
        case "private_request": return { title: "The team answered your request", body: "Open Personalised matchmaking to read the answer.", target: "matchmaking" };
        default: return { title: "An update about personalised matchmaking", body: "Open Personalised matchmaking to see it.", target: "matchmaking" };
    }
};

const penName = (p) => (p.penName ? String(p.penName) : "A member");
const quoted = (title, fallback) => (title ? `“${String(title).slice(0, 80)}”` : fallback);

/** The reporter learns whether action was taken, never what it was. */
const reportReviewed = (p) => {
    if (p.result === "action_taken") return { title: "We reviewed your report", body: "We reviewed your report and took action under our Community Guidelines. Thank you for telling us.", target: "safety" };
    if (p.result === "no_violation") return { title: "We reviewed your report", body: "We reviewed your report and didn't find a violation of our Community Guidelines. You can still block this person at any time.", target: "safety" };
    return { title: "Your report has been reviewed", body: "Thank you for helping keep Sambandh safe.", target: "safety" };
};

const REVIEW_HINT = "If you think this is a mistake, you can ask for a review.";
const moderationText = (p) => {
    const rule = p.guidelineTitle ? `${p.guidelineTitle}: ${p.guidelineText || ""} ` : "";
    if (p.action === "warning") return { title: `Warning: ${p.guidelineTitle || "Community Guidelines"}`, body: `${p.guidelineText || "Please follow our Community Guidelines."} Breaking the guidelines again can lead to suspension. ${REVIEW_HINT}`, target: "appeal" };
    // Removed from Casual by the team (services/matching.js endCasual); the rest of the account is unchanged.
    if (p.action === "casual_restricted") return { title: "You can no longer use Casual", body: `It broke our Community Guidelines. ${rule}You can still use Date and Friends. ${REVIEW_HINT}`, target: "appeal" };
    const removed = Array.isArray(p.removed) ? p.removed : [];
    if (p.pending) return { title: "Your new photo wasn't approved", body: `It doesn't follow our Community Guidelines. ${rule}Your profile is otherwise unchanged, and you can upload a different photo. ${REVIEW_HINT}`, target: "appeal" };
    const what = removed.includes("pen_publication") ? `your Pen publication${p.title ? ` ${quoted(p.title, "")}` : ""}` : removed.includes("pen_response") ? "your response on Pen"
        : removed.includes("photo") && removed.includes("bio") ? "your profile photo and introduction" : removed.includes("bio") ? "your profile introduction" : "your profile photo";
    return { title: `We removed ${what}`, body: `It broke our Community Guidelines. ${rule}${REVIEW_HINT}`, target: "appeal" };
};

const appealText = (p) => {
    const reply = p.reply ? ` ${p.reply}` : "";
    if (p.decision === "overturned") {
        if (p.type === "suspension") return { title: "Your account has been restored", body: `We reviewed your request and lifted the suspension.${reply}`, target: "appeal" };
        if (p.type === "warning") return { title: "We removed the warning", body: `We reviewed your request and removed the warning from your account.${reply}`, target: "appeal" };
        if (p.type === "casual_restricted") return { title: "You can use Casual again", body: `We reviewed your request and lifted the restriction. You can choose Casual again in Settings > Matching.${reply}`, target: "appeal" };
        const back = !p.restored ? "" : p.restoredWhat === "pen_publication" ? " Your publication is back on Pen." : p.restoredWhat === "pen_response" ? " Your response is back on Pen." : " Your photo is back on your profile.";
        return { title: "We reversed our decision", body: `We reviewed your request and reversed the removal.${back}${reply}`, target: "appeal" };
    }
    return { title: "We reviewed your request", body: `We reviewed your request and the decision stays in place.${reply}`, target: "appeal" };
};
const stageTitle = (key) => Journey().STAGES.find((s) => s.key === key)?.title || "next";

/**
 * Push kinds: what Settings > Notifications > Push lets a member choose (settings
 * notifications.pushKinds). Every notification type belongs to one kind.
 */
const PUSH_KINDS = Object.freeze(["messages", "requests", "journey", "family", "safety", "membership", "pen"]);
const PUSH_KIND = {
    message: "messages",
    request_received: "requests",
    request_accepted: "requests",
    stage_completed: "journey",
    stage_advanced: "journey",
    reflection_shared: "journey",
    connection_paused: "journey",
    connection_resumed: "journey",
    journey_invite: "journey",
    journey_started: "journey",
    family_accepted: "family",
    family_declined: "family",
    verification_update: "safety",
    report_received: "safety",
    report_reviewed: "safety",
    safety_update: "safety",
    safety_urgent: "safety",
    support_reply: "safety",
    moderation_action: "safety",
    appeal_decided: "safety",
    membership_intro: "membership",
    membership_ending: "membership",
    matchmaking_update: "membership",
    pen_follow: "pen",
    pen_appreciation: "pen",
    pen_response: "pen",
    pen_reply: "pen",
    pen_connection_request: "pen",
    pen_connection_accepted: "pen",
    pen_invite: "pen",
    utsav_update: "pen"
};
const pushKind = (type) => PUSH_KIND[type] || null;

/** With "Show names and details" off: the kind of update only. */
const PRIVATE_BODY = {
    messages: "You have a new message.",
    requests: "You have a new request.",
    journey: "There is an update on your journey.",
    family: "There is an update about family access.",
    safety: "There is an update about your account.",
    membership: "There is an update about your membership.",
    pen: "There is new activity on Pen."
};

/**
 * Shorter words on a lock screen for decisions about the member's own account: the full text
 * (the guideline, the reviewer's reply) is read in the app.
 */
const PUSH_OVERRIDE = {
    moderation_action: () => ({ title: "An update about your account", body: "Open Sambandh to read it." }),
    appeal_decided: () => ({ title: "We reviewed your request", body: "Open Sambandh to read the decision." }),
    safety_update: () => ({ title: "You have a private update in the Safety Centre.", body: "Open Sambandh to read it." }),
    safety_urgent: () => ({ title: "An urgent incident is waiting", body: "Open the Team console to acknowledge it." }),
    // Discreet on a lock screen: nothing about verification, communities or introductions.
    matchmaking_update: () => ({ title: "An update for you on Sambandh", body: "Open Sambandh to see it." }),
    support_reply: (p) => ({ title: `Support replied${p.reference ? ` about ${p.reference}` : ""}`, body: "Open Sambandh to read the reply." }),
    membership_intro: (p) => (p.paymentsOpen === false ? { title: "Your complimentary access has started", body: `It lasts ${Number(p.days) || 30} days. Nothing is charged.` } : {
        title: `Your ${freeWords(p.days).first} on Sambandh ${freeWords(p.days).is} free`,
        body: freeWords(p.days).name === "free month" ? `It lasts ${Number(p.days) || 30} days.` : "After that, discovering people, sending interest and sending messages need a membership."
    }),
    membership_ending: (p) => (p.paymentsOpen === false ? { title: "Your complimentary access ends soon", body: "Nothing is charged. You can ask for more time in Membership." } : { title: p.intro ? `Your ${freeWords(p.introDays).name} ends soon` : "Your membership ends soon", body: "Your chats, safety tools and account stay free." })
};

/** The page a notification opens, as an address in the app. Only fixed paths and ids. */
const enc = (v) => encodeURIComponent(String(v));
const PATHS = {
    requests: () => "/connections/requests",
    chat: ({ refId }) => (refId ? `/chats/${enc(refId)}` : "/chats"),
    journey: ({ refId }) => (refId ? `/journey/${enc(refId)}` : "/connections"),
    connection: ({ refId }) => (refId ? `/journey/${enc(refId)}` : "/connections"),
    family: () => "/settings/family",
    verification: () => "/settings/verification",
    appeal: ({ type, refId }) => (type === "moderation_action" && refId ? `/settings/privacy/reviews?actionId=${enc(refId)}` : "/settings/privacy/reviews"),
    safety: () => "/settings/privacy/report",
    safety_centre: () => "/settings/privacy/safety-centre",
    admin_cases: () => "/admin/cases",
    membership: () => "/settings/membership",
    matchmaking: () => "/settings/matchmaking",
    pen_author: ({ refId, payload }) => (payload.handle || refId ? `/pen/@${enc(payload.handle || refId)}` : "/pen"),
    pen_publication: ({ refId }) => (refId ? `/pen/p/${enc(refId)}` : "/pen"),
    pen_connections: () => "/pen/people/connections",
    pen_invitations: () => "/pen/invitations",
    pen_events: ({ payload }) => (payload.instanceId ? `/pen/events/${enc(payload.instanceId)}` : "/pen/events"),
    pen_event_reviews: () => "/pen/events/reviews"
};
const pathFor = (target, ctx) => (PATHS[target] ? PATHS[target]({ ...ctx, payload: ctx.payload || {} }) : "/notifications");

const clip = (s, n) => {
    const t = String(s || "").replace(/\s+/g, " ").trim();
    return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/**
 * What a push notification says and opens. `name` is the other member's first name (or "Someone").
 * Returns null for a type that has no words (it is then not sent).
 * @returns {{ title: string, body: string, url: string, tag: string, kind: string } | null}
 */
const pushMessage = ({ type, name = "Someone", payload = {}, refId = null, preview = true }) => {
    const kind = pushKind(type);
    const words = TEXT[type];
    if (!kind || !words) return null;
    const base = words(name, payload);
    const url = pathFor(base.target, { type, refId, payload });
    // One notification per chat, request or connection event: a newer one replaces it on the device.
    const tag = clip(`${type === "message" ? "chat" : type}:${refId || ""}`, 64);
    if (!preview) return { title: "Sambandh", body: PRIVATE_BODY[kind], url, tag, kind };
    const short = PUSH_OVERRIDE[type] ? PUSH_OVERRIDE[type](payload) : base;
    return { title: clip(short.title, 90), body: clip(short.body, 160), url, tag, kind };
};

module.exports = { TEXT, PUSH_KINDS, pushKind, pushMessage, pathFor, freeWords, freeAccessDays };
