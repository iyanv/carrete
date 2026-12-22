import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ABANDON_PHRASE, cameraReel, confirmAbandon, frameSeed, loadReel, markDeveloped, msUntilReady, phase, shoot } from '../src/reel';
import { allReels, closeDb, getPhoto, photoCount, removeReel, saveReel, saveShot } from '../src/storage';

const T0 = 1_700_000_000_000;
const opts = { filmId: 'solana', frames: 12, delayMs: 3600_000, stamp: false };
const fill = (r = loadReel(opts, T0), t = T0) => { for (let i = 0; i < r.frames; i++) r = shoot(r, t + i); return r; };

describe('máquina de estados', () => {
  it('carga: empieza disparando, 0 fotos', () => {
    const r = loadReel(opts, T0);
    expect(phase(r, T0)).toBe('shooting');
    expect(r.shot).toBe(0);
  });
  it('rechaza formatos no válidos', () => expect(() => loadReel({ ...opts, frames: 10 }, T0)).toThrow());
  it('disparar avanza el contador y no muta', () => {
    const r = loadReel(opts, T0);
    expect(shoot(r, T0).shot).toBe(1);
    expect(r.shot).toBe(0);
  });
  it('completar guarda finishedAt y calcula readyAt', () => {
    const r = fill();
    expect(r.finishedAt).toBe(T0 + 11);
    expect(r.readyAt).toBe(T0 + 11 + 3600_000);
    expect(() => shoot(r, T0 + 99)).toThrow();
  });
  it('espera → listo cuando vence (también si la app estuvo cerrada)', () => {
    const r = fill();
    expect(phase(r, T0 + 1000)).toBe('waiting');
    expect(msUntilReady(r, T0 + 1000)).toBeGreaterThan(0);
    expect(phase(r, T0 + 5 * 3600_000)).toBe('ready');
  });
  it('inmediato queda listo al completar', () => {
    expect(phase(fill(loadReel({ ...opts, delayMs: 0 }, T0)), T0 + 20)).toBe('ready');
  });
  it('revelar sólo cuando está listo', () => {
    const r = fill();
    expect(() => markDeveloped(r, T0 + 1000)).toThrow();
    const d = markDeveloped(r, T0 + 4 * 3600_000);
    expect(phase(d, T0 + 4 * 3600_000)).toBe('developed');
    expect(() => markDeveloped(d, T0 + 5 * 3600_000)).toThrow();
  });
  it('sólo un carrete en la cámara', () => {
    const a = loadReel(opts, T0), b = fill();
    expect(cameraReel([b], T0)).toBeUndefined();
    expect(cameraReel([b, a], T0)?.id).toBe(a.id);
  });
  it('abandonar exige escribir la frase (sin acentos ni mayúsculas)', () => {
    expect(confirmAbandon('perder fotos ')).toBe(true);
    expect(confirmAbandon('sí')).toBe(false);
    expect(ABANDON_PHRASE).toBe('PERDER FOTOS');
  });
  it('semillas por fotograma estables y distintas', () => {
    const r = loadReel(opts, T0);
    expect(frameSeed(r, 3)).toBe(frameSeed(r, 3));
    expect(frameSeed(r, 3)).not.toBe(frameSeed(r, 4));
  });
});

describe('persistencia', () => {
  beforeEach(async () => {
    for (const r of await allReels()) await removeReel(r.id);
  });
  const photo = (r: ReturnType<typeof loadReel>, i: number) =>
    ({ id: `${r.id}:${i}`, reelId: r.id, index: i, takenAt: T0, filmId: r.filmId, seed: frameSeed(r, i), blob: new Blob(['x']) });

  it('el estado sobrevive a "recargar" (cerrar y reabrir la base)', async () => {
    let r = loadReel(opts, T0);
    await saveReel(r);
    for (let i = 0; i < 5; i++) { r = shoot(r, T0 + i); await saveShot(r, photo(r, i)); }
    await closeDb();
    const [back] = await allReels();
    expect(back).toEqual(r);
    expect(phase(back, T0 + 10)).toBe('shooting');
    expect(await photoCount(r.id)).toBe(5);
    expect((await getPhoto(r.id, 4))?.seed).toBe(frameSeed(r, 4));
  });
  it('un carrete completo vuelve listo si venció con la app cerrada', async () => {
    let r = loadReel(opts, T0);
    for (let i = 0; i < r.frames; i++) { r = shoot(r, T0 + i); await saveShot(r, photo(r, i)); }
    await closeDb();
    const [back] = await allReels();
    expect(phase(back, T0 + 1000)).toBe('waiting');
    expect(phase(back, T0 + 2 * 3600_000)).toBe('ready');
  });
  it('abandonar borra el carrete y sus fotos', async () => {
    let r = loadReel(opts, T0);
    r = shoot(r, T0); await saveShot(r, photo(r, 0));
    await removeReel(r.id);
    expect(await allReels()).toEqual([]);
    expect(await photoCount(r.id)).toBe(0);
  });
});
