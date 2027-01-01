// Start-up, navigation and the page shell.
import { pref } from './store.js';
import { applyLanguage, t } from './i18n.js';
import { h, add, clear, icon } from './ui.js';
import * as pages from './pages.js';

const ROUTES = {
  '': pages.home, search: pages.search, title: pages.title, genre: pages.genre, 'genre-name': pages.genreName,
  list: pages.list, group: pages.group, person: pages.person, library: pages.library, settings: pages.settings,
};
const KEPT = 8; // pages kept whole, so Back is instant and lands where you were

let main, at = null, playerModule;
const kept = new Map(); // history entry -> {path, page, y, tracks}

function parse() {
  const path = location.pathname.slice(1).replace(/\/+$/, '');
  const [name, ...rest] = path.split('/');
  const params = {};
  new URLSearchParams(location.search).forEach((value, key) => { params[key] = value; });
  let arg = rest.join('/');
  try { arg = decodeURIComponent(arg); } catch (e) { arg = ''; }
  return { name, arg, params };
}

const TABS = { '': 'home', search: 'search', library: 'library', settings: 'settings' };
function bars() {
  const link = (path, name) => h('a', { href: '/' + path, 'data-tab': path }, icon(name), h('span', {}, t(name)));
  return h('header', { class: 'bar-top' }, pages.logo(), h('nav', { 'aria-label': 'Cinemakom' }, Object.keys(TABS).map(p => link(p, TABS[p]))));
}

function leave() {
  if (!at) return;
  if (at.page.hide) at.page.hide();
  at.y = window.scrollY;
  at.path = at.page.keep === false ? '' : at.shown;
  at.tracks = [].map.call(at.page.el.querySelectorAll('.track,.hero-track'), x => [x, x.scrollLeft]).filter(x => x[1]);
  if (at.page.keep === false) { drop(at.n); }
  at = null;
}
function drop(n) {
  const entry = kept.get(n);
  if (entry && entry.page.destroy) entry.page.destroy();
  kept.delete(n);
}

const currentPath = () => location.pathname + location.search;

// Upgrade bookmarks from the old hash router without adding a Back step.
function upgradeBookmark() {
  if (location.hash.startsWith('#/')) {
    const path = location.hash.slice(1);
    history.replaceState(history.state, '', location.origin + path);
  }
}

function go(path, replace = false) {
  if (!replace && currentPath() === path) return;
  if (replace) history.replaceState(history.state, '', path);
  else history.pushState(null, '', path);
  navigate();
}

let count = 0;
async function navigate() {
  upgradeBookmark();
  const state = history.state;
  const going = state && state.n;
  const first = !at;
  const before = at ? at.n : 0;
  leave();
  let n = going;
  if (!n) {
    // A new entry: whatever was ahead of it is gone.
    n = before + 1;
    history.replaceState({ n }, '');
    kept.forEach((_, k) => { if (k >= n) drop(k); });
  }
  const turn = ++count;
  const path = currentPath();
  const route = parse();
  document.body.classList.toggle('watching', route.name === 'watch');

  let entry = kept.get(n);
  const back = entry && entry.page.keep !== false && entry.path === path;
  if (!back) {
    if (entry) drop(n);
    let make = Object.prototype.hasOwnProperty.call(ROUTES, route.name) && ROUTES[route.name];
    if (route.name === 'watch') {
      // The player loads with the first video.
      clear(main);
      try {
        playerModule = playerModule || await import('./player.js');
      } catch (e) { location.reload(); return; }
      if (turn !== count) return;
      make = playerModule.watch;
    }
    const page = make && (route.arg || !/^(watch|title|genre|group|person|genre-name)$/.test(route.name)) ? make(route.arg, route.params) : null;
    if (!page) { go('/', true); return; }
    entry = { n, page };
    page.isCurrent = () => at === entry && currentPath() === entry.shown && history.state && history.state.n === n;
    page.redirect = target => { if (page.isCurrent()) go(target, true); };
    page.replacePath = target => {
      if (!page.isCurrent()) return;
      history.replaceState(history.state, '', target);
      entry.shown = currentPath();
    };
    // Pages without a title of their own (home) keep both names, as in index.html.
    page.retitle = () => { if (at === entry) document.title = page.title ? page.title + ' · ' + t2() : 'Cinemakom · سينماكم'; };
    kept.set(n, entry);
    if (kept.size > KEPT) {
      // The farthest from here goes first.
      let far = n;
      kept.forEach((_, k) => { if (Math.abs(k - n) > Math.abs(far - n)) far = k; });
      drop(far);
    }
  }
  at = entry;
  entry.shown = path;
  clear(main).appendChild(entry.page.el);
  entry.page.retitle();
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === route.name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (entry.page.show) entry.page.show(!back);
  if (back) for (const [x, left] of entry.tracks || []) x.scrollLeft = left;
  window.scrollTo(0, back ? entry.y || 0 : 0);
  // Keyboards and screen readers start at the new page.
  if (!first && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
}
const t2 = () => (document.documentElement.lang === 'ar' ? 'سينماكم' : 'Cinemakom');

window.goBack = () => {
  if (history.state && history.state.n > 1) history.back(); else go('/', true);
};

// Arrow keys move the focus on TVs, whose browsers have only a remote.
function remote() {
  document.body.classList.add('tv');
  const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  let open = null;
  for (const done of ['change', 'focusout']) document.addEventListener(done, () => { open = null; });
  document.addEventListener('keydown', e => {
    if (e.keyCode === 10009 || e.keyCode === 461) { e.preventDefault(); window.goBack(); return; } // Samsung's and LG's Back
    const d = KEYS[e.key];
    const from = document.activeElement;
    // OK opens a dropdown; until it closes, the arrows are the list's.
    if (from && from.tagName === 'SELECT') {
      if (e.key === 'Enter') {
        open = open === from ? null : from;
        if (open && from.showPicker) { e.preventDefault(); try { from.showPicker(); } catch (x) { open = null; } }
        return;
      }
      if (open === from) { if (e.key === 'Escape') open = null; return; }
    }
    if (!d || e.defaultPrevented || (from && from.type === 'search' && d[0] && from.value)) return;
    // From the video itself, the remote goes to Play first.
    const player = from && from.classList.contains('player') && from.querySelector('.big');
    if (player) { e.preventDefault(); player.focus(); return; }
    const a = from && from !== document.body && from !== main ? from.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0 };
    let best = null, least = Infinity;
    const scope = document.querySelector('[role=dialog]') || document; // an open menu keeps the focus
    for (const x of scope.querySelectorAll('a[href],button:not([tabindex="-1"]),input,select')) {
      if (x === from || x.disabled) continue;
      const b = x.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const dx = (b.left + b.right - a.left - a.right) / 2, dy = (b.top + b.bottom - a.top - a.bottom) / 2;
      const ahead = d[0] ? d[0] * dx : d[1] * (d[1] > 0 ? b.top - a.bottom + 8 : b.bottom - a.top - 8);
      if (ahead <= 0) continue;
      if (d[0] && (b.bottom <= a.top || b.top >= a.bottom)) continue;
      const score = ahead + (d[0] ? Math.abs(dy) : Math.abs(dx) * 0.3);
      if (score < least) { least = score; best = x; }
    }
    if (!best) return;
    e.preventDefault();
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'center', inline: 'center' });
  });
}

function start() {
  applyLanguage();
  document.documentElement.dataset.theme = pref('theme');
  const color = getComputedStyle(document.documentElement).getPropertyValue('--night').trim();
  document.querySelector('meta[name=theme-color]').content = color;
  clear(document.body);
  main = h('main', { id: 'main', tabindex: -1 });
  add(document.body, [h('a', { class: 'skip', href: '#main', onclick: e => { e.preventDefault(); main.focus(); } }, t('skipToPage')), bars(), main]);
  if (/\b(TV|Tizen|Web0S|webOS|AFT\w+|BRAVIA|HbbTV|CrKey)\b|SmartTV|SMART-TV|GoogleTV/i.test(navigator.userAgent)) remote();
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('popstate', navigate);
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest('a[href^="/"]');
    if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin) return;
    e.preventDefault();
    go(link.pathname + link.search);
  });
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/INPUT|SELECT/.test(e.target.tagName) && !document.body.classList.contains('watching')) { e.preventDefault(); go('/search'); }
  });
  navigate();
}

upgradeBookmark();
if (pref('lang')) start();
else {
  clear(document.body).appendChild(pages.welcome(start));
}

// Keeps the site's own files on the device (not on a development machine).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
