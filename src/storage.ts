// IndexedDB: carretes (estado) y fotos (Blob original + revelado). Todo local.
import type { Reel } from './reel';

export interface Photo {
  id: string; // `${reelId}:${index}`
  reelId: string;
  index: number;
  takenAt: number;
  filmId: string;
  seed: number;
  blob: Blob | null; // null = original borrado a propósito
  developed?: Blob;
}

let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((res, rej) => {
    const rq = indexedDB.open('carrete', 2);
    rq.onupgradeneeded = () => {
      const d = rq.result; // v1 -> v2 sólo añade `thumbs`; los datos existentes no se tocan
      if (!d.objectStoreNames.contains('reels')) d.createObjectStore('reels', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos', { keyPath: 'id' }).createIndex('reel', 'reelId');
      if (!d.objectStoreNames.contains('thumbs')) d.createObjectStore('thumbs', { keyPath: 'id' }).createIndex('reel', 'reelId');
    };
    rq.onsuccess = () => { rq.result.onversionchange = () => { rq.result.close(); dbp = null; }; res(rq.result); };
    rq.onerror = () => { dbp = null; rej(rq.error); };
  });
  return dbp;
}

/** Cierra la conexión (tests: simula recargar la página). */
export async function closeDb() {
  if (dbp) (await dbp).close();
  dbp = null;
}

async function run<T>(stores: string[], write: boolean, fn: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(stores, write ? 'readwrite' : 'readonly');
    let rq: IDBRequest<T> | void;
    try { rq = fn(tx); } catch (e) { tx.abort(); rej(e); return; } // nada a medias
    tx.oncomplete = () => res(rq ? rq.result : (undefined as T));
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
}

export const allReels = () => run<Reel[]>(['reels'], false, (tx) => tx.objectStore('reels').getAll());
export const saveReel = (r: Reel) => run(['reels'], true, (tx) => { tx.objectStore('reels').put(r); });

/** Foto y contador en una sola transacción: nunca queda un carrete contando fotos que no existen. */
export const saveShot = (r: Reel, p: Photo) =>
  run(['reels', 'photos'], true, (tx) => { tx.objectStore('photos').put(p); tx.objectStore('reels').put(r); });

export const getPhoto = (reelId: string, index: number) =>
  run<Photo | undefined>(['photos'], false, (tx) => tx.objectStore('photos').get(`${reelId}:${index}`));
export const savePhoto = (p: Photo) => run(['photos'], true, (tx) => { tx.objectStore('photos').put(p); });

export const photoCount = (reelId: string) =>
  run<number>(['photos'], false, (tx) => tx.objectStore('photos').index('reel').count(reelId));

/** Miniatura (JPEG pequeño) de un fotograma revelado: se genera una vez y la lista del carrete no lee las fotos completas. */
export interface Thumb { id: string; reelId: string; index: number; blob: Blob }
export const saveThumb = (t: Thumb) => run(['thumbs'], true, (tx) => { tx.objectStore('thumbs').put(t); });
export const getThumbs = (reelId: string) =>
  run<Thumb[]>(['thumbs'], false, (tx) => tx.objectStore('thumbs').index('reel').getAll(IDBKeyRange.only(reelId))).then((a) => a.sort((x, y) => x.index - y.index));

export const removeReel = (id: string) =>
  run(['reels', 'photos', 'thumbs'], true, (tx) => {
    tx.objectStore('reels').delete(id);
    const tc = tx.objectStore('thumbs').index('reel').openKeyCursor(IDBKeyRange.only(id));
    tc.onsuccess = () => { const c = tc.result; if (c) { tx.objectStore('thumbs').delete(c.primaryKey); c.continue(); } };
    const cur = tx.objectStore('photos').index('reel').openKeyCursor(IDBKeyRange.only(id));
    cur.onsuccess = () => {
      const c = cur.result;
      if (c) { tx.objectStore('photos').delete(c.primaryKey); c.continue(); }
    };
  });

export async function storageInfo() {
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  const e = await navigator.storage?.estimate?.();
  return { persisted, usage: e?.usage ?? 0, quota: e?.quota ?? 0 };
}
export const requestPersist = () => navigator.storage?.persist?.().catch(() => false);

/** Bytes ocupados por originales y revelados de un carrete. */
export const reelSize = (reelId: string) =>
  run<{ orig: number; dev: number }>(['photos'], false, (tx) => {
    const t = { orig: 0, dev: 0 };
    const cur = tx.objectStore('photos').index('reel').openCursor(IDBKeyRange.only(reelId));
    cur.onsuccess = () => {
      const c = cur.result;
      if (!c) return;
      const p = c.value as Photo;
      t.orig += p.blob?.size ?? 0; t.dev += p.developed?.size ?? 0;
      c.continue();
    };
    // run() lee `.result` al completar la transacción
    return { get result() { return t; } } as unknown as IDBRequest<{ orig: number; dev: number }>;
  });

/** Borra los originales de un carrete revelado. Sólo si todos tienen su revelado. */
export const dropOriginals = (r: Reel) =>
  run(['reels', 'photos'], true, (tx) => {
    const cur = tx.objectStore('photos').index('reel').openCursor(IDBKeyRange.only(r.id));
    cur.onsuccess = () => {
      const c = cur.result;
      if (!c) { tx.objectStore('reels').put({ ...r, originalsDropped: true }); return; }
      const p = c.value as Photo;
      if (p.developed) c.update({ ...p, blob: null });
      c.continue();
    };
  });
