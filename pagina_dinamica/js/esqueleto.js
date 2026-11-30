// Esqueleto de las manos en el <canvas> encima del video: encuadre, estela del trazo, huesos y articulaciones.
import { $ } from "./util.js";
import { S } from "./estado.js";
import { LADOS, MOVIL, PUNTAS } from "./constantes.js";

let esqueleto, pincel;
const XY = new Float32Array(42);                     // 21 puntos de una mano en píxeles del lienzo (sin arrays por cuadro)

// Encuadre: coordenadas normalizadas de la imagen ESPEJADA (las de MediaPipe) -> fracción de la capa, que es el
// fotograma SIN espejar (fx = ax + bx·x, bx < 0) recortado como el object-fit: cover del video (en el móvil el visor
// tiene alto fijo). El canvas y el video están dentro de .capa-camara y el CSS espeja la capa ENTERA o nada: video y
// esqueleto llevan siempre la misma transformación. En escritorio el visor tiene la proporción del fotograma
export const encuadre = { ax: 1, bx: -1, ay: 0, by: 1 };

export function iniciarEsqueleto() {
  esqueleto = $("esqueleto");
  pincel = esqueleto.getContext("2d");
  new ResizeObserver(ajustarLienzo).observe($("lienzo"));
}

// Solo con el ResizeObserver (nunca por fotograma). Móvil: densidad topada a 1.5 (un lienzo 3x cuesta 4x pintarlo)
function ajustarLienzo() {
  const r = esqueleto.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, MOVIL ? 1.5 : Infinity);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (esqueleto.width !== w || esqueleto.height !== h) {
    esqueleto.width = w;
    esqueleto.height = h;
    S.dibujado = null;
  }
}

export function limpiarEsqueleto() {
  pincel.clearRect(0, 0, esqueleto.width, esqueleto.height);
  S.dibujado = null;
}

// Profundidad relativa a la muñeca (negativa = más cerca de la cámara) -> tamaño de las articulaciones
function factorProfundidad(z) {
  return Math.min(1.5, Math.max(0.75, 1 - z * 3));
}

export function calcularEncuadre(tamano) {
  const W = esqueleto.width, H = esqueleto.height, [iw, ih] = tamano;
  const s = Math.max(W / iw, H / ih), bx = (iw * s) / W, by = (ih * s) / H;
  encuadre.bx = -bx;                                 // sin espejar: 1 - x
  encuadre.ax = (1 + bx) / 2;
  encuadre.by = by;
  encuadre.ay = (1 - by) / 2;
}
// x de la capa -> x en pantalla, para lo que va fuera de la capa (etiquetas de cada mano: texto legible)
export function enPantalla(x) {
  return $("lienzo").classList.contains("trasera") ? x : 1 - x;
}

export function dibujarEsqueleto(e) {
  const W = esqueleto.width, H = esqueleto.height;
  const k = Math.max(1, W / 640);                    // grosores proporcionales al tamaño en pantalla
  calcularEncuadre(e.tamano);
  const { ax, bx, ay, by } = encuadre;
  const colores = S.coloresMano;
  pincel.clearRect(0, 0, W, H);
  pincel.lineCap = "round";
  pincel.lineJoin = "round";
  for (const l of LADOS) {
    const m = e.manos[l];
    if (!m.puntos) continue;
    const color = m.estado === "registrada" ? colores.exito : colores[l];
    for (let i = 0; i < 21; i++) {
      XY[2 * i] = (ax + bx * m.puntos[i][0]) * W;
      XY[2 * i + 1] = (ay + by * m.puntos[i][1]) * H;
    }

    // Estela del trazo (J, Z, ?, vaivenes): tenue y fina al inicio, intensa al final
    if (m.estela && m.estela.length > 1) {
      pincel.strokeStyle = color;
      for (let i = 1; i < m.estela.length; i++) {
        const f = i / m.estela.length, p = m.estela[i - 1], q = m.estela[i];
        pincel.globalAlpha = 0.12 + 0.68 * f;
        pincel.lineWidth = (1 + 3 * f) * k;
        pincel.beginPath();
        pincel.moveTo((ax + bx * p[0]) * W, (ay + by * p[1]) * H);
        pincel.lineTo((ax + bx * q[0]) * W, (ay + by * q[1]) * H);
        pincel.stroke();
      }
      pincel.globalAlpha = 1;
    }

    // Huesos: trazo claro translúcido con un halo del color de la mano (sin halo en el móvil: shadowBlur es lo más
    // caro de pintar en GPUs de gama baja)
    pincel.save();
    if (!MOVIL) {
      pincel.shadowColor = color;
      pincel.shadowBlur = 10 * k;
    }
    pincel.strokeStyle = "rgba(238, 242, 250, 0.72)";
    pincel.lineWidth = 2.2 * k;
    pincel.beginPath();
    for (let j = 0; j < S.conexiones.length; j++) {
      const a = S.conexiones[j][0], b = S.conexiones[j][1];
      pincel.moveTo(XY[2 * a], XY[2 * a + 1]);
      pincel.lineTo(XY[2 * b], XY[2 * b + 1]);
    }
    pincel.stroke();
    pincel.restore();

    // Articulaciones: puntos del color de la mano; las yemas, más grandes y con un aro
    pincel.fillStyle = color;
    pincel.strokeStyle = color;
    for (let i = 0; i < 21; i++) {
      const x = XY[2 * i], y = XY[2 * i + 1], z = m.puntos[i][2];
      const r = (PUNTAS.has(i) ? 4.2 : 2.8) * k * factorProfundidad(z);
      pincel.beginPath();
      pincel.arc(x, y, r, 0, Math.PI * 2);
      pincel.fill();
      if (PUNTAS.has(i)) {
        pincel.globalAlpha = 0.45;
        pincel.lineWidth = 1.2 * k;
        pincel.beginPath();
        pincel.arc(x, y, r + 3.2 * k, 0, Math.PI * 2);
        pincel.stroke();
        pincel.globalAlpha = 1;
      }
    }
  }
}
