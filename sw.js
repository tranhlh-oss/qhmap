/* QH Map – service worker: chạy ngoại tuyến phần ứng dụng, lưu đệm tile bản đồ đã xem. */
const VER = 'qhmap-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/kml.js', 'js/geo.js', 'js/store.js', 'js/quadimage.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'vendor/jszip.min.js', 'vendor/proj4.js', 'data/catalog.js',
  'icons/icon.svg', 'icons/icon-192.png', 'manifest.webmanifest'];
const TILE_MAX = 4000;

self.addEventListener('install', e => e.waitUntil(caches.open(VER).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER && k !== 'qhmap-data' && k !== 'qhmap-tiles').map(k => caches.delete(k)))).then(() => self.clients.claim())));

async function trim(name, max) {
  const c = await caches.open(name), keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}
let n = 0;
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    const isData = url.pathname.includes('/data/') && !url.pathname.endsWith('catalog.js');
    const cacheName = isData ? 'qhmap-data' : VER;
    // ứng dụng: lấy mạng trước (để cập nhật), dữ liệu bản đồ: lấy đệm trước
    e.respondWith((async () => {
      const c = await caches.open(cacheName);
      if (isData) {
        const hit = await c.match(req); if (hit) return hit;
        const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r;
      }
      try { const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r; }
      catch (err) { return (await c.match(req)) || (await c.match('index.html')); }
    })());
    return;
  }
  if (/tile|arcgisonline|basemaps|\{z\}/i.test(url.href) && req.destination === 'image') {
    e.respondWith((async () => {
      const c = await caches.open('qhmap-tiles');
      try {
        const r = await fetch(req);
        if (r.ok || r.type === 'opaque') { c.put(req, r.clone()); if (++n % 200 === 0) trim('qhmap-tiles', TILE_MAX); }
        return r;
      } catch (err) { const hit = await c.match(req); if (hit) return hit; throw err; }
    })());
  }
});
