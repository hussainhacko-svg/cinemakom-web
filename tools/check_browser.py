"""Offline browser regression checks. Run with python tools/check_browser.py."""
import re
from http.server import ThreadingHTTPServer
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


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(channel="chrome", headless=True)
        try:
            check(browser.new_page(), f"http://127.0.0.1:{server.server_port}/")
        finally:
            browser.close()
            server.shutdown()
