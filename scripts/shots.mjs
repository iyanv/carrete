// Capturas en viewport iPhone (Chrome/Edge con cámara falsa) + comprobación de determinismo del revelado.
// Uso: servir `npm run preview` (4173) y `npm run dev` (5173); luego `npm run shots`.
import { chromium } from 'playwright-core';
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => { try { return require('fs').existsSync(p); } catch { return false; } });
import fs from 'node:fs';
const exePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const PREV = 'http://localhost:4173/', DEV = 'http://localhost:5173/';
const browser = await chromium.launch({ executablePath: exePath, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'] });
const page = await ctx.newPage();
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('[console]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const shot = (n) => page.screenshot({ path: `shots/${n}.png` });

await page.goto(PREV); await page.waitForSelector('.slide');
await shot('1-estanteria');
await page.setViewportSize({ width: 390, height: 1500 }); await page.waitForTimeout(300); await shot('1b-estanteria-completa');
console.log('imágenes de la estantería cargadas:', await page.evaluate(() => [...document.querySelectorAll('.slide img')].filter((i) => i.complete && i.naturalWidth > 0).length), 'de', await page.locator('.slide').count());
await page.setViewportSize({ width: 390, height: 844 });
await page.click('.info .glass-cta'); await page.waitForSelector('.artbig, .canister');
await page.click('.seg >> nth=0 >> button >> nth=0'); // 12 fotogramas
await shot('2-configuracion');
await page.click('.btn.big'); await page.waitForSelector('.cam', { timeout: 8000 });
await page.click('.gate .btn'); await page.waitForSelector('.gate', { state: 'hidden', timeout: 8000 });
await page.waitForTimeout(800);
await shot('3-camara');
for (let i = 0; i < 2; i++) { await page.tap('.shutter'); await page.waitForTimeout(900); }
const left = await page.textContent('.lcd-n');
console.log('contador tras 2 disparos (esperado 10):', left);
await page.click('.plate .lnk'); await page.waitForSelector('h1');
await page.locator('h1').dispatchEvent('pointerdown'); await page.waitForTimeout(1000);
await page.waitForSelector('.diag'); await shot('6-diagnostico'); console.log((await page.textContent('.diag')).replace(/User agent.*\n/, ''));
await page.click('.modal >> text=Cerrar');
// recarga a mitad de carrete: el estado debe seguir ahí
await page.reload(); await page.waitForSelector('.slip');
console.log('slip tras recargar:', (await page.textContent('.slip')).replace(/\s+/g, ' '));

// Sembrar carretes sintéticos directamente en IndexedDB
await page.evaluate(async () => {
  const scene = (seed) => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d');
    const hue = (seed * 37) % 360;
    const sky = x.createLinearGradient(0, 0, 0, 1200); sky.addColorStop(0, `hsl(${hue},40%,25%)`); sky.addColorStop(0.6, `hsl(${(hue + 30) % 360},70%,60%)`); sky.addColorStop(1, '#222');
    x.fillStyle = sky; x.fillRect(0, 0, 1600, 1200);
    x.fillStyle = '#fff6d8'; x.beginPath(); x.arc(400 + seed * 80, 450, 70, 0, 7); x.fill();
    x.fillStyle = '#0d0d12'; for (let i = 0; i < 9; i++) { const w = 120 + ((i * 53 + seed * 17) % 90), hh = 300 + ((i * 97 + seed * 41) % 400); x.fillRect(i * 180, 1200 - hh, w, hh); }
    for (let i = 0; i < 14; i++) { x.fillStyle = ['#ffd27a', '#ff5a3c', '#6fe3ff', '#fff'][i % 4]; x.fillRect(80 + i * 105, 820 + ((i * 61 + seed * 13) % 250), 22, 34); }
    x.fillStyle = '#3c8a54'; x.fillRect(0, 1100, 1600, 100);
    return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  };
  const open = () => new Promise((res) => { const q = indexedDB.open('carrete'); q.onsuccess = () => res(q.result); });
  const db = await open();
  const put = (store, v) => new Promise((res) => { const t = db.transaction(store, 'readwrite'); t.objectStore(store).put(v); t.oncomplete = res; });
  const now = Date.now();
  const mk = async (id, filmId, frames, ready) => {
    await put('reels', { id, filmId, frames, delayMs: 3600000, stamp: filmId === 'solana', seed: 12345 + frames, shot: frames, loadedAt: now - 9e6, finishedAt: now - 8e6, readyAt: ready });
    for (let i = 0; i < frames; i++) await put('photos', { id: `${id}:${i}`, reelId: id, index: i, takenAt: now - 8e6 - i * 60000, filmId, seed: (i + 1) * 7919 + frames, blob: await scene(i) });
  };
  await mk('rlisto', 'filamento', 12, now - 1000);
  await mk('respera', 'solana', 12, now + 3 * 3600000 + 125000);
});
await page.reload(); await page.waitForSelector('.slip');
await page.waitForTimeout(300);
await shot('4a-mesa-de-trabajo');
await page.click('.slip.waiting'); await page.waitForSelector('.envelope'); await page.waitForTimeout(900);
await shot('4b-laboratorio-espera');
await page.click('.lnk.back'); await page.click('.slip.ready'); await page.waitForSelector('.btn.safe:not([hidden])');
await shot('4c-laboratorio-listo');
await page.click('.btn.safe'); await page.waitForSelector('.tray img.emerge', { timeout: 20000 });
await page.waitForTimeout(1600);
await shot('5a-revelado');
await page.click('.develop .lnk:not(.back)');
await page.waitForSelector('.reel .ph', { timeout: 60000 });
await page.waitForFunction(() => document.querySelectorAll('.ph').length === 12 && !document.querySelector('.btn[disabled]'), null, { timeout: 30000 });
await shot('5b-carrete-revelado');
await page.click('.reel .btn'); await page.waitForSelector('.viewer img'); await page.waitForTimeout(800);
await shot('5c-hoja-de-contactos');
console.log('descarga:', await page.getAttribute('.viewer a[download]', 'download'));
await page.click('.viewer >> text=Cerrar');
await page.click('.ph >> nth=3'); await page.waitForSelector('.viewer img'); await page.waitForTimeout(500);
await shot('5d-fotograma');

// Determinismo y fallback CPU (servidor de desarrollo para poder importar módulos)
const p2 = await ctx.newPage();
p2.on('pageerror', (e) => console.log('[pageerror2]', e.message));
await p2.goto(DEV); await p2.waitForSelector('.slide');
const res = await p2.evaluate(async () => {
  const { develop, canWebGL2 } = await import('/src/develop.ts');
  const { FILMS } = await import('/src/films.ts');
  const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d');
  x.fillStyle = '#7a8'; x.fillRect(0, 0, 800, 600); x.fillStyle = '#fff'; x.fillRect(300, 200, 200, 100);
  const src = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
  const sum = async (b) => { const d = new Uint8Array(await b.arrayBuffer()); let h = 0; for (const v of d) h = (h * 31 + v) >>> 0; return h; };
  const out = { webgl2: canWebGL2(), films: {} };
  for (const f of FILMS.filter((x) => ['solana', 'filamento', 'carbon', 'velvia50', 'olvido'].includes(x.id))) {
    const a = await develop(src, f, 4242, { stamp: false, date: 0 }), b = await develop(src, f, 4242, { stamp: false, date: 0 }), o = await develop(src, f, 4243, { stamp: false, date: 0 });
    const t0 = performance.now(); const cpu = await develop(src, f, 4242, { stamp: false, date: 0, forceCPU: true });
    out.films[f.id] = { igual: (await sum(a)) === (await sum(b)), distintaSemilla: (await sum(a)) !== (await sum(o)), cpuBytes: cpu.size, cpuMs: Math.round(performance.now() - t0) };
  }
  return out;
});
console.log(JSON.stringify(res, null, 1));
await browser.close();
