"""Exporta lo que necesita la versión web (motor en el navegador, web/motor/) a web/datos/:

- plantillas.bin: descriptor de cada muestra de dataset/ (el mismo de gestos.descriptor), little-endian, en tres
  bloques: presencia (N x 30 x 2, uint8 0/1), forma (N x 30 x 2 x 63, int16) y trayectoria (N x 30 x 2 x 2, int16);
  int16 x escala = valor, con error máximo escala/2 (~1e-4 sobre valores de hasta 9; el DTW cambia < 1e-3, lo que
  tolera paridad.mjs). 2.0 MB en vez de los 4.1 MB de float32; float16 (error 2e-3) rozaba esa tolerancia.
- plantillas.json: etiqueta de cada plantilla (en el orden del .bin), las medidas, las escalas del int16 y `version`
  (la hora de la exportación): el navegador pide `plantillas.bin?v=<version>` y pagina_dinamica/sw.js lo guarda sin caducar.
- config.json: lo que server.py manda al conectar (ui_panel.config_web); las demostraciones son los clips chicos de
  pagina_dinamica/video/ (exportar_clips.py), no los videos originales.
- hand_landmarker_lite.task: modelo ligero de manos para el móvil (web/motor/motor.js). Un .task es un zip sin
  comprimir con hand_detector.tflite + hand_landmarks_detector.tflite; el oficial de Google (solo hay completo) es
  palm_detection_full + hand_landmark_full del MediaPipe de Python, idénticos salvo las fechas del zip interno. Este
  lleva hand_landmark_lite; el detector sigue completo porque palm_detection_lite no trae la metadata de
  normalización que exige MediaPipe Tasks.
- poses.json: la pose de cada letra para la tarjeta de Práctica (exportar_poses): es el respaldo de la letra que no tenga
  clip en pagina_dinamica/video/.

Correr después de cambiar el dataset:  .\\venv\\Scripts\\python.exe python\\exportar_web.py   (--poses: solo las poses)
"""
import json
import sys
import time
import zipfile
from pathlib import Path

import cv2
import mediapipe
import numpy as np
from mediapipe.python.solutions import hands as mp_hands   # = mediapipe.solutions.hands (ruta real, para Pylance)

from classifier_hands import MAX_MANOS, MODELO_MANOS, detectar_manos, dist, escala_mano
from exportar_clips import demos_web
from gestos import descriptor
from ui_panel import DEMOS, config_web
from video_extractor import RAIZ, VENTANA, VIDEOS, cargar_dataset, ruta_video

DESTINO = RAIZ / "web" / "datos"
VALORES = VENTANA * 2 + VENTANA * 2 * 63 + VENTANA * 2 * 2          # 3960 por plantilla
MODULOS = Path(mediapipe.__file__).parent / "modules"
POSES = "poses.json"
FPS_POSES = 15                 # cuadros por segundo de las letras con movimiento (las estáticas llevan uno)
PUNTAS = (4, 8, 12, 16, 20)


def _normalizar_pose(cuadros):
    """(k, 21, 2) en píxeles -> cuadro de 0 a 1 con el aspecto de la mano (el mismo para todo el trazo)."""
    p = np.asarray(cuadros, dtype=float)
    mn, mx = p.reshape(-1, 2).min(axis=0), p.reshape(-1, 2).max(axis=0)
    lado = float((mx - mn).max()) * 1.08 or 1.0
    return (p - (mn + mx) / 2) / lado + 0.5


def exportar_poses(destino=DESTINO, forzar=False):
    """Pose de cada letra para la tarjeta de referencia de la versión web, que no publica los videos de terceros
    (solo 21 puntos por cuadro). Mismo pipeline que en vivo (espejo + MediaPipe Hands, MODELO_MANOS) sobre los
    tramos de datos/demostraciones.json. La mano que seña es la etiqueta Izq/Der más frecuente del tramo y se sigue
    por continuidad: "la más grande" saltaba a la otra mano en Ñ y Z; un salto de más de un tamaño de mano entre dos
    cuadros (66 ms) no cuenta. Letra estática: el fotograma más típico del 60 % central del tramo (medoide de la
    forma relativa a la muñeca / tamaño de la mano). Con movimiento
    (guía): el tramo entero a FPS_POSES y "punto" = la yema que más recorre (la del trazo). Necesita el video; si
    poses.json es más nuevo que el video y que demostraciones.json, no hace nada (forzar: siempre)."""
    ruta = destino / POSES
    letras = json.loads(DEMOS.read_text(encoding="utf-8"))["letras"]
    video = ruta_video(VIDEOS, letras["video"])
    if not video.is_file():
        print(f"poses: falta el video {letras['video']}; {ruta.name} se queda como está")
        return
    if not forzar and ruta.exists() and ruta.stat().st_mtime > max(DEMOS.stat().st_mtime, video.stat().st_mtime):
        print(f"poses: {ruta.name} al día")
        return
    con_mov = {g["clave"] for g in config_web()["guia"] if g["mov"]}
    cap = cv2.VideoCapture(str(video))
    poses = {}
    for clave, (a, b) in letras["tramos"].items():
        vistas = []                                      # por fotograma: [(lado_mp, 21 x 2 px)]
        with mp_hands.Hands(static_image_mode=False, max_num_hands=MAX_MANOS,
                                             model_complexity=MODELO_MANOS, min_detection_confidence=0.7,
                                             min_tracking_confidence=0.6) as hands:
            cap.set(cv2.CAP_PROP_POS_MSEC, a * 1000)
            t_sig = a
            while cap.grab():
                t = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000
                if t > b:
                    break
                if t + 1e-3 < t_sig:
                    continue
                t_sig += 1 / FPS_POSES
                f = cv2.flip(cap.retrieve()[1], 1)       # espejo, como en vivo: la mano como se ve en tu cámara
                alto, ancho = f.shape[:2]
                dets = detectar_manos(hands, cv2.cvtColor(f, cv2.COLOR_BGR2RGB), ancho, alto)
                vistas.append([(d.lado_mp, d.img[:, :2]) for d in dets])
        etiquetas = [lado for v in vistas for lado, _ in v]
        lado = max(set(etiquetas), key=etiquetas.count) if etiquetas else None
        propias = [[p for l, p in v if l == lado] for v in vistas]
        elegidos = {}
        candidatas = [(i, p) for i, v in enumerate(propias) for p in v]
        if candidatas:                                   # ancla: la más cercana al centro de las muñecas del tramo
            centro = np.median([p[0] for _, p in candidatas], axis=0)
            i0, p0 = min(candidatas, key=lambda ip: dist(ip[1][0], centro))
            elegidos[i0] = p0
            for paso in (1, -1):                         # de ahí hacia adelante y hacia atrás, por continuidad
                ip, previa = i0, p0
                for i in range(i0 + paso, len(propias) if paso > 0 else -1, paso):
                    if not propias[i]:
                        continue
                    c = min(propias[i], key=lambda p: dist(p[0], previa[0]))
                    if dist(c[0], previa[0]) <= escala_mano(previa) * abs(i - ip):   # si no: salto, no cuenta
                        elegidos[i], ip, previa = c, i, c
        cuadros = [elegidos[i] for i in sorted(elegidos)]
        if len(cuadros) < 2:
            print(f"poses: {clave} sin mano en el tramo {a}-{b} s")
            continue
        if clave in con_mov:
            sel = cuadros
            recorrido = [sum(dist(p[i], q[i]) for p, q in zip(sel, sel[1:])) for i in PUNTAS]
            punto = PUNTAS[int(np.argmax(recorrido))]
        else:
            medio = cuadros[len(cuadros) // 5: max(len(cuadros) * 4 // 5, len(cuadros) // 5 + 1)]
            formas = [(c - c[0]) / escala_mano(c) for c in medio]
            sel = [medio[min(range(len(formas)), key=lambda i: sum(np.abs(formas[i] - f).sum() for f in formas))]]
            punto = 8
        poses[clave] = {"fps": FPS_POSES, "punto": punto,
                        "cuadros": [[round(float(v), 3) for v in c.ravel()] for c in _normalizar_pose(sel)]}
    cap.release()
    ruta.write_text(json.dumps(poses, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"poses de {len(poses)} letras ({sum(len(p['cuadros']) > 1 for p in poses.values())} con movimiento) -> "
          f"{ruta} ({ruta.stat().st_size / 1e3:.0f} KB)")


def _cuantizar(x):
    """float -> (int16 LE, escala) con x ~ int16 * escala; el mayor valor absoluto usa los 32767 pasos."""
    escala = float(np.abs(x).max()) / 32767 or 1.0
    return np.round(x / escala).astype("<i2"), escala


def exportar_modelo_ligero(destino=DESTINO):
    ruta = destino / "hand_landmarker_lite.task"
    with zipfile.ZipFile(ruta, "w", zipfile.ZIP_STORED) as z:
        z.write(MODULOS / "palm_detection" / "palm_detection_full.tflite", "hand_detector.tflite")
        z.write(MODULOS / "hand_landmark" / "hand_landmark_lite.tflite", "hand_landmarks_detector.tflite")
    print(f"modelo ligero de manos -> {ruta} ({ruta.stat().st_size / 1e6:.1f} MB)")


def exportar(destino=DESTINO):
    destino.mkdir(parents=True, exist_ok=True)
    X, y = cargar_dataset()
    filas = []
    for m in X:
        presencia, forma, trayectoria = descriptor(m)
        filas.append(np.concatenate([presencia.astype(np.float32).ravel(), forma.astype(np.float32).ravel(),
                                     trayectoria.astype(np.float32).ravel()]))
    banco = np.stack(filas) if filas else np.zeros((0, VALORES), "<f4")
    assert banco.shape[1] == VALORES
    n_pres, n_forma = VENTANA * 2, VENTANA * 2 * 63
    pres, forma, tray = banco[:, :n_pres], banco[:, n_pres:n_pres + n_forma], banco[:, n_pres + n_forma:]
    q_forma, escala_forma = _cuantizar(forma)
    q_tray, escala_tray = _cuantizar(tray)
    (destino / "plantillas.bin").write_bytes(pres.astype("u1").tobytes() + q_forma.tobytes() + q_tray.tobytes())
    meta = {"formato": "N x presencia(30x2) uint8, N x forma(30x2x63) int16, N x trayectoria(30x2x2) int16, LE; "
                       "valor = int16 x escala", "ventana": VENTANA, "valores": VALORES,
            "escala_forma": escala_forma, "escala_tray": escala_tray, "version": time.strftime("%Y%m%d%H%M%S"),
            "etiquetas": [str(e) for e in y]}
    (destino / "plantillas.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    cfg = config_web()
    cfg["demos"] = demos_web()                   # clips de pagina_dinamica/video/ (python/exportar_clips.py); sin ellos, {}
    (destino / "config.json").write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    print(f"{len(banco)} plantillas ({len(set(y.tolist()))} etiquetas) -> {destino} "
          f"({(destino / 'plantillas.bin').stat().st_size / 1e6:.1f} MB)")
    exportar_modelo_ligero(destino)
    exportar_poses(destino)


if __name__ == "__main__":
    if "--poses" in sys.argv:
        exportar_poses(forzar=True)
    else:
        exportar(Path(DESTINO))
