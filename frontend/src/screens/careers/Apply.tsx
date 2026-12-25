/**
 * CareersApply (/careers/roles/:slug/apply): apply for a role.
 *
 * Signed out: what the role is, then sign in or create a careers account on the page. Signed in: the
 * application for the role is started or resumed (POST /careers/me/applications returns the one that
 * already exists); one that was already sent shows its status instead.
 *
 * The form has up to six steps: contact details, experience and CV, background (right to work, notice
 * period, education, work history, publications, certifications, pay expectations), the role's
 * questions, adjustments, and review and consent. The CV is a link to a file in the candidate's own cloud storage
 * (Google Drive, OneDrive, Dropbox and the like), shared so that anyone with the link can view it. What is on screen is the source of truth: changes are saved in
 * the background (PATCH, debounced), a value the API would refuse stays on screen with the reason and is
 * not sent, and a failed save keeps everything that was typed and tries again.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ariaCurrent } from '../../ui/a11y';
import { AppState, Platform, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { colors, fonts, radius, space } from '../../theme';
import { useLayout } from '../../hooks/useLayout';
import {
  Button, CheckRow, ConfirmDialog, EmptyState, ErrorState, FieldLabel, type IconName, IconButton, InfoNote, Loading, RadioRow, Sheet, StepBar, SuccessMark, TextField,
  TextLink, useToast,
} from '../../ui';
import { ApiError, Careers, errorMessage } from '../../careers/api';
import { useCareers } from '../../careers/CareersContext';
import { useDocumentMeta } from '../../careers/meta';
import { formatDate, formatLocations } from '../../careers/format';
import type { ApplicationDetails, CandidateApplication, CandidateDocument, PrivacyNotice, RoleQuestion } from '../../careers/types';
import { Banner, BulletList, CONTENT_MAX, CareersFooter, CareersLayout, NavLink, Panel, Paused, Select, StatusPill, careersStyles, fieldError, isCode, isPaused } from '../../careers/ui';
import { AuthSwitch, type JoinResult, SeparateNote, SignInForm, VerifyEmailPanel } from '../../careers/ui/candidate-auth';
import {
  CountryField, LINK_ERROR, PHONE_ERROR, PHONE_HINT, TimeZoneField, countryName, deviceTimeZone, isNotFound, isTimeZone, linkOk, numberOk, phoneOk, useMeta, useResource,
} from '../../careers/ui/candidate-kit';

// ---------------- The form and the API's checks ----------------

type StepKey = 'contact' | 'experience' | 'background' | 'questions' | 'adjustments' | 'review';
const STEP_LABELS: Record<StepKey, string> = {
  contact: 'Contact details', experience: 'Experience and CV', background: 'Background', questions: 'Questions', adjustments: 'Adjustments', review: 'Review and send',
};

/** The background step. Same keys and limits as the API (services/hiring/applications.js DETAIL_TEXT). */
const DETAIL_LIMITS: Record<keyof ApplicationDetails, number> = {
  workAuthorisation: 40, noticePeriod: 40, availability: 300, payExpectation: 200, education: 2000, employment: 3000, publications: 2000, certifications: 1000,
};
const DETAIL_KEYS = Object.keys(DETAIL_LIMITS) as (keyof ApplicationDetails)[];
const EMPTY_DETAILS: ApplicationDetails = { workAuthorisation: '', noticePeriod: '', availability: '', payExpectation: '', education: '', employment: '', publications: '', certifications: '' };
/** Used if the lists cannot be loaded; the API's own lists (services/hiring/catalog.js) are the same. */
const WORK_AUTHORISATION = [
  { key: 'yes', name: 'Yes, I already have the right to work there' },
  { key: 'needs_permit', name: 'I would need a visa or work permit' },
  { key: 'unsure', name: "I'm not sure" },
];
const NOTICE_PERIODS = [
  { key: 'now', name: 'I can start straight away' }, { key: '2_weeks', name: 'Up to 2 weeks' }, { key: '1_month', name: 'About 1 month' },
  { key: '2_months', name: 'About 2 months' }, { key: '3_months', name: 'About 3 months' }, { key: 'longer', name: 'More than 3 months' },
];

/** Files uploaded before CV links replaced uploads: shown so they can be removed, never asked for. */
const DOC_NAMES: Record<string, string> = { cv: 'CV', cover_letter: 'Cover letter', portfolio: 'Portfolio' };

/** Services named next to a CV link. Same list as the API (services/hiring/common.js CLOUD_SERVICES). */
const CLOUD_SERVICES: [string, RegExp][] = [
  ['Google Drive', /(^|\.)(drive|docs)\.google\.com$/],
  ['OneDrive', /(^|\.)(onedrive\.live\.com|1drv\.ms|sharepoint\.com)$/],
  ['Dropbox', /(^|\.)(dropbox\.com|db\.tt)$/],
  ['iCloud Drive', /(^|\.)icloud\.com$/],
  ['Box', /(^|\.)box\.com$/],
  ['Zoho WorkDrive', /(^|\.)workdrive\.zoho\.(com|in|eu)$|(^|\.)zohoexternal\.(com|in|eu)$/],
  ['MEGA', /(^|\.)mega\.(nz|io)$/],
  ['pCloud', /(^|\.)pcloud\.(com|link)$/],
  ['Proton Drive', /(^|\.)drive\.proton\.me$/],
];
const parseLink = (raw: string): URL | null => {
  const v = raw.trim();
  if (!v) return null;
  try { return new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`); } catch { return null; }
};
const cloudService = (raw: string) => {
  const host = parseLink(raw)?.hostname.toLowerCase() || '';
  return CLOUD_SERVICES.find(([, re]) => re.test(host))?.[0] || '';
};
/** The checks services/hiring/common.js cvLink makes, so a link it would refuse stays on screen with the reason. */
const cvLinkProblem = (raw: string) => {
  if (!raw.trim()) return '';
  const url = parseLink(raw);
  if (!url) return 'Paste the full link to your CV, starting with https://';
  if (url.protocol !== 'https:') return 'Use the secure link that starts with https://';
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[') || /(^|\.)localhost$/.test(host) || url.username || url.password) {
    return 'Paste the sharing link from your cloud storage, such as Google Drive, OneDrive or Dropbox';
  }
  if (/(^|\.)drive\.google\.com$/.test(host) && /^\/drive(\/u\/\d+)?\/(my-drive|home|recent|starred|shared-with-me)?\/?$/.test(url.pathname)) {
    return "This is the link to your Drive, not to your CV. Open the file's sharing settings and copy the file's own link.";
  }
  if (url.href.length > 500) return 'This link is too long. Copy the sharing link again: it can be up to 500 characters.';
  return '';
};

/** Exact wording from the brief. Never ask about health conditions or disability details. */
const ADJUSTMENTS_PROMPT = 'Tell us about any adjustments that would help you during the process';

type Form = {
  fullName: string; phone: string; country: string; timezone: string; links: string[]; cvLink: string; experience: string; adjustments: string; source: string;
  answers: Record<string, string>; details: ApplicationDetails;
};
type Missing = { field: string; message: string };

const formFrom = (app: CandidateApplication): Form => ({
  fullName: app.form.fullName || '',
  phone: app.form.phone || '',
  country: app.form.country && app.form.country !== 'WW' ? app.form.country : '',
  timezone: app.form.timezone || '',
  links: app.form.links?.length ? [...app.form.links] : [''],
  cvLink: app.form.cvLink || '',
  experience: app.form.experience || '',
  adjustments: app.form.adjustments || '',
  source: app.form.source || '',
  answers: Object.fromEntries(Object.entries(app.form.answers || {}).map(([k, v]) => [k, String(v ?? '')])),
  details: { ...EMPTY_DETAILS, ...Object.fromEntries(DETAIL_KEYS.map((k) => [k, String(app.form.details?.[k] ?? '')])) },
});

const cleanLinkList = (links: string[]) => links.map((l) => l.trim()).filter(Boolean);

/** The value the API receives for one form key ('phone', 'links', 'answers.<id>'...). */
const valueOf = (f: Form, key: string): unknown => {
  if (key.startsWith('answers.')) return f.answers[key.slice(8)] ?? '';
  if (key.startsWith('details.')) return f.details[key.slice(8) as keyof ApplicationDetails] ?? '';
  if (key === 'links') return cleanLinkList(f.links);
  return (f as unknown as Record<string, unknown>)[key] ?? '';
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const toBody = (snap: Record<string, unknown>) => {
  const body: Record<string, unknown> = {};
  const answers: Record<string, unknown> = {};
  const details: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(snap)) {
    const t = typeof v === 'string' ? v.trim() : v;
    if (k.startsWith('answers.')) answers[k.slice(8)] = t;
    else if (k.startsWith('details.')) details[k.slice(8)] = t;
    else body[k] = t;
  }
  if (Object.keys(answers).length) body.answers = answers;
  if (Object.keys(details).length) body.details = details;
  return body;
};

/**
 * The format checks the API makes when saving (services/hiring/applications.js saveDraft and
 * checkAnswer), so a value it would refuse is kept on screen and not sent. Required fields are only
 * checked when the application is sent.
 */
const localError = (key: string, f: Form, questions: RoleQuestion[]): string => {
  switch (key) {
    case 'fullName': return f.fullName.trim().length > 80 ? 'Keep your name under 80 characters' : '';
    case 'phone': return f.phone.trim() && !phoneOk(f.phone) ? PHONE_ERROR : '';
    case 'timezone': return f.timezone.trim() && !isTimeZone(f.timezone) ? 'Choose a time zone such as Asia/Kolkata' : '';
    case 'links': {
      const list = cleanLinkList(f.links);
      if (list.length > 6) return 'Add up to 6 links';
      return list.some((l) => !linkOk(l)) ? LINK_ERROR : '';
    }
    case 'cvLink': return cvLinkProblem(f.cvLink);
    case 'experience': return f.experience.trim().length > 4000 ? 'Keep this under 4,000 characters' : '';
    case 'adjustments': return f.adjustments.trim().length > 600 ? 'Keep this under 600 characters' : '';
    default: break;
  }
  if (key.startsWith('details.')) {
    const k = key.slice(8) as keyof ApplicationDetails;
    const max = DETAIL_LIMITS[k] || 300;
    return (f.details[k] || '').trim().length > max ? `Keep this under ${max.toLocaleString('en')} characters` : '';
  }
  if (key.startsWith('answers.')) {
    const id = key.slice(8);
    const q = questions.find((x) => x.id === id);
    const v = String(f.answers[id] ?? '').trim();
    if (!q || !v) return '';
    const max = q.type === 'long_text' ? 3000 : 300;
    if (v.length > max) return `Keep your answer under ${max.toLocaleString('en')} characters`;
    if (q.type === 'number' && !numberOk(v)) return 'Enter a number, for example 3 or 4.5';
    if (q.type === 'url' && !linkOk(v)) return LINK_ERROR;
    if (q.type === 'yes_no' && v !== 'yes' && v !== 'no') return 'Choose yes or no';
    if (q.type === 'single_choice' && !(q.options || []).includes(v)) return 'Choose one of the options';
  }
  return '';
};

/** What the API will ask for when the application is sent (missingFor in applications.js). */
const missingFor = (f: Form, app: CandidateApplication): Missing[] => {
  const out: Missing[] = [];
  if (f.fullName.trim().length < 2) out.push({ field: 'fullName', message: 'Your full name' });
  if (!f.phone.trim()) out.push({ field: 'phone', message: 'A phone number with country code' });
  if (!f.country) out.push({ field: 'country', message: 'Your country' });
  if (!f.timezone.trim()) out.push({ field: 'timezone', message: 'Your time zone' });
  if (f.experience.trim().length < 40) out.push({ field: 'experience', message: 'A few sentences about your relevant experience' });
  if (app.role.cvRequired && !f.cvLink.trim() && !app.documents.some((d) => d.kind === 'cv')) out.push({ field: 'cvLink', message: 'A link to your CV' });
  if (!f.details.workAuthorisation) out.push({ field: 'details.workAuthorisation', message: 'Whether you have the right to work where this role is based' });
  for (const q of app.questions) if (q.required && !String(f.answers[q.id] ?? '').trim()) out.push({ field: `answers.${q.id}`, message: q.prompt });
  return out;
};

const stepOf = (field: string): StepKey => {
  if (field.startsWith('answers.')) return 'questions';
  if (field.startsWith('details.')) return 'background';
  if (['fullName', 'phone', 'country', 'timezone', 'email'].includes(field)) return 'contact';
  if (['experience', 'links', 'cvLink', 'cv', 'cover_letter', 'portfolio', 'file', 'source'].includes(field)) return 'experience';
  if (field === 'adjustments') return 'adjustments';
  return 'review';
};

const answerText = (q: RoleQuestion, v?: string) => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (q.type === 'yes_no') return s === 'yes' ? 'Yes' : s === 'no' ? 'No' : s;
  return s;
};

// ---------------- Autosave ----------------

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'invalid' | 'error' | 'signedOut';
type SaveView = { state: SaveState; error?: unknown };

/**
 * Saves changed fields in the background. One request at a time; changes made while a request is
 * on its way go in the next one. A field the API refuses is left out until it changes (the others
 * are sent again without it). Network and server errors are retried with a growing delay.
 */
function useAutosave({ appId, formRef, questionsRef, signedIn, onServer, onConflict }: {
  appId: string; formRef: React.MutableRefObject<Form>; questionsRef: React.MutableRefObject<RoleQuestion[]>; signedIn: boolean;
  onServer: (app: CandidateApplication) => void; onConflict: (e: ApiError) => void;
}) {
  const [view, setView] = useState<SaveView>({ state: 'idle' });
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const dirty = useRef(new Set<string>());
  const rejected = useRef(new Map<string, string>());
  const inflight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const lastError = useRef<unknown>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoff = useRef(0);
  const mounted = useRef(true);
  const idRef = useRef(appId);
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;
  const cb = useRef({ onServer, onConflict });
  cb.current = { onServer, onConflict };

  const engine = useMemo(() => {
    const blocked = (k: string) => {
      const f = formRef.current;
      return !!localError(k, f, questionsRef.current) || rejected.current.get(k) === JSON.stringify(valueOf(f, k));
    };
    const sendable = () => [...dirty.current].filter((k) => !blocked(k));
    const setErr = (key: string, message: string) => { if (mounted.current) setServerErrors((s) => ({ ...s, [key]: message })); };
    const clearErrs = (keys: string[]) => {
      if (!mounted.current) return;
      setServerErrors((s) => {
        if (!keys.some((k) => k in s)) return s;
        const n = { ...s };
        keys.forEach((k) => { delete n[k]; });
        return n;
      });
    };
    const clearTimers = () => {
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    };

    const run = async () => {
      lastError.current = null;
      for (let round = 0; round < 6; round += 1) {
        const keys = sendable();
        if (!keys.length) return;
        const form = formRef.current;
        const snap: Record<string, unknown> = {};
        keys.forEach((k) => { snap[k] = valueOf(form, k); });
        if (mounted.current) setView({ state: 'saving' });
        try {
          const next = await Careers.saveApplication(idRef.current, toBody(snap));
          const now = formRef.current;
          keys.forEach((k) => {
            if (same(valueOf(now, k), snap[k])) dirty.current.delete(k);
            rejected.current.delete(k);
          });
          clearErrs(keys);
          backoff.current = 0;
          if (mounted.current) cb.current.onServer(next);
          // Changes typed meanwhile go in the next debounced save, not straight away.
          return;
        } catch (e) {
          const field = e instanceof ApiError && e.status === 400
            ? (e.details || []).map((d: any) => d?.field).find((f: unknown): f is string => typeof f === 'string' && keys.includes(f))
            : undefined;
          if (field) {
            // Keep it on screen with the API's reason, and send the other changes without it.
            rejected.current.set(field, JSON.stringify(snap[field]));
            setErr(field, fieldError(e, field) || errorMessage(e));
            continue;
          }
          lastError.current = e;
          return;
        }
      }
    };

    const settle = () => {
      if (!mounted.current) return;
      const e = lastError.current;
      if (e) {
        if (e instanceof ApiError && e.status === 401) { setView({ state: 'signedOut' }); return; }
        if (e instanceof ApiError && (e.status === 404 || e.status === 409)) { setView({ state: 'error', error: e }); cb.current.onConflict(e); return; }
        setView({ state: 'error', error: e });
        const transient = !(e instanceof ApiError) || e.status === 0 || e.status >= 500 || e.status === 429 || e.code === 'FEATURE_OFF';
        if (transient) {
          const wait = e instanceof ApiError && e.status === 429 ? 15000 : e instanceof ApiError && e.code === 'FEATURE_OFF' ? 60000 : Math.min(60000, 5000 * 2 ** backoff.current);
          backoff.current += 1;
          retryTimer.current = setTimeout(() => { retryTimer.current = null; void saveNow(); }, wait);
        }
        return;
      }
      const keys = [...dirty.current];
      if (keys.some(blocked)) setView({ state: 'invalid' });
      else if (keys.length) setView({ state: 'pending' });
      else setView({ state: 'saved' });
    };

    const saveNow = (): Promise<void> => {
      clearTimers();
      if (inflight.current) { again.current = true; return inflight.current; }
      if (!signedInRef.current) {
        // No session: keep everything until the person signs in again.
        if (mounted.current && dirty.current.size) setView({ state: 'signedOut' });
        return Promise.resolve();
      }
      const p = run().catch(() => undefined).finally(() => {
        inflight.current = null;
        if (again.current && !lastError.current && sendable().length) { again.current = false; void saveNow(); return; }
        again.current = false;
        settle();
      });
      inflight.current = p;
      return p;
    };

    const change = (key: string) => {
      dirty.current.add(key);
      const f = formRef.current;
      if (rejected.current.has(key) && rejected.current.get(key) !== JSON.stringify(valueOf(f, key))) {
        rejected.current.delete(key);
        clearErrs([key]);
      }
      if (mounted.current) setView((v) => (v.state === 'signedOut' ? v : { state: 'pending' }));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { timer.current = null; void saveNow(); }, 800);
    };

    /** Saves everything that can be saved. True when nothing is left unsaved. */
    const flushAll = async (): Promise<boolean> => {
      for (let i = 0; i < 6; i += 1) {
        if (inflight.current) { await inflight.current; continue; }
        if (!sendable().length) break;
        await saveNow();
        if (lastError.current) return false;
      }
      return dirty.current.size === 0;
    };

    return {
      saveNow, change, flushAll, sendable, clearTimers,
      hasUnsaved: () => dirty.current.size > 0 || !!inflight.current,
      retry: () => { backoff.current = 0; void saveNow(); },
    };
    // Everything it reads lives in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      engine.clearTimers();
      // Leaving the page: send what is left.
      if (engine.sendable().length) void engine.saveNow();
    };
  }, [engine]);

  // Signed in again after the session ended: send what waited.
  useEffect(() => { if (signedIn && dirty.current.size) void engine.saveNow(); }, [signedIn, engine]);

  // Closing the tab or the app: save now, and on the web warn about unsaved changes.
  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
      const before = (e: any) => { if (engine.hasUnsaved()) { e.preventDefault(); e.returnValue = ''; } };
      const hidden = () => { if (document.visibilityState === 'hidden' && engine.sendable().length) void engine.saveNow(); };
      window.addEventListener('beforeunload', before);
      document.addEventListener('visibilitychange', hidden);
      return () => { window.removeEventListener('beforeunload', before); document.removeEventListener('visibilitychange', hidden); };
    }
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active' && engine.sendable().length) void engine.saveNow(); });
    return () => sub.remove();
  }, [engine]);

  return { view, serverErrors, change: engine.change, saveNow: engine.saveNow, flushAll: engine.flushAll, retry: engine.retry };
}

// ---------------- The page ----------------

type Started = { owner: string; slug: string; app: CandidateApplication; existing: boolean };

export function CareersApply() {
  const route = useRoute<any>();
  const slug = route.params?.slug ? String(route.params.slug) : '';
  const { ready, account } = useCareers();
  useDocumentMeta({ title: 'Apply · Careers · Sambandh Setu', noindex: true });
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollTop = useCallback(() => { scrollRef.current?.scrollTo({ y: 0, animated: false }); }, []);
  const [started, setStarted] = useState<Started | null>(null);
  const [startError, setStartError] = useState<unknown>(null);
  const [sent, setSent] = useState<CandidateApplication | null>(null);
  const [gone, setGone] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const tried = useRef('');
  const accountId = account?.id || '';

  /** Starts or resumes the application, once per role and account (force: again). */
  const start = useCallback(async (force = false) => {
    if (!accountId || !slug) return;
    const key = `${slug}:${accountId}`;
    if (!force && tried.current === key) return;
    tried.current = key;
    setStartError(null);
    setGone(false);
    try {
      const app = await Careers.startApplication(slug);
      if (tried.current === key) setStarted({ owner: accountId, slug, app, existing: !!app.existing });
    } catch (e) {
      if (tried.current === key) {
        setStartError(e);
        // The session ended: start again when the person signs back in.
        if (e instanceof ApiError && e.status === 401) tried.current = '';
      }
    }
  }, [accountId, slug]);

  useEffect(() => { start(); }, [start]);

  const onConflict = useCallback((e: ApiError) => {
    if (e.status === 404) setGone(true);
    else start(true);
  }, [start]);

  // The wizard stays on screen when the session ends (nothing typed is lost); another account starts over.
  const mine = started && started.slug === slug && (!accountId || started.owner === accountId) ? started : null;
  const appId = mine?.app.id;
  const isSent = !!sent;
  useEffect(() => { scrollTop(); }, [appId, isSent, scrollTop]);

  let content: React.ReactNode;
  if (!slug) content = <RoleMissing />;
  else if (sent && mine && sent.id === mine.app.id) content = <Confirmation app={sent} />;
  else if (gone && mine) content = <Gone onRestart={() => start(true)} />;
  else if (mine && mine.app.status === 'draft' && mine.app.canEdit) {
    content = (
      <Wizard key={mine.app.id} initial={mine.app} existing={mine.existing} codeSent={codeSent} scrollTop={scrollTop} onConflict={onConflict}
        onSubmitted={(a) => { setSent(a); setStarted((s) => (s ? { ...s, app: a } : s)); }} />
    );
  } else if (!ready) content = <Loading label="Loading" />;
  else if (!account) content = <SignedOut slug={slug} onJoined={(r) => setCodeSent(r.codeSent)} />;
  else if (mine) content = mine.app.status === 'draft' ? <ClosedDraft app={mine.app} /> : <AlreadyApplied app={mine.app} />;
  else if (startError) content = <StartProblem error={startError} slug={slug} onRetry={() => start(true)} />;
  else content = <Loading label="Opening your application" />;

  return <Frame scrollRef={scrollRef}>{content}</Frame>;
}

/** Careers frame with this page's own scroll view (so a new step starts at the top). */
function Frame({ children, scrollRef }: { children: React.ReactNode; scrollRef: React.RefObject<ScrollViewInstance | null> }) {
  const { width, wide, gutter } = useLayout();
  // The layout centres its body at CONTENT_MAX; let the scroll view reach the window edges on wide screens.
  const bleed = Math.max(0, (width - CONTENT_MAX) / 2);
  return (
    <CareersLayout scroll={false} padded={false} active="jobs">
      <ScrollView ref={scrollRef} style={{ flex: 1, marginHorizontal: -bleed }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        <View style={{ width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center', paddingHorizontal: gutter, paddingTop: wide ? space.xl : space.lg }}>
          {children}
        </View>
        <View style={{ flexGrow: 1 }} />
        <CareersFooter />
      </ScrollView>
    </CareersLayout>
  );
}

// ---------------- Before the form ----------------

function SignedOut({ slug, onJoined }: { slug: string; onJoined: (r: JoinResult) => void }) {
  const { wide } = useLayout();
  const role = useResource(() => Careers.role(slug), [slug]);
  if (isPaused(role.error)) return <Paused />;
  if (isNotFound(role.error)) return <RoleMissing />;
  if (role.loading && !role.data) return <Loading label="Loading the role" />;
  const r = role.data;
  if (r && !r.canApply) return <RoleClosed title={r.title} slug={slug} />;

  const intro = (
    <View style={{ gap: space.sm }}>
      <Text style={styles.eyebrow}>Apply</Text>
      <Text style={[styles.h1, !wide && styles.h1Small]} accessibilityRole="header">{r ? r.title : 'Apply for this role'}</Text>
      {r ? <Text style={careersStyles.meta}>{[r.family?.name, formatLocations(r.locations), r.workModeName].filter(Boolean).join(' · ')}</Text> : null}
      {role.error ? <Banner tone="warning" text={`We couldn't load the role details. ${errorMessage(role.error)}`} /> : null}
      <Text style={[careersStyles.body, { marginTop: space.sm }]}>
        Sign in or create a careers account to apply. Your answers save as you go, so you can stop and finish later.
      </Text>
      <View style={{ marginTop: space.sm }}>
        <BulletList icon="checkmark-circle-outline" color={colors.success} items={[
          'A few short steps: contact details, your experience and CV, your background, any questions from the hiring team, adjustments, and a final check.',
          r?.cvRequired
            ? 'Have a link to your CV ready: put it in Google Drive, OneDrive, Dropbox or similar, and share it so that anyone with the link can view it.'
            : 'You can add a link to your CV in Google Drive, OneDrive, Dropbox or similar, shared so that anyone with the link can view it.',
          'A person reads every application. We never ask applicants for payment, ID documents or bank details.',
        ]} />
      </View>
    </View>
  );
  const form = <AuthSwitch initial="join" next={{ name: 'CareersApply', params: { slug } }} onDone={onJoined} />;
  if (wide) {
    return (
      <View style={{ flexDirection: 'row', gap: space.xxl, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0, maxWidth: 560 }}>{intro}</View>
        <View style={{ width: 460 }}>{form}</View>
      </View>
    );
  }
  return <View style={{ gap: space.xl }}>{intro}{form}</View>;
}

function RoleMissing() {
  const nav = useNavigation<any>();
  return (
    <View style={styles.narrow}>
      <EmptyState icon="search-outline" title="We couldn't find this role" text="It may have been removed, or the link may be incomplete."
        action="Browse open roles" onAction={() => nav.navigate('CareersJobs')} />
    </View>
  );
}

function RoleClosed({ title, slug, text }: { title: string; slug: string; text?: string }) {
  const nav = useNavigation<any>();
  return (
    <View style={styles.narrow}>
      <EmptyState icon="lock-closed-outline" tint="amber" title="This role isn't taking applications" text={text || `${title} is not open for applications right now.`} />
      <View style={{ gap: space.sm, marginTop: space.lg }}>
        <Button title="Browse open roles" onPress={() => nav.navigate('CareersJobs')} />
        <Button title="View the role" variant="outline" onPress={() => nav.navigate('CareersRole', { slug })} />
      </View>
    </View>
  );
}

function StartProblem({ error, slug, onRetry }: { error: unknown; slug: string; onRetry: () => void }) {
  if (isPaused(error)) return <Paused />;
  if (isNotFound(error)) return <RoleMissing />;
  if (isCode(error, 'ROLE_NOT_OPEN')) return <RoleClosed title="This role" slug={slug} text={errorMessage(error)} />;
  return <ErrorState title="We couldn't open your application" message={errorMessage(error)} onRetry={onRetry} />;
}

function AlreadyApplied({ app }: { app: CandidateApplication }) {
  const nav = useNavigation<any>();
  const active = app.status === 'active';
  const open = () => (typeof nav.replace === 'function' ? nav.replace('CareersApplication', { id: app.id }) : nav.navigate('CareersApplication', { id: app.id }));
  return (
    <View style={styles.narrow}>
      <EmptyState icon="document-text-outline" tint="green"
        title={active ? `You've already applied for ${app.role.title}` : `You applied for ${app.role.title} before`}
        text={active
          ? `Your application ${app.ref} was sent${app.submittedAt ? ` on ${formatDate(app.submittedAt)}` : ''}. You can follow it and message the hiring team from your application page.`
          : `That application (${app.ref}) is closed. You can see what happened on your application page.`} />
      <View style={{ alignItems: 'center', marginTop: space.md }}>
        <StatusPill status={app.status} label={active ? app.stage || app.statusName : app.statusName} kind="application" />
      </View>
      <View style={{ gap: space.sm, marginTop: space.lg }}>
        <Button title="View your application" arrow onPress={open} />
        <Button title="Browse other roles" variant="outline" onPress={() => nav.navigate('CareersJobs')} />
      </View>
    </View>
  );
}

function ClosedDraft({ app }: { app: CandidateApplication }) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      await Careers.deleteDraft(app.id);
      setConfirm(false);
      toast.show('Application deleted');
      nav.navigate('CareersDashboard');
    } catch (e) {
      setConfirm(false);
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.narrow}>
      <EmptyState icon="lock-closed-outline" tint="amber" title="This role isn't taking applications now"
        text={`You started an application for ${app.role.title}, but the role stopped taking applications, so it can't be sent. The hiring team hasn't seen it.`} />
      <View style={{ gap: space.sm, marginTop: space.lg }}>
        <Button title="Browse open roles" onPress={() => nav.navigate('CareersJobs')} />
        <Button title="Delete what I filled in" variant="dangerOutline" onPress={() => setConfirm(true)} />
      </View>
      <ConfirmDialog visible={confirm} destructive busy={busy} title="Delete this application?" confirmLabel="Delete application" onCancel={() => setConfirm(false)} onConfirm={remove}
        message="Your answers and files for this role will be deleted. It was never sent, so the hiring team hasn't seen it. This can't be undone." />
    </View>
  );
}

function Gone({ onRestart }: { onRestart: () => void }) {
  const nav = useNavigation<any>();
  return (
    <View style={styles.narrow}>
      <EmptyState icon="trash-outline" title="This application was deleted" text="It may have been deleted in another window. You can start a new application for this role." />
      <View style={{ gap: space.sm, marginTop: space.lg }}>
        <Button title="Start a new application" onPress={onRestart} />
        <Button title="Go to your applications" variant="outline" onPress={() => nav.navigate('CareersDashboard')} />
      </View>
    </View>
  );
}

function Confirmation({ app }: { app: CandidateApplication }) {
  const nav = useNavigation<any>();
  const open = () => (typeof nav.replace === 'function' ? nav.replace('CareersApplication', { id: app.id }) : nav.navigate('CareersApplication', { id: app.id }));
  return (
    <View style={styles.narrow}>
      <SuccessMark size={104} />
      <Text style={[styles.h1, styles.h1Small, { textAlign: 'center' }]} accessibilityRole="header">Application sent</Text>
      <Text style={[careersStyles.body, { textAlign: 'center', marginTop: space.sm }]}>
        Thank you for applying for {app.role.title}. You can follow your application in your careers account.
      </Text>
      <Panel style={{ alignItems: 'center', marginTop: space.lg }}>
        <Text style={careersStyles.caption}>Your reference</Text>
        <Text style={styles.ref} selectable accessibilityLabel={`Your reference is ${app.ref.split('').join(' ')}`}>{app.ref}</Text>
      </Panel>
      <Text style={[careersStyles.h3, { marginTop: space.xl, marginBottom: space.sm }]} accessibilityRole="header">What happens next</Text>
      <BulletList icon="checkmark-circle-outline" color={colors.success} items={[
        'A person on the hiring team reads every application. People make every decision: there is no automated ranking or rejection.',
        "You'll see updates and messages from the hiring team in your careers account, with a notification when something changes.",
        app.steps.length > 1 ? `The steps for this role: ${app.steps.join(', ')}.` : '',
        'Need to change something? Send the hiring team a message from your application page.',
      ].filter(Boolean)} />
      <Banner tone="info" style={{ marginTop: space.lg }} text="Sambandh Setu never asks applicants for payment. If anyone asks you to pay to be considered, don't." />
      <View style={{ gap: space.sm, marginTop: space.xl }}>
        <Button title="View your application" arrow onPress={open} />
        <Button title="Go to your applications" variant="outline" onPress={() => nav.navigate('CareersDashboard')} />
        <Button title="Browse more roles" variant="text" onPress={() => nav.navigate('CareersJobs')} />
      </View>
    </View>
  );
}

// ---------------- The form ----------------

function Wizard({ initial, existing, codeSent, scrollTop, onSubmitted, onConflict }: {
  initial: CandidateApplication; existing: boolean; codeSent: boolean; scrollTop: () => void;
  onSubmitted: (app: CandidateApplication) => void; onConflict: (e: ApiError) => void;
}) {
  const nav = useNavigation<any>();
  const toast = useToast();
  const { wide } = useLayout();
  const { account, me, refresh } = useCareers();
  const { meta, error: metaError } = useMeta();
  const [app, setApp] = useState(initial);
  const [form, setForm] = useState<Form>(() => formFrom(initial));
  const formRef = useRef(form);
  const questionsRef = useRef(app.questions);
  questionsRef.current = app.questions;
  const ownerEmail = useRef(account?.email || initial.form.email || '');

  // Documents change only through the document calls, so a slower save response never brings back a removed file.
  const onServer = useCallback((next: CandidateApplication) => setApp((a) => ({ ...next, documents: a.documents })), []);
  const saver = useAutosave({ appId: initial.id, formRef, questionsRef, signedIn: !!account, onServer, onConflict });

  const [step, setStep] = useState<StepKey>('contact');
  const [moved, setMoved] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState<Partial<Record<StepKey, boolean>>>({});
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [incomplete, setIncomplete] = useState<Missing[]>([]);
  const [stepError, setStepError] = useState('');
  const [editName, setEditName] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [docBusy, setDocBusy] = useState('');
  const [docErr, setDocErr] = useState('');
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);

  const update = (key: string, patch: Partial<Form> | ((f: Form) => Form)) => {
    const next = typeof patch === 'function' ? patch(formRef.current) : { ...formRef.current, ...patch };
    formRef.current = next;
    setForm(next);
    saver.change(key);
    setExtra((s) => {
      if (!s[key]) return s;
      const n = { ...s };
      delete n[key];
      return n;
    });
  };
  const set = (key: 'fullName' | 'phone' | 'country' | 'timezone' | 'cvLink' | 'experience' | 'adjustments' | 'source') => (v: string) => update(key, { [key]: v } as Partial<Form>);
  const setAnswer = (id: string) => (v: string) => update(`answers.${id}`, (f) => ({ ...f, answers: { ...f.answers, [id]: v } }));
  const setDetail = (k: keyof ApplicationDetails) => (v: string) => update(`details.${k}`, (f) => ({ ...f, details: { ...f.details, [k]: v } }));
  const touch = (key: string) => () => setTouched((t) => (t[key] ? t : { ...t, [key]: true }));

  // Fill in what we already know: this device's time zone, and the account name.
  useEffect(() => {
    const f = formRef.current;
    const tz = deviceTimeZone();
    if (!f.timezone.trim() && tz && isTimeZone(tz)) update('timezone', { timezone: tz });
    const name = (account?.name || '').trim();
    if (f.fullName.trim().length < 2 && name.length >= 2) update('fullName', { fullName: name });
    // Once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const questions = app.questions;
  const steps: StepKey[] = questions.length ? ['contact', 'experience', 'background', 'questions', 'adjustments', 'review'] : ['contact', 'experience', 'background', 'adjustments', 'review'];
  const current: StepKey = steps.includes(step) ? step : 'adjustments';
  const index = steps.indexOf(current);
  const keysOf = (k: StepKey): string[] => (k === 'contact' ? ['fullName', 'phone', 'country', 'timezone']
    : k === 'experience' ? ['experience', 'cvLink', 'links', 'source']
      : k === 'background' ? DETAIL_KEYS.map((d) => `details.${d}`)
        : k === 'questions' ? questions.map((q) => `answers.${q.id}`)
        : k === 'adjustments' ? ['adjustments'] : []);
  const missing = missingFor(form, app);
  const stepDone = (k: StepKey) => k !== 'review' && !missing.some((m) => stepOf(m.field) === k) && !keysOf(k).some((key) => localError(key, form, questions));
  const stillMissing = incomplete.filter((m) => missing.some((x) => x.field === m.field));

  const err = (key: string) => {
    const local = touched[key] || checked[stepOf(key)] ? localError(key, form, questions) : '';
    return local || saver.serverErrors[key] || extra[key] || undefined;
  };

  const go = (k: StepKey) => {
    void saver.saveNow();
    setStep(k);
    setMoved(true);
    setStepError('');
    scrollTop();
  };
  const next = () => {
    const bad = keysOf(current).filter((key) => localError(key, formRef.current, questions));
    if (bad.length) {
      setChecked((c) => ({ ...c, [current]: true }));
      setStepError('Please fix the fields marked in red before you continue.');
      return;
    }
    if (index < steps.length - 1) go(steps[index + 1]);
  };
  const back = () => { if (index > 0) go(steps[index - 1]); };
  const later = async () => {
    const ok = await saver.flushAll();
    if (ok) {
      toast.show('Your answers are saved. You can finish from your applications.');
      nav.navigate('CareersDashboard');
    } else {
      toast.show('Some changes are not saved yet. Check the fields marked in red, or try again.', 'error');
    }
  };

  // ---- Files uploaded before CV links ----

  const removeDoc = async (doc: CandidateDocument) => {
    setDocErr('');
    setDocBusy(doc.id);
    try {
      // The API answers { documents } here, not the whole application.
      const res = (await Careers.removeDocument(app.id, doc.id)) as unknown as { documents?: CandidateDocument[] };
      setApp((a) => ({ ...a, documents: Array.isArray(res?.documents) ? res.documents : a.documents.filter((d) => d.id !== doc.id) }));
    } catch (e) {
      setDocErr(errorMessage(e));
    } finally {
      setDocBusy('');
    }
  };

  // ---- Send ----

  const reloadApp = async () => {
    try { setApp(await Careers.application(app.id)); } catch { /* keep what we have */ }
  };

  const submit = async () => {
    setSubmitError(null);
    setConsentError('');
    if (me?.emailVerificationRequired) {
      setSubmitError(new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Confirm your email address first, so the hiring team can reach you.'));
      return;
    }
    if (!consent) { setConsentError('Tick this box to confirm you have read the privacy notice.'); return; }
    setSubmitting(true);
    try {
      const saved = await saver.flushAll();
      if (!saved) {
        setSubmitError(new ApiError(0, 'NOT_SAVED', 'Some of your answers are not saved yet. Check the fields marked in red, or try again.'));
        return;
      }
      const sentApp = await Careers.submit(app.id, { consent: true, noticeVersion: app.notice.version });
      onSubmitted(sentApp);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INCOMPLETE') {
        const list: Missing[] = (e.details || []).filter((d: any) => typeof d?.field === 'string').map((d: any) => ({ field: d.field, message: String(d.message || d.field) }));
        setIncomplete(list);
        setExtra((s) => ({ ...s, ...Object.fromEntries(list.map((m) => [m.field, m.field === 'cvLink' ? 'Please add a link to your CV' : 'Please fill this in to send your application'])) }));
        const first = list.map((m) => stepOf(m.field)).find((k) => steps.includes(k)) || 'review';
        if (first !== 'review') {
          setChecked((c) => ({ ...c, [first]: true }));
          go(first);
        } else setSubmitError(e);
      } else if (e instanceof ApiError && e.code === 'ALREADY_SUBMITTED') {
        onConflict(e);
      } else if (isCode(e, 'EMAIL_NOT_VERIFIED')) {
        refresh();
        setSubmitError(e);
      } else if (e instanceof ApiError && e.status === 400 && fieldError(e, 'consent')) {
        // The notice changed since the page opened: show the new one and ask again.
        setConsent(false);
        setConsentError(`${errorMessage(e)} The notice may have been updated: please read it again.`);
        reloadApp();
      } else if (e instanceof ApiError && e.status === 400) {
        const field = (e.details || []).map((d: any) => d?.field).find((f: unknown): f is string => typeof f === 'string');
        if (field) {
          setExtra((s) => ({ ...s, [field]: fieldError(e, field) || e.message }));
          const k = stepOf(field);
          if (k !== 'review' && steps.includes(k)) { setChecked((c) => ({ ...c, [k]: true })); go(k); }
        }
        setSubmitError(e);
      } else {
        setSubmitError(e);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ---- Steps ----

  const family = typeof app.role.family === 'string' ? app.role.family : app.role.family?.name;
  const sourceOptions = (meta?.sources || []).map((s) => ({ value: s.key, label: s.name }));
  const sourceName = meta?.sources?.find((s) => s.key === form.source)?.name || '';

  const contact = (
    <View>
      <StepHead title="Contact details" text="How the hiring team can reach you. These details also fill in your next application." />
      {editName || form.fullName.trim().length < 2 ? (
        <TextField label="Full name" required value={form.fullName} onChangeText={set('fullName')} onBlur={touch('fullName')} autoComplete="name" textContentType="name"
          maxLength={80} error={err('fullName')} helper="As you'd like the hiring team to see it." />
      ) : (
        <ReadOnly label="Full name" value={form.fullName} action="Change" onAction={() => setEditName(true)} />
      )}
      <ReadOnly label="Email address" value={account?.email || ownerEmail.current} note="From your careers account. The hiring team writes to this address." />
      <TextField label="Phone number" required value={form.phone} onChangeText={set('phone')} onBlur={touch('phone')} keyboardType="phone-pad" autoComplete="tel"
        textContentType="telephoneNumber" placeholder="+91 98765 43210" helper={PHONE_HINT} maxLength={24} error={err('phone')} />
      <CountryField required value={form.country} onChange={set('country')} countries={meta?.countries} error={err('country')}
        helper={metaError ? "We couldn't load the list of countries. Check your connection, then reload the page." : 'Where you live now.'} />
      <TimeZoneField required value={form.timezone} onChangeText={set('timezone')} onBlur={touch('timezone')} error={err('timezone')} />
    </View>
  );

  const service = cloudService(form.cvLink);
  const experience = (
    <View>
      <StepHead title="Experience and CV" text="Tell the hiring team about the experience that matters for this role, and share your CV." />
      <TextField label="Your relevant experience" required multiline value={form.experience} onChangeText={set('experience')} onBlur={touch('experience')}
        maxLength={4000} counter={4000} error={err('experience')}
        placeholder="For example: where you have done similar work, what you were responsible for, and what came of it."
        helper={form.experience.trim().length < 40 ? 'A few sentences is enough (at least 40 characters).' : undefined} />
      <TextField label="Link to your CV" required={app.role.cvRequired} optional={!app.role.cvRequired} value={form.cvLink} onChangeText={set('cvLink')}
        onBlur={touch('cvLink')} placeholder="https://drive.google.com/file/d/…" autoCapitalize="none" autoCorrect={false} keyboardType="url"
        textContentType="URL" maxLength={500} icon="link-outline" error={err('cvLink')}
        helper={service && !localError('cvLink', form, questions) ? `${service} link. Check that it is shared so anyone with the link can view it.` : undefined} />
      <CvSteps />
      {app.documents.length ? (
        <View style={{ gap: space.sm, marginBottom: space.lg }}>
          <Text style={styles.helper}>Uploaded earlier. Files are no longer needed: the link above is enough.</Text>
          {app.documents.map((d) => (
            <View key={d.id} style={styles.oldDoc}>
              <Ionicons name="document-text-outline" size={18} color={colors.primary} />
              <Text style={[careersStyles.body, { flex: 1 }]} numberOfLines={1}>{`${DOC_NAMES[d.kind] || d.kind}: ${d.filename}`}</Text>
              <Button title="Remove" size="sm" variant="dangerOutline" full={false} onPress={() => removeDoc(d)} loading={docBusy === d.id} disabled={!!docBusy}
                accessibilityLabel={`Remove ${d.filename}`} />
            </View>
          ))}
          {docErr ? <ErrorText text={docErr} /> : null}
        </View>
      ) : null}
      <LinksEditor links={form.links} onChange={(links) => update('links', { links })} onBlur={touch('links')} showErrors={!!(touched.links || checked.experience)}
        error={saver.serverErrors.links || extra.links} />
      {sourceOptions.length ? (
        <Select label="How did you hear about this role?" optional value={form.source} options={sourceOptions} onChange={set('source')} placeholder="Choose one"
          error={err('source')} style={{ marginBottom: space.lg }} />
      ) : null}
    </View>
  );

  const workOptions = (meta?.workAuthorisation?.length ? meta.workAuthorisation : WORK_AUTHORISATION).map((o) => ({ value: o.key, label: o.name }));
  const noticeOptions = (meta?.noticePeriods?.length ? meta.noticePeriods : NOTICE_PERIODS).map((o) => ({ value: o.key, label: o.name }));
  const workName = workOptions.find((o) => o.value === form.details.workAuthorisation)?.label || '';
  const noticeName = noticeOptions.find((o) => o.value === form.details.noticePeriod)?.label || '';
  const detailField = (k: keyof ApplicationDetails, label: string, placeholder: string, multiline = true) => (
    <TextField label={label} optional multiline={multiline} value={form.details[k]} onChangeText={setDetail(k)} onBlur={touch(`details.${k}`)}
      maxLength={DETAIL_LIMITS[k]} counter={multiline ? DETAIL_LIMITS[k] : undefined} error={err(`details.${k}`)} placeholder={placeholder} />
  );
  const background = (
    <View>
      <StepHead title="Background" text="Only the question about the right to work is needed. Fill in the rest if your CV does not already cover it." />
      <ChoiceGroup label={`Do you have the right to work where this role is based${formatLocations(app.role.locations) ? ` (${formatLocations(app.role.locations)})` : ''}?`}
        required options={workOptions} value={form.details.workAuthorisation} onChange={setDetail('workAuthorisation')} error={err('details.workAuthorisation')}
        help="We ask so that we can tell you early if a role needs something you don't have. We never ask for ID documents in an application." />
      <Select label="When could you start?" optional value={form.details.noticePeriod} options={noticeOptions} onChange={setDetail('noticePeriod')} placeholder="Choose one"
        error={err('details.noticePeriod')} style={{ marginBottom: space.lg }} />
      {detailField('availability', 'Anything else about your availability', 'For example: available from 1 March, or only for part of the week until then.', false)}
      {detailField('payExpectation', 'Pay expectations', 'For example: a range, or "open to discussion".', false)}
      <Text style={[styles.helper, { marginTop: -space.sm, marginBottom: space.lg }]}>Optional. Only the people running the process see this, not the interviewers. We never ask what you earn now.</Text>
      {detailField('education', 'Education', 'Qualifications, where you studied, and when.')}
      {detailField('employment', 'Work history', 'Recent jobs: the organisation, your role, and when.')}
      {detailField('publications', 'Research and publications', 'Papers, talks, patents or other published work, with links if you have them.')}
      {detailField('certifications', 'Certifications', 'Professional certifications or licences, and when you got them.')}
    </View>
  );

  const questionStep = (
    <View>
      <StepHead title="Questions from the hiring team" text="Answer in your own words. Questions marked with * need an answer before you can send your application." />
      {questions.map((q) => (
        <QuestionField key={q.id} q={q} value={form.answers[q.id] ?? ''} onChange={setAnswer(q.id)} onBlur={touch(`answers.${q.id}`)} error={err(`answers.${q.id}`)} />
      ))}
    </View>
  );

  const adjustments = (
    <View>
      <StepHead title="Adjustments" text="Optional. If something would make the process work better for you, let us know." />
      <TextField label={ADJUSTMENTS_PROMPT} optional multiline value={form.adjustments} onChangeText={set('adjustments')} onBlur={touch('adjustments')}
        maxLength={600} counter={600} error={err('adjustments')}
        placeholder="For example: extra time for a written task, captions on video calls, step-free access, or interview times that fit around other commitments." />
      <InfoNote icon="lock-closed-outline"
        text="You don't need to tell us about any health condition or disability, or explain why you're asking. Only the people arranging your interviews see this, not the interviewers. You can also leave it empty and ask later in a message." />
    </View>
  );

  const review = (
    <View>
      <StepHead title="Review and send" text="Check your application. You can't edit it after you send it, but you can always message the hiring team." />
      {missing.length ? (
        <Banner tone="warning" title="Before you can send your application, please add:" style={{ marginBottom: space.lg }}>
          <MissingList items={missing} onGo={(field) => go(stepOf(field))} />
        </Banner>
      ) : null}
      <SummaryCard title="Contact details" onEdit={() => go('contact')} items={[
        { label: 'Full name', value: form.fullName.trim() },
        { label: 'Email address', value: account?.email || ownerEmail.current },
        { label: 'Phone number', value: form.phone.trim() },
        { label: 'Country', value: countryName(form.country, meta?.countries) },
        { label: 'Time zone', value: form.timezone.trim() },
      ]} />
      <SummaryCard title="Experience and CV" onEdit={() => go('experience')} items={[
        { label: 'Your relevant experience', value: form.experience.trim(), long: true },
        { label: 'Link to your CV', value: form.cvLink.trim() },
        { label: 'Professional links', value: cleanLinkList(form.links).join('\n') },
        ...app.documents.map((d) => ({ label: `${DOC_NAMES[d.kind] || d.kind} (uploaded earlier)`, value: d.filename })),
        ...(sourceOptions.length ? [{ label: 'How you heard about this role', value: sourceName }] : []),
      ]} />
      <SummaryCard title="Background" onEdit={() => go('background')} items={[
        { label: 'Right to work where the role is based', value: workName },
        { label: 'When you could start', value: noticeName },
        { label: 'Availability', value: form.details.availability.trim() },
        { label: 'Pay expectations', value: form.details.payExpectation.trim() },
        { label: 'Education', value: form.details.education.trim(), long: true },
        { label: 'Work history', value: form.details.employment.trim(), long: true },
        { label: 'Research and publications', value: form.details.publications.trim(), long: true },
        { label: 'Certifications', value: form.details.certifications.trim(), long: true },
      ]} />
      {questions.length ? (
        <SummaryCard title="Questions" onEdit={() => go('questions')} items={questions.map((q) => ({ label: q.prompt, value: answerText(q, form.answers[q.id]), long: q.type === 'long_text' }))} />
      ) : null}
      <SummaryCard title="Adjustments" onEdit={() => go('adjustments')} items={[{ label: ADJUSTMENTS_PROMPT, value: form.adjustments.trim() || 'None', long: true }]} />
      <NoticeSummary notice={app.notice} />
      <CheckRow checked={consent} onPress={() => { setConsent(!consent); setConsentError(''); }} label="I have read the candidate privacy notice"
        description={`I agree to Sambandh Setu using my application as the notice${app.notice.version ? ` (version ${app.notice.version})` : ''} describes.`}
        style={consentError ? { borderColor: colors.danger } : undefined} />
      {consentError ? <ErrorText text={consentError} /> : null}
      {me?.emailVerificationRequired ? (
        <Panel style={{ marginTop: space.lg }}>
          <Text style={[careersStyles.h3, { marginBottom: space.xs }]} accessibilityRole="header">Confirm your email address</Text>
          <VerifyEmailPanel sent={codeSent} intro="Confirm your email address before you send your application, so the hiring team can reach you."
            onVerified={() => { setSubmitError(null); toast.show('Email address confirmed'); }} />
        </Panel>
      ) : null}
      {me?.restricted ? (
        <InfoNote tone="amber" style={{ marginTop: space.lg }}
          text="You asked us to restrict the use of your data. You can still send this application, but the hiring team can't move it forward until the restriction is lifted." />
      ) : null}
      {submitError ? <Banner tone="error" text={errorMessage(submitError)} style={{ marginTop: space.lg }} /> : null}
      <Button title="Send application" icon="paper-plane-outline" onPress={submit} loading={submitting} disabled={!app.canEdit || !!me?.emailVerificationRequired}
        style={{ marginTop: space.lg }} />
      <Text style={[careersStyles.caption, { textAlign: 'center', marginTop: space.sm }]}>
        Sambandh Setu never asks applicants for payment, ID documents or bank details.
      </Text>
    </View>
  );

  const body = current === 'contact' ? contact : current === 'experience' ? experience : current === 'background' ? background
    : current === 'questions' ? questionStep : current === 'adjustments' ? adjustments : review;
  const signedOut = !account || saver.view.state === 'signedOut';

  const banners = (
    <>
      {existing && !moved ? (
        <Banner tone="info" style={{ marginBottom: space.lg }} text="Welcome back. Your answers were saved, so you can carry on where you left off." />
      ) : null}
      {signedOut ? (
        <Banner tone="warning" title="You've been signed out" style={{ marginBottom: space.lg }} action="Sign in" onAction={() => setSignInOpen(true)}
          text="Your answers are still here. Sign in again to keep saving them." />
      ) : null}
      {!app.canEdit ? (
        <Banner tone="warning" title="This role stopped taking applications" style={{ marginBottom: space.lg }}
          text="Your answers are saved, but this application can't be sent." />
      ) : null}
      {stillMissing.length && current !== 'review' ? (
        <Banner tone="warning" title="Before you can send your application, please add:" style={{ marginBottom: space.lg }}>
          <MissingList items={stillMissing} onGo={(field) => go(stepOf(field))} />
        </Banner>
      ) : null}
      {stepError ? <Banner tone="error" text={stepError} style={{ marginBottom: space.lg }} /> : null}
    </>
  );

  const footer = (
    <View style={[styles.footer, !wide && styles.footerPhone]}>
      {index > 0 ? <Button title="Back" variant="ghost" icon="arrow-back" full={!wide} onPress={back} /> : null}
      {wide ? <View style={{ flex: 1 }} /> : null}
      <TextLink title="Save and finish later" size={13.5} color={colors.primaryText} onPress={later} style={{ alignSelf: 'center' }} />
      {current !== 'review' ? <Button title={`Continue to ${STEP_LABELS[steps[index + 1]].toLowerCase()}`} arrow full={!wide} onPress={next} /> : null}
    </View>
  );

  const save = <SaveBadge view={saver.view} onRetry={saver.retry} onSignIn={() => setSignInOpen(true)} />;

  return (
    <View>
      <View style={{ marginBottom: wide ? space.xl : space.lg, gap: 4 }}>
        <NavLink screen="CareersRole" params={{ slug: app.role.slug }} style={styles.back} accessibilityLabel={`Back to the role: ${app.role.title}`}>
          <Text style={styles.backText}><Ionicons name="arrow-back" size={14} color={colors.primaryText} /> Back to the role</Text>
        </NavLink>
        <Text style={styles.eyebrow}>Your application</Text>
        <Text style={[styles.h1, !wide && styles.h1Small]} accessibilityRole="header">{app.role.title}</Text>
        <Text style={careersStyles.meta}>
          {[family, formatLocations(app.role.locations), app.role.partner?.name ? `with ${app.role.partner.name}` : ''].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {banners}
      {wide ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.xxl }}>
          <View style={{ width: 250, gap: space.lg }}>
            <StepNav steps={steps} current={current} done={stepDone} onGo={go} />
            {save}
          </View>
          <View style={{ flex: 1, minWidth: 0, maxWidth: 720 }}>
            {body}
            {footer}
          </View>
        </View>
      ) : (
        <View>
          <View style={styles.phoneSteps}>
            <Text style={styles.stepCount} accessibilityLiveRegion="polite">Step {index + 1} of {steps.length}: {STEP_LABELS[current]}</Text>
            <StepBar step={index + 1} total={steps.length} />
            {save}
          </View>
          {body}
          {footer}
        </View>
      )}
      <Sheet visible={signInOpen} onClose={() => setSignInOpen(false)} title="Sign in to keep saving">
        <SeparateNote style={{ marginBottom: space.lg }} />
        <SignInForm initialEmail={ownerEmail.current} onSignedIn={() => setSignInOpen(false)} />
      </Sheet>
    </View>
  );
}

// ---------------- Pieces ----------------

function StepHead({ title, text }: { title: string; text?: string }) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={careersStyles.h2} accessibilityRole="header">{title}</Text>
      {text ? <Text style={[careersStyles.body, { marginTop: 2 }]}>{text}</Text> : null}
    </View>
  );
}

function StepNav({ steps, current, done, onGo }: { steps: StepKey[]; current: StepKey; done: (k: StepKey) => boolean; onGo: (k: StepKey) => void }) {
  return (
    <View style={styles.nav} accessibilityLabel="Application steps">
      {steps.map((k, i) => {
        const on = k === current;
        const ok = done(k);
        return (
          <Pressable key={k} onPress={() => onGo(k)} accessibilityRole="button" {...ariaCurrent(on, 'step')}
            accessibilityLabel={`Step ${i + 1}: ${STEP_LABELS[k]}${ok ? ', complete' : ''}`}
            style={({ hovered }: any) => [styles.navItem, on && styles.navOn, hovered && !on && { backgroundColor: colors.primarySoft }]}>
            <View style={[styles.navNum, ok && !on && styles.navNumDone, on && styles.navNumOn]}>
              {ok && !on ? <Ionicons name="checkmark" size={13} color="#fff" /> : <Text style={[styles.navNumText, on && { color: '#fff' }]}>{i + 1}</Text>}
            </View>
            <Text style={[styles.navText, on && { color: colors.text, fontFamily: fonts.semibold }]}>{STEP_LABELS[k]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SaveBadge({ view, onRetry, onSignIn }: { view: SaveView; onRetry: () => void; onSignIn: () => void }) {
  const s = view.state;
  const look: { icon: IconName; color: string; text: string } = s === 'saved' ? { icon: 'checkmark-circle-outline', color: colors.success, text: 'All changes saved' }
    : s === 'pending' || s === 'saving' ? { icon: 'sync-outline', color: colors.muted, text: 'Saving…' }
      : s === 'invalid' ? { icon: 'alert-circle-outline', color: '#7A5418', text: 'Not saved yet: an answer needs fixing first' }
        : s === 'error' ? { icon: 'cloud-offline-outline', color: colors.danger, text: `Not saved yet. ${errorMessage(view.error)}` }
          : s === 'signedOut' ? { icon: 'log-in-outline', color: '#7A5418', text: 'Signed out: sign in to keep saving' }
            : { icon: 'cloud-done-outline', color: colors.muted, text: 'Your answers save automatically' };
  return (
    <View style={styles.save} accessibilityLiveRegion="polite">
      <Ionicons name={look.icon} size={16} color={look.color} style={{ marginTop: 1 }} />
      <Text style={[styles.saveText, { color: look.color }]}>{look.text}</Text>
      {s === 'error' ? <TextLink title="Try again" size={13} color={colors.primaryText} onPress={onRetry} style={{ minHeight: 24 }} /> : null}
      {s === 'signedOut' ? <TextLink title="Sign in" size={13} color={colors.primaryText} onPress={onSignIn} style={{ minHeight: 24 }} /> : null}
    </View>
  );
}

function ReadOnly({ label, value, note, action, onAction }: { label: string; value: string; note?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <FieldLabel label={label} />
      <View style={styles.readOnly}>
        <Text style={styles.readOnlyText} selectable>{value || 'Not set'}</Text>
        {action && onAction ? (
          <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={`${action} ${label.toLowerCase()}`} hitSlop={8}>
            <Text style={careersStyles.link}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
      {note ? <Text style={styles.helper}>{note}</Text> : null}
    </View>
  );
}

function ErrorText({ text }: { text: string }) {
  return (
    <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Ionicons name="alert-circle-outline" size={14} color={colors.danger} />
      <Text style={styles.errorText}>{text}</Text>
    </View>
  );
}

function LinksEditor({ links, onChange, onBlur, showErrors, error }: {
  links: string[]; onChange: (links: string[]) => void; onBlur: () => void; showErrors: boolean; error?: string;
}) {
  const rows = links.length ? links : [''];
  const setAt = (i: number, v: string) => onChange(rows.map((l, j) => (j === i ? v : l)));
  const removeAt = (i: number) => { const n = rows.filter((_, j) => j !== i); onChange(n.length ? n : ['']); };
  return (
    <View style={{ marginBottom: space.lg }}>
      <FieldLabel label="Professional links" optional />
      <Text style={[styles.helper, { marginTop: -4, marginBottom: space.sm }]}>For example LinkedIn, GitHub, a portfolio or published work. Up to 6 links.</Text>
      {rows.map((l, i) => {
        const bad = showErrors && !!l.trim() && !linkOk(l);
        return (
          <View key={i} style={styles.linkRow}>
            <TextField value={l} onChangeText={(v) => setAt(i, v)} onBlur={onBlur} placeholder="https://" accessibilityLabel={`Link ${i + 1} of up to 6`}
              autoCapitalize="none" autoCorrect={false} keyboardType="url" textContentType="URL" maxLength={300} icon="link-outline"
              error={bad ? LINK_ERROR : undefined} containerStyle={{ flex: 1, marginBottom: space.sm }} />
            {rows.length > 1 || l ? <IconButton icon="close" label={`Remove link ${i + 1}`} onPress={() => removeAt(i)} color={colors.muted} /> : null}
          </View>
        );
      })}
      {rows.length < 6 ? (
        <TextLink title="Add another link" icon="add" size={13.5} color={colors.primaryText} onPress={() => onChange([...rows, ''])} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      {error ? <ErrorText text={error} /> : null}
    </View>
  );
}

/** How to share a CV from cloud storage. Plain steps: the person stays in control of the file. */
function CvSteps() {
  const steps = [
    'Upload your CV (PDF or Word) to Google Drive, OneDrive, Dropbox or another cloud storage service.',
    "Open the file's sharing settings and choose \u201cAnyone with the link\u201d, with view-only access. Don't give edit access.",
    'Copy the link and paste it above.',
  ];
  return (
    <View style={styles.cvSteps}>
      <Text style={styles.cvStepsTitle}>How to share your CV</Text>
      {steps.map((t, i) => (
        <View key={t} style={styles.cvStep}>
          <Text style={styles.cvStepNum}>{i + 1}</Text>
          <Text style={[careersStyles.body, { flex: 1 }]}>{t}</Text>
        </View>
      ))}
      <Text style={styles.helper}>
        {"We don't copy the file: the hiring team opens it from your link, and each time they do it is recorded. Keep it shared until the hiring process ends, then stop sharing it if you like."}
      </Text>
    </View>
  );
}

function QuestionField({ q, value, onChange, onBlur, error }: { q: RoleQuestion; value: string; onChange: (v: string) => void; onBlur: () => void; error?: string }) {
  const help = q.help || undefined;
  if (q.type === 'yes_no' || q.type === 'single_choice') {
    const options = q.type === 'yes_no' ? [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] : (q.options || []).map((o) => ({ value: o, label: o }));
    return <ChoiceGroup label={q.prompt} required={q.required} help={help} options={options} value={value} onChange={onChange} error={error} />;
  }
  const long = q.type === 'long_text';
  const url = q.type === 'url';
  const number = q.type === 'number';
  return (
    <TextField label={q.prompt} required={q.required} optional={!q.required} value={value} onChangeText={onChange} onBlur={onBlur} helper={help} error={error}
      multiline={long} maxLength={long ? 3000 : 300} counter={long ? 3000 : undefined}
      keyboardType={number ? 'decimal-pad' : url ? 'url' : 'default'} autoCapitalize={url ? 'none' : 'sentences'} autoCorrect={!url && !number}
      placeholder={url ? 'https://' : number ? 'A number' : undefined} />
  );
}

function ChoiceGroup({ label, required, help, options, value, onChange, error }: {
  label: string; required: boolean; help?: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void; error?: string;
}) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <FieldLabel label={label} required={required} optional={!required} />
      {help ? <Text style={[styles.helper, { marginTop: -4, marginBottom: space.sm }]}>{help}</Text> : null}
      <View style={{ gap: space.sm }} accessibilityRole={'radiogroup' as any} accessibilityLabel={label}>
        {options.map((o) => <RadioRow key={o.value} label={o.label} selected={value === o.value} onPress={() => onChange(o.value)} />)}
      </View>
      {!required && value ? (
        <TextLink title="Clear answer" size={13} color={colors.primaryText} onPress={() => onChange('')} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
      ) : null}
      {error ? <ErrorText text={error} /> : null}
    </View>
  );
}

function MissingList({ items, onGo }: { items: Missing[]; onGo: (field: string) => void }) {
  return (
    <View style={{ gap: 2, marginTop: 4 }}>
      {items.map((m) => {
        const where = STEP_LABELS[stepOf(m.field)];
        return (
          <Pressable key={m.field} onPress={() => onGo(m.field)} accessibilityRole="link" accessibilityLabel={`${m.message}. Go to ${where}`}
            style={({ hovered }: any) => [styles.missing, hovered && { opacity: 0.8 }]}>
            <Ionicons name="ellipse" size={6} color="#7A5418" style={{ marginTop: 8 }} />
            <Text style={[careersStyles.body, { flex: 1 }]}>{m.message}</Text>
            <Text style={[careersStyles.link, { fontSize: 13 }]}>{where}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SummaryCard({ title, onEdit, items }: { title: string; onEdit: () => void; items: { label: string; value?: string; long?: boolean }[] }) {
  return (
    <Panel style={{ marginBottom: space.md }}>
      <View style={styles.sumHead}>
        <Text style={[careersStyles.h3, { flex: 1 }]} accessibilityRole="header">{title}</Text>
        <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={`Edit ${title.toLowerCase()}`} hitSlop={8}
          style={({ hovered }: any) => [styles.edit, hovered && { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="create-outline" size={16} color={colors.primaryText} />
          <Text style={careersStyles.link}>Edit</Text>
        </Pressable>
      </View>
      <View style={{ gap: space.md }}>
        {items.map((i, n) => (
          <View key={`${n}-${i.label}`}>
            <Text style={styles.sumLabel}>{i.label}</Text>
            <Text style={[styles.sumValue, !i.value && { color: colors.faint }]} numberOfLines={i.long ? 8 : undefined} selectable>{i.value || 'Not added'}</Text>
          </View>
        ))}
      </View>
    </Panel>
  );
}

function NoticeSummary({ notice }: { notice: PrivacyNotice }) {
  const [all, setAll] = useState(false);
  const sections = notice?.sections || [];
  return (
    <Panel style={{ marginBottom: space.md, marginTop: space.sm }}>
      <Text style={careersStyles.h3} accessibilityRole="header">{notice?.title || 'Candidate privacy notice'}</Text>
      {notice?.version ? <Text style={[careersStyles.caption, { marginBottom: space.md }]}>Version {notice.version}</Text> : null}
      <View style={{ gap: space.md }}>
        {sections.map((s, i) => {
          const bullets = s.bullets || [];
          const text = s.body || '';
          return (
            <View key={`${i}-${s.heading}`}>
              <Text style={styles.sumLabel}>{s.heading}</Text>
              {all ? (
                <>
                  {text ? <Text style={careersStyles.body}>{text}</Text> : null}
                  {bullets.length ? <View style={{ marginTop: 4 }}><BulletList items={bullets} /></View> : null}
                </>
              ) : (
                <Text style={careersStyles.body} numberOfLines={2}>{bullets[0] || text}</Text>
              )}
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, marginTop: space.md }}>
        <TextLink title={all ? 'Show the summary' : 'Read the whole notice here'} size={13.5} color={colors.primaryText} onPress={() => setAll(!all)} />
        <NavLink screen="CareersPrivacy" style={{ minHeight: 32, justifyContent: 'center' }}><Text style={[careersStyles.link, { fontSize: 13.5 }]}>Open the privacy notice page</Text></NavLink>
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  narrow: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingVertical: space.lg },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.primaryText },
  h1: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 40, color: colors.text },
  h1Small: { fontSize: 26, lineHeight: 33 },
  back: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  backText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.primaryText },
  ref: { fontFamily: fonts.bold, fontSize: 24, letterSpacing: 1, color: colors.text, marginTop: 2 },
  helper: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 6 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  errorText: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger, flex: 1 },
  readOnly: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, paddingHorizontal: 14 },
  readOnlyText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text, paddingVertical: 12 },
  linkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  oldDoc: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, padding: space.sm },
  cvSteps: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.surface, padding: space.md, gap: space.sm, marginTop: -space.sm, marginBottom: space.lg },
  cvStepsTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  cvStep: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  cvStepNum: { width: 22, height: 22, borderRadius: 11, overflow: 'hidden', textAlign: 'center', lineHeight: 22, fontFamily: fonts.semibold, fontSize: 12, color: colors.primaryText, backgroundColor: colors.primarySoft },
  nav: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, padding: space.sm, gap: 2 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 46, paddingHorizontal: space.sm, borderRadius: radius.input },
  navOn: { backgroundColor: colors.primarySoft },
  navNum: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  navNumDone: { backgroundColor: colors.mint, borderColor: colors.mint },
  navNumOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  navNumText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.textSoft },
  navText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.textSoft },
  save: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', columnGap: 8, rowGap: 2 },
  saveText: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 18 },
  phoneSteps: { gap: space.sm, marginBottom: space.xl },
  stepCount: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.textSoft },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xl, paddingTop: space.lg, borderTopWidth: 1, borderTopColor: colors.border },
  footerPhone: { flexDirection: 'column-reverse', alignItems: 'stretch', gap: space.sm },
  missing: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, minHeight: 32, paddingVertical: 2 },
  sumHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md },
  edit: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, paddingHorizontal: 8, borderRadius: radius.sm },
  sumLabel: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 19, color: colors.muted, marginBottom: 2 },
  sumValue: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 22, color: colors.text },
});
