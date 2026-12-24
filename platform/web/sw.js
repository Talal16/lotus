// Kill switch. T-BOX is a plain website now; visitors who still have the old service worker get this file on its
// next update check: it drops every cache and unregisters itself, so the next page load comes straight from the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
})()));
