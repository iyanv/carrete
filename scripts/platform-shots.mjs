// Capturas de las instrucciones de instalación y del error de cámara simulando cada plataforma (user agent + cámara denegada).
import { chromium } from 'playwright-core';
const UAS = {
  'ios-safari': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  'ios-chrome': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1',
  'android-chrome': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.6312.99 Mobile Safari/537.36',
  'ios-instagram': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 Instagram 330.0.0.20.113 (iPhone14,5; iOS 17_4; es_ES)',
};
const b = await chromium.launch({ channel: 'chrome' });
for (const [name, ua] of Object.entries(UAS)) {
  const ctx = await b.newContext({ userAgent: ua, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log(name, '[pageerror]', e.message));
  await p.goto('http://localhost:4173/'); await p.waitForSelector('.slide'); await p.waitForTimeout(500);
  await p.click('.hint'); await p.waitForSelector('.sheet'); await p.waitForTimeout(300);
  await p.screenshot({ path: `shots/p-${name}-instalar.png` });
  await p.click('.sheet .btn >> text=Entendido'); await p.click('.info .glass-cta'); await p.waitForSelector('.btn.big'); await p.click('.btn.big'); await p.waitForSelector('.gate .btn');
  await p.click('.gate .btn'); await p.waitForTimeout(700);
  await p.screenshot({ path: `shots/p-${name}-camara.png` });
  console.log(name, '|', (await p.textContent('.gate-msg')).slice(0, 160)); await ctx.close();
}
await b.close();
