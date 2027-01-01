// What the visitor keeps, in this browser only: preferences, favorites and
// how far each video was watched. Nothing is sent anywhere.

const KEY = 'cinemakom.';
const MAX_PROGRESS = 600;
const memory = {}; // private windows and full storage still work for the visit

export function read(name, fallback) {
  if (name in memory) return memory[name];
  try {
    const raw = localStorage.getItem(KEY + name);
    const v = raw ? JSON.parse(raw) : null;
    return v === null ? fallback : v;
  } catch (e) { return fallback; }
}
export function write(name, value) {
  try {
    localStorage.setItem(KEY + name, JSON.stringify(value));
    delete memory[name];
  } catch (e) { memory[name] = value; }
}

// ---- Preferences ----
const DEFAULTS = {
  lang: '', theme: 'marquee', quality: 'auto', subtitles: 'ar', volume: 1,
  subtitleSize: 'medium', subtitleColor: 'white', subtitleBackground: 'outline', subtitlePosition: 'normal',
  skipIntros: 'off', skipLength: '10',
};
export const pref = name => { const p = read('prefs', {}); return name in p ? p[name] : DEFAULTS[name]; };
export function setPref(name, value) {
  const p = Object.assign({}, read('prefs', {}));
  p[name] = value;
  write('prefs', p);
}

// ---- Favorites: the last added first ----
const card = it => ({
  id: it.titleId, titleId: it.titleId, en: it.en, ar: it.ar, series: it.series,
  year: it.year, genres: (it.genres || []).slice(0, 2), poster: it.poster,
});
export const favorites = () => read('favorites', []);
export const isFavorite = titleId => favorites().some(f => f.id === titleId);
export function toggleFavorite(it) {
  const rest = favorites().filter(f => f.id !== it.titleId);
  const add = rest.length === favorites().length;
  write('favorites', add ? [card(it)].concat(rest) : rest);
  return add;
}

// ---- Recent searches ----
export const recent = () => read('recent', []);
export function remember(q) {
  const s = q.trim();
  if (s) write('recent', [s].concat(recent().filter(r => r.toLowerCase() !== s.toLowerCase())).slice(0, 10));
}
export const forget = q => write('recent', q === undefined ? [] : recent().filter(r => r !== q));

// ---- Progress: videoId -> {titleId, title card, s, e, pos, dur, at, done, next} ----
// The rules are the app's (watch_progress.dart, docs/WATCHED.md).

export const finishedAt = (pos, dur) =>
  dur > 0 && (pos >= dur * 0.95 || (dur - pos < 120 && pos * 2 >= dur));

const all = () => read('progress', {});
export const progress = videoId => all()[videoId] || null;
export const resumeAt = row => (row && !row.done && row.pos >= 30 ? row.pos : 0);

function put(rows) {
  const ids = Object.keys(rows);
  if (ids.length > MAX_PROGRESS) {
    ids.sort((a, b) => rows[a].at - rows[b].at).slice(0, ids.length - MAX_PROGRESS).forEach(k => delete rows[k]);
  }
  write('progress', rows);
}

export function saveProgress(it, ep, pos, dur, next) {
  if (!(dur > 0)) return;
  const rows = Object.assign({}, all());
  const videoId = ep ? ep.id : it.titleId;
  rows[videoId] = {
    title: card(it), s: ep ? ep.s : 0, e: ep ? ep.e : 0, pos: Math.floor(pos), dur: Math.floor(dur),
    at: Date.now(), done: finishedAt(pos, dur), next: next ? { id: next.id, s: next.s, e: next.e } : null,
  };
  put(rows);
}

const after = (a, b) => a.s - b.s || a.e - b.e;

// A mark never moves Play back: an episode before the one watched last is
// dated just before it.
export function markWatched(it, ep, next) {
  const rows = Object.assign({}, all());
  const last = latest(it.titleId);
  const videoId = ep ? ep.id : it.titleId;
  const dur = Math.floor((ep || it).duration || 0);
  const behind = ep && last && after(ep, last) < 0;
  rows[videoId] = {
    title: card(it), s: ep ? ep.s : 0, e: ep ? ep.e : 0, pos: dur, dur,
    at: behind ? last.at - 1 : Date.now(), done: true, next: next ? { id: next.id, s: next.s, e: next.e } : null,
  };
  put(rows);
}
export function clearProgress(videoId) {
  const rows = Object.assign({}, all());
  delete rows[videoId];
  put(rows);
}

const sorted = () => {
  const rows = all();
  return Object.keys(rows).map(k => Object.assign({ videoId: k }, rows[k])).sort((a, b) => b.at - a.at);
};
export const latest = titleId => sorted().find(r => r.title.id === titleId) || null;

// One entry per title, newest first. A finished series offers its next
// episode; finished movies, and series with nothing next, leave.
export function continueWatching() {
  const hidden = read('hidden', {});
  const seen = {};
  return sorted().filter(r => {
    const t = r.title.id;
    if (seen[t]) return false;
    seen[t] = 1;
    return (!r.done || r.next) && !(hidden[t] >= r.at);
  });
}
export function hideFromContinue(titleId) {
  const hidden = Object.assign({}, read('hidden', {}));
  hidden[titleId] = Date.now();
  write('hidden', hidden);
}

// What Play does: carry on, the next episode, or the start.
export function playTarget(it) {
  const row = latest(it.titleId);
  if (!it.series) return { id: it.titleId, left: resumeAt(row) ? row.dur - row.pos : 0 };
  if (!row) return { id: it.linked || it.titleId };
  if (!row.done) return { id: row.videoId, s: row.s, e: row.e, left: resumeAt(row) ? row.dur - row.pos : 0 };
  return row.next ? { id: row.next.id, s: row.next.s, e: row.next.e } : { id: it.titleId };
}

// ---- Subtitles: what was picked for a movie or a series, and the delay of
// each track of a video, in tenths of a second. Both keep the last 600. ----
const MAX_SUBTITLES = 600;
function keep(name, key, row) {
  const rows = Object.assign({}, read(name, {}));
  if (row) rows[key] = Object.assign(row, { at: Date.now() }); else delete rows[key];
  const ids = Object.keys(rows);
  if (ids.length > MAX_SUBTITLES) {
    ids.sort((a, b) => rows[a].at - rows[b].at).slice(0, ids.length - MAX_SUBTITLES).forEach(k => delete rows[k]);
  }
  write(name, rows);
}
export function subtitleChoice(titleId) {
  const row = read('titleSubtitles', {})[titleId] || {};
  const choice = { directions: Object.assign({}, row.directions) };
  if (row.track) choice.track = row.track;
  return choice;
}
export function saveSubtitleChoice(titleId, { track, direction }) {
  const choice = subtitleChoice(titleId);
  if (track) choice.track = track;
  if (direction) {
    const [lang, value] = direction;
    if (value === 'auto') delete choice.directions[lang]; else choice.directions[lang] = value;
  }
  keep('titleSubtitles', titleId, choice);
}
export const subtitleDelay = (videoId, lang) => (read('subtitleDelays', {})[videoId] || {})[lang] || 0;
export function saveSubtitleDelay(videoId, lang, tenths) {
  const row = Object.assign({}, read('subtitleDelays', {})[videoId]);
  delete row.at;
  row[lang] = Math.min(600, Math.max(-600, Math.round(tenths)));
  if (!row[lang]) delete row[lang];
  keep('subtitleDelays', videoId, Object.keys(row).length ? row : null);
}
