import { CamError, click, openCamera, warmClick, warmEncoder, type Cam } from './camera';
import { createShooter } from './capture';
import { NEXT_FLASH, flashMode, grabWithFlash } from './flash';
import { add, ask, fill, icon, type Child, fmtDate, fmtLeft, h, info, toast } from './dom';
import { DELAY_OPTIONS, FILMS, FRAME_OPTIONS, GROUPS, PROCESS_ES, favorites, getFilm, slug, toggleFavorite, type Film } from './films';
import { MFILM } from './data/mfilm';
import { cameraHelp, exportGuide, installGuide, storageBanner } from './guidance';
import { platform, promptInstall, readCaps } from './platform';
import { hasArt, liverySVG } from './livery';
import { ABANDON_PHRASE, cameraReel, confirmAbandon, loadReel, markDeveloped, msUntilReady, phase, remaining, type Reel } from './reel';
import { allReels, dropOriginals, getPhoto, reelSize, removeReel, requestPersist, saveReel, savePhoto, saveShot, saveThumb, getThumbs, storageInfo } from './storage';

let root: HTMLElement;
let cleanup: (() => void) | null = null;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Módulos pesados o poco usados: se cargan cuando hacen falta (y el service worker los guarda para el modo sin conexión)
const openDebug = () => import('./debug').then((m) => m.openDebug());
const prefetchLut = (key: string) => { if (key) import('./mfilm').then((m) => m.prefetchLut(key)).catch(() => {}); };
const idle = (fn: () => void) => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));

function screen(name: string, build: (el: HTMLElement) => (() => void) | void) {
  cleanup?.();
  const el = h('main', { class: `screen ${name}` });
  fill(root, el);
  cleanup = build(el) ?? null;
}

export function start(el: HTMLElement) {
  root = el;
  requestPersist();
  // el aviso de «almacenamiento sin proteger» se decide antes del primer pintado (con tope de 150 ms) para que no empuje el carrusel
  Promise.race([storageInfo().then((s) => { stor = s; }).catch(() => {}), wait(150)]).then(shelf);
  if (new URLSearchParams(location.search).get('debug') === '1') openDebug();
}

// ------------------------------------------------------------------ estantería
/** Arte del carrete: PNG/WebP dibujado a mano (las 8 originales) o librea SVG generada. Si la imagen no carga, la librea. */
const artSrc = (f: Film) => `./films/${slug(f)}.webp`;
const boxStyle = (f: Film) => `--c:${f.box.body};--l:${f.box.label};--k:${f.box.ink}`;
function filmArt(f: Film, cls: string): HTMLElement {
  const svg = () => { const s = h('span', { class: `${cls} livery` }); s.innerHTML = liverySVG(f); return s; };
  if (!hasArt(f)) return svg();
  const img = h('img', { class: cls, src: artSrc(f), alt: '', draggable: false, decoding: 'async' });
  img.addEventListener('error', () => img.replaceWith(svg()), { once: true });
  return img;
}
const thumbArt = (f: Film) => filmArt(f, 'thumb');

/** Un carrete del carrusel (sólo el arte; el nombre y el botón van debajo, para el carrete central). */
const slide = (f: Film) => h('div', { class: 'slide', 'aria-label': f.name }); // el arte se pone cuando el carrete está cerca de la pantalla (ver `paint`)

let stor: Awaited<ReturnType<typeof storageInfo>> | null = null;
let shelfIdx = 1; // estantería visible: 0 favoritas, 1 color, 2 diapositiva, 3 blanco y negro, 4 cine
function shelf() {
  screen('shelf', (el) => {
    let tick = 0;
    const desk = h('section', { class: 'desk' });
    const banner = h('div');
    let deskBtn: HTMLElement;
    let sig = '';
    const ems = new Map<string, { el: HTMLElement; text: (now: number) => string }>();
    let reels: Reel[] = []; // se leen de IndexedDB una vez: el tic de cada segundo sólo recalcula la cuenta atrás
    const draw = () => {
      if (document.hidden) return;
      const now = Date.now();
      const next = reels.map((r) => `${r.id}:${phase(r, now)}:${r.shot}`).join('|');
      if (next === sig) { ems.forEach((e) => { const t = e.text(Date.now()); if (e.el.textContent !== t) e.el.textContent = t; }); return; } // sólo la cuenta atrás: sin reconstruir (ni parpadear las imágenes)
      sig = next; ems.clear(); fill(desk);
      const items = reels.map((r) => {
        const f = getFilm(r.filmId), ph = phase(r, now);
        const text = (t: number) => ph === 'shooting' ? `En la cámara · quedan ${remaining(r)}` : ph === 'ready' ? 'Listo para revelar' : ph === 'waiting' ? `Revela en ${fmtLeft(msUntilReady(r, t))}` : `Revelado ${fmtDate(r.developedAt!)}`;
        const em = h('em', {}, text(now));
        ems.set(r.id, { el: em, text });
        return h('button', { class: `slip ${ph}`, onclick: () => (ph === 'shooting' ? camera(r.id) : ph === 'developed' ? reelView(r.id) : lab(r.id)) },
          thumbArt(f), h('span', { class: 'txt' }, h('b', {}, f.name), h('span', {}, `${r.frames} fotogramas`), em));
      });
      if (items.length) add(desk, h('h2', {}, 'Mesa de trabajo'), h('div', { class: 'slips' }, ...items));
      deskBtn.hidden = !items.length; deskBtn.textContent = `Mesa de trabajo · ${items.length}`;
    };
    allReels().then((rs) => { reels = rs.sort((a, b) => b.loadedAt - a.loadedAt); draw(); });
    tick = window.setInterval(draw, 1000);
    const s0 = stor; stor = null; // el resultado precargado vale sólo para la primera vez
    (s0 ? Promise.resolve(s0) : storageInfo()).then((s) => {
      if (s.quota && s.usage / s.quota > 0.8) add(banner, h('p', { class: 'warn' }, `Almacenamiento casi lleno (${Math.round((s.usage / s.quota) * 100)} %). Revela y elimina carretes antiguos antes de cargar otro.`));
      const pl = platform();
      if (!pl.mobile && !pl.pwa && localStorage.getItem('carrete.desk') !== '1') {
        const note = h('p', { class: 'hint' }, 'Carrete está pensado para el móvil. Puedes seguir aquí para probarlo. ',
          h('button', { class: 'lnk dim', onclick: () => { localStorage.setItem('carrete.desk', '1'); note.remove(); } }, 'Seguir aquí'));
        add(banner, note);
      }
      if (!s.persisted) add(banner, h('button', { class: 'hint', onclick: help }, storageBanner(pl)));
    });
    // Estanterías: Favoritas, Color, Diapositiva, Blanco y negro, Cine. El buscador mira en todo el catálogo.
    const SHELVES = ['Favoritas', ...GROUPS];
    let query = '';
    const films = () => FILMS; // sólo los 8 carretes originales: sin estanterías ni buscador
    const track = h('div', { class: 'carousel' });
    const fname = h('h2', {}), fmeta = h('p', { class: 'meta' }), fblurb = h('p', {});
    const star = h('button', { class: 'star', 'aria-label': 'Marcar como favorita', 'aria-pressed': 'false', onclick: () => { if (cur) { const on = toggleFavorite(cur.id); star.setAttribute('aria-pressed', String(on)); if (!query.trim() && shelfIdx === 0 && !on) mount(); } } });
    const loadBtn = h('button', { class: 'btn glass-cta', onclick: () => cur && config(cur) }, 'Cargar este carrete');
    const empty = h('p', { class: 'empty' });
    fill(star, icon('star'));
    const info = h('div', { class: 'info' }, h('div', { class: 'nm' }, fname), fmeta, fblurb, loadBtn);
    const dots = h('div', { class: 'dots glass' });
    const chips = h('div', { class: 'chips', role: 'tablist' });
    const search = h('input', { type: 'search', class: 'search glass', placeholder: 'Buscar película, ISO o proceso', 'aria-label': 'Buscar película', enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', oninput: () => { query = (search as HTMLInputElement).value; mount(); } });
    let pf = 0;
    let list: Film[] = [], slides: HTMLElement[] = [], centers: number[] = [], N = 0, loop = false, cur: Film | null = null, active = -1;
    const paintChips = () => fill(chips, ...SHELVES.map((n, i) => h('button', { role: 'tab', 'aria-selected': String(!query.trim() && i === shelfIdx), class: 'chip glass', onclick: () => { shelfIdx = i; query = ''; (search as HTMLInputElement).value = ''; mount(); } }, i === 0 ? icon('star') : '', n)));
    const measure = () => { centers = slides.map((sl) => sl.offsetLeft + sl.offsetWidth / 2); };
    const nearest = () => { const mid = track.scrollLeft + track.clientWidth / 2; let best = 0, bd = Infinity; centers.forEach((c, i) => { const d = Math.abs(c - mid); if (d < bd) { bd = d; best = i; } }); return best; };
    const select = (k: number) => {
      active = k; cur = list[k]; const f = cur;
      fname.textContent = f.name; fmeta.textContent = `ISO ${f.iso} · ${PROCESS_ES[f.proc] ?? f.proc}`; fblurb.textContent = f.blurb;
      star.setAttribute('aria-pressed', String(favorites().includes(f.id)));
      dots.querySelectorAll('i').forEach((d, j) => d.classList.toggle('on', j === k));
      clearTimeout(pf); pf = window.setTimeout(() => idle(() => prefetchLut(f.key ?? '')), 700); // calienta la tabla de color (y la caché del service worker) sólo del carrete donde se para
    };
    const paint = () => {
      if (!slides.length) return;
      const mid = track.scrollLeft + track.clientWidth / 2, pitch = (centers[1] ?? centers[0] + 1) - centers[0] || 1;
      slides.forEach((sl, i) => {
        const dr = Math.abs(centers[i] - mid) / pitch, d = Math.min(1, dr);
        if (dr < 2.5 && !sl.firstChild) add(sl, filmArt(list[i % N], 'art')); // sólo los carretes cercanos tienen imagen/SVG en el DOM
        if (d >= 1 && sl.dataset.far === '1') return; // ya está en reposo: sin tocar el estilo
        sl.dataset.far = d >= 1 ? '1' : '0';
        sl.style.transform = `scale(${1 - 0.3 * d})`; sl.style.opacity = String(1 - 0.5 * d); sl.style.zIndex = String(10 - Math.round(d * 5));
      });
      const k = nearest() % N;
      if (k !== active) select(k);
    };
    const recenter = () => {
      if (!loop) return;
      const i = nearest(), setW = centers[N] - centers[0];
      if (i < N) track.scrollLeft += setW; else if (i >= 2 * N) track.scrollLeft -= setW;
    };
    let raf = 0, idleT = 0;
    const mount = () => {
      list = films(); N = list.length; loop = N >= 3; active = -1; cur = null; paintChips();
      // bucle: 3 copias de la lista (si hay pocas no se repite); al parar en una copia exterior se salta a la central, sin que se note
      slides = (loop ? [0, 1, 2] : [0]).flatMap(() => list.map(slide));
      slides.forEach((sl, i) => sl.addEventListener('click', () => { if (i % N === active && nearest() === i) cur && config(cur); else track.scrollTo({ left: centers[i] - track.clientWidth / 2, behavior: 'smooth' }); }));
      fill(track, ...slides); fill(dots, ...list.map(() => h('i', { 'aria-hidden': 'true' })));
      dots.hidden = N < 2 || N > 12; // con muchas películas los puntos no sirven: el nombre y la posición bastan
      const none = N === 0;
      info.hidden = none; empty.hidden = !none; track.hidden = none;
      empty.textContent = query.trim() ? 'Ninguna película coincide con la búsqueda.' : 'Aún no tienes favoritas. Marca una con la estrella.';
      if (N) select(0); // el texto de la ficha ya está al primer pintado (sin saltos de diseño)
      requestAnimationFrame(() => { measure(); if (N) { track.scrollLeft = centers[loop ? N : 0] - track.clientWidth / 2; paint(); } });
    };
    track.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); clearTimeout(idleT); idleT = window.setTimeout(recenter, 140); }, { passive: true });
    const onResize = () => { measure(); paint(); };
    addEventListener('resize', onResize);
    mount();
    deskBtn = h('button', { class: 'glass pill', hidden: true, onclick: () => desk.scrollIntoView({ behavior: 'smooth', block: 'start' }) });
    add(el,
      h('section', { class: 'hero' },
        h('header', { class: 'mast' }, h('div', {}, longPress(h('h1', {}, 'Carrete'), openDebug)),
          h('button', { class: 'lnk glass', onclick: help }, 'Ayuda')),
        banner, track, empty, info,
        h('div', { class: 'dock' }, dots, deskBtn)),
      desk,
      h('footer', {}, 'Todo se queda en este teléfono. Sin cuentas, sin servidor, sin analíticas.', h('br'), h('button', { class: 'lnk dim', onclick: credits }, 'Créditos y licencias')));
    return () => { clearInterval(tick); cancelAnimationFrame(raf); clearTimeout(idleT); clearTimeout(pf); removeEventListener('resize', onResize); };
  });
}

/** Pulsación larga (0,8 s) para abrir el panel oculto. */
function longPress<T extends HTMLElement>(el: T, fn: () => void): T {
  let t = 0;
  const stop = () => clearTimeout(t);
  el.addEventListener('pointerdown', () => { stop(); t = window.setTimeout(fn, 800); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, stop);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  return el;
}

const ext = (href: string, text: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
/** Créditos y licencias: datos de M-Film, tablas CC BY-SA 4.0 (Pat David, spektrafilm) y tipografías. */
function credits() {
  const n = (from: string) => MFILM.filter((r) => r.from === from).length;
  info('Créditos y licencias',
    h('p', {}, 'Siete de las películas (sus parámetros de exposición, halación y grano y sus tablas de color) vienen de ', ext('https://github.com/HNGSeries/mfilm-sony-film-simulation', 'M-Film / HNGSeries'), '.'),
    h('ul', { class: 'credits' },
      h('li', {}, `${n('lut')} tablas adaptadas de tablas de emulación de película de `, ext('https://patdavid.net', 'Pat David'), ' (CC BY-SA 4.0).'),
      h('li', {}, `${n('spektrafilm')} tablas derivadas de `, ext('https://github.com/andreavolpato/spektrafilm', 'spektrafilm'), ' de Andrea Volpato (CC BY-SA 4.0), renderizadas y modificadas por M-Film.'),
      h('li', {}, `${n('look')} tablas propias de M-Film.`)),
    h('p', {}, 'Las tablas han sido adaptadas para Carrete (se les quita la cabecera y se comprimen; los valores de color no se tocan) y se distribuyen bajo la misma licencia, ', ext('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0'), '. Son aspectos (looks), no mediciones de las películas reales.'),
    h('p', {}, 'El revelado de Carrete (WebGL2) es una implementación propia a partir de la descripción del proceso; no contiene código de M-Film. Tipografías Barlow y Courier Prime, licencia SIL OFL 1.1.'),
    h('p', {}, 'Los nombres de película se usan de forma descriptiva. Carrete no está afiliada ni respaldada por ningún fabricante.'),
    h('p', {}, h('a', { href: './luts/TABLES.txt', target: '_blank' }, 'Origen de cada tabla'), ' · ', h('a', { href: './luts/SPEKTRAFILM_LICENSE.txt', target: '_blank' }, 'Licencia y texto legal'), ' · ', h('a', { href: './luts/SPEKTRAFILM_CHANGELOG.txt', target: '_blank' }, 'Cambios')));
}

/** Copia el enlace de la app (para abrirlo en otro navegador). */
async function copyLink(btn: HTMLElement) {
  const url = location.origin + location.pathname;
  try { await navigator.clipboard.writeText(url); btn.textContent = 'Enlace copiado'; }
  catch { toast(`No se pudo copiar. El enlace es ${url}`); }
}
const linkBtn = () => { const b = h('button', { class: 'btn ghost', onclick: () => copyLink(b) }, 'Copiar enlace'); return b; };

function help() {
  const p = platform(), g = installGuide(p, readCaps());
  const body: Child[] = [];
  if (g) {
    if (g.steps.length) body.push(h('ol', {}, ...g.steps.map((t) => h('li', {}, t))));
    g.notes.forEach((t) => body.push(h('p', {}, t)));
    if (g.install) { const b = h('button', { class: 'btn ghost', onclick: async () => { if (await promptInstall()) b.hidden = true; } }, 'Instalar Carrete'); body.push(b); }
    if (g.copyLink) body.push(linkBtn());
  }
  body.push(h('p', {}, 'Privacidad: las fotos viven sólo en el almacenamiento de este dispositivo. Nada se sube a ningún sitio. Si borras los datos del sitio o desinstalas la app, se pierden.'));
  if (p.mobile) body.push(h('p', {}, 'Permiso de cámara. ' + cameraHelp(p, 'denied', 'Si la cámara no se abre:').text.replace(/ Después vuelve a intentarlo\.$/, '')));
  info(g?.title ?? 'Ayuda', ...body);
}
// ------------------------------------------------------------------ configurar carrete
async function config(f: Film) {
  const current = cameraReel(await allReels(), Date.now());
  screen('config', (el) => {
    let frames = 24, delay = 0, stamp = f.stamp.default;
    const seg = (opts: { v: number; label: string; sub?: string }[], get: () => number, set: (v: number) => void) => {
      const wrap = h('div', { class: 'seg' });
      const paint = () => fill(wrap, ...opts.map((o) => h('button', { class: get() === o.v ? 'on' : '', onclick: () => { set(o.v); paint(); } }, h('b', {}, o.label), o.sub && h('i', {}, o.sub))));
      paint();
      return wrap;
    };
    const stampBtn = h('button', { class: 'toggle', 'aria-pressed': String(stamp), onclick: () => { stamp = !stamp; stampBtn.setAttribute('aria-pressed', String(stamp)); } }, h('span', {}), 'Sello de fecha en la imagen');
    const go = h('button', { class: 'btn big', disabled: !!current, onclick: async () => {
      const r = loadReel({ filmId: f.id, frames, delayMs: delay, stamp }, Date.now());
      go.disabled = true;
      if (f.key) prefetchLut(f.key); // la tabla de color queda en la caché del service worker para revelar sin conexión
      await saveReel(r);
      loadAnim(f).then(() => camera(r.id));
    } }, 'Cargar carrete');
    add(el, 
      h('button', { class: 'lnk back', onclick: shelf }, icon('back'), 'Estantería'),
      canister(f),
      h('h3', {}, 'Fotogramas'), seg(FRAME_OPTIONS.map((n) => ({ v: n, label: String(n) })), () => frames, (v) => (frames = v)),
      h('h3', {}, 'Revelado'), seg(DELAY_OPTIONS.map((d) => ({ v: d.ms, label: d.label, sub: d.sub })), () => delay, (v) => (delay = v)),
      stampBtn,
      h('p', { class: 'note' }, 'Una vez cargado, no podrás cambiar ni la película ni el número de fotos.'),
      current ? h('p', { class: 'warn' }, 'Ya hay un carrete en la cámara. Termínalo o abandónalo antes de cargar otro.') : '',
      go);
  });
}

/** Luz en la que mejor rinde cada sensibilidad. La web no controla el ISO de la captura: aquí sólo orienta (y el grano y la subida de exposición del revelado sí dependen de él). */
export const luzIdeal = (iso: number) => iso <= 64 ? 'Sol directo o estudio' : iso <= 200 ? 'Buena luz de día' : iso <= 400 ? 'Luz variable, sombra o interior luminoso' : iso <= 800 ? 'Interior, atardecer o día gris' : 'Poca luz y noche';
export const granoDe = (f: Film) => { const g = f.look?.grain ?? f.recipe!.grain.amount * 0.2; return g < 0.012 ? 'Muy fino' : g < 0.02 ? 'Fino' : g < 0.028 ? 'Medio' : 'Marcado'; };

/** Cabecera de la configuración: arte grande + ficha (ISO, proceso, descripción, para qué sirve). */
function canister(f: Film) {
  const row = (k: string, v: string) => [h('dt', {}, k), h('dd', {}, v)];
  return h('div', { class: 'artbig', style: boxStyle(f) },
    filmArt(f, 'art'),
    h('div', { class: 'ficha' },
      h('p', { class: 'meta' }, `ISO ${f.iso} · ${PROCESS_ES[f.proc] ?? f.proc}`),
      h('p', { class: 'blurb' }, f.blurb),
      h('dl', {}, ...row('Encaja en', f.uso), ...row('Luz ideal', luzIdeal(f.iso)), ...row('Grano', granoDe(f)))));
}

async function loadAnim(f: Film) {
  const o = h('div', { class: 'loadfx' }, h('div', { class: 'body' }, h('span', {}, 'CARRETE')),
    h('div', { class: 'can', style: `--c:${f.box.body};--l:${f.box.label}` }, f.name));
  add(document.body, o);
  await wait(650); click(); await wait(450);
  o.remove();
}

// ------------------------------------------------------------------ cámara
async function camera(id: string) {
  let reel = (await allReels()).find((r) => r.id === id);
  if (!reel || phase(reel, Date.now()) !== 'shooting') return reel ? lab(id) : shelf();
  const film = getFilm(reel.filmId), frames = reel.frames;
  screen('cam', (el) => {
    let cam: Cam | null = null, want = false, retries = 0, sound = localStorage.getItem('carrete.sound') !== '0';
    let flash = flashMode(localStorage.getItem('carrete.flash')), grid = localStorage.getItem('carrete.grid') === '1';
    const shooter = createShooter({ reel: reel!, save: saveShot, grab: () => grabWithFlash(cam!, flash, {
      // Deja que Safari pinte el contador y el obturador antes de empezar la captura (la copia del fotograma puede bloquear el hilo)
      shutter: () => { blades(); if (sound) click(); return afterPaint(); },
      failed: () => say('El flash no se ha encendido. La foto se hace sin él.'),
    }) });
    const video = h('video', { playsinline: true, muted: true, autoplay: true, disablePictureInPicture: true });
    const count = h('span', { class: 'lcd-n' }, String(remaining(reel!)).padStart(2, '0'));
    const msg = h('p', { class: 'gate-msg' });
    const gateBtn = h('button', { class: 'btn', onclick: () => open() }, 'Activar cámara');
    const copyBtn = h('button', { class: 'btn ghost', hidden: true }, 'Copiar enlace'); copyBtn.onclick = () => copyLink(copyBtn);
    const gate = h('div', { class: 'gate' }, h('p', {}, 'La cámara sólo se activa cuando tú lo pides.'), msg, gateBtn, copyBtn);
    const ring = h('div', { class: 'focus' });
    const fx = h('div', { class: 'fx' }, h('i', { class: 'top' }), h('i', { class: 'bot' }));
    // aviso breve dentro del visor: un toast taparía el disparador
    const osd = h('p', { class: 'osd', role: 'status' });
    let osdT = 0;
    const say = (t: string) => { osd.textContent = t; clearTimeout(osdT); osdT = window.setTimeout(() => (osd.textContent = ''), 3500); };
    const FLASH_ES = { off: ['', 'apagado'], auto: ['A', 'automático'], on: ['', 'forzado'] } as const;
    const flashTag = h('small', {});
    const flashBtn = h('button', { class: 'side flash', onclick: () => {
      if (!cam) return say('Activa la cámara para usar el flash.');
      if (!cam.torch) return say(platform().apple ? 'Sin flash: este iPhone no deja que una web encienda la linterna.' : 'Sin flash: este navegador o esta cámara no dejan encender la linterna.');
      flash = NEXT_FLASH[flash]; localStorage.setItem('carrete.flash', flash); paintFlash();
    } }, icon('flash'), flashTag);
    const paintFlash = () => {
      const usable = !!cam?.torch;
      flashBtn.dataset.mode = usable ? flash : 'none';
      flashBtn.setAttribute('aria-disabled', String(!usable));
      flashBtn.setAttribute('aria-label', `Flash: ${usable ? FLASH_ES[flash][1] : 'no disponible'}`);
      flashTag.textContent = usable ? FLASH_ES[flash][0] : '';
    };
    paintFlash();
    const thirds = h('div', { class: 'thirds', hidden: !grid }, h('i'), h('i'), h('i'), h('i'));
    const gridBtn = h('button', { class: 'side' + (grid ? ' on' : ''), 'aria-label': 'Cuadrícula', 'aria-pressed': String(grid), onclick: () => {
      grid = !grid; thirds.hidden = !grid; gridBtn.classList.toggle('on', grid); gridBtn.setAttribute('aria-pressed', String(grid)); localStorage.setItem('carrete.grid', grid ? '1' : '0');
    } }, icon('grid'));
    const zoom = h('input', { type: 'range', class: 'zoom', hidden: true, 'aria-label': 'Zoom', oninput: () => cam?.setZoom(+zoom.value).catch(() => {}) });
    const snd = h('button', { class: 'side' + (sound ? ' on' : ''), 'aria-label': 'Sonido del obturador', 'aria-pressed': String(sound), onclick: () => { sound = !sound; snd.classList.toggle('on', sound); snd.setAttribute('aria-pressed', String(sound)); localStorage.setItem('carrete.sound', sound ? '1' : '0'); } }, icon('sound'));
    const shutter = h('button', { class: 'shutter', 'aria-label': 'Disparar', disabled: true, onpointerdown: () => fire(), onclick: (e: MouseEvent) => { if (e.detail === 0) fire(); } }); // al tocar (no al soltar); click sólo para teclado/accesibilidad
    const hit = h('div', { class: 'hit' }, thirds);
    const win = h('div', { class: 'window' }, video, hit, ring, fx, osd, gate);

    // Como una cámara física: si el navegador gira la página, la trasera se contragira y no cambia nada.
    let turn = 0;
    const fit = () => {
      const [w, ht] = turn ? [video.videoHeight, video.videoWidth] : [video.videoWidth, video.videoHeight];
      if (w && ht) win.style.setProperty('--ar', String(w / ht));
    };
    const onOri = () => {
      const a = window.screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
      turn = matchMedia('(pointer: coarse)').matches && innerWidth > innerHeight && a % 180 !== 0 ? (a === 90 ? -90 : 90) : 0;
      el.dataset.turn = String(turn);
      ring.classList.remove('go'); fit();
    };
    video.addEventListener('resize', fit); video.addEventListener('loadedmetadata', fit);

    hit.addEventListener('click', async (e) => {
      if (!cam) return;
      const x = e.offsetX, y = e.offsetY, fw = x / hit.clientWidth, fh = y / hit.clientHeight; // coordenadas locales: valen también girado
      ring.style.cssText = `left:${x}px;top:${y}px`;
      ring.classList.remove('go'); void ring.offsetWidth; ring.classList.add('go');
      const [u, v] = turn === -90 ? [fh, 1 - fw] : turn === 90 ? [1 - fh, fw] : [fw, fh];
      await cam.focusAt(u, v);
    });

    async function open() {
      want = true; gateBtn.disabled = true; msg.textContent = ''; copyBtn.hidden = true; warmClick(); idle(warmEncoder);
      try {
        cam?.stop();
        cam = await openCamera(video);
        gate.hidden = true; shutter.disabled = false;
        paintFlash();
        if (cam.zoom) { zoom.min = String(cam.zoom.min); zoom.max = String(cam.zoom.max); zoom.step = String(cam.zoom.step); zoom.value = String(cam.zoom.min); zoom.hidden = false; }
        else zoom.hidden = true;
        cam.onEnded(() => { if (want && !document.hidden) setTimeout(open, 400); });
        watchBlack(cam);
      } catch (e) {
        cam = null; shutter.disabled = true; gate.hidden = false; paintFlash();
        const err = e instanceof CamError ? e : new CamError('other', 'No se pudo abrir la cámara.');
        const ch = cameraHelp(platform(), err.kind, err.message);
        msg.textContent = ch.text; copyBtn.hidden = !ch.copyLink; copyBtn.textContent = 'Copiar enlace';
        gateBtn.textContent = 'Reintentar';
      }
      gateBtn.disabled = false;
    }
    async function watchBlack(c: Cam) {
      await wait(1200);
      for (let i = 0; i < 3; i++) { if (cam !== c) return; while (shooter.busy) await wait(250); if (!(await c.isBlack())) return; await wait(500); }
      if (cam === c && retries++ < 2) { open(); return; }
      if (cam === c) { msg.textContent = 'El vídeo sale negro. Comprueba que no tapas la lente.'; gate.hidden = false; gateBtn.textContent = 'Reintentar'; }
    }
    const pad2 = (n: number) => String(n).padStart(2, '0');
    // Todo el feedback es WAAPI sobre transform/opacity (compositor), sin recalcular layout en cada disparo
    const flip = () => count.animate([{ transform: 'translateY(-55%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.16,1,.3,1)' });
    const blades = () => [...fx.children].forEach((b) => b.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)', offset: 0.4 }, { transform: 'scaleY(1)', offset: 0.55 }, { transform: 'scaleY(0)' }], { duration: 240, easing: 'ease-in-out' }));
    let firing = false;
    const afterPaint = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    async function fire() {
      if (firing || shooter.busy || !cam || !reel) return; // sin disparos dobles mientras se guarda
      firing = true;
      // Respuesta inmediata al toque: obturador, sonido y contador (optimista); la captura y el guardado van detrás
      const shown = count.textContent;
      count.textContent = pad2(remaining(reel) - 1); flip();
      try {
        const next = await shooter.fire();
        if (!next) return;
        reel = next;
        count.textContent = pad2(remaining(next));
        if (phase(next, Date.now()) !== 'shooting') { shutter.disabled = true; await wait(450); lab(next.id, true); }
      } catch (e) {
        count.textContent = shown; // no se guardó: el contador vuelve atrás
        toast(`No se pudo guardar el fotograma (${(e as Error).name === 'QuotaExceededError' ? 'almacenamiento lleno' : (e as Error).message}). El contador no ha avanzado.`);
      } finally { firing = false; }
    }
    // Vigilante: pista terminada o vídeo congelado -> reabrir sin tocar el carrete
    const watchdog = window.setInterval(() => {
      if (!want || document.hidden || !cam || shooter.busy) return;
      if (cam.healthy()) { retries = 0; return; }
      if (retries++ < 3) open();
    }, 2500);
    const onVis = () => { if (document.hidden) { cam?.stop(); cam = null; shutter.disabled = true; } else if (want) open(); };
    document.addEventListener('visibilitychange', onVis);
    addEventListener('orientationchange', onOri); addEventListener('resize', onOri);

    const abandon = async () => {
      if (await ask({ title: 'Abandonar carrete', body: `Se perderán las fotos de este carrete (${reel!.shot} hechas), sin posibilidad de recuperarlas. Escribe ${ABANDON_PHRASE} para confirmar.`, ok: 'Abandonar', danger: true, typed: confirmAbandon, hint: ABANDON_PHRASE })) {
        want = false; await removeReel(reel!.id); shelf();
      }
    };
    const more = () => {
      const drop = h('button', { class: 'btn ghost', onclick: () => { drop.closest('.modal')!.remove(); abandon(); } }, 'Abandonar carrete');
      info(film.name, h('p', {}, `ISO ${film.iso} · ${frames} fotogramas · quedan ${remaining(reel!)}`), drop);
    };
    add(el,
      h('div', { class: 'top' },
        h('div', {}, flashBtn),
        h('div', { class: 'lcd', 'aria-label': 'Fotos restantes' }, h('small', {}, 'QUEDAN'), count),
        h('div', {}, gridBtn, h('button', { class: 'side', 'aria-label': 'Opciones del carrete', onclick: more }, icon('more')))),
      h('div', { class: 'visor' }, win),
      h('div', { class: 'loaded', style: boxStyle(film), 'aria-label': `Carrete cargado: ${film.name}` }, h('i'), h('small', {}, 'CARRETE'), h('b', {}, film.name)),
      zoom,
      h('div', { class: 'controls' }, h('button', { class: 'side exit', 'aria-label': 'Salir', onclick: shelf }, icon('back')), shutter, snd));
    onOri();
    return () => { want = false; clearInterval(watchdog); clearTimeout(osdT); document.removeEventListener('visibilitychange', onVis); removeEventListener('orientationchange', onOri); removeEventListener('resize', onOri); cam?.stop(); };
  });
}

// ------------------------------------------------------------------ laboratorio
async function lab(id: string, fresh = false) {
  const reel = (await allReels()).find((r) => r.id === id);
  if (!reel) return shelf();
  if (phase(reel, Date.now()) === 'developed') return reelView(id);
  const film = getFilm(reel.filmId);
  if (film.key) idle(() => prefetchLut(film.key!)); // por si la tabla no se había guardado aún (revelar sin conexión)
  screen('lab', (el) => {
    const status = h('div', { class: 'status' });
    const stampEl = h('i', { class: 'stamp' });
    const btn = h('button', { class: 'btn big safe', onclick: () => developScreen(id) }, 'Revelar');
    const paint = () => {
      const now = Date.now(), ready = phase(reel, now) === 'ready';
      fill(status, ready ? h('b', {}, 'Listo para revelar') : h('b', { class: 'clock' }, fmtLeft(msUntilReady(reel, now))),
        h('span', {}, ready ? 'El laboratorio ha terminado.' : `Revelado disponible el ${new Date(reel.readyAt!).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`));
      btn.hidden = !ready; stampEl.textContent = ready ? 'LISTO' : 'EN PROCESO';
    };
    paint();
    const t = window.setInterval(paint, 1000);
    const onVis = () => paint();
    document.addEventListener('visibilitychange', onVis);
    add(el, 
      h('button', { class: 'lnk back', onclick: shelf }, icon('back'), 'Estantería'),
      h('div', { class: 'envelope' + (fresh ? ' drop' : ''), style: `--c:${film.box.body}` },
        h('span', { class: 'flap' }), h('b', {}, 'LABORATORIO'), h('span', {}, `${film.name}`),
        h('span', {}, `${reel.frames} fotogramas · ${fmtDate(reel.finishedAt!)}`), stampEl),
      status, btn,
      h('button', { class: 'lnk dim', onclick: async () => {
        if (await ask({ title: 'Tirar el carrete', body: `Se perderán las ${reel.frames} fotos para siempre. Escribe ${ABANDON_PHRASE} para confirmar.`, ok: 'Tirar', danger: true, typed: confirmAbandon, hint: ABANDON_PHRASE })) { await removeReel(id); shelf(); }
      } }, 'Tirar carrete'));
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  });
}

// ------------------------------------------------------------------ revelado
async function developScreen(id: string) {
  let reel = (await allReels()).find((r) => r.id === id);
  if (!reel || phase(reel, Date.now()) !== 'ready') return lab(id);
  const film = getFilm(reel.filmId), r0 = reel;
  screen('develop', (el) => {
    let alive = true, fast = false, url = '';
    const img = h('img', { alt: '' }), n = h('b', {}, '');
    const skip = h('button', { class: 'lnk', onclick: () => { fast = true; skip.hidden = true; } }, 'Acelerar');
    add(el, h('button', { class: 'lnk back', onclick: () => lab(id) }, icon('back'), 'Pausar'),
      h('div', { class: 'tray' }, img), h('p', { class: 'cap' }, n, h('span', {}, ' · luz de seguridad')), skip);
    (async () => {
      try {
        const { develop } = await import('./develop');
        for (let i = 0; i < r0.frames && alive; i++) {
          n.textContent = `Fotograma ${i + 1} de ${r0.frames}`;
          const p = await getPhoto(r0.id, i);
          if (!p || (!p.developed && !p.blob)) continue;
          if (!p.developed) { p.developed = await develop(p.blob!, film, p.seed, { stamp: r0.stamp, date: p.takenAt }); await savePhoto(p); }
          if (!alive) return;
          if (!alive) return;
          if (p.developed) thumbBlob(p.developed).then((t) => saveThumb({ id: p.id, reelId: p.reelId, index: p.index, blob: t })).catch(() => {});
          URL.revokeObjectURL(url); url = URL.createObjectURL(p.developed);
          img.src = url; img.classList.remove('emerge'); void img.offsetWidth; img.classList.add('emerge');
          await wait(fast ? 120 : 1900);
        }
        if (!alive) return;
        reel = markDeveloped(r0, Date.now()); await saveReel(reel);
        reelView(r0.id);
      } catch (e) { toast(`Error al revelar: ${(e as Error).message}`); lab(id); }
    })();
    return () => { alive = false; setTimeout(() => URL.revokeObjectURL(url), 500); };
  });
}

// ------------------------------------------------------------------ carrete revelado
async function thumbBlob(b: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(b, { resizeWidth: 420, resizeQuality: 'medium' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close();
  const t = await new Promise<Blob>((ok, no) => c.toBlob((x) => (x ? ok(x) : no()), 'image/jpeg', 0.8));
  c.width = c.height = 0;
  return t;
}

const mb = (n: number) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} MB`;
const pad3 = (n: number) => String(n + 1).padStart(3, '0');
const ymd = (t: number) => { const d = new Date(t); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };

async function reelView(id: string) {
  const reel = (await allReels()).find((r) => r.id === id);
  if (!reel || phase(reel, Date.now()) !== 'developed') return shelf();
  const film = getFilm(reel.filmId);
  screen('reel', (el) => {
    const urls: string[] = [];
    const grid = h('div', { class: 'grid' });
    const size = h('p', {}, 'Calculando tamaño…');
    // Un visor a la vez, y su URL se libera al cerrarlo
    const view = (b: Blob, name: string, title: string) => {
      const u = URL.createObjectURL(b);
      const f = new File([b], name, { type: 'image/jpeg' });
      const canShare = !!navigator.canShare?.({ files: [f] }), ex = exportGuide(platform(), { shareFiles: canShare, download: readCaps().download });
      const close = () => { m.remove(); URL.revokeObjectURL(u); };
      const m = h('div', { class: 'viewer' }, h('img', { src: u, alt: title }),
        h('div', { class: 'bar' }, h('span', {}, title),
          ex.hint ? h('span', {}, ex.hint) : null,
          ex.download ? h('a', { class: 'btn', href: u, download: name }, 'Descargar JPEG') : null,
          ex.share ? h('button', { class: 'btn' + (ex.download ? ' ghost' : ''), onclick: () => navigator.share({ files: [f] }).catch(() => {}) }, 'Compartir') : null,
          h('button', { class: 'btn ghost', onclick: close }, 'Cerrar')));
      add(document.body, m);
    };
    const sheetBtn = h('button', { class: 'btn', onclick: async () => {
      sheetBtn.disabled = true; sheetBtn.textContent = 'Preparando hoja…';
      try {
        const { contactSheet } = await import('./contact');
        const sheet = await contactSheet(reel, film, reel.frames, async (i) => { const p = await getPhoto(id, i); return p?.developed ? { blob: p.developed, takenAt: p.takenAt } : undefined; });
        view(sheet, `hoja-de-contactos-${slug(film)}-${ymd(reel.developedAt!)}.jpg`, 'Hoja de contactos');
      } catch (e) { toast(`No se pudo crear la hoja: ${(e as Error).message}`); }
      sheetBtn.disabled = false; sheetBtn.textContent = 'Hoja de contactos';
    } }, 'Hoja de contactos');
    const dropBtn = h('button', { class: 'lnk dim', hidden: !!reel.originalsDropped, onclick: async () => {
      if (await ask({ title: 'Borrar originales', body: 'Se borrarán las fotos originales sin revelar. Se conservan los JPEG revelados, pero ya no podrás volver a revelar este carrete. No se puede deshacer.', ok: 'Borrar originales', danger: true })) {
        await dropOriginals(reel); reel.originalsDropped = true; dropBtn.hidden = true; paintSize();
      }
    } }, 'Borrar originales');
    const paintSize = async () => {
      const t = await reelSize(id);
      size.textContent = `Ocupa ${mb(t.orig + t.dev)} · revelados ${mb(t.dev)} · originales ${t.orig ? mb(t.orig) : 'borrados'}`;
    };
    paintSize();
    add(el, 
      h('button', { class: 'lnk back', onclick: shelf }, icon('back'), 'Estantería'),
      h('header', { class: 'reelhead' }, thumbArt(film), h('div', {}, h('h1', {}, film.name), h('p', {}, `${reel.frames} fotogramas · revelado ${fmtDate(reel.developedAt!)}`), size)),
      sheetBtn, grid, dropBtn,
      h('button', { class: 'lnk dim', onclick: async () => {
        if (await ask({ title: 'Eliminar carrete', body: 'Se borrarán las fotos originales y reveladas de este carrete. Descarga antes lo que quieras conservar.', ok: 'Eliminar', danger: true })) { await removeReel(id); shelf(); }
      } }, 'Eliminar carrete'));
    (async () => {
      const saved = new Map((await getThumbs(id)).map((t) => [t.index, t.blob]));
      for (let i = 0; i < reel.frames; i++) {
        let tb = saved.get(i);
        if (!tb) { // carrete revelado antes de existir las miniaturas: se crean una vez y se guardan
          const p = await getPhoto(id, i);
          if (!p?.developed) continue;
          try { tb = await thumbBlob(p.developed); await saveThumb({ id: `${id}:${i}`, reelId: id, index: i, blob: tb }); } catch { tb = p.developed; }
        }
        if (!document.body.contains(grid)) return; // se salió de la pantalla
        const u = URL.createObjectURL(tb); urls.push(u);
        add(grid, h('button', { class: 'ph', onclick: async () => { const q = await getPhoto(id, i); if (q?.developed) view(q.developed, `carrete-${slug(film)}-${pad3(i)}.jpg`, `Fotograma ${i + 1}`); } },
          h('img', { src: u, alt: `Fotograma ${i + 1}` }), h('i', {}, String(i + 1))));
      }
    })();
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  });
}
