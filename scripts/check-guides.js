#!/usr/bin/env node
/**
 * Checks guide files written with the code before they are added to backend/backend/data/guides/index.js.
 *
 *   node scripts/check-guides.js                         every guide already listed in index.js
 *   node scripts/check-guides.js data/guides/new-file.js  a new file, against every listed guide
 *
 * Runs the same quality checks as publishing (services/discovery/quality.js) and the code's own rules
 * (unique addresses, known sections, topic keys that exist in the knowledge base, sources with a title and
 * an https address). Prints each page's blocking problems and warnings; exits 1 if any page is blocked.
 * No database and no network: whether each source really says what the page claims is the writer's check.
 */
const path = require("path");
const B = path.join(__dirname, "../backend/backend");
const Quality = require(path.join(B, "services/discovery/quality"));
const { HUBS, entities } = require(path.join(B, "data/kb/taxonomy"));

const listed = require(path.join(B, "data/guides"));
const extraFiles = process.argv.slice(2).map((f) => path.resolve(B, f.replace(/^backend\/backend\//, "")));
const extra = extraFiles.flatMap((f) => require(f));
const all = [...listed, ...extra.filter((p) => !listed.includes(p))];
const targets = extra.length ? extra : listed;

// The same list as services/discovery/pages.js KNOWN_PATHS (kept in step by test/global-discovery.test.js).
const KNOWN_PATHS = require(path.join(B, "services/discovery/pages")).KNOWN_PATHS;
const hubs = new Set(HUBS.map((h) => h.key));
const topicKeys = new Set(entities().map((e) => `t:${e.key}`));
const slugs = new Set(all.map((p) => p.slug));
const content = (p) => ({ kind: "guide", lang: "en", sensitivity: "none", intent: "informational", ...p });

let blocked = 0;
const seen = new Map();
for (const p of all) {
    const k = `${p.slug}:${p.lang || "en"}`;
    seen.set(k, (seen.get(k) || 0) + 1);
}
for (const p of targets) {
    const problems = [];
    const kind = p.kind || "guide";
    if (seen.get(`${p.slug}:${p.lang || "en"}`) > 1) problems.push("Another guide uses this address.");
    if (kind !== "policy" && !hubs.has(p.hub)) problems.push(`Unknown section "${p.hub}" (use one of: ${[...hubs].join(", ")}).`);
    if (kind !== "hub" && hubs.has(p.slug)) problems.push("The address is a section's address.");
    for (const t of p.topics || []) if (!topicKeys.has(t)) problems.push(`Unknown topic key ${t}.`);
    for (const r of p.related || []) if (!slugs.has(r)) problems.push(`Related guide /guides/${r} does not exist.`);
    if (!Quality.REVIEW_SENSITIVITIES.has(p.sensitivity || "none") && !["none", "tradition", "wellbeing"].includes(p.sensitivity || "none")) problems.push(`Unknown sensitivity ${p.sensitivity}.`);
    const others = all.filter((o) => o !== p).map(content);
    const q = Quality.check(content(p), { others, knownPaths: KNOWN_PATHS, guideSlugs: slugs });
    const bad = [...problems, ...q.blocking.map((b) => b.text)];
    if (bad.length) blocked += 1;
    const review = Quality.REVIEW_SENSITIVITIES.has(p.sensitivity || "none") ? "  (sensitive: waits for a recorded review)" : "";
    console.log(`${bad.length ? "BLOCKED" : "ok     "} ${p.slug}  ${q.metrics.words} words, ${q.metrics.sources} sources, nearest ${q.metrics.nearest.slug || "-"} ${Math.round(q.metrics.nearest.jaccard * 100)}%${review}`);
    for (const b of bad) console.log(`    blocking: ${b}`);
    for (const w of q.warnings) console.log(`    warning:  ${w.text}`);
}
console.log(`\n${targets.length - blocked}/${targets.length} pass the checks`);
process.exit(blocked ? 1 : 0);
