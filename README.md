# Cinemakom for the web

The Cinemakom app as a website: browse, search and watch Cinemana in any
modern browser on phones, tablets, computers and TVs, in English and Arabic.

It is a static site: plain HTML, CSS and JavaScript, with no framework, build
step, server or account. Each visitor's browser talks straight to Cinemana, so
**it only works on networks that reach Cinemana (Earthlink)**, like the app.

## Try it

    python3 tools/serve.py

in this folder, then open http://localhost:8080. For a phone on the same
Wi-Fi, open `http://<this computer's address>:8080`.

## Put it online

1. `node tools/stamp.mjs` (**before every upload**: returning visitors keep the old
   site otherwise).
2. Publish at the root of an HTTPS site. Serve `index.html` for unknown
   navigation paths so direct links and reloads work. Cloudflare Pages already
   does this for this project.
   `tools/`, `package.json` and this file aren't needed there.

Turn on gzip or Brotli on the host if it isn't already.

## Files

| | |
|---|---|
| `js/api.js` | The only file that knows Cinemana's URLs |
| `js/parse.js` | Reads Cinemana's inconsistent JSON |
| `js/store.js` | Preferences, favorites and watch progress, kept in the browser |
| `js/i18n.js` | English and Arabic wording, from the app |
| `js/ui.js`, `js/pages.js` | Shared pieces, and every page |
| `js/player.js` | The player, loaded with the first video |
| `js/app.js` | Start-up, navigation, TV remote |
| `css/app.css` | The Marquee design and its three palettes |
| `sw.js` | Keeps the site's files on the device |
| `tools/check.mjs` | `node tools/check.mjs` tests every Cinemana call, live |
| `tools/check_browser.py` | `python tools/check_browser.py` checks navigation, focus and player cleanup offline with Python Playwright and installed Chrome |

The API and design are described in the app's repository (`docs/API.md`,
`docs/DESIGN.md`). As in the app: no ratings, no filtering of content, no
tracking. Fonts are under the SIL Open Font License (`fonts/licenses`).

## Not here (the app has them)

Downloads, the styled (ASS) Arabic subtitles, the New episodes row, and
subtitle timing.
