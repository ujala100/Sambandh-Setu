#!/usr/bin/env node
/**
 * Builds backend/backend/data/kb/panchang-cities.json: the Indian cities the panchang pages are
 * calculated for, with the coordinates the calculation needs. From GeoNames' cities15000.txt (inside
 * https://download.geonames.org/export/dump/cities15000.zip, CC BY 4.0).
 *
 *   node scripts/build-panchang-cities.js <path to cities15000.txt>
 *
 * Which places get pages:
 *  1. Places in India with a population of 100,000 or more. GeoNames gives a few towns the population of
 *     their whole district; those are corrected below (POPULATION) so that they do not outrank real cities.
 *     Sections of a city (feature code PPLX) and a few records that are not real towns (EXCLUDED) are left out.
 *  2. Largest first, a place gets its own pages only when no place already chosen is within 50 km.
 *     Tithi, nakshatra, yoga and karana change at the same moment everywhere; what differs between
 *     places is sunrise, sunset and the periods worked out from them, and within 50 km these differ by a
 *     minute or two. A page for Thane would repeat Mumbai's. The smaller places are named on the page of
 *     the city they are nearest to, with the largest difference in sunrise or sunset over the year
 *     (`also`, `alsoWithin`, in minutes, worked out below on the solstices and equinoxes of 2027).
 *
 * Each record: { id (GeoNames id), slug, name, state, lat, lon, also: [names], alsoWithin }.
 */
const fs = require('fs');
const path = require('path');
const A = require(path.join(__dirname, '..', 'backend', 'backend', 'node_modules', 'astronomy-engine'));

const src = process.argv[2];
if (!src || !fs.existsSync(src)) { console.error('Give the path to GeoNames cities15000.txt'); process.exit(1); }
const KB = path.join(__dirname, '..', 'backend', 'backend', 'data', 'kb');
const OUT = path.join(KB, 'panchang-cities.json');
const states = new Map(JSON.parse(fs.readFileSync(path.join(KB, 'geo-admin1.json'), 'utf8')).map((r) => [r[0], r[1]]));

const RADIUS_KM = 50;
// GeoNames records that are not towns of that size: a population copied from the record's own id, or a
// taluk listed as a city next to the city itself (Kanayannur is the taluk of Kochi).
const EXCLUDED = new Set([1431383, 13734198, 1262111, 1267433]);
const EXCLUDED_NAMES = new Set(['Rasapudipalem', 'Hanjishart', 'Najafgarh', 'Kanayannur']);
// Towns GeoNames gives the population of their district (Census 2011 town figures, rounded).
const POPULATION = {
    Kallakurichi: 60000, Nowrangapur: 30000, Gauriganj: 30000, Punasa: 20000, Gyanpur: 15000, Shahuwadi: 10000,
    Jaigaon: 42000, Kushinagar: 23000, Ooty: 89000, Modinagar: 130000, Bilimora: 55000,
};
// Names as the places are now called (GeoNames still has some older names).
const RENAMED = {
    Aurangabad: 'Chhatrapati Sambhajinagar', Chanda: 'Chandrapur', Saugor: 'Sagar', Murwara: 'Katni', Fyzabad: 'Ayodhya',
    Thenali: 'Tenali', 'Raj-Nandgaon': 'Rajnandgaon', Ramgundam: 'Ramagundam', Sholapur: 'Solapur', Dohad: 'Dahod',
    Morvi: 'Morbi', Shahjanpur: 'Shahjahanpur', 'Basirhat City': 'Basirhat', 'Gonda City': 'Gonda', Mothihari: 'Motihari',
};
const FORMERLY = { 'Chhatrapati Sambhajinagar': 'Aurangabad', Ayodhya: 'Faizabad', Prayagraj: 'Allahabad', Gurugram: 'Gurgaon', Ahilyanagar: 'Ahmednagar', Dharashiv: 'Osmanabad', Narmadapuram: 'Hoshangabad' };

const slugOf = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const km = (a, b) => {
    const r = Math.PI / 180;
    const dl = (b.lat - a.lat) * r;
    const dn = (b.lon - a.lon) * r;
    const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
};

const rows = [];
for (const line of fs.readFileSync(src, 'utf8').split('\n')) {
    const f = line.split('\t');
    if (f.length < 19 || f[8] !== 'IN') continue;
    if (['PPLX', 'PPLL'].includes(f[7])) continue;
    const id = Number(f[0]);
    const ascii = f[2];
    if (EXCLUDED.has(id) || EXCLUDED_NAMES.has(ascii)) continue;
    const population = POPULATION[ascii] ?? (Number(f[14]) || 0);
    if (population < 100000) continue;
    rows.push({ id, name: RENAMED[ascii] || ascii, state: states.get(`IN.${f[10]}`) || '', lat: Number(f[4]), lon: Number(f[5]), population });
}
rows.sort((a, b) => b.population - a.population || a.id - b.id);

const kept = [];
for (const r of rows) {
    const near = kept.reduce((best, k) => { const d = km(k, r); return d < RADIUS_KM && (!best || d < best.d) ? { k, d } : best; }, null);
    if (near) {
        if (near.k.name !== r.name && !near.k.also.includes(r.name)) near.k.also.push(r.name);
        near.k.members.push(r);
    } else kept.push({ ...r, also: [], members: [] });
}

// Largest sunrise or sunset difference, in whole minutes rounded up, between a city and the places named on its page.
const SAMPLE_DAYS = ['2027-03-20', '2027-06-21', '2027-09-23', '2027-12-22'];
const sunTimes = (lat, lon, ymd) => {
    const o = new A.Observer(lat, lon, 0);
    const start = A.MakeTime(new Date(Date.parse(`${ymd}T00:00:00Z`) - 5.5 * 3600e3));
    const rise = A.SearchRiseSet(A.Body.Sun, o, +1, start, 1);
    const set = A.SearchRiseSet(A.Body.Sun, o, -1, rise, 1);
    return [rise.date.getTime(), set.date.getTime()];
};
for (const k of kept) {
    let worst = 0;
    for (const ymd of SAMPLE_DAYS) {
        const [r0, s0] = sunTimes(k.lat, k.lon, ymd);
        for (const m of k.members) {
            const [r1, s1] = sunTimes(m.lat, m.lon, ymd);
            worst = Math.max(worst, Math.abs(r1 - r0), Math.abs(s1 - s0));
        }
    }
    k.alsoWithin = k.members.length ? Math.max(1, Math.ceil(worst / 60000)) : 0;
}

const count = new Map();
for (const k of kept) count.set(slugOf(k.name), (count.get(slugOf(k.name)) || 0) + 1);
const used = new Set();
const out = kept.map((k) => {
    let slug = slugOf(k.name);
    if (count.get(slug) > 1 || used.has(slug)) slug = `${slug}-${slugOf(k.state)}`;
    used.add(slug);
    const rec = { id: k.id, slug, name: k.name, state: k.state, lat: Number(k.lat.toFixed(5)), lon: Number(k.lon.toFixed(5)), also: k.also, alsoWithin: k.alsoWithin };
    if (FORMERLY[k.name]) rec.formerly = FORMERLY[k.name];
    return rec;
});
fs.writeFileSync(OUT, `${JSON.stringify(out, null, 0)}\n`);
console.log(`${out.length} cities written to ${path.relative(process.cwd(), OUT)}; ${out.reduce((n, c) => n + c.also.length, 0)} smaller places named on their pages; largest difference ${Math.max(...out.map((c) => c.alsoWithin))} min`);
