// Libreas de carrete dibujadas en SVG a partir del color de acento y el nombre: cero peso de imagen y se ven nítidas a cualquier tamaño.
// Dibujo propio (cartucho + caja, mismo encuadre que los PNG de los 8 carretes originales); sin logotipos de fabricantes.
import type { Film } from './films';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const shade = (hex: string, t: number) => {
  const n = parseInt(hex.slice(1), 16), to = t < 0 ? 0 : 255, a = Math.abs(t);
  return '#' + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - a) + to * a).toString(16).padStart(2, '0')).join('');
};

/** Nombre (1 o 2 líneas) + ISO, centrado en la etiqueta [top, top + h]: una línea si cabe con letra de buen tamaño. */
function block(name: string, iso: number, cx: number, top: number, h: number, w: number, max: number, fill: string): string {
  const t = name.toUpperCase(), words = t.split(' ');
  const fit = (l: string[]) => Math.min(max, w / (Math.max(...l.map((x) => x.length)) * 0.5));
  let lines = [t];
  if (words.length > 1 && fit(lines) < max * 0.62) { const k = Math.ceil(words.length / 2); lines = [words.slice(0, k).join(' '), words.slice(k).join(' ')]; }
  const size = fit(lines), isoSize = Math.min(30, size * 0.55), gap = 8;
  const total = lines.length * size * 0.92 + gap + isoSize;
  let y = top + (h - total) / 2 + size * 0.8;
  let out = '';
  for (const l of lines) { out += `<text x="${cx}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${size.toFixed(1)}" font-weight="700" fill="${fill}" letter-spacing=".02em">${esc(l)}</text>`; y += size * 0.92; }
  return out + `<text x="${cx}" y="${(y + gap + isoSize * 0.2).toFixed(1)}" text-anchor="middle" font-size="${isoSize.toFixed(1)}" font-weight="600" fill="${fill}" opacity=".8">ISO ${iso}</text>`;
}

export function liverySVG(f: Film): string {
  const a = f.box.body, cream = f.box.label, ink = '#2b2118', dark = '#1d1b19'; // el texto va sobre la etiqueta crema: siempre oscuro
  return `<svg viewBox="0 0 766 640" xmlns="http://www.w3.org/2000/svg" font-family="'Barlow Condensed','Barlow',sans-serif" aria-hidden="true">
<ellipse cx="383" cy="596" rx="330" ry="16" fill="#000" opacity=".45"/>
<g>
<rect x="165" y="165" width="50" height="60" rx="6" fill="#2b2825"/><rect x="172" y="150" width="36" height="22" rx="4" fill="#3a3632"/>
<rect x="110" y="218" width="160" height="46" rx="10" fill="${dark}"/>
<rect x="90" y="250" width="200" height="335" rx="16" fill="${dark}"/>
<rect x="90" y="335" width="200" height="200" fill="${a}"/>
<rect x="90" y="335" width="200" height="14" fill="${shade(a, -0.3)}"/><rect x="90" y="521" width="200" height="14" fill="${shade(a, -0.3)}"/>
<rect x="90" y="372" width="200" height="126" fill="${cream}"/>
${block(f.name, f.iso, 190, 372, 126, 176, 54, ink)}
<rect x="100" y="572" width="180" height="22" rx="10" fill="#111"/>
<rect x="104" y="250" width="14" height="335" rx="7" fill="#fff" opacity=".07"/>
</g>
<g>
<polygon points="395,175 640,175 700,140 455,140" fill="${shade(a, 0.28)}"/>
<polygon points="640,175 700,140 700,550 640,590" fill="${shade(a, -0.32)}"/>
<rect x="395" y="175" width="245" height="415" fill="${a}"/>
<rect x="395" y="262" width="245" height="12" fill="${shade(a, -0.3)}"/><rect x="395" y="450" width="245" height="12" fill="${shade(a, -0.3)}"/>
<rect x="395" y="285" width="245" height="155" fill="${cream}"/>
${block(f.name, f.iso, 517.5, 285, 155, 215, 64, ink)}
<text x="517.5" y="530" text-anchor="middle" font-size="30" font-weight="700" fill="${f.box.ink}" opacity=".85">${esc(f.proc.replace('B&W', 'B/N'))}</text>
<rect x="395" y="175" width="10" height="415" fill="#fff" opacity=".08"/>
</g></svg>`;
}

/** ¿Tiene esta película un PNG/WebP dibujado a mano? (las 8 originales) */
export const hasArt = (f: Film) => !!f.box && ['solana', 'petalo', 'ruta', 'noctis', 'filamento', 'carbon', 'niebla', 'olvido'].includes(f.id);
