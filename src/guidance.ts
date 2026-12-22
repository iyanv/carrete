// Textos e instrucciones según plataforma. Funciones puras (testeables): reciben la plataforma y las capacidades ya detectadas.
import type { Caps, InApp, Platform } from './platform';

export interface Guide { title: string; steps: string[]; notes: string[]; copyLink: boolean; install: boolean }

const APP_NAME: Record<Exclude<InApp, null>, string> = { instagram: 'Instagram', facebook: 'Facebook', twitter: 'X', tiktok: 'TikTok', whatsapp: 'WhatsApp', telegram: 'Telegram', webview: 'esta app' };
const device = (p: Platform) => (p.os === 'ipados' ? 'iPad' : p.os === 'ios' ? 'iPhone' : p.os === 'android' ? 'Android' : 'el ordenador');
/** El navegador recomendado cuando el actual no sirve: Safari en iOS/iPadOS, Chrome en Android. */
export const fallbackBrowser = (p: Platform) => (p.apple ? 'Safari' : p.os === 'android' ? 'Chrome' : 'otro navegador');

const KEEP = 'Instalada, el sistema conserva mejor tus fotos y no las borra por inactividad.';

export function installGuide(p: Platform, caps: Pick<Caps, 'installPrompt'>): Guide | null {
  if (p.pwa) return null; // ya instalada: nada que instalar
  const g = (title: string, steps: string[], o: Partial<Guide> = {}): Guide => ({ title, steps, notes: [], copyLink: false, install: false, ...o });
  if (p.inApp && p.mobile) {
    const web = fallbackBrowser(p);
    return g(`Abre Carrete en ${web}`, [
      `Este navegador integrado (${APP_NAME[p.inApp]}) no sirve para instalar ni para usar la cámara con fiabilidad.`,
      `Copia el enlace con el botón de abajo y pégalo en ${web}.`,
      p.apple ? 'Allí: Compartir → «Añadir a pantalla de inicio».' : 'Allí: menú ⋮ → «Instalar aplicación» o «Añadir a pantalla de inicio».',
    ], { copyLink: true });
  }
  if (p.apple) {
    if (p.browser === 'safari') return g(`Instalar en el ${device(p)}`, [
      p.os === 'ipados' ? 'Toca Compartir (el cuadrado con la flecha, arriba a la derecha).' : 'Toca Compartir (el cuadrado con la flecha, abajo).',
      'Elige «Añadir a pantalla de inicio».', 'Abre Carrete desde su icono.',
    ], { notes: [KEEP] });
    return g(`Instalar en el ${device(p)}`, [
      'En iOS la instalación completa se hace desde Safari.',
      'Copia el enlace con el botón de abajo y ábrelo en Safari.',
      'Allí: Compartir → «Añadir a pantalla de inicio».',
    ], { copyLink: true, notes: [KEEP] });
  }
  if (p.os === 'android') {
    const steps: Record<string, string[]> = {
      chrome: ['Abre el menú ⋮ de Chrome.', 'Toca «Instalar aplicación» o «Añadir a pantalla de inicio», según lo que Chrome muestre.', 'Abre Carrete desde su icono.'],
      edge: ['Abre el menú ≡ de Edge.', 'Toca «Añadir al teléfono» (o «Instalar aplicación»).', 'Abre Carrete desde su icono.'],
      samsung: ['Abre el menú ≡ de Samsung Internet.', 'Toca «Añadir página a» y elige «Pantalla de inicio» (o «Instalar aplicación» si aparece).', 'Abre Carrete desde su icono.'],
      firefox: ['Abre el menú ⋮ de Firefox.', 'Toca «Instalar».', 'Abre Carrete desde su icono.'],
      other: ['Abre el menú del navegador.', 'Busca «Instalar aplicación» o «Añadir a pantalla de inicio».', 'Abre Carrete desde su icono.'],
    };
    if (caps.installPrompt) return g('Instalar en Android', ['Toca «Instalar Carrete» y confirma.'], { install: true, notes: [KEEP] });
    return g('Instalar en Android', steps[p.browser] ?? steps.other, { notes: [KEEP] });
  }
  return g('Carrete en el ordenador', [], {
    notes: ['Carrete está pensado para el móvil: allí tiene la cámara trasera y su sitio en la pantalla de inicio. Puedes seguir aquí para probarlo.'], install: caps.installPrompt,
  });
}

export interface CamHelp { text: string; copyLink: boolean }
export type CamKind = 'denied' | 'none' | 'busy' | 'other';

export function cameraHelp(p: Platform, kind: CamKind, base: string): CamHelp {
  const web = fallbackBrowser(p);
  if (p.inApp && p.mobile) return { copyLink: true, text: `${base} El navegador integrado de ${APP_NAME[p.inApp]} no deja usar la cámara de forma fiable: copia el enlace y ábrelo en ${web}.` };
  if (kind === 'busy') return { copyLink: false, text: `${base} Cierra la otra app que la usa y vuelve a intentarlo.` };
  if (kind === 'none') return { copyLink: false, text: p.mobile ? base : `${base} Conecta una cámara o abre Carrete en el móvil.` };
  if (kind === 'denied') {
    let how: string;
    if (p.apple) {
      if (p.pwa) how = 'Ve a Ajustes › Safari › Cámara y elige «Preguntar» o «Permitir»; luego cierra y abre Carrete.';
      else if (p.browser === 'safari') how = 'Toca «aA» en la barra de direcciones → «Configuración del sitio web» → Cámara → «Permitir» (o Ajustes › Safari › Cámara).';
      else how = `Ve a Ajustes › ${p.browser === 'chrome' ? 'Chrome' : p.browser === 'firefox' ? 'Firefox' : p.browser === 'edge' ? 'Edge' : 'tu navegador'} y activa Cámara. Si sigue fallando, abre el enlace en Safari.`;
    } else if (p.os === 'android') {
      if (p.pwa) how = 'Mantén pulsado el icono de Carrete → «Información de la app» → Permisos → Cámara → «Permitir».';
      else if (p.browser === 'samsung') how = 'Menú ≡ → Ajustes → «Sitios y descargas» → «Permisos del sitio» → Cámara, y permite este sitio.';
      else if (p.browser === 'firefox') how = 'Toca el candado junto a la dirección → Permisos → Cámara → «Permitir».';
      else how = 'Toca el candado (o el icono de ajustes) junto a la dirección → Permisos → Cámara → «Permitir».';
    } else how = 'Pulsa el icono de cámara o el candado de la barra de direcciones y permite la cámara para este sitio.';
    return { copyLink: false, text: `${base} ${how} Después vuelve a intentarlo.` };
  }
  // otros fallos: si está instalada y falla, probar desde el navegador del sistema
  const tail = p.pwa && p.mobile ? ` Si instalaste la app y sigue fallando, ábrela en ${web}: tu carrete en curso no se pierde.` : '';
  return { copyLink: false, text: base + tail };
}

export interface ExportGuide { share: boolean; download: boolean; hint: string }
/** Qué acciones de exportación funcionan de verdad aquí, y la frase que las explica. */
export function exportGuide(p: Platform, caps: Pick<Caps, 'shareFiles' | 'download'>): ExportGuide {
  const share = caps.shareFiles, download = caps.download && !(p.apple && share); // en iOS con compartir, «Compartir» ya guarda en Fotos o Archivos
  const web = fallbackBrowser(p);
  let hint = '';
  if (p.inApp && p.mobile) hint = `Este navegador integrado puede no dejar guardar: abre el enlace en ${web}.`;
  else if (p.apple) hint = share ? 'Compartir → «Guardar imagen» para Fotos, o «Guardar en Archivos».' : download ? 'Descargar la guarda en Archivos.' : 'Mantén pulsada la imagen y elige «Guardar en Fotos».';
  else if (p.os === 'android') hint = share && download ? 'Descargar la guarda en Descargas; con Compartir puedes enviarla o guardarla en otra app.' : share ? 'Con Compartir puedes enviarla o guardarla en otra app.' : download ? 'Descargar la guarda en Descargas.' : '';
  else hint = download ? 'Descargar la guarda en tu carpeta de descargas.' : '';
  return { share, download, hint };
}

/** Texto del aviso de almacenamiento sin proteger de la estantería. */
export const storageBanner = (p: Platform) => (p.pwa || !p.mobile ? 'Almacenamiento sin proteger' : 'Almacenamiento sin proteger · cómo instalar la app');
