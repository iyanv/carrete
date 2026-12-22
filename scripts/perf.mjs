// Línea base de rendimiento: carga fría (peso, FCP/LCP/CLS, tareas largas) y flujo completo con CPU x4 y red limitada.
// Mide fotogramas (rAF) y tareas largas en cada animación. Uso: `npm run preview` y `node scripts/perf.mjs [etiqueta]`.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const tag = process.argv[2] ?? 'perf', URL0 = 'http://localhost:4173/', CPU = 4;
const b = await chromium.launch({ executablePath: exePath, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'] });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 70, downloadThroughput: (6 * 1024 * 1024) / 8, uploadThroughput: (2 * 1024 * 1024) / 8 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
const out = { tag, cpu: CPU, cold: {}, anim: {} };

// ---- carga fría
const bytes = { js: 0, css: 0, font: 0, img: 0, html: 0, other: 0, n: 0 }, reqs = [];
cdp.on('Network.loadingFinished', (e) => { reqs.push(e); });
const types = new Map();
cdp.on('Network.responseReceived', (e) => types.set(e.requestId, [e.type, e.response.url]));
await p.addInitScript(() => {
  window.__lt = []; window.__cls = 0; window.__lcp = 0;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__cls += e.value; })).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__lcp = e.startTime))).observe({ type: 'largest-contentful-paint', buffered: true });
});
await p.addInitScript(() => {
  window.__rec = (name) => { const r = { name, t: [], lt0: window.__lt.length }; let last = performance.now(), on = true; const f = (t) => { if (!on) return; r.t.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); r.stop = () => { on = false; }; window.__cur = r; };
  window.__end = () => { const r = window.__cur; r.stop(); const t = r.t.slice(1), s = [...t].sort((a, b) => a - b); const sum = t.reduce((a, b) => a + b, 0);
    return { frames: t.length, fps: +((t.length / sum) * 1000).toFixed(1), p95ms: +(s[Math.floor(s.length * 0.95)] ?? 0).toFixed(1), maxMs: +(s[s.length - 1] ?? 0).toFixed(1), over33: t.filter((x) => x > 33.4).length, longTasks: window.__lt.slice(r.lt0).map((x) => x[1]) }; };
});
const t0 = Date.now();
await p.goto(URL0); await p.waitForSelector('.slide'); const tSlide = Date.now() - t0;
await p.waitForTimeout(2500);
for (const r of reqs) { const [t, u] = types.get(r.requestId) ?? ['Other', '']; const k = t === 'Script' ? 'js' : t === 'Stylesheet' ? 'css' : t === 'Font' ? 'font' : t === 'Image' ? 'img' : t === 'Document' ? 'html' : 'other'; bytes[k] += r.encodedDataLength; bytes.n++; }
const nav = await p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0], f = performance.getEntriesByName('first-contentful-paint')[0]; return { fcp: Math.round(f?.startTime ?? 0), lcp: Math.round(window.__lcp), cls: +window.__cls.toFixed(4), dcl: Math.round(n.domContentLoadedEventEnd), lt: window.__lt, imgs: performance.getEntriesByType('resource').filter((e) => e.initiatorType === 'img' || /webp/.test(e.name)).length }; });
const tbt = nav.lt.reduce((s, [, d]) => s + Math.max(0, d - 50), 0);
out.cold = { tSlideVisibleMs: tSlide, fcp: nav.fcp, lcp: nav.lcp, cls: nav.cls, tbtMs: tbt, longTasks: nav.lt.length, transferKB: Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, k === 'n' ? v : Math.round(v / 1024)])) };

const rec = async (name, act, ms = 1500) => { console.log('>', name); await p.evaluate((n) => window.__rec(n), name); await act(); await p.waitForTimeout(ms); out.anim[name] = await p.evaluate(() => window.__end()); };

// ---- sembrar carretes
await p.evaluate(async () => {
  const scene = (seed) => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d'); const hue = (seed * 37) % 360; const g = x.createLinearGradient(0, 0, 0, 1200); g.addColorStop(0, `hsl(${hue},40%,25%)`); g.addColorStop(.6, `hsl(${(hue + 30) % 360},70%,60%)`); g.addColorStop(1, '#222'); x.fillStyle = g; x.fillRect(0, 0, 1600, 1200); x.fillStyle = '#0d0d12'; for (let i = 0; i < 9; i++) x.fillRect(i * 180, 1200 - (300 + ((i * 97 + seed * 41) % 400)), 140, 700); return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); };
  const db = await new Promise((res) => { const q = indexedDB.open('carrete'); q.onsuccess = () => res(q.result); });
  const put = (s, v) => new Promise((res) => { const t = db.transaction(s, 'readwrite'); t.objectStore(s).put(v); t.oncomplete = res; });
  const now = Date.now();
  const mk = async (id, filmId, frames, ready) => { await put('reels', { id, filmId, frames, delayMs: 3600000, stamp: filmId === 'solana', seed: 12345 + frames, shot: frames, loadedAt: now - 9e6, finishedAt: now - 8e6, readyAt: ready }); for (let i = 0; i < frames; i++) await put('photos', { id: `${id}:${i}`, reelId: id, index: i, takenAt: now - 8e6 - i * 60000, filmId, seed: (i + 1) * 7919 + frames, blob: await scene(i) }); };
  await mk('rlisto', 'filamento', 12, now - 1000);
  await mk('respera', 'solana', 12, now + 3 * 3600000 + 125000);
});
await p.reload(); await p.waitForSelector('.slip'); await p.waitForTimeout(1200);
if (process.env.NOBLUR) await p.addStyleTag({ content: '*{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' });

// ---- estantería: recorrer
await rec('estanteria-scroll', async () => { await p.evaluate(async () => { const c = document.querySelector('.carousel') ?? document.querySelector('.slide').parentElement; for (let i = 0; i < 6; i++) { c.scrollBy({ left: c.clientWidth * 0.3, behavior: 'smooth' }); await new Promise((r) => setTimeout(r, 450)); } }); }, 500);
await rec('estanteria-cambio-pestana', async () => { await p.click('.chip >> nth=2'); await p.waitForTimeout(400); await p.click('.chip >> nth=3'); }, 900);
await p.click('.chip >> nth=1'); await p.waitForTimeout(400);
await rec('entrar-config', async () => { await p.click('.info .glass-cta'); await p.waitForSelector('.btn.big'); }, 900);
await rec('abrir-camara', async () => { await p.click('.btn.big'); await p.waitForSelector('.cam'); await p.click('.gate .btn'); await p.waitForSelector('.gate', { state: 'hidden', timeout: 10000 }); }, 1500);
await rec('obturador-x3', async () => { for (let i = 0; i < 3; i++) { await p.tap('.shutter'); await p.waitForTimeout(700); } }, 800);
await p.click('.plate .lnk'); await p.waitForSelector('.slip'); await p.waitForTimeout(500);
await rec('lab-sobre', async () => { await p.click('.slip.waiting'); await p.waitForSelector('.envelope'); }, 1200);
await p.click('.lnk.back'); await p.click('.slip.ready'); await p.waitForSelector('.btn.safe:not([hidden])');
const tDev = Date.now();
await p.evaluate((n) => window.__rec(n), 'revelado');
await p.click('.btn.safe'); await p.waitForSelector('.tray img.emerge', { timeout: 60000 }); const firstFrameMs = Date.now() - tDev;
await p.click('.develop .lnk:not(.back)');
await p.waitForSelector('.reel .ph', { timeout: 120000 });
await p.waitForFunction(() => document.querySelectorAll('.ph').length === 12, null, { timeout: 60000 });
out.anim['revelado+carrete'] = await p.evaluate(() => window.__end());
out.develop12 = { primerFotogramaVisibleMs: firstFrameMs, totalMs: Date.now() - tDev };
await rec('hoja-contactos', async () => { await p.click('.reel .btn'); await p.waitForSelector('.viewer img', { timeout: 60000 }); }, 600);
out.heap = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
fs.mkdirSync('shots', { recursive: true }); fs.writeFileSync(`shots/${tag}.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
await b.close();
