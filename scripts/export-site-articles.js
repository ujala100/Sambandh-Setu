/**
 * Copies the app's help and policy articles (frontend/src/content/articles.ts) into
 * backend/backend/data/site-articles.json, so the API can serve each article's address as a real page
 * with its text (services/siteArticles.js) instead of an empty app shell.
 *
 *   node scripts/export-site-articles.js          writes the file
 *   node scripts/export-site-articles.js --check  fails when the file is out of date
 *
 * The backend tests run the check too (backend/backend/test/global-discovery.test.js), so the two never drift apart.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const SOURCE = path.join(ROOT, "frontend", "src", "content", "articles.ts");
const TARGET = path.join(ROOT, "backend", "backend", "data", "site-articles.json");

const build = () => {
    const ts = require(path.join(ROOT, "frontend", "node_modules", "typescript"));
    const code = ts.transpileModule(fs.readFileSync(SOURCE, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const sandbox = { exports: {}, module: { exports: {} } };
    sandbox.module.exports = sandbox.exports;
    vm.runInNewContext(code, sandbox, { filename: "articles.js" });
    const { ARTICLES, ARTICLE_PATHS } = sandbox.module.exports;
    const articles = Object.entries(ARTICLE_PATHS).map(([slug, p]) => {
        const a = ARTICLES[slug];
        return {
            slug, path: `/${p}`, title: a.title, subtitle: a.subtitle || "", updated: a.updated || null,
            sections: (a.sections || []).map((s) => ({ heading: s.heading || "", body: s.body || "", bullets: s.bullets || [], onlyWith: s.onlyWith || null })),
            note: a.note || "", related: (a.related || []).filter((r) => ARTICLE_PATHS[r]).map((r) => ({ path: `/${ARTICLE_PATHS[r]}`, title: ARTICLES[r].title }))
        };
    });
    return `${JSON.stringify({ source: "frontend/src/content/articles.ts", articles }, null, 1)}\n`;
};

if (require.main === module) {
    const out = build();
    if (process.argv.includes("--check")) {
        // A Windows checkout may have turned the file's line endings into CRLF: the text is what counts.
        const current = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, "utf8").replace(/\r\n/g, "\n") : "";
        if (current !== out) { console.error("backend/backend/data/site-articles.json is out of date: run node scripts/export-site-articles.js"); process.exit(1); }
        console.log("site-articles.json is up to date");
    } else {
        fs.writeFileSync(TARGET, out);
        console.log(`Wrote ${path.relative(ROOT, TARGET)}`);
    }
}

module.exports = { build, TARGET };
