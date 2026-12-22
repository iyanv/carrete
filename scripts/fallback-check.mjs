// Si falta una imagen, esa película vuelve al cuadro de color y el resto sigue con su arte.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const exePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const b = await chromium.launch({ executablePath: exePath });
const p = await (await b.newContext({ viewport: { width: 390, height: 1500 }, deviceScaleFactor: 2 })).newPage();
await p.route('**/films/tx-400.webp', (r) => r.abort());
await p.route('**/films/gold-200.webp', (r) => r.fulfill({ status: 200, contentType: 'image/webp', body: 'no es una imagen' }));
await p.goto('http://localhost:4173/'); await p.waitForSelector('.slide'); await p.waitForTimeout(800);
console.log('cajas con arte:', await p.locator('.slide .art img').count(), '| cajas de reserva (color):', await p.locator('.slide .livery').count());
await p.screenshot({ path: 'shots/1c-estanteria-reserva.png' });
await b.close();
