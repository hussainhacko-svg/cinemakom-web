// Cinemana's JSON is inconsistent: ids and numbers arrive as strings, images
// as URLs, paths or placeholders. These helpers never throw and skip bad
// records. No DOM here, so Node can test it (tools/check.mjs).

const IMAGE_HOST = 'https://cnth2.shabakaty.com/';

const text = v => {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  return s === 'null' ? '' : s;
};
const num = v => { const n = parseFloat(text(v)); return isFinite(n) ? n : 0; };
const id = v => { const s = text(v); return s && s !== '0' ? s : ''; };
const unescapeUrl = s => s.replace(/&amp;/g, '&');

export function httpUrl(v) {
  const s = unescapeUrl(text(v));
  return /^https?:\/\//i.test(s) ? s.replace(/^http:/i, 'https:') : '';
}

export function image(...candidates) {
  for (const raw of candidates) {
    const s = unescapeUrl(text(raw));
    if (!s || /loadingImages|defaultImages/i.test(s)) continue;
    if (/^https?:\/\//i.test(s)) return httpUrl(s);
    const path = s.replace(/^\//, '');
    if (path.indexOf('vascin-') === 0) return IMAGE_HOST + path;
  }
  return '';
}

const names = list => (Array.isArray(list) ? list : list ? [list] : [])
  .map(c => ({ en: text(c && c.en_title), ar: text(c && c.ar_title) }))
  .filter(c => c.en || c.ar);

// `episode_flag` decides the number shown (docs/API.md, Series and episodes).
export function episodeLabel(n, flag) {
  switch (text(flag)) {
    case '1000': return { first: n, last: n, finale: true };
    case '0001': return { first: n - 1, last: n - 1, finale: false };
    case '1001': return { first: n - 1, last: n - 1, finale: true };
    case '0010': return { first: n, last: n + 1, finale: false };
    case '0020': case '0100': return { first: n, last: n + 2, finale: false };
    default: return { first: n, last: n, finale: false };
  }
}

export function item(m) {
  if (!m || typeof m !== 'object') return null;
  const nb = id(m.nb) || id(m.id);
  const en = text(m.en_title) || text(m.title) || text(m.name);
  const ar = text(m.ar_title);
  const other = text(m.other_title);
  if (!nb || !(en || ar || other)) return null;
  const yearMatch = /(1[89]\d\d|2\d\d\d)/.exec(text(m.year) + ' ' + text(m.mDate));
  const root = id(m.rootSeries);
  return {
    id: nb,
    titleId: root || nb, // a series is its first episode
    en: en || ar || other, ar: ar || en || other, other,
    series: text(m.kind) === '2',
    year: yearMatch ? yearMatch[1] : '',
    genres: names(m.categories),
    duration: num(m.duration),
    season: num(m.season), episode: num(m.episodeNummer),
    poster: image(m.imgMediumThumbObjUrl, m.imgThumbObjUrl, m.imgObjUrl),
  };
}

export function items(json) {
  let list = json;
  if (json && !Array.isArray(json)) {
    list = json.info || json.recommendations || json.items || json.content || json.data || [];
  }
  const seen = {};
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const it = item(raw);
    if (it && !seen[it.id]) { seen[it.id] = 1; out.push(it); }
  }
  return out;
}

export function banners(json) {
  const out = [];
  for (const raw of Array.isArray(json) ? json : []) {
    const it = item(raw);
    const cover = image(raw && raw.imgObjUrl);
    if (!it || !cover) continue;
    const ep = /[?&]lastEpisodeVideoID=(\d+)/.exec(unescapeUrl(text(raw.link)));
    it.cover = cover;
    if (ep && ep[1] !== '0') it.linked = ep[1];
    out.push(it);
  }
  return out;
}

export function groups(json) {
  const list = (json && json.groups) || [];
  return (Array.isArray(list) ? list : []).map(g => ({
    id: id(g && g.groupsID), title: text(g && g.title), items: items(g && g.content),
    more: !!(g && Number(g.hasPagination)),
  })).filter(g => g.id && g.title && g.items.length);
}

export const genres = json => (Array.isArray(json) ? json : [])
  .map(g => ({ id: id(g && g.nb), title: text(g && g.title) }))
  .filter(g => g.id && g.title);

export function genreLanguages(json, genreId, series) {
  const cat = (Array.isArray(json) ? json : []).find(c => c && text(c.nb) === genreId);
  return ((cat && cat.langArray) || [])
    .map(l => ({
      id: id(l.langNb), en: text(l.lang_en_title), ar: text(l.lang_ar_title),
      count: num(series ? l.langFreqSeries : l.langFreq),
    }))
    .filter(l => l.id && l.count > 0 && (l.en || l.ar))
    .sort((a, b) => b.count - a.count);
}

const people = (list, role) => (Array.isArray(list) ? list : []).map(p => ({
  id: id(p && p.nb), name: text(p && p.name), role,
  photo: image(p && p.staff_img_medium_thumb, p && p.staff_img_thumb),
})).filter(p => p.id && p.name);

function subtitles(m) {
  const styled = {}; // languages with an ASS track, which this site can't show
  const best = {}; // one plain track per language, vtt before srt
  const add = (lang, url, format) => {
    if (!url || !lang) return;
    const path = url.split('?')[0].toLowerCase();
    const f = format || (/\.vtt$/.test(path) ? 'vtt' : /\.srt$/.test(path) ? 'srt' : '');
    if (f === 'ass' || f === 'ssa' || /\.(ass|ssa)$/.test(path)) styled[lang] = 1;
    if (f !== 'vtt' && f !== 'srt') return;
    if (!best[lang] || (best[lang].format === 'srt' && f === 'vtt')) best[lang] = { lang, url, format: f };
  };
  for (const t of Array.isArray(m.translations) ? m.translations : []) {
    const l = (text(t && t.type) || text(t && t.name)).toLowerCase();
    add(/^ar/.test(l) ? 'ar' : /^en/.test(l) ? 'en' : '', image(t && t.file), text(t && t.extention).toLowerCase());
  }
  if (!best.ar) add('ar', image(m.arTranslationFilePath));
  if (!best.en) add('en', image(m.enTranslationFilePath));
  return {
    subtitles: ['ar', 'en'].filter(l => best[l]).map(l => best[l]),
    styledOnly: ['ar', 'en'].filter(l => styled[l] && !best[l]),
  };
}

export function details(json) {
  const it = item(json);
  if (!it) return null;
  const trailer = /(?:v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(text(json.trailer));
  const spoken = names(json.videoLanguages);
  return Object.assign(it, subtitles(json), {
    enText: text(json.en_content), arText: text(json.ar_content),
    cast: people(json.actorsInfo, 'actor'),
    directors: people(json.directorsInfo, 'director'),
    writers: people(json.writersInfo, 'writer'),
    audio: spoken[0] || null,
    spoken: spoken.map(l => l.en || l.ar),
    trailer: trailer ? trailer[1] : '',
    intros: (Array.isArray(json.introSkipping) ? json.introSkipping : [])
      .map(r => ({ start: num(r && r.start), end: num(r && r.end) }))
      .filter(r => r.end > r.start),
  });
}

export function episodes(json) {
  const seen = {};
  const out = [];
  (Array.isArray(json) ? json : []).forEach((m, i) => {
    const nb = id(m && m.nb);
    if (!nb || seen[nb]) return;
    seen[nb] = 1;
    const n = num(m.episodeNummer) >= 1 ? num(m.episodeNummer) : i + 1;
    out.push({
      id: nb, s: Math.max(1, num(m.season)), e: n,
      label: episodeLabel(n, m.episode_flag), duration: num(m.duration),
    });
  });
  return out.sort((a, b) => a.s - b.s || a.e - b.e);
}

export function streams(json) {
  const out = [];
  for (const s of Array.isArray(json) ? json : []) {
    const url = httpUrl(s && s.videoUrl);
    const h = /(\d{3,4})/.exec(text(s && s.resolution));
    if (url && h) out.push({ url, height: Number(h[1]) });
  }
  return out.sort((a, b) => b.height - a.height);
}

// The exact quality, else the nearest lower one, else the lowest there is.
export function pickQuality(list, height) {
  return list.find(s => s.height <= height) || list[list.length - 1] || null;
}

// Seek previews: sheets of 10 columns of 120x68 frames, one every 10 s.
export function sprites(json) {
  const list = ((json && json.videoThumbnails) || []).map((s, i) => ({
    url: image(s.sprite_url, s.url), order: s.order === undefined ? i : num(s.order),
    rows: Math.min(10, Math.floor(num(s.height) / 68)),
  })).sort((a, b) => a.order - b.order);
  return list.some(s => s.rows && s.url) ? list : null;
}

export const person = json => json && text(json.title) ? {
  name: text(json.title), role: text(json.role),
  photo: image(json.imgMediumThumbObjUrl, json.imgThumbObjUrl), items: items(json.items),
} : null;

// Same ranking as the app: exact, exact without "(year)", prefix, whole word.
export function rank(query, list) {
  const q = query.trim().toLowerCase();
  const score = it => {
    const t = [it.en.toLowerCase(), it.ar.toLowerCase()];
    if (t.some(x => x === q)) return 0;
    if (t.some(x => x.split('(')[0].trim() === q)) return 1;
    if (t.some(x => x.indexOf(q) === 0)) return 2;
    if (t.some(x => (' ' + x.replace(/[.,:;!?()'"\-–_/]/g, ' ') + ' ').indexOf(' ' + q + ' ') >= 0)) return 3;
    return 4;
  };
  return list.map((it, i) => ({ it, i, s: score(it) }))
    .sort((a, b) => a.s - b.s || a.it.en.length - b.it.en.length || a.i - b.i)
    .map(x => x.it);
}

// SRT files become WebVTT, the only format browsers read.
export function toVtt(body, format) {
  const clean = body.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (format === 'vtt' && /^WEBVTT/.test(clean)) return clean;
  return 'WEBVTT\n\n' + clean.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
}
