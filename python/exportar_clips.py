"""Clips cortos de las letras y de las palabras y frases para la tarjeta de Práctica de la versión web (Vercel, iPhone incluido).

La versión web no puede servir los videos originales (pesan decenas de MB y son de terceros), así que de cada tramo se
corta un MP4 chico: H.264 perfil Main, sin audio, 320 x 320 recortado alrededor de la persona (sin el rótulo), 24 FPS y
faststart (empieza a reproducir sin bajarlo entero). Letras (datos/demostraciones.json): pagina_dinamica/video/<letra>.mp4
(la Ñ es enie.mp4). Palabras, frases y números (los `gestos` de web/datos/config.json, con el corte que usa
ui_panel.demostraciones): pagina_dinamica/video/frases/<nombre>.mp4, de a lo más MAX_S segundos. Todos van en clips.json
y se anotan en web/datos/config.json como `demos` (exportar_web.py los conserva con demos_web()). La interfaz usa el
esqueleto animado de la seña que no tenga clip.

Necesita ffmpeg y ffprobe en el PATH (solo para correr esto; el servidor y el navegador no los usan):
    .\\venv\\Scripts\\python.exe python\\exportar_clips.py
"""
import json
import shutil
import subprocess
import sys
import unicodedata
from urllib.parse import unquote

from ui_panel import DEMOS, demostraciones
from video_extractor import RAIZ, ruta_video

SALIDA = RAIZ / "pagina_dinamica" / "video"
VIDEOS = RAIZ / "datos" / "videos"
CONFIG_WEB = RAIZ / "web" / "datos" / "config.json"
RUTA_WEB = "/pagina_dinamica/video"
# Recorte del fotograma de 1280 x 720 del video Alfabeto: ancho, alto, x, y. Deja la cara y la mano (también las de
# J, K, Z, que se mueven) y deja fuera la letra grande que el video dibuja a la derecha de la persona
RECORTE = (600, 600, 30, 60)
LADO, FPS, CRF = 320, 24, 26            # medido: ~30-50 KB por clip de 3 s
CRF_FRASES = 31                         # medido: 14.4 MB con 26 en las 164 palabras y frases; con 31 se lee igual en 320 px
MAX_S = 12                              # tope de un clip de frase: los tramos de 20 s traen explicaciones; la seña va al principio
# Recorte (ancho, alto, x, y) por video de las frases, según un fragmento del nombre en minúsculas (el primero que coincida):
# deja la cara y las manos de quien seña y deja fuera los rótulos, los dibujos y las marcas de agua
RECORTES_FRASES = [
    ("alfabeto", RECORTE),
    ("números", (360, 360, 110, 0)),
    ("verbos", (300, 300, 200, 50)),
    ("25 señas", (510, 510, 400, 10)),
    ("días de la semana", (560, 560, 400, 20)),
    ("groserías", (600, 600, 130, 120)),
    ("25 palabras", (680, 680, 300, 40)),
    ("tutorial dilo", (500, 500, 610, 20)),
    ("#lsm", (620, 620, 230, 20)),                  # antes que el otro video de frutas: el nombre es casi igual
    ("frutas en lengua", (600, 600, 300, 20)),
    ("saludos", (620, 620, 370, 100)),
]


def nombre_archivo(clave):
    return "enie.mp4" if clave == "Ñ" else f"{clave.lower()}.mp4"


def duracion(ruta):
    salida = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(ruta)],
                            capture_output=True, text=True, check=True).stdout
    return round(float(salida), 2)


def nombre_frase(clave):
    """Nombre de archivo ASCII de una palabra o frase (año -> anyo, para que no choque con ano)."""
    t = unicodedata.normalize("NFKD", clave.lower().replace("ñ", "ny"))
    return "".join(c if c.isalnum() and c.isascii() else "_" for c in t if not unicodedata.combining(c)) + ".mp4"


def recorte_de(video):
    for fragmento, recorte in RECORTES_FRASES:
        if fragmento in video.lower():
            return recorte
    sys.exit(f"Sin recorte para el video {video}: agrégalo a RECORTES_FRASES.")


def cortar(video, inicio, fin, destino, recorte=RECORTE, crf=CRF):
    w, h, x, y = recorte
    filtro = f"crop={w}:{h}:{x}:{y},scale={LADO}:{LADO}:flags=lanczos,fps={FPS}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{inicio:.2f}", "-t", f"{fin - inicio:.2f}", "-i", str(video),
                    "-an", "-vf", filtro, "-c:v", "libx264", "-profile:v", "main", "-pix_fmt", "yuv420p", "-crf", str(crf),
                    "-preset", "slow", "-movflags", "+faststart", str(destino)], check=True)


def demos_web():
    """{letra: {url, inicio, fin, cuadrado}} de los clips que existen, para config.json (misma forma que ui_panel.demostraciones)."""
    try:
        clips = json.loads((SALIDA / "clips.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {c: {"url": f"{RUTA_WEB}/{d['archivo']}", "inicio": 0, "fin": d["fin"], "cuadrado": True}
            for c, d in clips.items() if (SALIDA / d["archivo"]).is_file()}


def clips_frases(clips):
    """Corta los gestos de config.json (palabras, frases, números) con el tramo que da ui_panel.demostraciones."""
    gestos = json.loads(CONFIG_WEB.read_text(encoding="utf-8")).get("gestos", [])
    demos, videos = demostraciones()
    (SALIDA / "frases").mkdir(exist_ok=True)
    usados = {}
    for clave in gestos:
        d = demos.get(clave)
        if d is None:
            print(f"{clave}: sin tramo en los videos, se queda con la pose")
            continue
        nombre = unquote(d["url"].split("/videos/", 1)[1])
        archivo = f"frases/{nombre_frase(clave)}"
        if usados.setdefault(archivo, clave) != clave:
            sys.exit(f"{clave} y {usados[archivo]} dan el mismo archivo {archivo}.")
        fin = min(d["fin"], d["inicio"] + MAX_S)
        destino = SALIDA / archivo
        cortar(videos[nombre], d["inicio"], fin, destino, recorte_de(nombre), CRF_FRASES)
        clips[clave] = {"archivo": archivo, "fin": duracion(destino)}
        print(f"{clave:>26}  {d['inicio']:6.1f}-{fin:6.1f} s  ->  {archivo}  {destino.stat().st_size / 1024:5.0f} KB")


def main():
    if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
        sys.exit("Falta ffmpeg/ffprobe en el PATH (winget install Gyan.FFmpeg).")
    letras = json.loads(DEMOS.read_text(encoding="utf-8"))["letras"]
    video = ruta_video(VIDEOS, letras["video"])
    if not video.is_file():
        sys.exit(f"Falta el video {letras['video']} en datos/videos/.")
    SALIDA.mkdir(parents=True, exist_ok=True)
    clips = {}
    for clave, (inicio, fin) in letras["tramos"].items():
        destino = SALIDA / nombre_archivo(clave)
        cortar(video, inicio, fin, destino)
        clips[clave] = {"archivo": destino.name, "fin": duracion(destino)}
        print(f"{clave:>2}  {inicio:5.1f}-{fin:5.1f} s  ->  {destino.name}  {destino.stat().st_size / 1024:5.0f} KB  {clips[clave]['fin']} s")
    clips_frases(clips)
    (SALIDA / "clips.json").write_text(json.dumps(clips, ensure_ascii=False, indent=1), encoding="utf-8")
    cfg = json.loads(CONFIG_WEB.read_text(encoding="utf-8"))
    cfg["demos"] = demos_web()
    CONFIG_WEB.write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    total = sum(p.stat().st_size for p in SALIDA.rglob("*.mp4"))
    print(f"{len(clips)} clips, {total / 1e6:.2f} MB en total -> {SALIDA}")


if __name__ == "__main__":
    main()
