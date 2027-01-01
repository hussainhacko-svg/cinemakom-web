# Subtitles and Player Update Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the app's 3.2.0 subtitle and playback options to the website.

**Architecture:** Text and timing rules are pure functions in a new `js/subtitles.js`, tested in Node. They rewrite the browser's own cues, so the iPhone's system player gets them too. `js/player.js` gains one subtitle panel, a fit dropdown and the skip rules.

**Tech Stack:** Plain JavaScript modules and CSS, no build step. Node's built-in test runner; Playwright with Google Chrome.

**Spec:** `docs/superpowers/specs/2027-01-02-subtitles-and-player-design.md`

## Global Constraints

- No new runtime library and no build step.
- With no new settings, subtitles keep today's size, colour and place while the controls are hidden.
- CSS: a plain fallback comes before any `max()`, `clamp()` or `env()`.
- API and subtitle text never goes in as HTML strings. The site's CSP forbids `eval`.
- All text is in English and Arabic in `js/i18n.js`, with the app's wording where it has it (`lib/app/l10n/app_{en,ar}.arb`).
- Work on branch `subtitles-and-player`. Don't push or open a PR unless asked.
- App source: `git -C /Users/hussainj/Documents/cinemakom show v3.2.0:<path>`.

## Review Focus

1. An episode ends while the panel is open: the panel closes, the next episode starts with sync 0. (Task 5)
2. Quality changes or the stream recovers after an intro was replayed: it isn't skipped again. (Task 7)
3. Sync changes while paused: the line on screen updates at once. (Task 5)
4. Arabic exists only as a styled track the site can't show: no "no subtitles" note. (Task 8)
5. Storage is full or blocked: choices still work for the visit. (Task 3)

## Files

| File | Responsibility |
|---|---|
| `js/subtitles.js` (new) | Direction, cue text, sync times, missing-language rule, placement sums |
| `tools/test_subtitles.mjs` (new) | Node tests for it and for the new `store.js` and `parse.js` functions |
| `js/store.js` | Preferences, per-title choices, sync values |
| `js/player.js`, `js/ui.js`, `js/app.js` | Panel, fit, skips, notes; hold button; remote focus inside a dialog |
| `js/pages.js`, `js/parse.js`, `js/i18n.js`, `css/app.css` | Settings and "See all"; audio languages; text; looks |
| `tools/check_browser.py`, `tools/check_devices.py` | Browser checks |

---

### Task 1: Setup and Arabic direction

**Files:** Create `js/subtitles.js`, `tools/test_subtitles.mjs`

**Interfaces — Produces:** `writtenDirection(file: string): 'rtl'|'ltr'|null`; `inReadingOrder(line: string, file?: 'rtl'|'ltr'|null): string`; `hasArabic(text: string): boolean`

- [ ] **Step 1:** `git switch -c subtitles-and-player`, then commit the spec and this plan.
- [ ] **Step 2:** Make a Python venv outside the repo with `playwright` and `imageio-ffmpeg`, and use Playwright's own Chromium (`channel='chromium'`): this Mac has no Google Chrome or ffmpeg, and needs neither. Run `tools/check_browser.py` for a baseline. Expected: every line `ok`. Run `check_devices.py` as separate groups by name, a few at a time in parallel, once its test videos exist.
- [ ] **Step 3:** Port every case of the app's `test/features/player/subtitle_direction_test.dart` to `node:test`, leaving out the two ASS cases. Keep the Arabic strings byte for byte.
- [ ] **Step 4:** Run `node --test tools/test_subtitles.mjs`. Expected: FAIL, module not found.
- [ ] **Step 5:** Port `lib/features/player/subtitle_direction.dart` without its ASS branch. Keep its character sets and its 4000-line limit.
- [ ] **Step 6:** Run the tests again. Expected: PASS. Commit.

### Task 2: Cue text, sync and the missing-language rule

**Files:** Modify `js/subtitles.js`, `tools/test_subtitles.mjs`

**Interfaces — Produces:**
- `prepareCue(text: string, file, direction: 'auto'|'rtl'|'ltr'): string`
- `shifted(start, end, tenths): {start, end} | null`
- `missingSubtitle({ tracks, wanted, spoken, styled }): 'ar'|'en'|null`, where `tracks` and `styled` are language codes, `wanted` is `'ar'|'en'|'off'` and `spoken` is English language names

- [ ] **Step 1: Write the failing tests**

```js
const RLM = '\u200F', LRM = '\u200E';
eq(prepareCue('<i>.مرحبا</i>', null, 'auto'), RLM + '<i>مرحبا</i>.');
eq(prepareCue('<i>.عدت\n.نعم</i>', null, 'auto'), RLM + '<i>عدت.\n' + RLM + 'نعم</i>.');
eq(prepareCue('.توم &amp; جيري', null, 'auto'), RLM + 'توم &amp; جيري.');
eq(prepareCue('FBI وصلت\nGo.', null, 'auto'), RLM + 'FBI وصلت\n' + LRM + 'Go.');
eq(prepareCue('.مرحبا', 'ltr', 'rtl'), RLM + '.مرحبا');
eq(prepareCue('.مرحبا', 'rtl', 'ltr'), LRM + '.مرحبا');

eq(shifted(10, 12, 3), { start: 10.3, end: 12.3 });
eq(shifted(1, 3, -20), { start: 0, end: 1 });
eq(shifted(1, 2, -20), null);

const miss = o => missingSubtitle({ tracks: ['en'], wanted: 'ar', spoken: ['English'], styled: [], ...o });
eq(miss({}), 'ar');
eq(miss({ tracks: ['ar'] }), null);
eq(miss({ wanted: 'off' }), null);
eq(miss({ spoken: ['English', 'Arabic'] }), null);
eq(miss({ styled: ['ar'] }), null);
eq(miss({ tracks: [], spoken: [] }), null);
eq(miss({ tracks: [], spoken: [], wanted: 'en' }), 'en');
```

- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** In `prepareCue`, take each line's visible characters (tags removed, entities decoded) and split them as `inReadingOrder` does. Copy the words from the source with their inner tags and entities. Tags found before the words go right before them, and tags after go right after them, in their own order. Escape moved `&`, `<` and `>`. Then start the line with RLM if it has Arabic, otherwise LRM; a forced direction sets the mark and skips the correction. The mark gives each line its direction, in the system player as well.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit.

### Task 3: Saved choices and Settings

**Files:** Modify `js/store.js`, `js/pages.js`, `js/i18n.js`; Test `tools/test_subtitles.mjs`, `tools/check_browser.py`

**Interfaces — Produces:**
- Preferences, default first: `subtitleSize` `medium|xsmall|small|large|xlarge`; `subtitleColor` `white|yellow|blue|green`; `subtitleBackground` `outline|box`; `subtitlePosition` `normal|low|high`; `skipIntros` `off|on`; `skipLength` `'10'|'5'|'15'|'20'|'30'|'60'`
- `subtitleChoice(titleId): { track?: string, directions: object }`; `saveSubtitleChoice(titleId, { track?, direction?: [lang, value] })`
- `subtitleDelay(videoId, lang): number` and `saveSubtitleDelay(videoId, lang, tenths)`, in whole tenths
- `subtitleOptions` in `js/i18n.js`: `{ size, color, background, position }`, each a function returning `[value, label][]` in display order, used by Settings and the panel

- [ ] **Step 1:** Write failing Node tests: a choice round-trips; saving a direction keeps the track; `auto` removes a direction; a delay of 0 removes its record; the 601st title and 601st video drop the oldest; delays clamp to ±600; with a `localStorage` whose `setItem` throws, every value still reads back.
- [ ] **Step 2:** Implement in `store.js` under the keys `titleSubtitles` and `subtitleDelays`, with an `at` time on each record as `progress` has. Run. Expected: PASS.
- [ ] **Step 3:** Add a failing browser check, `check_settings`: in `/settings`, pick Extra large, Yellow, Box, High, On and 30 seconds, reload, and expect all six to still be selected.
- [ ] **Step 4:** Add the rows to Settings, Playback. New text the app lacks: Subtitle color / لون الترجمة; White / أبيض; Yellow / أصفر; Light blue / أزرق فاتح; Green / أخضر; Skip length / مقدار التخطي. Arabic seconds: "5 ثوانٍ", "10 ثوانٍ", and "ثانية" from 15 up.
- [ ] **Step 5:** Run both. Expected: PASS. Commit.

### Task 4: The subtitle panel

**Files:** Modify `js/player.js`, `js/app.js`, `css/app.css`, `js/i18n.js`, `tools/check_browser.py`, `tools/check_devices.py`

**Interfaces:**
- Consumes: Task 3
- Produces: `.sub-button` in `.player-chips`; `.sub-panel[role=dialog]` whose rows have `data-row` = `language|size|color|background|position`; in `player.js`, `openPanel()`, `closePanel()` and `styleCues()`

- [ ] **Step 1:** Write failing `check_panel(browser, base)`:
  - Opening moves focus inside. After 3.5 s the player isn't `idle`.
  - ArrowRight doesn't change `currentTime`. Esc closes the panel, focuses `.sub-button`, and the URL is still `/watch/1`.
  - Key codes 461 and 10009 do the same. A click outside closes it without pausing.
  - On a TV (a user agent `app.js` recognises), ArrowDown never focuses anything outside the panel.
  - Picking English, leaving and returning keeps English for that title. Another title uses the default.
  - With Off, every other row is disabled.
  - Size, colour, background and position change the classes on `.cues` at once.
- [ ] **Step 2:** Run. Expected: FAIL, no `.sub-button`.
- [ ] **Step 3:** Implement. Size is − / value / +; the other rows are `select`s. In `key()`, an open panel handles Esc, 461 and 10009 (prevent and stop) and returns for everything else. Tab stays inside. `remote()` in `app.js` searches within an open `[role=dialog]` when there is one. `open()` takes the language from `subtitleChoice(info.titleId).track`, then the preference.
- [ ] **Step 4:** CSS. New sizes: xsmall `clamp(11px, 2vmax, 30px)`, xlarge `clamp(25px, 5vmax, 76px)`; fallbacks 13px and 32px. Colours: `#fff`, `#ffe14d`, `#8fd8ff`, `#9df08a`. Box: `rgba(21, 16, 12, .8)`, no text shadow. The panel scrolls inside itself, respects the safe areas, and its targets are at least 40px.
- [ ] **Step 5:** Update the old checks that used the subtitles `select`: `.player-chips select` is now Quality, then Speed.
- [ ] **Step 6:** Run `check_browser.py`. Expected: all `ok`. Commit.

### Task 5: Sync and direction in the player

**Files:** Modify `js/player.js`, `js/ui.js`, `css/app.css`, `js/i18n.js`, `tools/check_browser.py`

**Interfaces:**
- Consumes: `prepareCue`, `shifted`, `writtenDirection`, the Task 3 store functions, the Task 4 panel
- Produces: `holdButton(label, text, run: (times: number) => void)` in `ui.js`; rows `sync` and `direction`; `applyCues()` in `player.js`

- [ ] **Step 1:** Write failing `check_sync(browser, base)` with a cue from 2 s to 4 s, the video paused at 1.5 s:
  - Six presses of − show the line with the video still paused; Reset hides it.
  - Values read `0.0 s`, `+0.1 s`, `−0.1 s`.
  - Holding + for 2 s moves it by more than 1 s, and letting go adds nothing more.
  - After a reload the delay is kept. On the next episode it's `0.0 s`.
  - With the panel open, the end of the episode closes it and the next one starts.
  - `.مرحبا` in the file is drawn as `مرحبا.`; Direction → Right to left draws it as the file has it.
  - The `direction` row is absent for English.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. When the track loads, save each cue with its original start, end and text. `applyCues()` always works from those: it sets times and text, and removes or adds back cues for which `shifted` is null. Then it redraws from the saved list at `currentTime`, because `activeCues` may not change while paused. `.cues p` gets `unicode-bidi: plaintext` and loses `dir=auto`.
- [ ] **Step 4:** `holdButton`: one step on press, repeats every 100 ms after 400 ms, and 5 steps at a time after 1.5 s. It stops on release, cancel, blur or removal. Keyboard and remote clicks give one step.
- [ ] **Step 5:** Run both test files. Expected: PASS. Commit.

### Task 6: Placing subtitles around the controls

**Files:** Modify `js/subtitles.js`, `js/player.js`, `css/app.css`, both test tools

**Interfaces — Produces:** `placeCues({ base, floor, ceiling, font, box }): { bottom, font }` in px from the player's bottom; `floor` is 0 and `ceiling` is `Infinity` when nothing is in the way

- [ ] **Step 1: Write the failing tests** (two lines need `2 * 1.4 * font`, plus `0.2 * font` with the box)

```js
eq(placeCues({ base: 20, floor: 0, ceiling: Infinity, font: 20, box: false }), { bottom: 20, font: 20 });
eq(placeCues({ base: 20, floor: 80, ceiling: 300, font: 20, box: false }), { bottom: 80, font: 20 });
eq(placeCues({ base: 150, floor: 80, ceiling: 400, font: 20, box: false }), { bottom: 150, font: 20 });
eq(placeCues({ base: 150, floor: 80, ceiling: 180, font: 20, box: false }), { bottom: 124, font: 20 });
eq(placeCues({ base: 20, floor: 110, ceiling: 152, font: 30, box: false }), { bottom: 110, font: 15 });
```

- [ ] **Step 2:** Implement: the bottom is the higher of `base` and `floor`, lowered to fit two lines under `ceiling` but never below `floor`. If they still don't fit, shrink the font, to 12px at least.
- [ ] **Step 3:** In the player, measure `floor` (top of the seek bar, or of the offer button, plus 8px) and `ceiling` (bottom of the play button, less 8px). Recalculate when controls show or hide, an offer changes, the size or position changes, the video's size is known, and on resize. Low is `max(2%, 8px + safe area)`. Normal is today's rule. High is 20% up the picture, measured from the picture's own bottom edge in Fit and from the screen's in Fill and Stretch. Replace the fixed `bottom` rules for `.player:not(.idle) .cues` and `.offering`.
- [ ] **Step 4:** In `check_devices.py`, add job `subtitles <device>`: every size × position × background, controls shown and hidden, in both languages and orientations. Use two short lines and the Next episode offer. Nothing overlaps the play button, seek bar or offer, and everything is inside the safe area. Also add the open panel to the layout checks.
- [ ] **Step 5:** In `check_browser.py`, check that with default settings and controls hidden, `.cues` has the same computed `font-size`, `color` and `bottom` as on `main` at 393×852 and 1280×720. Record those values from `main` first.
- [ ] **Step 6:** Run. Expected: PASS. Commit.

### Task 7: Picture fit, skip length and automatic intro skipping

**Files:** Modify `js/player.js`, `css/app.css`, `js/i18n.js`, `tools/check_browser.py`

**Interfaces:** Consumes the preferences `skipIntros` and `skipLength`. Produces a third `.player-chips select` for fit (`fit|fill|stretch`).

- [ ] **Step 1:** Write failing checks:
  - Fit gives `object-fit` `contain`, `cover` and `fill`. It survives Next episode and resets on leaving the player.
  - With `skipLength` 30, ArrowRight and a double tap move 30 s. The +10 button moves 10 s.
  - Auto-skip on, intro 0–8: playback starts at 8 s with no "Resuming" note and the Skip intro button never shows.
  - Intro 10–18: reaching it jumps to 18 s and the player stays `idle`. Seeking back to 12 s plays on, with the button. Changing quality there doesn't skip it.
  - Seeking from 2 s to 12 s lands on 18 s. An intro that ends with the file is only offered.
  - Auto-skip off: today's behaviour.
- [ ] **Step 2:** Implement. Keep a set of intros to leave alone, cleared only in `open()`. An intro joins it once skipped, or when a `seeking` event goes backwards into it (this covers the iPhone's own scrubber). It leaves the set when one goes back to before its start. Skip on `timeupdate` only if the intro ends more than 2 s before the file does. In `open()`, move `resumeTo` to the intro's end only if the title's duration is known; otherwise `timeupdate` does it. An automatic skip doesn't call `wake()`.
- [ ] **Step 3:** Run. Expected: PASS. Commit.

### Task 8: The missing-subtitles note

**Files:** Modify `js/parse.js`, `js/player.js`, `js/i18n.js`, `css/app.css`, both quick test files

**Interfaces:** Consumes `missingSubtitle`. Produces on `details()`: `spoken: string[]` (English names of all audio languages) and `styledOnly: string[]` (languages with only a track the site can't show). `audio` stays as it is.

- [ ] **Step 1:** Write a failing Node test for both fields, and browser checks: "No Arabic subtitles. Available: English" appears once across two episodes, with no track switched on; no tracks with English wanted gives "This video has no subtitles."; a failed details request gives no note; with a saved position, one note holds both lines.
- [ ] **Step 2:** Implement with the app's wording (`playerSubtitleMissing`, `playerNoSubtitles`). `.toast` gets `white-space: pre-line`.
- [ ] **Step 3:** Run. Expected: PASS. Commit.

### Task 9: "See all" on an empty collection

**Files:** Modify `js/pages.js` (`group`), `tools/check_browser.py`

- [ ] **Step 1:** Write a failing check: with `videoListPagination` answering `[]` and a Home group of 8 titles, opening `/group/<id>` directly shows 8 cards and no "Nothing here yet". A group with real pages still shows those.
- [ ] **Step 2:** In `group()`, when page 0 is empty, return that group's `items` from the `api.groups()` call the page already makes. Page 1 is then empty, which ends the list.
- [ ] **Step 3:** Run. Expected: PASS. Commit.

### Task 10: Documents and the full check

**Files:** Modify `README.md`, the spec's status line, `sw.js` (through the stamp script)

- [ ] **Step 1:** README: take subtitle timing off the "omits" list; add the new options, the saved records, the arrow keys' skip length, and `node --test tools/test_subtitles.mjs`.
- [ ] **Step 2:** Run `node tools/stamp.mjs`. Expected: `js/subtitles.js` is in the `sw.js` file list.
- [ ] **Step 3:** Run all three test tools. Expected: no failures. Look at the device screenshots of the panel and of Extra large + Box + High.
- [ ] **Step 4:** Commit. Report the checks that still need a real iPhone or iPad, or Earthlink, as listed in the spec.
