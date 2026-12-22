// La estantería (con carretes en la mesa de trabajo) debe caber en una pantalla: sin scroll para llegar al botón
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome' });
for (const [w, h] of [[390, 844], [390, 664], [375, 553], [320, 568]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
  await p.goto('http://localhost:4173/'); await p.waitForSelector('.slide'); await p.waitForTimeout(500);
  const r = await p.evaluate(() => { const g = (s) => document.querySelector(s).getBoundingClientRect(); return { btnBottom: Math.round(g('.info .glass-cta').bottom), dockBottom: Math.round(g('.dock').bottom), hero: Math.round(g('.hero').height), carH: Math.round(g('.carousel').height), vh: innerHeight }; });
  console.log(w + 'x' + h, JSON.stringify(r), r.dockBottom <= h && r.btnBottom <= h ? 'CABE' : 'NO CABE');
  if (h === 664) await p.screenshot({ path: 'shots/1d-estanteria-pantalla-corta.png' });
}
await b.close();
