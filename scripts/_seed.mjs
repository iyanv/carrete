// Siembra dos carretes sintéticos (12 fotogramas de 1600x1200) en IndexedDB de la página.
export const seed = (p) => p.evaluate(async () => {
  const scene = (seed) => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d'); const hue = (seed * 37) % 360; const g = x.createLinearGradient(0, 0, 0, 1200); g.addColorStop(0, `hsl(${hue},40%,25%)`); g.addColorStop(.6, `hsl(${(hue + 30) % 360},70%,60%)`); g.addColorStop(1, '#222'); x.fillStyle = g; x.fillRect(0, 0, 1600, 1200); x.fillStyle = '#0d0d12'; for (let i = 0; i < 9; i++) x.fillRect(i * 180, 1200 - (300 + ((i * 97 + seed * 41) % 400)), 140, 700); return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); };
  const db = await new Promise((res) => { const q = indexedDB.open('carrete'); q.onsuccess = () => res(q.result); });
  const put = (s, v) => new Promise((res) => { const t = db.transaction(s, 'readwrite'); t.objectStore(s).put(v); t.oncomplete = res; });
  const now = Date.now();
  const mk = async (id, filmId, frames, ready) => { await put('reels', { id, filmId, frames, delayMs: 3600000, stamp: filmId === 'solana', seed: 12345 + frames, shot: frames, loadedAt: now - 9e6, finishedAt: now - 8e6, readyAt: ready }); for (let i = 0; i < frames; i++) await put('photos', { id: `${id}:${i}`, reelId: id, index: i, takenAt: now - 8e6 - i * 60000, filmId, seed: (i + 1) * 7919 + frames, blob: await scene(i) }); };
  await mk('rlisto', 'filamento', 12, now - 1000);
  await mk('respera', 'solana', 12, now + 3 * 3600000 + 125000);
});
