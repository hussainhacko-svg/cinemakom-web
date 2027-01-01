// The rules for plain subtitles. No DOM here, so Node can test it
// (tools/test_subtitles.mjs).

// ---- Which way Arabic lines read: the app's subtitle_direction.dart ----
//
// Arabic subtitle files come in two kinds, and nothing in them says which.
// Most have the text as it is read: "مرحبا.". Many were typed for players
// that lay every line out left to right, so what belongs at a line's end
// comes first in the file: ".مرحبا". The file is asked which kind it is, and
// the second kind is put back in reading order.

const ARABIC = /[\u0620-\u064A\u066E-\u06D3\u0750-\u077F\u08A0-\u08C7\uFB50-\uFDFF\uFE70-\uFEFC]/;
const MARKS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g; // invisible direction marks
const MARKED_RTL = /^\s*[\u202B\u2067]/; // the file says so itself: in reading order
// What can stand around a line's words and moves with its direction. Not ؟
// and ؛, which are Arabic letters to the layout, nor % and $.
const EDGE = ' \t\u00A0.,:;!?…،-–—_"\'“”‘’«»‹›()[]{}*~♪♫♬/|\u061C\u200E\u200F\u202A\u202B\u202C\u202D\u202E\u2066\u2067\u2068\u2069\uFEFF';
const MIRRORED = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '«': '»', '»': '«', '‹': '›', '›': '‹' };
const SENTENCE = /[.,:;!?،]/;
const ELLIPSIS = /\.\s?\.|…/;
const ENCLOSER = /[()[\]{}«»‹›"“”]/;
const MARKUP = /\{\\[^}]*\}|<\/?(?:i|b|u|s|font|c|v|lang)\b[^>]*>/gi;

export const hasArabic = text => ARABIC.test(text);

// Where a line's words start and end.
function words(line) {
  let start = 0, end = line.length;
  while (start < end && EDGE.indexOf(line[start]) >= 0) start++;
  while (end > start && EDGE.indexOf(line[end - 1]) >= 0) end--;
  return [start, end];
}
// An ellipsis doesn't end a sentence: a line can also start with it.
const endsSentence = edge => SENTENCE.test(edge) && !ELLIPSIS.test(edge);

// How a file has its Arabic lines: 'rtl' as they are read, 'ltr' typed for a
// left-to-right player, null when nothing tells. Every line with a mark on
// one side only is a vote: a full stop belongs at the end, a "- " at the start.
export function writtenDirection(file) {
  let reading = 0, typed = 0, lines = 0;
  for (const raw of file.split(/\r\n|\r|\n/)) {
    const line = raw.replace(MARKUP, '');
    if (!hasArabic(line) || MARKED_RTL.test(line)) continue;
    if (++lines > 4000) break;
    const [start, end] = words(line);
    const before = line.slice(0, start), after = line.slice(end);
    const ends = edge => SENTENCE.test(edge) || ELLIPSIS.test(edge);
    if (ends(before) !== ends(after)) {
      if (ends(after)) reading++; else typed++;
    } else if (!ends(before)) {
      const starts = before.indexOf('- ') >= 0, finishes = after.indexOf(' -') >= 0;
      if (starts !== finishes) { if (starts) reading++; else typed++; }
    }
  }
  return reading === typed ? null : reading > typed ? 'rtl' : 'ltr';
}

// Whether every bracket and quote in `text` opens and closes, in this order.
// A " beside a word on one side only shows which it is.
function paired(text) {
  const open = [];
  let quoted = false;
  const space = i => i < 0 || i >= text.length || EDGE.indexOf(text[i]) >= 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if ('([{«‹'.indexOf(c) >= 0) open.push(c);
    else if (')]}»›'.indexOf(c) >= 0) {
      if (!open.length || open.pop() !== MIRRORED[c]) return false;
    } else if ('"“”'.indexOf(c) >= 0) {
      const left = space(i - 1), right = space(i + 1);
      if (left !== right && left === quoted) return false;
      quoted = !quoted;
    }
  }
  return !open.length && !quoted;
}

// An edge as it looks from the other direction.
const turned = edge => edge.replace(MARKS, '').split('').reverse().map(c => MIRRORED[c] || c).join('');

// What has to move for a line to read right, or null: a speaker's dash stays
// in front (up to `dash`), the words are start..end, and what is on each side
// of them changes places. Files are mixed, so a line that ends right is left
// alone in any file, and one that starts with a full stop is put right in any.
function moves(line, file) {
  if (!hasArabic(line)) return null;
  let [start, end] = words(line);
  const before = line.slice(0, start), after = line.slice(end);
  if (endsSentence(after)) return null;
  const typed = file === 'ltr' && !ELLIPSIS.test(after) && !MARKED_RTL.test(line);
  if (!typed && !endsSentence(before)) return null;
  let dash = 0;
  if (!/[-–—]/.test(after)) {
    const m = (typed ? /^\s*[-–—]\s+/ : /^\s*[-–—]\s*/).exec(before);
    dash = m ? m[0].length : 0;
  }
  // Brackets and quotes already in pairs stay with the words.
  const opens = before.slice(dash).search(ENCLOSER);
  let closes = after.length;
  while (closes && !ENCLOSER.test(after[closes - 1])) closes--;
  const from = opens < 0 ? start : dash + opens, to = end + closes;
  if (paired(line.slice(from, to))) { start = from; end = to; }
  return { dash, start, end };
}

// A plain line in the order it is read, to be laid out right to left.
export function inReadingOrder(line, file) {
  const m = moves(line, file);
  return m ? (line.slice(0, m.dash) + turned(line.slice(m.end)) + line.slice(m.start, m.end)
    + turned(line.slice(m.dash, m.start))).trim() : line;
}

// ---- A cue's text, ready to show ----

const RLM = '\u200F', LRM = '\u200E';
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': '\u00A0', '&quot;': '"', '&#39;': "'", '&lrm;': LRM, '&rlm;': RLM };
const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// One line of WebVTT text in reading order. Tags aren't counted as text: the
// ones in front of the words stay in front of them, the others behind.
function lineInOrder(source, file) {
  const chars = [], tags = [];
  for (const part of source.match(/<[^>]*>|&#?\w+;|[^]/g) || []) {
    if (part.length > 1 && part[0] === '<') tags.push({ at: chars.length, part });
    else chars.push({ part, seen: part.length === 1 ? part : ENTITIES[part] || '\uFFFC' });
  }
  const seen = chars.map(c => c.seen).join('');
  const m = moves(seen, file);
  if (!m) return source;
  let out = escape((seen.slice(0, m.dash) + turned(seen.slice(m.end))).replace(/^\s+/, ''));
  let i = m.start;
  for (const tag of tags) {
    while (i < m.end && i < tag.at) out += chars[i++].part;
    out += tag.part;
  }
  while (i < m.end) out += chars[i++].part;
  return out + escape(turned(seen.slice(m.dash, m.start)).replace(/\s+$/, ''));
}

// Each line gets an invisible mark that sets its own direction, which the
// iPhone's system player follows too. A direction picked by hand lays every
// line out that way, as the file has it.
export function prepareCue(text, file, direction) {
  return text.replace(/\{\\[^}]*\}/g, '').split('\n').map(line => {
    if (!line.trim()) return line;
    if (direction !== 'auto') return (direction === 'rtl' ? RLM : LRM) + line;
    return hasArabic(line) ? RLM + lineInOrder(line, file) : LRM + line;
  }).join('\n');
}

// ---- Where the lines sit ----

// All in px, up from the player's bottom edge: `base` is where the lines
// belong, `floor` the top of what is under them, `ceiling` the play button's
// underside. They stay above the floor. Where two lines don't fit under the
// ceiling they come down, and then get smaller (`fits` is false).
// `tall` is the height of lines that wrapped to more than two, in font sizes.
export function placeCues({ base, floor, ceiling, font, box, tall = 0 }) {
  const room = Math.max(tall, box ? 3 : 2.8); // two lines of 1.4, and the box's edges
  const bottom = Math.max(floor, Math.min(Math.max(base, floor), ceiling - room * font));
  const most = (ceiling - bottom) / room, fits = most > font - 0.01;
  return { bottom, font: fits ? font : Math.min(font, Math.max(12, Math.floor(most))), fits };
}

// ---- Sync ----

// A cue's times with the delay (in tenths of a second) added, or null when it
// would end before the video starts.
export function shifted(start, end, tenths) {
  const by = tenths / 10;
  return end + by > 0 ? { start: Math.max(0, start + by), end: end + by } : null;
}

// ---- The note about missing subtitles ----

// The language that was wanted and isn't there, or null when there is nothing
// to say. An Arabic film has no Arabic subtitles for a good reason, and a
// styled track exists even though this site can't show it.
export function missingSubtitle({ tracks, wanted, spoken, styled }) {
  if (wanted === 'off' || tracks.indexOf(wanted) >= 0 || styled.indexOf(wanted) >= 0) return null;
  if (wanted === 'ar' && (spoken.some(s => /arabic/i.test(s)) || (!spoken.length && !tracks.length))) return null;
  return wanted;
}
