"""Local server: serves the viewer and saves each drone photo tile the first time it is seen."""
import re
import sys
import webbrowser
import urllib.error
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).parent
CACHE = HERE / "tiles"
LAYERS = {
    "jiso": "6ab3f4926ac378d4fd48ca93/0/6ab3f4926ac378d4fd48ca94",
    "kanv": "6ab2355ff8028de22430be88/0/6ab2355ff8028de22430be89",
}
TILE = re.compile(r"^/tiles/(jiso|kanv)/(\d{2})/(\d+)/(\d+)$")


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        m = TILE.match(self.path)
        if not m:
            return super().do_GET()
        layer, z, x, y = m.groups()
        file = CACHE / layer / z / x / f"{y}.img"
        if not file.exists():
            url = f"https://tiles.openaerialmap.org/{LAYERS[layer]}/{z}/{x}/{y}.png"
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "map-viewer"})
                data = urllib.request.urlopen(req, timeout=120).read()
            except urllib.error.HTTPError as e:
                return self.send_error(e.code)
            except OSError:
                return self.send_error(502)
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(data)
        data = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "image/png" if data[:4] == b"\x89PNG" else "image/jpeg")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "max-age=86400")
        self.end_headers()
        self.wfile.write(data)

    def end_headers(self):
        if not self.path.startswith("/tiles/"):
            self.send_header("Cache-Control", "no-cache")  # always show the latest version of the game
        super().end_headers()

    def log_message(self, *args):
        pass


URL = "http://localhost:8765"


class Server(ThreadingHTTPServer):
    # on Windows, reuse would let a second copy share the port without complaint
    allow_reuse_address = False


try:
    server = Server(("127.0.0.1", 8765), partial(Handler, directory=str(HERE)))
except OSError:
    server = None
    print("The map is already running at", URL)
else:
    print("Open", URL, "(press Ctrl+C to stop)")
for arg in sys.argv[1:]:
    if arg.split("=")[0] == "--open":
        webbrowser.open(URL + "/" + (arg.partition("=")[2] or "game.html"))
if server:
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
