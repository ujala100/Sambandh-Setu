/*
 * Public Pen pages are plain HTML from the server (fast, readable without JavaScript, indexable).
 * For a signed-in member this script loads the full app on top of the page, at the same address.
 * Signed-out visitors keep the light page; "?app=1" loads the app anyway.
 */
/*
 * First, for every visitor: retire old service workers (same as part 1 of setu-boot.js; keep the two
 * in step). The site that used to live at this address registered /sw.js, which answered from its
 * cache whenever the network failed and showed the old site's pages. Returning visitors may reach a
 * Pen page first. Every registration and every Cache Storage cache is removed, except Sambandh's own
 * push worker (scope /push/); a page that was itself served through a worker is reloaded once per tab
 * session (never without sessionStorage).
 */
(function () {
  try {
    var ignore = function () {};
    var sw = null;
    var store = null;
    var jobs = [];
    try { sw = window.navigator.serviceWorker || null; } catch (e) { sw = null; }
    try { store = window.caches || null; } catch (e) { store = null; }
    var servedByWorker = !!(sw && sw.controller);
    var unregistering = !!(sw && typeof sw.getRegistrations === 'function');
    if (unregistering) {
      jobs.push(sw.getRegistrations().then(function (list) {
        var all = [];
        for (var i = 0; i < list.length; i++) {
          var ours = false;
          try { ours = list[i].scope === window.location.origin + '/push/'; } catch (e) { ours = false; }
          if (!ours) all.push(list[i].unregister().catch(ignore));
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
    if (!servedByWorker || !unregistering) return;
    Promise.all(jobs).then(function () {
      try {
        var s = window.sessionStorage;
        if (s.getItem('setu.reload.sw')) return;
        s.setItem('setu.reload.sw', String(new Date().getTime()));
      } catch (e) { return; }
      window.location.reload();
    }, ignore);
  } catch (e) { /* the page stays readable */ }
})();
(function () {
  try {
    var has = function (store) { try { return !!(store && store.getItem('setu.session')); } catch (e) { return false; } };
    var signedIn = has(window.localStorage) || has(window.sessionStorage);
    if (!signedIn && !/[?&]app=1(&|$)/.test(window.location.search)) return;
    var html = document.documentElement;
    html.className += ' pen-booting';
    var done = function () { html.className = html.className.replace(/\s*\bpen-booting\b/g, ''); };
    window.fetch('/index.html', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('index ' + r.status);
      return r.text();
    }).then(function (text) {
      var doc = new window.DOMParser().parseFromString(text, 'text/html');
      var root = document.getElementById('root');
      var styles = Array.prototype.slice.call(doc.querySelectorAll('head style, head link[rel="stylesheet"]'));
      // setu-boot.js is for the app's own start page; its service worker part already ran above.
      var scripts = Array.prototype.slice.call(doc.querySelectorAll('script[src]')).filter(function (s) {
        return !/(^|\/)setu-boot\.js(\?|$)/.test(s.getAttribute('src') || '');
      });
      if (!root || !scripts.length) return done();
      // When the app replaces the page, swap the page's styles for the app's.
      var observer = new window.MutationObserver(function () {
        if (document.getElementById('pen-ssr')) return;
        observer.disconnect();
        styles.forEach(function (s) { document.head.appendChild(document.importNode(s, true)); });
        var own = document.getElementById('pen-ssr-style');
        if (own && own.parentNode) own.parentNode.removeChild(own);
        html.className = html.className.replace(/\s*\bpen-ssr-page\b/g, '');
        done();
      });
      observer.observe(root, { childList: true });
      scripts.forEach(function (s) {
        var el = document.createElement('script');
        el.src = s.getAttribute('src');
        // The app comes in several files (the module runtime, shared code, the app) that must run in
        // this order; an added script runs as soon as it arrives unless async is false.
        el.async = false;
        el.defer = true;
        document.body.appendChild(el);
      });
    }).catch(done);
  } catch (e) { /* the page stays readable */ }
})();
