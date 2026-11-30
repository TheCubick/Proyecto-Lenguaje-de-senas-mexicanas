// Bucle de dibujo: solo redibuja cuando llegó un estado nuevo (o cambió el tamaño o el tema) y mide la latencia
// captura -> dibujo (media móvil), que se muestra 4 veces por segundo.
import { $, poner } from "./util.js";
import { S } from "./estado.js";
import { dibujarEsqueleto } from "./esqueleto.js";
import { revisarVideo } from "./camara_ui.js";

export function iniciarBucle() {
  requestAnimationFrame(cuadro);
}

function cuadro() {
  requestAnimationFrame(cuadro);
  revisarVideo();
  if (!S.ultimo || S.ultimo === S.dibujado) return;
  dibujarEsqueleto(S.ultimo);
  if (S.ultimo.tiempos && S.ultimo.tiempos.n !== S.nMedido) {   // una medición por estado, no por redibujo
    S.nMedido = S.ultimo.tiempos.n;
    const l = Date.now() - S.ultimo.tiempos.captura_ms;   // captura -> dibujo (mismo reloj: misma computadora)
    if (l >= 0 && l < 5000) S.latencia = S.latencia === null ? l : S.latencia * 0.9 + l * 0.1;
    const ahora = performance.now();
    if (ahora - S.tLatencia > 250 && S.latencia !== null) {   // texto 4 veces por segundo: legible, sin parpadeo
      S.tLatencia = ahora;
      poner($("latencia"), String(Math.round(S.latencia)));
      const t = S.ultimo.tiempos;
      $("rendimiento").title = `Latencia captura → dibujo: ${Math.round(S.latencia)} ms · proceso: ${t.proceso_ms} ms ` +
        `(manos ${t.manos_ms}, rostro ${t.rostro_ms}, motor ${t.motor_ms}) · fotogramas viejos descartados: ${t.descartados}`;
    }
  }
  S.dibujado = S.ultimo;
}
