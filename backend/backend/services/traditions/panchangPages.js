/**
 * HTML for the public panchang pages (routes/panchangPages.js) and their sitemaps. Every figure on these
 * pages is calculated (services/traditions/panchang.js) for the city's coordinates: nothing is copied from
 * another almanac, and no day is called auspicious or inauspicious.
 *
 *   /panchang                       the cities, by state, and today's sunrise in the largest
 *   /panchang/method                how the figures are calculated, the conventions, and how they were checked
 *   /panchang/<city>                today and the next days in one city, and its months
 *   /panchang/<city>/<yyyy-mm>      a month: sunrise, sunset, tithi and nakshatra at sunrise, each day
 *   /panchang/<city>/<yyyy-mm-dd>   a day: the five elements with their end times, Sun and Moon, the periods
 *
 * Which cities: data/kb/panchang-cities.json (scripts/build-panchang-cities.js): one city per 50 km, because
 * the elements change at the same moment everywhere and only sunrise and sunset differ between places.
 * Dates: FIRST to LAST are served. The sitemaps list the current month and the five after it
 * (SITEMAP_MONTHS), which is what people look up; the other dates are reachable from the month pages.
 */
const P = require("./panchang");
const R = require("../discovery/render");
const CITIES = require("../../data/kb/panchang-cities.json");

const SITE = "Sambandh";
const FIRST = "2025-01-01";
const LAST = "2028-12-31";
/** When the calculation or these pages last changed: the sitemaps' lastmod. */
const UPDATED = "2026-12-30";
const SITEMAP_MONTHS = 6;
const DAY_CACHE = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000";
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const GUIDES = [
    ["/guides/guna-milan-explained", "Guna Milan explained: what the 36 points measure"],
    ["/guides/manglik-explained", "Manglik dosha explained"],
    ["/guides/when-horoscopes-dont-match", "When horoscopes don't match"],
];

const BY_SLUG = new Map(CITIES.map((c) => [c.slug, c]));
const esc = R.esc;

// ---------------- Dates ----------------

const pad = (n) => String(n).padStart(2, "0");
const ymdOf = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (ymd) => new Date(`${ymd}T00:00:00Z`);
const addDays = (ymd, n) => ymdOf(new Date(utc(ymd).getTime() + n * 86400000));
/** Today's date in India. */
const todayIst = (now = new Date()) => ymdOf(new Date(now.getTime() + 5.5 * 3600000));
const validDay = (ymd) => /^\d{4}-\d{2}-\d{2}$/.test(ymd) && !Number.isNaN(utc(ymd).getTime()) && ymdOf(utc(ymd)) === ymd && ymd >= FIRST && ymd <= LAST;
const validMonth = (ym) => /^\d{4}-(0[1-9]|1[0-2])$/.test(ym) && ym >= FIRST.slice(0, 7) && ym <= LAST.slice(0, 7);
const monthOf = (ymd) => ymd.slice(0, 7);
const addMonths = (ym, n) => {
    const [y, m] = ym.split("-").map(Number);
    const t = y * 12 + (m - 1) + n;
    return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
};
const daysIn = (ym) => {
    const [y, m] = ym.split("-").map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const monthText = (ym) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const dateText = (ymd) => `${Number(ymd.slice(8, 10))} ${MONTH_NAMES[Number(ymd.slice(5, 7)) - 1]} ${ymd.slice(0, 4)}`;
const weekdayOf = (ymd) => P.WEEKDAYS[utc(ymd).getUTCDay()];
/** Seconds until the next midnight in India: how long a page that shows "today" may be cached. */
const untilIstMidnight = (now = new Date()) => {
    const next = utc(addDays(todayIst(now), 1)).getTime() - 5.5 * 3600000;
    return Math.max(60, Math.floor((next - now.getTime()) / 1000));
};
const todayCache = (now = new Date()) => {
    const s = Math.min(3600, untilIstMidnight(now));
    return `public, max-age=${Math.min(600, s)}, s-maxage=${s}`;
};
/** The months the sitemaps list: this month and the next SITEMAP_MONTHS - 1, within the served range. */
const sitemapMonths = (now = new Date()) => Array.from({ length: SITEMAP_MONTHS }, (_, i) => addMonths(monthOf(todayIst(now)), i)).filter(validMonth);

// ---------------- Places ----------------

const km = (a, b) => {
    const r = Math.PI / 180;
    const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const nearest = (city, n = 8) => CITIES.filter((c) => c.slug !== city.slug).map((c) => ({ c, d: km(city, c) })).sort((a, b) => a.d - b.d).slice(0, n).map((x) => x.c);
const byState = () => {
    const m = new Map();
    for (const c of CITIES) {
        const s = c.state || "Other places";
        if (!m.has(s)) m.set(s, []);
        m.get(s).push(c);
    }
    for (const list of m.values()) list.sort((a, b) => a.name.localeCompare(b.name, "en"));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "en"));
};
const stateId = (s) => `state-${String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`;
const coords = (c) => `${Math.abs(c.lat).toFixed(2)}° ${c.lat >= 0 ? "N" : "S"}, ${Math.abs(c.lon).toFixed(2)}° ${c.lon >= 0 ? "E" : "W"}`;
const cityLabel = (c) => (c.formerly ? `${c.name} (${c.formerly})` : c.name);
// The largest cities, for /panchang's table of today's sunrise (the list is sorted largest first).
const LARGEST = CITIES.slice(0, 10);

// ---------------- Text ----------------

const t = (d, ymd) => P.timeText(d, ymd);
const tr = (d, ymd) => P.timeText(d, ymd, true);
const span = (a, b, ymd) => `${tr(a, ymd)} to ${tr(b, ymd)}`;
const tithiLabel = (x) => (x.index === 14 ? "Purnima (full moon)" : x.index === 29 ? "Amavasya (new moon)" : `${x.paksha} ${x.name}`);
/** "A until 12:36 pm, then B until 4:12 am on 31 Dec, then C". The last continues past the next sunrise. */
const sequence = (list, ymd, label = (x) => x.name) => {
    if (list.length === 1) return `${label(list[0])}, all day and night (until after the next sunrise)`;
    return list.map((x, i) => (x.end ? `${i ? "then " : ""}${label(x)} until ${t(x.end, ymd)}` : `then ${label(x)}`)).join(", ");
};
const duration = (ms) => {
    const m = Math.round(ms / 60000);
    return `${Math.floor(m / 60)} h ${m % 60} min`;
};
const lunarMonthText = (month) => `${month.adhika ? "Adhika " : ""}${month.amanta}`;
// An adhika month is adhika in both reckonings (it is one whole lunation from new moon to new moon).
const purnimantaText = (month) => `${month.adhika ? "Adhika " : ""}${month.purnimanta}`;

// ---------------- Page parts ----------------

const crumbsHtml = (items) => `<nav class="crumbs" aria-label="Breadcrumb"><ol>${items.map((c, i) => `<li>${i === items.length - 1 ? `<span aria-current="page">${esc(c.name)}</span>` : `<a href="${esc(c.path)}">${esc(c.name)}</a>`}</li>`).join("")}</ol></nav>`;
const crumbsLd = (o, items) => ({ "@type": "BreadcrumbList", itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${o}${c.path}` })) });
const publisher = (o) => ({ "@type": "Organization", "@id": `${o}/#organization`, name: SITE, url: `${o}/`, logo: { "@type": "ImageObject", url: `${o}/icons/icon-512.png` } });
const placeLd = (c) => ({ "@type": "City", name: c.name, containedInPlace: c.state ? { "@type": "State", name: c.state } : undefined, geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon } });
const pageLd = (o, canonical, name, description, crumbs, extra = {}) => ({
    "@context": "https://schema.org",
    "@graph": [
        { "@type": "WebPage", "@id": `${canonical}#page`, url: canonical, name, description, inLanguage: "en-IN", dateModified: UPDATED, isPartOf: { "@type": "WebSite", name: SITE, url: `${o}/` }, publisher: { "@id": `${o}/#organization` }, ...extra },
        crumbsLd(o, crumbs),
        publisher(o),
    ],
});
const table = (caption, rows) => `<table><caption>${esc(caption)}</caption><tbody>${rows.map(([h, v]) => `<tr><th scope="row">${esc(h)}</th><td>${v}</td></tr>`).join("")}</tbody></table>`;
const linkList = (items) => `<ul>${items.map(([href, text]) => `<li><a href="${esc(href)}">${esc(text)}</a></li>`).join("")}</ul>`;
const credits = `<p class="sources">Calculated by ${SITE} for the coordinates of each city: positions of the Sun and the Moon from <a href="https://github.com/cosinekitty/astronomy" rel="noopener">Astronomy Engine</a> (MIT licence); places and coordinates from <a href="https://www.geonames.org/" rel="noopener">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>). <a href="/panchang/method">How the figures are calculated and checked</a>.</p>`;
const muhurtaNote = `<p>This page does not mark a day as auspicious or inauspicious. For a wedding or another ceremony, families usually choose the muhurta with their priest or astrologer, who also weighs things this page does not show, such as the couple's charts and their family's tradition.</p>`;
const page = ({ req, title, description, path, crumbs, body, ldExtra }) => {
    const o = R.origin(req);
    const canonical = `${o}${path}`;
    return R.layout({ title, description, canonical, ld: pageLd(o, canonical, title.replace(/ \| Sambandh$/, ""), description, crumbs, ldExtra), body: `<main>${crumbsHtml(crumbs)}<article>${body}</article></main>` });
};

// ---------------- Day ----------------

const dayPage = ({ req, city, ymd }) => {
    const d = P.day(ymd, city.lat, city.lon);
    const month = monthOf(ymd);
    const first = d.tithi[0];
    const nak = d.nakshatra[0];
    const lunar = `${lunarMonthText(d.month)} ${first.index === 14 || first.index === 29 ? first.name : `${first.paksha} ${first.name}`}`;
    const tithiEnd = first.end ? `the tithi ends at ${t(first.end, ymd)}` : "the tithi lasts until after the next sunrise";
    const nakText = nak.end ? `${nak.name} nakshatra until ${t(nak.end, ymd)}` : `${nak.name} nakshatra all day and night`;
    const purn = d.month.purnimanta !== d.month.amanta ? ` (${purnimantaText(d.month)} in the purnimanta reckoning)` : "";
    const lead = `At sunrise in ${cityLabel(city)}, ${tr(d.sunrise)}, it is ${lunar}${purn}; ${tithiEnd}. The Moon is in ${nakText}, and Rahu Kalam is from ${span(d.rahuKalam.start, d.rahuKalam.end)}.`;
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: city.name, path: `/panchang/${city.slug}` }, { name: monthText(month), path: `/panchang/${city.slug}/${month}` }, { name: dateText(ymd), path: `/panchang/${city.slug}/${ymd}` }];
    const sunSign = d.sunSign.length > 1 ? `${sequence(d.sunSign, ymd, (x) => `${x.name} (${x.english})`)}: the Sun changes sign (${d.sunSign[1].name} Sankranti)` : `${d.sunSign[0].name} (${d.sunSign[0].english})`;
    const glance = table(`Panchang for ${city.name}, ${d.weekday} ${dateText(ymd)}`, [
        ["Vara (weekday)", `${esc(d.vara)} (${esc(d.weekday)})`],
        ["Tithi", esc(sequence(d.tithi, ymd, tithiLabel))],
        ["Nakshatra", esc(sequence(d.nakshatra, ymd, (x) => (x === nak ? `${x.name} (pada ${d.padaAtSunrise} at sunrise)` : x.name)))],
        ["Yoga", esc(sequence(d.yoga, ymd))],
        ["Karana", esc(sequence(d.karana, ymd))],
        ["Paksha", `${esc(d.paksha)} paksha (${d.paksha === "Shukla" ? "waxing Moon" : "waning Moon"})`],
        ["Lunar month", d.month.purnimanta === d.month.amanta
            ? `${esc(lunarMonthText(d.month))}, in both the amanta (new moon to new moon) and the purnimanta (full moon to full moon) reckoning`
            : `${esc(lunarMonthText(d.month))} (amanta, new moon to new moon); ${esc(purnimantaText(d.month))} (purnimanta, full moon to full moon)`],
        ["Samvat", `Vikram Samvat ${d.samvat.vikram}; Shaka Samvat ${d.samvat.shaka}`],
    ]);
    const sunMoon = table(`Sunrise, sunset, moonrise and moonset in ${city.name}`, [
        ["Sunrise", esc(tr(d.sunrise, ymd))],
        ["Sunset", esc(tr(d.sunset, ymd))],
        ["Length of the day", esc(duration(d.dayLength))],
        ["Next sunrise", esc(tr(d.nextSunrise, ymd))],
        ["Moonrise", d.moonrise ? `about ${esc(tr(d.moonrise, ymd))}` : "No moonrise on this date"],
        ["Moonset", d.moonset ? `about ${esc(tr(d.moonset, ymd))}` : "No moonset on this date"],
        ["Sun sign (sidereal)", esc(sunSign)],
        ["Moon sign (sidereal)", esc(sequence(d.moonSign, ymd, (x) => `${x.name} (${x.english})`))],
    ]);
    const periods = table(`Rahu Kalam and the other periods of the day in ${city.name}`, [
        ["Rahu Kalam", esc(span(d.rahuKalam.start, d.rahuKalam.end, ymd))],
        ["Yamaganda", esc(span(d.yamaganda.start, d.yamaganda.end, ymd))],
        ["Gulika Kalam", esc(span(d.gulikaKalam.start, d.gulikaKalam.end, ymd))],
        ["Abhijit Muhurta", `${esc(span(d.abhijit.start, d.abhijit.end, ymd))}${d.abhijit.wednesday ? "; traditionally not observed on Wednesdays" : ""}`],
    ]);
    const prev = addDays(ymd, -1);
    const next = addDays(ymd, 1);
    const pager = `<nav class="pager" aria-label="Other days">${validDay(prev) ? `<a rel="prev" href="/panchang/${esc(city.slug)}/${prev}">Previous day, ${esc(dateText(prev))}</a>` : ""}${validDay(next) ? `<a rel="next" href="/panchang/${esc(city.slug)}/${next}">Next day, ${esc(dateText(next))}</a>` : ""}<a href="/panchang/${esc(city.slug)}/${month}">${esc(city.name)}, ${esc(monthText(month))}</a></nav>`;
    const also = city.also.length ? `<p>Sunrise and sunset in ${esc(city.also.join(", "))} are within ${city.alsoWithin} minute${city.alsoWithin === 1 ? "" : "s"} of the times on this page, so it serves these places too.</p>` : "";
    const body = `<p class="kicker">Panchang · ${esc(city.state || "India")}</p>
<h1>${esc(city.name)} Panchang for ${esc(d.weekday)}, ${esc(dateText(ymd))}</h1>
<p class="lead">${esc(lead)}</p>
<p class="byline">Calculated for ${esc(cityLabel(city))} (${esc(coords(city))}), in Indian Standard Time. <a href="/panchang/method">How it is calculated</a></p>
${pager}
<h2 id="elements">The five elements</h2>
${glance}
<p>A tithi, nakshatra, yoga or karana changes at the same moment everywhere, so its end time is the same in every Indian city. Each is named as it stands at sunrise, the start of the day in the traditional reckoning, with the time it ends.</p>
<h2 id="sun-moon">Sun and Moon</h2>
${sunMoon}
<h2 id="periods">Periods of the day</h2>
${periods}
<p>These depend on ${esc(city.name)}'s own sunrise and sunset: the daytime is divided into eight equal parts, and which part is Rahu Kalam, Yamaganda or Gulika Kalam depends on the weekday. Abhijit is the eighth of the fifteen muhurtas of the daytime. Many families avoid beginning new work in Rahu Kalam; others do not follow it.</p>
<section class="box" aria-labelledby="about-h"><h2 id="about-h">About these figures</h2>
<p>Times are to the minute and can differ by a minute from printed almanacs, which use slightly different conventions; moonrise and moonset can differ by a few minutes. Months are given in both the amanta reckoning (used in most of South and West India) and the purnimanta reckoning (used in most of North India).</p>
${muhurtaNote}
${also}
</section>
<h2 id="other-cities">${esc(dateText(ymd))} in other cities</h2>
${linkList(nearest(city).map((c) => [`/panchang/${c.slug}/${ymd}`, `${c.name} Panchang, ${dateText(ymd)}`]))}
<h2 id="guides">Guides</h2>
${linkList(GUIDES)}
${credits}`;
    const description = `Panchang for ${city.name} on ${d.weekday}, ${dateText(ymd)}: ${tithiLabel(first)}${first.end ? ` until ${t(first.end, ymd)}` : ""}, ${nak.name} nakshatra${nak.end ? ` until ${t(nak.end, ymd)}` : ""}, sunrise ${tr(d.sunrise)}, sunset ${tr(d.sunset)}, Rahu Kalam ${span(d.rahuKalam.start, d.rahuKalam.end)}.`;
    return page({ req, title: `${city.name} Panchang, ${dateText(ymd)}: Tithi, Nakshatra, Rahu Kalam | ${SITE}`, description, path: `/panchang/${city.slug}/${ymd}`, crumbs, body, ldExtra: { about: placeLd(city), temporalCoverage: ymd } });
};

// ---------------- Month ----------------

/** Each day of a month in one city, with what changed: new lunar months, skipped tithis, sankrantis. */
const monthRows = (city, ym) => {
    const rows = [];
    let prev = P.brief(addDays(`${ym}-01`, -1), city.lat, city.lon);
    for (let i = 1; i <= daysIn(ym); i++) {
        const ymd = `${ym}-${pad(i)}`;
        const b = P.brief(ymd, city.lat, city.lon);
        const notes = [];
        // An amanta month begins at the new moon (the tithi count starts again); a purnimanta month at the full moon.
        if (b.tithi.index < prev.tithi.index) notes.push(`${lunarMonthText(P.monthAt(b.sunrise))} begins (amanta)`);
        if (b.tithi.index >= 15 && prev.tithi.index < 15) {
            const m = P.monthAt(b.sunrise);
            // The dark fortnight of an adhika month continues it; only a new purnimanta month is noted.
            if (!m.adhika) notes.push(`${m.purnimanta} begins (purnimanta)`);
        }
        if (b.skippedTithi) notes.push(`${b.skippedTithi} begins and ends before the next sunrise`);
        if (b.sankranti) notes.push(`The Sun enters ${b.sankranti.name} (${b.sankranti.english}) before the next sunrise: ${b.sankranti.name} Sankranti`);
        rows.push({ ...b, notes });
        prev = b;
    }
    return rows;
};

const monthPage = ({ req, city, ym }) => {
    const rows = monthRows(city, ym);
    const first = rows[0];
    const last = rows[rows.length - 1];
    const on = (pred) => rows.filter(pred).map((r) => Number(r.date.slice(8, 10)));
    const days = (list) => {
        const o = list.map(ordinal);
        return o.length > 1 ? `${o.slice(0, -1).join(", ")} and ${o[o.length - 1]}` : o.join("");
    };
    const purnima = on((r) => r.tithi.index === 14);
    const amavasya = on((r) => r.tithi.index === 29);
    const ekadashi = on((r) => r.tithi.index === 10 || r.tithi.index === 25);
    const sankranti = rows.filter((r) => r.sankranti);
    const name = monthText(ym);
    const bits = [`In ${cityLabel(city)}, sunrise moves from ${tr(first.sunrise)} on 1 ${MONTH_NAMES[Number(ym.slice(5)) - 1]} to ${tr(last.sunrise)} on ${dateText(last.date)}, and sunset from ${tr(first.sunset)} to ${tr(last.sunset)}.`];
    if (purnima.length) bits.push(`Purnima is the tithi at sunrise on the ${days(purnima)}${amavasya.length ? `, and Amavasya on the ${days(amavasya)}` : ""}.`);
    else if (amavasya.length) bits.push(`Amavasya is the tithi at sunrise on the ${days(amavasya)}.`);
    if (ekadashi.length) bits.push(`Ekadashi is the tithi at sunrise on the ${days(ekadashi)}; the day a fast is kept can differ by a day by tradition.`);
    if (sankranti.length) bits.push(sankranti.map((r) => `The Sun enters ${r.sankranti.name} on ${dateText(r.date)}.`).join(" "));
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: city.name, path: `/panchang/${city.slug}` }, { name, path: `/panchang/${city.slug}/${ym}` }];
    const prevM = addMonths(ym, -1);
    const nextM = addMonths(ym, 1);
    const pager = `<nav class="pager" aria-label="Other months">${validMonth(prevM) ? `<a rel="prev" href="/panchang/${esc(city.slug)}/${prevM}">${esc(monthText(prevM))}</a>` : ""}<a href="/panchang/${esc(city.slug)}">${esc(city.name)} Panchang</a>${validMonth(nextM) ? `<a rel="next" href="/panchang/${esc(city.slug)}/${nextM}">${esc(monthText(nextM))}</a>` : ""}</nav>`;
    // In India the Sun always rises in the morning and sets in the evening: the columns say "am" and "pm" once.
    const clock = (d, half) => {
        const s = tr(d);
        return s.endsWith(` ${half}`) ? s.slice(0, -3) : s;
    };
    const tableHtml = `<div class="scroll"><table class="cal"><caption>Each day in ${esc(city.name)}, ${esc(name)}: sunrise, sunset, and the tithi and nakshatra as they stand at sunrise</caption><thead><tr><th scope="col">Date</th><th scope="col">Sunrise (am)</th><th scope="col">Sunset (pm)</th><th scope="col">Tithi at sunrise</th><th scope="col">Nakshatra at sunrise</th></tr></thead><tbody>${rows.map((r) => {
        const dd = Number(r.date.slice(8, 10));
        const wd = WEEKDAY_SHORT[utc(r.date).getUTCDay()];
        return `<tr><th scope="row" class="nowrap"><a href="/panchang/${esc(city.slug)}/${r.date}">${wd} ${dd}</a></th><td class="nowrap">${esc(clock(r.sunrise, "am"))}</td><td class="nowrap">${esc(clock(r.sunset, "pm"))}</td><td>${esc(tithiLabel(r.tithi))}${r.notes.length ? `<small>${r.notes.map(esc).join("; ")}</small>` : ""}</td><td>${esc(r.nakshatra.name)}</td></tr>`;
    }).join("")}</tbody></table></div>`;
    const body = `<p class="kicker">Panchang · ${esc(city.state || "India")}</p>
<h1>${esc(city.name)} Panchang for ${esc(name)}</h1>
<p class="lead">${esc(bits.join(" "))}</p>
<p class="byline">Calculated for ${esc(cityLabel(city))} (${esc(coords(city))}), in Indian Standard Time. Each date opens the full panchang for that day, with end times. <a href="/panchang/method">How it is calculated</a></p>
${pager}
${tableHtml}
<section class="box" aria-labelledby="about-h"><h2 id="about-h">About these figures</h2>
<p>The tithi and nakshatra shown are the ones in force at sunrise in ${esc(city.name)}, which is how almanacs name the day. A tithi can begin and end between two sunrises; it is then at no sunrise, and the table says so. Times can differ by a minute from printed almanacs.</p>
${muhurtaNote}
</section>
<h2 id="other-cities">${esc(name)} in other cities</h2>
${linkList(nearest(city).map((c) => [`/panchang/${c.slug}/${ym}`, `${c.name} Panchang, ${name}`]))}
${credits}`;
    const description = `Daily panchang for ${city.name} in ${name}: sunrise, sunset, and the tithi and nakshatra at sunrise for each day${purnima.length ? `; Purnima at sunrise on ${purnima.join(", ")}` : ""}${amavasya.length ? `; Amavasya on ${amavasya.join(", ")}` : ""}.`;
    return page({ req, title: `${city.name} Panchang, ${name}: Daily Tithi and Nakshatra | ${SITE}`, description, path: `/panchang/${city.slug}/${ym}`, crumbs, body, ldExtra: { about: placeLd(city), temporalCoverage: `${ym}-01/${ym}-${pad(daysIn(ym))}` } });
};

// ---------------- City ----------------

const cityPage = ({ req, city, now = new Date() }) => {
    const today = todayIst(now);
    const week = validDay(today) ? Array.from({ length: 7 }, (_, i) => addDays(today, i)).filter(validDay).map((ymd) => P.brief(ymd, city.lat, city.lon)) : [];
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: city.name, path: `/panchang/${city.slug}` }];
    const nowMonth = monthOf(today);
    const months = Array.from({ length: 14 }, (_, i) => addMonths(nowMonth, i - 1)).filter(validMonth);
    const b = week[0];
    const lead = b
        ? `Today, ${weekdayOf(today)} ${dateText(today)}, the Sun rises in ${cityLabel(city)} at ${tr(b.sunrise)} and sets at ${tr(b.sunset)}. At sunrise the tithi is ${tithiLabel(b.tithi)} and the Moon is in ${b.nakshatra.name} nakshatra.`
        : `The panchang for ${cityLabel(city)}, day by day, calculated for the city's own sunrise and sunset.`;
    const weekTable = week.length ? `<h2 id="week">Today and the next six days</h2><table><caption>${esc(city.name)}: the tithi and nakshatra at sunrise</caption><thead><tr><th scope="col">Date</th><th scope="col">Sunrise</th><th scope="col">Tithi at sunrise</th><th scope="col">Nakshatra at sunrise</th></tr></thead><tbody>${week.map((r) => `<tr><th scope="row"><a href="/panchang/${esc(city.slug)}/${r.date}">${esc(r.weekday)}, ${esc(dateText(r.date))}</a></th><td>${esc(tr(r.sunrise))}</td><td>${esc(tithiLabel(r.tithi))}</td><td>${esc(r.nakshatra.name)}</td></tr>`).join("")}</tbody></table>` : "";
    const also = city.also.length ? `<p>Sunrise and sunset in ${esc(city.also.join(", "))} are within ${city.alsoWithin} minute${city.alsoWithin === 1 ? "" : "s"} of ${esc(city.name)}'s, so these pages serve those places too.</p>` : "";
    const body = `<p class="kicker">Panchang · ${esc(city.state || "India")}</p>
<h1>${esc(city.name)} Panchang</h1>
<p class="lead">${esc(lead)}${b ? ` <a href="/panchang/${esc(city.slug)}/${today}">Today's full panchang</a>` : ""}</p>
<p class="byline">Calculated for ${esc(cityLabel(city))} (${esc(coords(city))}), in Indian Standard Time. <a href="/panchang/method">How it is calculated</a></p>
${weekTable}
<h2 id="months">Month by month</h2>
${linkList(months.map((m) => [`/panchang/${city.slug}/${m}`, `${city.name} Panchang, ${monthText(m)}`]))}
<section class="box" aria-labelledby="about-h"><h2 id="about-h">About these pages</h2>
<p>Each day's page gives the tithi, nakshatra, yoga and karana with their end times, sunrise and sunset, moonrise and moonset, the lunar month in both reckonings, and Rahu Kalam, Yamaganda, Gulika Kalam and Abhijit Muhurta for ${esc(city.name)}.</p>
${also}
${muhurtaNote}
</section>
<h2 id="nearby">Nearby cities</h2>
${linkList(nearest(city).map((c) => [`/panchang/${c.slug}`, `${c.name} Panchang`]))}
${credits}`;
    const description = `Panchang for ${city.name}${city.state && city.state !== city.name ? `, ${city.state}` : ""}: today's tithi, nakshatra and Rahu Kalam, the next days, and a calendar for each month, calculated for the city's own sunrise and sunset.`;
    return page({ req, title: `${city.name} Panchang Today: Tithi, Nakshatra, Rahu Kalam | ${SITE}`, description, path: `/panchang/${city.slug}`, crumbs, body, ldExtra: { about: placeLd(city) } });
};

// ---------------- Index and method ----------------

const indexPage = ({ req, now = new Date() }) => {
    const today = todayIst(now);
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }];
    const rows = validDay(today) ? LARGEST.map((c) => ({ c, d: P.day(today, c.lat, c.lon) })) : [];
    const todayTable = rows.length ? `<h2 id="today">Today, ${esc(weekdayOf(today))} ${esc(dateText(today))}</h2><table><caption>Sunrise, sunset and Rahu Kalam in the largest cities</caption><thead><tr><th scope="col">City</th><th scope="col">Sunrise</th><th scope="col">Sunset</th><th scope="col">Rahu Kalam</th></tr></thead><tbody>${rows.map(({ c, d }) => `<tr><th scope="row"><a href="/panchang/${esc(c.slug)}/${today}">${esc(c.name)}</a></th><td>${esc(tr(d.sunrise))}</td><td>${esc(tr(d.sunset))}</td><td>${esc(span(d.rahuKalam.start, d.rahuKalam.end))}</td></tr>`).join("")}</tbody></table><p>At sunrise in ${esc(rows[0].c.name)} the tithi is ${esc(tithiLabel(rows[0].d.tithi[0]))} and the Moon is in ${esc(rows[0].d.nakshatra[0].name)} nakshatra. The tithi and nakshatra change at the same moment everywhere; sunrise, sunset and Rahu Kalam differ from city to city.</p>` : "";
    const states = byState();
    const body = `<p class="kicker">${SITE}</p>
<h1>Panchang for ${CITIES.length} Indian cities</h1>
<p class="lead">The panchang is the Hindu almanac: for each day it gives the tithi (lunar day), nakshatra, yoga, karana and weekday, with sunrise and sunset and the periods worked out from them. These pages calculate it for each city's own coordinates, every day from ${esc(dateText(FIRST))} to ${esc(dateText(LAST))}.</p>
<p class="byline">Calculated by ${SITE}, in Indian Standard Time. <a href="/panchang/method">How the figures are calculated and checked</a></p>
${todayTable}
<h2 id="cities">Cities by state</h2>
<p>${states.map(([s]) => `<a href="#${esc(stateId(s))}">${esc(s)}</a>`).join(" · ")}</p>
${states.map(([s, list]) => `<h3 id="${esc(stateId(s))}">${esc(s)}</h3><p>${list.map((c) => `<a href="/panchang/${esc(c.slug)}">${esc(c.name)}</a>`).join(" · ")}</p>`).join("\n")}
<section class="box" aria-labelledby="about-h"><h2 id="about-h">About these pages</h2>
<p>One city is given for every 50 km or so: within that distance sunrise and sunset differ by a minute or two, and the tithi and nakshatra change at the same moment everywhere. Each city's page names the nearby towns it serves.</p>
${muhurtaNote}
</section>
<h2 id="guides">Guides</h2>
${linkList(GUIDES)}
${credits}`;
    return page({ req, title: `Panchang Today for ${CITIES.length} Indian Cities: Tithi, Nakshatra, Rahu Kalam | ${SITE}`, description: `Daily panchang for ${CITIES.length} Indian cities, calculated for each city's sunrise and sunset: tithi, nakshatra, yoga and karana with end times, Rahu Kalam, and month calendars.`, path: "/panchang", crumbs, body });
};

const methodPage = ({ req }) => {
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: "How it is calculated", path: "/panchang/method" }];
    const body = `<p class="kicker">Panchang</p>
<h1>How the panchang is calculated</h1>
<p class="lead">Every figure on these pages is calculated from the positions of the Sun and the Moon for the city's coordinates. Nothing is copied from another almanac, and no day is marked auspicious or inauspicious.</p>
<p class="byline">By ${SITE}'s editorial team. Last changed ${esc(dateText(UPDATED))}.</p>
<h2 id="positions">Positions of the Sun and the Moon</h2>
<p>The longitudes of the Sun and the Moon come from Astronomy Engine, an open-source library (MIT licence) tested by its author against NASA JPL's Horizons and the US Naval Observatory's NOVAS to within about an arcminute. How close the resulting times are to a published almanac is set out below.</p>
<h2 id="elements">The five elements</h2>
<ul>
<li><strong>Tithi</strong>: each 12° the Moon gains on the Sun. Thirty tithis make a lunar month: fifteen in the bright half (Shukla paksha), ending with Purnima, and fifteen in the dark half (Krishna paksha), ending with Amavasya.</li>
<li><strong>Karana</strong>: half a tithi (6°). Kimstughna, Shakuni, Chatushpada and Naga fall once a month; the other seven repeat in turn.</li>
<li><strong>Nakshatra</strong>: which of 27 equal parts of the sidereal zodiac (13° 20′ each) the Moon is in, with four padas in each.</li>
<li><strong>Yoga</strong>: the sum of the sidereal longitudes of the Sun and the Moon, in 27 parts of 13° 20′.</li>
<li><strong>Vara</strong>: the weekday, which in the traditional reckoning runs from one sunrise to the next.</li>
</ul>
<p>Each element is named as it stands at sunrise, with the time it ends, and every element that begins before the next sunrise is listed after it. An element's end is found to the second and shown as the minute in which it falls. Because these moments depend only on the Sun and the Moon, they are the same in every city.</p>
<h2 id="sidereal">Sidereal positions: the Lahiri ayanamsa</h2>
<p>Nakshatra, yoga and the signs are counted from a fixed point among the stars, not from the equinox. The difference, the ayanamsa, is the Lahiri (Chitrapaksha) value recommended by the Calendar Reform Committee of the Government of India (1955) and used in the Indian Astronomical Ephemeris: 23° 15′ 00.658″ on 21 March 1956, carried forward with the IAU 1976 rate of precession, and with nutation added because the positions are measured from the true equinox of the date.</p>
<h2 id="sunrise">Sunrise, sunset and the periods of the day</h2>
<p>Sunrise and sunset are the moments the upper edge of the Sun is on the horizon, with standard atmospheric refraction, at sea level, at the city's coordinates; they are rounded to the nearest minute. Rahu Kalam, Yamaganda and Gulika Kalam are each one eighth of the time from sunrise to sunset, which eighth depending on the weekday. Abhijit Muhurta is the eighth of the fifteen muhurtas between sunrise and sunset, and is traditionally not observed on Wednesdays. Moonrise and moonset are given as approximate: almanacs differ by a few minutes in how they treat the Moon's size and its nearness to the Earth.</p>
<h2 id="months">Months and years</h2>
<p>An amanta month runs from one new moon to the next and is named after the sidereal sign the Sun is in at the new moon that begins it (the Sun in Meena gives Chaitra, and so on). When the Sun is in the same sign at both new moons, the month is an adhika (extra) month and carries the next month's name. A purnimanta month runs from full moon to full moon, so in the dark half it already has the next month's name. Vikram Samvat is counted from Chaitra, as in North India (in Gujarat the year begins in Kartika); Shaka Samvat is 135 years behind it.</p>
<h2 id="checked">How the figures were checked</h2>
<p>On 30 December 2026 we compared these pages with a widely used published almanac for fifteen city-days from December 2026 to December 2027 (from Srinagar to Thiruvananthapuram and from Ahmedabad to Guwahati): sunrise, sunset, Rahu Kalam and the end of the tithi, nakshatra, yoga and karana, 105 times in all. Every one agreed to within one minute; the lunar months agreed on every day. Almanacs differ among themselves by a minute in the same way, because of small differences in convention.</p>
<h2 id="cities">Which cities</h2>
<p>The cities are the places in India with a population of 100,000 or more in GeoNames (CC BY 4.0), taking one city for every 50 km, the largest first. Within 50 km sunrise and sunset differ by about three minutes at most over the year, and each city's page names the nearby towns it serves. Coordinates are the city's centre.</p>
<h2 id="limits">What these pages do not do</h2>
<ul>
<li>They do not mark days or times as auspicious or inauspicious, or choose a muhurta. For a wedding or another ceremony, families usually choose the muhurta with their priest or astrologer.</li>
<li>They do not give festival dates. The day a festival or fast is kept depends on rules about which tithi is in force at sunrise, at noon or at night, and these differ between traditions and regions.</li>
<li>They do not predict anything about anyone's life. The panchang describes the sky; what to make of it is a matter of each family's tradition.</li>
</ul>
<h2 id="sources">Sources</h2>
<ol class="sources">
<li><a href="https://github.com/cosinekitty/astronomy" rel="noopener">Astronomy Engine</a>, Don Cross (MIT licence): positions of the Sun and the Moon, sunrise and sunset.</li>
<li><a href="https://www.geonames.org/" rel="noopener">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>): cities, states and coordinates.</li>
<li>Report of the Calendar Reform Committee, Council of Scientific and Industrial Research, Government of India, 1955: the definition of the ayanamsa.</li>
</ol>
<h2 id="guides">Guides</h2>
${linkList(GUIDES)}`;
    return page({ req, title: `How the Panchang Is Calculated | ${SITE}`, description: "How Sambandh calculates the panchang for Indian cities: positions of the Sun and the Moon, the Lahiri ayanamsa, sunrise conventions, months, and how the figures were checked.", path: "/panchang/method", crumbs, body });
};

const notFoundPage = ({ req }) => R.layout({
    title: `Page not found | ${SITE}`,
    description: "This panchang page is not available.",
    canonical: `${R.origin(req)}/panchang`,
    robots: "noindex, follow",
    body: `<main><article><h1>This panchang page is not available</h1><p class="lead">The city or date may be outside what these pages cover (${esc(dateText(FIRST))} to ${esc(dateText(LAST))}). Every city is listed on the <a href="/panchang">panchang page</a>.</p></article></main>`,
});

// ---------------- Sitemaps ----------------

/**
 * The panchang's sitemaps, for the site's sitemap index: the pages that are always listed (sitemap.xml),
 * the listed months of each city (sitemap-months.xml), then one sitemap per listed month of days.
 */
const sitemapFiles = (now = new Date()) => [
    { path: "/panchang/sitemap.xml", lastmod: UPDATED },
    { path: "/panchang/sitemap-months.xml", lastmod: UPDATED },
    ...sitemapMonths(now).map((m) => ({ path: `/panchang/sitemap-${m}.xml`, lastmod: UPDATED })),
];
/** /panchang, the method and each city: the addresses that stay listed. */
const pagesSitemap = (o) => R.urlset([{ loc: `${o}/panchang`, lastmod: UPDATED }, { loc: `${o}/panchang/method`, lastmod: UPDATED }, ...CITIES.map((c) => ({ loc: `${o}/panchang/${c.slug}`, lastmod: UPDATED }))]);
/** Each city's page for each listed month. */
const monthsSitemap = (o, now = new Date()) => {
    const months = sitemapMonths(now);
    return R.urlset(CITIES.flatMap((c) => months.map((m) => ({ loc: `${o}/panchang/${c.slug}/${m}`, lastmod: UPDATED }))));
};
/** Every city's page for each day of a month. */
const daysSitemap = (o, ym) => {
    const entries = [];
    for (let i = 1; i <= daysIn(ym); i++) {
        const ymd = `${ym}-${pad(i)}`;
        if (!validDay(ymd)) continue;
        for (const c of CITIES) entries.push({ loc: `${o}/panchang/${c.slug}/${ymd}`, lastmod: UPDATED });
    }
    return R.urlset(entries);
};
/** How many addresses the sitemaps list now. */
const listedCount = (now = new Date()) => {
    const months = sitemapMonths(now);
    const days = months.reduce((n, m) => n + daysIn(m), 0);
    return { pages: 2 + CITIES.length * (1 + months.length), days: days * CITIES.length, cities: CITIES.length, months };
};

module.exports = {
    CITIES, BY_SLUG, FIRST, LAST, UPDATED, SITEMAP_MONTHS, DAY_CACHE,
    todayIst, validDay, validMonth, addDays, addMonths, todayCache, sitemapMonths, nearest, byState,
    dayPage, monthPage, cityPage, indexPage, methodPage, notFoundPage, sitemapFiles, pagesSitemap, monthsSitemap, daysSitemap, listedCount, monthRows,
};
