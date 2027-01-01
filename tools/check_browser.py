"""Offline browser regression checks.

    python tools/check_browser.py             # everything
    python tools/check_browser.py settings    # only checks whose name has "settings"
"""
import json
import re
import sys
from http.server import ThreadingHTTPServer
from pathlib import Path
from serve import SiteHandler
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class Handler(SiteHandler):
    def log_message(self, *args):
        pass


def check(page, base):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    pending = []

    def respond(route):
        url = route.request.url
        if "mainCategories" in url:
            pending.append(route)
        elif "video_title_search" in url and "/pageNumber/0/" in url:
            route.fulfill(json=[{"nb": i, "title": f"Movie {i}"} for i in range(1, 61)])
        else:
            route.fulfill(json=[])

    page.route(re.compile(r"^https://"), respond)
    page.set_default_timeout(5000)
    page.add_init_script("""
      window.actions = new Set();
      const session = navigator.mediaSession;
      const register = session.setActionHandler.bind(session);
      session.setActionHandler = (name, handler) => {
        register(name, handler);
        if (handler) actions.add(name); else actions.delete(name);
      };
    """)
    page.goto(base + "#/genre-name/Action")
    expect(page).to_have_url(base + "genre-name/Action")
    arabic = page.locator("button[lang=ar]")
    arabic.click()
    expect(arabic).to_be_focused()
    page.locator("button[lang=en]").click()
    with page.expect_request("**/mainCategories*"):
        page.locator("button.primary").click()
    library = page.locator("[data-tab=library]")
    library.click()
    expect(library).to_have_attribute("aria-current", "page")
    pending.pop().fulfill(json=[{"nb": 84, "title": "Action"}])
    page.wait_for_load_state("networkidle")
    expect(page).to_have_url(base + "library")
    page.go_back()
    expect(page).to_have_url(base + "genre/84")
    print("ok   language focus and delayed genre navigation")

    page.locator("[data-tab=search]").click()
    field = page.locator("input[type=search]")
    field.fill("unfinished")
    library.click()
    page.wait_for_timeout(500)  # Past the 400 ms search debounce.
    expect(page).to_have_url(base + "library")
    page.go_back()
    expect(field).to_have_value("")
    field.fill("movie")
    expect(page).to_have_url(base + "search?q=movie")
    movies = page.locator('.segmented [data-v="1"]')
    movies.click()
    card = page.locator(".grid .card").nth(40)
    card.scroll_into_view_if_needed()
    y = page.evaluate("scrollY")
    assert y > 0
    card.click()
    expect(page.locator(".title-page")).to_be_attached()
    page.go_back()
    expect(movies).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("scrollY") == y
    print("ok   search debounce, filter and scroll restoration")

    page.goto(base + "watch/4328")
    expect(page.locator("video")).to_be_attached()
    assert page.evaluate("actions.size") == 5
    page.keyboard.press("Escape")
    expect(page).to_have_url(base)
    assert page.evaluate("actions.size") == 0
    for path in ["settings", "library", "search", ""]:
        page.locator(f'[data-tab="{path}"]').click()
        expect(page).to_have_url(base + path)
    page.go_back()
    expect(page).to_have_url(base + "search")
    page.go_forward()
    expect(page).to_have_url(base)
    page.goto(base + "#/search?q=movie%20night")
    expect(page).to_have_url(base + "search?q=movie%20night")
    expect(field).to_have_value("movie night")
    page.locator(".grid .card").first.click()
    expect(page.locator(".title-page")).to_be_attached()
    assert page.url.startswith(base + "title/")
    page.reload()
    expect(page.locator(".title-page")).to_be_attached()
    print("ok   clean paths, history, bookmarks and deep reload")
    assert not errors, errors
    print("ok   media session cleanup")


CLIP = (Path(__file__).parent / "clip.mp4").read_bytes()  # 40 s, no sound
SUBTITLE = "1\n00:00:00,000 --> 00:10:00,000\nA subtitle line long enough to wrap on a phone\nand a second line\n"


def play_route(route):
    """Episode 1 of 2 with Arabic subtitles, an intro, and a ranged CDN."""
    url = route.request.url
    if "/transcoddedFiles/" in url:
        return route.fulfill(json=[{"resolution": "720p", "videoUrl": "https://cdn.shabakaty.com/clip.mp4"}])
    if "/allVideoInfo/" in url:
        return route.fulfill(json={
            "nb": "1", "en_title": "Series", "kind": "2", "season": "1", "episodeNummer": "1",
            "introSkipping": [{"start": "0", "end": "8"}],
            "translations": [{"type": "ar", "extention": "srt", "file": "https://cnth2.shabakaty.com/vascin-translation-files/ar.srt"}]})
    if "/videoSeason/" in url:
        return route.fulfill(json=[{"nb": "1", "season": "1", "episodeNummer": "1"}, {"nb": "2", "season": "1", "episodeNummer": "2"}])
    if url.endswith(".srt"):
        return route.fulfill(body=SUBTITLE, headers={"access-control-allow-origin": "*"})
    if url.startswith("https://cdn."):
        start, _, end = (route.request.headers.get("range") or "bytes=0-").removeprefix("bytes=").partition("-")
        start, end = int(start or 0), int(end or len(CLIP) - 1)
        return route.fulfill(status=206, body=CLIP[start:end + 1], headers={
            "content-type": "video/mp4", "accept-ranges": "bytes", "content-range": f"bytes {start}-{end}/{len(CLIP)}"})
    route.fulfill(json=[])


RECT = "e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }"


def apart(a, b):
    return a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1]


def check_touch(browser, base, width, height, lang, insets):
    """A phone or tablet: taps, and what sits where near the bottom edge."""
    context = browser.new_context(viewport={"width": width, "height": height}, is_mobile=True, has_touch=True)
    context.add_init_script(f"localStorage.setItem('cinemakom.prefs', JSON.stringify({{lang: '{lang}'}}))")
    page = context.new_page()
    page.route(re.compile(r"^https://"), play_route)
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    cdp = context.new_cdp_session(page)
    top, right, bottom, left = insets
    cdp.send("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": top, "right": right, "bottom": bottom, "left": left}})

    def tap(x, y):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    video = page.locator(".player video")
    page.goto(base + "watch/1")
    page.wait_for_function("() => { const v = document.querySelector('.player video'); return v && !v.paused && v.currentTime > 0.5; }")
    player = page.locator(".player")
    expect(player).to_have_class(re.compile(r"\bidle\b"))
    box = page.locator(".player .big").bounding_box()
    tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_timeout(400)
    expect(player).not_to_have_class(re.compile(r"\bidle\b"))
    assert not video.evaluate("v => v.paused"), "a tap that reveals the controls also pressed Pause"

    for at, offer in [(2, "Skip intro"), (25, "Next episode")]:
        video.evaluate(f"v => {{ v.currentTime = {at}; v.pause(); }}")
        expect(page.locator(".offer .btn")).to_contain_text(offer if lang == "en" else re.compile("."))
        expect(page.locator(".cues p")).to_have_count(1)
        button = page.locator(".offer .btn").evaluate(RECT)
        cue = page.locator(".cues").evaluate(RECT)
        controls = page.locator(".player-bottom > *").evaluate_all(f"all => all.filter(e => e.offsetWidth).map({RECT})")
        assert all(apart(button, c) for c in controls), f"{offer} covers the bottom controls"
        assert apart(button, cue), f"{offer} covers the subtitles"
        assert cue[0] >= left and cue[2] <= width - right, f"subtitles run under the {width}px screen's edge"
        assert button[2] <= width - right and button[3] <= height - bottom, f"{offer} is under the {width}px screen's edge"
    # The seek bar follows a finger from anywhere on it, and an interrupted one changes nothing.
    video.evaluate("v => { v.currentTime = 4; }")
    page.wait_for_function("() => !document.querySelector('.player video').seeking")
    bar = page.locator(".seekbar").bounding_box()
    y = bar["y"] + bar["height"] / 2
    for end in ["touchCancel", "touchEnd"]:
        for kind, part in [("touchStart", 0.9), ("touchMove", 0.7), ("touchMove", 0.5)]:
            cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": bar["x"] + bar["width"] * part, "y": y}]})
        expect(page.locator(".preview")).to_have_class(re.compile(r"\bon\b"))
        cdp.send("Input.dispatchTouchEvent", {"type": end, "touchPoints": []})
        page.wait_for_timeout(200)
        expect(page.locator(".preview")).not_to_have_class(re.compile(r"\bon\b"))
        at = video.evaluate("v => v.currentTime / v.duration")
        assert abs(at - (0.1 if end == "touchCancel" else 0.5)) < 0.02, f"{end} on the seek bar left the video at {at:.2f}"
    chips = page.locator(".player-chips .chip").evaluate_all(f"all => all.map({RECT})")
    assert len(chips) == 4
    assert all(c[0] >= left and c[2] <= width - right for c in chips), f"menus run off a {width}px screen"
    assert not errors, errors
    context.close()


# Volume changes that don't last, and page full screen that is there but refused.
IPHONE = """
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
    get() { return this.level === undefined ? 1 : this.level; },
    set(v) { this.level = v; setTimeout(() => { this.level = undefined; }); }, configurable: true });
  for (const name of ['fullscreenEnabled', 'webkitFullscreenEnabled'])
    Object.defineProperty(Document.prototype, name, { get: () => false, configurable: true });
  window.entered = 0;
  HTMLVideoElement.prototype.webkitEnterFullscreen = function () {
    if (!this.readyState) throw new DOMException('The object is in an invalid state.', 'InvalidStateError');
    entered++;
  };
"""


def check_volume_and_full_screen(browser, base, iphone):
    context = browser.new_context(viewport={"width": 956, "height": 440})
    context.add_init_script("localStorage.setItem('cinemakom.prefs', JSON.stringify({lang: 'en'}))")
    if iphone:
        context.add_init_script(IPHONE)
    page = context.new_page()
    page.route(re.compile(r"^https://"), play_route)
    page.set_default_timeout(8000)
    page.goto(base + "watch/1")
    page.wait_for_function("() => { const v = document.querySelector('.player video'); return v && !v.paused && v.currentTime > 0.5; }")
    video = page.locator(".player video")
    slider = page.locator(".player .volume")
    video.evaluate("v => { v.muted = true; }")
    page.keyboard.press("ArrowDown")
    if iphone:
        expect(slider).to_be_hidden()
        assert video.evaluate("v => v.muted"), "a volume key that can't work unmuted the video"
    else:
        expect(slider).to_be_visible()
        assert video.evaluate("v => !v.muted && v.volume === 0.95"), "the volume key did nothing"
    page.keyboard.press("f")
    if iphone:
        page.wait_for_function("() => entered === 1")
        # Asked for before the video has loaded: it fills the screen once it can.
        held = []
        page.route(re.compile(r"/transcoddedFiles/"), lambda route: held.append(route))
        page.goto(base + "watch/1")
        expect(video).to_be_attached()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.keyboard.press("f")
        page.wait_for_timeout(200)
        assert held and page.evaluate("entered") == 0
        play_route(held.pop())
        page.wait_for_function("() => entered === 1")
        assert not errors, errors
    else:
        page.wait_for_function("() => document.fullscreenElement && document.fullscreenElement.matches('.player')")
    context.close()


def check_settings(browser, base):
    context = browser.new_context()
    context.add_init_script("if (!localStorage.length) localStorage.setItem('cinemakom.prefs', JSON.stringify({lang: 'en'}))")
    page = context.new_page()
    page.route(re.compile(r"^https://"), play_route)
    page.set_default_timeout(3000)
    page.goto(base + "settings")
    picks = {"Subtitle size": "Extra large", "Subtitle color": "Yellow", "Subtitle background": "Box",
             "Subtitle position": "High", "Skip intros automatically": "On", "Skip length": "30 seconds"}
    before = {"Subtitle size": "medium", "Subtitle color": "white", "Subtitle background": "outline",
              "Subtitle position": "normal", "Skip intros automatically": "off", "Skip length": "10"}
    for name, value in before.items():
        expect(page.get_by_label(name, exact=True)).to_have_value(value)
    for name, value in picks.items():
        page.get_by_label(name, exact=True).select_option(label=value)
    page.reload()
    for name, value in picks.items():
        assert page.get_by_label(name, exact=True).evaluate("e => e.selectedOptions[0].text") == value, name
    context.close()


LG = "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36"
LINES = "1\n00:00:02,000 --> 00:00:04,000\n.مرحبا\n\n2\n00:00:20,000 --> 00:00:30,000\nSecond\n"


class Watch:
    """The player on a made-up title: a series of two episodes (1 and 2), or the movie 9."""

    def __init__(self, browser, base, path="watch/1", prefs=None, tracks=("ar", "en"), srt=LINES, intros=(), spoken=("English",),
                 styled=(), progress=None, details=True, duration="40", size=(1000, 600), **context):
        self.base, self.tracks, self.srt, self.intros, self.spoken, self.styled = base, tracks, srt, intros, spoken, styled
        self.details, self.duration, self.errors = details, duration, []
        self.context = browser.new_context(viewport={"width": size[0], "height": size[1]}, **context)
        stored = {"cinemakom.prefs": json.dumps({"lang": "en", **(prefs or {})})}
        if progress:
            stored["cinemakom.progress"] = json.dumps(progress)
        self.context.add_init_script(f"if (!localStorage.length) for (const [k, v] of Object.entries({json.dumps(stored)})) localStorage.setItem(k, v);"
                                     "window.notes = []; new MutationObserver(all => { for (const m of all) for (const n of m.addedNodes)"
                                     " if (n.classList && n.classList.contains('toast')) notes.push(n.textContent);"
                                     " if (document.querySelector('.offer .btn')) window.offered = document.querySelector('.offer .btn').textContent;"
                                     " }).observe(document, { childList: true, subtree: true });")
        self.page = self.context.new_page()
        self.page.route(re.compile(r"^https://"), self.respond)
        self.page.set_default_timeout(6000)
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.go(path)

    def respond(self, route):
        url = route.request.url
        found = re.search(r"/allVideoInfo/id/(\w+)", url)
        if found:
            if not self.details:
                return route.fulfill(status=500, body="")
            n = found.group(1)
            files = [(l, "srt") for l in self.tracks] + [(l, "ass") for l in self.styled]
            return route.fulfill(json={
                "nb": n, "en_title": "Movie" if n == "9" else "Series", "kind": "1" if n == "9" else "2", "season": "1",
                "episodeNummer": n, "rootSeries": "1" if n == "2" else "0", "duration": self.duration,
                "introSkipping": [{"start": str(a), "end": str(b)} for a, b in self.intros],
                "videoLanguages": [{"en_title": s} for s in self.spoken],
                "translations": [{"type": l, "extention": f, "file": f"https://cnth2.shabakaty.com/vascin-translation-files/{l}.{f}"} for l, f in files]})
        if url.endswith(".srt"):
            return route.fulfill(body=self.srt, headers={"access-control-allow-origin": "*"})
        if "/transcoddedFiles/" in url:
            return route.fulfill(json=[{"resolution": q, "videoUrl": f"https://cdn.shabakaty.com/{q}.mp4"} for q in ("720p", "360p")])
        play_route(route)

    def go(self, path):
        self.page.goto(self.base + path)
        if path.startswith("watch"):
            self.playing()

    def playing(self):
        self.page.wait_for_function("() => { const v = document.querySelector('.player video'); return v && !v.paused && v.currentTime > 0.1"
                                    " && !document.querySelector('.player.loading'); }")

    @property
    def at(self):
        return self.page.evaluate("() => document.querySelector('.player video').currentTime")

    def seek(self, to, pause=True):
        """As the system's own controls would: past our code."""
        self.page.evaluate(f"() => {{ const v = document.querySelector('.player video'); {'v.pause();' if pause else ''} v.currentTime = {to}; }}")
        self.page.wait_for_function("() => !document.querySelector('.player video').seeking")
        self.page.wait_for_timeout(300)

    def open_panel(self):
        self.page.locator(".sub-button").click()
        expect(self.page.locator(".sub-panel[role=dialog]")).to_be_visible()

    def row(self, name):
        return self.page.locator(f".sub-panel [data-row={name}]")

    def pick(self, name, value):
        self.row(name).locator("select").select_option(value)

    def done(self):
        assert not self.errors, self.errors
        self.context.close()


def check_panel(browser, base):
    w = Watch(browser, base)
    page, panel = w.page, w.page.locator(".sub-panel")
    w.open_panel()
    assert page.evaluate("() => document.querySelector('.sub-panel').contains(document.activeElement)"), "focus stayed outside"
    page.wait_for_timeout(3500)
    expect(page.locator(".player")).not_to_have_class(re.compile(r"\bidle\b"))
    w.seek(10)
    page.keyboard.press("ArrowRight")
    page.keyboard.press("k")
    page.wait_for_timeout(200)
    assert abs(w.at - 10) < 0.1, "a player key worked behind the panel"
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)
    expect(page.locator(".sub-button")).to_be_focused()
    assert page.url == base + "watch/1"
    w.open_panel()
    page.mouse.click(300, 450)
    expect(panel).to_have_count(0)
    assert page.evaluate("() => document.querySelector('video').paused"), "the click that closed the panel also pressed Play"
    w.open_panel()
    for name in ["size", "color", "background", "position"]:
        expect(w.row(name)).to_be_visible()
    w.row("size").locator("button").nth(1).click()
    w.pick("color", "yellow")
    w.pick("background", "box")
    w.pick("position", "high")
    expect(page.locator(".cues")).to_have_class("cues size-large color-yellow box at-high")
    for _ in range(3):
        w.row("size").locator("button").nth(1).click()
    expect(page.locator(".cues")).to_have_class(re.compile("size-xlarge"))
    w.pick("language", "off")
    expect(page.locator(".sub-panel [data-row]:not([data-row=language]) :is(button, select):not(:disabled)")).to_have_count(0)
    w.pick("language", "en")
    expect(page.locator(".sub-panel [data-row]:not([data-row=language]) :is(button, select):disabled")).to_have_count(0)
    w.go("watch/2")
    expect(page.locator(".sub-button")).to_contain_text("English")
    w.go("watch/9")
    expect(page.locator(".sub-button")).to_contain_text("Arabic")
    w.done()
    w = Watch(browser, base, tracks=())
    expect(w.page.locator(".sub-button")).to_have_count(0)
    w.done()


def check_remote(browser, base):
    w = Watch(browser, base, user_agent=LG)
    page = w.page
    for code in [461, 10009]:
        w.open_panel()
        seen = set()
        for key in ["ArrowDown"] * 12 + ["ArrowLeft", "ArrowRight"] + ["ArrowUp"] * 12:
            page.keyboard.press(key)
            inside, row = page.evaluate("() => { const a = document.activeElement, r = a.closest('[data-row]');"
                                        " return [!!a.closest('.sub-panel'), r && r.dataset.row]; }")
            assert inside, f"{key} left the panel"
            seen.add(row)
        assert {"language", "size", "color", "background", "position"} <= seen, seen
        page.evaluate(f"() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {{ keyCode: {code}, bubbles: true, cancelable: true }}))")
        expect(page.locator(".sub-panel")).to_have_count(0)
        assert page.url == base + "watch/1", "Back left the player"
    w.done()


def check_sync(browser, base):
    w = Watch(browser, base)
    page, cue = w.page, w.page.locator(".cues p")
    text = lambda: cue.evaluate("e => e.textContent.replace(/[\\u200e\\u200f]/g, '')")
    w.seek(1.5)
    w.open_panel()
    value, less, more = w.row("sync").locator("output"), w.row("sync").locator("button").nth(0), w.row("sync").locator("button").nth(1)
    expect(value).to_have_text("0.0 s")
    more.click()
    expect(value).to_have_text("+0.1 s")
    less.click()
    less.click()
    expect(value).to_have_text("\u22120.1 s")
    expect(cue).to_have_count(0)
    for _ in range(5):
        less.click()
    expect(cue).to_have_count(1)
    assert text() == "مرحبا.", text()
    page.locator(".sub-panel [data-row=reset] button").click()
    expect(value).to_have_text("0.0 s")
    expect(cue).to_have_count(0)
    more.hover()
    page.mouse.down()
    page.wait_for_timeout(2000)
    page.mouse.up()
    held = value.inner_text()
    assert float(held.strip("+ s")) > 1, held
    page.wait_for_timeout(400)
    assert value.inner_text() == held, "letting go moved it again"
    more.focus()
    page.keyboard.press("Enter")
    assert abs(float(value.inner_text().strip("+ s")) - float(held.strip("+ s")) - 0.1) < 0.01
    kept = value.inner_text()
    w.go("watch/1")
    w.open_panel()
    expect(value).to_have_text(kept)
    # Direction: as the file has it, and only for Arabic.
    page.locator(".sub-panel [data-row=reset] button").click()
    w.seek(3)
    expect(cue).to_have_count(1)
    assert text() == "مرحبا."
    w.pick("direction", "rtl")
    assert text() == ".مرحبا"
    w.pick("language", "en")
    expect(w.row("direction")).to_be_hidden()
    w.pick("language", "ar")
    expect(w.row("direction").locator("select")).to_have_value("rtl")
    more.click()
    # The episode ends with the panel open.
    page.evaluate("() => { const v = document.querySelector('video'); v.currentTime = v.duration - 0.5; v.play(); }")
    page.wait_for_url(base + "watch/2")
    w.playing()
    expect(page.locator(".sub-panel")).to_have_count(0)
    w.open_panel()
    expect(value).to_have_text("0.0 s")
    expect(w.row("direction").locator("select")).to_have_value("rtl")
    w.done()


def check_fit_and_skips(browser, base):
    w = Watch(browser, base, prefs={"skipLength": "30"}, has_touch=True)
    page = w.page
    fit = page.locator(".player-chips select").nth(2)
    look = lambda: page.evaluate("() => getComputedStyle(document.querySelector('video')).objectFit")
    assert look() == "contain"
    for value, css in [("fill", "cover"), ("fit", "contain"), ("stretch", "fill")]:
        fit.select_option(value)
        assert look() == css
    page.evaluate("() => document.querySelector('.player').focus()")
    w.seek(2)
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(300)
    assert abs(w.at - 32) < 0.2, w.at
    page.get_by_label("Back 10 seconds").click()
    page.wait_for_timeout(300)
    assert abs(w.at - 22) < 0.2, w.at
    w.seek(5)
    for _ in range(2):
        page.touchscreen.tap(900, 200)
    page.wait_for_timeout(300)
    assert abs(w.at - 35) < 0.2, w.at
    page.evaluate("() => document.querySelector('video').play()")
    page.keyboard.press("n")
    page.wait_for_url(base + "watch/2")
    w.playing()
    assert look() == "fill"
    w.go("watch/2")
    assert look() == "contain"
    w.done()


def check_intros(browser, base):
    on = {"skipIntros": "on"}
    w = Watch(browser, base, prefs=on, intros=[(0, 8)], progress=None)
    assert w.at >= 8, w.at
    seen = w.page.evaluate("() => [window.offered || '', notes]")
    assert seen == ["", []], seen
    w.done()

    w = Watch(browser, base, prefs=on, intros=[(10, 18)])
    page = w.page
    w.seek(5, pause=False)  # the controls hide before the intro comes
    expect(page.locator(".player")).to_have_class(re.compile(r"\bidle\b"))
    page.wait_for_function("() => document.querySelector('video').currentTime >= 18")
    page.wait_for_timeout(600)  # past the events that follow a jump
    assert page.evaluate("() => document.querySelector('.player').classList.contains('idle')"), "the skip brought the controls up"
    w.seek(12, pause=False)  # back into it: it plays, and offers the button
    page.wait_for_timeout(700)
    assert 12 < w.at < 15, w.at
    expect(page.locator(".offer .btn")).to_contain_text("Skip intro")
    page.locator(".player-chips select").nth(0).select_option("360")
    page.wait_for_function("() => document.querySelector('video').currentSrc.includes('360p')")
    w.playing()
    page.wait_for_timeout(700)
    assert 12 < w.at < 17.5, f"a new quality skipped the intro, to {w.at}"
    w.seek(2, pause=False)  # before it: it is skipped again
    page.evaluate("() => document.querySelector('.player').focus()")
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(500)
    assert w.at >= 18, w.at
    w.done()

    w = Watch(browser, base, prefs=on, intros=[(20, 40)])
    w.seek(19.5, pause=False)
    w.page.wait_for_timeout(1500)
    assert 20 < w.at < 23, w.at
    w.done()

    w = Watch(browser, base, intros=[(0, 8)])
    assert w.at < 5
    expect(w.page.locator(".offer .btn")).to_contain_text("Skip intro")
    w.done()


def check_notes(browser, base):
    notes = lambda w: w.page.evaluate("() => notes")
    missing = "No Arabic subtitles. Available: English"
    w = Watch(browser, base, tracks=("en",))
    assert notes(w) == [missing], notes(w)
    w.seek(21)
    expect(w.page.locator(".cues p")).to_have_count(0)
    w.page.evaluate("() => document.querySelector('.player').focus()")
    w.page.keyboard.press("n")
    w.page.wait_for_url(base + "watch/2")
    w.playing()
    assert notes(w) == [missing], notes(w)
    w.done()
    for expected, options in [
        (["This video has no subtitles."], dict(tracks=(), prefs={"subtitles": "en"})),
        ([], dict(tracks=(), spoken=())),
        ([], dict(tracks=("en",), spoken=("English", "Arabic"))),
        ([], dict(tracks=("en",), styled=("ar",))),
        ([], dict(tracks=("en",), details=False)),
        ([], dict(tracks=("en",), prefs={"subtitles": "off"})),
        (["Resuming from 0:30\n" + missing], dict(tracks=("en",), path="watch/9", progress={"9": {
            "title": {"id": "9", "titleId": "9", "en": "Movie"}, "s": 0, "e": 0, "pos": 30, "dur": 100, "at": 1, "done": False, "next": None}})),
    ]:
        w = Watch(browser, base, **options)
        assert notes(w) == expected, (options, notes(w))
        w.done()


def check_see_all(browser, base):
    page = browser.new_page()
    titles = lambda a, b: [{"nb": str(i), "en_title": f"Film {i}"} for i in range(a, b)]

    def respond(route):
        url = route.request.url
        if "/videoGroups/" in url:
            return route.fulfill(json={"groups": [{"groupsID": g, "title": g, "hasPagination": "1", "content": titles(1, 9)} for g in ("70", "71")]})
        if "/groupID/71/" in url and "/page/0" in url:
            return route.fulfill(json=titles(20, 32))
        route.fulfill(json=[])

    page.route(re.compile(r"^https://"), respond)
    page.add_init_script("localStorage.setItem('cinemakom.prefs', JSON.stringify({lang: 'en'}))")
    for group, count in [("70", 8), ("71", 12)]:
        page.goto(base + "group/" + group)
        expect(page.locator(".grid .card")).to_have_count(count)
        expect(page.get_by_text("Nothing here yet")).to_have_count(0)
    page.close()


def check_review(browser, base):
    """What a review of the first version found."""
    bad = []

    def expected(name, ok, detail=""):
        if not ok:
            bad.append(f"{name} {detail}".strip())

    # A press on a control closes the menu and does nothing else.
    w = Watch(browser, base, has_touch=True)
    page = w.page
    w.seek(3)
    bar = page.locator(".seekbar").bounding_box()
    x, y = bar["x"] + bar["width"] / 2, bar["y"] + bar["height"] / 2
    for name, press in [("click", page.mouse.click), ("tap", page.touchscreen.tap)]:
        w.open_panel()
        press(x, y)
        page.wait_for_timeout(300)
        expected(f"{name} on the seek bar closes the menu only", page.locator(".sub-panel").count() == 0 and abs(w.at - 3) < 0.1, w.at)
        w.seek(3)
    # A finger that scrolls the menu from a Sync button leaves it alone.
    w.open_panel()
    page.evaluate("() => { const b = document.querySelectorAll('[data-row=sync] button')[1];"
                  " for (const n of ['pointerdown', 'pointercancel']) b.dispatchEvent(new PointerEvent(n, { pointerType: 'touch', bubbles: true })); }")
    page.wait_for_timeout(600)
    expected("scrolling from a Sync button", w.row("sync").locator("output").inner_text() == "0.0 s")
    # The old episode's button, while the next one loads.
    w.row("sync").locator("button").nth(1).click()
    page.keyboard.press("Escape")
    held = []
    page.route(re.compile(r"/allVideoInfo/id/2"), lambda route: held.append(route))
    page.evaluate("() => document.querySelector('.player').focus()")
    page.keyboard.press("n")
    page.wait_for_timeout(300)
    page.evaluate("() => { const b = document.querySelector('.sub-button'); if (b) b.click(); }")
    expected("the button between episodes", not w.errors, w.errors)
    # The next episode lacks the language: no delay left over from the last one.
    w.tracks = ("en",)
    w.respond(held.pop())
    w.playing()
    w.open_panel()
    expected("a delay left from the last episode", w.row("sync").locator("output").inner_text() == "0.0 s")
    w.context.close()

    # A skip is not watching: a finished episode stays finished.
    done = {"1": {"title": {"id": "1", "titleId": "1", "en": "Series"}, "s": 1, "e": 1, "pos": 40, "dur": 40, "at": 1, "done": True, "next": None}}
    w = Watch(browser, base, prefs={"skipIntros": "on"}, intros=[(0, 32)], progress=done)
    w.page.wait_for_timeout(700)
    w.page.evaluate("() => document.querySelector('video').pause()")
    w.page.wait_for_timeout(200)
    row = w.page.evaluate("() => JSON.parse(localStorage.getItem('cinemakom.progress'))['1']")
    expected("a finished episode stays finished", row["pos"] == 40, row["pos"])
    w.done()

    # Two quick seeks, the second back into the intro.
    w = Watch(browser, base, prefs={"skipIntros": "on"}, intros=[(10, 18)])
    w.seek(2)
    w.page.evaluate("() => { const v = document.querySelector('video'); v.currentTime = 35; setTimeout(() => { v.currentTime = 12; v.play(); }); }")
    w.page.wait_for_timeout(1200)
    expected("two quick seeks", 12 < w.at < 15, w.at)
    w.done()

    # A line with a speaker and a style inside is still one box.
    w = Watch(browser, base, prefs={"subtitleBackground": "box"}, srt="1\n00:00:00,000 --> 00:00:30,000\n<v Bob>Hello <c.x>big</c> world\n")
    w.seek(3)
    boxes = w.page.evaluate("() => [...document.querySelectorAll('.cues *')].filter(e => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)').length")
    expected("one box", boxes == 1, boxes)
    w.done()
    assert not bad, "; ".join(bad)


def check_long_lines(browser, base):
    """Lines that wrap to three or more stay clear of Play, the seek bar and an offer."""
    srt = ("1\n00:00:00,000 --> 00:00:04,000\nShort\n\n2\n00:00:04,000 --> 00:00:34,000\n"
           "A line that is much too long to fit across a phone held upright\nand the second one is just as long as that, or longer\n")
    bad = []
    for size in [(393, 852), (320, 568), (852, 393)]:
        for background in ["outline", "box"]:
            w = Watch(browser, base, size=size, srt=srt, prefs={"subtitlePosition": "high", "subtitleBackground": background, "subtitleSize": "large"})
            w.seek(3.5)
            for at in [6, 32]:  # the line changes while the controls show; then with Next episode
                w.seek(at)
                expect(w.page.locator(".cues p")).to_contain_text("much too long")
                hit = w.page.evaluate("""() => {
                  const r = s => document.querySelector(s) && document.querySelector(s).getBoundingClientRect(), a = r('.cues p > span');
                  return ['.big', '.player-bottom', '.offer .btn'].filter(s => { const b = r(s);
                    return b && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1; });
                }""")
                if hit:
                    bad.append((size, background, at, hit))
            w.done()
    assert not bad, bad


SHADOW = "rgb(0, 0, 0) 0px 0px 3px, rgb(0, 0, 0) 0px 1px 3px, rgb(0, 0, 0) 0px 0px 6px"
LOOK = {(393, 852): ["27.264px", "rgb(255, 255, 255)", SHADOW, 43], (1280, 720): ["40.96px", "rgb(255, 255, 255)", SHADOW, 36]}


def check_default_look(browser, base):
    """Someone who never opens the new options sees the subtitles of before them."""
    for size in LOOK:
        w = Watch(browser, base, size=size)
        w.seek(3, pause=False)
        expect(w.page.locator(".player")).to_have_class(re.compile(r"\bidle\b"))
        look = w.page.evaluate("() => { const e = document.querySelector('.cues'), s = getComputedStyle(e);"
                               " return [s.fontSize, s.color, s.textShadow, Math.round(innerHeight - e.getBoundingClientRect().bottom)]; }")
        assert look == LOOK[size], (size, look)
        w.done()


CHECKS = [
    ("pages", lambda b, base: check(b.new_page(), base)),
    # A home-indicator iPhone, its landscape, a small Android phone in Arabic, an iPad.
    ("touch iphone", lambda b, base: check_touch(b, base, 393, 852, "en", (59, 0, 34, 0))),
    ("touch landscape", lambda b, base: check_touch(b, base, 852, 393, "ar", (0, 59, 21, 59))),
    ("touch small", lambda b, base: check_touch(b, base, 320, 568, "ar", (0, 0, 0, 0))),
    ("touch ipad", lambda b, base: check_touch(b, base, 820, 1180, "en", (24, 0, 20, 0))),
    ("volume and full screen", lambda b, base: check_volume_and_full_screen(b, base, iphone=False)),
    ("volume and full screen with an iPhone's limits", lambda b, base: check_volume_and_full_screen(b, base, iphone=True)),
    ("settings", check_settings),
    ("panel", check_panel),
    ("remote", check_remote),
    ("sync", check_sync),
    ("fit and skips", check_fit_and_skips),
    ("intros", check_intros),
    ("notes", check_notes),
    ("see all", check_see_all),
    ("default look", check_default_look),
    ("review", check_review),
    ("long lines", check_long_lines),
]

if __name__ == "__main__":
    only = sys.argv[1] if len(sys.argv) > 1 else ""
    failed = 0
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--autoplay-policy=no-user-gesture-required"])
        for name, run in CHECKS:
            if only not in name:
                continue
            try:
                run(browser, f"http://127.0.0.1:{server.server_port}/")
                print("ok   " + name, flush=True)
            except Exception as error:  # the other checks still run
                failed += 1
                print(f"FAIL {name}: {type(error).__name__} {error}", flush=True)
        browser.close()
        server.shutdown()
    sys.exit(1 if failed else 0)
