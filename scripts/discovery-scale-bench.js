#!/usr/bin/env node
/**
 * Synthetic scale benchmark for the public guides (docs/phase-3/DISCOVERY.md section 11). Local only:
 * N generated published guides in a throwaway database (in-memory SQLite, or with TEST_DATABASE_URL a
 * database the test helper creates and drops on a local server), then the time of the public pages, the
 * sitemaps, the console's lists, one content check against every page and the detectors. The synthetic
 * pages exist only in that throwaway database; never point TEST_DATABASE_URL at a shared database.
 *
 *   node --no-experimental-require-module scripts/discovery-scale-bench.js 10000
 */
const path = require('path');
const BACKEND = path.join(__dirname, '..', 'backend', 'backend');
process.chdir(BACKEND);
const crypto = require('crypto');
const KEY = crypto.randomBytes(24).toString('hex');
process.env.ADMIN_API_KEY = KEY;
const { start, member } = require(`${BACKEND}/test/helpers.js`);

const N = Number(process.argv[2] || 1000);
let seed = 12345;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const SYL = ['ka', 'ri', 'mo', 'ta', 'ne', 'su', 'la', 'pi', 'do', 've', 'ha', 'ji', 'ro', 'na', 'te', 'shi', 'ma', 'gu', 'bo', 'li', 'sa', 'ke', 'dra', 'vin', 'tor', 'mel', 'zan', 'pul', 'ser', 'qua'];
const VOCAB = Array.from({ length: 4000 }, () => Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => SYL[Math.floor(rnd() * SYL.length)]).join(''));
const words = (n) => Array.from({ length: n }, () => VOCAB[Math.floor(rnd() * VOCAB.length)]).join(' ');
const sentence = (n) => { const w = words(n); return w.charAt(0).toUpperCase() + w.slice(1) + '.'; };
const para = (s, n) => Array.from({ length: s }, () => sentence(n)).join(' ');
const HUBS = ['marriage', 'dating', 'ways-to-meet', 'professions', 'astrology', 'writing'];

const synthetic = (i) => {
  const slug = `synthetic-${i}`;
  const title = `Synthetic guide ${i}: ${words(5)}`;
  return {
    slug, hub: HUBS[i % HUBS.length], title,
    content: {
      slug, title, description: para(2, 12).slice(0, 150), primaryQuery: `synthetic ${i} ${words(3)}`, answer: para(3, 14),
      sections: Array.from({ length: 4 }, () => ({ heading: sentence(5).replace(/\.$/, ''), body: [para(4, 15), para(4, 15)] })),
      faq: Array.from({ length: 3 }, () => ({ q: `${sentence(8).replace(/\.$/, '')}?`, a: para(3, 14) })),
      sources: [{ title: `Source ${i} a`, url: `https://example.org/s/${i}/a`, publisher: 'Example' }, { title: `Source ${i} b`, url: `https://example.org/s/${i}/b`, publisher: 'Example' }],
      related: []
    }
  };
};

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
(async () => {
  const api = await start();
  const site = api.base.replace(/\/api$/, '');
  const boss = await member(api.call);
  if ((await api.call('POST', '/admin/claim', { token: boss.token, body: { key: KEY } })).status !== 200) throw new Error('claim failed');
  await fetch(site + '/guides');
  const { getDb } = require(`${BACKEND}/db`);
  const db = getDb();
  const t0 = Date.now();
  const now = new Date().toISOString();
  const B = 50;
  let contentBytes = 0;
  for (let i = 0; i < N; i += B) {
    const rows = [];
    for (let k = i; k < Math.min(N, i + B); k++) rows.push(synthetic(k));
    const vals = [];
    for (const r of rows) {
      const c = JSON.stringify(r.content);
      contentBytes += Buffer.byteLength(c);
      vals.push(crypto.randomUUID(), r.slug, r.hub, r.title, r.content.description, c, crypto.createHash('sha256').update(c).digest('hex').slice(0, 16), now, now, now, now);
    }
    await db.prepare(`INSERT INTO discovery_pages (id, slug, lang, hub, kind, title, description, status, sensitivity, content, content_hash, quality, published_at, modified_at, created_at, updated_at) VALUES ${rows.map(() => "(?, ?, 'en', ?, 'guide', ?, ?, 'published', 'none', ?, ?, '{\"ok\":true,\"blocking\":[],\"warnings\":[]}', ?, ?, ?, ?)").join(', ')}`).run(...vals);
  }
  const insertMs = Date.now() - t0;
  const time = async (label, fn, reps = 5) => {
    console.error('step', label); const ts = []; let last;
    for (let r = 0; r < reps; r++) { const t = Date.now(); last = await fn(); ts.push(Date.now() - t); }
    return { label, ms: median(ts), ...(last && last.bytes !== undefined ? { bytes: last.bytes } : {}), ...(last && last.status ? { status: last.status } : {}) };
  };
  const page = (p) => async () => { const res = await fetch(site + p); const text = await res.text(); return { status: res.status, bytes: Buffer.byteLength(text) }; };
  const out = [];
  out.push(await time('guide page (a real guide)', page('/guides/slow-dating')));
  out.push(await time('guide page (synthetic)', page(`/guides/synthetic-${Math.floor(N / 2)}`)));
  out.push(await time('index /guides', page('/guides')));
  out.push(await time('section /guides/dating (page 1)', page('/guides/dating')));
  out.push(await time('section /guides/dating?page=5', page('/guides/dating?page=5')));
  out.push(await time('guides sitemap part 1', page('/guides/sitemap.xml')));
  if (N > 5000) out.push(await time('guides sitemap part 2', page('/guides/sitemap-2.xml')));
  out.push(await time('sitemap index', page('/sitemap.xml')));
  out.push(await time('counter POST /api/discovery/view', async () => { const res = await fetch(site + '/api/discovery/view', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: 'slow-dating', from: 'direct' }) }); await res.text(); return { status: res.status }; }));
  out.push(await time('console list GET /admin/discovery/pages (a page of 101)', async () => { const r = await api.call('GET', '/admin/discovery/pages?limit=101', { token: boss.token }); return { status: r.status, bytes: Buffer.byteLength(JSON.stringify(r.data || {})) }; }, 3));
  out.push(await time('console list, page 50, with words', async () => { const r = await api.call('GET', '/admin/discovery/pages?limit=101&offset=5000&q=synthetic', { token: boss.token }); return { status: r.status }; }, 3));
  out.push(await time('console overview GET /admin/discovery', async () => { const r = await api.call('GET', '/admin/discovery', { token: boss.token }); return { status: r.status }; }, 3));
  const probe = synthetic(N + 7).content;
  const Similarity = require(`${BACKEND}/services/discovery/similarity`);
  out.push(await time('near-duplicate index: first build over every page', async () => { let r; do { r = await Similarity.sync({ budgetMs: 60000 }); } while (r.remaining); return {}; }, 1));
  // The build above kept the event loop busy past the server's keep-alive time: the client's idle connection was closed.
  try { await fetch(site + '/guides/sitemap.xml'); } catch { /* the next request opens a new connection */ }
  out.push(await time('content check (through the index)', async () => { const r = await api.call('POST', '/admin/discovery/check', { token: boss.token, body: { content: probe } }); return { status: r.status, bytes: r.data && r.data.metrics ? r.data.metrics.compared : undefined }; }, 3));
  const Quality = require(`${BACKEND}/services/discovery/quality`);
  const { allRows } = require(`${BACKEND}/services/discovery/pages`);
  const contents = (await allRows()).map((r) => r.content);
  out.push(await time('content check comparing with every page (the old way)', async () => { Quality.check(probe, { others: contents.slice(0, Quality.EXACT_LIMIT) }); const t = Date.now(); const vecs = Quality.tfidf([Quality.pageText(probe), ...contents.map(Quality.pageText)]); const mine = Quality.shingles(Quality.pageText(probe)); contents.forEach((c, i) => { Quality.jaccard(mine, Quality.shingles(Quality.pageText(c))); Quality.cosine(vecs[0], vecs[i + 1]); }); return { bytes: Date.now() - t }; }, 1));
  const Engine = require(`${BACKEND}/services/discovery/engine`);
  out.push(await time('detect job', async () => { await Engine.HANDLERS.detect({}, {}); return {}; }, 1));
  out.push(await time('public address list (crawl input)', async () => { const u = await Engine.publicUrls(site); return { bytes: u.length }; }, 3));
  console.log(JSON.stringify({ engine: process.env.TEST_DATABASE_URL ? 'postgres' : 'sqlite', N, insertMs, contentMB: +(contentBytes / 1048576).toFixed(1), avgContentKB: +(contentBytes / N / 1024).toFixed(1), results: out }, null, 1));
  await api.stop();
})().catch((e) => { console.error(e); process.exit(1); });
