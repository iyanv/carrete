export type Child = Node | string | null | false | undefined;

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  grid: '<path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  flash: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 010 7"/><path d="M19 6a8.5 8.5 0 010 12"/>',
};
/** Iconos de trazo único (24x24, 2 px) en lugar de glifos Unicode. */
export function icon(name: keyof typeof ICONS): HTMLElement {
  const s = document.createElement('span');
  s.className = 'ico';
  s.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return s;
}

/** Añade hijos con appendChild. No usa Element.append(): hay extensiones de Safari que lo envuelven y fallan con cadenas de texto. */
/** Vacía y rellena (en lugar de replaceChildren, por la misma razón). */
export function fill(parent: Node, ...kids: Child[]): void {
  while (parent.firstChild) parent.removeChild(parent.firstChild);
  add(parent, ...kids);
}

export function add(parent: Node, ...kids: Child[]): void {
  for (const c of kids) if (c) parent.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
}
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Record<string, any> = {}, ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, ...kids);
  return el;
}

/** Diálogo modal propio. Con `typed`, el botón sólo se activa al escribir la frase correcta. */
export function ask(o: { title: string; body: string; ok: string; cancel?: string; danger?: boolean; typed?: (s: string) => boolean; hint?: string }): Promise<boolean> {
  return new Promise((res) => {
    const done = (v: boolean) => { m.remove(); res(v); };
    const okb = h('button', { class: 'btn' + (o.danger ? ' danger' : ''), onclick: () => done(true), disabled: !!o.typed }, o.ok);
    const inp: HTMLInputElement | null = o.typed ? h('input', { class: 'typed', type: 'text', autocapitalize: 'characters', autocomplete: 'off', placeholder: o.hint ?? '', oninput: () => { okb.disabled = !o.typed!(inp!.value); } }) : null;
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'sheet' },
        h('h2', {}, o.title), h('p', {}, o.body), inp,
        h('div', { class: 'row-btns' }, h('button', { class: 'btn ghost', onclick: () => done(false) }, o.cancel ?? 'Cancelar'), okb)));
    add(document.body, m);
    inp?.focus();
  });
}

export function info(title: string, ...body: Child[]): void {
  const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'sheet' }, h('h2', {}, title), ...body, h('div', { class: 'row-btns' }, h('button', { class: 'btn', onclick: () => m.remove() }, 'Entendido'))));
  add(document.body, m);
}

export function toast(msg: string) {
  const t = h('div', { class: 'toast' }, msg);
  add(document.body, t);
  setTimeout(() => t.remove(), 3500);
}

export function fmtLeft(ms: number): string {
  const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400), p = (n: number) => String(n).padStart(2, '0');
  if (d >= 1) return `${d} d ${Math.floor((s % 86400) / 3600)} h`;
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
export const fmtDate = (t: number) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

/** Aviso de versión nueva: los datos viven en IndexedDB, recargar no pierde nada. */
export function updateBar(reload: () => void) {
  if (document.querySelector('.updatebar')) return;
  add(document.body, h('div', { class: 'updatebar', role: 'status' },
    h('span', {}, 'Hay una versión nueva. Tus fotos no se tocan.'),
    h('button', { onclick: reload }, 'Recargar')));
}
