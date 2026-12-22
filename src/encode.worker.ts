// Dibuja (con giro opcional) y codifica el JPEG fuera del hilo principal para que el disparo no congele la interfaz.
const ctxw = self as any;
ctxw.onmessage = async (e: MessageEvent<{ id: number; bmp: ImageBitmap; rot: number; cw: number; ch: number; dw: number; dh: number; quality: number }>) => {
  const { id, bmp, rot, cw, ch, dw, dh, quality } = e.data;
  try {
    const c = new OffscreenCanvas(cw, ch), x = c.getContext('2d')!;
    x.imageSmoothingQuality = 'high';
    if (rot) { x.translate(cw / 2, ch / 2); x.rotate((rot * Math.PI) / 180); x.drawImage(bmp, -dw / 2, -dh / 2, dw, dh); }
    else x.drawImage(bmp, 0, 0, dw, dh);
    bmp.close();
    ctxw.postMessage({ id, blob: await c.convertToBlob({ type: 'image/jpeg', quality }) });
  } catch (err) { ctxw.postMessage({ id, error: String(err) }); }
};
