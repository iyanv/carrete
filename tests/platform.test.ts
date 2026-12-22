import { describe, expect, it } from 'vitest';
import { cameraHelp, exportGuide, fallbackBrowser, installGuide, storageBanner } from '../src/guidance';
import { detect, type Env } from '../src/platform';

const env = (ua: string, o: Partial<Env> = {}): Env => ({ ua, maxTouchPoints: 5, displayStandalone: false, ...o });
const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1',
  ipadMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  iphonePwa: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.6312.99 Mobile Safari/537.36',
  androidSamsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:124.0) Gecko/124.0 Firefox/124.0',
  desktopChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  desktopSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  igIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 Instagram 330.0.0.20.113 (iPhone14,5; iOS 17_4; es_ES; es-ES; scale=3.00; 1170x2532; 123456789)',
  igAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UP1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/123.0.6312.99 Mobile Safari/537.36 Instagram 330.0.0.38.88 Android (34/14; 420dpi; 1080x2400; Google/google; Pixel 8; shiba; shiba; es_ES; 123456789)',
};

describe('detección', () => {
  const d = (ua: string, o?: Partial<Env>) => detect(env(ua, o));
  it('iPhone Safari', () => expect(d(UA.iphoneSafari)).toMatchObject({ os: 'ios', browser: 'safari', inApp: null, pwa: false, mobile: true, apple: true }));
  it('iPhone Chrome', () => expect(d(UA.iphoneChrome)).toMatchObject({ os: 'ios', browser: 'chrome', inApp: null }));
  it('iPad Safari con UA de Mac (táctil)', () => expect(d(UA.ipadMac)).toMatchObject({ os: 'ipados', browser: 'safari', apple: true }));
  it('Mac de escritorio con Safari no es iPad', () => expect(d(UA.desktopSafari, { maxTouchPoints: 0 })).toMatchObject({ os: 'desktop', browser: 'safari', mobile: false }));
  it('Android Chrome', () => expect(d(UA.androidChrome)).toMatchObject({ os: 'android', browser: 'chrome', inApp: null }));
  it('Android Samsung Internet', () => expect(d(UA.androidSamsung)).toMatchObject({ os: 'android', browser: 'samsung' }));
  it('Android Firefox', () => expect(d(UA.androidFirefox)).toMatchObject({ os: 'android', browser: 'firefox' }));
  it('escritorio Chrome', () => expect(d(UA.desktopChrome, { maxTouchPoints: 0 })).toMatchObject({ os: 'desktop', browser: 'chrome', mobile: false }));
  it('escritorio Safari', () => expect(d(UA.desktopSafari, { maxTouchPoints: 0 })).toMatchObject({ os: 'desktop', browser: 'safari' }));
  it('Instagram en iOS y en Android', () => {
    expect(d(UA.igIos)).toMatchObject({ os: 'ios', inApp: 'instagram' });
    expect(d(UA.igAndroid)).toMatchObject({ os: 'android', inApp: 'instagram' });
  });
  it('otras apps y webviews genéricos', () => {
    expect(d(UA.iphoneSafari + ' FBAN/FBIOS').inApp).toBe('facebook');
    expect(d(UA.androidChrome.replace('Mobile', 'Mobile') + ' musical_ly_30').inApp).toBe('tiktok');
    expect(d(UA.androidChrome.replace('Pixel 8)', 'Pixel 8; wv)')).inApp).toBe('webview');
    expect(d('Twitterbot/1.0', { maxTouchPoints: 0 }).inApp).toBeNull(); // el rastreador no es el navegador integrado de X
  });
  it('PWA instalada: navigator.standalone en iOS o display-mode', () => {
    expect(d(UA.iphonePwa, { iosStandalone: true })).toMatchObject({ pwa: true, browser: 'safari', inApp: null });
    expect(d(UA.androidChrome, { displayStandalone: true }).pwa).toBe(true);
  });
  it('userAgentData tiene prioridad para marca y plataforma', () => {
    expect(d(UA.androidChrome, { uaData: { platform: 'Android', brands: [{ brand: 'Microsoft Edge', version: '123' }] } }).browser).toBe('edge');
  });
});

describe('textos por plataforma', () => {
  const g = (ua: string, o?: Partial<Env>, prompt = false) => installGuide(detect(env(ua, o)), { installPrompt: prompt });
  const text = (x: ReturnType<typeof g>) => JSON.stringify(x);
  it('ya instalada: sin instrucciones de instalación', () => expect(g(UA.iphonePwa, { iosStandalone: true })).toBeNull());
  it('iPhone Safari: Compartir → Añadir a pantalla de inicio', () => { const x = g(UA.iphoneSafari)!; expect(text(x)).toMatch(/Compartir/); expect(text(x)).toMatch(/Añadir a pantalla de inicio/); expect(x.copyLink).toBe(false); expect(text(x)).not.toMatch(/Chrome|⋮|Android/); });
  it('iPhone Chrome: instalación desde Safari y copiar enlace, sin pasos de Android', () => { const x = g(UA.iphoneChrome)!; expect(x.copyLink).toBe(true); expect(text(x)).toMatch(/Safari/); expect(text(x)).not.toMatch(/⋮|Instalar aplicación/); });
  it('Android Chrome con aviso nativo: botón instalar; sin él, menú ⋮', () => {
    expect(g(UA.androidChrome, {}, true)!.install).toBe(true);
    const x = g(UA.androidChrome)!; expect(x.install).toBe(false); expect(text(x)).toMatch(/⋮/); expect(text(x)).toMatch(/Instalar aplicación/); expect(text(x)).not.toMatch(/Safari/);
  });
  it('Samsung Internet y Firefox tienen pasos propios', () => { expect(text(g(UA.androidSamsung))).toMatch(/Samsung Internet/); expect(text(g(UA.androidFirefox))).toMatch(/Firefox/); });
  it('escritorio: aviso breve, sin pasos', () => { const x = g(UA.desktopChrome, { maxTouchPoints: 0 })!; expect(x.steps).toEqual([]); expect(text(x)).toMatch(/pensado para el móvil/); });
  it('navegador integrado: recomienda Safari en iOS y Chrome en Android, nunca al revés', () => {
    const i = g(UA.igIos)!, a = g(UA.igAndroid)!;
    expect(i.copyLink && a.copyLink).toBe(true);
    expect(i.title).toMatch(/Safari/); expect(a.title).toMatch(/Chrome/);
    expect(text(i)).not.toMatch(/Chrome/); expect(text(a)).not.toMatch(/Safari/);
  });
  it('cámara denegada: instrucciones distintas por plataforma', () => {
    const c = (ua: string, o?: Partial<Env>) => cameraHelp(detect(env(ua, o)), 'denied', 'Permiso denegado.');
    expect(c(UA.iphoneSafari).text).toMatch(/aA/);
    expect(c(UA.iphoneChrome).text).toMatch(/Ajustes › Chrome/);
    expect(c(UA.androidChrome).text).toMatch(/candado/);
    expect(c(UA.androidSamsung).text).toMatch(/Samsung|≡/);
    expect(c(UA.androidChrome).text).not.toMatch(/Safari/);
    expect(c(UA.iphoneSafari).text).not.toMatch(/Chrome/);
    const ig = c(UA.igIos); expect(ig.copyLink).toBe(true); expect(ig.text).toMatch(/Safari/);
    const ga = c(UA.igAndroid); expect(ga.text).toMatch(/Chrome/); expect(ga.text).not.toMatch(/Safari/);
  });
  it('exportar: sólo las acciones que funcionan', () => {
    const ios = detect(env(UA.iphoneSafari)), and = detect(env(UA.androidChrome));
    expect(exportGuide(ios, { shareFiles: true, download: true })).toMatchObject({ share: true, download: false });
    expect(exportGuide(ios, { shareFiles: false, download: true })).toMatchObject({ share: false, download: true });
    expect(exportGuide(and, { shareFiles: true, download: true })).toMatchObject({ share: true, download: true });
    expect(exportGuide(and, { shareFiles: false, download: false }).share).toBe(false);
    expect(exportGuide(ios, { shareFiles: true, download: true }).hint).toMatch(/Fotos/);
    expect(exportGuide(and, { shareFiles: true, download: true }).hint).toMatch(/Descargas/);
  });
  it('navegador de reserva y aviso de almacenamiento', () => {
    expect(fallbackBrowser(detect(env(UA.igIos)))).toBe('Safari'); expect(fallbackBrowser(detect(env(UA.igAndroid)))).toBe('Chrome');
    expect(storageBanner(detect(env(UA.iphoneSafari)))).toMatch(/instalar/); expect(storageBanner(detect(env(UA.iphonePwa, { iosStandalone: true })))).not.toMatch(/instalar/);
  });
});
