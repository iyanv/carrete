// La pantalla de configuración debe caber sin scroll (botón "Cargar carrete" visible)
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome' });
for (const [w, h] of [[390, 844], [393, 700], [390, 664], [375, 553]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
  await p.goto('http://localhost:4173/'); await p.waitForSelector('.slide'); await p.waitForTimeout(500);
  await p.click('.info .glass-cta'); await p.waitForSelector('.seg'); await p.waitForTimeout(300);
  const r = await p.evaluate(() => { const s = document.querySelector('.screen'); return { btnBottom: Math.round(document.querySelector('.btn.big').getBoundingClientRect().bottom), scrollH: s.scrollHeight, clientH: s.clientHeight }; });
  console.log(w + 'x' + h, JSON.stringify(r), r.scrollH <= r.clientH + 1 ? 'CABE' : 'SCROLL (botón fijo abajo)');
  if (h === 700) await p.screenshot({ path: 'shots/2b-configuracion-corta.png' });
}
await b.close();
