/**
 * Pen API client (backend: routes/pen.js under /api/pen). Same accounts and session as the rest of
 * the app. Pen answers never carry account ids: people appear by Pen handle and pen name. The only
 * exception is `PenAuthor.dating.profileId`, present when the writer connected Pen with their dating
 * profile and the reader may already see that profile.
 */
import { api, qs } from '../api/client';
import { CATEGORY_KEYS } from './theme';

export type PenByline = { handle: string; displayName: string; path: string };

export type PenViewerState = {
  isAuthor: boolean; appreciated: boolean; saved: boolean; reposted: boolean; following: boolean; canRespond: boolean; canRepost: boolean;
};

export type PenItem = {
  id: string;
  slug: string;
  path: string;
  kind: string;
  kindLabel: string;
  title: string;
  summary: string;
  /** Whole text for a publication page and short pieces; null for long pieces in lists ("Read"). */
  body: string | null;
  long: boolean;
  readingMinutes: number;
  language: string;
  rtl: boolean;
  topics: string[];
  /** Themes from Knowledge & traditions the writer chose (approved concepts only). */
  themes?: PenTheme[];
  template: string | null;
  /** Short personal pieces are set as designed cards (the server decides; the public pages use the same flag). */
  card?: boolean;
  audience: string;
  audienceLabel: string;
  responses: string;
  ownership: string;
  sourceCredit: string;
  aiAssistance: string;
  status: string;
  publishedAt: string | null;
  editedAt: string | null;
  author: PenByline | null;
  contributors: (PenByline & { role: string })[];
  /** null when the writer hid counts (they still see their own). */
  counts: { appreciations: number; responses: number } | null;
  viewer: PenViewerState | null;
  /** For you and topic follows: plain reasons, never a score. */
  why?: string[];
  repostedBy?: PenByline & { note: string };
  /** Your own list (Your Pen). */
  updatedAt?: string;
  removedReason?: string | null;
};

export type PenPage = { items: PenItem[]; nextCursor: string | null };

export type PenDatingLink = { profileId: string; relation: string; canSendInterest: boolean; interestNote: string | null };

export type PenRelation = {
  self: boolean; following?: boolean; followsYou?: boolean; muted?: boolean; inCircle?: boolean;
  connection?: 'none' | 'requested' | 'received' | 'connected'; connectionId?: string | null;
};

export type PenAuthor = PenByline & {
  bio: string;
  counts: { publications: number; followers: number; following: number } | null;
  relation: PenRelation | null;
  dating: PenDatingLink | null;
  /** The team gave this protected name to its verified owner. */
  confirmed?: boolean;
};

export type PenProfile = {
  handle: string; displayName: string; bio: string; hideCounts: boolean; linkDating: boolean;
  defaultAudience: string; defaultResponses: string; publicConsent: boolean; confirmed: boolean; path: string;
};

/**
 * What the server says about a handle: free, already the member's, the wrong shape, taken, too like
 * another member's, or kept back (system words, Sambandh's names, abusive words: never; well-known
 * people's and organisations' names and reserved words: can be asked for).
 */
export type PenHandleStatus = 'empty' | 'available' | 'yours' | 'invalid' | 'taken' | 'similar' | 'system' | 'brand' | 'blocked' | 'protected' | 'premium';
export type PenHandleCheck = { handle: string; status: PenHandleStatus; message: string | null; canRequest: boolean; suggestions: string[] };
export type PenHandleRequest = {
  id: string; handle: string; category: 'protected' | 'premium'; message: string;
  status: 'pending' | 'approved' | 'declined' | 'withdrawn'; decisionNote: string; createdAt: string; decidedAt: string | null;
};

export type PenOption = { key: string; label: string; description?: string };

/** An approved concept of Knowledge & traditions a writer may choose as a theme. */
export type PenTheme = { key: string; label: string; devanagari: string; kind?: string };

export type PenConfig = {
  kindGroups: { key: string; label: string; kinds: PenOption[] }[];
  verseKinds: string[];
  /** Kinds that can be set as a designed card. */
  cardKinds?: string[];
  categories?: { key: string; label: string; kinds: string[]; primary: boolean }[];
  /** Kinds that need a title before they can be published. */
  titleRequired: string[];
  audiences: PenOption[];
  responses: PenOption[];
  ownership: PenOption[];
  aiAssistance: PenOption[];
  templates: PenOption[];
  languages: PenOption[];
  rtlLanguages: string[];
  limits: Record<string, number>;
  /** Approved concepts that can be chosen as themes (none until reviewers approve some). */
  themes?: PenTheme[];
};

export type PenEditor = {
  id: string; path: string; kind: string; title: string; body: string; summary: string; language: string; topics: string[]; themes?: string[];
  template: string | null; audience: string; selected: string[]; indexConsent: boolean; responses: string; ownership: string;
  sourceCredit: string; aiAssistance: string; status: string; removedReason: string | null; publishedAt: string | null;
  firstPublishedAt: string | null; editedAt: string | null; updatedAt: string; indexEligible: boolean;
  contributors: { handle: string; displayName: string; role: string; status: string }[];
  role?: 'author' | 'coauthor';
};

export type PenDraftInput = Partial<{
  kind: string; title: string; body: string; summary: string; language: string; topics: string[]; themes: string[]; template: string | null;
  audience: string; selected: string[]; indexConsent: boolean; responses: string; ownership: string; sourceCredit: string; aiAssistance: string;
}>;

export type PenResponse = { id: string; body: string; parentId: string | null; createdAt: string; author: PenByline | null; mine: boolean; canRemove: boolean };
export type PenPerson = PenByline & { since: string; id?: string };
export type PenRevision = { id: string; title: string; body: string; note: string; createdAt: string };
export type PenCollection = { id: string; title: string; description: string; items: number; updatedAt: string };
/** What search finds for the reader: only work they may read, writers, topics, and (signed in) their own collections. */
export type PenSearch = {
  query: string;
  publications: PenItem[];
  authors: (PenByline & { bio: string })[];
  topics: { topic: string; count: number }[];
  collections: { id: string; title: string; items: number }[];
};

const h = (handle: string) => encodeURIComponent(handle.replace(/^@+/, ''));

export const PenApi = {
  config: () => api.get<PenConfig>('/pen/config'),
  feed: (q: { tab?: string; cursor?: string; topic?: string; theme?: string; kind?: string; group?: string; category?: string } = {}) => api.get<PenPage & { tab: string }>(`/pen/feed${qs(q)}`),
  search: (q: string) => api.get<PenSearch>(`/pen/search${qs({ q })}`),
  publication: (id: string) => api.get<{ publication: PenItem; author: PenAuthor }>(`/pen/p/${id}`),
  author: (handle: string) => api.get<PenAuthor>(`/pen/authors/${h(handle)}`),
  authorPublications: (handle: string, cursor?: string) => api.get<PenPage>(`/pen/authors/${h(handle)}/publications${qs({ cursor })}`),
  topics: () => api.get<{ items: { topic: string; count: number }[]; following: string[] }>('/pen/topics'),
  topic: (topic: string, cursor?: string) => api.get<PenPage & { topic: string; following: boolean }>(`/pen/topics/${encodeURIComponent(topic)}${qs({ cursor })}`),

  me: () => api.get<{ profile: PenProfile | null; suggestion: { handle: string } | null; counts: { drafts: number; published: number; invitations: number; connectionRequests: number } | null }>('/pen/me'),
  saveMe: (b: Partial<Omit<PenProfile, 'path' | 'publicConsent' | 'confirmed'>> & { publicConsent?: boolean }) => api.put<PenProfile>('/pen/me', b),
  checkHandle: (handle: string, name = '') => api.get<PenHandleCheck>(`/pen/handles/check${qs({ handle: handle.replace(/^@+/, ''), name })}`),
  handleRequests: () => api.get<{ items: PenHandleRequest[] }>('/pen/handles/requests'),
  requestHandle: (handle: string, message: string) => api.post<PenHandleRequest>('/pen/handles/requests', { handle: handle.replace(/^@+/, ''), message }),
  withdrawHandleRequest: (id: string) => api.del<{ withdrawn: boolean }>(`/pen/handles/requests/${id}`),
  leave: () => api.del<{ removed: boolean }>('/pen/me', { confirm: true }),
  people: (which: 'followers' | 'following' | 'muted') => api.get<{ items: PenPerson[] }>(`/pen/me/people/${which}`),
  featured: () => api.get<{ items: PenItem[] }>('/pen/me/featured'),
  setFeatured: (ids: string[]) => api.put<{ ids: string[] }>('/pen/me/featured', { ids }),
  mine: (status?: string) => api.get<{ items: PenItem[] }>(`/pen/mine${qs({ status })}`),
  handles: (q: string) => api.get<{ items: { handle: string; displayName: string }[] }>(`/pen/handles${qs({ q })}`),

  create: (b: PenDraftInput) => api.post<PenEditor>('/pen/publications', b),
  edit: (id: string) => api.get<PenEditor>(`/pen/publications/${id}/edit`),
  update: (id: string, b: PenDraftInput) => api.patch<PenEditor>(`/pen/publications/${id}`, b),
  publish: (id: string, at?: string) => api.post<PenEditor>(`/pen/publications/${id}/publish`, at ? { at } : {}),
  unpublish: (id: string) => api.post<PenEditor>(`/pen/publications/${id}/unpublish`),
  remove: (id: string) => api.del<{ id: string; deleted: boolean }>(`/pen/publications/${id}`),
  revisions: (id: string) => api.get<{ items: PenRevision[] }>(`/pen/publications/${id}/revisions`),
  restore: (id: string, revisionId: string) => api.post<PenEditor>(`/pen/publications/${id}/revisions/${revisionId}/restore`),
  invite: (id: string, handle: string, role: 'coauthor' | 'contributor' = 'coauthor') => api.post(`/pen/publications/${id}/contributors`, { handle: handle.replace(/^@+/, ''), role }),
  uninvite: (id: string, handle: string) => api.del(`/pen/publications/${id}/contributors/${h(handle)}`),
  invitations: () => api.get<{ items: (PenItem & { invitedRole: string; invitedAt: string })[] }>('/pen/invitations'),
  answerInvitation: (id: string, accept: boolean) => api.post(`/pen/invitations/${id}/${accept ? 'accept' : 'decline'}`),

  appreciate: (id: string, on: boolean) => (on ? api.post(`/pen/p/${id}/appreciate`) : api.del(`/pen/p/${id}/appreciate`)),
  save: (id: string, on: boolean) => (on ? api.post(`/pen/p/${id}/save`) : api.del(`/pen/p/${id}/save`)),
  hide: (id: string, on: boolean) => (on ? api.post(`/pen/p/${id}/hide`) : api.del(`/pen/p/${id}/hide`)),
  repost: (id: string, on: boolean, note?: string) => (on ? api.post(`/pen/p/${id}/repost`, { note }) : api.del(`/pen/p/${id}/repost`)),
  responses: (id: string, cursor?: string) => api.get<{ items: PenResponse[]; nextCursor: string | null }>(`/pen/p/${id}/responses${qs({ cursor })}`),
  respond: (id: string, body: string, parentId?: string) => api.post<PenResponse>(`/pen/p/${id}/responses`, { body, parentId }),
  removeResponse: (responseId: string) => api.del(`/pen/responses/${responseId}`),

  follow: (handle: string, on: boolean) => (on ? api.post(`/pen/authors/${h(handle)}/follow`) : api.del(`/pen/authors/${h(handle)}/follow`)),
  mute: (handle: string, on: boolean) => (on ? api.post(`/pen/authors/${h(handle)}/mute`) : api.del(`/pen/authors/${h(handle)}/mute`)),
  connect: (handle: string) => api.post<{ state: string; id?: string }>(`/pen/authors/${h(handle)}/connect`),
  disconnect: (handle: string) => api.del<{ state: string }>(`/pen/authors/${h(handle)}/connect`),
  block: (handle: string) => api.post(`/pen/authors/${h(handle)}/block`),
  connections: () => api.get<{ connected: PenPerson[]; received: PenPerson[]; sent: PenPerson[] }>('/pen/connections'),
  answerConnection: (id: string, accept: boolean) => api.post<{ state: string }>(`/pen/connections/${id}/${accept ? 'accept' : 'decline'}`),
  circle: () => api.get<{ items: PenPerson[] }>('/pen/circle'),
  setCircle: (handle: string, on: boolean) => (on ? api.put(`/pen/circle/${h(handle)}`) : api.del(`/pen/circle/${h(handle)}`)),

  saved: (cursor?: string) => api.get<PenPage>(`/pen/saved${qs({ cursor })}`),
  collections: () => api.get<{ items: PenCollection[] }>('/pen/collections'),
  collection: (id: string) => api.get<{ id: string; title: string; description: string; items: PenItem[] }>(`/pen/collections/${id}`),
  createCollection: (title: string, description?: string) => api.post<{ id: string }>('/pen/collections', { title, description }),
  updateCollection: (id: string, b: { title?: string; description?: string }) => api.patch(`/pen/collections/${id}`, b),
  deleteCollection: (id: string) => api.del(`/pen/collections/${id}`),
  collect: (id: string, publicationId: string, on: boolean) => (on ? api.put(`/pen/collections/${id}/items/${publicationId}`) : api.del(`/pen/collections/${id}/items/${publicationId}`)),
  followTopic: (topic: string, on: boolean) => (on ? api.post(`/pen/topics/${encodeURIComponent(topic)}/follow`) : api.del(`/pen/topics/${encodeURIComponent(topic)}/follow`)),
};

/** The publication id inside a Pen address part such as "<id>-on-patience". */
export const penIdFrom = (slugOrId: string | undefined) => String(slugOrId || '').slice(0, 24);

/** The app route for a Pen path from the API ("/pen/p/<id>-slug", "/pen/@handle"). */
export const penRoute = (path: string): { name: string; params: any } | null => {
  const p = path.replace(/^\/+/, '');
  let m = p.match(/^pen\/p\/([^/?#]+)/);
  if (m) return { name: 'PenPublication', params: { slug: m[1] } };
  m = p.match(/^pen\/@([a-z0-9_]{3,30})/i);
  if (m) return { name: 'PenAuthor', params: { handle: m[1].toLowerCase() } };
  m = p.match(/^pen\/topics\/([^/?#]+)/);
  if (m) return { name: 'PenTopic', params: { topic: decodeURIComponent(m[1]) } };
  m = p.match(/^pen\/([a-z-]+)\/?$/);
  if (m && CATEGORY_KEYS.includes(m[1])) return { name: 'PenHome', params: { c: m[1] } };
  return p === 'pen' ? { name: 'PenHome', params: undefined } : null;
};
