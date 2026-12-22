// Detección de sistema, navegador y capacidades. Sólo para elegir textos e instrucciones: las funciones dependen de las capacidades reales
// (`readCaps`), nunca del nombre del sistema. Sin librerías de fingerprinting ni analíticas: lee el user agent, userAgentData y matchMedia.
export type OS = 'ios' | 'ipados' | 'android' | 'desktop' | 'other';
export type Browser = 'safari' | 'chrome' | 'firefox' | 'edge' | 'samsung' | 'other';
export type InApp = 'instagram' | 'facebook' | 'twitter' | 'tiktok' | 'whatsapp' | 'telegram' | 'webview' | null;

export interface Env {
  ua: string;
  maxTouchPoints: number;
  uaData?: { platform?: string; brands?: { brand: string; version: string }[] };
  iosStandalone?: boolean; // navigator.standalone (Safari en iOS)
  displayStandalone: boolean; // matchMedia('(display-mode: standalone)')
}
export interface Platform { os: OS; browser: Browser; inApp: InApp; pwa: boolean; mobile: boolean; apple: boolean }
export interface Caps { camera: boolean; shareFiles: boolean; download: boolean; serviceWorker: boolean; persist: boolean; installPrompt: boolean }

const APPS: [RegExp, Exclude<InApp, 'webview' | null>][] = [
  [/Instagram/i, 'instagram'], [/FBAN|FBAV|FB_IAB|FBIOS/, 'facebook'], [/Twitter(?!bot)/i, 'twitter'],
  [/musical_ly|TikTok|Bytedance/i, 'tiktok'], [/WhatsApp/i, 'whatsapp'], [/Telegram/i, 'telegram'],
];

export function detect(e: Env): Platform {
  const ua = e.ua, plat = e.uaData?.platform;
  let os: OS = 'other';
  if (/iPhone|iPod/.test(ua)) os = 'ios';
  else if (/iPad/.test(ua)) os = 'ipados';
  else if (/Macintosh/.test(ua) && e.maxTouchPoints > 1) os = 'ipados'; // iPadOS se presenta como Mac
  else if (/Android/.test(ua) || plat === 'Android') os = 'android';
  else if (/Windows|Macintosh|X11|Linux|CrOS/.test(ua) || (plat && /Windows|macOS|Linux|Chrome OS/.test(plat))) os = 'desktop';
  const apple = os === 'ios' || os === 'ipados', mobile = apple || os === 'android';
  const pwa = e.iosStandalone === true || e.displayStandalone;
  const brands = (e.uaData?.brands ?? []).map((b) => b.brand);

  let inApp: InApp = null;
  for (const [re, name] of APPS) if (re.test(ua)) { inApp = name; break; }
  if (!inApp && !pwa) {
    if (os === 'android' && /; wv\)/.test(ua)) inApp = 'webview';
    if (apple && !/Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) inApp = 'webview'; // WKWebView sin el token Safari/
  }

  let browser: Browser = 'other';
  if (apple) browser = /CriOS/.test(ua) ? 'chrome' : /FxiOS/.test(ua) ? 'firefox' : /EdgiOS/.test(ua) ? 'edge' : /OPiOS|OPT\//.test(ua) ? 'other' : pwa || /Safari\//.test(ua) ? 'safari' : 'other';
  else if (/SamsungBrowser/.test(ua) || brands.includes('Samsung Internet')) browser = 'samsung';
  else if (/EdgA|Edg\//.test(ua) || brands.includes('Microsoft Edge')) browser = 'edge';
  else if (/Firefox|Fennec/.test(ua)) browser = 'firefox';
  else if (/OPR\/|Opera/.test(ua)) browser = 'other';
  else if (/Chrome\/|Chromium/.test(ua)) browser = 'chrome';
  else if (/Safari\//.test(ua)) browser = 'safari';
  if (inApp && inApp !== 'webview' && apple) browser = 'other';
  return { os, browser, inApp, pwa, mobile, apple };
}

export function readEnv(): Env {
  const n = navigator as Navigator & { standalone?: boolean; userAgentData?: Env['uaData'] };
  return { ua: n.userAgent, maxTouchPoints: n.maxTouchPoints ?? 0, uaData: n.userAgentData, iosStandalone: n.standalone, displayStandalone: matchMedia('(display-mode: standalone)').matches };
}

let deferred: any = null;
if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); deferred = ev; });
  addEventListener('appinstalled', () => { deferred = null; });
}
/** Capacidades reales del navegador actual. */
export function readCaps(): Caps {
  let shareFiles = false;
  try { shareFiles = !!navigator.canShare?.({ files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] }); } catch { /* sin compartir */ }
  return {
    camera: !!navigator.mediaDevices?.getUserMedia, shareFiles, download: 'download' in HTMLAnchorElement.prototype,
    serviceWorker: 'serviceWorker' in navigator, persist: !!navigator.storage?.persist, installPrompt: !!deferred,
  };
}
/** Lanza el aviso de instalación nativo (sólo existe si el navegador disparó beforeinstallprompt). */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const d = deferred; deferred = null;
  await d.prompt(); return (await d.userChoice)?.outcome === 'accepted';
}

let cached: Platform | null = null;
export const platform = () => (cached ??= detect(readEnv()));
/** Sólo para pruebas y capturas: fuerza una plataforma simulada. */
export const setPlatform = (p: Platform | null) => { cached = p; };

export const OS_ES: Record<OS, string> = { ios: 'iOS (iPhone)', ipados: 'iPadOS', android: 'Android', desktop: 'Escritorio', other: 'Otro' };
export const BROWSER_ES: Record<Browser, string> = { safari: 'Safari', chrome: 'Chrome', firefox: 'Firefox', edge: 'Edge', samsung: 'Samsung Internet', other: 'Otro' };
