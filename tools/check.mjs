// Live check of every Cinemana call the site makes:  node tools/check.mjs
// Run it when something looks wrong: it tells a site bug from an API change.
import assert from 'node:assert/strict';
import * as api from '../js/api.js';
import { toVtt, episodeLabel } from '../js/parse.js';

let failed = 0;
async function check(name, run) {
  try { console.log('ok   ' + name + '  ' + ((await run()) || '')); }
  catch (e) { failed++; console.log('FAIL ' + name + '  ' + (e.stack || e)); }
}
const some = (list, n = 1) => { assert.ok(list.length >= n, `only ${list.length} items`); return list.length + ' items'; };

await check('banners', async () => { const b = await api.banners(); assert.ok(b.every(x => /^https:/.test(x.cover) && x.poster)); return some(b, 5); });
for (const lang of ['en', 'ar']) await check('groups ' + lang, async () => some(await api.groups(lang), 3));
await check('genres', async () => some(await api.genres('en'), 15));
await check('genre languages', async () => some(await api.genreLanguages('57', true), 2));
for (const key of Object.keys(api.lists)) await check('list ' + key, async () => {
  const [a, b] = [await api.list(key, 0), await api.list(key, 1)];
  assert.notEqual(a[0].id, b[0].id); return some(a, 20);
});
await check('group page', async () => some(await api.group((await api.groups('en'))[0].id, 0)));
await check('genre, language, second page', async () => {
  some(await api.genre({ id: '57', lang: '22', series: true }, 0), 20);
  return some(await api.genre({ id: '84', sort: 'title_asc' }, 1), 20);
});
for (const q of ['friends', 'the dark knight', 'spider-man', 'الهيبة', 'Christopher Nolan']) {
  await check('search ' + q, async () => { const r = await api.search(q, 0); return some(r) + ', first: ' + r[0].en; });
}
await check('series details', async () => {
  const d = await api.details('4328');
  assert.ok(d.series && d.cast.length && d.trailer && d.intros.length);
  assert.deepEqual(d.subtitles.map(s => s.lang + s.format), ['arvtt', 'envtt']);
});
await check('episodes sorted', async () => {
  const e = await api.episodes('4328');
  assert.equal(e[0].id, '4328'); assert.equal(e[0].s, 1); return some(e, 200);
});
await check('similar', async () => some(await api.similar({ titleId: '4328', en: 'Friends', series: true })));
await check('person', async () => { const p = await api.person('2283', 'en'); assert.ok(p.photo); return p.name + ', ' + some(p.items); });
await check('sprites', async () => some(await api.sprites('4328')));
await check('streams answer byte ranges, on every route', async () => {
  const s = await api.streams('4328');
  assert.ok(s[0].height >= 720);
  const url = s[s.length - 1].url;
  const codes = [];
  for (const u of [url, ...api.onNodes(url)]) {
    const r = await fetch(u, { headers: { Range: 'bytes=0-1' } });
    codes.push(r.status); await r.arrayBuffer().catch(() => {});
  }
  assert.equal(codes[0], 206);
  return s.map(x => x.height).join(' ') + ' | ' + codes.join(' ');
});
await check('subtitles', async () => {
  const t = (await api.details('4328')).subtitles[0];
  const v = await api.subtitleText(t);
  assert.match(v, /^WEBVTT/); assert.match(v, /-->/);
});
await check('a missing title says so', () => assert.rejects(api.details('999999999'), { kind: 'missing' }));
await check('srt to vtt', () => assert.equal(toVtt('﻿1\r\n00:00:01,500 --> 00:00:02,000\r\nhi, you', 'srt'),
  'WEBVTT\n\n1\n00:00:01.500 --> 00:00:02.000\nhi, you'));
await check('episode flags', () => assert.deepEqual(episodeLabel(5, '0010'), { first: 5, last: 6, finale: false }));
process.exit(failed ? 1 : 0);
