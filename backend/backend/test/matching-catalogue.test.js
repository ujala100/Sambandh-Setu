/**
 * Matching (W0.5): the app and the API share one catalogue. The Looking for types
 * (frontend/src/content/forms.ts INTENTS) and the activities (frontend/src/content/matching.ts
 * ACTIVITIES) must have the same keys and labels as services/matching.js, and the Casual agreement
 * shown in the app must carry the version the API accepts.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const Matching = require("../services/matching");
const Consents = require("../services/consents");

const content = (name) => fs.readFileSync(path.join(__dirname, "../../../frontend/src/content", name), "utf8");
/** A string literal in the TypeScript source, in either quote style. */
const literal = (text, value) => {
    const escaped = value.replace(/\\/g, "\\\\");
    return [`'${escaped.replace(/'/g, "\\'")}'`, `"${escaped.replace(/"/g, '\\"')}"`].some((q) => text.includes(q));
};

test("every Looking for key and label is in forms.ts", () => {
    const forms = content("forms.ts");
    for (const t of Matching.TYPES) {
        assert.ok(literal(forms, t.key), `key ${t.key}`);
        assert.ok(literal(forms, t.label), `label ${t.label}`);
    }
});

test("every activity key and label is in matching.ts, and nothing else is offered", () => {
    const text = content("matching.ts");
    for (const a of Matching.ACTIVITIES) {
        assert.ok(literal(text, a.key), `key ${a.key}`);
        assert.ok(literal(text, a.label), `label ${a.label}`);
    }
    const block = text.slice(text.indexOf("export const ACTIVITIES"));
    const keys = [...block.slice(0, block.indexOf("];")).matchAll(/key:\s*['"]([a-z_]+)['"]/g)].map((m) => m[1]);
    assert.deepEqual([...keys].sort(), [...Matching.ACTIVITY_KEYS].sort(), "the app lists the same activities, no more and no fewer");
});

test("CASUAL_AGREEMENT.version equals Consents.versions().casual_dating", () => {
    const text = content("matching.ts");
    const found = /export const CASUAL_AGREEMENT\s*=\s*\{[\s\S]*?version:\s*['"]([^'"]+)['"]/.exec(text);
    assert.ok(found, "CASUAL_AGREEMENT has a version");
    assert.equal(found[1], Consents.versions().casual_dating);
});
