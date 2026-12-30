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
 *   /panchang/tithi[/<tithi>[/<yyyy>]]           when each tithi begins and ends: the index, a tithi, a year
 *   /panchang/nakshatra[/<nakshatra>[/<yyyy>]]   when the Moon is in each nakshatra: the same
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
    const year = Number(ymd.slice(0, 4));
    const tp = TITHI_PAGES.find((x) => x.indices.includes(first.index));
    const through = `<p>Through ${year}: <a href="/panchang/tithi/${esc(tp.slug)}/${year}">every ${esc(tp.name)}</a>, with the moment it begins and ends, and <a href="/panchang/nakshatra/${esc(NAK_SLUGS[nak.index])}/${year}">every time the Moon is in ${esc(nak.name)}</a>.</p>`;
    const body = `<p class="kicker">Panchang · ${esc(city.state || "India")}</p>
<h1>${esc(city.name)} Panchang for ${esc(d.weekday)}, ${esc(dateText(ymd))}</h1>
<p class="lead">${esc(lead)}</p>
<p class="byline">Calculated for ${esc(cityLabel(city))} (${esc(coords(city))}), in Indian Standard Time. <a href="/panchang/method">How it is calculated</a></p>
${pager}
<h2 id="elements">The five elements</h2>
${glance}
<p>A tithi, nakshatra, yoga or karana changes at the same moment everywhere, so its end time is the same in every Indian city. Each is named as it stands at sunrise, the start of the day in the traditional reckoning, with the time it ends.</p>
${through}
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
<p>With the moment each begins and ends, the same everywhere in India: <a href="/panchang/tithi/ekadashi/${ym.slice(0, 4)}">Ekadashi ${ym.slice(0, 4)}</a> · <a href="/panchang/tithi/purnima/${ym.slice(0, 4)}">Purnima ${ym.slice(0, 4)}</a> · <a href="/panchang/tithi/amavasya/${ym.slice(0, 4)}">Amavasya ${ym.slice(0, 4)}</a> · <a href="/panchang/nakshatra">the nakshatras</a>.</p>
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
<p>Each day's page gives the tithi, nakshatra, yoga and karana with their end times, sunrise and sunset, moonrise and moonset, the lunar month in both reckonings, and Rahu Kalam, Yamaganda, Gulika Kalam and Abhijit Muhurta for ${esc(city.name)}. When each tithi and nakshatra begins and ends through the year is on the <a href="/panchang/tithi">tithi dates</a> and <a href="/panchang/nakshatra">nakshatra dates</a> pages.</p>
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
<h2 id="through-the-year">Tithis and nakshatras through the year</h2>
<p>When each tithi and nakshatra begins and ends, which is the same moment everywhere in India: <a href="/panchang/tithi">tithi dates</a>, among them <a href="/panchang/tithi/ekadashi">Ekadashi</a>, <a href="/panchang/tithi/purnima">Purnima</a> and <a href="/panchang/tithi/amavasya">Amavasya</a>, and <a href="/panchang/nakshatra">nakshatra dates</a>, from Ashwini to Revati.</p>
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
<p>Each element is named as it stands at sunrise, with the time it ends, and every element that begins before the next sunrise is listed after it. An element's end is found to the second and shown as the minute in which it falls. Because these moments depend only on the Sun and the Moon, they are the same in every city; the <a href="/panchang/tithi">tithi dates</a> and <a href="/panchang/nakshatra">nakshatra dates</a> pages list them for each year.</p>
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

// ---------------- Tithis and nakshatras through the year ----------------
// When each tithi and nakshatra begins and ends. These moments are the same everywhere in India, so these
// pages belong to no city; the day a tithi is kept depends on sunrise where one is, and the city pages show that.

const YEARS = Array.from({ length: Number(LAST.slice(0, 4)) - Number(FIRST.slice(0, 4)) + 1 }, (_, i) => Number(FIRST.slice(0, 4)) + i);
const ORDINAL_WORDS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth", "twenty-first", "twenty-second", "twenty-third", "twenty-fourth", "twenty-fifth", "twenty-sixth", "twenty-seventh"];
const TITHI_PAGES = [
    ...P.TITHIS.map((name, i) => ({ slug: name.toLowerCase(), name, indices: [i, i + 15], what: `the ${ORDINAL_WORDS[i]} tithi of each fortnight, in both the bright half (Shukla paksha) and the dark half (Krishna paksha)` })),
    { slug: "purnima", name: "Purnima", indices: [14], what: "the fifteenth tithi of the bright fortnight, which ends at the moment of full moon" },
    { slug: "amavasya", name: "Amavasya", indices: [29], what: "the fifteenth tithi of the dark fortnight, which ends at the moment of new moon" },
];
const TITHI_BY_SLUG = new Map(TITHI_PAGES.map((x) => [x.slug, x]));
// What many people keep on these tithis, said without choosing between traditions.
const TITHI_NOTES = {
    chaturthi: "Many keep Chaturthi for Ganesha: Vinayaka Chaturthi in the bright fortnight and Sankashti Chaturthi in the dark one. The day each is kept follows rules that differ between traditions.",
    ekadashi: "Many keep a fast on Ekadashi. The day of the fast follows rules about the tithi in force at and before sunrise, so it can fall a day after Ekadashi begins, and Smarta and Vaishnava calendars sometimes name different days.",
    trayodashi: "Many keep Pradosha on Trayodashi, in the evening twilight; the day it is kept follows the tithi in force at that time of the evening.",
    purnima: "Many keep a fast or a festival on Purnima. Which day is chosen depends on the tithi in force at sunrise or at moonrise, according to the tradition.",
    amavasya: "The end of Amavasya, the new moon, also ends the lunar month in the amanta reckoning, so the next day's month begins with Shukla Pratipada.",
};
const NAK_SLUGS = P.NAKSHATRAS.map((n) => n.toLowerCase().replace(/\s+/g, "-"));
const NAK_BY_SLUG = new Map(NAK_SLUGS.map((s, i) => [s, i]));
// Traditional attributes of each nakshatra, which almanacs agree on (checked against published tables, December 2026).
const NAK_LORD = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];
const NAK_GANA = "DMRMDMDDRRMMDRDRDRRMMDRRMMD".split("").map((g) => ({ D: "Deva", M: "Manushya", R: "Rakshasa" })[g]);
const NAK_YONI = ["Horse", "Elephant", "Sheep", "Serpent", "Serpent", "Dog", "Cat", "Sheep", "Cat", "Rat", "Rat", "Cow", "Buffalo", "Tiger", "Buffalo", "Tiger", "Deer", "Deer", "Dog", "Monkey", "Mongoose", "Monkey", "Lion", "Horse", "Lion", "Cow", "Elephant"];
const NAK_NADI = Array.from({ length: 27 }, (_, i) => ["Adi", "Madhya", "Antya", "Antya", "Madhya", "Adi"][i % 6]);

const memo = new Map();
/** Every tithi or nakshatra that begins in a year (India time), with the lunar month of each tithi; worked out once per server. */
const yearPeriods = (kind, year) => {
    const key = `${kind}:${year}`;
    if (!memo.has(key)) {
        const list = P.periods(kind, P.istMidnight(`${year}-01-01`), P.istMidnight(`${year + 1}-01-01`));
        memo.set(key, kind === "tithi" ? list.map((x) => ({ ...x, month: P.monthAt(new Date((x.start.getTime() + x.end.getTime()) / 2)) })) : list);
    }
    return memo.get(key);
};
/** "Mon 18 Jan 2027, 10:27 am": the minute in which the moment falls, India time. */
const when = (d) => {
    const p = P.istParts(d);
    return `${WEEKDAY_SHORT[p.wd]} ${p.d} ${P.MONTH_SHORT[p.m - 1]} ${p.y}, ${t(d)}`;
};
/** The same in a table cell: the date, then the time; the year only when it is not `year`. On a narrow screen it breaks after the weekday. */
const whenCell = (d, year) => {
    const p = P.istParts(d);
    return `${WEEKDAY_SHORT[p.wd]} ${p.d}&nbsp;${P.MONTH_SHORT[p.m - 1]}${p.y === year ? "" : `&nbsp;${p.y}`}<small>${esc(t(d)).replace(" ", "&nbsp;")}</small>`;
};
const lastsCell = (ms) => esc(duration(ms)).replace(/(\d+) (h|min)/g, "$1&nbsp;$2");
/** A point of the sidereal zodiac in whole arcminutes, as "13° 20′ Mesha". An end on a sign's edge is that sign's 30° 00′. */
const arcText = (arcmin, end = false) => {
    const sign = Math.floor((end ? arcmin - 1 : arcmin) / 1800);
    const inSign = arcmin - sign * 1800;
    return `${Math.floor(inSign / 60)}° ${pad(inSign % 60)}′ ${P.RASHIS[sign]}`;
};
const NAK_ARCMIN = 800; // 13° 20′
const nakRange = (i) => `${arcText(i * NAK_ARCMIN)} to ${arcText((i + 1) * NAK_ARCMIN, true)}`;
/** The same for a table cell: a line breaks only between the two points. */
const nakRangeCell = (i) => esc(nakRange(i)).replace(/(\d+°) (\d+′) /g, "$1&nbsp;$2&nbsp;");
const nakSigns = (i) => [0, 1, 2, 3].map((k) => Math.floor((i * NAK_ARCMIN + k * 200) / 1800));
const padaText = (i) => {
    const groups = [];
    nakSigns(i).forEach((s, k) => {
        const g = groups[groups.length - 1];
        if (g && g.s === s) g.to = k;
        else groups.push({ s, from: k, to: k });
    });
    const sign = (s) => `${P.RASHIS[s]} (${P.RASHIS_EN[s]})`;
    if (groups.length === 1) return `all four padas in ${sign(groups[0].s)}`;
    return groups.map((g) => `${g.from === g.to ? `pada ${g.from + 1}` : `padas ${g.from + 1} to ${g.to + 1}`} in ${sign(g.s)}`).join(", ");
};
const tithiNames = (x) => {
    const paksha = x.index < 15 ? "Shukla" : "Krishna";
    const name = P.tithiName(x.index);
    const month = (m) => `${x.month.adhika ? "Adhika " : ""}${m}`;
    return { amanta: `${month(x.month.amanta)} ${x.index === 14 || x.index === 29 ? name : `${paksha} ${name}`}`, purnimanta: month(x.month.purnimanta), differs: x.month.purnimanta !== x.month.amanta };
};
/** The next `n` periods that have not ended by `now`, the one in force included. */
const upcoming = (kind, match, now, n) => {
    const today = todayIst(now);
    const from = Number(today.slice(0, 4)) - (today.slice(5) <= "01-02" ? 1 : 0); // a period can run past New Year
    const out = [];
    for (const y of YEARS) {
        if (y < from) continue;
        for (const x of yearPeriods(kind, y)) if (match(x.index) && x.end > now) out.push(x);
        if (out.length >= n) break;
    }
    return out.slice(0, n);
};
const tithiRows = (list, year) => list.map((x) => {
    const n = tithiNames(x);
    return `<tr><th scope="row">${esc(n.amanta)}${n.differs ? `<small>${esc(n.purnimanta)} in the purnimanta reckoning</small>` : ""}</th><td>${whenCell(x.start, year)}</td><td>${whenCell(x.end, year)}</td><td>${lastsCell(x.end - x.start)}</td></tr>`;
}).join("");
const tithiTable = (caption, list, year) => `<div class="scroll"><table class="cal"><caption>${esc(caption)}</caption><thead><tr><th scope="col">Tithi and lunar month</th><th scope="col">Begins</th><th scope="col">Ends</th><th scope="col">Lasts</th></tr></thead><tbody>${tithiRows(list, year)}</tbody></table></div>`;
const nakTable = (caption, list, year) => `<div class="scroll"><table class="cal"><caption>${esc(caption)}</caption><thead><tr><th scope="col">The Moon enters</th><th scope="col">and leaves</th><th scope="col">Stays</th></tr></thead><tbody>${list.map((x) => `<tr><td>${whenCell(x.start, year)}</td><td>${whenCell(x.end, year)}</td><td>${lastsCell(x.end - x.start)}</td></tr>`).join("")}</tbody></table></div>`;
const yearLinks = (base, name) => `<p>${YEARS.map((y) => `<a href="${esc(`${base}/${y}`)}">${esc(`${name} ${y}`)}</a>`).join(" · ")}</p>`;
const yearPager = (base, name, year) => `<nav class="pager" aria-label="Other years">${YEARS.includes(year - 1) ? `<a rel="prev" href="${esc(`${base}/${year - 1}`)}">${esc(`${name} ${year - 1}`)}</a>` : ""}<a href="${esc(base)}">${esc(`All about ${name}`)}</a>${YEARS.includes(year + 1) ? `<a rel="next" href="${esc(`${base}/${year + 1}`)}">${esc(`${name} ${year + 1}`)}</a>` : ""}</nav>`;
const calendarCredits = `<p class="sources">Calculated by ${SITE} from the positions of the Sun and the Moon (<a href="https://github.com/cosinekitty/astronomy" rel="noopener">Astronomy Engine</a>, MIT licence), with the Lahiri ayanamsa, in Indian Standard Time. <a href="/panchang/method">How the figures are calculated and checked</a>.</p>`;
const observeNote = `<p>These moments are the same everywhere in India. The day a tithi is kept is usually the day on which it is in force at sunrise where you are, with further rules that differ between traditions; your city's panchang shows the tithi at sunrise each day. <a href="/panchang">Choose your city</a>.</p>`;
const tithiIntro = (x) => `${x.name} is ${x.what}.`;
const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six"];
/** The next period of a tithi or nakshatra that begins after `now`. */
const nextStart = (kind, match, now) => upcoming(kind, match, now, 2).find((x) => x.start > now);
const yearRange = `${YEARS[0]} to ${YEARS[YEARS.length - 1]}`;

const tithiIndexPage = ({ req, now = new Date() }) => {
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: "Tithis", path: "/panchang/tithi" }];
    const place = (x) => (x.slug === "purnima" ? "15th, the last of the bright half" : x.slug === "amavasya" ? "30th, the last of the dark half" : `${ordinal(x.indices[0] + 1)} in the bright half, ${ordinal(x.indices[1] + 1)} in the dark half`);
    const rows = TITHI_PAGES.map((x) => {
        const n = nextStart("tithi", (i) => x.indices.includes(i), now);
        return `<tr><th scope="row"><a href="/panchang/tithi/${esc(x.slug)}">${esc(x.name)}</a></th><td>${esc(place(x))}</td><td>${n ? whenCell(n.start, null) : ""}</td></tr>`;
    }).join("");
    const body = `<p class="kicker">Panchang</p>
<h1>Tithi dates: when each tithi begins and ends</h1>
<p class="lead">A tithi is the time the Moon takes to gain 12° on the Sun. Thirty make a lunar month: fifteen in the bright half, which ends at full moon, and fifteen in the dark half, which ends at new moon. These pages give the moment each tithi begins and ends, in Indian Standard Time, for every year from ${esc(yearRange)}.</p>
<p class="byline">Calculated by ${SITE}. <a href="/panchang/method">How it is calculated</a></p>
<div class="scroll"><table class="cal"><caption>The tithis, where each falls in the lunar month (counted from the new moon), and when each next begins, India time</caption><thead><tr><th scope="col">Tithi</th><th scope="col">Place in the month</th><th scope="col">Next begins</th></tr></thead><tbody>${rows}</tbody></table></div>
<p>A tithi lasts from about 19 to about 26 hours, because the Moon's speed changes through its orbit; so a tithi can begin and end between two sunrises, and another can run through two. The nakshatras, the Moon's 27 divisions of the sky, have pages of their own: <a href="/panchang/nakshatra">nakshatra dates</a>.</p>
${calendarCredits}`;
    return page({ req, title: `Tithi Dates ${yearRange}: When Each Tithi Begins and Ends | ${SITE}`, description: "When each tithi begins and ends, in Indian Standard Time: Ekadashi, Purnima, Amavasya, Chaturthi and every other tithi, year by year, calculated from the positions of the Sun and the Moon.", path: "/panchang/tithi", crumbs, body });
};

const tithiHubPage = ({ req, x, now = new Date() }) => {
    const base = `/panchang/tithi/${x.slug}`;
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: "Tithis", path: "/panchang/tithi" }, { name: x.name, path: base }];
    const next = upcoming("tithi", (i) => x.indices.includes(i), now, 6);
    const first = next[0];
    const lead = `${tithiIntro(x)}${!first ? "" : first.start <= now ? ` The ${x.name} in force now began on ${when(first.start)} and ends on ${when(first.end)}, India time.` : ` The next begins on ${when(first.start)} and ends on ${when(first.end)}, India time.`}`;
    const body = `<p class="kicker">Panchang · Tithi</p>
<h1>${esc(x.name)} dates</h1>
<p class="lead">${esc(lead)}</p>
<p class="byline">Calculated by ${SITE}, in Indian Standard Time. <a href="/panchang/method">How it is calculated</a></p>
${TITHI_NOTES[x.slug] ? `<p>${esc(TITHI_NOTES[x.slug])}</p>` : ""}
${next.length ? `<h2 id="next">Coming ${esc(x.name)} dates</h2>${tithiTable(`The next ${COUNT_WORDS[next.length]} times ${x.name} is in force: the lunar month, when it begins, when it ends and how long it lasts`, next, null)}` : ""}
<h2 id="years">${esc(x.name)} by year</h2>
${yearLinks(base, x.name)}
${observeNote}
<h2 id="others">Other tithis</h2>
<p>${TITHI_PAGES.filter((o) => o.slug !== x.slug).map((o) => `<a href="/panchang/tithi/${esc(o.slug)}">${esc(o.name)}</a>`).join(" · ")}</p>
${calendarCredits}`;
    return page({ req, title: `${x.name} Dates: When ${x.name} Begins and Ends | ${SITE}`, description: `${tithiIntro(x)} The coming ${x.name} dates with the moment each begins and ends in Indian Standard Time, and every ${x.name} from ${yearRange}.`, path: base, crumbs, body });
};

const tithiYearPage = ({ req, x, year }) => {
    const base = `/panchang/tithi/${x.slug}`;
    const list = yearPeriods("tithi", year).filter((p) => x.indices.includes(p.index));
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: "Tithis", path: "/panchang/tithi" }, { name: x.name, path: base }, { name: String(year), path: `${base}/${year}` }];
    const ms = list.map((p) => p.end - p.start);
    const lead = `${x.name} begins ${list.length} times in ${year}, the first on ${when(list[0].start)} and the last on ${when(list[list.length - 1].start)}. Each ${x.name} lasts as long as the Moon takes to gain 12° on the Sun: in ${year}, from ${duration(Math.min(...ms))} to ${duration(Math.max(...ms))}.`;
    const adhika = list.filter((p) => p.month.adhika);
    const body = `<p class="kicker">Panchang · Tithi</p>
<h1>${esc(x.name)} dates in ${year}</h1>
<p class="lead">${esc(lead)}</p>
<p class="byline">Calculated by ${SITE}, in Indian Standard Time. <a href="/panchang/method">How it is calculated</a></p>
${yearPager(base, x.name, year)}
<p>${esc(tithiIntro(x))}${TITHI_NOTES[x.slug] ? ` ${esc(TITHI_NOTES[x.slug])}` : ""}</p>
${tithiTable(`Every ${x.name} that begins in ${year}: the lunar month, when it begins, when it ends and how long it lasts`, list, year)}
${adhika.length ? `<p>${year} has an adhika (extra) month, ${esc(adhika[0].month.amanta)}, which repeats the month's name; the ${esc(x.name)} ${adhika.length === 1 ? "that falls" : "dates that fall"} in it ${adhika.length === 1 ? "is" : "are"} marked Adhika.</p>` : ""}
${observeNote}
<h2 id="others">Other tithis in ${year}</h2>
<p>${TITHI_PAGES.filter((o) => o.slug !== x.slug).map((o) => `<a href="/panchang/tithi/${esc(o.slug)}/${year}">${esc(o.name)}</a>`).join(" · ")}</p>
${calendarCredits}`;
    return page({ req, title: `${x.name} ${year}: Dates and Times | ${SITE}`, description: `Every ${x.name} in ${year} with its lunar month and the moment it begins and ends in Indian Standard Time: ${list.length} in all, the first beginning on ${when(list[0].start)}.`, path: `${base}/${year}`, crumbs, body, ldExtra: { temporalCoverage: String(year) } });
};

const nakFactsTable = (i) => table(`${P.NAKSHATRAS[i]}: where it lies and its traditional attributes`, [
    ["Place in the zodiac", `${nakRangeCell(i)} (sidereal, Lahiri ayanamsa)`],
    ["Padas", esc(padaText(i))],
    ["Lord in the Vimshottari dasha", esc(NAK_LORD[i % 9])],
    ["Gana, yoni and nadi", `${esc(NAK_GANA[i])} gana, ${esc(NAK_YONI[i])} yoni, ${esc(NAK_NADI[i])} nadi`],
]);

const nakshatraIndexPage = ({ req, now = new Date() }) => {
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: "Nakshatras", path: "/panchang/nakshatra" }];
    const rows = P.NAKSHATRAS.map((n, i) => {
        const x = nextStart("nakshatra", (k) => k === i, now);
        return `<tr><th scope="row"><a href="/panchang/nakshatra/${esc(NAK_SLUGS[i])}">${i + 1}. ${esc(n)}</a></th><td>${nakRangeCell(i)}</td><td>${x ? whenCell(x.start, null) : ""}</td></tr>`;
    }).join("");
    const body = `<p class="kicker">Panchang</p>
<h1>Nakshatra dates: when the Moon is in each nakshatra</h1>
<p class="lead">The nakshatras divide the Moon's path into 27 equal parts of 13° 20′, counted from a fixed point among the stars. The Moon passes through all of them in about 27.3 days, staying about a day in each. These pages give the moment the Moon enters and leaves each nakshatra, in Indian Standard Time, for every year from ${esc(yearRange)}.</p>
<p class="byline">Calculated by ${SITE}. <a href="/panchang/method">How it is calculated</a></p>
<div class="scroll"><table class="cal"><caption>The 27 nakshatras, where each lies in the sidereal zodiac (Lahiri ayanamsa), and when the Moon next enters each, India time</caption><thead><tr><th scope="col">Nakshatra</th><th scope="col">Place in the zodiac</th><th scope="col">The Moon next enters</th></tr></thead><tbody>${rows}</tbody></table></div>
<p>Each nakshatra has four padas (quarters) of 3° 20′, and nine padas make a sign, so some nakshatras lie across two signs. The tithis have pages of their own: <a href="/panchang/tithi">tithi dates</a>.</p>
${calendarCredits}`;
    return page({ req, title: `Nakshatra Dates ${yearRange}: When the Moon Is in Each Nakshatra | ${SITE}`, description: "When the Moon enters and leaves each of the 27 nakshatras, Ashwini to Revati, in Indian Standard Time, year by year, calculated from the Moon's sidereal position (Lahiri ayanamsa).", path: "/panchang/nakshatra", crumbs, body });
};

const nakshatraHubPage = ({ req, i, now = new Date() }) => {
    const name = P.NAKSHATRAS[i];
    const base = `/panchang/nakshatra/${NAK_SLUGS[i]}`;
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: "Nakshatras", path: "/panchang/nakshatra" }, { name, path: base }];
    const next = upcoming("nakshatra", (k) => k === i, now, 6);
    const signs = [...new Set(nakSigns(i))].map((s) => P.RASHIS[s]);
    const intro = `${name} is the ${ORDINAL_WORDS[i]} of the 27 nakshatras, from ${nakRange(i)} in the sidereal zodiac${signs.length > 1 ? `, across ${signs.join(" and ")}` : ""}.`;
    const first = next[0];
    const lead = `${intro}${!first ? "" : first.start <= now ? ` The Moon is in ${name} now: it entered on ${when(first.start)} and leaves on ${when(first.end)}, India time.` : ` The Moon next enters it on ${when(first.start)} and leaves on ${when(first.end)}, India time.`}`;
    const body = `<p class="kicker">Panchang · Nakshatra</p>
<h1>${esc(name)} nakshatra dates</h1>
<p class="lead">${esc(lead).replace(/(\d+°) (\d+′) /g, "$1&nbsp;$2&nbsp;")}</p>
<p class="byline">Calculated by ${SITE}, in Indian Standard Time. <a href="/panchang/method">How it is calculated</a></p>
${nakFactsTable(i)}
${next.length ? `<h2 id="next">Coming dates when the Moon is in ${esc(name)}</h2>${nakTable(`The next ${COUNT_WORDS[next.length]} times the Moon is in ${name}: when it enters, when it leaves and how long it stays`, next, null)}` : ""}
<h2 id="years">${esc(name)} by year</h2>
${yearLinks(base, name)}
<p>Some families keep a birthday by the birth nakshatra (janma nakshatra) as well as by the date; which day they choose follows their own custom. Gana, yoni and nadi are three of the eight factors of Guna Milan; <a href="/guides/guna-milan-explained">Guna Milan explained</a> describes all eight and how the scores are read.</p>
<h2 id="others">Other nakshatras</h2>
<p>${P.NAKSHATRAS.map((n, k) => (k === i ? "" : `<a href="/panchang/nakshatra/${esc(NAK_SLUGS[k])}">${esc(n)}</a>`)).filter(Boolean).join(" · ")}</p>
${calendarCredits}`;
    return page({ req, title: `${name} Nakshatra Dates: When the Moon Is in ${name} | ${SITE}`, description: `${intro} The coming dates when the Moon is in ${name}, with the moments it enters and leaves in Indian Standard Time, and its padas, lord, gana, yoni and nadi.`, path: base, crumbs, body });
};

const nakshatraYearPage = ({ req, i, year }) => {
    const name = P.NAKSHATRAS[i];
    const base = `/panchang/nakshatra/${NAK_SLUGS[i]}`;
    const list = yearPeriods("nakshatra", year).filter((p) => p.index === i);
    const crumbs = [{ name: "Home", path: "/" }, { name: "Panchang", path: "/panchang" }, { name: "Nakshatras", path: "/panchang/nakshatra" }, { name, path: base }, { name: String(year), path: `${base}/${year}` }];
    const ms = list.map((p) => p.end - p.start);
    const lead = `The Moon enters ${name} ${list.length} times in ${year}, first on ${when(list[0].start)} and last on ${when(list[list.length - 1].start)}. Each stay lasts from ${duration(Math.min(...ms))} to ${duration(Math.max(...ms))}, because the Moon's speed changes through its orbit.`;
    const body = `<p class="kicker">Panchang · Nakshatra</p>
<h1>${esc(name)} nakshatra dates in ${year}</h1>
<p class="lead">${esc(lead)}</p>
<p class="byline">Calculated by ${SITE}, in Indian Standard Time. <a href="/panchang/method">How it is calculated</a></p>
${yearPager(base, name, year)}
${nakTable(`Every time the Moon enters ${name} in ${year}: when it enters, when it leaves and how long it stays`, list, year)}
<p>These moments are the same everywhere in India. A city's day is named after the nakshatra in force at its sunrise; <a href="/panchang">choose your city</a> to see it day by day.</p>
${nakFactsTable(i)}
<h2 id="others">Other nakshatras in ${year}</h2>
<p>${P.NAKSHATRAS.map((n, k) => (k === i ? "" : `<a href="/panchang/nakshatra/${esc(NAK_SLUGS[k])}/${year}">${esc(n)}</a>`)).filter(Boolean).join(" · ")}</p>
${calendarCredits}`;
    return page({ req, title: `${name} Nakshatra ${year}: Dates and Times | ${SITE}`, description: `Every time the Moon is in ${name} nakshatra in ${year}, with the moments it enters and leaves in Indian Standard Time: ${list.length} in all, the first on ${when(list[0].start)}.`, path: `${base}/${year}`, crumbs, body, ldExtra: { temporalCoverage: String(year) } });
};

/** The addresses of the tithi and nakshatra pages, for the sitemap. */
const calendarPaths = () => [
    "/panchang/tithi",
    ...TITHI_PAGES.flatMap((x) => [`/panchang/tithi/${x.slug}`, ...YEARS.map((y) => `/panchang/tithi/${x.slug}/${y}`)]),
    "/panchang/nakshatra",
    ...NAK_SLUGS.flatMap((s) => [`/panchang/nakshatra/${s}`, ...YEARS.map((y) => `/panchang/nakshatra/${s}/${y}`)]),
];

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
const pagesSitemap = (o) => R.urlset([{ loc: `${o}/panchang`, lastmod: UPDATED }, { loc: `${o}/panchang/method`, lastmod: UPDATED }, ...CITIES.map((c) => ({ loc: `${o}/panchang/${c.slug}`, lastmod: UPDATED })), ...calendarPaths().map((path) => ({ loc: `${o}${path}`, lastmod: UPDATED }))]);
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
    return { pages: 2 + CITIES.length * (1 + months.length) + calendarPaths().length, days: days * CITIES.length, cities: CITIES.length, calendar: calendarPaths().length, months };
};

module.exports = {
    CITIES, BY_SLUG, FIRST, LAST, UPDATED, SITEMAP_MONTHS, DAY_CACHE,
    todayIst, validDay, validMonth, addDays, addMonths, todayCache, sitemapMonths, nearest, byState,
    dayPage, monthPage, cityPage, indexPage, methodPage, notFoundPage, sitemapFiles, pagesSitemap, monthsSitemap, daysSitemap, listedCount, monthRows,
    YEARS, TITHI_PAGES, TITHI_BY_SLUG, NAK_SLUGS, NAK_BY_SLUG, calendarPaths, yearPeriods,
    tithiIndexPage, tithiHubPage, tithiYearPage, nakshatraIndexPage, nakshatraHubPage, nakshatraYearPage,
};
