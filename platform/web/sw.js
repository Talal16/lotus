// T-BOX service worker: app shell + static assets cache-first, API network-first (never cache writes).
const V = 'tbox-v1';
const SHELL = ['/', '/css/app.css', '/js/app.js', '/manifest.webmanifest', '/img/mark.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const isDesign = /^\/api\/designs\/\d+\.svg$/.test(u.pathname);
  if (u.pathname.startsWith('/api/') && !isDesign) {
    if (u.pathname === '/api/catalog') e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  if (u.pathname.startsWith('/payments/')) return;
  e.respondWith(caches.match(e.request).then((hit) => {
    const net = fetch(e.request).then((r) => { if (r.ok && r.type === 'basic') { const c = r.clone(); caches.open(V).then((x) => x.put(e.request, c)); } return r; });
    // static assets: cache-first; html/js/css: stale-while-revalidate
    return hit && /\/(mockups|fonts|vendor|models|img)\/|\.svg$/.test(u.pathname) ? hit : hit ? (net.catch(() => hit), hit) : net;
  }));
});
