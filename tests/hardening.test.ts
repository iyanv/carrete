import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { acquire, LEVELS } from '../src/camera';
import { createShooter } from '../src/capture';
import { exifSegment, withExif } from '../src/exif';
import { loadReel, markDeveloped, phase, shoot } from '../src/reel';
import { allReels, dropOriginals, getPhoto, photoCount, reelSize, removeReel, closeDb, saveReel, savePhoto, saveShot, saveThumb, getThumbs } from '../src/storage';

const T0 = 1_700_000_000_000;
const opts = { filmId: 'solana', frames: 12, delayMs: 0, stamp: false };
const jpg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xd9])]);
const wipe = async () => { for (const r of await allReels()) await removeReel(r.id); };

describe('disparo', () => {
  beforeEach(wipe);
  it('un segundo disparo mientras se guarda se ignora', async () => {
    const r = loadReel(opts, T0); await saveReel(r);
    let grabs = 0;
    const sh = createShooter({ reel: r, grab: async () => { grabs++; await new Promise((x) => setTimeout(x, 20)); return jpg; }, save: saveShot, now: () => T0 });
    const [a, b, c] = await Promise.all([sh.fire(), sh.fire(), sh.fire()]);
    expect(a?.shot).toBe(1);
    expect(b).toBeNull(); expect(c).toBeNull();
    expect(grabs).toBe(1);
    expect(await photoCount(r.id)).toBe(1);
    expect((await sh.fire())?.shot).toBe(2); // y después vuelve a poder disparar
  });
  it('si el guardado falla, el contador no avanza ni queda foto', async () => {
    const r = loadReel(opts, T0); await saveReel(r);
    const sh = createShooter({ reel: r, grab: async () => jpg, save: () => Promise.reject(new Error('lleno')), now: () => T0 });
    await expect(sh.fire()).rejects.toThrow('lleno');
    expect(sh.reel.shot).toBe(0);
    expect(sh.busy).toBe(false);
    expect((await sh.fire().catch(() => null))).toBeNull();
  });
  it('transacción atómica: si la foto es inválida no se guarda ni el contador', async () => {
    const r = loadReel(opts, T0); await saveReel(r);
    const bad = { id: undefined as unknown as string, reelId: r.id, index: 0, takenAt: T0, filmId: 'solana', seed: 1, blob: jpg };
    await expect(saveShot(shoot(r, T0), bad)).rejects.toBeDefined();
    expect((await allReels())[0].shot).toBe(0);
    expect(await photoCount(r.id)).toBe(0);
  });
  it('si la captura falla no se toca el carrete', async () => {
    const r = loadReel(opts, T0); await saveReel(r);
    const sh = createShooter({ reel: r, grab: () => Promise.reject(new Error('negro')), save: saveShot, now: () => T0 });
    await expect(sh.fire()).rejects.toThrow('negro');
    expect((await allReels())[0].shot).toBe(0);
    expect(await photoCount(r.id)).toBe(0);
  });
  it('re-disparar el mismo índice no duplica fotos', async () => {
    const r = loadReel(opts, T0); await saveReel(r);
    const p = { id: `${r.id}:0`, reelId: r.id, index: 0, takenAt: T0, filmId: 'solana', seed: 1, blob: jpg };
    await saveShot(shoot(r, T0), p); await saveShot(shoot(r, T0), p);
    expect(await photoCount(r.id)).toBe(1);
  });
});

describe('constraints', () => {
  const oc = () => Object.assign(new Error('x'), { name: 'OverconstrainedError' });
  it('baja de escalón con OverconstrainedError y devuelve el nivel que funcionó', async () => {
    const seen: unknown[] = [];
    const r = await acquire(async (c) => { seen.push(c.video); if (seen.length < 3) throw oc(); return {} as MediaStream; });
    expect(r.level).toBe(LEVELS[2].label);
    expect((seen[0] as any).width.ideal).toBe(4032);
    expect((seen[2] as any).width.ideal).toBe(2560);
    expect((seen[2] as any).facingMode.ideal).toBe('environment');
  });
  it('llega hasta el último peldaño', async () => {
    let n = 0;
    const r = await acquire(async () => { if (++n < LEVELS.length) throw oc(); return {} as MediaStream; });
    expect(r.level).toBe('cualquier cámara');
  });
  it('un permiso denegado no baja de escalón', async () => {
    let n = 0;
    await expect(acquire(async () => { n++; throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); })).rejects.toThrow('no');
    expect(n).toBe(1);
  });
});

describe('EXIF', () => {
  it('inserta fecha original y orientación 1 tras JFIF, sin GPS', async () => {
    const d = new Date(2026, 11, 22, 9, 5, 7).getTime();
    const out = new Uint8Array(await (await withExif(jpg, d)).arrayBuffer());
    expect([out[0], out[1], out[2], out[3]]).toEqual([0xff, 0xd8, 0xff, 0xe0]);
    expect([out[8], out[9]]).toEqual([0xff, 0xe1]);
    const txt = new TextDecoder('latin1').decode(out);
    expect(txt).toContain('Exif\0\0');
    expect(txt).toContain('2026:12:22 09:05:07');
    expect(exifSegment(d).length).toBe(2 + 2 + 6 + 8 + 30 + 18 + 20);
    expect(out.slice(-2)).toEqual(new Uint8Array([0xff, 0xd9]));
  });
  it('no toca lo que no es JPEG', async () => {
    const b = new Blob(['hola']);
    expect(await withExif(b, 0)).toBe(b);
  });
});

describe('originales y tamaño', () => {
  beforeEach(wipe);
  it('mide y borra originales conservando los revelados; no lo hace solo', async () => {
    let r = loadReel({ ...opts, frames: 12 }, T0);
    for (let i = 0; i < 12; i++) { r = shoot(r, T0 + i); await saveShot(r, { id: `${r.id}:${i}`, reelId: r.id, index: i, takenAt: T0, filmId: 'solana', seed: i, blob: new Blob([new Uint8Array(1000)]) }); }
    r = markDeveloped(r, T0 + 100); await saveReel(r);
    for (let i = 0; i < 12; i++) { const p = (await getPhoto(r.id, i))!; await savePhoto({ ...p, developed: new Blob([new Uint8Array(400)]) }); }
    expect(await reelSize(r.id)).toEqual({ orig: 12000, dev: 4800 });
    await dropOriginals(r);
    expect(await reelSize(r.id)).toEqual({ orig: 0, dev: 4800 });
    expect((await getPhoto(r.id, 3))?.blob).toBeNull();
    expect((await allReels())[0].originalsDropped).toBe(true);
    expect(phase((await allReels())[0], T0 + 200)).toBe('developed');
  });
  it('no borra el original de una foto sin revelar', async () => {
    let r = loadReel(opts, T0); r = shoot(r, T0);
    await saveShot(r, { id: `${r.id}:0`, reelId: r.id, index: 0, takenAt: T0, filmId: 'solana', seed: 1, blob: new Blob(['x']) });
    await dropOriginals(r);
    expect((await getPhoto(r.id, 0))?.blob).not.toBeNull();
  });
});

describe('miniaturas', () => {
  it('se guardan por carrete, salen ordenadas y se borran con el carrete', async () => {
    await saveThumb({ id: 'tr:10', reelId: 'tr', index: 10, blob: new Blob(['a']) });
    await saveThumb({ id: 'tr:2', reelId: 'tr', index: 2, blob: new Blob(['b']) });
    await saveThumb({ id: 'otro:0', reelId: 'otro', index: 0, blob: new Blob(['c']) });
    expect((await getThumbs('tr')).map((t) => t.index)).toEqual([2, 10]);
    await removeReel('tr');
    expect(await getThumbs('tr')).toEqual([]);
    expect((await getThumbs('otro')).length).toBe(1);
    await removeReel('otro');
  });
});

describe('migración de la base de datos v1 -> v2', () => {
  it('conserva carretes y fotos existentes y añade las miniaturas', async () => {
    await closeDb();
    await new Promise<void>((ok) => { const q = indexedDB.deleteDatabase('carrete'); q.onsuccess = () => ok(); });
    await new Promise<void>((ok) => {
      const q = indexedDB.open('carrete', 1);
      q.onupgradeneeded = () => { q.result.createObjectStore('reels', { keyPath: 'id' }); q.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('reel', 'reelId'); };
      q.onsuccess = () => { const t = q.result.transaction(['reels', 'photos'], 'readwrite'); t.objectStore('reels').put({ id: 'viejo', filmId: 'solana', frames: 12, shot: 1 }); t.objectStore('photos').put({ id: 'viejo:0', reelId: 'viejo', index: 0, blob: new Blob(['x']) }); t.oncomplete = () => { q.result.close(); ok(); }; };
    });
    expect((await allReels()).map((r) => r.id)).toEqual(['viejo']);
    expect((await getPhoto('viejo', 0))?.index).toBe(0);
    expect(await getThumbs('viejo')).toEqual([]);
    await removeReel('viejo');
  });
});
