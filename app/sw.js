// Lets the installed app open without a connection. App files come from the network first, so updates show straight away.
// The large tracker files come from the device once downloaded: raise LIB whenever anything in lib/ changes.
const APP = 'app-1', LIB = 'lib-1';
const FILES = ['./', 'app.js', 'tracking.js', 'swing.js', 'coach.js', 'ball.js', 'flight.js', 'history.js', 'figure.js', 'compare.js', 'manifest.webmanifest', 'icons/icon-192.png', 'lib/vision_bundle.js', 'lib/mp4-muxer.js', 'ball-tracking/', 'ball-tracking/trace.js', 'ball-tracking/manifest.webmanifest', 'ball-tracking/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== LIB).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const keep = async (name, req, res) => { if (res.ok && res.status === 200) { const copy = res.clone(); try { await (await caches.open(name)).put(req, copy); } catch {} } };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const lib = /\/lib\/.+\.(bin|wasm)$/.test(u.pathname);
  e.respondWith((async () => {
    if (lib) { const hit = await (await caches.open(LIB)).match(e.request); if (hit) return hit; const r = await fetch(e.request); e.waitUntil(keep(LIB, e.request, r.clone())); return r; }
    try { const r = await fetch(e.request); e.waitUntil(keep(APP, e.request, r.clone())); return r; }
    catch (err) { const hit = await caches.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await caches.match('./')); if (hit) return hit; throw err; }
  })());
});
