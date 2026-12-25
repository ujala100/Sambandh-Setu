import { colors } from '../theme';
import type { KeyName, PayRange, PublicPay, RoleLocation } from './types';

/** Shown whenever approved pay is not published. Exact wording from the owner's brief. */
export const COMPENSATION_MESSAGE = 'Compensation shared during the hiring process';

const PERIOD: Record<string, string> = { hour: 'an hour', day: 'a day', week: 'a week', month: 'a month', year: 'a year', project: 'for the project' };

const money = (value: number, currency: string) => {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${currency} ${Math.round(value).toLocaleString()}`;
  }
};

/** "₹18,00,000 – ₹26,00,000 a year". */
export function formatRange(r: Pick<PayRange, 'min' | 'max' | 'currency' | 'period'>) {
  const period = PERIOD[r.period] ? ` ${PERIOD[r.period]}` : '';
  if (r.min != null && r.max != null && r.min !== r.max) return `${money(r.min, r.currency)} – ${money(r.max, r.currency)}${period}`;
  const one = r.min ?? r.max;
  if (one == null) return COMPENSATION_MESSAGE;
  return `${r.min == null ? 'Up to ' : r.max == null ? 'From ' : ''}${money(one, r.currency)}${period}`;
}

/** Pay for a public role card: the first approved public range, or the compensation sentence. */
export function formatPay(pay: PublicPay | null | undefined, country?: string) {
  if (!pay || !pay.shown || !pay.ranges.length) return pay?.message || COMPENSATION_MESSAGE;
  const r = (country && pay.ranges.find((x) => x.country === country)) || pay.ranges[0];
  return formatRange(r);
}

export function formatLocations(locations: RoleLocation[] | string[] | undefined, max = 2) {
  if (!locations?.length) return '';
  const names = (locations as any[]).map((l) => (typeof l === 'string' ? l : [l.city, l.countryName].filter(Boolean).join(', ') || l.region || l.countryName));
  const unique = [...new Set(names.filter(Boolean))];
  return unique.length > max ? `${unique.slice(0, max).join(' · ')} +${unique.length - max} more` : unique.join(' · ');
}

const locale = 'en-GB';

export function formatDate(iso?: string | null, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return '';
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(locale, opts).format(d);
}

/** Date and time in a given IANA time zone, with the zone name: "Fri 26 Dec 2026, 10:30 (Asia/Kolkata)". */
export function formatDateTime(iso?: string | null, timeZone?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    const text = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: timeZone || undefined }).format(d);
    return timeZone ? `${text} (${timeZone})` : text;
  } catch {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' } as any).format(d);
  }
}

export function timeAgo(iso?: string | null) {
  if (!iso) return '';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(s)) return '';
  if (s < 60) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

/** Days from today to a YYYY-MM-DD deadline (negative when it has passed). */
export function daysUntil(date?: string | null) {
  if (!date) return null;
  const end = new Date(`${date.slice(0, 10)}T23:59:59Z`).getTime();
  return Math.ceil((end - Date.now()) / 864e5);
}

export function deadlineText(date?: string | null) {
  const d = daysUntil(date);
  if (d == null) return '';
  if (d < 0) return `Closed ${formatDate(date)}`;
  if (d === 0) return 'Closes today';
  if (d === 1) return 'Closes tomorrow';
  return d <= 14 ? `Closes in ${d} days` : `Apply by ${formatDate(date)}`;
}

/** One amount, as an offer states it: "₹20,00,000 a year". Empty when there is none. */
export const formatOfferPay = (p?: { amount: number; currency: string; period: string } | null) =>
  (p ? formatRange({ min: p.amount, max: p.amount, currency: p.currency, period: p.period }) : '');

/** A role's seats (its openings), as offers hold them: "3 seats: 1 filled, 1 held by an offer, 1 free." */
export function seatsText(s: { total: number; filled: number; reserved: number; available: number }) {
  if (!s.total) return 'This role has no openings set, so no offer can be sent.';
  return `${s.total} ${s.total === 1 ? 'seat' : 'seats'}: ${s.filled} filled, ${s.reserved} held by ${s.reserved === 1 ? 'an offer' : 'offers'}, ${s.available} free.`;
}

export const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export const nameOf = (list: KeyName[] | undefined, key: string, fallback = key) => list?.find((x) => x.key === key)?.name || fallback;

// ---------------- Status colours ----------------

type Tone = { fg: string; bg: string; border: string };
const tone = (fg: string, bg: string, border = bg): Tone => ({ fg, bg, border });

/** Role statuses, public and console. Draft-like statuses appear only in the console. */
export const ROLE_TONE: Record<string, Tone> = {
  open: tone(colors.success, colors.successSoft),
  closing_soon: tone('#8A5A12', colors.warningSoft, '#EED9B5'),
  paused: tone(colors.muted, '#F1EEE8', colors.border),
  closed: tone(colors.textSoft, '#EEEAE3', colors.border),
  draft: tone('#5B4A8B', '#EFEBF8', '#DCD3F0'),
  requested: tone('#5B4A8B', '#EFEBF8', '#DCD3F0'),
  declined: tone(colors.danger, colors.dangerSoft),
  in_review: tone('#8A5A12', colors.warningSoft, '#EED9B5'),
  approved: tone(colors.primaryText, colors.primarySoft, colors.primaryLine),
  archived: tone(colors.faint, '#F1EEE8', colors.border),
};

export const APPLICATION_TONE: Record<string, Tone> = {
  draft: tone('#5B4A8B', '#EFEBF8', '#DCD3F0'),
  active: tone(colors.primaryText, colors.primarySoft, colors.primaryLine),
  hired: tone(colors.success, colors.successSoft),
  not_selected: tone(colors.textSoft, '#EEEAE3', colors.border),
  offer_declined: tone(colors.textSoft, '#EEEAE3', colors.border),
  withdrawn: tone(colors.muted, '#F1EEE8', colors.border),
};

export const toneFor = (status: string, kind: 'role' | 'application' = 'role'): Tone =>
  (kind === 'role' ? ROLE_TONE : APPLICATION_TONE)[status] || tone(colors.textSoft, '#F1EEE8', colors.border);

/** Public status from a role card (the API sends status 'open' and statusName 'Closing soon' near the deadline). */
export const publicStatusKey = (status: string, statusName?: string) => (status === 'open' && /closing/i.test(statusName || '') ? 'closing_soon' : status);
