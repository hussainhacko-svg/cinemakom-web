// Small DOM helpers and the shared pieces: cards, rows, grids, messages.
// Text from the API only ever goes in as text, never as HTML.
import { t, local, meta } from './i18n.js';

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v === null || v === undefined || v === false) continue;
    if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, children);
  return el;
}
export function add(el, children) {
  for (const c of children) {
    if (Array.isArray(c)) add(el, c);
    else if (c !== null && c !== undefined && c !== false && c !== '') el.appendChild(c.nodeType ? c : document.createTextNode(c));
  }
  return el;
}
export const clear = el => { el.textContent = ''; return el; };

const ICONS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3L20 20',
  library: 'M7 4h10v16l-5-4-5 4z', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  next: 'M9 5l7 7-7 7', prev: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  external: 'M9 6H5v13h13v-4M13 5h6v6M19 5l-9 9', full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  volume: 'M4 9.5v5h4l5 4v-13l-5 4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', muted: 'M4 9.5v5h4l5 4v-13l-5 4zM17 9.5l5 5M22 9.5l-5 5',
  undo: 'M5 5v5h5M5.5 10A7.5 7.5 0 1 1 4.6 14', history: 'M12 7v5l3 2M4 12a8 8 0 1 0 2.5-5.8L4 8.500M4 4v4.500h4.500',
  play: 'M7 4.500v15l12.500-7.500z', pause: 'M7 5h3.500v14H7zM13.500 5H17v14h-3.500z', skip: 'M5 5v14l10-7zM17 5h2.500v14H17z',
};
const FILLED = { play: 1, pause: 1, skip: 1 };
const SVG = 'http://www.w3.org/2000/svg';
export function icon(name, filled) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'icon' + (FILLED[name] || filled ? ' fill' : ''));
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', ICONS[name]);
  s.appendChild(p);
  return s;
}

export const loader = () => h('div', { class: 'loader', role: 'status', 'aria-label': t('loading') }, h('i'), h('i'), h('i'), h('i'), h('i'));

export function errorBox(error, retry) {
  const kind = error && error.kind ? error.kind : 'server';
  if (!error || !error.kind) console.error(error);
  return h('div', { class: 'message', role: 'alert' },
    h('h2', {}, t(kind)), t(kind + 'Text') && h('p', {}, t(kind + 'Text')),
    retry && h('button', { class: 'btn', onclick: retry }, t('retry')));
}
export const note = s => h('p', { class: 'message' }, s);

let toastTimer;
export function toast(s, host) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const el = h('div', { class: 'toast', role: 'status' }, s);
  (host || document.body).appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 4500);
}

// Loads into `box`: the loader, then what `render` returns, or the reason
// with Try again.
export async function fill(box, load, render) {
  clear(box).appendChild(loader());
  let content;
  try {
    content = render(await load());
  } catch (e) {
    clear(box).appendChild(errorBox(e, () => fill(box, load, render)));
    return;
  }
  clear(box);
  add(box, [content]);
}

export function img(src, cls, eager) {
  const el = h('img', { class: cls, alt: '', width: 293, height: 439, decoding: 'async', loading: eager ? null : 'lazy' });
  el.addEventListener('error', () => el.remove());
  el.src = src;
  return el;
}
export const dir = s => (/[؀-ۿ]/.test(s) ? 'rtl' : 'ltr');
// "2024 · Drama": each part keeps its own direction in Arabic.
export const joined = parts => parts.filter(Boolean).map((p, i) => [i ? ' · ' : '', h('bdi', {}, p)]);
export const display = s => ({ class: 'display' + (dir(s) === 'rtl' ? ' ar' : ''), dir: 'auto' });

export function card(it) {
  const title = local(it);
  return h('a', { class: 'card', href: '/title/' + it.titleId },
    h('span', { class: 'poster' }, it.poster && img(it.poster)),
    h('b', { dir: 'auto' }, title), h('small', {}, joined(meta(it))));
}
export const header = (title, href) => h('div', { class: 'section' }, h('h2', {}, title),
  href && h('a', { class: 'link', href, 'aria-label': t('seeAll') + ': ' + title }, t('seeAll')));

// A horizontal list: touch and trackpads scroll it, a mouse gets arrows.
export function scroller(children, cls) {
  const track = h('div', { class: 'track ' + (cls || '') }, children);
  const move = sign => () => track.scrollBy({ left: sign * track.clientWidth * 0.85 * (document.documentElement.dir === 'rtl' ? -1 : 1), behavior: 'smooth' });
  const arrow = (name, sign) => h('button', { class: 'arrow ' + name, tabindex: -1, 'aria-hidden': 'true', onclick: move(sign) }, icon(name));
  const prev = arrow('prev', -1), next = arrow('next', 1);
  const update = () => {
    const x = Math.abs(track.scrollLeft);
    prev.hidden = x < 8;
    next.hidden = x + track.clientWidth > track.scrollWidth - 8;
  };
  track.addEventListener('scroll', update, { passive: true });
  const box = h('div', { class: 'scroller' }, track, prev, next);
  box.addEventListener('mouseenter', update);
  return box;
}

const blank = () => h('span', { class: 'card' }, h('span', { class: 'poster' }), h('b', {}, ' '), h('small', {}, ' '));
export function row(title, href, list) {
  return h('section', { class: 'row' }, header(title, href), scroller(list ? list.map(card) : Array.from({ length: 8 }, blank)));
}

const near = (el, run, margin) => {
  const o = new IntersectionObserver(seen => {
    if (seen.some(s => s.isIntersecting)) run(o);
  }, { rootMargin: margin });
  o.observe(el);
  return o;
};
// A row that asks for its titles only once it is nearly on screen.
export function lazyRow(title, href, load) {
  const el = row(title, href);
  const start = async () => {
    try {
      const list = await load();
      if (!list.length) { el.remove(); return; }
      el.replaceChild(scroller(list.map(card)), el.lastChild);
    } catch (e) {
      el.replaceChild(errorBox(e, () => { el.replaceChild(row('', null).lastChild, el.lastChild); start(); }), el.lastChild);
    }
  };
  near(el, o => { o.disconnect(); start(); }, '500px 0px');
  return el;
}

// An endless grid. `load(page)` gives items; an empty page ends it (pages can
// be short in the middle of a list).
export function grid(load, emptyText) {
  const list = h('div', { class: 'grid' });
  const end = h('div', { class: 'grid-end' });
  const seen = {};
  let page = 0, busy = false, done = false, dead = false, count = 0;
  const visible = () => end.isConnected && end.getBoundingClientRect().top < window.innerHeight + 900;
  async function more() {
    if (busy || done || dead) return;
    busy = true;
    clear(end).appendChild(loader());
    try {
      const found = await load(page);
      if (dead) return;
      page++;
      done = !found.length;
      const fresh = document.createDocumentFragment();
      for (const it of found) if (!seen[it.titleId]) { seen[it.titleId] = 1; count++; fresh.appendChild(card(it)); }
      list.appendChild(fresh);
      clear(end);
      if (done && !count) end.appendChild(note(emptyText || t('empty')));
      busy = false;
      if (!done) requestAnimationFrame(() => { if (visible()) more(); });
    } catch (e) {
      busy = false;
      if (!dead) clear(end).appendChild(errorBox(e, more));
      done = false;
    }
  }
  const watcher = near(end, () => { if (!end.querySelector('[role=alert]')) more(); }, '900px 0px');
  const el = h('div', {}, list, end);
  el.stop = () => { dead = true; watcher.disconnect(); };
  return el;
}

export function select(label, options, value, onchange, cls) {
  const el = h('select', { class: cls || 'select', 'aria-label': label, title: label },
    options.map(([v, name]) => h('option', { value: v }, name)));
  el.value = value;
  el.addEventListener('change', () => onchange(el.value));
  return el;
}
export function segmented(label, options, value, onpick) {
  const el = h('div', { class: 'segmented', role: 'group', 'aria-label': label });
  const draw = v => {
    for (const b of el.children) b.setAttribute('aria-pressed', String(b.dataset.v === v));
  };
  for (const [v, name] of options) {
    el.appendChild(h('button', { 'data-v': v, onclick: () => { draw(v); onpick(v); } }, name));
  }
  draw(value);
  return el;
}
// A − or + that repeats while it's held, then goes five at a time. `run` gets
// how many steps to take. Keys and remotes only click: one step each.
export function holdButton(label, sign, run) {
  let timer, held = false;
  const stop = () => clearTimeout(timer);
  const el = h('button', { class: 'ctl', 'aria-label': label, title: label }, sign);
  el.addEventListener('pointerdown', e => {
    if (e.button || el.disabled) return;
    held = true;
    run(1);
    const since = Date.now();
    const again = () => {
      if (!el.isConnected || el.disabled) return;
      run(Date.now() - since > 1500 ? 5 : 1);
      timer = setTimeout(again, 100);
    };
    stop();
    timer = setTimeout(again, 400);
  });
  for (const name of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) el.addEventListener(name, stop);
  el.addEventListener('pointercancel', () => { held = false; });
  el.addEventListener('contextmenu', e => e.preventDefault()); // a long press on Android
  el.addEventListener('click', e => {
    const counted = held && e.detail > 0; // the press already took its step
    held = false;
    if (!counted) run(1);
  });
  return el;
}
export const chip = (name, on, onclick) => h('button', { class: 'chip', 'aria-pressed': String(on), onclick }, name);
