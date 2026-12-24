/*
 * Public Pen pages are plain HTML from the server (fast, readable without JavaScript, indexable).
 * For a signed-in member this script loads the full app on top of the page, at the same address.
 * Signed-out visitors keep the light page; "?app=1" loads the app anyway.
 */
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
      var scripts = Array.prototype.slice.call(doc.querySelectorAll('script[src]'));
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
        el.defer = true;
        document.body.appendChild(el);
      });
    }).catch(done);
  } catch (e) { /* the page stays readable */ }
})();
