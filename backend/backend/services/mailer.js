/**
 * Outgoing email. Providers:
 *  - smtp: the platform mailbox (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS; GoDaddy Professional
 *    Email = smtpout.secureserver.net:465). Sent through services/mail, inside the mailbox's daily
 *    limit, which keeps the last MAIL_SYSTEM_RESERVE messages of 24 hours for this kind of mail.
 *  - brevo: Brevo's HTTP API (EMAIL_API_KEY, EMAIL_FROM).
 *  - console: local development only, prints messages to the server log; refused in production.
 * Email is optional: when it is not configured, features that need it report `EMAIL_UNAVAILABLE`
 * instead of pretending a message was sent.
 */
const Mail = require("./mail");

const provider = () => String(process.env.EMAIL_PROVIDER || "").toLowerCase();

const isEmailConfigured = () => {
    if (provider() === "smtp") return Boolean(Mail.systemMailbox());
    if (provider() === "brevo") return Boolean(process.env.EMAIL_API_KEY && process.env.EMAIL_FROM);
    if (provider() === "console") return process.env.NODE_ENV !== "production";
    return false;
};

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/**
 * `bulk` is for mail many people get from one scheduled run, such as job alert emails: through the
 * platform mailbox it stops MAIL_SYSTEM_RESERVE short of the daily limit, like team mail, so it can
 * never use up what is kept for sign-in codes.
 */
const sendEmail = async ({ to, subject, text, html, purpose = "", bulk = false }) => {
    if (!isEmailConfigured()) {
        const error = new Error("Email is not configured");
        error.code = "EMAIL_UNAVAILABLE";
        throw error;
    }
    if (provider() === "smtp") {
        await Mail.send(Mail.systemMailbox(), {
            kind: bulk ? "team" : "system", purpose, to: [String(to).trim().toLowerCase()], subject, text,
            html: html || `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`
        });
        return;
    }
    if (provider() === "console") {
        console.info(`[email:console] to=${to} subject="${subject}"\n${text}`);
        return;
    }
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { accept: "application/json", "api-key": process.env.EMAIL_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({
            sender: { name: process.env.EMAIL_FROM_NAME || "Sambandh", email: process.env.EMAIL_FROM },
            to: [{ email: to }],
            subject,
            textContent: text,
            htmlContent: html || `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`
        }),
        signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
        // Never log the address, body or provider response.
        console.error("Email provider failed: status=%s", response.status);
        const error = new Error("Email could not be sent");
        error.code = "EMAIL_SEND_FAILED";
        throw error;
    }
};

const PURPOSE_TEXT = {
    signup: "confirm your email address",
    login: "sign in",
    reset: "reset your password",
    change_email: "confirm your new email address",
    delete_account: "confirm that you want to delete your account",
    work_email: "confirm your work email address",
    careers_verify: "confirm the email address of your careers account",
    careers_login: "sign in to your careers account",
    careers_reset: "reset the password of your careers account"
};

/**
 * A 6-digit code, and for some purposes (otpService LINK_PURPOSES) a link that does the same and works
 * for 24 hours, once.
 */
const sendOtpEmail = (to, code, purpose = "signup", { link = null } = {}) => {
    const action = PURPOSE_TEXT[purpose] || "continue";
    const linkText = link ? `\n\nOr open this link to ${action}. It works once, for 24 hours:\n${link}` : "";
    const linkHtml = link
        ? `<p>Or <a href="${escapeHtml(link)}">open this link to ${escapeHtml(action)}</a>. It works once, for 24 hours.</p>`
        : "";
    return sendEmail({
        to,
        purpose: `code:${purpose}`,
        subject: "Your Sambandh verification code",
        text: `Use ${code} to ${action} on Sambandh. The code expires in 10 minutes.${linkText}\n\nIf you did not ask for this, you can ignore this email.`,
        html: `<p>Use this code to ${escapeHtml(action)} on Sambandh:</p><h2 style="letter-spacing:4px">${code}</h2><p>The code expires in 10 minutes.</p>${linkHtml}<p>If you did not ask for this, you can ignore this email.</p>`
    });
};

const sendFamilyInviteEmail = (to, { inviterName, relationship, link, message }) => sendEmail({
    to,
    purpose: "family_invite",
    subject: `${inviterName} invited you to Sambandh`,
    text: `${inviterName} has invited you, as their ${relationship.toLowerCase()}, to view selected parts of their Sambandh profile.\n\n${message ? `Their note: "${message}"\n\n` : ""}Open the invitation: ${link}\n\nYou can accept or decline on that page.`
});

module.exports = { isEmailConfigured, sendEmail, sendOtpEmail, sendFamilyInviteEmail };
