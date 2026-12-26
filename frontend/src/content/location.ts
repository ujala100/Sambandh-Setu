/**
 * Searching the place list (content/places.ts) for the location picker. A place is shown and saved
 * as "City, State" in India, "City, Country" abroad, or just its name when that is also the name of
 * its state or country ("Delhi", "Chandigarh", "Singapore"). The server reads that text the same way
 * (backend services/places.js).
 */
import { ABROAD_PLACES, INDIA_PLACES, PLACE_ALIASES } from './places';

export const OUTSIDE_INDIA = 'Outside India';
export const PLACES_CREDIT = 'Place names adapted from GeoNames (geonames.org), CC BY 4.0.';

export type PlaceOption = { value: string; label: string; description?: string };
type Entry = { label: string; city: string; region: string; abroad: boolean; k: string; ck: string; words: string[]; all: string[] };

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const keyOf = (s: string) => fold(s).replace(/[^a-z0-9]/g, '');
const wordsOf = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Shown before anything is typed: the largest cities, every state capital people ask for most, and a few abroad. */
const FEATURED = [
  'Mumbai, Maharashtra', 'Delhi', 'New Delhi, Delhi', 'Bengaluru, Karnataka', 'Hyderabad, Telangana', 'Chennai, Tamil Nadu',
  'Kolkata, West Bengal', 'Pune, Maharashtra', 'Ahmedabad, Gujarat', 'Gurugram, Haryana', 'Noida, Uttar Pradesh', 'Jaipur, Rajasthan',
  'Lucknow, Uttar Pradesh', 'Chandigarh', 'Kochi, Kerala', 'Thiruvananthapuram, Kerala', 'Coimbatore, Tamil Nadu', 'Indore, Madhya Pradesh',
  'Bhopal, Madhya Pradesh', 'Nagpur, Maharashtra', 'Surat, Gujarat', 'Vadodara, Gujarat', 'Visakhapatnam, Andhra Pradesh',
  'Vijayawada, Andhra Pradesh', 'Bhubaneswar, Odisha', 'Patna, Bihar', 'Guwahati, Assam', 'Ranchi, Jharkhand', 'Raipur, Chhattisgarh',
  'Dehradun, Uttarakhand', 'Thane, Maharashtra', 'Navi Mumbai, Maharashtra', 'Ghaziabad, Uttar Pradesh', 'Mysuru, Karnataka',
  'Mangaluru, Karnataka', 'Ludhiana, Punjab', 'Amritsar, Punjab', 'Jammu, Jammu and Kashmir', 'Srinagar, Jammu and Kashmir',
  'Varanasi, Uttar Pradesh', 'Kanpur, Uttar Pradesh', 'Madurai, Tamil Nadu', 'Panaji, Goa', 'Shillong, Meghalaya', 'Puducherry',
  'Dubai, United Arab Emirates', 'London, United Kingdom', 'Singapore', 'New York, United States', 'Toronto, Canada', 'Sydney, Australia',
];
const FEATURED_RANK = new Map(FEATURED.map((l, i) => [l, i]));

let cache: Entry[] | null = null;
function entries(): Entry[] {
  if (cache) return cache;
  const out: Entry[] = [];
  const add = (city: string, region: string, abroad: boolean) => {
    const label = city === region ? city : `${city}, ${region}`;
    out.push({ label, city, region, abroad, k: keyOf(label), ck: keyOf(city), words: wordsOf(city), all: wordsOf(label) });
  };
  for (const [state, names] of Object.entries(INDIA_PLACES)) for (const city of names.split('|')) add(city, state, false);
  for (const [country, names] of Object.entries(ABROAD_PLACES)) for (const city of names.split('|')) add(city, country, true);
  out.push({ label: OUTSIDE_INDIA, city: OUTSIDE_INDIA, region: '', abroad: true, k: keyOf(OUTSIDE_INDIA), ck: keyOf(OUTSIDE_INDIA), words: wordsOf(OUTSIDE_INDIA), all: wordsOf(OUTSIDE_INDIA) });
  cache = out;
  return out;
}

export const placeCount = () => entries().length;

const optionOf = (e: Entry): PlaceOption => ({ value: e.label, label: e.label });

/**
 * Places matching what the member typed, best first: the name itself, names that start with it,
 * a word that starts with it (Noida finds Greater Noida), old names (Bangalore finds Bengaluru),
 * then every place in a state or country typed by name. With nothing typed, the featured list.
 */
export function searchPlaces(query: string, limit = 60): { options: PlaceOption[]; more: boolean } {
  const q = keyOf(query);
  const list = entries();
  if (!q) {
    const byLabel = new Map(list.map((e) => [e.label, e]));
    const featured = FEATURED.map((l) => byLabel.get(l)).filter(Boolean) as Entry[];
    return { options: [...featured.map(optionOf), { value: OUTSIDE_INDIA, label: OUTSIDE_INDIA }], more: false };
  }
  const qWords = wordsOf(query);
  const scored: [number, number, Entry][] = [];
  const featuredRank = (e: Entry) => FEATURED_RANK.get(e.label) ?? 999;
  for (const e of list) {
    let rank = -1;
    if (e.ck === q || e.k === q) rank = 0;
    else if (e.ck.startsWith(q)) rank = 1;
    else if (e.k.startsWith(q)) rank = 2;
    else if (e.words.some((w) => w.startsWith(q))) rank = 3;
    else if (qWords.length > 1 && qWords.every((qw) => e.all.some((w) => w.startsWith(qw)))) rank = 4;
    else if (keyOf(e.region).startsWith(q) && q.length >= 3) rank = 6;
    else if (q.length >= 4 && e.ck.includes(q)) rank = 7;
    if (rank >= 0) scored.push([rank, featuredRank(e), e]);
  }
  const byLabel = new Map(list.map((e) => [e.label, e]));
  for (const [alias, labels] of Object.entries(PLACE_ALIASES)) {
    if (!alias.startsWith(q) || (alias !== q && q.length < 3)) continue;
    for (const l of labels) {
      const e = byLabel.get(l);
      if (e) scored.push([alias === q ? 0.5 : 2.5, featuredRank(e), e]);
    }
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].city.length - b[2].city.length || a[2].label.localeCompare(b[2].label));
  const seen = new Set<string>();
  const unique = scored.filter(([, , e]) => (seen.has(e.label) ? false : (seen.add(e.label), true)));
  return { options: unique.slice(0, limit).map(([, , e]) => optionOf(e)), more: unique.length > limit };
}

/** True when the text is one of the listed places (anything else was typed by the member). */
export const isListedPlace = (value: string) => entries().some((e) => e.label === value);

/**
 * For the Discover filter: "Any", then cities (saved as the city's name, so "Kochi" also finds people
 * who typed "Kochi" without a state) and whole states or countries typed by name.
 */
export function searchPlaceFilter(query: string): { options: PlaceOption[]; more: boolean } {
  const q = keyOf(query);
  const any: PlaceOption = { value: '', label: 'Any' };
  const regions = q.length >= 3
    ? [...new Set(entries().filter((e) => e.region && keyOf(e.region).startsWith(q)).map((e) => e.region))]
      .map((r) => ({ value: r, label: r, description: 'Anywhere in this state or country' }))
    : [];
  const { options, more } = searchPlaces(query, 40);
  const cities = options.filter((o) => o.value !== OUTSIDE_INDIA).map((o) => ({ value: o.value.split(',')[0].trim(), label: o.label }));
  const seen = new Set<string>();
  const list = [...(q ? [] : [any]), ...regions, ...cities].filter((o) => (seen.has(o.value) ? false : (seen.add(o.value), true)));
  return { options: list, more };
}
