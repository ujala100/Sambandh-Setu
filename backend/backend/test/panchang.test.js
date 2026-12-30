/**
 * The panchang: the calculation against values from a published almanac, the public pages, their
 * sitemaps, and what the discovery engine reads from them.
 */
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { start } = require("./helpers");
const P = require("../services/traditions/panchang");
const Pages = require("../services/traditions/panchangPages");
const { sitemapEntries } = require("../services/discovery/engine");

let api;
let site;
before(async () => {
    api = await start();
    site = api.base.replace(/\/api$/, "");
});
after(async () => { await api.stop(); });

const get = async (p, opts = {}) => {
    const res = await fetch(site + p, { redirect: "manual", ...opts });
    return { status: res.status, headers: res.headers, text: await res.text() };
};
const ld = (html) => JSON.parse((html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1] || "null");
const KOLKATA = Pages.BY_SLUG.get("kolkata");

test("panchang: Kolkata on 30 December 2026 matches the published almanac to the minute", () => {
    const ymd = "2026-12-30";
    const d = P.day(ymd, KOLKATA.lat, KOLKATA.lon);
    assert.equal(d.weekday, "Wednesday");
    assert.equal(P.timeText(d.sunrise, ymd, true), "6:16 am");
    assert.deepEqual([d.tithi[0].paksha, d.tithi[0].name, P.timeText(d.tithi[0].end, ymd)], ["Krishna", "Saptami", "12:36 pm"]);
    assert.deepEqual([d.nakshatra[0].name, P.timeText(d.nakshatra[0].end, ymd)], ["Uttara Phalguni", "3:36 pm"]);
    assert.deepEqual([d.yoga[0].name, P.timeText(d.yoga[0].end, ymd)], ["Saubhagya", "1:41 pm"]);
    assert.deepEqual([d.karana[0].name, P.timeText(d.karana[0].end, ymd)], ["Bava", "12:36 pm"]);
    assert.equal(P.timeText(d.rahuKalam.start, ymd, true), "11:39 am");
    assert.deepEqual(d.month, { amanta: "Margashirsha", purnimanta: "Pausha", adhika: false });
    assert.deepEqual(d.samvat, { vikram: 2083, shaka: 1948 });
    // Wednesday: Rahu Kalam is the fifth eighth of the daytime, and Abhijit is not observed.
    assert.equal(d.rahuKalam.start.getTime() - d.sunrise.getTime(), Math.round(4 * d.dayLength / 8));
    assert.equal(d.abhijit.wednesday, true);
});

test("panchang: an adhika month keeps its name through both fortnights, in both reckonings (Adhika Jyeshtha 2026)", async () => {
    // As the published almanac shows for Kolkata: 10 May 2026 is Vaishakha (amanta) / Jyeshtha (purnimanta);
    // 25 May and 8 June 2026 are Adhika Jyeshtha in both.
    assert.deepEqual(P.day("2026-05-10", KOLKATA.lat, KOLKATA.lon).month, { amanta: "Vaishakha", purnimanta: "Jyeshtha", adhika: false });
    assert.deepEqual(P.day("2026-05-25", KOLKATA.lat, KOLKATA.lon).month, { amanta: "Jyeshtha", purnimanta: "Jyeshtha", adhika: true });
    assert.deepEqual(P.day("2026-06-08", KOLKATA.lat, KOLKATA.lon).month, { amanta: "Jyeshtha", purnimanta: "Jyeshtha", adhika: true });
    const r = await get("/panchang/kolkata/2026-06-08");
    assert.match(r.text, /Adhika Jyeshtha, in both the amanta/);
    const m = Pages.monthRows(KOLKATA, "2026-06");
    assert.ok(!m.some((row) => row.notes.some((n) => /Ashadha begins \(purnimanta\)/.test(n) && row.date < "2026-06-15")), "no purnimanta Ashadha inside the adhika month");
});

test("panchang: a nakshatra that lasts past the next sunrise has no end time, as almanacs show 'full night'", () => {
    const delhi = Pages.BY_SLUG.get("delhi");
    const d = P.day("2027-06-21", delhi.lat, delhi.lon);
    assert.equal(d.nakshatra.length, 1);
    assert.equal(d.nakshatra[0].name, "Uttara Ashadha");
    assert.equal(d.nakshatra[0].end, null);
});

test("panchang: the Sun enters Makara before sunrise on 15 January 2027 in Kolkata, and a skipped tithi is named", () => {
    const rows = Pages.monthRows(KOLKATA, "2027-01");
    assert.equal(rows.length, 31);
    const sankranti = rows.filter((r) => r.sankranti);
    assert.deepEqual(sankranti.map((r) => [r.date, r.sankranti.name]), [["2027-01-14", "Makara"]]);
    assert.ok(rows.some((r) => r.skippedTithi), "a tithi that is at no sunrise is reported");
    // Each tithi at sunrise follows the one before by one, or by two when one was skipped.
    for (let i = 1; i < rows.length; i++) {
        const step = (rows[i].tithi.index - rows[i - 1].tithi.index + 30) % 30;
        assert.ok(step === 0 || step === 1 || (step === 2 && rows[i - 1].skippedTithi), `${rows[i].date}: step ${step}`);
    }
});

test("panchang: dates and cities outside the pages answer 404 noindex; a city's capitalised address redirects", async () => {
    for (const p of ["/panchang/atlantis", "/panchang/kolkata/2024-12-31", "/panchang/kolkata/2029-01-01", "/panchang/kolkata/2027-02-30", "/panchang/kolkata/2027-13", "/panchang/kolkata/tomorrow", "/panchang/kolkata/2027-01-01/extra", "/panchang/sitemap-2020-01.xml"]) {
        const r = await get(p);
        assert.equal(r.status, 404, p);
        assert.match(r.text, /<meta name="robots" content="noindex, follow">/, p);
    }
    const r = await get("/panchang/Kolkata/2027-01-01");
    assert.equal(r.status, 301);
    assert.equal(r.headers.get("location"), "/panchang/kolkata/2027-01-01");
});

test("panchang: a day page is complete HTML with the city's own figures, structured data and long caching", async () => {
    const r = await get("/panchang/kolkata/2026-12-30");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/html/);
    assert.match(r.headers.get("cache-control"), /s-maxage=604800/);
    assert.match(r.headers.get("content-security-policy"), /script-src 'self'/);
    assert.match(r.text, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/panchang\/kolkata\/2026-12-30">/);
    assert.match(r.text, /<meta name="robots" content="index, follow">/);
    assert.match(r.text, /<title>Kolkata Panchang, 30 December 2026: Tithi, Nakshatra, Rahu Kalam \| Sambandh<\/title>/);
    assert.match(r.text, /<h1>Kolkata Panchang for Wednesday, 30 December 2026<\/h1>/);
    assert.match(r.text, /At sunrise in Kolkata, 6:16 am, it is Margashirsha Krishna Saptami \(Pausha in the purnimanta reckoning\); the tithi ends at 12:36 pm\./);
    assert.match(r.text, /Krishna Saptami until 12:36 pm, then Krishna Ashtami/);
    assert.match(r.text, /Abhijit Muhurta<\/th><td>[^<]+; traditionally not observed on Wednesdays/);
    assert.match(r.text, /does not mark a day as auspicious or inauspicious/);
    assert.match(r.text, /href="\/panchang\/kolkata\/2026-12-29"/);
    assert.match(r.text, /href="\/panchang\/kolkata\/2026-12-31"/);
    assert.match(r.text, /href="\/panchang\/kolkata\/2026-12"/);
    assert.match(r.text, /GeoNames<\/a> \(<a href="https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/"/);
    assert.match(r.text, /Howrah/, "the towns the page serves are named");
    const graph = ld(r.text)["@graph"];
    const webPage = graph.find((x) => x["@type"] === "WebPage");
    assert.equal(webPage.about["@type"], "City");
    assert.equal(webPage.about.geo.latitude, KOLKATA.lat);
    assert.equal(graph.find((x) => x["@type"] === "BreadcrumbList").itemListElement.length, 5);
});

test("panchang: pages differ by place and by date, not only by name", async () => {
    const a = await get("/panchang/kolkata/2027-03-01");
    const b = await get("/panchang/mumbai/2027-03-01");
    const c = await get("/panchang/kolkata/2027-03-02");
    const lead = (h) => (h.match(/<p class="lead">([^<]+)<\/p>/) || [])[1];
    const sunrise = (h) => (h.match(/Sunrise<\/th><td>([^<]+)<\/td>/) || [])[1];
    assert.notEqual(sunrise(a.text), sunrise(b.text));
    assert.notEqual(lead(a.text), lead(c.text));
    assert.notEqual(lead(a.text).replace(/Kolkata/g, ""), lead(b.text).replace(/Mumbai/g, ""));
});

test("panchang: month, city, index and method pages", async () => {
    const m = await get("/panchang/kolkata/2027-01");
    assert.equal(m.status, 200);
    assert.match(m.text, /<h1>Kolkata Panchang for January 2027<\/h1>/);
    assert.equal((m.text.match(/<a href="\/panchang\/kolkata\/2027-01-\d\d">/g) || []).length, 31);
    assert.match(m.text, /The Sun enters Makara on 14 January 2027\./);
    assert.match(m.text, /Makara Sankranti/);
    const city = await get("/panchang/kolkata");
    assert.equal(city.status, 200);
    assert.match(city.headers.get("cache-control"), /s-maxage=([1-9]\d{0,3})\b/);
    assert.match(city.text, /<h1>Kolkata Panchang<\/h1>/);
    assert.match(city.text, /Today and the next six days/);
    const index = await get("/panchang");
    assert.equal(index.status, 200);
    assert.match(index.text, new RegExp(`<h1>Panchang for ${Pages.CITIES.length} Indian cities</h1>`));
    for (const c of Pages.CITIES) assert.ok(index.text.includes(`href="/panchang/${c.slug}"`), c.slug);
    const method = await get("/panchang/method");
    assert.equal(method.status, 200);
    assert.match(method.text, /Lahiri/);
    assert.match(method.text, /do not give festival dates/);
});

test("panchang: every city has its own address and no two cities are within 50 km", () => {
    const slugs = new Set(Pages.CITIES.map((c) => c.slug));
    assert.equal(slugs.size, Pages.CITIES.length);
    for (const c of Pages.CITIES) assert.match(c.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const c of Pages.CITIES) {
        const n = Pages.nearest(c, 1)[0];
        const r = Math.PI / 180;
        const h = Math.sin(((n.lat - c.lat) * r) / 2) ** 2 + Math.cos(c.lat * r) * Math.cos(n.lat * r) * Math.sin(((n.lon - c.lon) * r) / 2) ** 2;
        assert.ok(2 * 6371 * Math.asin(Math.sqrt(h)) >= 50, `${c.slug} and ${n.slug}`);
    }
});

test("panchang: the sitemaps list the current month and the five after it, every address once", async () => {
    const now = new Date();
    const months = Pages.sitemapMonths(now);
    assert.equal(months.length, Pages.SITEMAP_MONTHS);
    const index = await get("/sitemap.xml");
    for (const p of ["/panchang/sitemap.xml", "/panchang/sitemap-months.xml", ...months.map((m) => `/panchang/sitemap-${m}.xml`)]) assert.ok(index.text.includes(`${site}${p}</loc>`), p);
    // robots.txt as the live site serves it (on 127.0.0.1 it shuts everything, like a preview).
    let robots = "";
    require("../services/pen/pages").robots({ get: (h) => (h === "host" ? "www.sambandh.online" : ""), protocol: "https" }, { set() {}, send(b) { robots = b; } });
    assert.match(robots, /\nSitemap: https?:\/\/[^\n]+\/panchang\/sitemap\.xml\n/);
    const locs = (x) => [...x.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const pages = locs((await get("/panchang/sitemap.xml")).text);
    assert.equal(pages.length, 2 + Pages.CITIES.length + Pages.calendarPaths().length);
    assert.equal(new Set(pages).size, pages.length);
    for (const p of ["/panchang/tithi", "/panchang/tithi/ekadashi/2027", "/panchang/nakshatra", "/panchang/nakshatra/purva-bhadrapada/2028"]) assert.ok(pages.includes(`${site}${p}`), p);
    const monthPages = locs((await get("/panchang/sitemap-months.xml")).text);
    assert.equal(monthPages.length, Pages.CITIES.length * months.length);
    const days = locs((await get(`/panchang/sitemap-${months[1]}.xml`)).text);
    const [y, mo] = months[1].split("-").map(Number);
    assert.equal(days.length, Pages.CITIES.length * new Date(Date.UTC(y, mo, 0)).getUTCDate());
    assert.equal(new Set(days).size, days.length);
    const sample = await get(days[days.length - 1].replace(site, ""));
    assert.equal(sample.status, 200);
    const after = await get(`/panchang/sitemap-${Pages.addMonths(months[months.length - 1], 1)}.xml`);
    assert.equal(after.status, 404);
    const counts = Pages.listedCount(now);
    assert.ok(counts.pages + counts.days >= 50000, `listed ${counts.pages + counts.days}`);
});

test("panchang: when each tithi and nakshatra begins and ends, year by year", async () => {
    const t27 = Pages.yearPeriods("tithi", 2027);
    for (let i = 1; i < t27.length; i++) assert.equal(t27[i].start.getTime(), t27[i - 1].end.getTime(), "each tithi begins as the last ends");
    assert.equal(t27.filter((x) => x.index === 10 || x.index === 25).length, 25);
    const purnima = t27.filter((x) => x.index === 14);
    assert.equal(purnima.length, 12);
    assert.deepEqual([P.timeText(purnima[0].start), P.timeText(purnima[0].end)], ["9:30 pm", "5:47 pm"]);
    // The same moment as the day page: Krishna Saptami ends at 12:36 pm on 30 December 2026.
    const d = P.day("2026-12-30", KOLKATA.lat, KOLKATA.lon);
    assert.ok(Pages.yearPeriods("tithi", 2026).some((x) => x.index === 21 && Math.abs(x.end - d.tithi[0].end) < 5000));
    const n27 = Pages.yearPeriods("nakshatra", 2027);
    for (let i = 1; i < n27.length; i++) assert.equal(n27[i].index, (n27[i - 1].index + 1) % 27, "the Moon moves through the nakshatras in order");

    const index = await get("/panchang/tithi");
    assert.equal(index.status, 200);
    for (const x of Pages.TITHI_PAGES) assert.ok(index.text.includes(`href="/panchang/tithi/${x.slug}"`), x.slug);
    const hub = await get("/panchang/tithi/ekadashi");
    assert.equal(hub.status, 200);
    assert.match(hub.text, /<h1>Ekadashi dates<\/h1>/);
    assert.match(hub.headers.get("cache-control"), /s-maxage=\d+/);
    const year = await get("/panchang/tithi/ekadashi/2027");
    assert.equal(year.status, 200);
    assert.equal(year.headers.get("cache-control"), Pages.DAY_CACHE);
    assert.match(year.text, /Ekadashi begins 25 times in 2027/);
    assert.match(year.text, /Pausha Shukla Ekadashi/);
    assert.match(year.text, /Margashirsha Krishna Ekadashi<small>Pausha in the purnimanta reckoning<\/small>/);
    assert.match(year.text, /<link rel="canonical" href="[^"]+\/panchang\/tithi\/ekadashi\/2027">/);
    assert.equal(ld(year.text)["@graph"][0].temporalCoverage, "2027");
    const adhika = await get("/panchang/tithi/ekadashi/2026");
    assert.match(adhika.text, /Adhika Jyeshtha Shukla Ekadashi/);
    assert.match(adhika.text, /2026 has an adhika \(extra\) month, Jyeshtha/);

    const krittika = await get("/panchang/nakshatra/krittika");
    assert.equal(krittika.status, 200);
    assert.match(krittika.text, /from 26°&nbsp;40′&nbsp;Mesha to 10°&nbsp;00′&nbsp;Vrishabha in the sidereal zodiac, across Mesha and Vrishabha/);
    assert.match(krittika.text, /26°&nbsp;40′&nbsp;Mesha to 10°&nbsp;00′&nbsp;Vrishabha \(sidereal/);
    assert.match(krittika.text, /pada 1 in Mesha \(Aries\), padas 2 to 4 in Vrishabha \(Taurus\)/);
    assert.match(krittika.text, /Rakshasa gana, Sheep yoni, Antya nadi/);
    const ashlesha = await get("/panchang/nakshatra/ashlesha");
    assert.match(ashlesha.text, /16°&nbsp;40′&nbsp;Karka to 30°&nbsp;00′&nbsp;Karka/);
    const rohini = await get("/panchang/nakshatra/rohini/2027");
    assert.match(rohini.text, /The Moon enters Rohini 13 times in 2027/);

    assert.equal((await get("/panchang/tithi/ekadasi")).status, 404);
    assert.equal((await get("/panchang/tithi/ekadashi/2030")).status, 404);
    assert.equal((await get("/panchang/nakshatra/rohini/27")).status, 404);
    const moved = await get("/panchang/tithi/Ekadashi/2027");
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get("location"), "/panchang/tithi/ekadashi/2027");
    const movedN = await get("/panchang/nakshatra/Purva-Phalguni");
    assert.equal(movedN.status, 301);
    assert.equal(movedN.headers.get("location"), "/panchang/nakshatra/purva-phalguni");

    // The day page links to the year of its tithi and nakshatra.
    const day = await get("/panchang/kolkata/2026-12-30");
    assert.match(day.text, /href="\/panchang\/tithi\/saptami\/2026"/);
    assert.match(day.text, /href="\/panchang\/nakshatra\/uttara-phalguni\/2026"/);
});

test("panchang: the discovery engine reads the panchang's fixed sitemap but not the rolling ones", async () => {
    const { maps, entries } = await sitemapEntries(site, fetch);
    assert.ok(maps.includes(`${site}/panchang/sitemap.xml`));
    assert.ok(!maps.some((m) => /\/panchang\/sitemap-(months|\d{4}-\d{2})\.xml$/.test(m)));
    assert.ok(entries.has(`${site}/panchang/kolkata`));
    assert.ok(![...entries.keys()].some((u) => /\/panchang\/[a-z0-9-]+\/\d{4}-\d{2}/.test(u)));
});
