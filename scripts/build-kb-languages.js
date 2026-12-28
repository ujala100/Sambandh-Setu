#!/usr/bin/env node
/**
 * Builds backend/backend/data/kb/languages-glottolog-in.json from Glottolog's languoid table
 * (languoid.csv inside glottolog_languoid.csv.zip, Glottolog 5.4, https://doi.org/10.5281/zenodo.18840935,
 * CC BY 4.0): the languages Glottolog links to India, their dialects and their families, as Glottolog
 * records them.
 *
 *   node scripts/build-kb-languages.js <path to languoid.csv>
 *
 * Kept:
 *  - languages (level "language") whose country_ids include IN, except Glottolog's bookkeeping entries
 *    (names kept for the record of other catalogues, not languages) -> kind languoid;
 *  - every dialect under one of those languages, at any depth -> kind dialect, its parent the languoid
 *    or dialect above it;
 *  - the top-level family of each kept language -> kind language_family.
 * The ISO 639-3 code is kept as Glottolog gives it. Coordinates are Glottolog's point for the language
 * (a rough centre, not a boundary). `india` says whether IN is the only country Glottolog lists.
 *
 * Each record: [glottocode, kind, name, parentGlottocode, iso639P3code, latitude, longitude, indiaOnly].
 */
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src || !fs.existsSync(src)) { console.error('Give the path to Glottolog languoid.csv'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'backend', 'backend', 'data', 'kb', 'languages-glottolog-in.json');

/** RFC 4180 rows: quoted fields may hold commas, quotes ("") and line breaks. */
const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
};

const [head, ...rows] = parseCsv(fs.readFileSync(src, 'utf8').replace(/^\uFEFF/, ''));
const col = Object.fromEntries(head.map((h, i) => [h, i]));
for (const need of ['id', 'family_id', 'parent_id', 'name', 'bookkeeping', 'level', 'latitude', 'longitude', 'iso639P3code', 'country_ids']) {
  if (!(need in col)) { console.error(`languoid.csv has no ${need} column`); process.exit(1); }
}
const all = new Map(rows.map((r) => [r[col.id], {
  id: r[col.id], family: r[col.family_id], parent: r[col.parent_id], name: r[col.name], bookkeeping: r[col.bookkeeping] === 'True',
  level: r[col.level], lat: r[col.latitude], lon: r[col.longitude], iso: r[col.iso639P3code], countries: (r[col.country_ids] || '').split(/\s+/).filter(Boolean)
}]));

const languages = [...all.values()].filter((l) => l.level === 'language' && !l.bookkeeping && l.countries.includes('IN'));
const kept = new Set(languages.map((l) => l.id));
// Dialects, at any depth, under a kept language: walk up from each dialect to its language.
const languageOf = (l) => {
  let cur = l;
  for (let hops = 0; cur && hops < 50; hops += 1) {
    if (cur.level === 'language') return cur.id;
    cur = all.get(cur.parent);
  }
  return null;
};
const dialects = [...all.values()].filter((l) => l.level === 'dialect' && kept.has(languageOf(l)));
const families = [...new Set(languages.map((l) => l.family).filter((f) => f && all.has(f)))].map((f) => all.get(f));

const num = (s) => (s === '' || s === undefined ? null : Math.round(Number(s) * 1e4) / 1e4);
const out = [
  ...families.sort((a, b) => a.name.localeCompare(b.name)).map((f) => [f.id, 'language_family', f.name, '', '', null, null, false]),
  ...languages.sort((a, b) => a.name.localeCompare(b.name)).map((l) => [l.id, 'languoid', l.name, l.family && all.has(l.family) ? l.family : '', l.iso || '', num(l.lat), num(l.lon), l.countries.length === 1]),
  ...dialects.sort((a, b) => a.name.localeCompare(b.name)).map((d) => [d.id, 'dialect', d.name, d.parent, d.iso || '', num(d.lat), num(d.lon), d.countries.length === 1 && d.countries[0] === 'IN'])
];
// Every parent named must be in the file (families and languages come first).
const ids = new Set(out.map((r) => r[0]));
const orphans = out.filter((r) => r[3] && !ids.has(r[3]));
if (orphans.length) { console.error(`${orphans.length} records name a parent that is not kept, for example ${orphans[0][0]}`); process.exit(1); }
fs.writeFileSync(OUT, JSON.stringify(out));
const by = (k) => out.filter((r) => r[1] === k).length;
console.log(`${out.length} records: ${by('language_family')} families, ${by('languoid')} languages (${out.filter((r) => r[1] === 'languoid' && r[7]).length} spoken only in India, ${out.filter((r) => r[1] === 'languoid' && r[4]).length} with an ISO 639-3 code), ${by('dialect')} dialects; ${fs.statSync(OUT).size} bytes`);
