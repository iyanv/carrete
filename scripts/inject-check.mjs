// Simula una extensión que envuelve Element.prototype.append y lee args[0].nodeName (la causa hallada en el iPhone).
import { webkit, devices } from 'playwright-core';
const b = await webkit.launch(); const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
await p.addInitScript(() => {
  for (const k of ['append', 'prepend', 'appendChild', 'replaceChildren']) {
    const orig = Element.prototype[k] ?? Node.prototype[k];
    const wrap = new Proxy(orig, { apply(t, self, args) { args[0].nodeName.toLowerCase(); return Reflect.apply(t, self, args); } });
    (Element.prototype[k] ? Element.prototype : Node.prototype)[k] = wrap;
  }
});
p.on('pageerror', (e) => console.log('pageerror:', e.message));
await p.goto(process.argv[2] ?? 'http://localhost:4173/'); await p.waitForTimeout(2500);
console.log('h1 visible:', await p.evaluate(() => !!document.querySelector('h1')), '| estantería:', await p.evaluate(() => document.querySelectorAll('.slide').length), 'cajas');
await b.close();
