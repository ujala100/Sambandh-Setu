/**
 * Reading a member's location for matching.
 *
 * A location is the text the member chose or typed: "City, State" in India, "City, Country" abroad,
 * a place whose name is also its state or country ("Delhi", "Chandigarh", "Singapore"), or one of
 * the older choices ("Delhi, NCR", "Outside India"). Only that text is used: nothing is looked up,
 * guessed from a phone number or network address, or shared beyond what the member's privacy
 * settings already allow.
 *
 * Metro areas join towns that people treat as one city (Delhi with Gurugram and Noida, Mumbai with
 * Thane and Navi Mumbai), so two people a short commute apart are not ranked as strangers. They are
 * used for ranking and for the "same city" partner preference, never to widen who can see someone
 * who chose to be shown only in their own city.
 */
const COUNTRIES = new Set(require("../data/countries.json"));

const lc = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const parts = (loc) => String(loc || "").split(",").map((x) => x.trim()).filter(Boolean);

const STATES = new Set([
    "andaman and nicobar islands", "andhra pradesh", "arunachal pradesh", "assam", "bihar", "chandigarh", "chhattisgarh",
    "dadra and nagar haveli and daman and diu", "delhi", "goa", "gujarat", "haryana", "himachal pradesh", "jammu and kashmir",
    "jharkhand", "karnataka", "kerala", "ladakh", "lakshadweep", "madhya pradesh", "maharashtra", "manipur", "meghalaya",
    "mizoram", "nagaland", "odisha", "puducherry", "punjab", "rajasthan", "sikkim", "tamil nadu", "telangana", "tripura",
    "uttar pradesh", "uttarakhand", "west bengal",
]);
/** Other ways people write a state, including the older choice "Delhi, NCR". */
const STATE_ALIASES = {
    "ncr": "delhi", "delhi ncr": "delhi", "nct of delhi": "delhi", "new delhi": "delhi", "orissa": "odisha",
    "pondicherry": "puducherry", "uttaranchal": "uttarakhand", "j&k": "jammu and kashmir", "jammu & kashmir": "jammu and kashmir",
    "andaman and nicobar": "andaman and nicobar islands", "andaman & nicobar islands": "andaman and nicobar islands",
    "andaman & nicobar": "andaman and nicobar islands", "dadra and nagar haveli": "dadra and nagar haveli and daman and diu",
    "daman and diu": "dadra and nagar haveli and daman and diu", "tamilnadu": "tamil nadu", "tn": "tamil nadu",
    "up": "uttar pradesh", "mp": "madhya pradesh", "ap": "andhra pradesh", "wb": "west bengal", "hp": "himachal pradesh",
};
const canonicalState = (s) => {
    const x = lc(s);
    return STATES.has(x) ? x : STATE_ALIASES[x] || null;
};

/** Towns people treat as one city. Names as the location list writes them, in lower case. */
const METROS = {
    "Delhi NCR": { states: ["delhi"], towns: ["gurugram", "gurgaon", "noida", "greater noida", "ghaziabad", "faridabad", "sonipat",
        "bahadurgarh", "manesar", "loni", "sahibabad"] },
    "Mumbai": { towns: ["mumbai", "thane", "navi mumbai", "kalyan", "dombivli", "bhiwandi", "ulhasnagar", "ambarnath", "badlapur",
        "vasai", "virar", "nala sopara", "bhayandar", "mira bhayandar", "panvel", "borivali", "kamothe", "kharghar"] },
    "Kolkata": { towns: ["kolkata", "howrah", "bidhannagar", "barasat", "rajpur sonarpur", "maheshtala", "bali", "kamarhati",
        "panihati", "baranagar", "madhyamgram", "barrackpore", "new barrackpore", "north barrackpore", "shrirampur", "chandannagar",
        "hooghly", "naihati", "bhatpara", "uluberia", "budge budge", "south dum dum", "north dum dum", "dum dum", "titagarh",
        "khardaha", "kalyani", "garden reach", "rishra", "konnagar", "uttarpara", "baidyabati", "champdani", "bhadreswar",
        "bansberia", "halisahar", "kanchrapara", "gayespur", "pujali"] },
    "Bengaluru": { towns: ["bengaluru", "bangalore", "doddaballapura", "devanahalli", "hoskote", "nelamangala", "anekal",
        "bommanahalli", "krishnarajapuram", "byatarayanapura", "mahadevapura", "yelahanka", "kengeri", "dasarahalli", "attibele"] },
    "Hyderabad": { towns: ["hyderabad", "secunderabad", "kukatpally", "lal bahadur nagar", "quthbullapur", "serilingampally",
        "gajularamaram", "uppal kalan", "malkajgiri", "medchal", "shamshabad", "rajendranagar", "alwal", "kapra", "patancheru",
        "boduppal", "bandlaguda jagir", "jawaharnagar", "badangpet", "meerpet", "peerzadiguda", "nizampet", "manikonda"] },
    "Chennai": { towns: ["chennai", "ambattur", "avadi", "tambaram", "pallavaram", "tiruvottiyur", "madhavaram", "maduravoyal",
        "alandur", "poonamallee", "sholinganallur", "perungudi", "chengalpattu", "tiruvallur", "kanchipuram", "guduvancheri"] },
    "Pune": { towns: ["pune", "pimpri-chinchwad", "pimpri", "chinchwad", "talegaon dabhade", "chakan", "hinjewadi", "wagholi",
        "dehu road", "khadki", "lonavala"] },
    "Ahmedabad and Gandhinagar": { towns: ["ahmedabad", "gandhinagar"] },
    "Chandigarh Tricity": { states: ["chandigarh"], towns: ["chandigarh", "mohali", "panchkula", "zirakpur", "kharar"] },
    "Kochi": { towns: ["kochi", "kakkanad", "aluva", "thrippunithura", "tripunithura", "kalamassery", "maradu", "eloor", "angamaly"] },
};
const METRO_OF_TOWN = new Map();
const METRO_OF_STATE = new Map();
for (const [name, m] of Object.entries(METROS)) {
    for (const t of m.towns || []) METRO_OF_TOWN.set(t, name);
    for (const s of m.states || []) METRO_OF_STATE.set(s, name);
}

const OUTSIDE_INDIA = "outside india";

/** The city or town, in lower case ("" when none). */
const cityOf = (loc) => lc(parts(loc)[0]);

/** True for a place abroad: "Toronto, Canada", "Singapore", or the older choice "Outside India". */
const isAbroad = (loc) => {
    const p = parts(loc);
    if (!p.length) return false;
    if (lc(loc) === OUTSIDE_INDIA) return true;
    const last = lc(p[p.length - 1]);
    return !canonicalState(last) && COUNTRIES.has(last);
};

/**
 * The state for a place in India, or the country for a place abroad, in lower case; null when the
 * text does not say (a town typed without its state).
 */
const regionOf = (loc) => {
    const p = parts(loc);
    if (!p.length || lc(loc) === OUTSIDE_INDIA) return null;
    const last = lc(p[p.length - 1]);
    if (p.length === 1) return canonicalState(last) || (COUNTRIES.has(last) ? last : null);
    return canonicalState(last) || last;
};

/** States each metro area spans; a town of the same name in another state is not part of it. */
const METRO_STATES = {
    "Delhi NCR": ["delhi", "haryana", "uttar pradesh"], "Mumbai": ["maharashtra"], "Kolkata": ["west bengal"],
    "Bengaluru": ["karnataka"], "Hyderabad": ["telangana"], "Chennai": ["tamil nadu"], "Pune": ["maharashtra"],
    "Ahmedabad and Gandhinagar": ["gujarat"], "Chandigarh Tricity": ["chandigarh", "punjab", "haryana"], "Kochi": ["kerala"],
};

/** The metro area a place belongs to ("Delhi NCR"), or null. Only places in India have one. */
const metroOf = (loc) => {
    if (!lc(loc) || isAbroad(loc)) return null;
    const state = regionOf(loc);
    const byTown = METRO_OF_TOWN.get(cityOf(loc));
    if (byTown && (!state || METRO_STATES[byTown].includes(state))) return byTown;
    return (state && METRO_OF_STATE.get(state)) || null;
};

const sameCity = (a, b) => Boolean(cityOf(a)) && cityOf(a) === cityOf(b) && (regionOf(a) === regionOf(b) || !regionOf(a) || !regionOf(b));
/** Same city, or the same metro area. */
const sameArea = (a, b) => sameCity(a, b) || (Boolean(metroOf(a)) && metroOf(a) === metroOf(b));
const sameRegion = (a, b) => Boolean(regionOf(a)) && regionOf(a) === regionOf(b);

/**
 * How near two places are, 0..1, from the text alone: same city 1, same metro area 0.9, same state
 * or the same country abroad 0.6, India and abroad 0.1, anything else 0.25. Unknown 0.3.
 */
const nearness = (a, b) => {
    if (!lc(a) || !lc(b)) return 0.3;
    if (sameCity(a, b)) return 1;
    if (sameArea(a, b)) return 0.9;
    const abroadA = isAbroad(a);
    const abroadB = isAbroad(b);
    if (abroadA !== abroadB) return 0.1;
    if (sameRegion(a, b)) return 0.6;
    return abroadA ? 0.15 : 0.25;
};

/** What two people share, for a reason such as "You are both in Delhi NCR"; null when nothing. */
const sharedPlaceName = (a, b) => {
    if (sameCity(a, b)) return parts(b)[0];
    if (sameArea(a, b)) return metroOf(b);
    return null;
};

module.exports = { cityOf, regionOf, isAbroad, metroOf, sameCity, sameArea, sameRegion, nearness, sharedPlaceName, METROS, STATES };
