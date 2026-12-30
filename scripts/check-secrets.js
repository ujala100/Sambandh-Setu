#!/usr/bin/env node
/**
 * Looks for credentials in the files git tracks, before they reach GitHub.
 *
 *   node scripts/check-secrets.js            every tracked file
 *   node scripts/check-secrets.js --staged   the files staged for the next commit (the pre-commit hook)
 *
 * It finds private keys, signed tokens (JWTs), provider keys in their published formats (GitHub, AWS,
 * Google, Slack, Stripe, Razorpay, Supabase, OpenAI-style), database addresses with a password in them,
 * values that look random assigned to a name such as password, secret, token or key, and environment files.
 * It prints the file, the line and the kind of finding, never the value. It exits with 1 when it finds
 * anything.
 *
 * Tests make their keys, certificates and tokens when they run (see backend/backend/test/helpers.js and
 * test/tls-chain.test.js), so nothing secret-shaped needs to be committed. A line that holds a public value
 * which only looks like a secret can carry the marker `secret-check: allow` with the reason after it.
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const ALLOW = /secret-check:\s*allow/i;
const MAX_BYTES = 16 * 1024 * 1024;
const BINARY = /\.(png|jpe?g|gif|webp|ico|avif|bmp|pdf|zip|gz|tgz|woff2?|ttf|otf|eot|mp[34]|wav|ogg|webm|mov|der|p12|pfx|jks|keystore|sqlite|db|pyc|wasm)$/i;

/** Text that stands in for a value: never a credential. */
const PLACEHOLDER = /(example|placeholder|marker|replace|change[-_]?me|your[-_ ]|dummy|redacted|xxxx|\*\*\*\*|\.\.\.|…|<[^>]*>|\$\{|\$\(|\$env:|%[A-Z_]+%|process\.env|os\.environ|getenv|import\.meta|\{\{)/i;
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1|host\.docker\.internal|db|postgres|pg|.*example.*)$/i;

/** Bits of information per character: random keys are near 4 and over, words and identifiers lower. */
const entropy = (s) => {
    const counts = new Map();
    for (const ch of s) counts.set(ch, (counts.get(ch) || 0) + 1);
    let h = 0;
    for (const n of counts.values()) { const p = n / s.length; h -= p * Math.log2(p); }
    return h;
};
const classes = (s) => [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(s)).length;
/** A value that looks generated rather than written: long, varied and not an identifier or a path. */
const looksRandom = (v) => v.length >= 16 && entropy(v) >= 3.6 && classes(v) >= 2
    && !PLACEHOLDER.test(v) && !/^[a-z]+([._/-][a-z]+)+$/i.test(v) && !/^(https?:)?\/\//i.test(v) && !/^[A-Z0-9_]+$/.test(v)
    && !/\\/.test(v) && !/^[~.]?\//.test(v);

const SECRET_NAME = "(?:password|passwd|passphrase|pass(?![a-z])|secret|token|api[_-]?key|apikey|private[_-]?key|access[_-]?key|auth[_-]?key|client[_-]?secret|signing[_-]?key|encryption[_-]?key|hmac[_-]?key|smtp[_-]?pass|service[_-]?role)"; // secret-check: allow (the names this check looks for)

const RULES = [
    { id: "private-key", what: "a private key", re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g },
    { id: "jwt", what: "a signed token (JWT)", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
    { id: "aws-key", what: "an AWS access key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
    { id: "github-token", what: "a GitHub token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/g },
    { id: "slack-token", what: "a Slack token", re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/g },
    { id: "google-key", what: "a Google API key or OAuth secret", re: /\b(?:AIza[0-9A-Za-z_-]{35}|GOCSPX-[A-Za-z0-9_-]{20,})/g },
    { id: "stripe-key", what: "a Stripe live key", re: /\b[rs]k_live_[0-9A-Za-z]{16,}\b/g },
    { id: "razorpay-key", what: "a Razorpay live key", re: /\brzp_live_[0-9A-Za-z]{14,}\b/g },
    { id: "supabase-secret", what: "a Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{16,}/g, check: (m) => !PLACEHOLDER.test(m[0]) },
    { id: "provider-key", what: "an OpenAI- or Anthropic-style key", re: /\bsk-(?:proj-|ant-(?:api\d+-)?)?[A-Za-z0-9_-]{32,}/g, check: (m) => looksRandom(m[0]) },
    { id: "sendgrid-key", what: "a SendGrid key", re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g },
    {
        id: "database-url", what: "a database address with a password in it",
        re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^\s:@/'"`]+:([^\s@/'"`]+)@([^\s/:'"`?]+)/g,
        check: (m) => m[1].length >= 8 && !PLACEHOLDER.test(m[1]) && !LOCAL_HOST.test(m[2])
    },
    {
        id: "assigned-secret", what: "a random-looking value given to a secret's name",
        re: new RegExp(`(["']?)([A-Za-z0-9_.-]*${SECRET_NAME}[A-Za-z0-9_.-]*)\\1[ \\t]*(?:=|:|=>)[ \\t]*(["'\`])([^"'\`\\s]{16,})\\3`, "gi"),
        check: (m) => looksRandom(m[4])
    },
    {
        id: "env-assignment", what: "a random-looking value given to a secret's name",
        re: new RegExp(`^[ \\t]*(?:export[ \\t]+|set[ \\t]+|\\$env:)?((?=[A-Za-z])[A-Za-z0-9_]*${SECRET_NAME}[A-Za-z0-9_]*)[ \\t]*=[ \\t]*["']?([^\\s"'#]{16,})`, "gim"),
        // Settings files, shell scripts and documents; in code an unquoted value is an expression, not a value.
        files: (rel) => !/\.(m?[jt]sx?|cjs|py|java|go|rb|php|cs|kt|swift)$/i.test(rel),
        check: (m) => looksRandom(m[2]) && !/[()[\]{},;]/.test(m[2])
    }
];

/** Files that must never be tracked: environment files (the example files are fine). */
const forbiddenFile = (rel) => {
    const base = path.posix.basename(rel);
    if (/^\.env(\..+)?$/i.test(base) && !/\.(example|sample|template)$/i.test(base)) return "an environment file";
    if (/\.(p12|pfx|jks|keystore)$/i.test(base)) return "a key store";
    return null;
};

const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "buffer", maxBuffer: 256 * 1024 * 1024 });
const hasGit = () => { try { git(["rev-parse", "--is-inside-work-tree"]); return true; } catch { return false; } };

/** The files to look at, as [relative path, () => Buffer] pairs. */
const filesToScan = (staged) => {
    if (staged) {
        const names = git(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]).toString("utf8").split("\0").filter(Boolean);
        return names.map((rel) => [rel, () => git(["show", `:${rel}`])]);
    }
    if (hasGit()) {
        const names = git(["ls-files", "-z"]).toString("utf8").split("\0").filter(Boolean);
        return names.map((rel) => [rel, () => fs.readFileSync(path.join(ROOT, rel))]);
    }
    // No git (an exported copy): every file except dependencies and build output.
    const skip = new Set(["node_modules", ".git", "dist", ".expo", "web-build", "__pycache__", ".venv", "venv", ".vercel", ".pytest_cache"]);
    const out = [];
    const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            if (skip.has(e.name)) continue;
            const full = path.join(dir, e.name);
            if (e.isDirectory()) walk(full);
            else if (e.isFile()) out.push([path.relative(ROOT, full).split(path.sep).join("/"), () => fs.readFileSync(full)]);
        }
    };
    walk(ROOT);
    return out;
};

const lineOf = (text, index) => { let n = 1; for (let i = text.indexOf("\n"); i !== -1 && i < index; i = text.indexOf("\n", i + 1)) n += 1; return n; };
const lineText = (text, index) => text.slice(text.lastIndexOf("\n", index - 1) + 1, (text.indexOf("\n", index) + 1 || text.length + 1) - 1);

/** The findings in one file's text: { file, line, rule, what }. */
const scanText = (rel, text) => {
    const found = [];
    for (const rule of RULES) {
        if (rule.files && !rule.files(rel)) continue;
        rule.re.lastIndex = 0;
        for (let m = rule.re.exec(text); m; m = rule.re.exec(text)) {
            if (rule.check && !rule.check(m)) continue;
            if (ALLOW.test(lineText(text, m.index))) continue;
            found.push({ file: rel, line: lineOf(text, m.index), rule: rule.id, what: rule.what });
        }
    }
    return found;
};

/** Every finding in the tracked (or staged) files, with the number of files looked at. */
const scan = ({ staged = false } = {}) => {
    const findings = [];
    let files = 0;
    for (const [rel, read] of filesToScan(staged)) {
        const bad = forbiddenFile(rel);
        if (bad) { findings.push({ file: rel, line: 0, rule: "forbidden-file", what: bad }); continue; }
        if (BINARY.test(rel)) continue;
        let buf;
        try { buf = read(); } catch { continue; }
        if (buf.length > MAX_BYTES || buf.subarray(0, 8000).includes(0)) continue;
        files += 1;
        findings.push(...scanText(rel, buf.toString("utf8")));
    }
    return { files, findings };
};

module.exports = { scan, scanText, forbiddenFile, looksRandom, RULES };

if (require.main === module) {
    const staged = process.argv.includes("--staged");
    const { files, findings } = scan({ staged });
    if (!findings.length) {
        console.log(`check-secrets: ${files} file${files === 1 ? "" : "s"} checked, nothing that looks like a credential.`);
        process.exit(0);
    }
    for (const f of findings) console.log(`${f.file}${f.line ? `:${f.line}` : ""}  ${f.rule}  ${f.what}`);
    console.log(`\ncheck-secrets: ${findings.length} finding${findings.length === 1 ? "" : "s"} in ${files} files. Remove the value (make test keys and tokens at run time), or, for a public value that only looks like a secret, add "secret-check: allow" and the reason on that line.`);
    process.exit(1);
}
