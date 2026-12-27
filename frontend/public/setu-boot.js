/*
 * Sambandh start-up helper. index.html loads it in <head>, before the app script.
 *
 * 1. Retires old service workers. The site that used to live at this address registered /sw.js,
 *    which answered from its own cache whenever the network failed and so showed the old site's
 *    pages, where nothing works. Every registration is removed and every Cache Storage cache is
 *    deleted, except Sambandh's own push worker (/push-sw.js, scope /push/: it shows push
 *    notifications, has no fetch handler and controls no page). If this page was itself served
 *    through a worker, it is reloaded once (at most once per tab session, and never without
 *    sessionStorage) so that it comes fresh from the network. pen-boot.js does the same for the
 *    server-rendered Pen pages; keep the two in step.
 * 2. Start-up watchdog. index.html shows a plain start page (#setu-shell, with real links) inside
 *    #root until the app replaces it. If the app has not started after 12 seconds, or one of its
 *    files fails to load, a short note with a Reload link appears on that start page. The note is
 *    only ever placed inside #setu-shell (put back into #root when #root is empty), never over a
 *    running app, and it is removed when the app reports that it has started:
 *    window.__SETU_BOOTED__ = true and the window event "setu:booted".
 * 3. Reports a file that failed to load, or a start that took too long, to /api/client-errors:
 *    fixed text, the build id, the file's path, whether a session exists and whether a program is
 *    driving the browser (navigator.webdriver). Nothing the member wrote and nothing that identifies them.
 * 4. A damaged copy of an app script. The app's scripts (index.html loads the module runtime, the
 *    shared code and the app, each /_expo/static/js/web/<name>-<hash>.js) are served as immutable
 *    for a year, so a copy the browser stored cut short (seen in WebKit, 25 Dec) would fail with a
 *    SyntaxError on every visit, and Reload alone would not help. When one of them fails to parse
 *    before the app started, that file is fetched again past the cache (fetch with cache: 'reload'
 *    replaces the stored copy) and the page reloads, at most twice per tab session. The report
 *    carries the browser's error message (fixed text from the browser, cut to 120 characters); when
 *    it is not a script cut short ("Unexpected end of script", "Unexpected EOF"), the message itself
 *    is the report's title, so a script this browser cannot read shows as its own line in App
 *    health. The Reload link on the start page refreshes every app script first.
 *
 * Plain ES5, and every part is wrapped in try/catch: this file must never break the page.
 * The only service worker the app registers is the push worker kept in part 1. If another is ever
 * added, change part 1 first.
 */
(function () {
  'use strict';
  var w = window;
  var d = document;
  var WAIT_MS = 12000;
  var RECHECK_MS = 3000;
  var RECHECKS = 20;
  var REPORT_URL = '/api/client-errors';
  var RELOAD_SW_KEY = 'setu.reload.sw';
  var RELOAD_ASSET_KEY = 'setu.reload.asset';
  var RELOAD_SCRIPT_KEY = 'setu.reload.script';
  var SCRIPT_RELOADS = 2;
  var REFRESH_WAIT_MS = 8000;
  var APP_SCRIPT = /^\/_expo\/static\/js\/web\/[0-9A-Za-z_-]+\.js$/;
  var shell = null; // the start page, kept so it can be put back into an empty #root
  var fileFailed = false;
  var sent = {};
  var build = '';
  var checks = 0;
  var waitingForTab = false;

  function ignore() {}

  function booted() {
    return !!w.__SETU_BOOTED__;
  }

  /** sessionStorage when the browser allows it, otherwise null. */
  function tabStorage() {
    try {
      var s = w.sessionStorage;
      s.setItem('setu.probe', '1');
      s.removeItem('setu.probe');
      return s;
    } catch (e) {
      return null;
    }
  }

  /** Reloads at most once per tab session for each reason. Returns true when it reloads. */
  function reloadOnce(key) {
    var s = tabStorage();
    if (!s) return false;
    try {
      if (s.getItem(key)) return false;
      s.setItem(key, String(new Date().getTime()));
    } catch (e) {
      return false;
    }
    w.location.reload();
    return true;
  }

  // 1. Old service workers and their caches. The push worker (scope /push/) is Sambandh's own: kept.
  function isPushWorker(registration) {
    try {
      return registration.scope === w.location.origin + '/push/';
    } catch (e) {
      return false;
    }
  }

  function retireServiceWorkers() {
    var sw = null;
    var store = null;
    var jobs = [];
    try { sw = w.navigator.serviceWorker || null; } catch (e) { sw = null; }
    try { store = w.caches || null; } catch (e) { store = null; }
    var servedByWorker = !!(sw && sw.controller);
    var unregistering = !!(sw && typeof sw.getRegistrations === 'function');
    if (unregistering) {
      jobs.push(sw.getRegistrations().then(function (list) {
        var all = [];
        for (var i = 0; i < list.length; i++) {
          if (!isPushWorker(list[i])) all.push(list[i].unregister().catch(ignore));
        }
        return Promise.all(all);
      }).catch(ignore));
    }
    if (store && typeof store.keys === 'function') {
      jobs.push(store.keys().then(function (keys) {
        var all = [];
        for (var i = 0; i < keys.length; i++) all.push(store.delete(keys[i]).catch(ignore));
        return Promise.all(all);
      }).catch(ignore));
    }
    if (servedByWorker && unregistering) {
      Promise.all(jobs).then(function () { reloadOnce(RELOAD_SW_KEY); }, ignore);
    }
  }

  // 3. Reports.
  function hasSession() {
    var names = ['localStorage', 'sessionStorage'];
    for (var i = 0; i < names.length; i++) {
      try {
        var s = w[names[i]];
        if (s && s.getItem('setu.session')) return true;
      } catch (e) { /* storage blocked */ }
    }
    return false;
  }

  /** The addresses of the app's scripts (the deferred ones under /_expo/static/js/web/). */
  function appScriptSrcs() {
    var out = [];
    var list = d.getElementsByTagName('script');
    for (var i = 0; i < list.length; i++) {
      var src = list[i].getAttribute('src') || '';
      if (list[i].defer && /\/_expo\/static\/js\/web\/[0-9A-Za-z_-]+\.js/.test(src)) out.push(list[i].src || src);
    }
    return out;
  }

  /**
   * Fetches app scripts again without the browser's cache, which replaces the stored copies, then
   * calls `then` (also when a fetch fails or they take longer than REFRESH_WAIT_MS). Each body is
   * read to the end so that the new copy is stored whole. `only` names one script; otherwise all.
   */
  function refreshAppScript(then, only) {
    var done = false;
    var finish = function () {
      if (done) return;
      done = true;
      then();
    };
    try {
      var srcs = only ? [only] : appScriptSrcs();
      if (srcs.length && w.fetch && w.Promise) {
        w.setTimeout(finish, REFRESH_WAIT_MS);
        var jobs = [];
        for (var i = 0; i < srcs.length; i++) {
          jobs.push(w.fetch(srcs[i], { cache: 'reload', credentials: 'same-origin' })
            .then(function (r) { return r && r.text ? r.text() : null; })
            .then(null, ignore));
        }
        w.Promise.all(jobs).then(finish, finish);
        return;
      }
    } catch (e) { /* reload without it */ }
    finish();
  }

  /** Reloads for a damaged script at most SCRIPT_RELOADS times per tab session. Returns true when it reloads. */
  function reloadForScript() {
    var s = tabStorage();
    if (!s) return false;
    try {
      var n = parseInt(s.getItem(RELOAD_SCRIPT_KEY) || '0', 10) || 0;
      if (n >= SCRIPT_RELOADS) return false;
      s.setItem(RELOAD_SCRIPT_KEY, String(n + 1));
    } catch (e) {
      return false;
    }
    w.location.reload();
    return true;
  }

  function scriptReloadsLeft() {
    var s = tabStorage();
    if (!s) return false;
    try {
      return (parseInt(s.getItem(RELOAD_SCRIPT_KEY) || '0', 10) || 0) < SCRIPT_RELOADS;
    } catch (e) {
      return false;
    }
  }

  /** First 12 characters of the hash in the app script's name (index-<hash>.js). */
  function buildId() {
    if (build) return build;
    var list = d.getElementsByTagName('script');
    var first = '';
    for (var i = 0; i < list.length; i++) {
      var m = /\/_expo\/static\/js\/web\/index-([0-9A-Za-z]+)\.js/.exec(list[i].getAttribute('src') || '');
      if (!m) continue;
      // The app script is the deferred one; scripts loaded later on demand are not.
      if (list[i].defer) {
        build = m[1].slice(0, 12);
        return build;
      }
      if (!first) first = m[1].slice(0, 12);
    }
    return first;
  }

  // A program is driving the browser (navigator.webdriver: test tools, our own release checks).
  function automatedBrowser() {
    try { return !!(w.navigator && w.navigator.webdriver === true); } catch (_e) { return false; }
  }

  function report(message, detail) {
    if (sent[message]) return;
    sent[message] = true;
    var body = { kind: 'boot', message: message, platform: 'web', signedIn: hasSession(), automated: automatedBrowser() };
    var id = buildId();
    if (id) body.build = id;
    if (detail) body.stack = detail;
    var json = JSON.stringify(body);
    try {
      if (w.navigator.sendBeacon && w.Blob && w.navigator.sendBeacon(REPORT_URL, new w.Blob([json], { type: 'application/json' }))) return;
    } catch (e) { /* fall back to fetch */ }
    try {
      if (w.fetch) {
        w.fetch(REPORT_URL, { method: 'POST', body: json, headers: { 'Content-Type': 'application/json' }, keepalive: true, credentials: 'omit' }).catch(ignore);
      }
    } catch (e) { /* nothing else to try */ }
  }

  // 2. Start page and watchdog.
  function keepShell() {
    if (!shell) shell = d.getElementById('setu-shell');
  }

  /** What #root shows: "shell" (the start page), "empty", "app" (anything else) or "none". */
  function rootState() {
    var root = d.getElementById('root');
    if (!root) return 'none';
    var found = d.getElementById('setu-shell');
    if (found && root.contains(found)) return 'shell';
    return root.children && root.children.length ? 'app' : 'empty';
  }

  /** The start page when it is what #root shows; put back first when #root is empty. Else null. */
  function startPage() {
    var state = rootState();
    if (state === 'shell') return d.getElementById('setu-shell');
    if (state !== 'empty' || !shell) return null;
    d.getElementById('root').appendChild(shell);
    return shell;
  }

  function buildNote() {
    var note = d.createElement('div');
    note.id = 'setu-slow';
    note.setAttribute('role', 'status');
    var title = d.createElement('p');
    title.className = 'setu-slow-title';
    var hint = d.createElement('p');
    hint.appendChild(d.createTextNode('Check your connection, then reload the page.'));
    var again = d.createElement('p');
    var link = d.createElement('a');
    link.href = w.location.href;
    link.appendChild(d.createTextNode('Reload'));
    link.addEventListener('click', function (event) {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      refreshAppScript(function () { w.location.reload(); });
    });
    again.appendChild(link);
    note.appendChild(title);
    note.appendChild(hint);
    note.appendChild(again);
    return note;
  }

  /** Shows the note on the start page. Returns false when the start page is not what is showing. */
  function showNote() {
    if (booted()) return false;
    var host = startPage();
    if (!host) return false;
    var note = d.getElementById('setu-slow');
    if (!note) {
      note = buildNote();
      var inner = host.querySelector('.setu-shell-inner') || host;
      var nav = inner.querySelector('nav');
      if (nav && nav.parentNode === inner) inner.insertBefore(note, nav);
      else inner.appendChild(note);
    }
    note.firstChild.textContent = fileFailed
      ? 'Sambandh did not finish loading.'
      : 'Sambandh is taking longer than usual to start.';
    if (!/(^|\s)setu-shell-stuck(\s|$)/.test(host.className)) host.className += ' setu-shell-stuck';
    return true;
  }

  function onBooted() {
    var note = d.getElementById('setu-slow');
    if (note && note.parentNode) note.parentNode.removeChild(note);
    // The app has replaced the start page by now; make sure none of it is left beside the app.
    var left = d.getElementById('setu-shell');
    if (left && left.parentNode) left.parentNode.removeChild(left);
  }

  function waitForTab() {
    if (waitingForTab) return;
    waitingForTab = true;
    var onChange = function () {
      if (d.visibilityState === 'hidden') return;
      d.removeEventListener('visibilitychange', onChange);
      waitingForTab = false;
      w.setTimeout(check, RECHECK_MS);
    };
    d.addEventListener('visibilitychange', onChange);
  }

  function check() {
    try {
      if (booted()) return;
      // Tabs opened in the background start slowly; look again once the tab is shown.
      if (d.visibilityState === 'hidden') {
        waitForTab();
        return;
      }
      checks += 1;
      if (checks === 1 && !fileFailed) {
        var state = rootState();
        report('App did not start within 12 seconds: ' + (state === 'shell' ? 'start page still showing' : state === 'empty' ? 'page empty' : 'app still loading'));
      }
      showNote();
      // If the app stops before it has started, the page empties: keep looking for a while.
      if (checks < RECHECKS) w.setTimeout(check, RECHECK_MS);
    } catch (e) { /* never break the page */ }
  }

  function pathOf(url) {
    if (!url) return '';
    var a = d.createElement('a');
    a.href = url;
    if (a.protocol !== w.location.protocol || a.host !== w.location.host) return '';
    var p = a.pathname || '';
    return p.charAt(0) === '/' ? p : '/' + p;
  }

  function onLoadError(event) {
    try {
      var el = event && event.target;
      if (!el || el === w || !el.tagName) return;
      var tag = String(el.tagName).toLowerCase();
      if (tag !== 'script' && tag !== 'link') return;
      var path = pathOf(tag === 'script' ? el.src : el.href);
      if (path.indexOf('/_expo/') !== 0) return;
      // Screen files the app loads later retry and report on their own (navigation/lazyScreen.tsx).
      if (tag === 'script' && !isStartScript(path)) return;
      report(tag === 'script' ? 'Script failed to load' : 'Stylesheet failed to load', path);
      // Only while the start page is all there is: a running app is never touched.
      if (booted() || !startPage()) return;
      fileFailed = true;
      // One automatic retry per tab session, and only when the browser says it is online.
      if (w.navigator.onLine !== false && reloadOnce(RELOAD_ASSET_KEY)) return;
      showNote();
    } catch (e) { /* never break the page */ }
  }

  /** True for a script index.html loads (deferred); screen files the app loads later are not, and the app handles those. */
  function isStartScript(path) {
    var srcs = appScriptSrcs();
    for (var i = 0; i < srcs.length; i++) {
      if (pathOf(srcs[i]) === path) return true;
    }
    return false;
  }

  // 4. A damaged copy of the app script: it fails to parse, so the app never starts.
  function onScriptError(event) {
    try {
      if (booted() || !event || event.target !== w) return;
      if (!APP_SCRIPT.test(pathOf(event.filename || '')) || !isStartScript(pathOf(event.filename || ''))) return;
      var error = event.error;
      var message = String(event.message || '');
      var syntax = (error && error.name === 'SyntaxError') || /SyntaxError|end of (script|input)|Unexpected token/i.test(message);
      // JSON.parse throws SyntaxError too, from inside a whole script: that is not a damaged copy.
      if (!syntax || /JSON/i.test(message)) return;
      var path = pathOf(event.filename);
      // The browser's own message (fixed text such as "Unexpected end of script") tells a copy cut
      // short from a script this browser cannot read; each gets its own line in App health.
      var said = message.replace(/\s+/g, ' ').replace(/^Uncaught /, '').slice(0, 120);
      var cut = !said || /end of (script|input)|unexpected eof/i.test(said);
      report(cut ? 'App script could not run: the stored copy is damaged' : 'App script could not run: ' + said, path + (said ? ' | ' + said : ''));
      fileFailed = true;
      if (!scriptReloadsLeft()) {
        showNote();
        return;
      }
      refreshAppScript(function () {
        if (!reloadForScript()) showNote();
      }, path);
    } catch (e) { /* never break the page */ }
  }

  try { retireServiceWorkers(); } catch (e) { /* the page goes on without it */ }

  try {
    // readyState turns "interactive" before deferred scripts (the app) run, so the start page is
    // still in #root at that point.
    keepShell();
    d.addEventListener('readystatechange', function () {
      if (d.readyState === 'loading') return;
      keepShell();
      buildId();
    });
    w.addEventListener('error', onLoadError, true);
    w.addEventListener('error', onScriptError);
    w.addEventListener('setu:booted', onBooted);
    w.setTimeout(check, WAIT_MS);
  } catch (e) { /* the page goes on without it */ }
})();
