// The only file that knows Cinemana's URLs. Every request goes straight from
// the visitor's browser to Cinemana (it allows any origin); there is no
// server of ours in between. docs/API.md in the app's repo describes them.
import * as P from './parse.js';

const BASE = 'https://cinemana.shabakaty.com/api/android/';
const RECOMMEND = 'https://recommend.shabakaty.com/api/recommendation/recommend';
const NODES = [1, 3, 4, 5, 6, 2]; // the video CDN's nodes, the flaky one last

const TIMEOUT = 7000;      // off Earthlink the servers stay silent
const SLOW_BODY = 45000;    // a long episode list on a slow line
const FRESH = 10 * 60000;   // as long as the API's own cache
const MAX_PARALLEL = 6;
const MAX_CACHED = 40;

export class ApiError extends Error {
  constructor(kind) { super(kind); this.kind = kind; } // offline | unreachable | server | missing
}

const cache = new Map();
const waiting = [];
let running = 0;
let answeredAt = 0;

function slot() {
  if (running < MAX_PARALLEL) { running++; return Promise.resolve(); }
  return new Promise((go, fail) => waiting.push({ go, fail }));
}
function release() {
  const next = waiting.shift();
  if (next) next.go(); else running--;
}
// Nothing has answered since this request began: Cinemana is out of reach, so
// the requests in line fail now instead of each waiting its own turn out.
function silent(since) {
  if (answeredAt < since) waiting.splice(0).forEach(w => w.fail(new ApiError('unreachable')));
}

async function once(url, options) {
  const control = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const began = Date.now();
  const limit = ms => new Promise((_, fail) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const e = new ApiError('unreachable');
      e.timeout = true;
      silent(began);
      fail(e);
      if (control) control.abort();
    }, ms);
  });
  try {
    const init = Object.assign({ credentials: 'omit' }, options);
    if (control) init.signal = control.signal;
    const res = await Promise.race([fetch(url, init), limit(TIMEOUT)]);
    answeredAt = Date.now();
    if (res.type === 'opaque') return '';
    if (res.status >= 500) throw new ApiError('server');
    if (!res.ok) throw new ApiError('missing');
    return await Promise.race([res.text(), limit(SLOW_BODY)]);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    throw new ApiError(offline ? 'offline' : 'unreachable');
  } finally {
    clearTimeout(timer);
  }
}

// Cinemana's own errors (400, 500) come without a CORS header, so fetch
// reports them like a dead network. A no-cors request can't be read, but it
// tells whether anything answered.
const answers = url => once(url, { mode: 'no-cors' }).then(() => true, () => false);

async function load(url, options) {
  await slot();
  try {
    let body;
    try {
      body = await once(url, options);
    } catch (e) {
      // Silence isn't asked twice: the visitor should hear why soon.
      if (e.timeout || (e.kind !== 'server' && e.kind !== 'unreachable')) throw e;
      try {
        body = await once(url, options); // one retry
      } catch (again) {
        throw again.kind === 'unreachable' && !options && await answers(url) ? new ApiError('server') : again;
      }
    }
    if (!body.trim()) return null;
    try { return JSON.parse(body); } catch (e) { throw new ApiError('server'); }
  } finally {
    release();
  }
}

function get(path, fresh) {
  const url = BASE + path;
  const hit = cache.get(url);
  if (!fresh && hit && Date.now() - hit.at < FRESH) return hit.value;
  const value = load(url);
  if (!fresh) {
    cache.set(url, { at: Date.now(), value });
    value.catch(() => cache.delete(url));
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value);
  }
  return value;
}

const seg = s => encodeURIComponent(String(s).trim());
const query = o => Object.keys(o).map(k => k + '=' + encodeURIComponent(o[k])).join('&');

// level/0 is the full catalogue, as in the app.
export const banners = async () => P.banners(await get('banner/level/0')).slice(0, 10);
export const groups = async lang => P.groups(await get(`videoGroups/lang/${lang}/level/0`));

export async function genres(lang) {
  const [main, sub] = await Promise.all([
    get('mainCategories?lang=' + lang),
    get('subCategories?lang=' + lang).catch(() => []),
  ]);
  const seen = {};
  return P.genres(main).concat(P.genres(sub)).filter(g => !seen[g.id] && (seen[g.id] = 1));
}
export const genreLanguages = async (genreId, series) =>
  P.genreLanguages(await get('categoryLangFreqVideo'), genreId, series);

// ---- Long lists: page (0-based) -> items. An empty page is the end. ----

const PAGE = 30;
export const lists = {
  featured: p => get(`featuredMovies/level/0/itemsPerPage/${PAGE}/page/${p}`),
  'latest-movies': p => get(`latestMovies/level/0/itemsPerPage/${PAGE}/page/${p}/`),
  'latest-series': p => get(`latestSeries/level/0/itemsPerPage/${PAGE}/page/${p}/`),
  'most-watched': p => catalog('views_desc', p),
  'new-releases': p => catalog('r_desc', p),
  'recently-added': p => catalog('desc', p),
};
function catalog(sort, p) {
  return get(`video/V/2/itemsPerPage/${PAGE}/level/0/videoKind/1/sortParam/${sort}/pageNumber/${p}`);
}
export const list = async (key, p) => P.items(await lists[key](p));
export const group = async (groupId, p) =>
  P.items(await get(`videoListPagination/groupID/${seg(groupId)}/level/0/itemsPerPage/${PAGE}/page/${p}`));

export async function genre(o, p) {
  const common = { orderby: o.sort || 'desc', videoKind: o.series ? 2 : 1, offset: p * 30, level: 0 };
  return P.items(await get(o.lang
    ? 'videosByCategoryAndLanguage?' + query(Object.assign({ category_id: o.id, language_id: o.lang }, common))
    : 'videosByCategory?' + query(Object.assign({ categoryID: o.id }, common))));
}

// ---- Search: the title search, plus movies and series by title or name ----

// The server reads urldecode(base64decode(segment)).
export const titleQuery = q => encodeURIComponent(btoa(encodeURIComponent(q.trim())));

export async function search(q, p) {
  const advanced = type => get('AdvancedSearch?' + query({
    level: 0, videoTitle: q, staffTitle: q, type, year: '1900,' + new Date().getFullYear(), page: p,
  }));
  const errors = [];
  const safe = call => call.then(P.items, e => { errors.push(e); return []; });
  const found = await Promise.all([
    safe(get(`video/V/2/itemsPerPage/30/video_title_search/${titleQuery(q)}/itemsPerPage/30/pageNumber/${p}/level/0`)),
    safe(advanced('series')), safe(advanced('movies')),
  ]);
  if (errors.length === 3) throw errors[0];
  const seen = {};
  return P.rank(q, [].concat(...found).filter(it => !seen[it.id] && (seen[it.id] = 1)));
}

// ---- One title ----

// An answer that is an error means there is no such title or person.
const one = path => get(path).catch(e => { throw e.kind === 'server' ? new ApiError('missing') : e; });

export const details = async videoId => {
  const d = P.details(await one('allVideoInfo/id/' + seg(videoId)));
  if (!d) throw new ApiError('missing');
  return d;
};
export const episodes = async seriesId => P.episodes(await get('videoSeason/id/' + seg(seriesId)));

export async function similar(it) {
  try {
    const list = P.items(await load(RECOMMEND, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ MovieId: it.titleId, MovieName: it.en, ReProcessIfExpired: true }),
    })).filter(r => r.id !== it.titleId);
    if (list.length) return list;
  } catch (e) { /* the older endpoint below */ }
  return P.items(await get(`relatedVideos/id/${seg(it.titleId)}/kind/${it.series ? 2 : 1}/level/0`));
}

// Signed links that expire: always asked for past the API's cache, right
// before playing, and never stored.
export const streams = async videoId =>
  P.streams(await get(`transcoddedFiles/id/${seg(videoId)}?_=${Date.now()}`, true));

// The same file on each CDN node, for when the usual one answers 503.
export const onNodes = url => NODES.map(n =>
  url.replace(/^https:\/\/[^/]+/, `https://cndw${n}.shabakaty.com`));

export async function subtitleText(track) {
  await slot();
  try { return P.toVtt(await once(track.url), track.format); } finally { release(); }
}
export const sprites = async videoId => P.sprites(await get('video_thumbnails/video_id/' + seg(videoId)));
export const person = async (staffId, lang) => {
  const p = P.person(await one(`staff/actorID/${seg(staffId)}/lang/${lang}/level/0`));
  if (!p) throw new ApiError('missing');
  return p;
};
