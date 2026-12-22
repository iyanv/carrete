import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome' });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto('http://localhost:4173/'); await p.waitForSelector('.slide'); await p.waitForTimeout(600);
const name = () => p.textContent('.info h2');
console.log('inicio', await name());
await p.screenshot({ path: 'D:/App analogica/shots/1-estanteria.png' });
for (let i = 0; i < 9; i++) {
  await p.evaluate(() => { const t = document.querySelector('.carousel'); const s = document.querySelector('.slide'); t.scrollBy({ left: t.querySelectorAll('.slide')[1].offsetLeft - s.offsetLeft, behavior: 'instant' }); });
  await p.waitForTimeout(450);
  console.log(i + 1, await name(), await p.evaluate(() => Math.round(document.querySelector('.carousel').scrollLeft)));
}
await p.click('.glass-cta'); await p.waitForSelector('.seg'); console.log('config OK', await p.textContent('h1, .canister b, .artbig').catch(() => ''));
await b.close();
