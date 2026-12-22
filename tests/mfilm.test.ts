import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILMS, getFilm } from '../src/films';
import { GRID, LUT_BYTES, gainOf, cineonPos, developPixel, grainBoost, grainWeight, jpegToLinear, loadLut, noise, pcg, sampleTet, sampleTri, sceneEv, type Frame } from '../src/mfilm';

const fetchFromDisk = (async (u: string) => {
  try { const b = readFileSync(String(u).replace('./', 'public/')); return new Response(b); } catch { return new Response(null, { status: 404 }); }
}) as unknown as typeof fetch;

describe('tablas de color', () => {
  it('las 7 se cargan, descomprimen a 33^3 RGB y no son planas', async () => {
    for (const f of FILMS.filter((x) => x.look)) {
      const L = await loadLut(f.key!, fetchFromDisk);
      expect(L.length).toBe(LUT_BYTES);
      expect(L[0]).toBeLessThan(L[L.length - 3]); // negro -> blanco
    }
  });
  it('una clave que no existe da error claro, no una imagen rota', async () => {
    await expect(loadLut('no-existe', fetchFromDisk)).rejects.toThrow(/tabla de color/);
  });
  it('en los nodos la lectura trilineal devuelve el valor exacto; entre nodos difiere poco de la tetraédrica', async () => {
    const L = await loadLut('gold200', fetchFromDisk), o = [0, 0, 0], t = [0, 0, 0];
    sampleTri(L, 10, 12, 20, o);
    const i = ((20 * GRID + 12) * GRID + 10) * 3;
    expect(o).toEqual([L[i], L[i + 1], L[i + 2]]);
    let worst = 0;
    for (let k = 0; k < 500; k++) { const p = [Math.random() * 32, Math.random() * 32, Math.random() * 32]; sampleTri(L, p[0], p[1], p[2], o); sampleTet(L, p[0], p[1], p[2], t); worst = Math.max(worst, ...o.map((v, c) => Math.abs(v - t[c]))); }
    expect(worst).toBeLessThan(40);
  });
});

describe('códigos y exposición', () => {
  it('Cineon: monótono, 0 en negro, tope en 16x blanco, y el blanco difuso (1.0) queda holgado por debajo del tope', () => {
    let prev = -1;
    for (let l = 0; l <= 16; l += 0.05) { const p = cineonPos(l); expect(p).toBeGreaterThanOrEqual(prev); prev = p; }
    expect(cineonPos(0)).toBeGreaterThanOrEqual(0); expect(cineonPos(16)).toBeCloseTo(32, 0);
    expect(cineonPos(1)).toBeGreaterThan(20); expect(cineonPos(1)).toBeLessThan(23);
  });
  it('JPEG a luz lineal: 0 -> 0, 255 -> 1, creciente', () => {
    expect(jpegToLinear(0)).toBe(0); expect(jpegToLinear(255)).toBeCloseTo(1, 5);
    expect(jpegToLinear(128)).toBeGreaterThan(jpegToLinear(64));
  });
  it('corrección de exposición: foto oscura sube, clara baja (sólo una fracción) y la diapositiva no corrige', () => {
    const px = (v: number) => new Uint8ClampedArray(Array.from({ length: 400 }, (_, i) => (i % 4 === 3 ? 255 : v)));
    const neg = getFilm('solana').look!;
    expect(sceneEv(px(20), neg)).toBeGreaterThan(sceneEv(px(120), neg));
    expect(sceneEv(px(250), neg)).toBeLessThan(0);
    expect(Math.abs(sceneEv(px(20), neg))).toBeLessThanOrEqual(0.53); // 0,35 de 1,5 pasos como máximo
    expect(sceneEv(px(20), { ...getFilm('solana').look!, slide: true })).toBe(0);
  });
});

describe('grano', () => {
  it('determinista con la semilla y distinto con otra', () => {
    expect(noise(5, 9, 1, 777)).toBe(noise(5, 9, 1, 777));
    expect(noise(5, 9, 1, 777)).not.toBe(noise(5, 9, 1, 778));
    expect(pcg(1)).toBe(pcg(1));
  });
  it('ruido uniforme en [-1, 1) con media ~0 y desviación ~0,577', () => {
    let s = 0, s2 = 0; const n = 20000;
    for (let i = 0; i < n; i++) { const v = noise(i % 141, (i / 141) | 0, 0, 42); s += v; s2 += v * v; expect(v).toBeGreaterThanOrEqual(-1); expect(v).toBeLessThan(1); }
    expect(Math.abs(s / n)).toBeLessThan(0.02); expect(Math.sqrt(s2 / n)).toBeCloseTo(0.577, 1);
  });
  it('peso por tono: nulo en negro y blanco puros, máximo en medios', () => {
    expect(grainWeight(0)).toBe(0); expect(grainWeight(1)).toBeLessThan(0.01);
    expect(grainWeight(0.5)).toBeGreaterThan(0.95); expect(grainWeight(0.5)).toBeGreaterThan(grainWeight(0.12));
  });
  it('el ISO pesa en el grano: más grano en películas rápidas y al subir fotos oscuras', () => {
    expect(getFilm('niebla').look!.grain).toBeGreaterThan(getFilm('petalo').look!.grain * 2);
    expect(grainBoost(0.5)).toBeGreaterThan(grainBoost(0)); expect(grainBoost(-1)).toBe(1);
  });
});

describe('revelado de un píxel', () => {
  const frame = async (id: string, seed: number, grain?: number): Promise<Frame> => {
    const f = getFilm(id), lut = await loadLut(f.key!, fetchFromDisk);
    return { w: 100, h: 100, gain: 1.5, look: { ...f.look!, grain: grain ?? f.look!.grain }, lut, glow: null, seed, ev: 0 };
  };
  it('determinista con la misma semilla; la semilla cambia el grano', async () => {
    const src = new Uint8ClampedArray([120, 130, 110, 255]), a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
    developPixel(src, 0, 3, 4, await frame('solana', 9), a); developPixel(src, 0, 3, 4, await frame('solana', 9), b); developPixel(src, 0, 3, 4, await frame('solana', 10), c);
    expect(a).toEqual(b); expect(a).not.toEqual(c);
  });
  it('foto de noche: sigue oscura (no se levanta a gris) y el blanco queda claro', async () => {
    const f = await frame('solana', 1, 0), o = [0, 0, 0], key = 0.02;
    f.gain = gainOf(0.35 * Math.log2(0.22 / key) > 0.52 ? 0.52 : 0.35 * Math.log2(0.22 / key), f.look);
    developPixel(new Uint8ClampedArray([12, 14, 20, 255]), 0, 50, 50, f, o); expect(o[1]).toBeLessThan(55);
    developPixel(new Uint8ClampedArray([255, 255, 255, 255]), 0, 50, 50, f, o); expect(o[1]).toBeGreaterThan(200);
  });
  it('rampa de grises sin grano: monótona, sin saltos mayores de 6 niveles por nivel de entrada', async () => {
    const f = await frame('portra160', 1, 0); let prev = -1, worst = 0; const o = [0, 0, 0];
    for (let v = 0; v <= 255; v++) {
      developPixel(new Uint8ClampedArray([v, v, v, 255]), 0, 50, 50, f, o);
      if (v > 0) { expect(o[1]).toBeGreaterThanOrEqual(prev - 0.5); worst = Math.max(worst, o[1] - prev); } prev = o[1];
    }
    expect(worst).toBeLessThan(6);
  });
  it('blanco y negro: tres canales iguales (con grano)', async () => {
    const o = [0, 0, 0]; developPixel(new Uint8ClampedArray([90, 120, 60, 255]), 0, 20, 30, await frame('carbon', 5), o);
    expect(o[0]).toBeCloseTo(o[1], 0); expect(o[1]).toBeCloseTo(o[2], 0);
  });
});
