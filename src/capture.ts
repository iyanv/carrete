// Disparo: un solo guardado a la vez, y foto + contador en una transacción (ver storage.saveShot).
import { frameSeed, phase, shoot, type Reel } from './reel';
import type { Photo } from './storage';

export function createShooter(o: {
  reel: Reel;
  grab: () => Promise<Blob>;
  save: (r: Reel, p: Photo) => Promise<unknown>;
  now?: () => number;
}) {
  let reel = o.reel, busy = false;
  return {
    get reel() { return reel; },
    get busy() { return busy; },
    /** Devuelve el carrete nuevo, o null si había un disparo en curso. Si falla algo, el carrete no avanza. */
    async fire(): Promise<Reel | null> {
      if (busy) return null;
      busy = true;
      try {
        const now = (o.now ?? Date.now)(), idx = reel.shot;
        if (phase(reel, now) !== 'shooting') throw new Error('El carrete no está en la cámara');
        const blob = await o.grab(), next = shoot(reel, now);
        await o.save(next, { id: `${reel.id}:${idx}`, reelId: reel.id, index: idx, takenAt: now, filmId: reel.filmId, seed: frameSeed(reel, idx), blob });
        reel = next;
        return reel;
      } finally { busy = false; }
    },
  };
}
