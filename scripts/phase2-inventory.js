// Checks docs/phase-2/INVENTORY.json, the Phase 2 requirement tracker, against the repository.
// usage: node scripts/phase2-inventory.js            check only; exits 1 if anything is wrong
//        node scripts/phase2-inventory.js --write    also rewrites each entry's links and the counts
//
// Each entry's text (exists and evidence) names the code behind it. This script finds those names,
// resolves them against `git ls-files` (a bare name such as services/entitlements.js or Safety.tsx
// counts only when exactly one tracked file matches), and keeps them as the entry's files, schema,
// tests, APIs and commits. A link says where to look; it does not say the requirement is met.
// Checked: every linked file and test is tracked, every commit exists, ids are unique, statuses are
// known, counts match, STATUS.md has the same number of rows, and the ten files of section 27 exist.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'docs', 'phase-2');
const FILE = path.join(DIR, 'INVENTORY.json');
const write = process.argv.includes('--write');
const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const tracked = git(['ls-files']).split('\n').filter(Boolean);
const trackedSet = new Set(tracked);
const byBase = new Map();
for (const f of tracked) {
    const b = path.posix.basename(f);
    byBase.set(b, [...(byBase.get(b) || []), f]);
}
const BACKEND = 'backend/backend/';
const FULL = /\b(?:backend\/backend|frontend|docs|api|setu_ai|scripts)\/[\w./-]+\.\w+/g;
const PARTIAL = /\b(?:services|controllers|routes|middleware|db|data|eval|utils|test|config|screens|components|content|navigation|src)\/[\w./-]+\.\w+/g;
const BARE = /\b[\w-]+\.(?:js|cjs|mjs|ts|tsx|py|json|md|sql)\b/g;
const API = /\b(GET|POST|PATCH|PUT|DELETE)\s+(\/[\w/:.{}-]*)/g;
const HEX = /\b[0-9a-f]{7,40}\b/g;

function resolve(name) {
    const n = name.replace(/^\.\//, '');
    if (trackedSet.has(n)) return n;
    if (trackedSet.has(BACKEND + n)) return BACKEND + n;
    const tail = tracked.filter((f) => f.endsWith('/' + n));
    if (tail.length === 1) return tail[0];
    if (!n.includes('/')) {
        const same = byBase.get(n) || [];
        if (same.length === 1) return same[0];
    }
    return null;
}

const commitCache = new Map();
function isCommit(sha) {
    if (!commitCache.has(sha)) {
        let ok = false;
        try { git(['rev-parse', '--verify', '--quiet', `${sha}^{commit}`]); ok = true; } catch { ok = false; }
        commitCache.set(sha, ok);
    }
    return commitCache.get(sha);
}

function links(entry) {
    const evidence = (entry.evidence || []).join(' \n ');
    const text = `${entry.exists || ''} \n ${evidence}`;
    const found = new Set();
    for (const re of [FULL, PARTIAL, BARE]) for (const m of text.matchAll(re)) {
        const f = resolve(m[0]);
        if (f) found.add(f);
    }
    const all = [...found].sort();
    const out = {
        files: all.filter((f) => !/\.test\.js$/.test(f) && !/^backend\/backend\/db\/(\w+Schema|index)\.js$/.test(f)),
        schema: all.filter((f) => /^backend\/backend\/db\/(\w+Schema|index)\.js$/.test(f)).map((f) => f.slice(BACKEND.length)),
        tests: all.filter((f) => /\.test\.js$/.test(f)).map((f) => f.startsWith(BACKEND) ? f.slice(BACKEND.length) : f),
        apis: [...new Set([...text.matchAll(API)].map((m) => `${m[1]} ${m[2]}`))],
        commits: [...new Set([...text.matchAll(HEX)].map((m) => m[0]).filter((c) => /[a-f]/.test(c) && /\d/.test(c) && isCommit(c)))],
    };
    return out;
}

const inv = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const problems = [];
const seen = new Set();
const known = new Set(inv.statusValues || []);
const counts = {};
let noFiles = 0;
for (const r of inv.requirements) {
    if (seen.has(r.id)) problems.push(`duplicate id ${r.id}`);
    seen.add(r.id);
    if (!known.has(r.status)) problems.push(`${r.id}: unknown status "${r.status}"`);
    counts[r.status] = (counts[r.status] || 0) + 1;
    if (['live', 'live, switched off', 'in this release'].includes(r.status) && !r.exists) problems.push(`${r.id}: ${r.status} but nothing under exists`);
    const l = links(r);
    if (write) Object.assign(r, l);
    for (const f of r.files || []) if (!trackedSet.has(f)) problems.push(`${r.id}: file not tracked: ${f}`);
    for (const f of r.schema || []) if (!trackedSet.has(BACKEND + f)) problems.push(`${r.id}: schema not tracked: ${f}`);
    for (const f of r.tests || []) if (!trackedSet.has(BACKEND + f) && !trackedSet.has(f)) problems.push(`${r.id}: test not tracked: ${f}`);
    for (const c of r.commits || []) if (!isCommit(c)) problems.push(`${r.id}: no such commit ${c}`);
    if (!(r.files || []).length && !(r.tests || []).length) noFiles++;
}
for (const [k, v] of Object.entries(inv.counts || {})) if ((counts[k] || 0) !== v && !write) problems.push(`counts: ${k} is ${v} in the file, ${counts[k] || 0} counted`);
if (write) inv.counts = counts;

const statusPath = path.join(DIR, 'STATUS.md');
if (fs.existsSync(statusPath)) {
    const rowsInStatus = fs.readFileSync(statusPath, 'utf8').split('\n').filter((l) => /^- \*\*/.test(l)).length;
    if (rowsInStatus !== inv.requirements.length) problems.push(`STATUS.md has ${rowsInStatus} rows, INVENTORY.json ${inv.requirements.length}`);
}
for (const f of ['STATUS.md', 'INVENTORY.json', 'RESEARCH.md', 'ARCHITECTURE.md', 'ALGORITHMS.md', 'EVENTS.md', 'PRIVACY.md', 'TESTS.md', 'DEPLOYMENTS.md', 'REMAINING.md'])
    if (!fs.existsSync(path.join(DIR, f))) problems.push(`docs/phase-2/${f} is missing`);

if (write) fs.writeFileSync(FILE, JSON.stringify(inv, null, 2) + '\n');
console.log(`${inv.requirements.length} requirements; ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}; ${noFiles} link no file or test`);
for (const p of problems) console.log('PROBLEM ' + p);
process.exit(problems.length ? 1 : 0);
