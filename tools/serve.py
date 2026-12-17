"""Local server with the same navigation fallback as Cloudflare Pages."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class SiteHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(Path(__file__).resolve().parents[1]), **kwargs)

    def send_head(self):
        if "text/html" in self.headers.get("Accept", ""):
            self.path = "/index.html"
        return super().send_head()


if __name__ == "__main__":
    ThreadingHTTPServer(("", 8080), SiteHandler).serve_forever()
