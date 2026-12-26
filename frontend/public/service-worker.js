/*
 * Retired service worker. Do not delete this file yet.
 *
 * Before this app, the domain served an older Sambandh site that registered a service worker at
 * /sw.js. That worker stored every page in Cache Storage and, whenever the network failed, answered
 * with the old site's pages, whose buttons call addresses that no longer exist. Browsers that visited
 * the old site still have it installed and check this address for updates. While this address
 * returned the app's HTML, every update check failed and the old worker stayed in control.
 *
 * This file is the update those browsers now receive. It removes itself: it deletes every Cache
 * Storage cache, takes over the open pages, unregisters, and reloads the pages the old worker was
 * serving so they load fresh from the network. It has no fetch handler, so it never answers a
 * request itself. /service-worker.js is an identical copy, for browsers that registered that name.
 *
 * Keep both files, and their no-store headers in vercel.json, until no browser has requested /sw.js
 * or /service-worker.js in the request logs for several weeks. The app's own worker is /push-sw.js
 * (scope /push/), for push notifications only; /setu-boot.js removes any other registration it finds.
 */
'use strict';

function ignore() {}

self.addEventListener('install', function () {
  // Replace the old worker now instead of waiting for its pages to close.
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(retire());
});

function deleteCaches() {
  if (!self.caches) return Promise.resolve();
  return self.caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (key) { return self.caches.delete(key).catch(ignore); }));
  }).catch(ignore);
}

function retire() {
  // The pages the old worker was serving; they are handed to this worker before "activate" fires.
  // Only those are reloaded, each once. A page no worker served is already fresh, and leaving it
  // alone means a page that registers this file can never be sent into a reload loop.
  var served = self.clients.matchAll({ type: 'window' }).catch(function () { return []; });
  return served.then(function (pages) {
    return deleteCaches()
      .then(function () { return self.clients.claim().catch(ignore); })
      .then(function () { return self.registration.unregister().catch(ignore); })
      .then(function () {
        return Promise.all(pages.map(function (page) {
          if (typeof page.navigate !== 'function') return null;
          return page.navigate(page.url).catch(ignore);
        }));
      });
  }).catch(ignore);
}
