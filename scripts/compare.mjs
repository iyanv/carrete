// Verificación del revelado M-Film con imágenes sintéticas: hoja comparativa antes/después + métricas.
// Uso (con `vite --port 5173` en marcha): node scripts/compare.mjs   -> shots/comparativa-mfilm.png y shots/mfilm-metrics.json
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const b = await chromium.launch({ channel: 'chrome' });
const p = await (await b.newContext({ viewport: { width: 1500, height: 1200 }, deviceScaleFactor: 1 })).newPage();
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.log('[consola]', m.text().slice(0, 200)); });
await p.goto('http://localhost:5173/'); await p.waitForSelector('.slide');
const FILMS = ['solana', 'petalo', 'filamento', 'carbon', 'velvia50'];
const out = await p.evaluate(async (films) => {
  const M = await import('/src/mfilm.ts'), D = await import('/src/develop.ts'), F = await import('/src/films.ts');
  const W = 960, H = 720;
  const mk = (draw, w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h); return c; };
  const CC = ['#735244', '#c29682', '#627a9d', '#576c43', '#8580b1', '#67bdaa', '#d67e2c', '#505ba6', '#c15a63', '#5e3c6c', '#9dbc40', '#e0a32e', '#383d96', '#469449', '#af363c', '#e7c71f', '#bb5695', '#0885a1', '#f3f3f2', '#c8c8c8', '#a0a0a0', '#7a7a79', '#555555', '#343434'];
  const imgs = {
    'Carta de color': mk((x, w, h) => { x.fillStyle = '#222'; x.fillRect(0, 0, w, h); CC.forEach((c, i) => { x.fillStyle = c; x.fillRect(20 + (i % 6) * 154, 20 + Math.floor(i / 6) * 174, 140, 160); }); }),
    'Degradado de grises': mk((x, w, h) => { for (let i = 0; i < 256; i++) { x.fillStyle = `rgb(${i},${i},${i})`; x.fillRect((i * w) / 256, 0, w / 256 + 1, h * 0.6); } const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.fillRect(0, h * 0.6, w, h * 0.4); }),
    'Pieles': mk((x, w, h) => { x.fillStyle = '#9fb4c0'; x.fillRect(0, 0, w, h); ['#f4cfb0', '#d9a07a', '#a8714d', '#7a4a30'].forEach((c, i) => { const cx = 140 + i * 225, g = x.createRadialGradient(cx - 30, 300, 20, cx, 330, 120); g.addColorStop(0, c); g.addColorStop(1, '#00000055'); x.fillStyle = g; x.beginPath(); x.ellipse(cx, 330, 100, 135, 0, 0, 7); x.fill(); x.fillStyle = '#c0504d'; x.fillRect(cx - 40, 400, 80, 14); }); x.fillStyle = '#2d3a4a'; x.fillRect(0, 560, w, 160); }),
    'Cielo': mk((x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h * 0.7); g.addColorStop(0, '#1d4fa8'); g.addColorStop(0.7, '#9cc7ee'); g.addColorStop(1, '#e9f2f7'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { x.globalAlpha = 0.85; x.beginPath(); x.ellipse(120 + i * 95, 160 + (i % 3) * 70, 90, 34, 0, 0, 7); x.fill(); } x.globalAlpha = 1; x.fillStyle = '#3f7a3a'; x.fillRect(0, h * 0.7, w, h * 0.3); x.fillStyle = '#c9a65a'; x.fillRect(0, h * 0.7, w, 22); }),
    'Noche con luces': mk((x, w, h) => { x.fillStyle = '#05070c'; x.fillRect(0, 0, w, h); x.fillStyle = '#0d1018'; x.fillRect(0, 430, w, 290); for (let i = 0; i < 40; i++) { const px = 40 + ((i * 197) % 880), py = 80 + ((i * 89) % 560), r = 3 + (i % 4) * 3; const c = ['#fff3c0', '#ffd27a', '#ff5a4a', '#7ad0ff', '#fff'][i % 5]; x.fillStyle = c; x.shadowColor = c; x.shadowBlur = 14; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); } x.shadowBlur = 0; x.fillStyle = '#ff2a6d'; x.fillRect(520, 130, 280, 36); x.fillStyle = '#2affd2'; x.fillRect(150, 230, 200, 24); x.fillStyle = '#ffffff'; x.beginPath(); x.arc(800, 90, 26, 0, 7); x.fill(); }),
    'Escena en B/N': mk((x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#d8d8d8'); g.addColorStop(1, '#303030'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 14; i++) { x.fillStyle = `hsl(${i * 25},35%,${20 + (i * 37) % 50}%)`; x.fillRect(20 + i * 66, 300 + (i % 4) * 30, 56, 280 - (i % 5) * 40); } x.fillStyle = '#fff'; x.beginPath(); x.arc(800, 120, 50, 0, 7); x.fill(); }),
  };
  const jpeg = (c) => new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  const toCanvas = async (blob) => { const bmp = await createImageBitmap(blob); const c = mk((x) => x.drawImage(bmp, 0, 0), bmp.width, bmp.height); bmp.close(); return c; };
  const names = Object.keys(imgs), TW = 240, TH = 180, LBL = 120, TOP = 28;
  const sheet = mk((x, w, h) => { x.fillStyle = '#16110d'; x.fillRect(0, 0, w, h); }, LBL + names.length * (TW + 4), TOP + (films.length + 1) * (TH + 4));
  const sx = sheet.getContext('2d'); sx.font = '600 15px sans-serif'; sx.fillStyle = '#e8a93a';
  names.forEach((n, i) => sx.fillText(n, LBL + i * (TW + 4) + 4, 19));
  const blobs = {}; for (const n of names) blobs[n] = await jpeg(imgs[n]);
  const rows = [['Antes', null], ...films.map((id) => [F.getFilm(id).name, F.getFilm(id)])];
  const metrics = { tiempos: {}, gris: {}, bandas: {}, negros: {}, paridad: {}, tetraedrica: {} };
  for (let r = 0; r < rows.length; r++) {
    const [label, film] = rows[r]; sx.fillStyle = '#f1e6c8'; sx.fillText(label, 8, TOP + r * (TH + 4) + 24);
    for (let i = 0; i < names.length; i++) {
      const src = blobs[names[i]];
      const t0 = performance.now(); const dev = film ? await D.develop(src, film, 1234, { stamp: false, date: 0 }) : src; const dt = performance.now() - t0;
      if (film && i === 0) (metrics.tiempos[film.name] ??= {}).primeraMs = Math.round(dt);
      const c = await toCanvas(dev); sx.drawImage(c, LBL + i * (TW + 4), TOP + r * (TH + 4), TW, TH);
      if (film) {
        const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
        if (names[i] === 'Noche con luces') { let z = 0, n = 0; for (let k = 0; k < d.length; k += 4) { n++; if (d[k] + d[k + 1] + d[k + 2] === 0) z++; } metrics.negros[film.name] = { pxNegroPuro: +(z / n * 100).toFixed(2) + ' %' }; }
        if (names[i] === 'Degradado de grises') {
          const row = x.getImageData(0, Math.round(c.height * 0.3), c.width, 1).data, col = (px) => [row[px * 4], row[px * 4 + 1], row[px * 4 + 2]];
          const lvl = (v) => col(Math.round((v / 255) * (c.width - 1)));
          metrics.gris[film.name] = { negro0: lvl(0), gris64: lvl(64), gris128: lvl(128), gris192: lvl(192), blanco255: lvl(255) };
        }
      }
    }
  }
  // bandas y paridad con la referencia CPU, sin grano (look.grain = 0) para ver sólo la tabla
  for (const id of films) {
    const f = F.getFilm(id), lut = await M.loadLut(f.key), look = { ...f.look, grain: 0 };
    const fr = { w: 1024, h: 64, gain: 1.2, look, lut, glow: null, seed: 1, ev: 0 };
    const o = [0, 0, 0]; let worst = 0, flat = 0, prev = null, run = 0, maxRun = 0;
    for (let x = 0; x < 1024; x++) { // cielo: 1024 px de azul profundo a azul pálido
      const t = x / 1023, px = new Uint8ClampedArray([30 + 120 * t, 60 + 140 * t, 120 + 135 * t, 255]);
      M.developPixel(px, 0, x, 32, fr, o); const v = o.map(Math.round);
      if (prev) { const st = Math.max(...v.map((a, c) => Math.abs(a - prev[c]))); worst = Math.max(worst, st); if (st === 0) { run++; maxRun = Math.max(maxRun, run); } else run = 0; }
      prev = v;
    }
    metrics.bandas[f.name] = { saltoMaximoEntreVecinos: worst, tramoPlanoMasLargoPx: maxRun + 1 };
    // trilineal frente a tetraédrica sobre la carta de color y las pieles
    let md = 0, sum = 0, n = 0;
    for (const nm of ['Carta de color', 'Pieles', 'Cielo', 'Noche con luces']) {
      const cv = imgs[nm], d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, a = [0, 0, 0], bb = [0, 0, 0];
      const f1 = { ...fr, w: cv.width, h: cv.height }, f2 = { ...f1, tet: true };
      for (let k = 0; k < d.length; k += 4 * 7) { const px = (k / 4) % cv.width, py = Math.floor(k / 4 / cv.width); M.developPixel(d, k, px, py, f1, a); M.developPixel(d, k, px, py, f2, bb); const e = Math.max(Math.abs(a[0] - bb[0]), Math.abs(a[1] - bb[1]), Math.abs(a[2] - bb[2])); md = Math.max(md, e); sum += e; n++; }
    }
    metrics.tetraedrica[f.name] = { diferenciaMedia: +(sum / n).toFixed(3), diferenciaMaxima: +md.toFixed(1) };
  }
  // paridad GL / CPU (mismo grano, misma tabla) sobre 'Pieles'
  for (const id of ['solana', 'carbon']) {
    const f = F.getFilm(id), src = blobs['Pieles'];
    const gl = await toCanvas(await D.develop(src, f, 77, { stamp: false, date: 0 })), cp = await toCanvas(await D.develop(src, f, 77, { stamp: false, date: 0, forceCPU: true }));
    const a = gl.getContext('2d').getImageData(0, 0, gl.width, gl.height).data, c2 = cp.getContext('2d').getImageData(0, 0, cp.width, cp.height).data; let s = 0, mx = 0;
    for (let k = 0; k < a.length; k++) { if (k % 4 === 3) continue; const e = Math.abs(a[k] - c2[k]); s += e; mx = Math.max(mx, e); }
    metrics.paridad[f.name] = { diferenciaMedia: +(s / (a.length * 0.75)).toFixed(3), maxima: mx };
  }
  // tiempos con foto de 12 MP (4032x3024) y un carrete de 12 fotogramas seguidos
  const big = mk((x, w, h) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2a6'); g.addColorStop(1, '#a62'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(w / 3, h / 3, w / 4, h / 5); }, 4032, 3024);
  const bigBlob = await jpeg(big);
  for (const id of ['solana', 'carbon']) {
    const f = F.getFilm(id); await M.loadLut(f.key);
    const ts = []; for (let k = 0; k < 3; k++) { const t = performance.now(); await D.develop(bigBlob, f, k, { stamp: false, date: 0 }); ts.push(Math.round(performance.now() - t)); }
    const t = performance.now(); for (let k = 0; k < 12; k++) await D.develop(bigBlob, f, k + 10, { stamp: true, date: Date.now() }); metrics.tiempos[f.name + ' 12MP'] = { porFotogramaMs: ts, doceSeguidosMs: Math.round(performance.now() - t) };
  }
  return { metrics, sheet: sheet.toDataURL('image/png') };
}, FILMS);
writeFileSync('shots/comparativa-mfilm.png', Buffer.from(out.sheet.split(',')[1], 'base64'));
writeFileSync('shots/mfilm-metrics.json', JSON.stringify(out.metrics, null, 1));
console.log(JSON.stringify(out.metrics, null, 1));
await b.close();
