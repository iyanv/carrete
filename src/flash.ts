// Flash = linterna del track de vídeo, encendida sólo durante el disparo.
export type FlashMode = 'off' | 'auto' | 'on';
export const NEXT_FLASH: Record<FlashMode, FlashMode> = { off: 'auto', auto: 'on', on: 'off' };
export const flashMode = (v: string | null): FlashMode => (v === 'auto' || v === 'on' ? v : 'off');

// shortcut: umbral fijo de luma media (0-255); la autoexposición aclara las escenas oscuras. Ajustar probando en móviles reales.
export const DARK_LUMA = 60;
const SETTLE_MS = 450; // la exposición tarda en adaptarse a la linterna

export async function grabWithFlash(
  cam: { torch: boolean; setTorch(on: boolean): Promise<void>; luma(): Promise<number | null>; grab(): Promise<Blob> },
  mode: FlashMode,
  o: { shutter(): Promise<unknown> | void; failed(): void; settle?: number },
): Promise<Blob> {
  const lit = cam.torch && (mode === 'on' || (mode === 'auto' && ((await cam.luma().catch(() => null)) ?? 255) < DARK_LUMA));
  try {
    if (lit) {
      try { await cam.setTorch(true); await new Promise((r) => setTimeout(r, o.settle ?? SETTLE_MS)); }
      catch { o.failed(); } // la foto se hace igual, pero se avisa
    }
    await o.shutter();
    return await cam.grab();
  } finally {
    if (lit) await cam.setTorch(false).catch(() => {});
  }
}
