# Cinemakom for the web · سينماكم

Browse Cinemana, find a movie or series, and pick up where you left off in a browser. Cinemakom supports English and right-to-left Arabic on phones, tablets, computers, and TVs.

**[Open Cinemakom](https://watch.cinemakom.com/)** · [Run locally](#run-locally) · [Keyboard controls](#keyboard-controls) · [Deploy](#deploy)

> **Network requirement**
>
> Your device needs access to Cinemana through a supported network such as Earthlink. The website can open on other networks, but the catalog and video streams may be unreachable. Hosting your own copy has the same requirement.

![Cinemakom desktop home page in the gold Marquee theme, with a featured movie and a row of posters](docs/screenshots/home.jpg)

## On mobile

| Search in Arabic | Movie details | Playback settings |
| :---: | :---: | :---: |
| ![Arabic search results for Batman in the turquoise Tigris theme](docs/screenshots/search.jpg) | ![Interstellar with playback, favorites, genres, and credits in the Marquee theme](docs/screenshots/title.jpg) | ![English language, quality, and subtitle preferences in the red Bordeaux theme](docs/screenshots/settings.jpg) |

## Find and watch a title

1. Choose **English** or **العربية** on your first visit. You can change the language and color theme in **Settings**.
2. Browse the featured titles and collections on **Home**, or open **Search** and type a title. Choose **Movies** or **Series** to narrow the results. Going back from a title restores your filter and scroll position.
3. Open a title to read its synopsis, explore genres and credits, or watch a trailer when available. Choose **Favorite** to save it to **Library**.
4. Press **Play** or select an episode. Use the player to change speed, quality, or subtitles. **Skip intro** and **Next episode** appear when available.
5. Return to **Continue watching** on Home or in Library to resume. You can also mark a title as watched or clear its progress.

In **Settings**, choose automatic quality or a preferred resolution, set subtitles to Arabic, English, or off, and pick their size, color, background, and position. You can also skip intros automatically and set how far a skip goes. Available resolutions and subtitle tracks vary by video.

The player's subtitle menu has the same looks, plus **Sync** for lines that come early or late and **Direction** for Arabic files that still read wrong. **Screen fit** shows the whole picture, fills the screen by cropping it, or stretches it.

## Keyboard controls

| Key | Action |
| --- | --- |
| `/` | Open Search while browsing outside a text field |
| `K` | Play or pause |
| `←` / `→` | Jump back or forward by the skip length in Settings (10 seconds at first) |
| `↑` / `↓` | Raise or lower desktop volume by 5% |
| `M` | Mute or unmute |
| `F` | Toggle full screen |
| `N` | Play the next episode when available |
| `Esc` | Leave full screen or go back from the player |

On supported TVs, use the directional pad to move between controls, **OK** to select, and **Back** to return. When a menu is open, the arrow keys may control the menu.

## Run locally

The frontend uses HTML, CSS, and JavaScript modules. You only need Git and Python 3 to clone and serve it. There is no build step, package installation, or account setup.

```sh
git clone https://github.com/hussainhacko-svg/cinemakom-web.git
cd cinemakom-web
python tools/serve.py
```

Use `python3` if that is the Python 3 command on your system. Open [localhost:8080](http://localhost:8080) and stop the server with `Ctrl+C`.

To test on a phone, connect it to the same trusted Wi-Fi network and open `http://<computer-LAN-IP>:8080`. The development server listens on all interfaces and serves the repository directory. Keep it on a trusted network.

Try opening [a search for Batman](http://localhost:8080/search?q=Batman) directly and refreshing the page. The included server follows `_redirects` as Cloudflare Pages does: it serves the app for paths such as `/search`, `/library`, and `/title/4328`, and `404.html` for other addresses. Older bookmarks such as `/#/search?q=Batman` also work.

## Data and privacy

The browser requests catalog data, artwork, subtitles, and streams directly from Cinemana and its delivery servers. The static host serves the website files. Cinemakom has no account system or analytics.

- **Browser storage** keeps preferences, favorites, the last 10 saved searches, and up to 600 watch progress records. The subtitle language and direction picked for a title, and the sync of each video's subtitles, are kept too, up to 600 of each. These stay in the current browser profile and site. A local copy and the hosted site have separate libraries.
- **Clearing site data** removes those records. If storage is unavailable, changes may last only for the current visit.
- **The service worker** caches the interface, fonts, and icons. Watching videos still requires a connection to Cinemana.

The web version omits downloads, styled ASS Arabic subtitles, and the native app's **New episodes** row. It has no ratings or content filtering.

## Development

| Files | Responsibility |
| --- | --- |
| [index.html](index.html), [css/app.css](css/app.css) | Page structure, responsive layouts, and the three themes |
| [js/app.js](js/app.js) | Startup, routing, browser history, and TV navigation |
| [js/pages.js](js/pages.js), [js/ui.js](js/ui.js) | Screens, cards, lists, and shared controls |
| [js/api.js](js/api.js), [js/parse.js](js/parse.js) | Cinemana requests, response parsing, and subtitle conversion |
| [js/player.js](js/player.js), [js/subtitle_panel.js](js/subtitle_panel.js) | Video playback, controls, media keys, and the subtitle menu, loaded on first playback |
| [js/subtitles.js](js/subtitles.js) | The rules for subtitle direction, sync, and placement |
| [js/store.js](js/store.js), [js/i18n.js](js/i18n.js) | Local storage and bilingual interface text |
| [manifest.webmanifest](manifest.webmanifest), [sw.js](sw.js) | App metadata and cached site files |

### Subtitle rules

These need only Node.js 20 or later, and no network.

```sh
node --test tools/test_subtitles.mjs
```

### Browser checks

With Google Chrome installed, run these commands from the repository root. The test starts its own local server and simulates Cinemana responses, so it works without access to the live catalog.

```sh
python -m pip install playwright
python tools/check_browser.py
python tools/check_browser.py sync   # only the checks whose names include "sync"
```

The checks cover language focus, delayed navigation, search filters and scroll position, browser history, direct links, old bookmarks, and player cleanup. They also play a short clip on emulated phones and tablets, with iPhone and iPad safe areas, to check taps on the player and that Skip intro, Next episode, subtitles, and the menus stay clear of each other and of the screen edges. The safe-area emulation needs a recent Chrome.

### Phone and tablet checks

For a full pass over the player before a release, or after changing it, run the device checks. They also need [ffmpeg](https://ffmpeg.org/) the first time, to make the test videos.

```sh
python tools/check_devices.py
python tools/check_devices.py touch   # only the checks whose names include "touch"
```

The run takes about 10 minutes. It emulates ten devices, from a 320-pixel iPhone SE to a 13-inch iPad Pro and Android phones and tablets, in portrait and landscape, in English and Arabic. Taps, double taps, and seek-bar drags are real touch events. The checks cover the layout of every control, subtitles, Skip intro and Next episode, full screen, rotation, the player menus, falling back to another server or a lower quality, autoplay rules, resuming, the next episode, and saving progress. Test videos and screenshots go to `tools/.devices/`, which Git ignores.

Chrome can't stand in for Safari. Test on an iPhone and an iPad too.

### Live API checks

On a network that reaches Cinemana, use a recent Node.js release with built-in `fetch` to check the live endpoints.

```sh
node tools/check.mjs
```

## Deploy

1. Build the site from the repository root:

   ```sh
   node tools/stamp.mjs && mkdir -p dist && cp -r index.html manifest.webmanifest sw.js css js icons fonts dist/
   ```

   The stamp script updates the file list and content-based cache version in `sw.js`, and copies `robots.txt`, `_redirects`, and `404.html` into `dist/`. The README, screenshots, and development tools stay out.
2. Publish `dist/` at the root of an HTTPS site. Enable gzip or Brotli if available.
3. On Cloudflare Pages, `_redirects` serves `index.html` for the app's pages, such as `/library` and `/title/4328`, and `404.html` answers every other address with a 404. On another host, set up the same rules: `index.html` for the paths listed in `_redirects`, static files as they are, and `404.html` with status 404 for the rest. When you add a page to `ROUTES` in `js/app.js`, add its path to `_redirects`.
4. Open `/library` directly in a fresh browser window and refresh. Check that `/robots.txt` is plain text and that a made-up address such as `/nope` returns a 404. Then check that a returning browser loads the updated interface.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The site opens but the catalog is empty | Check whether Cinemana works on the same device and network. Use the live API checks to narrow down endpoint failures. |
| Reloading a page returns a 404 | Check that its path is in `_redirects` and that the host follows those rules. For local testing, use `tools/serve.py`. |
| Returning visitors see an older interface | Run the stamp script after changing site files and upload the updated `sw.js` with those files. |
| Favorites or progress are missing | Check the site address, browser profile, and storage permissions before clearing any data. |

Bundled fonts are distributed under the [SIL Open Font License](fonts/licenses/).
