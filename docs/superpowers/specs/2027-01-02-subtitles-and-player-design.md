# Subtitles and player update

Status: approved and built on 2027-01-02, on branch `subtitles-and-player`. The checks on a real iPhone and iPad are left.

## Why

The Cinemakom app's 3.2.0 release improved subtitles and playback. Its release notes send iPhone, iPad and Mac users to this website, which has none of those changes. In [app issue #21](https://github.com/sharon-xa/cinemakom/issues/21) a user also asked for picture-fit modes here, with one that fills the screen without cropping, and for subtitle colour, outline and size.

**Goal:** the website follows the app's rules for these features, in English and Arabic, on phones, tablets, computers and TVs.

**Not in this release:** the episode list in the player, library backup, styled (ASS) subtitles, Picture in Picture and AirPlay, and a Previous episode button.

**It fails if** someone who changes nothing sees different subtitles (apart from corrected Arabic lines), or if the new menu makes the player harder to use on a small phone or a TV.

Items marked **(my call)** were not in the agreed list, or differ from the app.

## What people will see

### The subtitle menu

The Subtitles dropdown in the player becomes a button that opens a panel:

```
┌ Subtitles ──────────────── ✕ ┐
│ Language    Arabic         ▾ │
│ Size        −   Medium   +   │
│ Colour      White          ▾ │
│ Background  Outline        ▾ │
│ Position    Normal         ▾ │
│ Sync        −   0.0 s    +   │
│ Direction   Auto           ▾ │
│ Reset sync                   │
└──────────────────────────────┘
```

- **Language:** the video's tracks, and Off. With Off, the other rows are disabled.
- **Size:** Extra small, Small, Medium, Large, Extra large. The three current sizes don't change.
- **Colour (my call, as the app has no colour setting):** White (default), Yellow, Light blue, Green.
- **Background:** Outline (today's look, default) or Box, a dark box at 80% opacity.
- **Position:** Low, Normal (today's place, default) or High, a fifth of the way up the picture.
- **Sync:** 0.1 s a press, up to 60 s either way. Holding the button repeats, then speeds up. Plus shows subtitles later.
- **Direction:** Auto (default), Right to left, Left to right. Shown for Arabic only **(my call)**.

The button is there only when the video has subtitles, as now.

### Picture fit

A new dropdown beside Quality and Speed:

- **Fit** (default): the whole picture, with black bars if needed.
- **Fill:** fills the screen and crops the edges.
- **Stretch:** fills the screen without cropping, but changes the proportions. This is the mode issue #21 asks for.

### Settings, under Playback

Size, colour, background and position, plus:

- **Skip intros automatically:** Off (default) or On.
- **Skip length:** 5, 10 (default), 15, 20, 30 or 60 seconds. It applies to double taps and the left and right arrow keys. The −10 and +10 buttons stay at 10, as in the app.

## What is remembered

| Choice | Kept for |
|---|---|
| Size, colour, background, position, auto-skip, skip length | Everything, in this browser |
| Language, direction | The movie or series, only once picked in the player. Direction is kept per language |
| Sync | That track of that video. The next episode starts at 0 |
| Picture fit | Until you leave the player, including the next episode, as in the app |

A language picked for a title wins over the default in Settings. If an episode lacks that language, subtitles are off for that episode and the choice is kept.

Saved title choices and sync values are capped at 600 each, oldest removed first, like watch progress. Sync at 0 isn't stored.

## Rules

### Arabic direction

- Port the app's `lib/features/player/subtitle_direction.dart`. It works out from the whole file whether lines were typed in reading order or for a left-to-right player, then corrects each line.
- On Auto, each line gets its own direction: right to left if it has an Arabic letter, otherwise left to right. Today the browser guesses once for the whole subtitle from its first letter.
- Right to left and Left to right lay out every line that way, exactly as the file has it.
- Lines can contain tags such as `<i>` and entities such as `&amp;`. The correction works on the visible text and keeps the formatting.

### Sync

Times are always worked out from the file's original times plus the delay, so repeated presses don't add up errors. A line shifted to before the start is clipped or dropped, and comes back when the delay is reduced.

### Position and the controls

- While the controls or an offer button (Skip intro, Next episode) show, subtitles sit at their own position or just above the controls, whichever is higher. High doesn't drop.
- If that would run into the play button, they go only as high as two lines still fit under it, without covering the seek bar or the offer button.
- Where there isn't room for everything, such as Extra large on a phone held sideways, text is drawn smaller while the controls show **(my call)**. This also fixes the known overlap on a landscape iPhone.
- Subtitles stay on screen in Fill.

### Skipping intros

- The intro is skipped as it starts, without showing the controls.
- If the video would open inside an intro, it opens at the intro's end, without loading the intro and without the "Resuming from" note.
- A jump forward into an intro goes to its end. Going back into one plays it, with the Skip intro button.
- An intro that runs to the end of the file is only offered, never skipped.

### Missing subtitles

When the wanted language is missing, a note says "No Arabic subtitles. Available: English". Nothing is switched.

- It shows once per series in each visit to the player.
- It stays quiet when subtitles are off, when the title's details didn't load, and for Arabic on a title with Arabic audio. All the audio languages are checked; the site currently keeps only the first.
- With no subtitles at all, it says "This video has no subtitles." For Arabic, it says nothing if the audio language is unknown.
- If "Resuming from" is due at the same moment, both go in one note on two lines.

### The panel

- It has a dialog role and a label. Focus moves into it, and returns to the button when it closes.
- While it's open the controls stay, and player shortcuts are off. The arrows move between its rows on a TV.
- Esc, a remote's Back key, ✕ or a tap outside closes it and stays in the player. The browser's own Back still leaves the player **(my call, to keep history simple)**.
- It scrolls inside itself on a short screen and fits a 320-pixel phone, clear of the notch, in both languages.
- Changes show at once on the video behind it.

### "See all" on an empty collection

If a collection's first page is empty, the page shows the titles Home has for it. Direct links work too.

## Limits

**iPhone's own full screen:** where Safari uses the system player, the system draws the subtitles and the picture. Colour, size, box, position and fit won't apply there. Language, sync and corrected Arabic text will, because they're applied to the subtitle data itself. Forced direction may not.

## Approaches

1. **Extend the current player, with one subtitle panel (picked).** It keeps the browser timing subtitles and the site drawing them. No new library or build step. The panel is new code to get right on TVs and small phones.
2. **More dropdowns in the player.** Less code, but seven more controls don't fit on a phone, and sync needs buttons you can hold.
3. **A player library such as Video.js.** It brings some menus, but replaces a player already tuned for iOS and Cinemana's servers, and still lacks the Arabic correction.

## Where the work goes

| Part | Change |
|---|---|
| `js/subtitles.js` (new) | Direction, sync times and the missing-language rule, as plain functions that can be tested alone |
| `js/player.js` | The panel, fit, skip rules, drawing lines, notes |
| `js/store.js` | New preferences, title choices, sync values |
| `js/pages.js` | Settings, and the "See all" fix |
| `js/parse.js`, `js/i18n.js` | All audio languages; new text, using the app's wording where it has it |
| `css/app.css` | The panel, sizes, colours, box, positions. Plain fallbacks come before newer CSS functions, as now |
| `README.md` | Subtitle timing leaves the "omits" list; the new saved records join the privacy section |

`tools/stamp.mjs` adds the new file to `sw.js` when the site is released.

## Checks

- **Direction:** the cases in the app's `subtitle_direction_test.dart`, plus lines with tags and entities.
- **`tools/check_browser.py`:** the panel by keyboard and remote, each saved choice, sync starting at 0 on the next episode, each intro rule, each note, fit, and an empty collection.
- **`tools/check_devices.py`:** every size with each position and background, controls shown and hidden, on all ten devices in both languages. Nothing overlaps.
- **Unchanged defaults:** with no new settings, subtitles have the same size, colour and place while the controls are hidden.
- **Needs a real iPhone and iPad:** the system full screen with sync and Arabic subtitles, holding the sync buttons, and the panel near the notch.
- **Needs Earthlink:** the "4K Harry Potter" collection, and a few real Arabic subtitle files.
