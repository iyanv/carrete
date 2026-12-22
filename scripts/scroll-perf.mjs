// FPS al recorrer la estantería con distintas piezas de cristal (backdrop-filter) desactivadas. Uso: node scripts/scroll-perf.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p));
const variants = { todo: '', 'sin-cristal': '*{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}', 'sin-chips': '.chip{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}', 'sin-buscador': '.search{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}', 'sin-info-dock': '.glass-cta,.dots,.pill,.lnk.glass,.star{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' };
const b = await chromium.launch({ executablePath: exePath, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [name, css] of Object.entries(variants)) {
  const res = [];
  for (let k = 0; k < 3; k++) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.goto(process.env.URL ?? 'http://localhost:4173/'); await p.waitForSelector('.slide'); await p.waitForTimeout(800);
    if (css) await p.addStyleTag({ content: css });
    const r = await p.evaluate(async () => {
      const c = document.querySelector('.carousel'), t = []; let last = performance.now(), on = true;
      const f = (n) => { if (on) { t.push(n - last); last = n; requestAnimationFrame(f); } }; requestAnimationFrame(f);
      for (let i = 0; i < 8; i++) { c.scrollBy({ left: c.clientWidth * 0.3, behavior: 'smooth' }); await new Promise((r) => setTimeout(r, 450)); }
      on = false; const a = t.slice(1), s = [...a].sort((x, y) => x - y);
      return { fps: a.length / (a.reduce((x, y) => x + y, 0) / 1000), p95: s[Math.floor(s.length * 0.95)] };
    });
    res.push(r); await ctx.close();
  }
  const m = (k) => (res.reduce((s, r) => s + r[k], 0) / res.length).toFixed(1);
  console.log(name.padEnd(14), 'fps', m('fps'), 'p95ms', m('p95'));
}
await b.close();
