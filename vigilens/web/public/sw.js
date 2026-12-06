// Vigilens service worker: keeps the app opening with no network at all.
// App shell and hashed assets are cached; API calls always go to the network (the app queues them itself).
const CACHE = 'vigilens-v2';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;
  if (url.hostname.includes('tile') || url.hostname.includes('basemaps')) return; // map tiles: ops console only

  if (req.mode === 'navigate') {
    // Network first so updates land, cached shell when offline.
    e.respondWith(
      fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/index.html', copy)); return r; })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }
  // Assets and fonts: cache first, refresh in the background.
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((r) => {
        if (r.ok || r.type === 'opaque') { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return r;
      }).catch(() => hit);
      return hit || net;
    }),
  );
});

// HQ alerts, roll calls and acknowledgements (Web Push): shown even when Vigilens is closed and the phone is locked,
// with a long vibration, and kept on screen until tapped. An open app is told at once so it can sound its alarm.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Vigilens', body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'Vigilens alert';
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: d.body || '', tag: `vg-${d.kind || 'alert'}-${d.id || Date.now()}`, renotify: true, requireInteraction: true,
      vibrate: [600, 200, 600, 200, 600, 200, 1200], icon: '/icon-192.png', badge: '/icon-192.png', data: d,
    }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => cs.forEach((c) => c.postMessage({ type: 'vg-push', data: d }))),
  ]));
});

// Tapping a notification opens Vigilens (or brings it forward), where the alert waits on screen until confirmed.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    if (cs[0]) { cs[0].postMessage({ type: 'vg-push', data: e.notification.data || {} }); return cs[0].focus(); }
    return self.clients.openWindow('/');
  }));
});
