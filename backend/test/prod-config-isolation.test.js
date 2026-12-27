const test = require("node:test");
const assert = require("node:assert/strict");

const { parseEnv, parseMongo, parsePostgres, compareConfigs } = require("../scripts/check-prod-config");

const mongoUri = (user, host) =>
    ["mongodb+srv://", user, ":", "not-a-real-password", "@", host, "/sambandh_setu?retryWrites=true"].join("");

const production = {
    NODE_ENV: "production",
    MONGODB_URI: mongoUri("setu_prod_app", "prod-db.mongodb.net"),
    JWT_SECRET: "p".repeat(48),
    GUIDE_SERVICE_URL: "https://setu-guide-prod.onrender.com",
};

const staging = {
    NODE_ENV: "production",
    MONGODB_URI: mongoUri("setu_staging", "staging-db.mongodb.net"),
    JWT_SECRET: "s".repeat(48),
    GUIDE_SERVICE_URL: "https://setu-guide-1wiy.onrender.com",
};

test("parseEnv ignores comments and handles quoted values", () => {
    const parsed = parseEnv('# comment\nA=1\nB="two words"\nC=\'three\'\n');
    assert.deepEqual(parsed, { A: "1", B: "two words", C: "three" });
});

test("parseMongo extracts user, host and database", () => {
    assert.deepEqual(parseMongo(production.MONGODB_URI), {
        username: "setu_prod_app",
        host: "prod-db.mongodb.net",
        database: "sambandh_setu",
    });
});

test("passes when production secrets and hosts differ from staging", () => {
    const { failures } = compareConfigs(production, staging);
    assert.deepEqual(failures, []);
});

test("fails when production JWT equals staging JWT", () => {
    const { failures } = compareConfigs({ ...production, JWT_SECRET: staging.JWT_SECRET }, staging);
    assert.ok(failures.some((failure) => failure.startsWith("JWT_SECRET: production value equals staging value")));
});

test("fails when production CORS allow-list equals staging", () => {
    const sameOrigins = "https://web.example.com";
    const { failures } = compareConfigs(
        { ...production, CORS_ALLOWED_ORIGINS: sameOrigins },
        { ...staging, CORS_ALLOWED_ORIGINS: sameOrigins }
    );
    assert.ok(failures.some((failure) => failure.startsWith(
        "CORS_ALLOWED_ORIGINS: production value equals staging value"
    )));
});

test("fails when production DB host or user equals staging", () => {
    const sameHost = compareConfigs(
        { ...production, MONGODB_URI: production.MONGODB_URI.replace("prod-db", "staging-db") },
        staging
    );
    assert.ok(sameHost.failures.some((failure) => failure.startsWith("MONGODB_URI: production host equals staging host")));

    const sameUser = compareConfigs(
        { ...production, MONGODB_URI: production.MONGODB_URI.replace("setu_prod_app", "setu_staging") },
        staging
    );
    assert.ok(sameUser.failures.some((failure) => failure.startsWith("MONGODB_URI: production DB user equals staging DB user")));
});

test("fails on placeholders, staging markers, short JWT and non-production NODE_ENV", () => {
    const { failures } = compareConfigs(
        {
            ...production,
            JWT_SECRET: "short",
            NODE_ENV: "development",
            GUIDE_SERVICE_URL: "https://REPLACE-WITH-PROD-URL",
            SENTRY_DSN: "https://staging.example.com/1",
        },
        staging
    );
    assert.ok(failures.some((failure) => failure === "JWT_SECRET: shorter than 32 characters"));
    assert.ok(failures.some((failure) => failure === "NODE_ENV: must be production"));
    assert.ok(failures.some((failure) => failure === "GUIDE_SERVICE_URL: placeholder value"));
    assert.ok(failures.some((failure) => failure === "SENTRY_DSN: contains a staging/local marker"));
});

test("fails when required production keys are missing; the Guide service address is optional", () => {
    const { failures, notes } = compareConfigs({ NODE_ENV: "production" }, staging);
    assert.ok(failures.includes("DATABASE_URL: missing in production (or POSTGRES_URL)"));
    assert.ok(failures.includes("JWT_SECRET: missing in production"));
    assert.ok(!failures.some((failure) => failure.startsWith("GUIDE_SERVICE_URL")));
    assert.ok(notes.some((note) => note.startsWith("GUIDE_SERVICE_URL: not set")));
});

// The current production: Postgres (Supabase calls it POSTGRES_URL), no Guide service.
const pgUrl = (user, host, db = "postgres", query = "sslmode=require") =>
    ["postgres://", user, ":", "not-a-real-password", "@", host, ":6543/", db, "?", query].join("");
const pgProduction = {
    NODE_ENV: "production",
    POSTGRES_URL: pgUrl("postgres.prodref", "aws-0-ap-south-1.pooler.supabase.com"),
    JWT_SECRET: "p".repeat(48),
    OTP_HMAC_SECRET: "o".repeat(48),
};
const pgStaging = {
    NODE_ENV: "production",
    DATABASE_URL: pgUrl("postgres.stagingref", "aws-0-ap-south-1.pooler.supabase.com", "postgres"),
    JWT_SECRET: "s".repeat(48),
    OTP_HMAC_SECRET: "t".repeat(48),
};

test("parsePostgres extracts user, host, database and sslmode", () => {
    assert.deepEqual(parsePostgres(pgProduction.POSTGRES_URL), {
        username: "postgres.prodref", host: "aws-0-ap-south-1.pooler.supabase.com", database: "postgres", sslmode: "require",
    });
    assert.equal(parsePostgres("mongodb://x:y@h/db"), null);
    assert.equal(parsePostgres("not a url"), null);
});

test("Postgres production passes when it differs from staging, without a Guide service address", () => {
    const { failures } = compareConfigs(pgProduction, pgStaging);
    assert.deepEqual(failures, []);
});

test("Postgres production fails on the staging database or user, TLS off, a shared secret or an http Guide service", () => {
    const sameUser = compareConfigs({ ...pgProduction, POSTGRES_URL: pgUrl("postgres.stagingref", "aws-0-ap-south-1.pooler.supabase.com") }, pgStaging);
    assert.ok(sameUser.failures.includes("POSTGRES_URL: production database equals staging database"));
    assert.ok(sameUser.failures.includes("POSTGRES_URL: production DB user equals staging DB user"));
    const noTls = compareConfigs({ ...pgProduction, POSTGRES_URL: pgUrl("postgres.prodref", "db.prod.example.net", "postgres", "sslmode=disable") }, pgStaging);
    assert.ok(noTls.failures.includes("POSTGRES_URL: production turns TLS off (sslmode=disable)"));
    const shared = compareConfigs({ ...pgProduction, OTP_HMAC_SECRET: pgStaging.OTP_HMAC_SECRET }, pgStaging);
    assert.ok(shared.failures.includes("OTP_HMAC_SECRET: production value equals staging value"));
    const http = compareConfigs({ ...pgProduction, GUIDE_SERVICE_URL: "http://guide.prod.example.net" }, pgStaging);
    assert.ok(http.failures.includes("GUIDE_SERVICE_URL: must use https"));
    const broken = compareConfigs({ ...pgProduction, POSTGRES_URL: "postgres//nothing" }, pgStaging);
    assert.ok(broken.failures.includes("POSTGRES_URL: not a valid postgres connection string"));
});
