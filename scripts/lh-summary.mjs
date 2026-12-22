import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), a = r.audits;
console.log('Puntuación rendimiento:', r.categories.performance.score * 100);
for (const k of ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index', 'interactive', 'bootup-time', 'unused-javascript', 'total-byte-weight', 'dom-size']) console.log(k.padEnd(28), a[k]?.displayValue ?? '-');
console.log('hilo principal:', a['mainthread-work-breakdown'].details.items.map((i) => `${i.groupLabel} ${Math.round(i.duration)}ms`).join(' · '));
