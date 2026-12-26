/**
 * Matching: Date and Friends, activities, Free this week, dealbreakers and the Casual agreement.
 *
 * The activity keys and labels are the same as services/matching.js ACTIVITIES; the backend test
 * matching-catalogue.test.js reads this file as text and fails when they differ.
 * The agreement and Friends wording are what members agree to: change the version label together
 * with the wording (versions() in services/consents.js), never one without the other.
 */

// ---------- The Casual agreement ----------

/**
 * Shown before a member chooses Casual or turns on Open to casual. `version` must equal
 * versions().casual_dating on the server, which refuses an agreement to any other version
 * (CONSENT_VERSION_CHANGED). For Open to casual, `openLine` replaces the second line.
 */
export const CASUAL_AGREEMENT = {
  version: 'casual-2026-12',
  title: 'Before you choose Casual',
  openTitle: 'Before you turn on Open to casual',
  lines: [
    'Casual is only for adults aged 18 and over who want something without commitment.',
    'While you are in Casual, you are shown only to adults who also chose Casual or said they are open to it. Nobody else sees that you chose Casual.',
    'Consent comes first, every time. Anyone can say no or change their mind at any point, including after agreeing to meet. Asking again after a no is not allowed.',
    'Explicit sexual content is not allowed anywhere on Sambandh, including Casual: no nude or sexual photos and no explicit messages.',
    'Offering or asking for money, gifts or anything else in return for meeting or for sex is not allowed. We act on reports of it.',
    'Meet in a public place first, tell a friend where you are going, and use Report if anything feels wrong.',
    'You can leave Casual at any time in Settings > Matching, and it takes effect straight away.',
    'We keep a record with your account that you agreed, when, and to which version of these rules. Choosing Casual is optional, and nothing else on Sambandh depends on it.',
  ],
  openLine: 'You stay in Date as before. Adults who chose Casual can also see you. Nobody else sees that you are open to it.',
  checkbox: 'I am 18 or over and I agree to these rules.',
} as const;

/** The agreement's lines for a choice: Casual itself, or Open to casual. */
export const agreementLines = (choice: 'casual' | 'open') =>
  CASUAL_AGREEMENT.lines.map((line, i) => (choice === 'open' && i === 1 ? CASUAL_AGREEMENT.openLine : line));

// ---------- Words used ----------

export const MATCHING_TEXT = {
  date: 'Dating and marriage, with the Setu journey.',
  friends: 'Friendship only. People you meet in Friends never see your dating profile.',
  friendsProfile: 'Friendship only. Your Friends profile shows your first name, age, city, photo, interests, values, languages, activities and About me for friends.',
  friendsPaused: 'Friends is paused at the moment. Your Friends profile is kept.',
  casual: 'Something casual, without commitment, between adults.',
  casualRow: 'Something casual, without commitment, between adults. We ask you to agree to the rules first.',
  casualPaused: 'Casual is paused at the moment. Nobody sees you in Date or Friends until it is back, or until you choose something else.',
  openToCasual: 'Also show me to adults looking for something casual. Only they will know.',
  openToCasualPaused: 'Casual is paused at the moment, so adults in Casual do not see you now. You can turn this off at any time.',
  dealbreakers: 'Dealbreakers work both ways. You will not see people who do not meet them, and they will not see you. People who have not answered that question are left out too.',
  freeThisWeek: 'Let people know you are free to meet this week, and for what.',
  freeNoMode: 'Friends is paused at the moment, so Free this week cannot be shown. To use it in Date, turn on Date in Settings > Matching.',
  friendship: 'You chose Friendship before Sambandh had Friends. You can keep it, choose another option, or turn on Friends above.',
  keepOneMode: 'Keep Date or Friends on. To take a break, use Hide profile in Discovery Settings.',
  footer: 'These choices change who you see and who sees you. Nobody sees a score.',
  checkIn: 'We added more choices under Looking for, and Friends. Check that your choices still fit.',
  friendsBioHelper: 'Keep it about friendship. No phone numbers, links or social media names.',
  friendRequestHelper: 'Keep it friendly. Friend requests are for friendship, not dating.',
  casualChatNote: 'Casual on Sambandh: consent first, no explicit messages or photos, and never money. Report anything that feels wrong.',
} as const;

/** "Date and Friends", "Date" or "Friends". Date counts as on until the server says otherwise. */
export function modesLabel(p?: { dateMode?: boolean; friendsMode?: boolean } | null) {
  if (!p) return undefined;
  const date = p.dateMode !== false, friends = !!p.friendsMode;
  return date && friends ? 'Date and Friends' : friends ? 'Friends' : 'Date';
}

/** Types that may be combined with Open to casual (services/matching.js OPEN_TO_CASUAL). */
export const OPEN_TO_CASUAL_TYPES = ['long_open', 'short_open', 'getting_to_know', 'exploring'];

// ---------- Activities ----------

export type Activity = { key: string; label: string; phrase: string; group: string };

export const ACTIVITY_GROUPS = ['Food and drink', 'Outdoors', 'Sport and fitness', 'Culture and going out', 'Games and hobbies', 'Learning and giving'] as const;

/** 38 activities in six groups. A member shows up to five; there is no free text. */
export const ACTIVITIES: Activity[] = [
  { key: 'coffee_chai', label: 'Coffee or chai', phrase: 'coffee or chai', group: 'Food and drink' },
  { key: 'dinner_out', label: 'Dinner out', phrase: 'dinner out', group: 'Food and drink' },
  { key: 'street_food', label: 'Street food', phrase: 'street food', group: 'Food and drink' },
  { key: 'cooking', label: 'Cooking together', phrase: 'cooking together', group: 'Food and drink' },
  { key: 'baking', label: 'Baking', phrase: 'baking', group: 'Food and drink' },
  { key: 'new_cafes', label: 'Trying new cafés', phrase: 'trying new cafés', group: 'Food and drink' },
  { key: 'walk', label: 'A walk', phrase: 'a walk', group: 'Outdoors' },
  { key: 'hiking', label: 'Hiking or trekking', phrase: 'hiking or trekking', group: 'Outdoors' },
  { key: 'cycling', label: 'Cycling', phrase: 'cycling', group: 'Outdoors' },
  { key: 'running', label: 'Running', phrase: 'running', group: 'Outdoors' },
  { key: 'picnic', label: 'A picnic', phrase: 'a picnic', group: 'Outdoors' },
  { key: 'day_trip', label: 'Day trips', phrase: 'day trips', group: 'Outdoors' },
  { key: 'gym', label: 'The gym', phrase: 'the gym', group: 'Sport and fitness' },
  { key: 'yoga', label: 'Yoga', phrase: 'yoga', group: 'Sport and fitness' },
  { key: 'cricket', label: 'Cricket', phrase: 'cricket', group: 'Sport and fitness' },
  { key: 'football', label: 'Football', phrase: 'football', group: 'Sport and fitness' },
  { key: 'badminton', label: 'Badminton', phrase: 'badminton', group: 'Sport and fitness' },
  { key: 'swimming', label: 'Swimming', phrase: 'swimming', group: 'Sport and fitness' },
  { key: 'dance_class', label: 'A dance class', phrase: 'a dance class', group: 'Sport and fitness' },
  { key: 'museums', label: 'Museums', phrase: 'museums', group: 'Culture and going out' },
  { key: 'art_galleries', label: 'Art galleries', phrase: 'art galleries', group: 'Culture and going out' },
  { key: 'heritage_walks', label: 'Heritage walks', phrase: 'heritage walks', group: 'Culture and going out' },
  { key: 'theatre', label: 'Theatre', phrase: 'theatre', group: 'Culture and going out' },
  { key: 'live_music', label: 'Live music', phrase: 'live music', group: 'Culture and going out' },
  { key: 'standup', label: 'Stand-up comedy', phrase: 'stand-up comedy', group: 'Culture and going out' },
  { key: 'movies', label: 'Movies', phrase: 'movies', group: 'Culture and going out' },
  { key: 'bookshops', label: 'Bookshops', phrase: 'bookshops', group: 'Culture and going out' },
  { key: 'book_club', label: 'A book club', phrase: 'a book club', group: 'Culture and going out' },
  { key: 'board_games', label: 'Board games', phrase: 'board games', group: 'Games and hobbies' },
  { key: 'video_games', label: 'Video games', phrase: 'video games', group: 'Games and hobbies' },
  { key: 'quiz_night', label: 'Quiz nights', phrase: 'quiz nights', group: 'Games and hobbies' },
  { key: 'photography', label: 'Photography', phrase: 'photography', group: 'Games and hobbies' },
  { key: 'art_class', label: 'Pottery or art classes', phrase: 'pottery or art classes', group: 'Games and hobbies' },
  { key: 'karaoke', label: 'Karaoke', phrase: 'karaoke', group: 'Games and hobbies' },
  { key: 'bowling', label: 'Bowling', phrase: 'bowling', group: 'Games and hobbies' },
  { key: 'volunteering', label: 'Volunteering', phrase: 'volunteering', group: 'Learning and giving' },
  { key: 'language_exchange', label: 'Learning a language', phrase: 'learning a language', group: 'Learning and giving' },
  { key: 'talks', label: 'Workshops and talks', phrase: 'workshops and talks', group: 'Learning and giving' },
];

export const MAX_ACTIVITIES = 5;
export const MAX_FREE_ACTIVITIES = 3;

const BY_KEY = new Map(ACTIVITIES.map((x) => [x.key, x]));

export const activityLabel = (key: string) => BY_KEY.get(key)?.label || '';

/** "a, b and c". */
export function listOf(items: string[], last = 'and') {
  const xs = items.filter(Boolean);
  if (xs.length <= 1) return xs[0] || '';
  return `${xs.slice(0, -1).join(', ')} ${last} ${xs[xs.length - 1]}`;
}

/** "hiking or trekking, board games and coffee or chai". Unknown keys are left out. */
export const activitySentence = (keys: string[]) => listOf(keys.map((k) => BY_KEY.get(k)?.phrase || '').filter(Boolean));

/** The same for activities as the server sends them ({ key, label }). */
export const activityRefsSentence = (refs: { key: string; label: string }[] = []) =>
  listOf(refs.map((r) => BY_KEY.get(r.key)?.phrase || (r.label || '').toLowerCase()).filter(Boolean));

// ---------- Free this week ----------

export type FreeDays = 'weekdays' | 'weekend' | 'any';
export type ShowIn = 'date' | 'friends' | 'both';

export const FREE_DAYS: { value: FreeDays; label: string; phrase: string }[] = [
  { value: 'weekdays', label: 'Weekdays', phrase: 'on weekdays' },
  { value: 'weekend', label: 'The weekend', phrase: 'at the weekend' },
  { value: 'any', label: 'Any day', phrase: 'any day' },
];
export const SHOW_IN: { value: ShowIn; label: string }[] = [
  { value: 'date', label: 'Date' },
  { value: 'friends', label: 'Friends' },
  { value: 'both', label: 'Both' },
];
export const daysPhrase = (d?: string) => FREE_DAYS.find((x) => x.value === d)?.phrase || '';

/** "a walk, coffee or chai · at the weekend", for the line "Free this week: …". */
export const freeThisWeekLine = (f?: { activities: { key: string; label: string }[]; days: string } | null) => {
  if (!f) return '';
  // Alternatives, not a list of plans: "a walk, coffee or chai", as written in the spec (3.7).
  const what = (f.activities || []).map((r) => BY_KEY.get(r.key)?.phrase || (r.label || '').toLowerCase()).filter(Boolean).join(', ');
  const when = daysPhrase(f.days);
  return [what, when].filter(Boolean).join(' · ');
};

// ---------- Friends ----------

/** Stored values and the labels shown ("I would like to meet as friends"). Everyone stands alone. */
export const FRIENDS_GENDERS: { value: string; label: string }[] = [
  { value: 'Woman', label: 'Women' },
  { value: 'Man', label: 'Men' },
  { value: 'Non-binary', label: 'Non-binary people' },
  { value: 'Everyone', label: 'Everyone' },
];

/** Ticking Everyone clears the others; ticking another option clears Everyone. */
export function toggleFriendsGender(current: string[], value: string) {
  if (current.includes(value)) return current.filter((g) => g !== value);
  if (value === 'Everyone') return ['Everyone'];
  return [...current.filter((g) => g !== 'Everyone'), value];
}

/** Suggested Friends ages from the member's own age: 8 years either side, within 18 to 80. */
export const friendsAgesFor = (age?: number | null) => {
  if (!age) return { ageMin: 18, ageMax: 80 };
  return { ageMin: Math.max(18, age - 8), ageMax: Math.min(80, age + 8) };
};

/** "Women and non-binary people, ages 21 to 37". */
export function friendsSummary(f?: { genders?: string[]; ageMin?: number; ageMax?: number } | null) {
  const labels = (f?.genders || []).map((g) => FRIENDS_GENDERS.find((x) => x.value === g)?.label || g);
  const who = listOf(labels.map((l, i) => (i === 0 ? l : l.toLowerCase())));
  const ages = f?.ageMin && f?.ageMax ? `ages ${f.ageMin} to ${f.ageMax}` : '';
  return [who, ages].filter(Boolean).join(', ');
}

// ---------- Date: who to meet ----------

/** Date uses the same choices as Friends: any of Women, Men and Non-binary people, or Everyone. */
export const MEET_GENDERS = FRIENDS_GENDERS;
export const toggleMeetGender = toggleFriendsGender;
/** "Women", "Men and non-binary people", "Everyone". */
export function meetSummary(genders?: string[] | null) {
  const labels = (genders || []).map((g) => FRIENDS_GENDERS.find((x) => x.value === g)?.label || g);
  return listOf(labels.map((l, i) => (i === 0 ? l : l.toLowerCase())));
}
/** Who the member chose, from GET /me (matching.date, or the older copy with the partner preferences). */
export function meetChoiceOf(profile?: { matching?: any; preferences?: any } | null): string[] {
  const own = profile?.matching?.date?.genders;
  const old = profile?.preferences?.basic?.genders;
  const list: string[] = Array.isArray(own) ? own : Array.isArray(old) ? old : [];
  return list.filter((g) => FRIENDS_GENDERS.some((x) => x.value === g));
}
export const MEET_TEXT = {
  question: 'Who would you like to meet?',
  heading: 'I would like to meet',
  hint: 'Choose one or more.',
  required: 'Choose who you would like to meet.',
  note: 'It works both ways: people who chose otherwise do not see you, and you do not see them. Your choice is private. It is not shown on your profile or to family members you invite.',
  discover: 'Before we suggest anyone in Date, tell us who you would like to meet. You can change this at any time in Settings > Matching.',
};

/** Shown where Friends is turned on. Turning Friends on records consent kind friends_mode with this version. */
export const FRIENDS_NOTE = {
  version: 'friends-2026-12',
  title: 'Friends',
  text: 'Your Friends profile shows your first name, age, city, photo, interests, values, languages, activities and About me for friends to members who turned on Friends and fit your choices. Your dating profile is never shown in Friends. You can turn Friends off at any time in Settings > Matching.',
} as const;

// ---------- Dealbreakers ----------

export type DealbreakerKey = 'type' | 'ageRange' | 'maritalStatus' | 'languages' | 'diet' | 'career';
export const DEALBREAKER_ORDER: DealbreakerKey[] = ['type', 'ageRange', 'maritalStatus', 'languages', 'diet', 'career'];

/** Titles, the Partner preferences section where each is set, and the description built from the member's own choices. */
export const DEALBREAKER_TEXT: Record<DealbreakerKey, { title: string; section: string; text: (v: { label?: string; close?: string; min?: number; max?: number; status?: string; languages?: string; stages?: string }) => string }> = {
  type: { title: 'Looking for', section: '', text: (v) => `Only people looking for something close to ${v.label}${v.close ? `: ${v.close}` : ''}.` },
  ageRange: { title: 'Age range', section: 'basic', text: (v) => `Only people aged ${v.min} to ${v.max}.` },
  maritalStatus: { title: 'Marital status', section: 'basic', text: (v) => `Only people who are ${v.status}.` },
  languages: { title: 'A shared language', section: 'additional', text: (v) => `Only people who speak ${v.languages}.` },
  diet: { title: 'Vegetarian', section: 'lifestyle', text: () => 'Only people who eat vegetarian.' },
  career: { title: 'Career stage', section: 'basic', text: (v) => `Only people at these career stages: ${v.stages}.` },
};

// ---------- Work: colleagues and a confirmed work email (services/matching.js) ----------

export const WORK_TEXT = {
  heading: 'Work',
  hideTitle: 'Hide me from people at my workplace or college',
  hideOn: (org: string) => `Members who confirmed a work email at ${org} don't see you, and you don't see them, in Date or Friends.`,
  hideOff: (org: string) => `Members who confirmed a work email at ${org} can see you if they turned this off too.`,
  hideNoEmail: 'This starts when you confirm a work or college email. Only its organisation counts, never a profession or an employer someone typed.',
  hideShared: 'Your work email is at an address many organisations share, so we cannot tell who your colleagues are.',
  confirmedTitle: 'Only people with a confirmed work email',
  confirmedText: 'In Date, you see only members who confirmed a work or college email in the last year, and only they see you.',
  confirmedNeeds: 'Confirm your own work email first. This works both ways.',
  confirmedLapsed: 'Your work email needs confirming again. Until you do, this is paused and members who fit your other choices can see you.',
  confirmLink: 'Confirm a work email',
  confirmAgain: 'Confirm your work email again',
};
export const DEALBREAKER_NOT_SET = 'Set this in Partner preferences first';

/** Close Looking for types (services/matching.js closeTypes): the ladder one step either way, and the flexible types together. */
const LADDER = ['marriage', 'serious', 'long_open', 'short_open'];
const FLEXIBLE = ['getting_to_know', 'exploring', 'friendship'];
export function closeTypes(x: string, y: string) {
  if (!x || !y) return false;
  if (x === y) return true;
  if (x === 'casual' || y === 'casual') return false;
  const ix = LADDER.indexOf(x), iy = LADDER.indexOf(y);
  if (ix >= 0 && iy >= 0) return Math.abs(ix - iy) <= 1;
  if (FLEXIBLE.includes(x) && FLEXIBLE.includes(y)) return true;
  return (FLEXIBLE.includes(x) && iy >= 1) || (FLEXIBLE.includes(y) && ix >= 1);
}
