// Revelado "M-Film" desde el JPEG del iPhone: implementación propia a partir de la especificación del proceso
// (no se copia código de M-Film). Aquí viven las matemáticas puras, compartidas por el shader, el camino CPU y los tests.
//
// Proceso (en este orden):
//  1. JPEG -> luz lineal: sRGB inverso y potencia 0,72 (deshace parte de la curva tonal que ya trae la foto).
//  2. Exposición del escáner. DIFERENCIA CON M-FILM (que parte de un RAW): una foto del iPhone ya viene expuesta y sin margen en luces,
//     así que aquí (a) las luces se expanden un poco para recuperar margen y (b) el EV base es fijo y la clave de la foto sólo
//     lo corrige en una fracción (negativo; la diapositiva no corrige). Con la normalización completa de M-Film, las noches salían grises y los blancos apagados.
//  3. Viñeta suave (-6 % en las esquinas por eje), resplandor alrededor de las luces (halación) y tabla de color.
//  4. La tabla (33x33x33) se lee en código Cineon: x -> (685 + 300·log10(x·(1-0,0108)+0,0108)) / 1023.
//  5. Grano con peso según el tono (máximo en medios, nulo en negros y blancos puros), determinista con la semilla.
import type { RGB } from './films';

export interface Look { slide: boolean; ev: number; hal: number; thr: number; halc: RGB; grain: number; gsize: number; mono: boolean }

export const GRID = 33;
export const LUT_BYTES = GRID * GRID * GRID * 3;
export const CIN_BLACK = 0.0108;
export const GW = 180, GH = 120; // rejilla del resplandor
export const PRINT_L = 3000; // lado largo (px) de la "copia" sobre la que se definen el tamaño del grano
export const GRAIN_W = [0, 139, 223, 247, 253, 246, 203, 116, 0].map((v) => v / 256); // peso del grano cada 32 niveles
export const VIG = 0.06;
const LW: RGB = [0.2126, 0.7152, 0.0722];

export const srgbToLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** Byte de JPEG -> luz lineal "sin la curva de la cámara" (1 = blanco). */
export const jpegToLinear = (v: number) => srgbToLin(v / 255) ** 0.72;

const LIN_TABLE = (() => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) t[i] = jpegToLinear(i); return t; })();
/** Recupera margen en luces: x · (1 + 2·x⁴) para x en 0..1 (el blanco del JPEG pasa a 3 veces el blanco difuso). Modelo propio de Carrete. */
export const expandHi = (x: number) => { const t = Math.min(1, x); return t * (1 + 2 * t * t * t * t); };
const EXP_TABLE = (() => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) t[i] = expandHi(LIN_TABLE[i]); return t; })();
export const BASE_EV_NEG = Math.log2(0.6), BASE_EV_SLIDE = Math.log2(0.7); // EV base del revelado (negativo / diapositiva)
export const KEY_REF = 0.22, KEY_PULL = 0.35; // clave típica de una foto de iPhone y fracción en la que se corrige

/** Corrección de exposición según la foto (en pasos): una foto oscura se sube y una clara se baja, pero sólo un tercio de lo que haría falta. La diapositiva no corrige. */
export function sceneEv(rgba: Uint8ClampedArray | Uint8Array, look: Look): number {
  if (look.slide) return 0;
  let sum = 0, n = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const l = Math.min(1, LW[0] * LIN_TABLE[rgba[i]] + LW[1] * LIN_TABLE[rgba[i + 1]] + LW[2] * LIN_TABLE[rgba[i + 2]]);
    sum += Math.log(l + 0.0001); n++;
  }
  const key = Math.exp(sum / Math.max(1, n));
  return KEY_PULL * Math.max(-1.5, Math.min(1.5, Math.log2(KEY_REF / key)));
}
export const gainOf = (adj: number, look: Look) => Math.min(64, 2 ** ((look.slide ? BASE_EV_SLIDE : BASE_EV_NEG) + adj + look.ev));

/** Resplandor: exceso de luminancia (ya expuesta) sobre el umbral, promediado en una rejilla GWxGH y suavizado ([1 2 1] dos veces por eje). */
export function glowGrid(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, gain: number, look: Look): Float32Array {
  const g = new Float32Array(GW * GH), cnt = new Float32Array(GW * GH);
  for (let y = 0; y < h; y++) {
    const gy = Math.min(GH - 1, Math.floor((y * GH) / h));
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, gi = gy * GW + Math.min(GW - 1, Math.floor((x * GW) / w));
      const l = (LW[0] * EXP_TABLE[rgba[i]] + LW[1] * EXP_TABLE[rgba[i + 1]] + LW[2] * EXP_TABLE[rgba[i + 2]]) * gain;
      if (l > look.thr) g[gi] += Math.min(16, l) - look.thr;
      cnt[gi]++;
    }
  }
  for (let i = 0; i < g.length; i++) g[i] = cnt[i] ? g[i] / cnt[i] : 0;
  const tmp = new Float32Array(Math.max(GW, GH));
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < GH; y++) {
      const o = y * GW;
      for (let x = 0; x < GW; x++) tmp[x] = (g[o + Math.max(0, x - 1)] + 2 * g[o + x] + g[o + Math.min(GW - 1, x + 1)]) / 4;
      g.set(tmp.subarray(0, GW), o);
    }
    for (let x = 0; x < GW; x++) {
      for (let y = 0; y < GH; y++) tmp[y] = (g[Math.max(0, y - 1) * GW + x] + 2 * g[y * GW + x] + g[Math.min(GH - 1, y + 1) * GW + x]) / 4;
      for (let y = 0; y < GH; y++) g[y * GW + x] = tmp[y];
    }
  }
  return g;
}

/** Luz lineal (1 = blanco, hasta 16) -> posición en la rejilla de la tabla (0..32) según código Cineon. */
export function cineonPos(lin: number): number {
  const x = Math.min(16, Math.max(0, lin)) * (1 - CIN_BLACK) + CIN_BLACK;
  const code = Math.min(1, Math.max(0, (685 + 300 * Math.log10(x)) / 1023));
  return code * (GRID - 1);
}

// ---------------------------------------------------------------- lectura de la tabla (referencia en CPU)
const at = (L: Uint8Array, r: number, g: number, b: number, c: number) => L[((b * GRID + g) * GRID + r) * 3 + c];
export function sampleTri(L: Uint8Array, pr: number, pg: number, pb: number, out: number[]) {
  const cl = (p: number) => Math.min(GRID - 1 - 1e-6, Math.max(0, p));
  pr = cl(pr); pg = cl(pg); pb = cl(pb);
  const r = Math.floor(pr), g = Math.floor(pg), b = Math.floor(pb), fr = pr - r, fg = pg - g, fb = pb - b;
  for (let c = 0; c < 3; c++) {
    const l = (b0: number, g0: number) => at(L, r, g0, b0, c) * (1 - fr) + at(L, r + 1, g0, b0, c) * fr;
    const m = (b0: number) => l(b0, g) * (1 - fg) + l(b0, g + 1) * fg;
    out[c] = m(b) * (1 - fb) + m(b + 1) * fb;
  }
}
/** Interpolación tetraédrica (la que usa M-Film). Sólo para medir la diferencia con la trilineal del shader. */
export function sampleTet(L: Uint8Array, pr: number, pg: number, pb: number, out: number[]) {
  const cl = (p: number) => Math.min(GRID - 1 - 1e-6, Math.max(0, p));
  pr = cl(pr); pg = cl(pg); pb = cl(pb);
  const r = Math.floor(pr), g = Math.floor(pg), b = Math.floor(pb), fr = pr - r, fg = pg - g, fb = pb - b;
  for (let c = 0; c < 3; c++) {
    const v = (dr: number, dg: number, db: number) => at(L, r + dr, g + dg, b + db, c);
    let o: number;
    if (fr >= fg) {
      if (fg >= fb) o = (1 - fr) * v(0, 0, 0) + (fr - fg) * v(1, 0, 0) + (fg - fb) * v(1, 1, 0) + fb * v(1, 1, 1);
      else if (fr >= fb) o = (1 - fr) * v(0, 0, 0) + (fr - fb) * v(1, 0, 0) + (fb - fg) * v(1, 0, 1) + fg * v(1, 1, 1);
      else o = (1 - fb) * v(0, 0, 0) + (fb - fr) * v(0, 0, 1) + (fr - fg) * v(1, 0, 1) + fg * v(1, 1, 1);
    } else if (fb >= fg) o = (1 - fb) * v(0, 0, 0) + (fb - fg) * v(0, 0, 1) + (fg - fr) * v(0, 1, 1) + fr * v(1, 1, 1);
    else if (fb >= fr) o = (1 - fg) * v(0, 0, 0) + (fg - fb) * v(0, 1, 0) + (fb - fr) * v(0, 1, 1) + fr * v(1, 1, 1);
    else o = (1 - fg) * v(0, 0, 0) + (fg - fr) * v(0, 1, 0) + (fr - fb) * v(1, 1, 0) + fb * v(1, 1, 1);
    out[c] = o;
  }
}

// ---------------------------------------------------------------- grano determinista (mismo hash entero en GLSL y JS)
export function pcg(v: number): number {
  const s = (Math.imul(v | 0, 747796405) + 2891336453) | 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) | 0, 277803737);
  return ((w >>> 22) ^ w) >>> 0;
}
/** Ruido uniforme en [-1, 1) de la celda (x, y), canal ch (0 = compartido, 1..3 = R, G, B) y semilla. */
export function noise(x: number, y: number, ch: number, seed: number): number {
  const h = pcg((x | 0) + pcg((y | 0) + pcg((seed | 0) + Math.imul(ch + 1, 0x9e3779b1))));
  return (h >>> 8) / 8388608 - 1;
}
export const clumpK = (gsize: number) => Math.max(0, Math.min(0.8, (gsize - 0.2) * 1.2));
export const grainWeight = (l01: number) => {
  const t = Math.min(7.999, Math.max(0, l01 * 8)), i = Math.floor(t), f = t - i;
  return GRAIN_W[i] * (1 - f) + GRAIN_W[i + 1] * f;
};
/** Más grano cuando la foto era oscura y ha habido que subirla (corrección > 0): el ISO de la película y la luz de la foto pesan en el grano. */
export const grainBoost = (adj: number) => 1 + 0.5 * Math.max(0, Math.min(1.5, adj));
export const cellPx = (L: number) => Math.max(1, L / PRINT_L);

export interface Frame { w: number; h: number; gain: number; look: Look; lut: Uint8Array; glow: Float32Array | null; seed: number; ev: number; halAmt?: number; tet?: boolean }

/** Revela un píxel (x, y) de una imagen RGBA -> [r, g, b] 0..255 (referencia lenta; el camino CPU de reserva y los tests). */
export function developPixel(src: Uint8ClampedArray | Uint8Array, i: number, x: number, y: number, f: Frame, o: number[]) {
  const { w, h, look } = f, L = Math.max(w, h);
  let r = EXP_TABLE[src[i]] * f.gain, g = EXP_TABLE[src[i + 1]] * f.gain, b = EXP_TABLE[src[i + 2]] * f.gain;
  const fx = ((x + 0.5) * 2) / w - 1, fy = ((y + 0.5) * 2) / h - 1, vig = 1 - VIG * (fx * fx + fy * fy);
  let gl = 0;
  const halAmt = f.halAmt ?? look.hal;
  if (f.glow && halAmt > 0) {
    const gx = Math.min(GW - 1.001, Math.max(0, ((x + 0.5) * GW) / w - 0.5)), gy = Math.min(GH - 1.001, Math.max(0, ((y + 0.5) * GH) / h - 0.5));
    const x0 = Math.floor(gx), y0 = Math.floor(gy), ax = gx - x0, ay = gy - y0, G = f.glow;
    gl = (G[y0 * GW + x0] * (1 - ax) + G[y0 * GW + x0 + 1] * ax) * (1 - ay) + (G[(y0 + 1) * GW + x0] * (1 - ax) + G[(y0 + 1) * GW + x0 + 1] * ax) * ay;
    const own = LW[0] * r + LW[1] * g + LW[2] * b - look.thr;
    if (own > 0) gl = Math.max(0, gl - own);
    gl *= halAmt;
  }
  r = r * vig + gl * look.halc[0]; g = g * vig + gl * look.halc[1]; b = b * vig + gl * look.halc[2];
  const c = [0, 0, 0];
  (f.tet ? sampleTet : sampleTri)(f.lut, cineonPos(r), cineonPos(g), cineonPos(b), c);
  // grano: tamaño de celda relativo a la copia de 3000 px, correlación con vecinos como en M-Film
  const cell = cellPx(L), cx = Math.floor(x / cell), cy = Math.floor(y / cell), k = clumpK(look.gsize), nrm = 1 / Math.sqrt(1 + 2 * k * k);
  const l01 = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  const amp = look.grain * grainBoost(f.ev) * grainWeight(l01) * 255 * 1.7320508;
  const draw = (ch: number) => (noise(cx, cy, ch, f.seed) + k * (noise(cx - 1, cy, ch, f.seed) + noise(cx, cy - 1, ch, f.seed))) * nrm;
  const sh = draw(0);
  if (look.mono) { const d = sh * amp; c[0] += d; c[1] += d; c[2] += d; }
  else { c[0] += (0.75 * sh + 0.66 * draw(1)) * amp; c[1] += (0.75 * sh + 0.66 * draw(2)) * amp; c[2] += (0.75 * sh + 0.66 * draw(3)) * amp; }
  o[0] = Math.min(255, Math.max(0, c[0])); o[1] = Math.min(255, Math.max(0, c[1])); o[2] = Math.min(255, Math.max(0, c[2]));
}

// ---------------------------------------------------------------- carga de tablas
const lutCache = new Map<string, Uint8Array>();
export const lutUrl = (key: string) => `./luts/${key}.lutz`;

export async function gunzip(buf: ArrayBuffer): Promise<Uint8Array> {
  const DS = (globalThis as { DecompressionStream?: new (f: string) => GenericTransformStream }).DecompressionStream;
  if (!DS) throw new Error('Este navegador no puede descomprimir las tablas de color');
  const stream = new Blob([buf]).stream().pipeThrough(new DS('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Tabla de color de una película (33x33x33x3 bytes; r varía más deprisa). Carga diferida y con caché en memoria (las 4 últimas). */
export async function loadLut(key: string, fetcher: typeof fetch = fetch): Promise<Uint8Array> {
  const hit = lutCache.get(key);
  if (hit) { lutCache.delete(key); lutCache.set(key, hit); return hit; }
  const res = await fetcher(lutUrl(key));
  if (!res.ok) throw new Error(`No se pudo cargar la tabla de color (${res.status})`);
  const buf = await res.arrayBuffer(), head = new Uint8Array(buf, 0, 2);
  const lut = head[0] === 0x1f && head[1] === 0x8b ? await gunzip(buf) : new Uint8Array(buf); // si algún servidor ya la descomprimió, vale tal cual
  if (lut.length !== LUT_BYTES) throw new Error('Tabla de color dañada');
  lutCache.set(key, lut);
  while (lutCache.size > 4) lutCache.delete(lutCache.keys().next().value as string);
  return lut;
}
export const prefetchLut = (key: string) => { loadLut(key).catch(() => {}); };
