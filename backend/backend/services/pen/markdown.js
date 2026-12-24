/**
 * Markdown for Pen publications: one parser configuration for the server (public pages, RSS, plain
 * text for summaries and search) and the same rules in the app (frontend/src/pen/markdown.tsx).
 *
 * - Raw HTML is never rendered (html: false): text that looks like a tag is shown as text.
 * - Single line breaks are kept (breaks: true), because poetry, shayari and ghazals depend on them.
 * - Links: only http, https and mailto; rendered with rel="nofollow ugc noopener".
 * - Images are switched off until Pen has its own media storage: hot-linking images from other
 *   sites would tell those sites who is reading.
 * - Tables, fenced code, footnotes and strikethrough are supported. Mathematics is written as TeX
 *   and shown as written (there is no maths renderer yet).
 */
const MarkdownIt = require("markdown-it");
const footnote = require("markdown-it-footnote");

const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false });
md.use(footnote);
md.disable("image");
md.validateLink = (url) => SAFE_LINK.test(String(url || "").trim());

const defaultLinkOpen = md.renderer.rules.link_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    tokens[idx].attrSet("rel", "nofollow ugc noopener");
    return defaultLinkOpen(tokens, idx, options, env, self);
};

/** HTML for a public page. Safe to insert: markdown-it escapes all text and drops raw HTML. */
const toHtml = (body) => md.render(String(body || ""));

/** Plain text (for summaries, length checks, RSS descriptions and meta tags). */
const toText = (body) => {
    const out = [];
    const walk = (tokens) => {
        for (const t of tokens) {
            if (t.type === "inline" && t.children) walk(t.children);
            else if (t.type === "text" || t.type === "code_inline") out.push(t.content);
            else if (t.type === "softbreak" || t.type === "hardbreak") out.push("\n");
            else if (t.type === "fence" || t.type === "code_block") out.push(t.content);
            else if (t.type === "paragraph_close" || t.type === "heading_close" || t.type === "list_item_close" || t.type === "tr_close") out.push("\n");
            else if (t.type === "th_close" || t.type === "td_close") out.push(" ");
        }
    };
    walk(md.parse(String(body || ""), {}));
    return out.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
};

/** First `max` characters of the text, cut at a word boundary. */
const excerpt = (text, max = 240) => {
    const flat = String(text || "").replace(/\s+/g, " ").trim();
    if (flat.length <= max) return flat;
    const cut = flat.slice(0, max);
    const space = cut.lastIndexOf(" ");
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
};

/** URL part after the id: letters and digits of any script, joined by hyphens. */
const slugify = (title, fallback = "") => {
    const s = String(title || "").normalize("NFKC").toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
    return s || fallback;
};

module.exports = { toHtml, toText, excerpt, slugify };
