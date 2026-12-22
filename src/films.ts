// Única fuente de verdad de las recetas. Todo el procesado lee de aquí.
import { ES } from './data/es';
import { MFILM, type MFilmRow } from './data/mfilm';
import type { Look } from './mfilm';
export type RGB = [number, number, number];

/** Receta paramétrica propia (sólo "Caducado 200", que no tiene equivalente M-Film: fugas de luz y dominantes al azar). */
export interface Recipe {
  curve: [number, number, number, number, number]; // salida en x = 0, .25, .5, .75, 1
  contrast: number; // 1 = neutro
  saturation: number;
  temp: number; // -1 frío … +1 cálido
  tint: number; // -1 verde … +1 magenta
  blacks: number; // negro mínimo
  whites: number; // blanco máximo
  splitShadow: RGB; // virado aditivo en sombras
  splitHigh: RGB; // virado aditivo en luces
  mono?: RGB; // pesos de canal para B/N
  chaos?: number; // 0..1: dominantes impredecibles (por fotograma, según semilla)
  grain: { amount: number; size: number; chroma: number }; // size = fracción del lado largo
  vignette: { amount: number; size: number };
  halation: { amount: number; threshold: number; radius: number; color: RGB };
  leak: { prob: number; intensity: number; hues: number[] };
}

export type Group = 0 | 1 | 2 | 3; // color, diapositiva, blanco y negro, cine
export const GROUPS = ['Color', 'Diapositiva', 'Blanco y negro', 'Cine'] as const;
export const PROCESS_ES: Record<string, string> = {
  'C-41': 'Negativo color (C-41)', 'E-6': 'Diapositiva (E-6)', 'B&W': 'Blanco y negro', 'ECN-2': 'Cine (ECN-2)',
  'K-14': 'Diapositiva Kodachrome (K-14)', 'X-PRO': 'Proceso cruzado',
};

export interface Film {
  id: string; // interno y estable: los carretes ya guardados lo usan (los 7 originales conservan el suyo)
  key?: string; // clave M-Film = nombre de su tabla en public/luts
  name: string; // nombre visible, sin fabricante; ya incluye el ISO donde procede (no se vuelve a añadir)
  iso: number;
  kind: 'color' | 'bw';
  proc: string; // C-41, E-6, B&W, ECN-2, K-14, X-PRO
  group: Group;
  blurb: string; // descripción breve
  uso: string; // para qué situación encaja
  from?: string; // origen de la tabla: lut (Pat David), spektrafilm (Volpato) o look (propia de M-Film)
  box: { body: string; label: string; ink: string }; // estética de la caja
  stamp: { default: boolean; color: string };
  look?: Look; // parámetros M-Film: tabla + EV + halación + grano
  recipe?: Recipe; // receta propia (sin tabla)
}
export type RFilm = Film & { recipe: Recipe };

const LEGACY: Film[] = [
  {
    id: 'olvido', name: 'Caducado 200', iso: 200, kind: 'color', proc: 'C-41', group: 0, blurb: 'Caducada: nunca sabes qué saldrá', uso: 'Cuando quieres dejar que decida la suerte: dominantes y fugas de luz',
    box: { body: '#6d5a8a', label: '#e8dcc6', ink: '#271d3a' },
    recipe: { curve: [0.07, 0.28, 0.5, 0.72, 0.92], contrast: 0.95, saturation: 0.85, temp: 0, tint: 0,
    blacks: 0.07, whites: 0.93, splitShadow: [0, 0, 0], splitHigh: [0, 0, 0], chaos: 0.7,
    grain: { amount: 0.13, size: 0.0013, chroma: 0.7 }, vignette: { amount: 0.38, size: 0.45 },
    halation: { amount: 0.12, threshold: 0.8, radius: 0.014, color: [1, 0.5, 0.3] },
    leak: { prob: 0.6, intensity: 0.7, hues: [0, 30, 120, 300] }, },
    stamp: { default: false, color: '#ff9a2e' },
  },
];

// Los 7 carretes originales: id estable -> clave M-Film. Su nombre visible y su arte se conservan.
export const LEGACY_MAP: Record<string, { key: string; name: string; box: Film['box'] }> = {
  solana: { key: 'gold200', name: 'Gold 200', box: { body: '#d9a21b', label: '#f1e6c8', ink: '#3a2a0c' } },
  petalo: { key: 'portra160', name: 'Portra 160', box: { body: '#e3a4a4', label: '#f6ece4', ink: '#4a2a2e' } },
  ruta: { key: 'ultramax400', name: 'Ultra 400', box: { body: '#2f7a4d', label: '#efe4c4', ink: '#12301f' } },
  noctis: { key: 'superia800', name: 'Color 800', box: { body: '#1f3b6b', label: '#d9dfe8', ink: '#0f1c36' } }, // frío y nocturno: la tabla con más azul en sombras a ISO 800
  filamento: { key: 'cinestill800t', name: '800T', box: { body: '#b8431f', label: '#eadcc0', ink: '#3b1408' } },
  carbon: { key: 'trix400', name: 'TX 400', box: { body: '#22201d', label: '#e6e2d8', ink: '#16140f' } },
  niebla: { key: 'delta3200', name: 'D3200', box: { body: '#8f918c', label: '#efeee8', ink: '#2a2b28' } },
};
const KEY_TO_ID = Object.fromEntries(Object.entries(LEGACY_MAP).map(([id, v]) => [v.key, id]));

const luma = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const mix = (hex: string, to: number, t: number) => { const n = parseInt(hex.slice(1), 16); return '#' + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - t) + to * t).toString(16).padStart(2, '0')).join(''); };

const fromRow = (r: MFilmRow): Film => {
  const id = KEY_TO_ID[r.key] ?? r.key, lg = LEGACY_MAP[id];
  const [blurb, uso] = ES[r.key] ?? [r.en, ''];
  const brandless = r.name; // M-Film guarda marca y nombre por separado: aquí sólo se usa el nombre
  return {
    id, key: r.key, name: lg?.name ?? brandless, iso: r.iso, kind: r.look.mono ? 'bw' : 'color', proc: r.proc, group: r.group as Group,
    blurb, uso, from: r.from,
    box: lg?.box ?? { body: r.accent, label: '#efe4c4', ink: luma(r.accent) > 0.5 ? mix(r.accent, 0, 0.75) : '#f4ead4' },
    stamp: { default: false, color: '#ff9a2e' },
    look: { slide: r.look.slide, ev: r.look.ev, hal: r.look.hal, thr: r.look.thr, halc: r.look.halc, grain: r.look.grain, gsize: r.look.gsize, mono: r.look.mono },
  };
};

const mfilms = MFILM.map(fromRow);
// Gold 200 por defecto con sello de fecha, como antes
for (const f of mfilms) if (f.id === 'solana') f.stamp.default = true;
/** Los 7 carretes originales (en su orden de siempre) y por último "Caducado 200". */
export const FILMS: Film[] = [
  ...Object.keys(LEGACY_MAP).map((id) => mfilms.find((f) => f.id === id)!),
  ...LEGACY,
];

/** Para nombres de archivo: «Gold 200» -> gold-200, «800T» -> 800t. */
export const slug = (f: Film) => f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const BY_ID = new Map(FILMS.flatMap((f) => [[f.id, f] as const, ...(f.key ? [[f.key, f] as const] : [])]));
/** Por id interno o por clave M-Film. Un id desconocido cae en el primero, para no romper carretes antiguos. */
export const getFilm = (id: string): Film => BY_ID.get(id) ?? FILMS[0];

const FAV = 'carrete.favs';
export const favorites = (): string[] => { try { return JSON.parse(localStorage.getItem(FAV) ?? '[]'); } catch { return []; } };
export function toggleFavorite(id: string): boolean {
  const s = new Set(favorites()); const on = !s.delete(id); if (on) s.add(id);
  localStorage.setItem(FAV, JSON.stringify([...s])); return on;
}
/** Búsqueda por nombre, ISO o proceso (sin tildes ni mayúsculas). */
export function searchFilms(q: string, list: Film[] = FILMS): Film[] {
  const n = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const terms = n(q).split(/\s+/).filter(Boolean);
  return list.filter((f) => { const hay = n(`${f.name} ${f.iso} ${f.proc} ${PROCESS_ES[f.proc] ?? ''} ${f.blurb}`); return terms.every((t) => hay.includes(t)); });
}

export const FRAME_OPTIONS = [12, 24, 36] as const;
const H = 3600_000;
export const DELAY_OPTIONS = [
  { ms: 0, label: 'Inmediato', sub: 'sin espera' },
  { ms: H, label: '1 hora', sub: 'un café' },
  { ms: 24 * H, label: '24 horas', sub: 'hasta mañana' },
  { ms: 72 * H, label: '3 días', sub: 'olvídate de ella' },
] as const;
