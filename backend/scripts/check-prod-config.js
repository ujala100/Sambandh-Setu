#!/usr/bin/env node
"use strict";

// Production/staging isolation guard (D3-11).
//
// Compares two .env-style files and fails when production reuses a staging
// value, still contains a placeholder, or points at the staging database.
// It never prints values - only key names and reasons.
//
// Since December 2026 production is the Express app in backend/backend on
// Vercel with Postgres (DATABASE_URL, or POSTGRES_URL as Supabase names it).
// The November Render + Atlas setup used MONGODB_URI; a file that still has it
// gets the Mongo checks. GUIDE_SERVICE_URL is optional: production answers
// with the built-in Setu Guide while it is unset, and it must use https when set.

const fs = require("fs");

const SENSITIVE_KEYS = [
    "JWT_SECRET",
    "OTP_HMAC_SECRET",
    "ADMIN_API_KEY",
    "CRON_SECRET",
    "DATABASE_URL",
    "POSTGRES_URL",
    "MONGODB_URI",
    "GUIDE_SERVICE_URL",
    "VAPID_PRIVATE_KEY",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "SENTRY_DSN",
    "LLM_API_KEY",
    "INTERNAL_API_KEY",
    "CORS_ALLOWED_ORIGINS",
    "EXPO_PUBLIC_API_URL",
];

const REQUIRED_PROD_KEYS = ["NODE_ENV", "JWT_SECRET"];

/** The database address production uses: Postgres first (the current app), then a November Mongo URI. */
const databaseKey = (env) => ["DATABASE_URL", "POSTGRES_URL"].find((key) => env[key]) || (env.MONGODB_URI ? "MONGODB_URI" : null);

const PLACEHOLDER_PATTERNS = [
    /replace[-_ ]?with/i,
    /changeme/i,
    /^<.*>$/i,
    /example\.com/i,
];

const STAGING_MARKERS = [/staging/i, /setu-staging/i, /localhost/i, /127\.0\.0\.1/i];

const parseEnv = (text) => {
    const out = {};
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) {
            continue;
        }
        const eq = line.indexOf("=");
        if (eq <= 0) {
            continue;
        }
        const key = line.slice(0, eq).trim();
        let value = line.slice(eq + 1).trim();
        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1);
        }
        out[key] = value;
    }
    return out;
};

const parseMongo = (uri) => {
    // mongodb(+srv)://user:password@host/database?options
    const match = /^mongodb(?:\+srv)?:\/\/([^:]+):([^@]+)@([^/]+)\/([^?]*)/.exec(uri || "");
    if (!match) {
        return null;
    }
    return {
        username: decodeURIComponent(match[1]),
        host: match[3],
        database: match[4],
    };
};

// postgres(ql)://user:password@host:port/database?options
const parsePostgres = (url) => {
    let u;
    try {
        u = new URL(url || "");
    } catch {
        return null;
    }
    if (!/^postgres(ql)?:$/.test(u.protocol) || !u.hostname) {
        return null;
    }
    return {
        username: decodeURIComponent(u.username),
        host: u.hostname,
        database: decodeURIComponent(u.pathname.replace(/^\//, "")),
        sslmode: (u.searchParams.get("sslmode") || "").toLowerCase(),
    };
};

const checkPostgres = (key, prod, staging, failures) => {
    const prodPg = parsePostgres(prod[key]);
    if (!prodPg) {
        failures.push(`${key}: not a valid postgres connection string`);
        return;
    }
    if (prodPg.sslmode === "disable") {
        failures.push(`${key}: production turns TLS off (sslmode=disable)`);
    }
    const stagingKey = databaseKey(staging);
    const stagingPg = stagingKey && stagingKey !== "MONGODB_URI" ? parsePostgres(staging[stagingKey]) : null;
    // A shared pooler host (Supabase's, for one) serves many projects; the user names the project.
    if (stagingPg && prodPg.host === stagingPg.host && prodPg.database === stagingPg.database && prodPg.username === stagingPg.username) {
        failures.push(`${key}: production database equals staging database`);
    }
    if (stagingPg && prodPg.host === stagingPg.host && prodPg.username === stagingPg.username) {
        failures.push(`${key}: production DB user equals staging DB user`);
    }
};

const compareConfigs = (prod, staging) => {
    const failures = [];
    const notes = [];

    for (const key of REQUIRED_PROD_KEYS) {
        if (!prod[key]) {
            failures.push(`${key}: missing in production`);
        }
    }
    const dbKey = databaseKey(prod);
    if (!dbKey) {
        failures.push("DATABASE_URL: missing in production (or POSTGRES_URL)");
    }
    if (prod.GUIDE_SERVICE_URL && !/^https:\/\//i.test(prod.GUIDE_SERVICE_URL)) {
        failures.push("GUIDE_SERVICE_URL: must use https");
    }
    if (!prod.GUIDE_SERVICE_URL) {
        notes.push("GUIDE_SERVICE_URL: not set, so the built-in Setu Guide answers (no outside AI service)");
    }

    for (const key of SENSITIVE_KEYS) {
        if (prod[key] && staging[key] && prod[key] === staging[key]) {
            failures.push(`${key}: production value equals staging value`);
        }
    }

    for (const [key, value] of Object.entries(prod)) {
        if (!value) {
            continue;
        }
        if (PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(value))) {
            failures.push(`${key}: placeholder value`);
        }
        if (STAGING_MARKERS.some((pattern) => pattern.test(value))) {
            failures.push(`${key}: contains a staging/local marker`);
        }
    }

    if (dbKey && dbKey !== "MONGODB_URI") {
        checkPostgres(dbKey, prod, staging, failures);
    }
    const prodMongo = dbKey === "MONGODB_URI" ? parseMongo(prod.MONGODB_URI) : null;
    const stagingMongo = parseMongo(staging.MONGODB_URI);
    if (dbKey !== "MONGODB_URI") {
        // Postgres production: nothing more to check here.
    } else if (!prodMongo) {
        failures.push("MONGODB_URI: not a valid mongodb connection string");
    } else {
        if (!prodMongo.host.endsWith(".mongodb.net")) {
            failures.push("MONGODB_URI: production host is not an Atlas host");
        }
        if (prodMongo.database !== "sambandh_setu") {
            notes.push(`MONGODB_URI: database is "${prodMongo.database}" (expected sambandh_setu)`);
        }
        if (stagingMongo && prodMongo.host === stagingMongo.host) {
            failures.push("MONGODB_URI: production host equals staging host");
        }
        if (stagingMongo && prodMongo.username === stagingMongo.username) {
            failures.push("MONGODB_URI: production DB user equals staging DB user");
        }
    }

    if (prod.JWT_SECRET && prod.JWT_SECRET.length < 32) {
        failures.push("JWT_SECRET: shorter than 32 characters");
    }
    if (prod.NODE_ENV !== "production") {
        failures.push("NODE_ENV: must be production");
    }

    return { failures, notes };
};

const main = () => {
    const args = process.argv.slice(2);
    const valueOf = (flag) => {
        const index = args.indexOf(flag);
        return index >= 0 ? args[index + 1] : undefined;
    };

    const prodPath = valueOf("--prod");
    const stagingPath = valueOf("--staging");
    if (!prodPath || !stagingPath) {
        console.error("usage: node scripts/check-prod-config.js --prod <prod.env> --staging <staging.env>");
        process.exit(2);
    }

    const prod = parseEnv(fs.readFileSync(prodPath, "utf8"));
    const staging = parseEnv(fs.readFileSync(stagingPath, "utf8"));
    const { failures, notes } = compareConfigs(prod, staging);

    for (const note of notes) {
        console.log(`NOTE ${note}`);
    }
    if (failures.length > 0) {
        for (const failure of failures) {
            console.error(`FAIL ${failure}`);
        }
        console.error(`production isolation check failed (${failures.length} issue(s))`);
        process.exit(1);
    }
    console.log("PASS production config is isolated from staging");
};

if (require.main === module) {
    main();
}

module.exports = { parseEnv, parseMongo, parsePostgres, compareConfigs };
