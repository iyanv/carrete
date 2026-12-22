// EXIF mínimo (orientación normal + fecha original). Sin GPS ni nada más.
const pad = (n: number) => String(n).padStart(2, '0');

export function exifSegment(date: number): Uint8Array<ArrayBuffer> {
  const d = new Date(date);
  const dt = `${d.getFullYear()}:${pad(d.getMonth() + 1)}:${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}\0`;
  // TIFF big-endian: cabecera(8) + IFD0(2+2*12+4=30) + ExifIFD(2+12+4=18) + cadena(20)
  const t = new DataView(new ArrayBuffer(8 + 30 + 18 + 20));
  t.setUint16(0, 0x4d4d); t.setUint16(2, 42); t.setUint32(4, 8);
  let o = 8;
  t.setUint16(o, 2); o += 2;
  t.setUint16(o, 0x0112); t.setUint16(o + 2, 3); t.setUint32(o + 4, 1); t.setUint16(o + 8, 1); o += 12; // Orientation = 1
  t.setUint16(o, 0x8769); t.setUint16(o + 2, 4); t.setUint32(o + 4, 1); t.setUint32(o + 8, 38); o += 12; // -> ExifIFD
  t.setUint32(o, 0); o += 4;
  t.setUint16(o, 1); o += 2; // ExifIFD @38
  t.setUint16(o, 0x9003); t.setUint16(o + 2, 2); t.setUint32(o + 4, 20); t.setUint32(o + 8, 56); o += 12; // DateTimeOriginal -> @56
  t.setUint32(o, 0); o += 4;
  for (let i = 0; i < 20; i++) t.setUint8(o + i, dt.charCodeAt(i));
  const body = new Uint8Array(t.buffer), len = 2 + 6 + body.length;
  const seg = new Uint8Array(2 + len);
  seg.set([0xff, 0xe1, len >> 8, len & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]); seg.set(body, 10);
  return seg;
}

/** Inserta el EXIF tras SOI (y tras JFIF si está). Si no es un JPEG, devuelve el blob tal cual. */
export async function withExif(jpeg: Blob, date: number): Promise<Blob> {
  const head = new Uint8Array(await jpeg.slice(0, 22).arrayBuffer());
  if (head[0] !== 0xff || head[1] !== 0xd8) return jpeg;
  let at = 2;
  if (head[2] === 0xff && head[3] === 0xe0) at = 4 + ((head[4] << 8) | head[5]);
  return new Blob([jpeg.slice(0, at), exifSegment(date), jpeg.slice(at)], { type: 'image/jpeg' });
}
