// Mide el disparo: latencia hasta que cambia el contador, y bloqueos del hilo principal (long tasks + saltos de fotograma).
// Uso: `npm run preview` (4173) y `node scripts/shutter-perf.mjs [disparos]`. Cámara falsa de Chrome: sirve para comparar antes/después, no como cifra absoluta de iPhone.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const N = +(process.argv[2] ?? 6);
const b = await chromium.launch({ executablePath: exePath, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'] });
const p = await ctx.newPage();
await p.goto('http://localhost:4173/'); await p.waitForSelector('.slide');
await p.click('.info .glass-cta'); await p.waitForSelector('.seg'); await p.click('.btn.big');
await p.waitForSelector('.cam'); await p.click('.gate .btn'); await p.waitForSelector('.gate', { state: 'hidden' }); await p.waitForTimeout(1500);
const res = [];
for (let i = 0; i < N; i++) {
  res.push(await p.evaluate((process_idle) => new Promise((done) => {
    const n = document.querySelector('.lcd-n'), before = n.textContent, t0 = performance.now();
    const tasks = []; const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => tasks.push(e.duration))); po.observe({ entryTypes: ['longtask'] });
    let last = t0, worst = 0, changed = null;
    const frame = (t) => { worst = Math.max(worst, t - last); last = t; if (changed === null && n.textContent !== before) changed = t - t0; if (t - t0 < 1200) requestAnimationFrame(frame); else { po.disconnect(); done({ toCounterMs: Math.round(changed ?? -1), worstFrameGapMs: Math.round(worst), longTasks: tasks.map(Math.round) }); } };
    requestAnimationFrame(frame);
    if (!process_idle) document.querySelector('.shutter').click();
  }), !!process.env.IDLE));
  await p.waitForTimeout(400);
}
console.table(res.map((r) => ({ 'clic→contador (ms)': r.toCounterMs, 'peor hueco entre frames (ms)': r.worstFrameGapMs, 'long tasks (ms)': r.longTasks.join(',') || '—' })));
const avg = (k) => Math.round(res.reduce((a, r) => a + r[k], 0) / res.length);
console.log('media clic→contador:', avg('toCounterMs'), 'ms | media peor hueco:', avg('worstFrameGapMs'), 'ms');
await b.close();
