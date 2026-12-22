// Máquina de estados del carrete. Funciones puras: la fase se deriva del reloj, nunca se almacena,
// así sobrevive a cierres/reinicios y "vencer mientras la app estaba cerrada" es gratis.
import { mix32 } from './rng';

export type Phase = 'shooting' | 'waiting' | 'ready' | 'developed';

export interface Reel {
  id: string;
  filmId: string;
  frames: number;
  delayMs: number;
  stamp: boolean;
  seed: number;
  shot: number;
  loadedAt: number;
  finishedAt?: number;
  readyAt?: number;
  developedAt?: number;
  originalsDropped?: boolean;
}

export const ABANDON_PHRASE = 'PERDER FOTOS';

export function loadReel(
  o: { filmId: string; frames: number; delayMs: number; stamp: boolean },
  now: number,
  rand: () => number = Math.random,
): Reel {
  if (![12, 24, 36].includes(o.frames)) throw new Error('Número de fotogramas no válido');
  return {
    id: `r${now.toString(36)}${Math.floor(rand() * 1e6).toString(36)}`,
    ...o,
    seed: Math.floor(rand() * 2 ** 32) >>> 0,
    shot: 0,
    loadedAt: now,
  };
}

export function phase(r: Reel, now: number): Phase {
  if (r.developedAt !== undefined) return 'developed';
  if (r.shot < r.frames) return 'shooting';
  return now >= (r.readyAt ?? Infinity) ? 'ready' : 'waiting';
}

export const remaining = (r: Reel) => r.frames - r.shot;
export const msUntilReady = (r: Reel, now: number) => Math.max(0, (r.readyAt ?? now) - now);
export const frameSeed = (r: Reel, index: number) => mix32(r.seed, index);

export function shoot(r: Reel, now: number): Reel {
  if (phase(r, now) !== 'shooting') throw new Error('El carrete no está en la cámara');
  const shot = r.shot + 1;
  return shot < r.frames ? { ...r, shot } : { ...r, shot, finishedAt: now, readyAt: now + r.delayMs };
}

export function markDeveloped(r: Reel, now: number): Reel {
  if (phase(r, now) !== 'ready') throw new Error('Todavía no se puede revelar');
  return { ...r, developedAt: now };
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
export const confirmAbandon = (typed: string) => norm(typed) === ABANDON_PHRASE;

/** Sólo puede haber un carrete en la cámara a la vez. */
export const cameraReel = (reels: Reel[], now: number) => reels.find((r) => phase(r, now) === 'shooting');
