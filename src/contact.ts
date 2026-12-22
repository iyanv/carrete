// Hoja de contactos: tiras de negativo con las fotos reveladas. Decodifica de una en una.
import type { Film } from './films';
import type { Reel } from './reel';

const fmt = (t: number) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

export async function contactSheet(
  reel: Reel, film: Film, count: number,
  get: (i: number) => Promise<{ blob: Blob; takenAt: number } | undefined>,
): Promise<Blob> {
  await Promise.all(['700 40px "Barlow Condensed"', 'bold 40px "Courier Prime"', '40px "Courier Prime"'].map((f) => document.fonts.load(f).catch(() => {})));
  const cols = count <= 12 ? 4 : 6, rows = Math.ceil(count / cols);
  // 2400 px de ancho: en un visor de móvil el número de 76 px queda en ~12 px
  const W = 2400, M = 70, cell = (W - 2 * M) / cols, fh = cell * 0.78, strip = 62 + fh + 110, HEAD = 250;
  const H = HEAD + rows * (strip + 26) + M;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#ece3cd'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#1b1510'; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  c.font = '700 130px "Barlow Condensed", "Arial Narrow", sans-serif';
  c.fillText(`${film.name.toUpperCase()}`, M, 140);
  c.font = '48px "Courier Prime", "Courier New", monospace';
  const first = await get(0), last = count > 1 ? await get(count - 1) : first;
  const d0 = first?.takenAt ?? reel.loadedAt, d1 = last?.takenAt ?? d0;
  c.fillText(`${count} fotogramas  ·  ${fmt(d0)}${fmt(d1) !== fmt(d0) ? ' – ' + fmt(d1) : ''}  ·  revelado ${fmt(reel.developedAt ?? Date.now())}`, M, 215);
  for (let r = 0; r < rows; r++) {
    const y = HEAD + r * (strip + 26);
    c.fillStyle = '#14100c'; c.fillRect(M / 2, y, W - M, strip);
    c.fillStyle = '#ece3cd';
    for (let x = M / 2 + 18; x < W - M / 2 - 18; x += 40) { c.fillRect(x, y + 16, 18, 24); c.fillRect(x, y + strip - 40, 18, 24); }
    for (let k = 0; k < cols; k++) {
      const i = r * cols + k;
      if (i >= count) break;
      const p = await get(i);
      const bx = M + k * cell + 8, bw = cell - 16, by = y + 52;
      if (p) {
        const bmp = await createImageBitmap(p.blob, { resizeWidth: Math.ceil(bw), resizeQuality: 'medium' }), s = Math.min(bw / bmp.width, fh / bmp.height);
        c.drawImage(bmp, bx + (bw - bmp.width * s) / 2, by + (fh - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
        bmp.close();
      }
      c.fillStyle = '#e8a93a'; c.font = 'bold 76px "Courier Prime", "Courier New", monospace'; c.textAlign = 'left';
      c.fillText(String(i + 1), bx, y + strip - 22);
    }
  }
  const out = await new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/jpeg', 0.9));
  cv.width = cv.height = 0;
  return out;
}
