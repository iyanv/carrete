// Revela una imagen sintética con cada película dada, en la página de desarrollo, y escribe el error si falla.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome' });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('[consola]', m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto('http://localhost:5173/'); await p.waitForSelector('.slide');
console.log(await p.evaluate(async (ids) => {
  const { develop } = await import('/src/develop.ts'); const { getFilm } = await import('/src/films.ts');
  const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#7a8'; x.fillRect(0, 0, 800, 600);
  const src = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95)); const out = [];
  for (const id of ids) { try { const t = performance.now(); const o = await develop(src, getFilm(id), 5, { stamp: false, date: 0 }); out.push(id + ' ok ' + o.size + 'B ' + Math.round(performance.now() - t) + 'ms'); } catch (e) { out.push(id + ' ERROR ' + e.message); } }
  return out.join('\n');
}, process.argv.slice(2)));
await b.close();
