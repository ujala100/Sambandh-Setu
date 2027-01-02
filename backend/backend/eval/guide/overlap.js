/**
 * Setu Guide: marks the cases of a new held-out set that repeat wording from the development set or v1
 * (heldout.json), by a rule fixed before the new set is first run. Those cases are reported apart, because the
 * code was tuned on that wording.
 *
 *   node eval/guide/overlap.js eval/guide/heldout2.json eval/guide/heldout2-overlap.json
 *
 * A case overlaps when one of its messages, against any v1 or dev message:
 *   1. is the same after normalising (lower case, no punctuation), when it has 3 or more words;
 *   2. is 0.80 or more alike (the larger of the letter-trigram and word overlap), when it has 3 or more words;
 *   3. appears whole, word for word, inside the other, or the other inside it, when the one inside has 5 or more words;
 *   4. or the case has one message, and that message is exactly a one-message v1 or dev case's message.
 */
const fs = require("fs");
const path = require("path");
const [v2Path, outPath] = process.argv.slice(2);
const backend = path.join(__dirname, "..", "..");
const v2 = JSON.parse(fs.readFileSync(v2Path, "utf8"));
const v1 = JSON.parse(fs.readFileSync(path.join(backend, "eval/guide/heldout.json"), "utf8"));
const dev = require(path.join(backend, "eval/guide/dev.js"));

const RULE = "A case repeats development wording when one of its messages, against any message of the development set or v1: (1) is the same after normalising (lower case, no punctuation), when it has 3 or more words; (2) is 0.80 or more alike (the larger of the letter-trigram and word overlap), when it has 3 or more words; (3) appears whole, word for word, inside the other, or the other inside it, when the one inside has 5 or more words; or (4) the case has one message and it is exactly a one-message development or v1 case.";
const norm = (s) => String(s).toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const key = (s) => norm(s) || String(s).trim().toLowerCase();
const grams = (s) => { const t = ` ${norm(s)} `; const g = new Set(); for (let i = 0; i + 3 <= t.length; i++) g.add(t.slice(i, i + 3)); return g; };
const wordList = (s) => norm(s).split(" ").filter(Boolean);
const jac = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return a.size + b.size - n ? n / (a.size + b.size - n) : 0; };
const inside = (a, b) => ` ${norm(b)} `.includes(` ${norm(a)} `);

const devCases = dev.map((c) => ({ id: `dev ${c.id || ""}`.trim(), turns: (c.turns || [...(c.history || []).filter((h) => h.role === "user").map((h) => h.text), c.message || c.text]).filter(Boolean) }));
const v1Cases = v1.map((c) => ({ id: `v1 ${c.id}`, turns: c.turns }));
const others = [...v1Cases, ...devCases].flatMap((c) => c.turns.map((t) => ({ id: c.id, t, k: key(t), g: grams(t), w: new Set(wordList(t)), n: wordList(t).length, single: c.turns.length === 1 })));

const overlapping = [];
for (const c of v2) {
    const reasons = [];
    for (const t of c.turns) {
        const k = key(t), g = grams(t), wl = wordList(t), w = new Set(wl);
        for (const o of others) {
            if (wl.length >= 3 && k === o.k) { reasons.push(`same as ${o.id}: "${o.t}"`); continue; }
            if (wl.length >= 3 && Math.max(jac(g, o.g), jac(w, o.w)) >= 0.8) { reasons.push(`${Math.max(jac(g, o.g), jac(w, o.w)).toFixed(2)} alike ${o.id}: "${o.t}"`); continue; }
            if ((wl.length >= 5 && inside(t, o.t)) || (o.n >= 5 && inside(o.t, t))) { reasons.push(`word for word inside, or holds, ${o.id}: "${o.t}"`); continue; }
            if (c.turns.length === 1 && o.single && k === o.k) reasons.push(`the same one-message case as ${o.id}: "${o.t}"`);
        }
    }
    if (reasons.length) overlapping.push({ id: c.id, category: c.category, turns: c.turns, reasons: [...new Set(reasons)] });
}
fs.writeFileSync(outPath, JSON.stringify({ rule: RULE, count: overlapping.length, ids: overlapping.map((o) => o.id), cases: overlapping }, null, 1));
console.log(`Overlapping cases: ${overlapping.length} of ${v2.length}`);
for (const o of overlapping) console.log(`- ${o.id} [${o.category}] ${o.turns.join(" / ")}\n    ${o.reasons.join("\n    ")}`);
