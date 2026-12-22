"""Local server that answers like Cloudflare Pages: the app's pages listed in
_redirects get index.html, files are served as they are, and any other address
gets 404.html with status 404."""
import io
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
APP_PAGES = [line.split()[0] for line in (ROOT / "_redirects").read_text().splitlines()
             if line.strip() and not line.startswith("#")]


def app_page(path):
    return any(path == rule or (rule.endswith("*") and path.startswith(rule[:-1])) for rule in APP_PAGES)


class SiteHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_head(self):
        path = urlsplit(self.path).path
        if path == "/" or (ROOT / unquote(path).lstrip("/")).is_file():
            return super().send_head()
        if app_page(path):
            self.path = "/index.html"
            return super().send_head()
        body = (ROOT / "404.html").read_bytes()
        self.send_response(404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        return io.BytesIO(body)


if __name__ == "__main__":
    ThreadingHTTPServer(("", 8080), SiteHandler).serve_forever()
