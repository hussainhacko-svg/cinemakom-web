import * as api from './api.js';
import * as store from './store.js';
import {
  t, local, meta, length, minutesLeft, episodeName, seasonCount, titleCount, isArabic,
  subtitleOptions, seconds,
} from './i18n.js';
import {
  h, add, clear, icon, img, card, row, lazyRow, grid, header, scroller, fill, select, segmented, chip, joined, display, note, dir, loader, errorBox,
} from './ui.js';

const lang = () => (isArabic() ? 'ar' : 'en');
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function favoriteButton(it, round) {
  const el = h('button', { class: round ? 'round' : 'btn', onclick: () => { store.toggleFavorite(it); draw(); } });
  const draw = () => {
    const on = store.isFavorite(it.titleId);
    clear(el);
    el.setAttribute('aria-pressed', String(on));
    el.setAttribute('aria-label', t('favorite'));
    add(el, [icon('library', on), !round && t(on ? 'inFavorites' : 'favorite')]);
  };
  draw();
  return el;
}
const playLabel = target => [
  t(target.left ? 'resume' : 'play'), target.s && t('shortEpisode', target.s, target.e), target.left && minutesLeft(target.left),
].filter(Boolean).join(' · ');

// ---- Home ----

function hero(list) {
  const track = h('div', { class: 'hero-track' });
  const info = h('div', { class: 'hero-info' });
  const bulbs = h('div', { class: 'bulbs' });
  let at = -1, visible = true, held = false;

  const slides = list.map((b, i) => {
    const pic = h('img', { alt: '', width: 1350, height: 500, decoding: 'async' });
    pic.addEventListener('error', () => pic.remove());
    if (i === 0) { pic.setAttribute('fetchpriority', 'high'); pic.src = b.cover; }
    const el = h('a', { class: 'slide', href: '/title/' + b.titleId, 'aria-label': local(b) }, pic);
    el.picture = () => { if (!pic.getAttribute('src')) pic.src = b.cover; };
    track.appendChild(el);
    bulbs.appendChild(h('button', { tabindex: -1, 'aria-label': local(b), onclick: () => go(i) }));
    return el;
  });
  const offset = el => {
    const a = el.getBoundingClientRect(), b = track.getBoundingClientRect();
    return document.documentElement.dir === 'rtl' ? a.right - b.right : a.left - b.left;
  };
  const go = i => track.scrollBy({ left: offset(slides[i]), behavior: reduced() ? 'auto' : 'smooth' });

  function show(i) {
    if (i === at) return;
    if (at >= 0) bulbs.children[at].className = '';
    at = i;
    bulbs.children[i].className = 'on';
    const b = list[i];
    const target = store.playTarget(b);
    clear(info);
    add(info, [h('p', { class: 'eyebrow' }, t('nowShowing')), h('h1', display(local(b)), local(b)),
      h('p', { class: 'caption' }, joined(meta(b).concat(b.series ? t('oneSeries') : length(b.duration)))),
      h('div', { class: 'actions' },
        h('a', { class: 'btn primary', href: '/watch/' + target.id }, icon('play'), playLabel({ left: target.left })), favoriteButton(b, true))]);
  }
  let waiting = false;
  track.addEventListener('scroll', () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      let best = 0;
      slides.forEach((s, i) => { if (Math.abs(offset(s)) < Math.abs(offset(slides[best]))) best = i; });
      show(best);
      slides[best].picture();
      if (slides[best + 1]) slides[best + 1].picture();
    });
  }, { passive: true });

  const el = h('section', { class: 'hero', 'aria-label': t('nowShowing') }, bulbs, track, info);
  for (const [on, off] of [['mouseenter', 'mouseleave'], ['touchstart', 'touchend'], ['focusin', 'focusout']]) {
    el.addEventListener(on, () => { held = true; }, { passive: true });
    el.addEventListener(off, () => { held = false; }, { passive: true });
  }
  new IntersectionObserver(s => { visible = s[s.length - 1].isIntersecting; }).observe(el);
  // Only the first cover loads with the page; the next one just before its turn.
  const timer = setInterval(() => {
    if (!el.isConnected || !visible || held || document.hidden || reduced()) return;
    const next = (at + 1) % slides.length;
    slides[next].picture();
    setTimeout(() => { if (!held && el.isConnected) go(next); }, 1500);
  }, 10000);
  el.stop = () => clearInterval(timer);
  show(0);
  return el;
}

function continueCard(r, changed) {
  const name = local(r.title);
  const ep = r.done ? r.next : r.s ? r : null;
  const href = '/watch/' + (r.done ? r.next.id : r.videoId);
  return h('div', { class: 'continue' },
    h('a', { class: 'thumb', href: '/title/' + r.title.id, 'aria-label': name }, r.title.poster && img(r.title.poster)),
    h('a', { class: 'grow', href },
      h('b', { dir: 'auto' }, name),
      ep && h('small', {}, t('season', ep.s) + ' · ' + t('episode', ep.e)),
      r.done ? h('small', { class: 'accent' }, t('upNext')) : [
        h('span', { class: 'bar' }, h('i', { style: `width:${Math.round(100 * r.pos / r.dur)}%` })),
        h('small', {}, minutesLeft(r.dur - r.pos))]),
    h('button', {
      class: 'bare', 'aria-label': t('removeFromContinue') + ': ' + name, title: t('removeFromContinue'),
      onclick: () => { store.hideFromContinue(r.title.id); changed(); },
    }, icon('close')));
}

export function home() {
  const top = h('div', { class: 'hero-box' });
  const going = h('div');
  const rows = h('div');
  const el = h('div', { class: 'page home' }, h('div', { class: 'phone-logo' }, logo()), top, going, rows);

  const drawContinue = () => {
    const list = store.continueWatching().slice(0, 12);
    clear(going);
    if (list.length) add(going, [header(t('continueWatching'), '/library'), scroller(list.map(r => continueCard(r, drawContinue)), 'continues')]);
  };
  const key = k => lazyRow(t(k), '/list/' + k, () => api.list(k, 0));
  const loadGroups = async () => {
    const box = h('div', {}, row(t('loading')), row(t('loading')));
    rows.appendChild(box);
    try {
      const groups = await api.groups(lang());
      clear(box);
      add(box, groups.map(g => row(g.title, g.more ? '/group/' + g.id : null, g.items)));
    } catch (e) {
      clear(box).appendChild(errorBox(e, () => { box.remove(); loadGroups(); }));
    }
  };
  const loadRows = () => {
    loadGroups();
    add(rows, ['featured', 'latest-movies', 'latest-series', 'most-watched', 'new-releases', 'recently-added'].map(key));
    const genreRows = h('div');
    rows.appendChild(genreRows);
    api.genres(lang()).then(list => add(genreRows, list.slice(0, 12).map(g =>
      lazyRow(g.title, '/genre/' + g.id, () => api.genre({ id: g.id }, 0)))), () => {});
  };

  let banner;
  loadRows();
  // With Cinemana out of reach the reason is said once, not on every row;
  // the rows come back with the hero.
  fill(top, () => api.banners().catch(e => {
    if (e.kind === 'offline' || e.kind === 'unreachable') rows.hidden = true;
    throw e;
  }), list => {
    if (rows.hidden) { rows.hidden = false; clear(rows); loadRows(); }
    return (banner = list.length ? hero(list) : '');
  });

  return { el, title: '', show: drawContinue, destroy: () => { if (banner && banner.stop) banner.stop(); } };
}

export const logo = () => h('a', { class: 'logo', href: '/', 'aria-label': 'Cinemakom' },
  h('img', { src: '/icons/mark-small.svg', alt: '', width: 36, height: 36 }),
  h('span', {}, h('b', { class: 'latin' }, 'CINEMAKOM'), h('b', { class: 'arabic', lang: 'ar' }, 'سينماكم')));

// ---- Lists ----

const heading = (title, ...rest) => h('div', { class: 'heading' },
  h('button', { class: 'round back', 'aria-label': t('back'), onclick: () => window.goBack() }, icon('prev')), h('h1', display(title), title), rest);

export function list(key) {
  if (!Object.prototype.hasOwnProperty.call(api.lists, key)) return null;
  const g = grid(p => api.list(key, p));
  return { el: h('div', { class: 'page' }, heading(t(key)), g), title: t(key), destroy: g.stop };
}
export function group(groupId) {
  const all = api.groups(lang());
  // Cinemana says some groups have pages and then sends none: the titles Home
  // has are the list then.
  const g = grid(async p => {
    const items = await api.group(groupId, p);
    if (items.length || p) return items;
    const known = (await all.catch(() => [])).find(x => x.id === groupId);
    return known ? known.items : items;
  });
  const top = h('div', {}, heading(' '));
  const page = { el: h('div', { class: 'page' }, top, g), title: '', destroy: g.stop };
  all.then(list => {
    const found = list.find(x => x.id === groupId);
    if (found) { page.title = found.title; page.retitle(); clear(top).appendChild(heading(found.title)); }
  }, () => {});
  return page;
}

export function genre(genreId) {
  const o = { id: genreId, series: false, sort: 'desc', lang: '' };
  const top = h('div', {}, heading(' '));
  const languages = h('span');
  const body = h('div');
  let current;
  const reload = () => {
    if (current) current.stop();
    const asked = Object.assign({}, o);
    current = grid(p => api.genre(asked, p));
    clear(body).appendChild(current);
  };
  const loadLanguages = async () => {
    const series = o.series;
    const found = await api.genreLanguages(genreId, series).catch(() => []);
    if (series !== o.series) return;
    clear(languages);
    if (found.length > 1) {
      languages.appendChild(select(t('audioLanguage'), [['', t('allLanguages')]].concat(found.map(l => [l.id, local(l)])), o.lang,
        v => { o.lang = v; reload(); }));
    }
  };
  const tools = h('div', { class: 'tools' },
    segmented(t('browseGenres'), [['1', t('movies')], ['2', t('series')]], '1', v => { o.series = v === '2'; o.lang = ''; loadLanguages(); reload(); }),
    languages,
    select(t('sort'), ['desc', 'asc', 'r_desc', 'r_asc', 'views_desc', 'title_asc', 'title_desc'].map(s => [s, t(s)]), 'desc', v => { o.sort = v; reload(); }));
  const page = { el: h('div', { class: 'page' }, top, tools, body), title: '', destroy: () => current.stop() };
  api.genres(lang()).then(all => {
    const g = all.find(x => x.id === genreId);
    if (g) { page.title = g.title; page.retitle(); clear(top).appendChild(heading(g.title)); }
  }, () => {});
  loadLanguages();
  reload();
  return page;
}

// ---- Search ----

export function search(_, params) {
  let q = params.q || '', kind = 'all', timer, current;
  const body = h('div');
  const input = h('input', {
    type: 'search', placeholder: t('searchHint'), 'aria-label': t('searchHint'), autocomplete: 'off', enterkeyhint: 'search', maxlength: 100, value: q,
  });
  const form = h('form', { class: 'search-field', role: 'search', onsubmit: e => { e.preventDefault(); store.remember(q = input.value.trim()); input.blur(); run(); } },
    icon('search'), input);
  const kinds = segmented(t('search'), [['all', t('all')], ['1', t('movies')], ['2', t('series')]], kind, v => { kind = v; run(); });
  const el = h('div', { class: 'page' }, h('h1', { class: 'display' }, t('search')), form, kinds, body);

  const start = () => {
    const recent = store.recent();
    const genres = h('div');
    clear(body);
    if (recent.length) {
      add(body, [h('div', { class: 'section' }, h('h2', {}, t('recentSearches')),
        h('button', { class: 'link', onclick: () => { store.forget(); start(); } }, t('clearAll'))),
      h('ul', { class: 'recent' }, recent.map(r => h('li', {},
        h('button', { class: 'grow', dir: 'auto', onclick: () => { input.value = q = r; store.remember(r); run(); } }, icon('history'), r),
        h('button', { class: 'bare', 'aria-label': t('removeSearch', r), onclick: () => { store.forget(r); start(); } }, icon('close')))))]);
    }
    add(body, [header(t('browseGenres')), genres]);
    fill(genres, () => api.genres(lang()), all => h('div', { class: 'tiles' }, all.map(g => h('a', { href: '/genre/' + g.id }, g.title))));
  };
  const run = () => {
    clearTimeout(timer);
    if (current) { current.stop(); current = null; }
    kinds.hidden = !q;
    page.replacePath('/search' + (q ? '?q=' + encodeURIComponent(q) : ''));
    if (!q) return start();
    const asked = q, only = kind;
    // A page with nothing of the chosen kind isn't the end of the results.
    let skipped = 0;
    current = grid(async p => {
      for (;;) {
        const found = await api.search(asked, p + skipped);
        const kept = found.filter(i => only === 'all' || i.series === (only === '2'));
        if (kept.length || !found.length || skipped > 20) return kept;
        skipped++;
      }
    }, t('noResults', asked));
    current.addEventListener('click', e => { if (e.target.closest('.card')) store.remember(asked); });
    clear(body).appendChild(current);
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { const v = input.value.trim(); if (v !== q) { q = v; run(); } }, 400);
  });
  const page = {
    el, title: t('search'), destroy: () => { clearTimeout(timer); if (current) current.stop(); },
    hide: () => { clearTimeout(timer); input.value = q; },
    show: first => {
      if (!first) return;
      run();
      if (!q && window.matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
    },
  };
  return page;
}

// ---- A title ----

export function title(titleId, params, page) {
  const el = h('div', { class: 'page title-page' }, loader());
  const self = { el, title: '' };
  const load = async () => {
    clear(el).appendChild(loader());
    try {
      const it = await api.details(titleId);
      // A link to an episode opens its series.
      if (it.titleId !== titleId) { self.keep = false; self.redirect('/title/' + it.titleId); return; }
      draw(it);
    } catch (e) {
      clear(el);
      add(el, [heading(' '), errorBox(e, load)]);
    }
  };

  function draw(it) {
    const name = local(it);
    self.title = name;
    self.retitle();
    const actions = h('div', { class: 'actions' });
    const seasonsFact = h('span');
    const episodesBox = h('section', { class: 'episodes' });
    let list = [], season = 0, block = 0, opened = false;

    const drawActions = () => {
      const target = store.playTarget(it);
      const row = !it.series && store.progress(it.titleId);
      clear(actions);
      add(actions, [
        h('a', { class: 'btn primary', href: '/watch/' + target.id }, icon('play'), playLabel(target)), favoriteButton(it),
        it.trailer && h('a', { class: 'btn', href: 'https://www.youtube.com/watch?v=' + it.trailer, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), t('trailer')),
        !it.series && h('button', { class: 'btn', onclick: () => { if (row && row.done) store.clearProgress(it.titleId); else store.markWatched(it); drawActions(); } },
          icon('check'), t(row && row.done ? 'markUnwatched' : 'markWatched')),
        row && !row.done && h('button', { class: 'btn', onclick: () => { store.clearProgress(it.titleId); drawActions(); } }, icon('undo'), t('clearProgress'))]);
    };

    const drawEpisodes = () => {
      const seasons = list.map(e => e.s).filter((s, i, a) => a.indexOf(s) === i);
      const last = store.playTarget(it);
      if (!opened) {
        opened = true;
        const current = list.find(e => e.id === last.id) || list[0];
        season = current.s;
        block = Math.floor(list.filter(e => e.s === season).indexOf(current) / 50);
      }
      const inSeason = list.filter(e => e.s === season);
      const blocks = Math.ceil(inSeason.length / 50);
      const shown = inSeason.slice(block * 50, block * 50 + 50);
      clear(episodesBox);
      add(episodesBox, [
        header(t('episodes')),
        seasons.length > 1 && scroller(seasons.map(s => chip(t('season', s), s === season, () => { season = s; block = 0; drawEpisodes(); })), 'chips'),
        blocks > 1 && scroller(Array.from({ length: blocks }, (_, b) => {
          const part = inSeason.slice(b * 50, b * 50 + 50);
          return chip(`${part[0].label.first}–${part[part.length - 1].label.last}`, b === block, () => { block = b; drawEpisodes(); });
        }), 'chips'),
        h('ul', { class: 'episode-list' }, shown.map(ep => {
          const p = store.progress(ep.id);
          const done = p && p.done;
          return h('li', { class: ep.id === last.id ? 'current' : '' },
            h('a', { class: 'grow', href: '/watch/' + ep.id },
              h('span', { class: 'numeral' + (done ? ' done' : p ? ' started' : '') }, String(ep.label.first).padStart(2, '0')),
              h('span', { class: 'grow' }, h('b', {}, episodeName(ep.label)),
                h('small', {}, joined([length(ep.duration), ep.label.finale && t('final'), done ? t('watched') : p && minutesLeft(p.dur - p.pos)])),
                p && !done && h('span', { class: 'bar' }, h('i', { style: `width:${Math.round(100 * p.pos / p.dur)}%` })))),
            h('button', {
              class: 'bare' + (done ? ' accent' : ''), 'aria-pressed': String(!!done),
              'aria-label': t('watched') + ': ' + episodeName(ep.label), title: t(done ? 'markUnwatched' : 'markWatched'),
              onclick: () => {
                if (done) store.clearProgress(ep.id); else store.markWatched(it, ep, list[list.indexOf(ep) + 1]);
                const y = window.scrollY;
                drawActions(); drawEpisodes();
                window.scrollTo(0, y);
                const again = episodesBox.querySelectorAll('li button')[shown.indexOf(ep)];
                if (again) again.focus({ preventScroll: true });
              },
            }, icon('check')));
        }))]);
    };
    const loadEpisodes = () => fill(episodesBox, () => api.episodes(it.titleId), found => {
      if (!found.length) return '';
      list = found;
      const n = list.map(e => e.s).filter((s, i, a) => a.indexOf(s) === i).length;
      clear(seasonsFact).textContent = seasonCount(n);
      setTimeout(drawEpisodes);
      return '';
    });

    const crew = people => people.slice(0, 3).map((p, i) => [i ? t('comma') : '', h('a', { href: '/person/' + p.id }, h('bdi', {}, p.name))]);
    const fact = (label, value) => value && value.length !== 0 && [h('dt', {}, label), h('dd', {}, value)];
    const about = local({ en: it.enText, ar: it.arText });
    const people = it.directors.concat(it.writers, it.cast).filter((p, i, a) => a.findIndex(x => x.id === p.id) === i);
    const similar = h('div');

    clear(el);
    add(el, [
      h('button', { class: 'round back', 'aria-label': t('back'), onclick: () => window.goBack() }, icon('prev')),
      h('div', { class: 'title-top' },
        h('span', { class: 'poster' }, it.poster && img(it.poster, '', true)),
        h('div', { class: 'title-main' },
          h('h1', display(name), name),
          h('p', { class: 'caption' }, joined([it.year, t(it.series ? 'oneSeries' : 'movie'), it.series ? '' : length(it.duration)])),
          actions,
          about && h('p', { class: 'synopsis', dir: dir(about) }, about),
          h('div', { class: 'genre-chips' }, it.genres.map(g => h('a', { class: 'chip', href: '/genre-name/' + encodeURIComponent(local(g)) }, local(g))))),
        h('dl', { class: 'about' },
          fact(t('originalTitle'), it.other && it.other !== name && h('bdi', {}, it.other)),
          fact(t('directedBy'), crew(it.directors)), fact(t('writtenBy'), crew(it.writers)),
          fact(t('audio'), local(it.audio)), fact(t('subtitles'), it.subtitles.map(s => t(s.lang)).join(t('comma'))),
          fact(t('length'), it.series ? seasonsFact : length(it.duration)))),
      it.series && episodesBox,
      people.length > 0 && h('section', {}, header(t('cast')), scroller(people.map(p => h('a', { class: 'person', href: '/person/' + p.id },
        h('span', { class: 'face', 'data-initial': p.name.charAt(0) }, p.photo && img(p.photo)), h('b', { dir: 'auto' }, p.name), h('small', {}, t(p.role)))))),
      similar]);
    drawActions();
    if (it.series) loadEpisodes();
    similar.appendChild(lazyRow(t('similar'), null, () => api.similar(it)));
    self.show = () => { drawActions(); if (list.length) { opened = false; drawEpisodes(); } };
  }
  // After the router has the page, so a fast answer can set its title.
  setTimeout(load);
  return self;
}

// A title only names its genres; the genre list has their ids.
export function genreName(name) {
  const el = h('div', { class: 'page' }, loader());
  const page = { el, title: name, keep: false };
  api.genres(lang()).then(all => {
    if (!page.isCurrent()) return;
    const g = all.find(x => x.title === name);
    page.redirect(g ? '/genre/' + g.id : '/search');
  }, e => { clear(el).appendChild(errorBox(e, () => location.reload())); });
  return page;
}

export function person(staffId) {
  const el = h('div', { class: 'page' });
  const self = { el, title: '' };
  fill(el, () => api.person(staffId, lang()), p => {
    self.title = p.name;
    setTimeout(() => self.retitle());
    return [h('button', { class: 'round back', 'aria-label': t('back'), onclick: () => window.goBack() }, icon('prev')),
      h('div', { class: 'person-top' }, h('span', { class: 'face', 'data-initial': p.name.charAt(0) }, p.photo && img(p.photo, '', true)),
        h('div', {}, h('h1', display(p.name), p.name), h('p', { class: 'caption' }, joined([p.role, titleCount(p.items.length)])))),
      h('div', { class: 'grid' }, p.items.map(card))];
  });
  return self;
}

// ---- Library and Settings ----

export function library() {
  let tab = store.continueWatching().length || !store.favorites().length ? 'c' : 'f';
  const body = h('div');
  const draw = () => {
    const list = tab === 'c' ? store.continueWatching() : store.favorites();
    clear(body).appendChild(!list.length ? note(t(tab === 'c' ? 'continueEmpty' : 'favoritesEmpty'))
      : h('div', { class: tab === 'c' ? 'continue-grid' : 'grid' }, list.map(x => (tab === 'c' ? continueCard(x, draw) : card(x)))));
  };
  return {
    title: t('library'), show: draw,
    el: h('div', { class: 'page' }, h('h1', { class: 'display' }, t('library')),
      segmented(t('library'), [['c', t('continueWatching')], ['f', t('favorites')]], tab, v => { tab = v; draw(); }), body),
  };
}

export function settings() {
  const setting = (label, name, options, changed) => h('label', { class: 'setting' }, h('span', {}, label),
    select(label, options, store.pref(name), v => { store.setPref(name, v); if (changed) changed(); }));
  const reload = () => location.reload(); // every page is in the new language or palette
  return {
    title: t('settings'),
    el: h('div', { class: 'page settings' }, h('h1', { class: 'display' }, t('settings')),
      h('h2', {}, t('general')), h('div', { class: 'settings-group' },
        setting(t('language'), 'lang', [['en', 'English'], ['ar', 'العربية']], reload),
        setting(t('theme'), 'theme', ['marquee', 'bordeaux', 'tigris'].map(x => [x, t(x)]), reload)),
      h('h2', {}, t('playback')), h('div', { class: 'settings-group' },
        setting(t('defaultQuality'), 'quality', [['auto', t('auto')]].concat([2160, 1080, 720, 480, 360, 240].map(q => [String(q), q === 2160 ? '4K' : q + 'p']))),
        setting(t('defaultSubtitles'), 'subtitles', ['ar', 'en', 'off'].map(x => [x, t(x)])),
        setting(t('subtitleSize'), 'subtitleSize', subtitleOptions.size()),
        setting(t('subtitleColor'), 'subtitleColor', subtitleOptions.color()),
        setting(t('subtitleBackground'), 'subtitleBackground', subtitleOptions.background()),
        setting(t('subtitlePosition'), 'subtitlePosition', subtitleOptions.position()),
        setting(t('skipIntros'), 'skipIntros', [['off', t('notOn')], ['on', t('on')]]),
        setting(t('skipLength'), 'skipLength', [5, 10, 15, 20, 30, 60].map(n => [String(n), seconds(n)]))),
      note(t('storedHere'))),
  };
}

export function welcome(done) {
  let picked = /^ar/i.test(navigator.language || '') ? 'ar' : 'en';
  const el = h('main', { class: 'welcome' });
  const draw = () => {
    document.documentElement.lang = picked;
    document.documentElement.dir = picked === 'ar' ? 'rtl' : 'ltr';
    clear(el);
    add(el, [h('img', { src: '/icons/mark-full.svg', alt: 'Cinemakom', width: 112, height: 112 }), h('h1', {}, 'Choose your language', h('br'), h('span', { lang: 'ar' }, 'اختر لغتك')),
      h('div', { class: 'languages' }, [['en', 'English'], ['ar', 'العربية']].map(([v, name]) =>
        h('button', { lang: v, 'aria-pressed': String(v === picked), onclick: () => { picked = v; draw(); el.querySelector(`button[lang=${v}]`).focus(); } }, name))),
      h('button', { class: 'btn primary', onclick: () => { store.setPref('lang', picked); done(); } }, t('continue')),
      h('p', { class: 'caption' }, t('changeLater'))]);
  };
  draw();
  return el;
}
