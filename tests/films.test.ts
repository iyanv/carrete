import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILMS, GROUPS, LEGACY_MAP, getFilm, slug } from '../src/films';
import { hasArt } from '../src/livery';
import { ES } from '../src/data/es';

const LEGACY_IDS = ['solana', 'petalo', 'ruta', 'noctis', 'filamento', 'carbon', 'niebla'];

describe('películas', () => {
  it('ids internos intactos (carretes guardados dependen de ellos)', () => {
    expect(FILMS.slice(0, 7).map((f) => f.id)).toEqual(LEGACY_IDS);
    expect(FILMS[FILMS.length - 1].id).toBe('olvido');
  });
  it('catálogo: 7 equivalentes de M-Film + Caducado 200 propia, sin ids ni nombres repetidos', () => {
    expect(FILMS.length).toBe(8);
    expect(new Set(FILMS.map((f) => f.id)).size).toBe(8);
    expect(new Set(FILMS.map((f) => f.name)).size).toBe(8);
  });
  it('nombres visibles de los 7 originales conservados', () => {
    expect(FILMS.slice(0, 7).map((f) => f.name)).toEqual(['Gold 200', 'Portra 160', 'Ultra 400', 'Color 800', '800T', 'TX 400', 'D3200']);
    expect(FILMS.slice(0, 7).map(slug)).toEqual(['gold-200', 'portra-160', 'ultra-400', 'color-800', '800t', 'tx-400', 'd3200']);
  });
  it('mapeo de los carretes antiguos a su equivalente M-Film', () => {
    expect(Object.fromEntries(Object.entries(LEGACY_MAP).map(([id, v]) => [id, v.key]))).toEqual({
      solana: 'gold200', petalo: 'portra160', ruta: 'ultramax400', noctis: 'superia800', filamento: 'cinestill800t', carbon: 'trix400', niebla: 'delta3200',
    });
    for (const id of LEGACY_IDS) { expect(getFilm(id).key).toBe(LEGACY_MAP[id].key); expect(getFilm(getFilm(id).key!)).toBe(getFilm(id)); }
    expect(getFilm('olvido').look).toBeUndefined(); // receta propia
    expect(getFilm('olvido').recipe?.leak.prob).toBeGreaterThan(0.5);
    expect(getFilm('id-que-no-existe')).toBe(FILMS[0]);
  });
  it('sin marcas de fabricante en los nombres ni números repetidos', () => {
    for (const f of FILMS) {
      expect(f.name).not.toMatch(/\b(kodak|fuji(film)?|ilford|agfa|cinestill|lomography|rollei)\b/i);
      expect(f.name).not.toMatch(/(\d+)\s+\1/);
    }
  });
  it('cada película tiene proceso, grupo, ISO, descripción y para qué sirve', () => {
    for (const f of FILMS) {
      expect(f.iso).toBeGreaterThan(0); expect(f.proc).toBeTruthy(); expect(GROUPS[f.group]).toBeTruthy();
      expect(f.blurb.length).toBeGreaterThan(8); expect(f.uso.length).toBeGreaterThan(8);
    }
    for (const f of FILMS.filter((x) => x.key)) expect(ES[f.key!], f.key).toBeTruthy();
  });
  it('cada película con tabla tiene su archivo y pesa menos de 110 KB comprimida', () => {
    for (const f of FILMS.filter((x) => x.look)) {
      const p = `public/luts/${f.key}.lutz`;
      expect(existsSync(p), p).toBe(true);
      expect(statSync(p).size).toBeLessThan(110 * 1024);
    }
  });
});

describe('arte', () => {
  it('las películas con dibujo a mano tienen su imagen (< 600 KB en total); el resto usa librea SVG', () => {
    let total = 0;
    for (const f of FILMS.filter(hasArt)) {
      const p = `public/films/${slug(f)}.webp`;
      expect(existsSync(p), p).toBe(true);
      total += statSync(p).size;
    }
    expect(total).toBeLessThan(600 * 1024);
    expect(FILMS.filter(hasArt).length).toBe(8);
  });
});
