import React from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { CommonActions, getActionFromState, getPathFromState, getStateFromPath, LinkingOptions, NavigationAction, NavigationContainer, StackActions } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import * as Linking from 'expo-linking';
import { useAuth } from '../context/AuthContext';
import { articlePathForSlug, articleSlugForPath } from '../content/articles';
import { colors } from '../theme';
import { useLayout } from '../hooks/useLayout';
import { WebShell } from '../layout/WebShell';
import { LogoMark } from '../ui';
import BottomTabBar from './BottomTabBar';
import { lastSyncedRoute, navigationRef, syncCurrentRoute } from './navRef';
import { gated, LiveBanner } from '../components/Live';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { markBooted } from '../diagnostics/bundle';
import { reportClientError } from '../diagnostics/report';
import { UpdateBanner } from '../diagnostics/UpdateBanner';
import { PushBridge } from '../push/PushBridge';

import Landing from '../screens/public/Landing';
import { ForgotPassword, Login, SignUp, TeamLogin } from '../screens/public/Auth';
import AccountAppeal from '../screens/public/AccountAppeal';
import FamilyInvite from '../screens/public/FamilyInvite';
import EmailLink from '../screens/public/EmailLink';
import VerifyEmail from '../screens/onboarding/VerifyEmail';
import { Onboarding, OnboardingDone } from '../screens/onboarding/Onboarding';
import Home from '../screens/home/Home';
import NotificationsScreen from '../screens/home/Notifications';
import Connections from '../screens/connections/Connections';
import PersonProfile from '../screens/connections/PersonProfile';
import GuideHome from '../screens/journey/GuideHome';
import { Journey, Stage } from '../screens/journey/Journey';
import Reflect from '../screens/journey/Reflect';
import GuideChat from '../screens/journey/GuideChat';
import Chats from '../screens/chat/Chats';
import { ChatProfile, ChatThread } from '../screens/chat/ChatThread';
import { MyProfile, MyProfileTabs } from '../screens/profile/MyProfile';
import { EditAbout, FamilyEdit, LifestyleEdit, PreferencesEdit, PreferencesReview, ProfileBuilder } from '../screens/profile/ProfileEditors';
import { Settings } from '../screens/settings/SettingsHome';
import { Info, Result, SettingOption } from '../screens/settings/Generic';
import { Account, ChangeEmail, ChangePassword, ChangePhone, Deactivate, DeleteAccount, DownloadData, EditPersonal, EmailAddress, LocationSettings, Logout, ManageAccount, PasswordSecurity, PhoneNumber } from '../screens/settings/Account';
import { BlockedUsers, PrivacyVisibility, ProfileSharing, ReportFlow, ReportSafety } from '../screens/settings/Privacy';
import { SafetyCentre } from '../screens/settings/SafetyCentre';
import { FamilyAccess, FamilyAdd, FamilyInviteForm, FamilyMember } from '../screens/settings/FamilyAccess';
import { Verification, VerificationFlow, WorkEmail } from '../screens/settings/Verification';
import { Appeals } from '../screens/settings/Appeals';
import { AIPrivacy, GuideAccess, GuideConversation, GuideHistory, GuideSettings, SensitiveTopics } from '../screens/settings/GuideSettings';
import { ChatSettings, CustomChatPrefs, DiscoverySettings, NotificationSettings } from '../screens/settings/Preferences';
import { FreeThisWeek, MatchingActivities, MatchingSettings } from '../screens/settings/Matching';
import { AuthenticatorApp } from '../screens/settings/Security';
import { Passkeys } from '../screens/settings/Passkeys';
import { Membership } from '../screens/settings/Membership';
import { Matchmaking, MatchmakingApply } from '../screens/settings/Matchmaking';
import { About, ContactSupport, FAQDetail, FAQs, Help, ReportProblem, SafetyResources } from '../screens/settings/Help';
import { CATEGORY_KEYS } from '../pen/theme';
import { lazyGroup } from './lazyScreen';

// Loaded when first opened, so the app script every visit downloads stays smaller (lazyScreen.tsx).
const careers = lazyGroup('careers', () => import('./groups/careers'));
const hiring = lazyGroup('hiring', () => import('./groups/hiring'));
const penScreens = lazyGroup('pen', () => import('./groups/pen'));
const adminScreens = lazyGroup('admin', () => import('./groups/admin'));
const Admin = adminScreens('Admin');
// A page opened at one of these addresses needs its screens' file: start it with the app, not after.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  const opened = window.location?.pathname || '';
  if (/^\/careers\/console(\/|$)/.test(opened)) hiring.preload();
  else if (/^\/careers(\/|$)/.test(opened)) careers.preload();
  else if (/^\/pen(\/|$)/.test(opened)) penScreens.preload();
  else if (/^\/admin(\/|$)/.test(opened)) adminScreens.preload();
}

const Stack = createNativeStackNavigator();

// Screens that pause when an admin switches their feature off (defined once so identities stay stable).
const ChatsG = gated(Chats, 'chat');
const ChatThreadG = gated(ChatThread, 'chat');
const ChatProfileG = gated(ChatProfile, 'chat');
const GuideChatG = gated(GuideChat, 'setu_guide');
const ReflectG = gated(Reflect, 'reflect');
const FamilyAccessG = gated(FamilyAccess, 'family_access');
const FamilyAddG = gated(FamilyAdd, 'family_access');
const FamilyInviteFormG = gated(FamilyInviteForm, 'family_access');
const FamilyInviteG = gated(FamilyInvite, 'family_access');
const VerificationFlowG = gated(VerificationFlow, 'verification');
const MatchmakingApplyG = gated(MatchmakingApply, 'matchmaking');
const WorkEmailG = gated(WorkEmail, 'verification');
const Tab = createBottomTabNavigator();

/**
 * Careers and the hiring console. Registered outside the dating sign-in branches, so they open the
 * same way signed in or out; they use their own careers account (src/careers/api.ts).
 */
const CAREERS_SCREENS: { name: string; component: React.ComponentType<any>; path: string; title: string }[] = [
  { name: 'CareersHome', component: careers('CareersHome'), path: 'careers', title: 'Careers · Sambandh' },
  { name: 'CareersJobs', component: careers('CareersJobs'), path: 'careers/jobs', title: 'Open roles · Careers · Sambandh' },
  { name: 'CareersApply', component: careers('CareersApply'), path: 'careers/roles/:slug/apply', title: 'Apply · Careers · Sambandh' },
  { name: 'CareersRole', component: careers('CareersRole'), path: 'careers/roles/:slug', title: 'Role · Careers · Sambandh' },
  { name: 'CareersDepartment', component: careers('CareersDepartment'), path: 'careers/departments/:key', title: 'Department · Careers · Sambandh' },
  { name: 'CareersPrivacy', component: careers('CareersPrivacy'), path: 'careers/privacy', title: 'Candidate privacy notice · Careers · Sambandh' },
  { name: 'CareersSignIn', component: careers('CareersSignIn'), path: 'careers/signin', title: 'Sign in · Careers · Sambandh' },
  { name: 'CareersJoin', component: careers('CareersJoin'), path: 'careers/join', title: 'Create your careers account · Sambandh' },
  { name: 'CareersForgot', component: careers('CareersForgot'), path: 'careers/forgot', title: 'Reset your password · Careers · Sambandh' },
  { name: 'CareersVerify', component: careers('CareersVerify'), path: 'careers/verify', title: 'Confirm your email · Careers · Sambandh' },
  { name: 'CareersApplication', component: careers('CareersApplication'), path: 'careers/me/applications/:id', title: 'Your application · Careers · Sambandh' },
  { name: 'CareersDashboard', component: careers('CareersDashboard'), path: 'careers/me/:tab?', title: 'Your applications · Careers · Sambandh' },
  { name: 'CareersInvite', component: careers('CareersInvite'), path: 'careers/invite/:token', title: 'Hiring team invitation · Sambandh' },
  { name: 'CareersAlertStop', component: careers('CareersAlertStop'), path: 'careers/alerts/:id/stop', title: 'Stop job alert emails · Careers · Sambandh' },
  { name: 'ConsoleHome', component: hiring('ConsoleHome'), path: 'careers/console', title: 'Hiring console · Sambandh' },
  { name: 'ConsoleRoles', component: hiring('ConsoleRoles'), path: 'careers/console/roles', title: 'Roles · Hiring console' },
  { name: 'ConsoleRole', component: hiring('ConsoleRole'), path: 'careers/console/roles/:id/:section?', title: 'Role · Hiring console' },
  { name: 'ConsoleBoard', component: hiring('ConsoleBoard'), path: 'careers/console/pipeline/:roleId', title: 'Pipeline · Hiring console' },
  { name: 'ConsoleApplications', component: hiring('ConsoleApplications'), path: 'careers/console/applications', title: 'Applications · Hiring console' },
  { name: 'ConsoleApplication', component: hiring('ConsoleApplication'), path: 'careers/console/applications/:id', title: 'Application · Hiring console' },
  { name: 'ConsoleInterviews', component: hiring('ConsoleInterviews'), path: 'careers/console/interviews', title: 'Interviews · Hiring console' },
  { name: 'ConsoleImports', component: hiring('ConsoleImports'), path: 'careers/console/imports/:id?', title: 'Imports · Hiring console' },
  { name: 'ConsoleTeam', component: hiring('ConsoleTeam'), path: 'careers/console/team', title: 'Team · Hiring console' },
  { name: 'ConsolePartners', component: hiring('ConsolePartners'), path: 'careers/console/partners', title: 'Partners · Hiring console' },
  { name: 'ConsoleReports', component: hiring('ConsoleReports'), path: 'careers/console/reports', title: 'Listing reports · Hiring console' },
  { name: 'ConsolePrivacy', component: hiring('ConsolePrivacy'), path: 'careers/console/privacy', title: 'Privacy · Hiring console' },
  { name: 'ConsoleTalent', component: hiring('ConsoleTalent'), path: 'careers/console/talent', title: 'Talent community · Hiring console' },
  { name: 'ConsoleAudit', component: hiring('ConsoleAudit'), path: 'careers/console/audit', title: 'Audit log · Hiring console' },
  { name: 'ConsoleSettings', component: hiring('ConsoleSettings'), path: 'careers/console/settings', title: 'Settings · Hiring console' },
];

/**
 * Pen: one feature of Sambandh, opened from the feather "Pen" entry. Reading pages are public
 * (the same addresses the server renders for search engines and visitors); writing and your own
 * lists need a finished member account. PenFrame shows the pause notice when Pen is switched off.
 */
const PEN_PUBLIC_SCREENS: { name: string; component: React.ComponentType<any>; title: string }[] = [
  { name: 'PenHome', component: penScreens('PenHome'), title: 'Pen · Sambandh' },
  { name: 'PenPublication', component: penScreens('PenPublication'), title: 'Pen · Sambandh' },
  { name: 'PenTopic', component: penScreens('PenTopic'), title: 'Topic · Pen · Sambandh' },
  { name: 'PenAuthor', component: penScreens('PenAuthor'), title: 'Pen · Sambandh' },
  { name: 'PenEvents', component: penScreens('PenEvents'), title: 'Events & Competitions · Pen' },
  { name: 'PenEvent', component: penScreens('PenEvent'), title: 'Events & Competitions · Pen' },
];
const PEN_MEMBER_SCREENS: { name: string; component: React.ComponentType<any>; title: string }[] = [
  { name: 'PenCompose', component: penScreens('PenCompose'), title: 'Write · Pen' },
  { name: 'PenMine', component: penScreens('PenMine'), title: 'Your publications · Pen' },
  { name: 'PenSaved', component: penScreens('PenSaved'), title: 'Saved · Pen' },
  { name: 'PenCollection', component: penScreens('PenCollection'), title: 'Collection · Pen' },
  { name: 'PenPeople', component: penScreens('PenPeople'), title: 'People · Pen' },
  { name: 'PenInvitations', component: penScreens('PenInvitations'), title: 'Invitations · Pen' },
  { name: 'PenSettings', component: penScreens('PenSettings'), title: 'Pen settings' },
  { name: 'PenEventReviews', component: penScreens('PenEventReviews'), title: 'Entries to review · Pen' },
  { name: 'PenEventHost', component: penScreens('PenEventHost'), title: 'Hosting · Events & Competitions · Pen' },
];
/** Addresses: /pen (and /pen/<category>), /pen/p/<id>-<slug>, /pen/@handle, /pen/topics/<topic>, and the member pages. */
const PEN_PATHS = {
  PenHome: 'pen',
  PenPublication: 'pen/p/:slug',
  PenTopic: 'pen/topics/:topic',
  PenCompose: 'pen/write/:id?',
  PenMine: 'pen/me/:tab?',
  PenSaved: 'pen/saved',
  PenCollection: 'pen/collections/:id',
  PenPeople: 'pen/people/:tab?',
  PenInvitations: 'pen/invitations',
  PenSettings: 'pen/settings',
  // Events & Competitions (Sambandh Utsav): fixed words, so they come before a writer's /pen/<handle>.
  PenEvents: 'pen/events',
  PenEventReviews: 'pen/events/reviews',
  PenEventHost: 'pen/events/host/:id?',
  PenEvent: 'pen/events/:id',
  PenAuthor: {
    path: 'pen/:handle',
    parse: { handle: (h: string) => decodeURIComponent(h).replace(/^@+/, '').toLowerCase() },
    stringify: { handle: (h: string) => `@${String(h).replace(/^@+/, '')}` },
  },
};

/**
 * Every screen (and every tab) draws inside its own ErrorBoundary: a fault in one screen shows the
 * "Something went wrong" notice there, and the tab bar, the desktop navigation and other screens
 * keep working. Defined once so the layout keeps the same identity between renders.
 */
const screenLayout = ({ route, children }: { route: { name: string; params?: object }; children: React.ReactElement }) => (
  <ErrorBoundary screen={route.name} resetKey={route.params}>{children}</ErrorBoundary>
);

function MainTabs() {
  return (
    <Tab.Navigator tabBar={(p) => <BottomTabBar {...p} />} screenOptions={{ headerShown: false }} screenLayout={screenLayout} backBehavior="history">
      <Tab.Screen name="Home" component={Home} options={{ title: 'Home' }} />
      <Tab.Screen name="Connections" component={Connections} options={{ title: 'Connections' }} />
      <Tab.Screen name="Guide" component={GuideHome} options={{ title: 'Setu Guide' }} />
      <Tab.Screen name="Chats" component={ChatsG} options={{ title: 'Chat' }} />
      <Tab.Screen name="Profile" component={MyProfile} options={{ title: 'My Profile' }} />
    </Tab.Navigator>
  );
}

/**
 * Help and policy pages have stable addresses (/terms, /privacy, /community-guidelines, /safety,
 * /verification, /support, /help/delete-account, ...: ARTICLE_PATHS in content/articles.ts). They
 * open the Info screen; the older /info/<slug> addresses keep working, and links show the stable one.
 */
const articleToInfoPath = (path: string) => {
  const slug = articleSlugForPath(path);
  if (!slug) return path;
  const query = path.match(/\?[^#]*/)?.[0] || '';
  return `/info/${slug}${query}`;
};
const infoToArticlePath = (path: string) => path.replace(/^\/info\/([^/?#]+)/, (whole, slug: string) => articlePathForSlug(decodeURIComponent(slug)) || whole);

/**
 * Pen's categories have their own addresses (/pen/poetry, /pen/letters, ...: CATEGORIES in
 * pen/theme.ts, the same as the server's). They open Pen's home on that category (PenHome, param c),
 * and links to it show the category's address. Any other /pen/<name> stays a writer's page.
 */
const penCategoryToHome = (path: string) => {
  const m = path.match(/^\/?pen\/([a-z-]+)\/?(?:\?([^#]*))?$/);
  if (!m || !CATEGORY_KEYS.includes(m[1])) return path;
  return `/pen?c=${m[1]}${m[2] ? `&${m[2]}` : ''}`;
};
const penHomeToCategory = (path: string) => {
  const m = path.match(/^\/pen\?([^#]*)$/);
  if (!m) return path;
  const pairs = m[1].split('&').filter(Boolean);
  const c = pairs.find((p) => p.startsWith('c='))?.slice(2) || '';
  if (!CATEGORY_KEYS.includes(c)) return path;
  const rest = pairs.filter((p) => !p.startsWith('c='));
  return `/pen/${c}${rest.length ? `?${rest.join('&')}` : ''}`;
};

/**
 * React Navigation keeps the address a state was read from on its focused route (route.path) and
 * writes that address back to the browser on the first load. When one of the mappings above changed
 * the address, the focused route must keep the address that was asked for (/pen/poetry, /privacy),
 * or the browser would show the internal form (/pen?c=poetry, /info/privacy-policy).
 */
const keepAskedPath = (state: any, path: string): any => {
  if (!state?.routes?.length) return state;
  const i = typeof state.index === 'number' ? state.index : state.routes.length - 1;
  const route = state.routes[i];
  const next = route.state ? { ...route, state: keepAskedPath(route.state, path) } : { ...route, path };
  return { ...state, routes: state.routes.map((r: any, k: number) => (k === i ? next : r)) };
};

const linking: LinkingOptions<any> = {
  prefixes: [Linking.createURL('/'), 'https://sambandh.online', 'https://www.sambandh.online', 'https://sambandh-setu-xi.vercel.app'],
  getStateFromPath: (path, options) => {
    const mapped = penCategoryToHome(articleToInfoPath(path));
    const state = getStateFromPath(mapped, options);
    return mapped === path ? state : keepAskedPath(state, path);
  },
  getPathFromState: (state, options) => penHomeToCategory(infoToArticlePath(getPathFromState(state, options))),
  config: {
    screens: {
      Landing: '',
      Login: 'login',
      SignUp: 'signup',
      ForgotPassword: 'forgot-password',
      AccountAppeal: 'request-review',
      FamilyInvite: 'family/invite/:token',
      Info: 'info/:slug',
      VerifyEmail: 'verify-email',
      EmailLink: 'verify-email/link',
      Onboarding: 'onboarding/:step?',
      OnboardingDone: 'onboarding-complete',
      Main: {
        screens: { Home: 'home', Connections: 'connections/:tab?', Guide: 'guide', Chats: 'chats', Profile: 'profile' },
      },
      Notifications: 'notifications',
      PersonProfile: 'people/:userId',
      Journey: 'journey/:connectionId',
      Stage: 'journey/:connectionId/stage/:stage',
      Reflect: 'journey/:connectionId/reflect/:mode?',
      GuideChat: 'guide/chat',
      ChatThread: 'chats/:chatId',
      ChatProfile: 'chats/:chatId/profile',
      MyProfileTabs: 'profile/view/:tab?',
      EditAbout: 'profile/edit',
      LifestyleEdit: 'profile/lifestyle/:section',
      PreferencesEdit: 'profile/preferences/:section',
      PreferencesReview: 'profile/preferences-review',
      FamilyEdit: 'profile/family',
      ProfileBuilder: 'profile/builder/:step?',
      Settings: 'settings',
      SettingOption: 'settings/option/:key',
      Result: 'done/:kind',
      Account: 'settings/account',
      EditPersonal: 'settings/account/personal',
      PhoneNumber: 'settings/account/phone',
      ChangePhone: 'settings/account/phone/change',
      EmailAddress: 'settings/account/email',
      ChangeEmail: 'settings/account/email/change',
      LocationSettings: 'settings/account/location',
      ManageAccount: 'settings/account/manage',
      DownloadData: 'settings/account/download',
      Deactivate: 'settings/account/deactivate',
      DeleteAccount: 'settings/account/delete',
      PasswordSecurity: 'settings/security',
      ChangePassword: 'settings/security/password',
      AuthenticatorApp: 'settings/security/authenticator',
      Passkeys: 'settings/security/passkeys',
      Membership: 'settings/membership',
      Matchmaking: 'settings/matchmaking',
      MatchmakingApply: 'settings/matchmaking/apply',
      PrivacyVisibility: 'settings/privacy',
      ProfileSharing: 'settings/privacy/sharing',
      BlockedUsers: 'settings/privacy/blocked',
      ReportSafety: 'settings/privacy/report',
      SafetyCentre: 'settings/privacy/safety-centre',
      ReportFlow: 'report',
      Appeals: 'settings/privacy/reviews',
      FamilyAccess: 'settings/family',
      FamilyAdd: 'settings/family/add',
      FamilyInviteForm: 'settings/family/invite/:method',
      FamilyMember: 'settings/family/:memberId',
      Verification: 'settings/verification',
      VerificationFlow: 'settings/verification/:type',
      WorkEmail: 'settings/work-email',
      GuideSettings: 'settings/guide',
      GuideAccess: 'settings/guide/access',
      GuideHistory: 'settings/guide/history',
      GuideConversation: 'settings/guide/history/:id',
      SensitiveTopics: 'settings/guide/sensitive-topics',
      AIPrivacy: 'settings/ai-privacy',
      NotificationSettings: 'settings/notifications',
      ChatSettings: 'settings/chat',
      CustomChatPrefs: 'settings/chat/custom',
      DiscoverySettings: 'settings/discovery',
      MatchingSettings: 'settings/matching',
      MatchingActivities: 'settings/matching/activities',
      FreeThisWeek: 'settings/matching/free-this-week',
      Help: 'settings/help',
      FAQs: 'settings/help/faqs',
      FAQDetail: 'settings/help/faqs/:index',
      ContactSupport: 'settings/help/contact',
      ReportProblem: 'settings/help/problem',
      SafetyResources: 'settings/help/safety',
      About: 'settings/about',
      Logout: 'logout',
      Admin: 'admin/:section?',
      ...Object.fromEntries(CAREERS_SCREENS.map((s) => [s.name, s.path])),
      ...PEN_PATHS,
    },
  },
};

const screen = { headerShown: false, animation: Platform.OS === 'web' ? ('none' as const) : ('default' as const) };

/**
 * Navigation that no navigator handles did nothing at all in production builds: Back, Cancel or
 * "save and return" on a page opened directly or after a refresh (there is no history), or a link
 * to a screen that is not open in the current sign-in state (Log in while signed in, a member page
 * while signed out). onUnhandledAction takes the person somewhere sensible instead, and reports the
 * action type and the screen name only (never the params).
 */
const BACK_ACTIONS = new Set(['GO_BACK', 'POP', 'POP_TO_TOP']);
const OPEN_ACTIONS = new Set(['NAVIGATE', 'PUSH', 'REPLACE', 'JUMP_TO', 'POP_TO']);
const SIGNED_OUT_SCREENS = new Set(['Landing', 'Login', 'SignUp', 'ForgotPassword', 'AccountAppeal']);
const TAB_SCREENS = new Set(['Home', 'Connections', 'Guide', 'Chats', 'Profile']);
/** Screens that are not for finished member accounts only: open to everyone, or part of setting up. */
const NOT_MEMBER_ONLY = new Set<string>([
  ...SIGNED_OUT_SCREENS, 'VerifyEmail', 'EmailLink', 'Onboarding', 'OnboardingDone', 'FamilyInvite', 'Info',
  ...PEN_PUBLIC_SCREENS.map((s) => s.name), ...CAREERS_SCREENS.map((s) => s.name),
]);
const isMemberScreen = (name: string) => (name in (linking.config?.screens ?? {}) || TAB_SCREENS.has(name)) && !NOT_MEMBER_ONLY.has(name);

type LooseState = { index?: number; routeNames?: string[]; routes: { name: string; params?: object; state?: LooseState }[] } | undefined;
const focusedRoute = (state: LooseState) => (state && state.routes?.length ? state.routes[state.index ?? state.routes.length - 1] : undefined);
/** The focused route at every level, from the root screen down to the innermost one. */
const focusedChain = (state: LooseState) => {
  const chain: NonNullable<ReturnType<typeof focusedRoute>>[] = [];
  for (let route = focusedRoute(state); route; route = focusedRoute(route.state)) chain.push(route);
  return chain;
};
const paramValues = (routes: { params?: object }[]) =>
  routes.flatMap((r) => Object.values(r.params ?? {})).filter((v) => typeof v === 'string' || typeof v === 'number').map(String);

/** Opens a root screen in place of the current one, so Back does not leave the abandoned page in history. */
function insteadOfCurrent(name: string, params?: object): NavigationAction {
  const current = focusedRoute(navigationRef.getRootState() as LooseState)?.name;
  return current === name ? CommonActions.navigate({ name, params }) : StackActions.replace(name, params);
}

/** The member home, or the visitor home, for whoever is using the app now. */
function homeAction(names: string[], replace: boolean): NavigationAction | null {
  const home = names.includes('Main') ? { name: 'Main', params: { screen: 'Home' } } : names.includes('Landing') ? { name: 'Landing' } : names[0] ? { name: names[0] } : null;
  if (!home) return null;
  return replace ? insteadOfCurrent(home.name, home.params) : CommonActions.navigate({ ...home, pop: true });
}

/**
 * Back with no history on the web: the nearest parent address that opens a different screen which
 * is registered right now (/profile/edit → /profile, /settings/account/location → /settings/account).
 * A parent whose address would turn a fixed word into a value (/pen/p → an author called "p") is skipped.
 */
function parentAction(names: string[]): NavigationAction | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !linking.getStateFromPath) return null;
  const here = focusedChain(navigationRef.getRootState() as LooseState);
  const hereName = here[here.length - 1]?.name;
  const hereValues = new Set(paramValues(here));
  const segments = window.location.pathname.split('/').filter(Boolean);
  while (segments.length) {
    segments.pop();
    let state: LooseState;
    try {
      state = linking.getStateFromPath(`/${segments.join('/')}`, linking.config as any) as LooseState;
    } catch {
      state = undefined;
    }
    const chain = focusedChain(state);
    if (!chain.length || !names.includes(chain[0].name) || chain[chain.length - 1].name === hereName) continue;
    if (!paramValues(chain).every((v) => hereValues.has(v))) continue;
    const action = getActionFromState(state as any, linking.config as any);
    if (action?.type !== 'NAVIGATE') continue;
    return insteadOfCurrent(action.payload.name, action.payload.params);
  }
  return null;
}

/** A link to a screen that is not registered in this sign-in state. */
function openAction(target: string | undefined, params: object | undefined, names: string[]): NavigationAction | null {
  const member = names.includes('Main');
  if (target && names.includes(target)) return CommonActions.navigate({ name: target, params });
  if (target && member && TAB_SCREENS.has(target)) return CommonActions.navigate({ name: 'Main', params: { screen: target, params }, pop: true });
  if (target && member && SIGNED_OUT_SCREENS.has(target)) return CommonActions.navigate({ name: 'Main', params: { screen: 'Home' }, pop: true });
  if (target && names.includes('Login') && isMemberScreen(target)) return CommonActions.navigate({ name: 'Login', pop: true });
  return homeAction(names, false);
}

/**
 * The team console's sign-in is the Admin route while signed out (www.sambandh.online/admin), so the
 * console opens in its place when the sign-in finishes. It stays in the history only under the steps
 * of that sign-in (Forgot password, Request a review); opening any other public page drops it, so a
 * later sign-in from the member pages opens Home as before. Logging out anywhere but in the console
 * opens the visitor home, not the team sign-in.
 */
const TEAM_SIGN_IN_STEPS = new Set(['Admin', 'ForgotPassword', 'AccountAppeal']);
let wasSignedOut: boolean | null = null;
function keepTeamSignInInPlace(state: LooseState, before: string) {
  if (!state?.routeNames) return;
  const signedOut = state.routeNames.includes('Login');
  const justSignedOut = wasSignedOut === false && signedOut;
  wasSignedOut = signedOut;
  if (!signedOut || !state.routes.some((r) => r.name === 'Admin')) return;
  const focused = focusedRoute(state)?.name || '';
  if (justSignedOut && focused === 'Admin' && before !== 'Admin') {
    navigationRef.dispatch(CommonActions.reset({ index: 0, routes: [{ name: state.routeNames[0] }] }));
  } else if (!TEAM_SIGN_IN_STEPS.has(focused)) {
    const routes = state.routes.filter((r) => r.name !== 'Admin');
    navigationRef.dispatch(CommonActions.reset({ ...(state as any), index: routes.length - 1, routes }));
  }
}

let fallbackThisTick = false;

function onUnhandledAction(action: NavigationAction) {
  try {
    if (!navigationRef.isReady()) return;
    const back = BACK_ACTIONS.has(action.type);
    if (!back && !OPEN_ACTIONS.has(action.type)) return;
    const payload = (action.payload ?? {}) as { name?: unknown; params?: object };
    const target = typeof payload.name === 'string' ? payload.name : undefined;
    reportClientError({ kind: 'navigation', message: `Unhandled ${action.type}${target ? ` to ${target}` : ''}` });
    // At most one fallback per tick, so a fallback can never start a chain of fallbacks.
    if (fallbackThisTick) return;
    const names: string[] = navigationRef.getRootState()?.routeNames ?? [];
    const next = back ? parentAction(names) ?? homeAction(names, true) : openAction(target, payload.params, names);
    // Every fallback opens a screen the root navigator has now, so it cannot be unhandled again.
    const nextName = (next?.payload as { name?: unknown } | undefined)?.name;
    if (!next || typeof nextName !== 'string' || !names.includes(nextName)) return;
    fallbackThisTick = true;
    setTimeout(() => { fallbackThisTick = false; }, 0);
    navigationRef.dispatch(next);
  } catch {
    /* stay on the current screen */
  }
}

/** Navigation is running: note it for the start-up shell (index.html), then keep the route in sync. */
function onNavigationReady() {
  keepTeamSignInInPlace(navigationRef.getRootState() as LooseState, '');
  syncCurrentRoute();
  markBooted();
}

function Splash() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, gap: 16 }}>
      <LogoMark size={56} />
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export default function RootNavigator() {
  const { ready, user, config, block, notice } = useAuth();
  const { wide } = useLayout();
  if (!ready) return <Splash />;

  // A 403 from a dating feature (block) also sends the member here, e.g. when the email-code
  // setting could not be loaded. user.onboardingCompleted is false unless the member is 18 or over.
  const needsEmail = !!user && !user.emailVerified && (config.emailCodes || block?.code === 'EMAIL_VERIFICATION_REQUIRED');
  const needsOnboarding = !!user && (!user.onboardingCompleted || block?.code === 'ONBOARDING_REQUIRED' || block?.code === 'AGE_REQUIREMENT');
  const signedIn = !!user && !needsEmail && !needsOnboarding;
  // After the server ends a session, the first public screen is Login (it shows why).
  const landing = <Stack.Screen name="Landing" component={Landing} options={{ title: 'Sambandh: Find with purpose. Connect with trust.' }} />;

  const stack = (
    <Stack.Navigator screenOptions={screen} screenLayout={screenLayout}>
      {!user ? (
        <>
          {notice ? null : landing}
          <Stack.Screen name="Login" component={Login} options={{ title: 'Log in · Sambandh' }} />
          {notice ? landing : null}
          <Stack.Screen name="SignUp" component={SignUp} options={{ title: 'Create your account · Sambandh' }} />
          <Stack.Screen name="ForgotPassword" component={ForgotPassword} options={{ title: 'Forgot password · Sambandh' }} />
          <Stack.Screen name="AccountAppeal" component={AccountAppeal} options={{ title: 'Request a review · Sambandh' }} />
          {/* www.sambandh.online/admin while signed out: the team console's sign-in. The route keeps its name
              when the sign-in finishes, so the console (Admin below) opens instead of Home. */}
          <Stack.Screen name="Admin" component={TeamLogin} options={{ title: 'Team console · Sambandh' }} />
        </>
      ) : needsEmail ? (
        <Stack.Screen name="VerifyEmail" component={VerifyEmail} options={{ title: 'Verify your email · Sambandh' }} />
      ) : needsOnboarding ? (
        <>
          <Stack.Screen name="Onboarding" component={Onboarding} options={{ title: 'Create your profile · Sambandh' }} />
          <Stack.Screen name="OnboardingDone" component={OnboardingDone} options={{ title: 'Profile completed · Sambandh' }} />
          {/* A team account does not need a dating profile to use the console (the API checks the role). */}
          <Stack.Screen name="Admin" component={Admin} options={{ title: 'Team console · Sambandh' }} />
        </>
      ) : (
        <>
          <Stack.Screen name="Main" component={MainTabs} options={{ title: 'Sambandh' }} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'Notifications' }} />
          <Stack.Screen name="PersonProfile" component={PersonProfile} options={{ title: 'Profile' }} />
          <Stack.Screen name="Journey" component={Journey} options={{ title: 'Your Setu journey' }} />
          <Stack.Screen name="Stage" component={Stage} options={{ title: 'Setu stage' }} />
          <Stack.Screen name="Reflect" component={ReflectG} options={{ title: 'Reflect' }} />
          <Stack.Screen name="GuideChat" component={GuideChatG} options={{ title: 'Chat with Setu Guide' }} />
          <Stack.Screen name="ChatThread" component={ChatThreadG} options={{ title: 'Chat' }} />
          <Stack.Screen name="ChatProfile" component={ChatProfileG} options={{ title: 'Chat profile' }} />
          <Stack.Screen name="MyProfileTabs" component={MyProfileTabs} options={{ title: 'My Profile' }} />
          <Stack.Screen name="EditAbout" component={EditAbout} options={{ title: 'Edit Profile' }} />
          <Stack.Screen name="LifestyleEdit" component={LifestyleEdit} options={{ title: 'Lifestyle' }} />
          <Stack.Screen name="PreferencesEdit" component={PreferencesEdit} options={{ title: 'Partner Preferences' }} />
          <Stack.Screen name="PreferencesReview" component={PreferencesReview} options={{ title: 'Review Preferences' }} />
          <Stack.Screen name="FamilyEdit" component={FamilyEdit} options={{ title: 'Family Background' }} />
          <Stack.Screen name="ProfileBuilder" component={ProfileBuilder} options={{ title: 'Build your profile' }} />
          <Stack.Screen name="Settings" component={Settings} options={{ title: 'Settings' }} />
          <Stack.Screen name="SettingOption" component={SettingOption} options={{ title: 'Settings' }} />
          <Stack.Screen name="Result" component={Result} options={{ title: 'Sambandh' }} />
          <Stack.Screen name="Account" component={Account} options={{ title: 'Account' }} />
          <Stack.Screen name="EditPersonal" component={EditPersonal} options={{ title: 'Edit Personal Information' }} />
          <Stack.Screen name="PhoneNumber" component={PhoneNumber} options={{ title: 'Phone Number' }} />
          <Stack.Screen name="ChangePhone" component={ChangePhone} options={{ title: 'Change Phone Number' }} />
          <Stack.Screen name="EmailAddress" component={EmailAddress} options={{ title: 'Email Address' }} />
          <Stack.Screen name="ChangeEmail" component={ChangeEmail} options={{ title: 'Change Email Address' }} />
          <Stack.Screen name="LocationSettings" component={LocationSettings} options={{ title: 'Location' }} />
          <Stack.Screen name="ManageAccount" component={ManageAccount} options={{ title: 'Manage Account' }} />
          <Stack.Screen name="DownloadData" component={DownloadData} options={{ title: 'Download Your Data' }} />
          <Stack.Screen name="Deactivate" component={Deactivate} options={{ title: 'Deactivate Account' }} />
          <Stack.Screen name="DeleteAccount" component={DeleteAccount} options={{ title: 'Delete Account' }} />
          <Stack.Screen name="PasswordSecurity" component={PasswordSecurity} options={{ title: 'Password & Security' }} />
          <Stack.Screen name="ChangePassword" component={ChangePassword} options={{ title: 'Change Password' }} />
          <Stack.Screen name="AuthenticatorApp" component={AuthenticatorApp} options={{ title: 'Authenticator app' }} />
          <Stack.Screen name="Passkeys" component={Passkeys} options={{ title: 'Passkeys' }} />
          <Stack.Screen name="Membership" component={Membership} options={{ title: 'Membership' }} />
          <Stack.Screen name="Matchmaking" component={Matchmaking} options={{ title: 'Personalised matchmaking' }} />
          <Stack.Screen name="MatchmakingApply" component={MatchmakingApplyG} options={{ title: 'Verify your professional profile' }} />
          <Stack.Screen name="PrivacyVisibility" component={PrivacyVisibility} options={{ title: 'Privacy & Visibility' }} />
          <Stack.Screen name="ProfileSharing" component={ProfileSharing} options={{ title: 'Profile Information Sharing' }} />
          <Stack.Screen name="BlockedUsers" component={BlockedUsers} options={{ title: 'Blocked Users' }} />
          <Stack.Screen name="ReportSafety" component={ReportSafety} options={{ title: 'Report & Safety' }} />
          <Stack.Screen name="SafetyCentre" component={SafetyCentre} options={{ title: 'Safety Centre' }} />
          <Stack.Screen name="ReportFlow" component={ReportFlow} options={{ title: 'Report' }} />
          <Stack.Screen name="Appeals" component={Appeals} options={{ title: 'Requests for review' }} />
          <Stack.Screen name="FamilyAccess" component={FamilyAccessG} options={{ title: 'Family Access' }} />
          <Stack.Screen name="FamilyAdd" component={FamilyAddG} options={{ title: 'Add Family Member' }} />
          <Stack.Screen name="FamilyInviteForm" component={FamilyInviteFormG} options={{ title: 'Invite Family Member' }} />
          <Stack.Screen name="FamilyMember" component={FamilyMember} options={{ title: 'Manage Access' }} />
          <Stack.Screen name="Verification" component={Verification} options={{ title: 'Verification' }} />
          <Stack.Screen name="VerificationFlow" component={VerificationFlowG} options={{ title: 'Verification' }} />
          <Stack.Screen name="WorkEmail" component={WorkEmailG} options={{ title: 'Work email' }} />
          <Stack.Screen name="GuideSettings" component={GuideSettings} options={{ title: 'Setu Guide Settings' }} />
          <Stack.Screen name="GuideAccess" component={GuideAccess} options={{ title: 'What Setu Guide can access' }} />
          <Stack.Screen name="GuideHistory" component={GuideHistory} options={{ title: 'Setu Guide history' }} />
          <Stack.Screen name="GuideConversation" component={GuideConversation} options={{ title: 'Conversation' }} />
          <Stack.Screen name="SensitiveTopics" component={SensitiveTopics} options={{ title: 'Sensitive Topics' }} />
          <Stack.Screen name="AIPrivacy" component={AIPrivacy} options={{ title: 'AI & Privacy' }} />
          <Stack.Screen name="NotificationSettings" component={NotificationSettings} options={{ title: 'Notifications' }} />
          <Stack.Screen name="ChatSettings" component={ChatSettings} options={{ title: 'Chat Settings' }} />
          <Stack.Screen name="CustomChatPrefs" component={CustomChatPrefs} options={{ title: 'Custom Preferences' }} />
          <Stack.Screen name="DiscoverySettings" component={DiscoverySettings} options={{ title: 'Discovery Settings' }} />
          <Stack.Screen name="MatchingSettings" component={MatchingSettings} options={{ title: 'Matching' }} />
          <Stack.Screen name="MatchingActivities" component={MatchingActivities} options={{ title: 'Activities I enjoy' }} />
          <Stack.Screen name="FreeThisWeek" component={FreeThisWeek} options={{ title: 'Free this week' }} />
          <Stack.Screen name="Help" component={Help} options={{ title: 'Help & Support' }} />
          <Stack.Screen name="FAQs" component={FAQs} options={{ title: 'FAQs' }} />
          <Stack.Screen name="FAQDetail" component={FAQDetail} options={{ title: 'FAQ' }} />
          <Stack.Screen name="ContactSupport" component={ContactSupport} options={{ title: 'Contact Support' }} />
          <Stack.Screen name="ReportProblem" component={ReportProblem} options={{ title: 'Report a Problem' }} />
          <Stack.Screen name="SafetyResources" component={SafetyResources} options={{ title: 'Safety Resources' }} />
          <Stack.Screen name="About" component={About} options={{ title: 'About Sambandh' }} />
          <Stack.Screen name="Logout" component={Logout} options={{ title: 'Log Out' }} />
          <Stack.Screen name="Admin" component={Admin} options={{ title: 'Team console · Sambandh' }} />
          {PEN_MEMBER_SCREENS.map((s) => <Stack.Screen key={s.name} name={s.name} component={s.component} options={{ title: s.title }} />)}
        </>
      )}
      {PEN_PUBLIC_SCREENS.map((s) => <Stack.Screen key={s.name} name={s.name} component={s.component} options={{ title: s.title }} />)}
      <Stack.Screen name="FamilyInvite" component={FamilyInviteG} options={{ title: 'Family Access Invitation · Sambandh' }} />
      <Stack.Screen name="Info" component={Info} options={{ title: 'Sambandh' }} />
      <Stack.Screen name="EmailLink" component={EmailLink} options={{ title: 'Confirm your email · Sambandh' }} />
      {CAREERS_SCREENS.map((s) => <Stack.Screen key={s.name} name={s.name} component={s.component} options={{ title: s.title }} />)}
    </Stack.Navigator>
  );

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={linking}
      onReady={onNavigationReady}
      onUnhandledAction={onUnhandledAction}
      onStateChange={(state) => {
        keepTeamSignInInPlace(state as LooseState, lastSyncedRoute());
        syncCurrentRoute();
        if (Platform.OS === 'web') (globalThis as any).document?.activeElement?.blur?.();
      }}
      documentTitle={{ formatter: (options, route) => options?.title || route?.name || 'Sambandh' }}
      fallback={<Splash />}
    >
      <LiveBanner />
      <UpdateBanner />
      <PushBridge signedIn={signedIn} />
      {signedIn && wide ? <WebShell>{stack}</WebShell> : stack}
    </NavigationContainer>
  );
}
