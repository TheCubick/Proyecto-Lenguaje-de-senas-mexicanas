"""Sirve la carpeta del proyecto como la sirve Vercel (pagina_dinamica/ + web/), sin caché: cada recarga del celular trae el
motor recién editado. Solo 127.0.0.1; el Android llega por `adb reverse` (localhost es contexto seguro: hay cámara).

Uso (desde la raíz):  .\\venv\\Scripts\\python.exe web\\pruebas\\servir.py [puerto]   (o web\\pruebas\\android.ps1)
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]


class SinCache(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript",
                      ".task": "application/octet-stream", ".bin": "application/octet-stream", ".webp": "image/webp"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    puerto = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    servidor = ThreadingHTTPServer(("127.0.0.1", puerto), partial(SinCache, directory=str(RAIZ)))
    print(f"Sirviendo {RAIZ} en http://localhost:{puerto}/pagina_dinamica/index.html?motor=navegador (Ctrl+C para salir)")
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
