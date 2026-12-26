/*
 * Sambandh push notifications (backend/backend/services/push.js).
 *
 * This worker only shows push notifications and opens the page a notification is about. It has no
 * fetch handler, so it never answers a request, and it is registered with the scope /push/, so it
 * never controls the app's pages. setu-boot.js and pen-boot.js remove every other service worker
 * (the old site's /sw.js) and keep this one.
 *
 * - push: the payload is { title, body, url, tag, kind, at, alwaysShow }, encrypted by the server
 *   to this browser's keys. When the member is looking at Sambandh (a focused, visible window), the
 *   page is told instead (it shows a short note) and no notification is shown (allowed by browsers
 *   for a focused site); on Apple devices (alwaysShow) a notification is always shown, as Safari
 *   requires.
 * - notificationclick: focuses an open Sambandh window and asks it to open the page, or opens a new
 *   window at that page. Only addresses on this site are opened.
 * - pushsubscriptionchange: the browser's push service replaced the subscription; the new one is sent
 *   to the server with the old one's secret as proof (there is no session here).
 */
'use strict';

var ICON = '/icons/icon-192.png';
var BADGE = '/icons/badge-96.png';

function ignore() {}

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim().catch(ignore));
});

/** A path on this site, or the notifications page. */
function safePath(url) {
  try {
    var u = new URL(String(url || '/notifications'), self.location.origin);
    if (u.origin !== self.location.origin) return '/notifications';
    return u.pathname + u.search;
  } catch (e) {
    return '/notifications';
  }
}

function windows() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).catch(function () { return []; });
}

function readPayload(event) {
  try {
    var data = event.data ? event.data.json() : null;
    return data && typeof data === 'object' ? data : {};
  } catch (e) {
    return {};
  }
}

self.addEventListener('push', function (event) {
  var d = readPayload(event);
  var title = String(d.title || 'Sambandh').slice(0, 120);
  var options = {
    body: String(d.body || 'Open Sambandh to see what is new.').slice(0, 240),
    icon: ICON,
    badge: BADGE,
    lang: 'en-IN',
    data: { url: safePath(d.url), kind: String(d.kind || '') },
    timestamp: d.at && !isNaN(Date.parse(d.at)) ? Date.parse(d.at) : Date.now()
  };
  if (d.tag) {
    options.tag = String(d.tag).slice(0, 64);
    options.renotify = true;
  }
  event.waitUntil(windows().then(function (list) {
    var focused = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].focused && list[i].visibilityState === 'visible') focused = list[i];
    }
    if (focused && !d.alwaysShow) {
      // The member is looking at Sambandh: the page shows a short note instead.
      focused.postMessage({ type: 'sambandh:push', kind: options.data.kind, url: options.data.url, title: title });
      return null;
    }
    return self.registration.showNotification(title, options);
  }));
});

self.addEventListener('notificationclick', function (event) {
  var url = safePath(event.notification && event.notification.data && event.notification.data.url);
  event.notification.close();
  event.waitUntil(windows().then(function (list) {
    var target = null;
    for (var i = 0; i < list.length; i++) {
      if (!target || list[i].focused || list[i].visibilityState === 'visible') target = list[i];
    }
    if (target && typeof target.focus === 'function') {
      return target.focus().then(function (client) {
        (client || target).postMessage({ type: 'sambandh:open', url: url });
      }).catch(function () {
        return self.clients.openWindow(url);
      });
    }
    return self.clients.openWindow(url);
  }).catch(ignore));
});

self.addEventListener('pushsubscriptionchange', function (event) {
  var old = event.oldSubscription;
  if (!old) return;
  event.waitUntil(Promise.resolve(event.newSubscription || self.registration.pushManager.subscribe(old.options)).then(function (sub) {
    if (!sub) return null;
    var before = old.toJSON();
    return fetch('/api/push/resubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ oldEndpoint: before.endpoint, oldAuth: before.keys && before.keys.auth, subscription: sub.toJSON() })
    });
  }).catch(ignore));
});
