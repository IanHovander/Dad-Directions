// Keeps the app, roads and voice on the phone so it still works with a weak signal.
const V = 'ubw-21', TILES = 'ubw-dem-1';
const CORE = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icons/icon.svg', 'vendor/maplibre-gl.css', 'vendor/maplibre-gl.mjs', 'vendor/maplibre-gl-worker.mjs', 'vendor/pmtiles.mjs', 'vendor/maplibre-contour.js', 'vendor/overpass.woff2', 'voice/phrases.json', 'voice/clips.json', 'voice/roads.json', 'voice/should.json', 'voice/exits.json', 'voice/places.json', 'data/exits.json', ...['app', 'chart', 'decode', 'engine', 'icons', 'mapstyle', 'narrator', 'nav', 'pace', 'place', 'voice', 'worker'].map((f) => `js/${f}.js`), ...['roads', 'places', 'addr'].map((f) => `data/${f}.bin.gz`)];
self.addEventListener('install', (e) => e.waitUntil((async () => { const c = await caches.open(V); await c.addAll(CORE); self.skipWaiting(); try { const ids = await (await fetch('voice/clips.json')).json(); for (let i = 0; i < ids.length; i += 8) await c.addAll(ids.slice(i, i + 8).map((x) => `voice/${x}.mp3`)); } catch {} })()));
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== V && k !== TILES) await caches.delete(k); await clients.claim(); })()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return; const rg = e.request.headers.get('range');
  if (rg && u.origin === location.origin && u.pathname.endsWith('.pmtiles')) { e.respondWith(piece(e.request, u, rg)); return; } if (rg) return;
  if (u.hostname === 's3.amazonaws.com') { e.respondWith((async () => { const c = await caches.open(TILES), h = await c.match(e.request); if (h) return h; const r = await fetch(e.request); if (r.ok) { c.put(e.request, r.clone()); c.keys().then((k) => { if (k.length > 900) c.delete(k[0]); }); } return r; })()); return; }
  if (u.origin !== location.origin) return;
  e.respondWith((async () => { // answer from the phone right away, and quietly pick up changes for next time
    const c = await caches.open(V), h = await c.match(e.request, { ignoreSearch: true }), big = /\/data\/|\/vendor\//.test(u.pathname);
    if (h && big) return h; const net = fetch(e.request).then((r) => { if (r.ok && (h || !big)) c.put(e.request, r.clone()); return r; });
    if (h) { net.catch(() => {}); return h; } return net;
  })());
});
// The map is one big file read in small pieces. Keep the pieces he has already looked at.
async function piece(q, u, rg) {
  const c = await caches.open(V), key = `${u.origin}${u.pathname}?piece=${rg}`, back = (b, t, r) => new Response(b, { status: 206, headers: { 'content-type': 'application/octet-stream', 'content-length': String(b.byteLength), ...(r ? { 'content-range': r } : {}), ...(t ? { etag: t } : {}) } });
  const h = await c.match(key); if (h) return back(await h.arrayBuffer(), h.headers.get('x-etag'), h.headers.get('x-range'));
  const r = await fetch(q); if (r.status !== 206) return r; const b = await r.arrayBuffer(), t = r.headers.get('etag') || '', cr = r.headers.get('content-range') || '';
  c.put(key, new Response(b.slice(0), { headers: { 'x-etag': t, 'x-range': cr } })).catch(() => {}); return back(b, t, cr);
}
