/**
 * No credentials in the repository (scripts/check-secrets.js).
 *
 * The first test looks at every tracked file, so a key, token or password committed by mistake fails the
 * suite (and CI) before it can stay in GitHub's history. The others check that each kind of credential is
 * found and that ordinary text is not. The samples are put together here when the test runs, so this file
 * holds nothing secret-shaped either.
 */
const { test } = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const path = require("path");
const { scan, scanText, forbiddenFile } = require(path.join(__dirname, "..", "..", "..", "scripts", "check-secrets.js"));

const rules = (text, file = "src/config.js") => scanText(file, text).map((f) => f.rule);
const random = (n) => crypto.randomBytes(n).toString("base64url").replace(/[-_]/g, "x");
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");

test("secrets: no tracked file holds a key, token or password", () => {
    const { files, findings } = scan();
    assert.ok(files > 100, `files checked: ${files}`);
    assert.deepEqual(findings.map((f) => `${f.file}:${f.line} ${f.rule}`), []);
});

test("secrets: each kind of credential is found, wherever it is", () => {
    const dashes = "-".repeat(5);
    assert.deepEqual(rules(`${dashes}BEGIN EC PRIVATE KEY${dashes}\nMHcCAQEE...`), ["private-key"]);
    assert.deepEqual(rules(`${dashes}BEGIN PRIVATE KEY${dashes}`), ["private-key"]);
    assert.deepEqual(rules(`token: ${[b64({ alg: "HS256" }), b64({ sub: "member-1234" }), random(24)].join(".")}`), ["jwt"]);
    assert.deepEqual(rules(`key = "${"AKIA"}${"ABCDEFGHIJKLMNOP"}"`), ["aws-key"]);
    assert.deepEqual(rules(`const t = "${"ghp_"}${random(40).slice(0, 36)}";`), ["github-token"]);
    assert.deepEqual(rules(`id: "${"rzp_"}live_${random(14).slice(0, 14)}"`), ["razorpay-key"]);
    assert.deepEqual(rules(`"${"sb_"}secret_${random(30)}"`), ["supabase-secret"]);
    assert.deepEqual(rules(`DATABASE_URL: "${"postgres"}://app:${random(18)}@db.abcdefgh.supabase.co:5432/postgres"`), ["database-url"]);
    assert.deepEqual(rules(`SMTP_PASS=${random(20)}`, "deploy/notes.md"), ["env-assignment"]);
    assert.deepEqual(rules(`const clientSecret = "${random(24)}";`), ["assigned-secret"]);
    // In a test file too: a test may make its keys when it runs, never keep them.
    assert.deepEqual(rules(`process.env.ADMIN_API_KEY = "${random(30)}";`, "backend/backend/test/x.test.js"), ["assigned-secret"]);
});

test("secrets: placeholders, names, paths, local test databases and public identifiers are not findings", () => {
    const clean = [
        "RAZORPAY_KEY_ID=\nRAZORPAY_KEY_SECRET=",
        "JWT_SECRET=replace-with-a-long-random-string",
        "const password = process.env.ADMIN_PASSWORD;",
        "password: PW,",
        `${"postgres"}://postgres:${"local-only-pw-54340"}@127.0.0.1:54340/setu_test`,
        `${"postgres"}://user:${"replace_with_password"}@ep-example.neon.tech/db`,
        '[string]$ApiKeyFile = "$env:USERPROFILE\\.setu-secrets\\uptimerobot-api-key.txt"',
        '"ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4": "Google Password Manager",',
        'MARKER_API_KEY = "sk-PRIVACY-MARKER-API-KEY-88"',
        "const tokenEndpoint = \"https://oauth2.googleapis.com/token\";",
        "secret_name: SUPABASE_SERVICE_ROLE_KEY"
    ];
    for (const text of clean) assert.deepEqual(rules(text), [], text);
    // A public value that only looks like a secret can be marked on its line.
    assert.deepEqual(rules(`const apiKey = "${random(24)}"; // secret-check: allow (a public test vector)`), []);
});

test("secrets: environment files and key stores are never tracked, the example file is", () => {
    const files = [".env", "backend/.env.production", "certs/site.p12", "backend/backend/.env.example", "frontend/.env.sample", "src/env.js"];
    assert.deepEqual(files.filter((f) => forbiddenFile(f)), [".env", "backend/.env.production", "certs/site.p12"]);
});
