#!/usr/bin/env python3
"""Servidor estático local sin caché para Camera Wall.

Uso:
    python3 tools/serve.py [puerto] [--host 127.0.0.1]

Sirve la raíz del repositorio y añade `Cache-Control: no-store` a todo. Así el
navegador no puede mezclar un `main.js` nuevo con un `regions.js` viejo.

`data/cameras.json` pesa más de un megabyte y el navegador lo baja en cada
recarga (no-store), así que los tipos comprimibles se envían con gzip cuando el
cliente lo acepta. `no-store` sigue siendo la regla: gzip ahorra bytes, no
guarda nada en caché. Las imágenes y los GIF ya vienen comprimidos y no se
tocan.
"""

from __future__ import annotations

import argparse
import gzip
import io
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

COMPRESSIBLE = (
    "text/",
    "application/json",
    "application/javascript",
    "application/xml",
    "application/manifest+json",
    "image/svg+xml",
)

# path -> (mtime_ns, size, compressed bytes); recompressing cameras.json on
# every reload would cost more CPU than it saves bytes.
_GZIP_CACHE: dict[str, tuple[int, int, bytes]] = {}


def _compressible(content_type: str) -> bool:
    return content_type.startswith(COMPRESSIBLE)


def _accepts_gzip(header: str) -> bool:
    for part in header.split(","):
        encoding, _, params = part.strip().partition(";")
        if encoding.strip().lower() in ("gzip", "*"):
            if "q=0" in params.replace(" ", ""):
                continue
            return True
    return False


class NoCacheHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_head(self):
        # Ignora revalidaciones condicionales: siempre devuelve el archivo
        # actual con 200, nunca un 304 que deje al navegador con un módulo
        # viejo en memoria.
        for header in ("If-Modified-Since", "If-None-Match", "If-Range"):
            if header in self.headers:
                del self.headers[header]

        path = self.translate_path(self.path)
        if os.path.isdir(path):
            return super().send_head()

        content_type = self.guess_type(path)
        if not _compressible(content_type):
            return super().send_head()

        try:
            stat = os.stat(path)
            with open(path, "rb") as handle:
                body = handle.read()
        except OSError:
            return super().send_head()

        encoded = None
        if _accepts_gzip(self.headers.get("Accept-Encoding", "")):
            cached = _GZIP_CACHE.get(path)
            if cached and cached[0] == stat.st_mtime_ns and cached[1] == stat.st_size:
                encoded = cached[2]
            else:
                encoded = gzip.compress(body, 6)
                _GZIP_CACHE[path] = (stat.st_mtime_ns, stat.st_size, encoded)

        payload = encoded if encoded is not None else body
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        if encoded is not None:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        return io.BytesIO(payload)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", nargs="?", type=int, default=8090)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), NoCacheHandler)
    print(f"Camera Wall en http://{args.host}:{args.port}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
