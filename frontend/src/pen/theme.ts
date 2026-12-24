/**
 * Pen's own look (final directive of 24 Dec, section 05): warm white, ink, a restrained rose and
 * wine. The public pages use the same values (backend services/pen/pages.js), so a piece looks the
 * same signed in or out.
 */
export const pen = {
  bg: '#FBF9F8',
  surface: '#FFFFFF',
  ink: '#1F1A1C',
  soft: '#4A4245',
  muted: '#756A6E',
  line: '#EEE6E3',
  rose: '#C14778',
  roseInk: '#A3365F',
  wine: '#7A1F3D',
  roseSoft: '#FBEFF3',
};

/** A card design: a colour or a soft two-colour gradient, the text colour, and an optional frame or quotation mark. */
export type CardDesign = { bg: string; to?: string; ink: string; light?: boolean; frame?: boolean; mark?: boolean; rule?: boolean };

/** The card designs, the same as the public pages' tpl-* classes. "paper" is the default. */
export const DESIGNS: Record<string, CardDesign> = {
  paper: { bg: '#FBF8F3', ink: '#2B2326' },
  plain: { bg: '#FFFFFF', ink: '#2B2326', rule: true },
  serif: { bg: '#FFFDFB', ink: '#2B2326', mark: true },
  framed: { bg: '#FFFFFF', ink: '#2B2326', frame: true },
  ink: { bg: '#5E1630', ink: '#FBEFF3', light: true },
  rose: { bg: '#FBE3EA', to: '#F3B9CB', ink: '#4A1027' },
  blush: { bg: '#FFF4EF', to: '#FAD6DD', ink: '#4A1027' },
  wine: { bg: '#8A2346', to: '#3E0E20', ink: '#FFF4F7', light: true },
  dusk: { bg: '#3B2A4A', to: '#B84374', ink: '#FFF4F7', light: true },
  dawn: { bg: '#FFE7D6', to: '#F6B7C6', ink: '#4A1027' },
  night: { bg: '#1B1720', to: '#2E2636', ink: '#F6EDE4', light: true },
};

export const designOf = (key?: string | null): CardDesign => DESIGNS[key || ''] || DESIGNS.paper;

/** Kinds that can be set as a designed card (same list as the server's CARD_KINDS). */
export const CARD_KINDS = ['quote', 'poetry', 'shayari', 'ghazal', 'thought', 'post', 'feeling', 'memory', 'confession', 'reflection', 'humour', 'dedication', 'question', 'letter'];
/** Up to this many characters of text, a piece of a card kind is shown as a card (server: views.js CARD_CHARS). */
export const CARD_CHARS = 320;

/** Roughly the length of the text without formatting marks (the server counts the same way, more exactly). */
export const plainLength = (text: string) => text
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/[*_`#>~]/g, '')
  .replace(/\s+/g, ' ')
  .trim().length;

export type PenCategory = { key: string; label: string; primary?: boolean };

/**
 * Pen's navigation (section 07): Discover, Following, the primary categories, and More. Same keys
 * and labels as the server's CATEGORIES (constants.js); the address of a category is /pen/<key>.
 */
export const CATEGORIES: PenCategory[] = [
  { key: 'poetry', label: 'Poetry', primary: true },
  { key: 'stories', label: 'Stories', primary: true },
  { key: 'letters', label: 'Letters', primary: true },
  { key: 'thoughts', label: 'Thoughts' },
  { key: 'feelings', label: 'Feelings' },
  { key: 'dreams', label: 'Dreams' },
  { key: 'memories', label: 'Memories' },
  { key: 'confessions', label: 'Confessions' },
  { key: 'reflections', label: 'Reflections' },
  { key: 'humour', label: 'Humour' },
  { key: 'adventures', label: 'Adventures' },
  { key: 'travel', label: 'Travel' },
  { key: 'life-stories', label: 'Life stories' },
  { key: 'proud-moments', label: 'Proud moments' },
  { key: 'things-ive-built', label: "Things I've built" },
  { key: 'what-ive-discovered', label: "What I've discovered" },
  { key: 'lessons', label: "Lessons I've learned" },
  { key: 'milestones', label: 'Personal milestones' },
  { key: 'my-journey', label: 'My journey' },
  { key: 'works-in-progress', label: 'Works in progress' },
  { key: 'kindness', label: 'Acts of kindness' },
  { key: 'for-someone-special', label: 'For someone special' },
  { key: 'questions', label: 'Questions' },
  { key: 'relationships', label: 'Relationships' },
  { key: 'essays', label: 'Essays and articles' },
];
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
