#!/usr/bin/env node
/**
 * Builds backend/backend/data/kb/geo-in-places.json from GeoNames' file for India (IN.txt, inside
 * https://download.geonames.org/export/dump/IN.zip, CC BY 4.0): what lies below the districts the
 * knowledge base already has, as GeoNames records it.
 *
 *   node scripts/build-kb-india.js <path to IN.txt>
 *
 * Kept, by GeoNames feature code:
 *  - ADM3: subdistricts (tehsils, taluks, mandals and the like, as GeoNames names them) -> kind admin3;
 *  - PPLX and PPLL: sections of cities and small localities -> kind locality;
 *  - RGN, RGNH and CST: named regions, historical regions and coasts -> kind region;
 *  - populated places with a GeoNames population, below the 15,000 of the cities already imported -> kind town.
 * Not kept: the 546,171 populated places without a population (mostly villages, unnamed by size; the
 * Local Government Directory is the authority for villages, EXTERNAL_DEPENDENCIES X-22), forests,
 * rivers, stations, hotels and other features that are not places people live in or come from.
 *
 * Each record: [geonameid, kind, name, asciiName, admin1, admin2, admin3, featureCode, population].
 */
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src || !fs.existsSync(src)) { console.error('Give the path to GeoNames IN.txt'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'backend', 'backend', 'data', 'kb', 'geo-in-places.json');
const CITIES = path.join(__dirname, '..', 'backend', 'backend', 'data', 'kb', 'geo-cities.json');
const known = new Set(JSON.parse(fs.readFileSync(CITIES, 'utf8')).map((r) => String(r[0])));

const KIND = { ADM3: 'admin3', PPLX: 'locality', PPLL: 'locality', RGN: 'region', RGNH: 'region', CST: 'region' };
const TOWN = new Set(['PPL', 'PPLA', 'PPLA2', 'PPLA3', 'PPLA4', 'PPLC', 'PPLF', 'PPLR', 'PPLS']);
const out = [];
const counts = {};
for (const line of fs.readFileSync(src, 'utf8').split('\n')) {
  if (!line) continue;
  const f = line.split('\t');
  const [gid, name, ascii] = f;
  const code = f[7];
  const population = Number(f[14]) || 0;
  if (f[8] !== 'IN' || known.has(gid)) continue;
  // A few records are buildings or private homes filed under a place code (for example a house filed as a region).
  if (/\b(house|home|villa|bungalows?|apartments?|school|temple|farm)\b/i.test(`${name} ${ascii}`)) continue;
  let kind = KIND[code];
  if (!kind && TOWN.has(code) && population > 0 && population < 15000) kind = 'town';
  if (!kind) continue;
  out.push([Number(gid), kind, name, ascii, f[10] || '', f[11] || '', f[12] || '', code, population]);
  counts[kind] = (counts[kind] || 0) + 1;
}
out.sort((a, b) => a[0] - b[0]);
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(JSON.stringify({ written: out.length, counts, bytes: fs.statSync(OUT).size }));
