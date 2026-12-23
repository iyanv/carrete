// Cámara trasera vía getUserMedia. Vista previa neutra; captura = fotograma de vídeo a máxima resolución.
export type CamErrorKind = 'denied' | 'busy' | 'none' | 'other';
export class CamError extends Error { constructor(public kind: CamErrorKind, msg: string) { super(msg); } }

export interface Cam {
  torch: boolean;
  setTorch(on: boolean): Promise<void>;
  focusAt(x: number, y: number): Promise<boolean>;
  grab(turn?: number): Promise<Blob>;
  luma(): Promise<number | null>;
  isBlack(): Promise<boolean>;
  healthy(): boolean;
  onEnded(fn: () => void): void;
  stop(): void;
}

export const MAX_SAVED_EDGE = 4032; // lado largo de un sensor de 12 MP: no se reduce lo que entrega la cámara
export const ORIGINAL_QUALITY = 0.92;

/** Estado para el panel de diagnóstico (sin fotos). */
export const diag = {
  level: '', // nivel de constraints que funcionó
  error: null as null | { name: string; message: string; at: number },
  settings: null as null | MediaTrackSettings,
  caps: { torch: false, zoom: false, focus: false },
  capture: null as null | { bytes: number; w: number; h: number; fromW: number; fromH: number; ms: number; via: 'worker' | 'main' }, // w/h = guardado; from = fotograma del track
};

/** Escalera de constraints: se baja un peldaño con cada OverconstrainedError. Siempre prefiere la trasera. */
export const LEVELS: { label: string; video: MediaTrackConstraints | true }[] = [
  { label: '4032x3024 trasera', w: 4032, h: 3024 }, { label: '3264x2448 trasera', w: 3264, h: 2448 }, { label: '2560x1920 trasera', w: 2560, h: 1920 },
  { label: '1920x1440 trasera', w: 1920, h: 1440 }, { label: '1280x960 trasera', w: 1280, h: 960 },
  { label: 'trasera sin resolución' }, { label: 'cualquier cámara' },
].map((l: { label: string; w?: number; h?: number }, i, a) => ({
  label: l.label,
  video: i === a.length - 1 ? true : { facingMode: { ideal: 'environment' }, frameRate: { ideal: 30 }, ...(l.w ? { width: { ideal: l.w }, height: { ideal: l.h } } : {}) },
}));

type GUM = (c: MediaStreamConstraints) => Promise<MediaStream>;
export async function acquire(gum: GUM): Promise<{ stream: MediaStream; level: string }> {
  let last: unknown;
  for (const l of LEVELS) {
    try { return { stream: await gum({ video: l.video, audio: false }), level: l.label }; }
    catch (e) {
      last = e;
      const n = (e as { name?: string }).name;
      if (n !== 'OverconstrainedError' && n !== 'ConstraintNotSatisfiedError') break;
    }
  }
  throw last;
}

/**
 * Grados a girar el fotograma antes de guardarlo. Como en un carrete, la foto va en las coordenadas de la cámara, no del mundo:
 * hecha con el móvil tumbado queda girada 90°. `turn` = contragiro de la pantalla (0 si el navegador no la ha girado).
 */
export function saveRotation(w: number, h: number, portraitUI: boolean, turn: number, angle: number): number {
  if (turn && w > h) return -turn;
  return (w > h) === portraitUI ? (angle === 270 ? -90 : 90) : 0;
}

export async function openCamera(video: HTMLVideoElement): Promise<Cam> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CamError('other', 'Este navegador no ofrece cámara (¿falta HTTPS?).');
  let stream: MediaStream | null = null, last: unknown;
  try {
    const r = await acquire((c) => navigator.mediaDevices.getUserMedia(c));
    stream = r.stream; diag.level = r.level;
  } catch (e) { last = e; }
  if (!stream) {
    const n = (last as DOMException)?.name;
    diag.error = { name: n ?? 'Error', message: (last as Error)?.message ?? String(last), at: Date.now() };
    if (n === 'NotAllowedError' || n === 'SecurityError') throw new CamError('denied', 'Permiso de cámara denegado.');
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError') throw new CamError('none', 'No se encontró ninguna cámara.');
    if (n === 'NotReadableError' || n === 'AbortError') throw new CamError('busy', 'La cámara está ocupada por otra app.');
    throw new CamError('other', 'No se pudo abrir la cámara.');
  }
  const track = stream.getVideoTracks()[0];
  video.srcObject = stream; video.muted = true; video.playsInline = true;
  await video.play().catch(() => {});
  const caps = (track.getCapabilities?.() ?? {}) as Record<string, any>;
  // Si el navegador anuncia más resolución de la que dio, se pide el máximo (iOS suele ignorarlo; Android sí lo sube)
  try {
    const cw = caps.width?.max as number | undefined, ch = caps.height?.max as number | undefined, st = track.getSettings?.() ?? {};
    if (cw && ch && (st.width ?? 0) * (st.height ?? 0) < cw * ch) {
      await track.applyConstraints({ width: { ideal: cw }, height: { ideal: ch } });
      diag.level += ' → máx. del sensor';
    }
  } catch { /* se queda con lo que ya hay */ }
  const zc = caps.zoom;
  diag.settings = track.getSettings?.() ?? null;
  diag.caps = { torch: !!caps.torch, zoom: !!(zc && zc.max > zc.min), focus: !!caps.focusMode };
  let lastT = -1;
  const probe = document.createElement('canvas'); probe.width = probe.height = 8;
  const pctx = probe.getContext('2d')!; // sin willReadFrequently: el lienzo en CPU obligaba a bajar el fotograma completo del vídeo para mirar 8x8 píxeles
  const apply = (c: Record<string, unknown>) => track.applyConstraints({ advanced: [c as MediaTrackConstraintSet] });

  async function luma(): Promise<number | null> {
    if (!video.videoWidth) return null;
    // el bitmap de 8x8 lo reescala el navegador fuera del hilo principal; dibujar el vídeo entero en un canvas bloqueaba ~200 ms
    const bmp = await createImageBitmap(video, { resizeWidth: 8, resizeHeight: 8, resizeQuality: 'low' }).catch(() => null);
    if (!bmp) { pctx.drawImage(video, 0, 0, 8, 8); } else { pctx.drawImage(bmp, 0, 0); bmp.close(); }
    const d = pctx.getImageData(0, 0, 8, 8).data;
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
    return s / 192;
  }

  return {
    luma,
    torch: !!caps.torch,
    async setTorch(on) {
      await apply({ torch: on });
      // «advanced» no rechaza lo que no puede cumplir: se comprueba lo que quedó aplicado
      if (on && (track.getSettings?.() as { torch?: boolean } | undefined)?.torch === false) throw new Error('torch');
    },
    async focusAt(x, y) {
      if (!caps.focusMode && !('pointsOfInterest' in (track.getSettings?.() ?? {}))) return false;
      try { await apply({ pointsOfInterest: [{ x, y }], focusMode: 'single-shot', exposureMode: 'single-shot' }); return true; }
      catch { return false; }
    },
    async grab(turn = 0) {
      const t0 = performance.now();
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) throw new Error('El vídeo aún no está listo');
      const rot = saveRotation(w, h, innerHeight > innerWidth, turn, screen.orientation?.angle ?? 0);
      // Se guarda como mucho a MAX_SAVED_EDGE de lado largo; si el track entrega menos, no se escala hacia arriba
      const k = Math.min(1, MAX_SAVED_EDGE / Math.max(w, h)), sw = Math.round(w * k), sh = Math.round(h * k);
      // Instantánea inmediata del fotograma (sin reescalar aquí: pedir el resize al crear el bitmap cuesta más) y el resto en un worker
      const src: CanvasImageSource = await createImageBitmap(video).catch(() => video);
      const fromBitmap = src !== (video as CanvasImageSource);
      const [cw, ch] = rot ? [sh, sw] : [sw, sh];
      let out: Blob | null = null;
      if (fromBitmap) {
        // Dibujo + codificación JPEG en un worker; si no hay worker/OffscreenCanvas, se hace aquí
        out = await encodeInWorker(src as ImageBitmap, rot, cw, ch, sw, sh, ORIGINAL_QUALITY).catch(() => null);
      }
      const via = out ? 'worker' : 'main';
      if (!out) {
        const cv = document.createElement('canvas'); [cv.width, cv.height] = [cw, ch];
        const ctx = cv.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
        if (rot) { ctx.translate(cw / 2, ch / 2); ctx.rotate((rot * Math.PI) / 180); }
        if (rot) ctx.drawImage(src, -sw / 2, -sh / 2, sw, sh); else ctx.drawImage(src, 0, 0, sw, sh);
        out = await new Promise<Blob>((ok, no) => cv.toBlob((x) => (x ? ok(x) : no(new Error('toBlob'))), 'image/jpeg', ORIGINAL_QUALITY));
        cv.width = cv.height = 0; // libera el búfer del canvas
      }
      if (fromBitmap) try { (src as ImageBitmap).close(); } catch { /* ya transferido al worker */ }
      diag.capture = { bytes: out.size, w: cw, h: ch, fromW: rot ? h : w, fromH: rot ? w : h, ms: Math.round(performance.now() - t0), via };
      return out;
    },
    async isBlack() { const l = await luma(); return l === null || l === 0; },
    healthy() {
      const adv = video.currentTime !== lastT; lastT = video.currentTime;
      return track.readyState === 'live' && adv && !video.ended;
    },
    onEnded: (fn) => { track.onended = fn; },
    stop() { stream!.getTracks().forEach((t) => t.stop()); video.srcObject = null; },
  };
}

let worker: Worker | null | undefined, seq = 0;
/** Crea el worker de codificación al abrir la cámara (en reposo), para que el primer disparo no pague su arranque. */
export function warmEncoder() {
  if (worker !== undefined) return;
  try { worker = typeof OffscreenCanvas === 'undefined' ? null : new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }); }
  catch { worker = null; }
}
/** Codifica un bitmap a JPEG en el worker (lo usa también el revelado). Rechaza si no hay worker. */
export const encodeBitmap = (bmp: ImageBitmap, w: number, h: number, quality: number) => encodeInWorker(bmp, 0, w, h, w, h, quality);
function encodeInWorker(bmp: ImageBitmap, rot: number, cw: number, ch: number, dw: number, dh: number, quality: number): Promise<Blob> {
  if (worker === undefined) {
    try { worker = typeof OffscreenCanvas === 'undefined' ? null : new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module' }); }
    catch { worker = null; }
  }
  const w = worker;
  if (!w) return Promise.reject(new Error('sin worker'));
  return new Promise((ok, no) => {
    const id = ++seq;
    const done = (e: MessageEvent) => {
      if (e.data.id !== id) return;
      w.removeEventListener('message', done); w.removeEventListener('error', fail);
      e.data.error ? no(new Error(e.data.error)) : ok(e.data.blob);
    };
    const fail = () => { w.removeEventListener('message', done); worker = null; no(new Error('worker')); };
    w.addEventListener('message', done); w.addEventListener('error', fail, { once: true });
    w.postMessage({ id, bmp, rot, cw, ch, dw, dh, quality }, [bmp]);
  });
}

let ac: AudioContext | undefined, clickBuf: AudioBuffer | undefined;
/** Crea el contexto de audio y el sonido una sola vez (al activar la cámara, tras un gesto), no en el primer disparo. */
export function warmClick() {
  try {
    ac ??= new AudioContext();
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    if (!clickBuf) {
      const n = Math.round(ac.sampleRate * 0.05), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
      clickBuf = buf;
    }
  } catch { /* sin audio: no pasa nada */ }
}
/** Clic de obturador sintético, discreto. */
export function click() {
  try {
    warmClick();
    if (!ac || !clickBuf) return;
    const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1800; g.gain.value = 0.25;
    s.buffer = clickBuf; s.connect(f).connect(g).connect(ac.destination); s.start();
  } catch { /* sin audio */ }
}
