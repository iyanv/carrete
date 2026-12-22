// Comprueba el aviso de actualización del service worker contra `vite preview` (4173): carga, recompila, y espera el aviso.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const exePath = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exePath });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.goto('http://localhost:4173/'); await page.waitForSelector('.slide');
await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(1500);
const v1 = fs.readFileSync('dist/sw.js', 'utf8').match(/carrete-([^']+)'/)[1];
await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('carrete'); q.onsuccess = () => { const t = q.result.transaction('reels', 'readwrite'); t.objectStore('reels').put({ id: 'persist-check', filmId: 'solana', frames: 12, delayMs: 0, stamp: false, seed: 1, shot: 3, loadedAt: Date.now() }); t.oncomplete = res; }; }));
await new Promise((r) => setTimeout(r, 1100)); // el id de build tiene resolución de segundos
execSync('npm run build', { stdio: 'ignore' });
const v2 = fs.readFileSync('dist/sw.js', 'utf8').match(/carrete-([^']+)'/)[1];
console.log('build antes/después:', v1, v2, v1 !== v2 ? '(distintos)' : '(IGUALES: mal)');
await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
await page.waitForSelector('.updatebar', { timeout: 15000 });
console.log('aviso de versión nueva: visible');
await Promise.all([page.waitForNavigation(), page.click('.updatebar button')]);
await page.waitForSelector('.slide');
console.log('tras recargar, carrete conservado:', await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('carrete'); q.onsuccess = () => { const g = q.result.transaction('reels').objectStore('reels').get('persist-check'); g.onsuccess = () => res(!!g.result); }; })));
console.log('versión activa en la página:', await page.evaluate(async () => (await caches.keys()).join(',')));
await browser.close();
