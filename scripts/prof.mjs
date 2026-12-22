// Perfil de CPU (Chrome DevTools Profiler) de un tramo: abrir cámara con cámara falsa y revelar un carrete sembrado. Funciones con más tiempo propio.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { seed } from './_seed.mjs';
const exePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const what = process.argv[2] ?? 'camara';
const b = await chromium.launch({ executablePath: exePath, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'] });
const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
await p.goto('http://localhost:4173/'); await p.waitForSelector('.slide'); await p.waitForTimeout(800);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
const top = async () => {
  const { profile } = await cdp.send('Profiler.stop'); const dt = profile.timeDeltas, self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + dt[i] / 1000));
  const agg = new Map(); for (const [id, ms] of self) { const f = byId.get(id).callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`; agg.set(k, (agg.get(k) ?? 0) + ms); }
  console.log([...agg].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${v.toFixed(0).padStart(5)} ms  ${k}`).join('\n'));
};
if (what === 'camara') {
  await p.click('.info .glass-cta'); await p.waitForSelector('.btn.big'); await p.click('.btn.big'); await p.waitForSelector('.cam');
  await cdp.send('Profiler.start'); await p.click('.gate .btn'); await p.waitForSelector('.gate', { state: 'hidden', timeout: 10000 }); await p.waitForTimeout(1900); await top();
  await cdp.send('Profiler.start'); await p.tap('.shutter'); await p.waitForTimeout(1200); console.log('-- disparo'); await top();
}
if (what === 'revelar') {
  await seed(p); await p.reload(); await p.waitForSelector('.slip'); await p.waitForTimeout(500);
  await p.click('.slip.ready'); await p.waitForSelector('.btn.safe:not([hidden])');
  await cdp.send('Profiler.start'); await p.click('.btn.safe'); await p.waitForSelector('.tray img.emerge', { timeout: 60000 }); await p.click('.develop .lnk:not(.back)');
  await p.waitForSelector('.reel .ph', { timeout: 120000 }); await p.waitForTimeout(500); await top();
}
await b.close();
