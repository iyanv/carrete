// Panel de diagnóstico. Nunca incluye fotos ni su contenido.
import { diag } from './camera';
import { add, h } from './dom';
import { storageInfo } from './storage';
import { BROWSER_ES, OS_ES, platform, readCaps } from './platform';

export const BUILD = __BUILD__;
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;

export async function diagText(): Promise<string> {
  const s = await storageInfo().catch(() => ({ persisted: false, usage: 0, quota: 0 }));
  const pl = platform(), caps = readCaps(), yn = (b: boolean) => (b ? 'sí' : 'no');
  const st = diag.settings;
  const rows: [string, string][] = [
    ['Versión', BUILD],
    ['Sistema detectado', OS_ES[pl.os]],
    ['Navegador detectado', BROWSER_ES[pl.browser]],
    ['Modo', pl.pwa ? 'PWA instalada (standalone)' : 'Pestaña del navegador'],
    ['Navegador integrado', pl.inApp ? `sí (${pl.inApp})` : 'no'],
    ['Capacidades del navegador', `cámara=${yn(caps.camera)} compartir archivos=${yn(caps.shareFiles)} descarga=${yn(caps.download)} service worker=${yn(caps.serviceWorker)} almacenamiento persistente=${yn(caps.persist)} instalable (beforeinstallprompt)=${yn(caps.installPrompt)}`],
    ['Service worker', navigator.serviceWorker?.controller ? 'activo' : 'no controla esta página'],
    ['User agent', navigator.userAgent],
    ['Pantalla', `${innerWidth}x${innerHeight} @${devicePixelRatio}x`],
    ['Frecuencia del track', st ? `${st.frameRate ?? '?'} fps` : '—'],
    ['facingMode', st?.facingMode ?? 'desconocido'],
    ['Nivel de constraints', diag.level || '—'],
    ['Capacidades de la cámara', `torch=${diag.caps.torch} zoom=${diag.caps.zoom} enfoque=${diag.caps.focus}`],
    ['Resolución del track', st ? `${st.width}x${st.height}` : 'sin cámara abierta'],
    ['Resolución guardada', diag.capture ? `${diag.capture.w}x${diag.capture.h} (fotograma ${diag.capture.fromW}x${diag.capture.fromH}), ${mb(diag.capture.bytes)}` : '—'],
    ['Tiempo de captura', diag.capture ? `${diag.capture.ms} ms (codificado en ${diag.capture.via === 'worker' ? 'worker' : 'hilo principal'})` : '—'],
    ['Almacenamiento', s.quota ? `${mb(s.usage)} usados de ${mb(s.quota)} (${mb(s.quota - s.usage)} libres)` : 'sin estimación'],
    ['storage.persist()', s.persisted ? 'concedido' : 'NO concedido'],
    ['Último error de cámara', diag.error ? `${diag.error.name}: ${diag.error.message} (${new Date(diag.error.at).toLocaleString('es-ES')})` : 'ninguno'],
  ];
  return rows.map(([k, v]) => `${k}: ${v}`).join('\n');
}

export async function openDebug() {
  const pre = h('pre', { class: 'diag' }, await diagText());
  const copy = h('button', { class: 'btn', onclick: async () => {
    const t = await diagText();
    pre.textContent = t;
    try { await navigator.clipboard.writeText(t); copy.textContent = 'Copiado'; }
    catch { const r = document.createRange(); r.selectNodeContents(pre); getSelection()?.removeAllRanges(); getSelection()?.addRange(r); copy.textContent = 'Selecciona y copia'; }
  } }, 'Copiar diagnóstico');
  const m = h('div', { class: 'modal', role: 'dialog' }, h('div', { class: 'sheet' }, h('h2', {}, 'Diagnóstico'), pre,
    h('div', { class: 'row-btns' }, copy, h('button', { class: 'btn ghost', onclick: () => m.remove() }, 'Cerrar'))));
  add(document.body, m);
}
