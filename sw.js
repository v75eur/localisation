const C = 'loc-v8';
const F = [
  './', './index.html', './app.js', './config.json', './manifest.json',
  './icon-192.png', './icon-512.png',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js',
  'https://unpkg.com/qrcodejs@1.0.0/qrcode.min.js'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const isTile = /tile\.openstreetmap|arcgisonline/.test(e.request.url);
  if (isTile) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
      if (res && res.status === 200) { const copy = res.clone(); caches.open(C).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request))));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => {
    const p = fetch(e.request).then(res => {
      if (res && res.status === 200 && e.request.url.startsWith(self.location.origin)) {
        const copy = res.clone(); caches.open(C).then(c => c.put(e.request, copy));
      }
      return res;
    }).catch(() => r || caches.match('./index.html'));
    return r || p;
  }));
});
