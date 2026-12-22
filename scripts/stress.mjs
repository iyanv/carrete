// Estrés: 36 fotogramas sintéticos de 4032x3024 (lo que entrega el track) -> reducidos a 3024 px y JPEG 92 % -> guardar -> revelar uno a uno -> medir.
// Requiere `npm run dev` (5173). Límites: en escritorio el GL va por software (SwiftShader) si no hay GPU,
// así que los TIEMPOS no representan a un iPhone; la memoria usa performance.memory (sólo heap JS de Chrome,
// no cuenta bitmaps ni GPU); y las fotos sintéticas comprimen distinto que fotos reales.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const N = +(process.argv[2] ?? 36);
const browser = await chromium.launch({ executablePath: exePath, args: ['--enable-precise-memory-info', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
page.setDefaultTimeout(600000);
await page.goto('http://localhost:5173/'); await page.waitForSelector('.slide');
const out = await page.evaluate(async (N) => {
  const { develop } = await import('/src/develop.ts');
  const { getFilm } = await import('/src/films.ts');
  const S = await import('/src/storage.ts');
  const R = await import('/src/reel.ts');
  const heap = () => performance.memory?.usedJSHeapSize ?? 0;
  const est = async () => (await navigator.storage.estimate()).usage ?? 0;
  const scene = (i) => {
    const c = document.createElement('canvas'); c.width = 4032; c.height = 3024; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 3024); g.addColorStop(0, `hsl(${i * 29 % 360},50%,30%)`); g.addColorStop(1, `hsl(${(i * 29 + 60) % 360},70%,65%)`);
    x.fillStyle = g; x.fillRect(0, 0, 4032, 3024);
    for (let k = 0; k < 400; k++) { x.fillStyle = `hsla(${Math.random() * 360},60%,${20 + Math.random() * 60}%,.8)`; x.fillRect(Math.random() * 4032, Math.random() * 3024, 20 + Math.random() * 300, 20 + Math.random() * 300); }
    // ruido de sensor: sin él el JPEG sale irrealmente pequeño
    const n = x.getImageData(0, 0, 4032, 3024), d = n.data;
    for (let p = 0; p < d.length; p += 4) { const v = (Math.random() - 0.5) * 24; d[p] += v; d[p + 1] += v; d[p + 2] += v; }
    x.putImageData(n, 0, 0);
    // igual que camera.grab(): tope de 4032 px de lado largo, JPEG al 90 %
    const k = Math.min(1, 4032 / 4032), o = document.createElement('canvas'); o.width = Math.round(4032 * k); o.height = Math.round(3024 * k);
    o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); c.width = c.height = 0;
    return new Promise((r) => o.toBlob((b) => { o.width = o.height = 0; r(b); }, 'image/jpeg', 0.92));
  };
  const film = getFilm('filamento');
  let reel = R.loadReel({ filmId: film.id, frames: N, delayMs: 0, stamp: true }, Date.now());
  const t0 = performance.now(), h0 = heap(), u0 = await est();
  await S.saveReel(reel);
  let peak = h0, orig = 0;
  for (let i = 0; i < N; i++) {
    const blob = await scene(i); orig += blob.size; reel = R.shoot(reel, Date.now() + i);
    await S.saveShot(reel, { id: `${reel.id}:${i}`, reelId: reel.id, index: i, takenAt: Date.now(), filmId: film.id, seed: R.frameSeed(reel, i), blob });
    peak = Math.max(peak, heap());
  }
  const tStore = performance.now() - t0, u1 = await est();
  const peakStore = peak; peak = heap();
  const times = []; let dev = 0;
  for (let i = 0; i < N; i++) {
    const p = await S.getPhoto(reel.id, i), t = performance.now();
    p.developed = await develop(p.blob, film, p.seed, { stamp: true, date: p.takenAt }); dev += p.developed.size;
    await S.savePhoto(p); times.push(performance.now() - t); peak = Math.max(peak, heap());
  }
  const sz = await S.reelSize(reel.id), u2 = await est();
  await S.removeReel(reel.id);
  const mb = (n) => +(n / 1048576).toFixed(1);
  return { frames: N, storeSeconds: +(tStore / 1000).toFixed(1), developSecondsTotal: +(times.reduce((a, b) => a + b) / 1000).toFixed(1), developMsPerFrame: Math.round(times.reduce((a, b) => a + b) / N), slowestMs: Math.round(Math.max(...times)),
    originalsMB: mb(sz.orig), developedMB: mb(sz.dev), totalMB: mb(sz.orig + sz.dev), avgOriginalMB: mb(orig / N), avgDevelopedMB: mb(dev / N),
    heapStartMB: mb(h0), heapPeakGenerarMB: mb(peakStore), heapPeakRevelarMB: mb(peak), heapEndMB: mb(performance.memory?.usedJSHeapSize ?? 0), storageUsageDeltaMB: mb(u2 - u0), storageAfterStoringMB: mb(u1 - u0), heapExposed: !!performance.memory };
}, N);
console.log(JSON.stringify(out, null, 1));
await browser.close();
