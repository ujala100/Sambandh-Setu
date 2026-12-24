// End-to-end check of a production deployment before it receives the domain.
// usage: node scripts/release-check.js <deployment-url>   (Vercel CLI signed in to the team)
// Deployment Protection is passed with `vercel curl`. Never run it against the live domain:
// two temporary members are created, used for the dating, chat, Pen, membership and export flows,
// and deleted at the end (DELETE /me), so nothing of the check stays in the database.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const U = process.argv[2].replace(/\/+$/, '');
// On Windows the CLI is a .cmd shim, so its own script is run by node directly: no shell, so
// arguments reach curl exactly as given. Elsewhere the `vercel` executable is called the same way.
const VC = process.platform === 'win32' ? [process.execPath, [require('path').join(process.env.APPDATA, 'npm', 'node_modules', 'vercel', 'dist', 'vc.js')]] : ['vercel', []];
const curl = (path, extra = []) => execFileSync(VC[0], [...VC[1], 'curl', U + path, '--scope', 'edurankai-s-projects', '--', '-s', ...extra],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
const call = (method, path, token, body, adminKey) => {
  const args = ['-X', method, '-H', 'content-type: application/json'];
  if (token) args.push('-H', `authorization: Bearer ${token}`);
  if (adminKey) args.push('-H', `x-admin-key: ${adminKey}`);
  if (body) args.push('--data', JSON.stringify(body));
  const out = curl('/api' + path, args);
  try { return JSON.parse(out); } catch { return { raw: out.slice(0, 200) }; }
};
const SINK = require('path').join(require('os').tmpdir(), `release-check-${process.pid}.out`);
const status = (path) => curl(path, ['-o', SINK, '-w', '%{http_code}']).trim();
const results = [];
const check = (name, ok, detail = '') => { results.push([ok ? 'PASS' : 'FAIL', name, detail]); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const err = (r) => JSON.stringify(r.error || r.raw || r).slice(0, 160);

const tag = crypto.randomBytes(3).toString('hex');
const pw = `Check!${crypto.randomBytes(6).toString('hex')}9`;
const mk = (who, gender) => ({ email: `prodcheck.${who}.${tag}@example.com`, gender });
const W = mk('w', 'Woman');
const M = mk('m', 'Man');

const health = call('GET', '/health');
check('API health and database', health.data && health.data.status === 'ok' && health.data.database === 'ready', JSON.stringify(health.data || health));
for (const p of ['/', '/login', '/careers', '/pen', '/robots.txt', '/pen/sitemap.xml']) check(`page ${p}`, status(p) === '200');

// The site's own script must call the API on the same site. On 24 Dec a build argument "/api" given
// from Git Bash reached the build as "C:/Program Files/Git/api": the API answered every check here
// while every request from a browser failed. So the address compiled into the script is read too.
const shell = curl('/login');
const script = (shell.match(/\/_expo\/static\/js\/web\/[A-Za-z0-9._-]+\.js/) || [])[0];
const js = script ? curl(script) : '';
check('web script calls the API on the same site (/api)', js.includes('="/api"?.trim()') && !/"[A-Za-z]:\/[^"]*\/api"/.test(js) && !js.includes('onrender.com'),
  script ? `${script.split('/').pop()}, ${Math.round(js.length / 1024)} KB` : 'script not found');

// With email codes on, the check accounts (example.com never receives mail, so no code is sent to
// it) are confirmed through the console's support action with ADMIN_API_KEY from the environment.
const authConfig = call('GET', '/auth/config');
const emailCodes = Boolean(authConfig.data && authConfig.data.emailCodes);
check('auth config answers', Boolean(authConfig.data), `email codes ${emailCodes ? 'on' : 'off'}`);
for (const [m, name] of [[W, 'Check Writer'], [M, 'Check Reader']]) {
  const s = call('POST', '/auth/signup', null, { fullName: name, email: m.email, password: pw, acceptTerms: true });
  m.token = s.data && s.data.token; m.id = s.data && s.data.user && s.data.user.id;
  check(`sign-up ${m.gender}`, Boolean(m.token), m.token ? '' : err(s));
  if (emailCodes) {
    check(`no code sent to a reserved example address (${m.gender})`, Boolean(s.data && s.data.verification && s.data.verification.required && !s.data.verification.sent));
    const c = process.env.ADMIN_API_KEY ? call('POST', `/admin/members/${m.id}/confirm-email`, null, { note: 'Release check account (example.com)' }, process.env.ADMIN_API_KEY) : { error: 'ADMIN_API_KEY not set for the check' };
    check(`email confirmed by the support action (${m.gender})`, Boolean(c.data && c.data.emailVerified), c.data ? '' : err(c));
  }
  const a = call('PATCH', '/me/account', m.token, { dateOfBirth: m.gender === 'Woman' ? '1995-04-12' : '1993-02-20', gender: m.gender, location: 'Pune, Maharashtra' });
  const p = call('PATCH', '/me/profile', m.token, { interests: ['Books', 'Music', 'Travel'], values: ['Honesty', 'Respect'], profession: 'Engineer', education: 'B.Tech', bio: 'I value meaningful conversations and kindness.' });
  const o = call('POST', '/me/onboarding/complete', m.token);
  check(`onboarding ${m.gender}`, Boolean(a.data && p.data && o.data), o.data ? '' : err(o));
}

// A fresh sign-in reads the same account: the database is shared by every function instance.
const relog = call('POST', '/auth/login', null, { identifier: W.email, password: pw });
check('sign-in again reads the same account', relog.data && relog.data.user && relog.data.user.id === W.id, relog.data ? '' : err(relog));
if (relog.data && relog.data.token) W.token = relog.data.token;

const disc = call('GET', '/discover', W.token);
check('discover shows the other member', Boolean(disc.data && disc.data.items.some((i) => i.id === M.id)), disc.data ? `${disc.data.items.length} card(s)` : err(disc));
const req = call('POST', '/requests', W.token, { recipientId: M.id, message: 'Hello from the production check' });
check('send interest', Boolean(req.data), req.data ? '' : err(req));
const inbox = call('GET', '/requests', M.token);
const rid = inbox.data && inbox.data.received[0] && inbox.data.received[0].id;
check('interest received', Boolean(rid), rid ? '' : err(inbox));
const acc = call('POST', `/requests/${rid}/accept`, M.token);
check('accept interest', Boolean(acc.data), acc.data ? '' : err(acc));
const chatsW = call('GET', '/chats', W.token);
const chatId = chatsW.data && chatsW.data.items[0] && chatsW.data.items[0].id;
check('chat opened', Boolean(chatId), chatId ? '' : err(chatsW));
const sent = call('POST', `/chats/${chatId}/messages`, W.token, { text: 'Namaste, this is a check message.' });
check('send message', Boolean(sent.data), sent.data ? '' : err(sent));
const readM = call('GET', `/chats/${chatId}/messages`, M.token);
check('message arrives', Boolean(readM.data && readM.data.items.some((x) => x.text === 'Namaste, this is a check message.')), readM.data ? '' : err(readM));

const handle = `check_${tag}`;
const pen = call('PUT', '/pen/me', W.token, { handle, displayName: 'Check Ink', publicConsent: true });
check('Pen profile', Boolean(pen.data), pen.data ? '' : err(pen));
const draft = call('POST', '/pen/publications', W.token, { kind: 'poetry', title: `A check poem ${tag}`, body: 'The kettle sings before the house is awake,\nand I keep the light low for the ones still dreaming.\nSome mornings are a letter, folded twice, and kept.', audience: 'public', topics: ['mornings'] });
const pid = draft.data && draft.data.id;
const pub = call('POST', `/pen/publications/${pid}/publish`, W.token, {});
check('Pen publish', Boolean(pub.data && pub.data.status === 'published'), pub.data ? pub.data.path : err(pub));
if (pub.data && pub.data.path) check('Pen public page for visitors', status(pub.data.path) === '200');
check('Pen writer page', status(`/pen/@${handle}`) === '200');

const mem = call('GET', '/membership', W.token);
check('membership page data (checkout stays closed)', Boolean(mem.data && mem.data.checkout && mem.data.checkout.available === false), mem.data ? '' : err(mem));
const sec = call('GET', '/me/security', W.token);
check('authenticator offered (MFA key present)', Boolean(sec.data && sec.data.available), sec.data ? '' : err(sec));
const roles = call('GET', '/careers/roles');
check('careers roles answer (none published)', Boolean(roles.data), roles.data ? `${(roles.data.items || []).length} role(s)` : err(roles));
const exp = call('GET', '/me/export', W.token);
check('download my data', Boolean(exp.data && exp.data.account && exp.data.account.id === W.id), exp.data ? '' : err(exp));
const legacy = call('POST', '/auth/login', null, { identifier: `nobody.${tag}@example.com`, password: pw });
check('unknown address refused (old API asked, nothing copied)', legacy.error && legacy.error.code === 'UNAUTHORIZED', err(legacy));

for (const m of [W, M]) {
  const d = call('DELETE', '/me', m.token, { confirm: 'DELETE', password: pw });
  check(`delete check account ${m.gender}`, Boolean(d.data && d.data.deleted), d.data ? '' : err(d));
  const again = call('POST', '/auth/login', null, { identifier: m.email, password: pw });
  check(`deleted account cannot sign in ${m.gender}`, Boolean(again.error), err(again));
}
if (pub.data && pub.data.path) check('Pen page gone after deletion', ['404', '410'].includes(status(`${pub.data.path}?fresh=${tag}`)));

const failed = results.filter((r) => r[0] === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
