/**
 * The panchang (Hindu almanac) of one day at one place, calculated from the positions of the Sun and
 * the Moon. Nothing here is looked up or copied: every figure is worked out with astronomy-engine
 * (MIT licence, positions accurate to well under an arcminute) and the rules below.
 *
 * Conventions, as most Indian almanacs use them (stated on every page and in /panchang/method):
 *  - The day runs from sunrise to the next sunrise. Each element is named as it stands at sunrise, with
 *    the time it ends; an element that begins and ends within the day is listed too.
 *  - Sunrise and sunset: the moment the upper edge of the Sun is on the horizon, with standard
 *    atmospheric refraction, at sea level.
 *  - Nakshatra, yoga and the signs are sidereal: Lahiri (Chitrapaksha) ayanamsa, the official one in
 *    India, as defined for the Indian Astronomical Ephemeris (23° 15′ 00.658″ on 21 March 1956, with
 *    nutation) and carried forward with the IAU 1976 precession.
 *  - Months are amanta (from one new moon to the next), named after the sidereal sign the Sun is in at
 *    the new moon that begins them; the purnimanta name is given for the dark fortnight.
 *  - Rahu Kalam, Yamaganda and Gulika Kalam are eighths of the daytime, by weekday; Abhijit is the
 *    eighth of the fifteen daytime muhurtas.
 * Times are Indian Standard Time (UTC+5:30), to the minute: sunrise, sunset and the periods worked out
 * from them are rounded to the nearest minute; the end of a tithi, nakshatra, yoga or karana is given as
 * the minute in which it falls (the seconds are dropped). Almanacs differ among themselves by a minute or
 * so; moonrise and moonset depend more on the conventions used and are given as approximate.
 */
const A = require("astronomy-engine");

const IST_MS = 5.5 * 3600 * 1000;
const NAK_SPAN = 360 / 27;

const TITHIS = ["Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami", "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi"];
const NAKSHATRAS = ["Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"];
const YOGAS = ["Vishkambha", "Priti", "Ayushman", "Saubhagya", "Shobhana", "Atiganda", "Sukarma", "Dhriti", "Shula", "Ganda", "Vriddhi", "Dhruva", "Vyaghata", "Harshana", "Vajra", "Siddhi", "Vyatipata", "Variyana", "Parigha", "Shiva", "Siddha", "Sadhya", "Shubha", "Shukla", "Brahma", "Indra", "Vaidhriti"];
const KARANAS_MOVING = ["Bava", "Balava", "Kaulava", "Taitila", "Garaja", "Vanija", "Vishti"];
const RASHIS = ["Mesha", "Vrishabha", "Mithuna", "Karka", "Simha", "Kanya", "Tula", "Vrishchika", "Dhanu", "Makara", "Kumbha", "Meena"];
const RASHIS_EN = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];
const MONTHS = ["Chaitra", "Vaishakha", "Jyeshtha", "Ashadha", "Shravana", "Bhadrapada", "Ashwin", "Kartika", "Margashirsha", "Pausha", "Magha", "Phalguna"];
const VARAS = ["Ravivara", "Somavara", "Mangalavara", "Budhavara", "Guruvara", "Shukravara", "Shanivara"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Which eighth of the daytime (1 to 8), Sunday first.
const RAHU = [8, 2, 7, 5, 6, 4, 3];
const YAMAGANDA = [5, 4, 3, 2, 1, 7, 6];
const GULIKA = [7, 6, 5, 4, 3, 2, 1];

const norm = (x) => ((x % 360) + 360) % 360;

const RAD = Math.PI / 180;
/** Nutation in longitude, in degrees (the four largest terms of IAU 1980; within about 0.5″). */
const nutation = (T) => {
    const om = (125.04452 - 1934.136261 * T) * RAD;
    const ls = (280.4665 + 36000.7698 * T) * RAD;
    const lm = (218.3165 + 481267.8813 * T) * RAD;
    return (-17.2 * Math.sin(om) - 1.32 * Math.sin(2 * ls) - 0.23 * Math.sin(2 * lm) + 0.21 * Math.sin(2 * om)) / 3600;
};
/**
 * Lahiri ayanamsa in degrees: the mean value carried by precession from its definition, plus nutation
 * in longitude, because the Sun's and the Moon's longitudes it is taken from are measured from the true
 * equinox of date.
 */
const ayanamsa = (time) => {
    const T = time.tt / 36525; // Julian centuries of TT from J2000
    const T0 = (2435553.5 - 2451545.0) / 36525;
    const p = (t) => 5029.0966 * t + 1.11113 * t * t - 0.000006 * t * t * t; // arcseconds
    return 23.245524743 + (p(T) - p(T0)) / 3600 + nutation(T);
};

const sunLon = (time) => A.SunPosition(time).elon; // tropical, true equinox of date
const moonLon = (time) => A.EclipticGeoMoon(time).lon;
const elongation = (time) => norm(moonLon(time) - sunLon(time));
const sidMoon = (time) => norm(moonLon(time) - ayanamsa(time));
const sidSun = (time) => norm(sunLon(time) - ayanamsa(time));

// Each element as an index that only ever grows (the angle it is read from always increases).
const ELEMENTS = {
    tithi: { count: 30, at: (t) => Math.floor(elongation(t) / 12) },
    karana: { count: 60, at: (t) => Math.floor(elongation(t) / 6) },
    nakshatra: { count: 27, at: (t) => Math.floor(sidMoon(t) / NAK_SPAN) },
    pada: { count: 108, at: (t) => Math.floor(sidMoon(t) / (NAK_SPAN / 4)) },
    yoga: { count: 27, at: (t) => Math.floor(norm(sidMoon(t) + sidSun(t)) / NAK_SPAN) },
    moonSign: { count: 12, at: (t) => Math.floor(sidMoon(t) / 30) },
    sunSign: { count: 12, at: (t) => Math.floor(sidSun(t) / 30) },
};

const addMs = (time, ms) => A.MakeTime(new Date(time.date.getTime() + ms));

/** The moment, between a and b, when the element moves on from index `from` (to the second). */
const changeAt = (el, from, a, b) => {
    let lo = a.date.getTime();
    let hi = b.date.getTime();
    while (hi - lo > 1000) {
        const mid = (lo + hi) / 2;
        if (el.at(A.MakeTime(new Date(mid))) === from) lo = mid; else hi = mid;
    }
    return new Date(hi);
};

/** Every value an element takes from start to end, each with the time it ends (null if after end). */
const spans = (el, start, end) => {
    const out = [];
    let cur = el.at(start);
    let t = start;
    const STEP = 45 * 60 * 1000; // no element lasts less than about 45 minutes... except a skipped one, caught below
    while (t.date < end.date) {
        const next = A.MakeTime(new Date(Math.min(t.date.getTime() + STEP, end.date.getTime())));
        const v = el.at(next);
        if (v !== cur) {
            const when = changeAt(el, cur, t, next);
            out.push({ index: cur, end: when });
            // A value can be skipped within one step (a kshaya tithi): walk through each change.
            let after = el.at(A.MakeTime(new Date(when.getTime() + 1000)));
            let from = when;
            while (after !== v) {
                const w = changeAt(el, after, A.MakeTime(from), next);
                out.push({ index: after, end: w });
                from = w;
                after = el.at(A.MakeTime(new Date(w.getTime() + 1000)));
            }
            cur = v;
            t = A.MakeTime(new Date(out[out.length - 1].end.getTime() + 1000));
            continue;
        }
        t = next;
    }
    out.push({ index: cur, end: null });
    return out;
};

const tithiName = (i) => (i === 14 ? "Purnima" : i === 29 ? "Amavasya" : TITHIS[i % 15]);
const karanaName = (k) => (k === 0 ? "Kimstughna" : k >= 57 ? ["Shakuni", "Chatushpada", "Naga"][k - 57] : KARANAS_MOVING[(k - 1) % 7]);

/** Midnight at the start of an IST calendar day, as a Date. */
const istMidnight = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) - IST_MS);
const istParts = (d, round = false) => {
    const x = new Date(d.getTime() + IST_MS + (round ? 30000 : 0));
    return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), wd: x.getUTCDay(), hh: x.getUTCHours(), mm: x.getUTCMinutes() };
};

/** The new moon at or before `time`, and the one after it. */
const newMoons = (time) => {
    const prev = A.SearchMoonPhase(0, time, -35);
    const next = A.SearchMoonPhase(0, addMs(prev, 2 * 86400000), 35);
    const after = A.SearchMoonPhase(0, addMs(next, 2 * 86400000), 35);
    return { prev, next, after };
};

/** The amanta month in effect at `time`: name, whether it is an adhika (extra) month. */
const lunarMonth = (time) => {
    const { prev, next } = newMoons(time);
    const signAtStart = ELEMENTS.sunSign.at(prev);
    const signAtEnd = ELEMENTS.sunSign.at(next);
    return { index: (signAtStart + 1) % 12, adhika: signAtStart === signAtEnd, start: prev.date, end: next.date };
};

/**
 * The panchang of `ymd` (YYYY-MM-DD, an IST calendar date) at latitude `lat`, longitude `lon`.
 * Returns null when the date cannot be calculated (outside 1900 to 2100).
 */
const day = (ymd, lat, lon) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
    const year = Number(ymd.slice(0, 4));
    if (year < 1900 || year > 2100) return null;
    const observer = new A.Observer(lat, lon, 0);
    const midnight = A.MakeTime(istMidnight(ymd));
    const sunrise = A.SearchRiseSet(A.Body.Sun, observer, +1, midnight, 1);
    if (!sunrise) return null;
    const sunset = A.SearchRiseSet(A.Body.Sun, observer, -1, sunrise, 1);
    const nextSunrise = A.SearchRiseSet(A.Body.Sun, observer, +1, addMs(sunrise, 3600000), 2);
    const nextMidnight = A.MakeTime(new Date(midnight.date.getTime() + 86400000));
    const moonrise = A.SearchRiseSet(A.Body.Moon, observer, +1, midnight, 1);
    const moonset = A.SearchRiseSet(A.Body.Moon, observer, -1, midnight, 1);
    const inDay = (t) => (t && t.date < nextMidnight.date ? t.date : null);

    const list = (key) => spans(ELEMENTS[key], sunrise, nextSunrise);
    const tithi = list("tithi").map((s) => ({ ...s, name: tithiName(s.index), paksha: s.index < 15 ? "Shukla" : "Krishna" }));
    const nakshatra = list("nakshatra").map((s) => ({ ...s, name: NAKSHATRAS[s.index] }));
    const yoga = list("yoga").map((s) => ({ ...s, name: YOGAS[s.index] }));
    const karana = list("karana").map((s) => ({ ...s, name: karanaName(s.index) }));
    const moonSign = list("moonSign").map((s) => ({ ...s, name: RASHIS[s.index], english: RASHIS_EN[s.index] }));
    const sunSign = list("sunSign").map((s) => ({ ...s, name: RASHIS[s.index], english: RASHIS_EN[s.index] }));
    const padaAtSunrise = (ELEMENTS.pada.at(sunrise) % 4) + 1;

    const rise = sunrise.date.getTime();
    const set = sunset.date.getTime();
    const eighth = (set - rise) / 8;
    const wd = istParts(sunrise.date).wd;
    const part = (n) => ({ start: new Date(rise + (n - 1) * eighth), end: new Date(rise + n * eighth) });
    const muhurta = (set - rise) / 15;

    const month = lunarMonth(sunrise);
    const paksha = tithi[0].paksha;
    // The purnimanta month runs from full moon to full moon: in the dark fortnight it already has the
    // next month's name. An adhika month is a whole lunation from new moon to new moon in both
    // reckonings, so both its fortnights keep its name (Adhika Jyeshtha, 17 May to 15 June 2026).
    const purnimanta = paksha === "Krishna" && !month.adhika ? MONTHS[(month.index + 1) % 12] : MONTHS[month.index];
    const p = istParts(sunrise.date);
    // Vikram Samvat begins with Chaitra; Shaka Samvat is 135 years behind it.
    const vikram = p.y + (p.m <= 4 && month.index >= 8 ? 56 : 57);

    return {
        date: ymd,
        weekday: WEEKDAYS[wd],
        vara: VARAS[wd],
        sunrise: sunrise.date,
        sunset: sunset.date,
        nextSunrise: nextSunrise.date,
        moonrise: inDay(moonrise),
        moonset: inDay(moonset),
        dayLength: set - rise,
        tithi, nakshatra, yoga, karana, moonSign, sunSign,
        padaAtSunrise,
        paksha,
        month: { amanta: MONTHS[month.index], purnimanta, adhika: month.adhika },
        samvat: { vikram, shaka: vikram - 135 },
        rahuKalam: part(RAHU[wd]),
        yamaganda: part(YAMAGANDA[wd]),
        gulikaKalam: part(GULIKA[wd]),
        abhijit: { start: new Date(rise + 7 * muhurta), end: new Date(rise + 8 * muhurta), wednesday: wd === 3 },
        ayanamsa: ayanamsa(sunrise),
    };
};

/**
 * What a month calendar shows for one day: sunrise and sunset, the tithi and nakshatra at sunrise, a
 * tithi that begins and ends between two sunrises (kshaya, so it is at no sunrise), and the sign the Sun
 * enters when it changes sign before the next sunrise (a sankranti). Cheaper than day(): no end times.
 */
const brief = (ymd, lat, lon) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
    const year = Number(ymd.slice(0, 4));
    if (year < 1900 || year > 2100) return null;
    const observer = new A.Observer(lat, lon, 0);
    const sunrise = A.SearchRiseSet(A.Body.Sun, observer, +1, A.MakeTime(istMidnight(ymd)), 1);
    if (!sunrise) return null;
    const sunset = A.SearchRiseSet(A.Body.Sun, observer, -1, sunrise, 1);
    const nextSunrise = A.SearchRiseSet(A.Body.Sun, observer, +1, addMs(sunrise, 3600000), 2);
    const t = ELEMENTS.tithi.at(sunrise);
    const tNext = ELEMENTS.tithi.at(nextSunrise);
    const n = ELEMENTS.nakshatra.at(sunrise);
    const s0 = ELEMENTS.sunSign.at(sunrise);
    const s1 = ELEMENTS.sunSign.at(nextSunrise);
    const wd = istParts(sunrise.date).wd;
    return {
        date: ymd,
        weekday: WEEKDAYS[wd],
        sunrise: sunrise.date,
        sunset: sunset.date,
        tithi: { index: t, name: tithiName(t), paksha: t < 15 ? "Shukla" : "Krishna" },
        skippedTithi: (tNext - t + 30) % 30 === 2 ? tithiName((t + 1) % 30) : null,
        nakshatra: { index: n, name: NAKSHATRAS[n] },
        sankranti: s1 !== s0 ? { index: s1, name: RASHIS[s1], english: RASHIS_EN[s1] } : null,
    };
};

/** The amanta and purnimanta month names at a moment (a Date), and whether it is an adhika month (in both reckonings). */
const monthAt = (date) => {
    const time = A.MakeTime(date);
    const m = lunarMonth(time);
    const krishna = ELEMENTS.tithi.at(time) >= 15;
    return { amanta: MONTHS[m.index], purnimanta: krishna && !m.adhika ? MONTHS[(m.index + 1) % 12] : MONTHS[m.index], adhika: m.adhika };
};

/**
 * Every tithi or nakshatra (`kind`) that begins from `from` up to `to` (Dates), with the moments it begins
 * and ends, found to the second. These moments are the same everywhere; nothing here depends on a place.
 * The last one's end is found even when it is after `to`.
 */
const periods = (kind, from, to) => {
    const el = ELEMENTS[kind];
    const STEP = 45 * 60 * 1000;
    const at = (ms) => el.at(A.MakeTime(new Date(ms)));
    // When the one in force at `from` began: step back until it changes, then find the moment.
    const first = at(from.getTime());
    let back = from.getTime();
    while (at(back) === first) back -= STEP;
    const firstStart = changeAt(el, at(back), A.MakeTime(new Date(back)), A.MakeTime(new Date(back + STEP)));
    const list = spans(el, A.MakeTime(from), A.MakeTime(to));
    const last = list[list.length - 1];
    if (!last.end) {
        // Carry on past `to` until it ends (a tithi or nakshatra lasts at most about 27 hours).
        last.end = spans(el, A.MakeTime(to), A.MakeTime(new Date(to.getTime() + 2 * 86400000)))[0].end;
    }
    const out = [];
    let start = firstStart;
    for (const s of list) {
        out.push({ index: s.index, start, end: s.end });
        start = s.end;
    }
    return out.filter((p) => p.start >= from && p.start < to);
};

/**
 * "6:16 am" in IST; with `ymd`, "6:16 am on 31 Dec" when it is not on that date. `round` rounds to the
 * nearest minute (sunrise, sunset and the periods of the day); without it the seconds are dropped.
 */
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const timeText = (d, ymd, round = false) => {
    if (!d) return "";
    const p = istParts(d, round);
    const h12 = p.hh % 12 === 0 ? 12 : p.hh % 12;
    const t = `${h12}:${String(p.mm).padStart(2, "0")} ${p.hh < 12 ? "am" : "pm"}`;
    if (!ymd) return t;
    const same = `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}` === ymd;
    return same ? t : `${t} on ${p.d} ${MONTH_SHORT[p.m - 1]}`;
};

module.exports = { day, brief, monthAt, periods, tithiName, timeText, ayanamsa, istParts, istMidnight, NAKSHATRAS, RASHIS, RASHIS_EN, TITHIS, YOGAS, MONTHS, VARAS, WEEKDAYS, MONTH_SHORT };
