// The subtitle rules, in Node: node --test tools/test_subtitles.mjs
import test from 'node:test';
import { deepStrictEqual as eq } from 'node:assert';
import { writtenDirection, inReadingOrder, hasArabic, prepareCue, shifted, missingSubtitle, placeCues } from '../js/subtitles.js';
import * as store from '../js/store.js';
import { details } from '../js/parse.js';

const srt = lines => lines.map((l, i) => `${i + 1}\r\n00:00:0${i},000 --> 00:00:0${i},900\r\n${l}\r\n`).join('\r\n');

// The cases are the app's (test/features/player/subtitle_direction_test.dart):
// real lines from Cinemana's files.

test('a file as it is read, or typed for a left-to-right player', () => {
  eq(writtenDirection(srt(['مع السلامة.', 'أين هو؟', 'العشاق.'])), 'rtl');
  eq(writtenDirection(srt(['.عدت', 'أين هو؟', '.أهلاً يا حبيبي'])), 'ltr');
  eq(writtenDirection(srt(['...أيها العميل', 'أجل'])), 'ltr');
  eq(writtenDirection(srt(['أحاول -', 'توقفوا -'])), 'ltr');
  eq(writtenDirection(srt(['- أحاول', '- توقفوا'])), 'rtl');
});
test('mixed files go with the most lines', () => {
  eq(writtenDirection(srt(['.عدت', 'العشاق.', '.نعم'])), 'ltr');
  eq(writtenDirection(srt(['.عدت', 'العشاق.', 'نعم.'])), 'rtl');
});
test('nothing to tell: no Arabic, no marks, marks on both sides', () => {
  eq(writtenDirection(''), null);
  eq(writtenDirection(srt(['Hello.', '- Go.'])), null);
  eq(writtenDirection(srt(['مرحبا', 'أين هو؟', '? نعم ?'])), null);
});
test('markup and lines marked right to left are not votes', () => {
  eq(writtenDirection(srt(['{\\an8}<i>.عدت</i>'])), 'ltr');
  eq(writtenDirection(srt(['\u202Bالعشاق.'])), null);
});

const reads = (line, read, ...files) => { for (const f of files) eq(inReadingOrder(line, f), read, `${line} (${f})`); };
const ANY = [null, 'rtl', 'ltr'];

test('a leading full stop goes to the end, in any file', () => {
  reads('.في الوقت المناسب', 'في الوقت المناسب.', ...ANY);
  reads('!يوكيتشي! يوكيتشي', 'يوكيتشي! يوكيتشي!', ...ANY);
  reads('،كبرى الشركات', 'كبرى الشركات،', ...ANY);
  reads('.لويزيانا، 1973', 'لويزيانا، 1973.', ...ANY);
  reads('.79 حقيبة', '79 حقيبة.', ...ANY);
  reads('.أجل -', '- أجل.', ...ANY);
  reads('- !دبور', '- دبور!', ...ANY);
});
test('a line that ends right is left alone, in any file', () => {
  for (const line of ['مع السلامة.', '- هذه كمبوديا.', '"أوبرا وينفري"!', 'ما ذاك؟', 'يمكن أن تقارن بكِ ..',
    'يا (بافل) تحقق من (اندريه)', '\u202B- "أحلام بلبن".', '\u202Bكبيراً-', '? عقلي مرتاح?']) reads(line, line, ...ANY);
});
test('quotes and brackets follow the words they belong to', () => {
  reads('."مرحباً، يا "إريكا', 'مرحباً، يا "إريكا".', 'ltr');
  reads('.(أحبكِ، يا (ليزا', 'أحبكِ، يا (ليزا).', 'ltr');
  reads(',كيلسي) مستقرة الأن)', '(كيلسي) مستقرة الأن,', 'ltr');
  reads('«أضــاف السّـيد «نيفيل', 'أضــاف السّـيد «نيفيل»', 'ltr');
  reads('!"تاكومي"', '"تاكومي"!', 'ltr');
  reads('.(جيفري)', '(جيفري).', 'ltr');
  reads('.(جيفري) هنا', '(جيفري) هنا.', 'ltr');
});
test('what only a left-to-right file means otherwise', () => {
  reads('كيف كانت (اليونان)؟ -', '- كيف كانت (اليونان)؟', 'ltr');
  reads('كيف كانت (اليونان)؟ -', 'كيف كانت (اليونان)؟ -', 'rtl');
  reads('...ذلك مُحرج', 'ذلك مُحرج...', 'ltr');
  reads('...ذلك مُحرج', '...ذلك مُحرج', 'rtl', null);
  reads('- من أنت؟', '- من أنت؟', 'ltr');
});
test('other scripts and empty lines are never touched', () => {
  for (const line of ['...and then', '.NET', '- Go.', '', ' ', '...']) reads(line, line, 'ltr');
});
test('hasArabic', () => { eq(hasArabic('FBI وصلت'), true); eq(hasArabic('؟ 12 Go'), false); });

// ---- Cue text ----

const RLM = '\u200F', LRM = '\u200E';

test('a cue line is put right around its tags and entities', () => {
  eq(prepareCue('<i>.مرحبا</i>', null, 'auto'), RLM + '<i>مرحبا</i>.');
  eq(prepareCue('<i>.عدت\n.نعم</i>', null, 'auto'), RLM + '<i>عدت.\n' + RLM + 'نعم</i>.');
  eq(prepareCue('.توم &amp; جيري', null, 'auto'), RLM + 'توم &amp; جيري.');
  eq(prepareCue('.قال <b>توم</b> نعم', null, 'auto'), RLM + 'قال <b>توم</b> نعم.');
  eq(prepareCue('{\\an8}.عدت', null, 'auto'), RLM + 'عدت.');
});
test('each line gets its own direction', () => {
  eq(prepareCue('FBI وصلت\nGo.', null, 'auto'), RLM + 'FBI وصلت\n' + LRM + 'Go.');
});
test('a direction picked by hand leaves the text as the file has it', () => {
  eq(prepareCue('.مرحبا', 'ltr', 'rtl'), RLM + '.مرحبا');
  eq(prepareCue('.مرحبا', 'rtl', 'ltr'), LRM + '.مرحبا');
});

// ---- Sync ----

test('a delay moves a cue, clips it at the start, or drops it', () => {
  eq(shifted(10, 12, 3), { start: 10.3, end: 12.3 });
  eq(shifted(1, 3, -20), { start: 0, end: 1 });
  eq(shifted(1, 2, -20), null);
});

// ---- Missing subtitles ----

test('which missing language is worth a note', () => {
  const miss = o => missingSubtitle({ tracks: ['en'], wanted: 'ar', spoken: ['English'], styled: [], ...o });
  eq(miss({}), 'ar');
  eq(miss({ tracks: ['ar'] }), null);
  eq(miss({ wanted: 'off' }), null);
  eq(miss({ spoken: ['English', 'Arabic'] }), null);
  eq(miss({ styled: ['ar'] }), null);
  eq(miss({ tracks: [], spoken: [] }), null);
  eq(miss({ tracks: [], spoken: [], wanted: 'en' }), 'en');
});

// ---- What is remembered ----

const storage = broken => {
  const kept = {};
  globalThis.localStorage = {
    getItem: k => (k in kept ? kept[k] : null),
    setItem: (k, v) => { if (broken) throw new Error('full'); kept[k] = v; },
  };
  return kept;
};
Object.defineProperty(globalThis, 'localStorage', { value: null, writable: true, configurable: true });

test('a title keeps its language and the direction of each', () => {
  storage();
  eq(store.subtitleChoice('1'), { directions: {} });
  store.saveSubtitleChoice('1', { track: 'ar' });
  store.saveSubtitleChoice('1', { direction: ['ar', 'rtl'] });
  eq(store.subtitleChoice('1'), { track: 'ar', directions: { ar: 'rtl' } });
  store.saveSubtitleChoice('1', { direction: ['ar', 'auto'] });
  eq(store.subtitleChoice('1'), { track: 'ar', directions: {} });
});
test('a delay belongs to one track of one video', () => {
  const kept = storage();
  store.saveSubtitleDelay('5', 'ar', 7);
  eq([store.subtitleDelay('5', 'ar'), store.subtitleDelay('5', 'en'), store.subtitleDelay('6', 'ar')], [7, 0, 0]);
  store.saveSubtitleDelay('5', 'ar', 9999);
  eq(store.subtitleDelay('5', 'ar'), 600);
  store.saveSubtitleDelay('5', 'ar', -9999);
  eq(store.subtitleDelay('5', 'ar'), -600);
  store.saveSubtitleDelay('5', 'ar', 0);
  eq(kept['cinemakom.subtitleDelays'], '{}');
});
test('the oldest of 601 go', t => {
  storage();
  t.mock.timers.enable({ apis: ['Date'] });
  for (let i = 1; i <= 601; i++) {
    t.mock.timers.tick(1);
    store.saveSubtitleChoice('t' + i, { track: 'en' });
    store.saveSubtitleDelay('v' + i, 'en', 1);
  }
  eq([store.subtitleChoice('t1').track, store.subtitleChoice('t2').track], [undefined, 'en']);
  eq([store.subtitleDelay('v1', 'en'), store.subtitleDelay('v2', 'en')], [0, 1]);
});
test('with storage full, choices last for the visit', () => {
  storage(true);
  store.saveSubtitleChoice('1', { track: 'en' });
  store.saveSubtitleDelay('5', 'en', 4);
  store.setPref('subtitleColor', 'yellow');
  eq([store.subtitleChoice('1').track, store.subtitleDelay('5', 'en'), store.pref('subtitleColor')], ['en', 4, 'yellow']);
});

// ---- Where the lines sit ----

test('lines keep clear of what is under and over them', () => {
  const at = o => placeCues({ base: 20, floor: 0, ceiling: Infinity, font: 20, box: false, ...o });
  eq(at({}), { bottom: 20, font: 20, fits: true });
  eq(at({ floor: 80, ceiling: 300 }), { bottom: 80, font: 20, fits: true });
  eq(at({ base: 150, floor: 80, ceiling: 400 }), { bottom: 150, font: 20, fits: true });
  eq(at({ base: 150, floor: 80, ceiling: 180 }), { bottom: 124, font: 20, fits: true });
  eq(at({ floor: 110, ceiling: 152, font: 30 }), { bottom: 110, font: 15, fits: false });
  eq(at({ floor: 110, ceiling: 155, font: 30, box: true }), { bottom: 110, font: 15, fits: false });
  eq(at({ floor: 110, ceiling: 120, font: 30 }), { bottom: 110, font: 12, fits: false });
  eq(at({ base: 230.1, floor: 110, ceiling: 300.3, font: 34.08 }).font, 34.08);
  eq(at({ floor: 116, ceiling: 116, font: 11 }), { bottom: 116, font: 11, fits: false });
});

// ---- What a title says about its languages ----

test('all audio languages, and the ones with only a styled track', () => {
  const file = (type, ext) => ({ type, extention: ext, file: `https://cnth2.shabakaty.com/vascin-translation-files/x.${ext}` });
  const it = details({ nb: '1', en_title: 'A', videoLanguages: [{ en_title: 'English' }, { en_title: 'Arabic' }],
    translations: [file('ar', 'ass'), file('en', 'ass'), file('en', 'srt')] });
  eq(it.spoken, ['English', 'Arabic']);
  eq(it.audio.en, 'English');
  eq(it.styledOnly, ['ar']);
  eq(it.subtitles.map(s => s.lang), ['en']);
});
