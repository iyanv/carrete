// Offline: assets con hash -> cache primero; el resto -> red primero con respaldo en caché.
// Una versión nueva se instala en segundo plano y espera ("waiting") hasta que el usuario pulsa Recargar.
const CACHE = 'carrete-__BUILD__';
const LUTS = 'carrete-luts-v1';
const ART = '__ART__'.split(',').filter(Boolean); // imágenes de películas (las rellena el build)
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const html = await (await fetch('./', { cache: 'reload' })).text();
    const urls = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
    // fuentes y demás recursos referenciados desde el CSS
    for (const u of urls.filter((x) => x.endsWith('.css'))) {
      const css = await (await fetch(u)).text();
      for (const m of css.matchAll(/url\(([^)]+\.woff2)\)/g)) urls.push(new URL(m[1].replace(/['"]/g, ''), new URL(u, self.registration.scope)).href);
    }
    await c.addAll([...new Set(['./', ...urls, ...ART])]);
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== LUTS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // Tablas de color: se descargan al usarlas y se guardan en una caché aparte, que sobrevive a las actualizaciones
  if (url.pathname.includes('/luts/') && url.pathname.endsWith('.lutz')) {
    e.respondWith((async () => {
      const c = await caches.open(LUTS), hit = await c.match(req);
      if (hit) return hit;
      const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r;
    })());
    return;
  }
  const hashed = url.pathname.includes('/assets/');
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    if (hashed && hit) return hit;
    try { const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r; }
    catch { return hit || (req.mode === 'navigate' ? c.match('./') : Response.error()); }
  })());
});
