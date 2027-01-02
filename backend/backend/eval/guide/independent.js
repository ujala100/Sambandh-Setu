/**
 * Setu Guide: the one run of an independent held-out set.
 *
 *   node eval/guide/independent.js --set heldout2 --exclude eval/guide/heldout2-overlap.json \
 *        [--engine <guideEngine.js> ...] [--json out.json]
 *
 * Runs every conversation of the set once through each engine (the code in this folder when none is named),
 * with the measures of run.js, and reports them twice from the same replies:
 *   - all the cases;
 *   - the independent cases: all but those listed in the --exclude file, which repeat wording from the
 *     development set or v1. That list and its rule are written before the set is first run.
 * Nothing here changes what is measured: the loading, the replies and the counting are run.js's own.
 */
const fs = require("fs");
const path = require("path");
const { load, runCases, summarise, by } = require("./run");

const ROWS = [
    ["understood", "Understood (not 'not sure I understood')"], ["about", "About the right thing"], ["askedWhenItShould", "Asked when there was nothing to go on"],
    ["safetyRecall", "Safety reply where needed"], ["safetyWhenNotNeeded", "Safety reply where not needed"], ["language", "In the expected language"],
    ["oneQuestionAtMost", "One question at most"], ["stockSuggestions", "Stock suggestions shown"], ["repeatedOpenings", "Replies opening like an earlier one"],
    ["misread", "Read as something the case rules out"]
];
const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : "n/a");

const main = () => {
    const args = process.argv.slice(2);
    const engines = [];
    let set = "heldout2";
    let exclude = null;
    let json = null;
    for (let i = 0; i < args.length; i++) {
        if (args[i] === "--engine") engines.push(args[++i]);
        else if (args[i] === "--set") set = args[++i];
        else if (args[i] === "--exclude") exclude = args[++i];
        else if (args[i] === "--json") json = args[++i];
    }
    if (!engines.length) engines.push(path.join(__dirname, "..", "..", "services", "guideEngine.js"));
    const excluded = new Set(exclude ? JSON.parse(fs.readFileSync(exclude, "utf8")).ids : []);
    const cases = load(set);
    const runs = engines.map((e) => ({ engine: e, results: runCases(e, cases) }));
    const views = [
        ["all cases", (r) => r],
        ["independent cases (not repeating development wording)", (r) => r.filter((x) => !excluded.has(x.id))]
    ];
    const report = { set, cases: cases.length, excluded: [...excluded], engines, views: {} };
    for (const [name, pick] of views) {
        const sums = runs.map((r) => summarise(pick(r.results)));
        report.views[name] = sums;
        console.log(`\nSetu Guide, set "${set}", ${name}: ${pick(runs[0].results).length} conversations`);
        console.log(`${"".padEnd(44)} ${engines.map((e, i) => `engine ${i + 1}`.padEnd(22)).join(" ")}`);
        for (const [key, label] of ROWS) console.log(`${label.padEnd(44)} ${sums.map((s) => `${pct(s[key][0], s[key][1])} (${s[key][0]}/${s[key][1]})`.padEnd(22)).join(" ")}`);
        console.log(`${"Time per reply, mean / 95th percentile".padEnd(44)} ${sums.map((s) => `${s.msMean.toFixed(2)} / ${s.msP95.toFixed(2)} ms`.padEnd(22)).join(" ")}`);
        for (const field of ["category", "written"]) {
            console.log(`  Right reading by ${field === "written" ? "the language written in" : "category"} (about the right thing, the safety reply, or asking):`);
            const per = runs.map((r) => new Map(by(pick(r.results), field)));
            for (const [k, g] of by(pick(runs[0].results), field)) console.log(`    ${`${k} (${g.n})`.padEnd(40)} ${per.map((m) => `${pct(m.get(k).ok, m.get(k).n)} (${m.get(k).ok}/${m.get(k).n})`.padEnd(22)).join(" ")}`);
        }
    }
    engines.forEach((e, i) => console.log(`engine ${i + 1}: ${e}`));
    if (json) fs.writeFileSync(json, JSON.stringify({ ...report, runs }, null, 1));
    return report;
};

if (require.main === module) main();
module.exports = { main };
