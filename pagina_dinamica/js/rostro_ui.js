// Tarjeta del rostro (cejas, negar, asentir) e interruptores del motor del navegador: rastreo facial y modo rendimiento.
import { $, poner, atributo, guardar } from "./util.js";
import { S } from "./estado.js";
import { CEJAS_MIN, CEJAS_MAX, MODOS, ICONOS, MOTOR_LOCAL } from "./constantes.js";
import { enviarJSON } from "./red.js";

export function fraccionCejas(r) {
  return Math.min(1, Math.max(0, (r - CEJAS_MIN) / (CEJAS_MAX - CEJAS_MIN)));
}

// Los interruptores muestran lo que el motor reporta en cada estado (e.navegador): el modo rendimiento puede apagar
// el rostro o encenderse solo
// - Rostro: apagarlo ahorra el Face Landmarker en equipos de gama baja (se pierden ?, negar y asentir)
// - Modo rendimiento: 1 mano, sin rostro y la interfaz con aire (web/motor/motor.js)
export function marcarRostro(activo) {
  const b = $("btn-rostro");
  if (b.getAttribute("aria-checked") === String(activo)) return;
  b.setAttribute("aria-checked", String(activo));
  b.title = activo ? "Apagar el rastreo facial (ahorra batería y FPS en equipos lentos)" : "Encender el rastreo facial";
}
export function marcarRendimiento(activo) {
  atributo($("btn-rendimiento"), "aria-checked", String(activo));
}

export function iniciarRostro() {
  $("btn-rostro").hidden = !MOTOR_LOCAL;                // con Python el rostro siempre se procesa
  $("ajuste-rendimiento").hidden = !MOTOR_LOCAL;
  $("btn-rostro").addEventListener("click", () => {
    const activo = $("btn-rostro").getAttribute("aria-checked") !== "true";
    S.rostroPref = activo;
    guardar("lsm-rostro", activo ? "on" : "off");
    marcarRostro(activo);
    enviarJSON({ accion: "ROSTRO", activo });
  });
  $("btn-rendimiento").addEventListener("click", () => {
    const activo = $("btn-rendimiento").getAttribute("aria-checked") !== "true";
    marcarRendimiento(activo);
    enviarJSON({ accion: "RENDIMIENTO", activo });
  });
  marcarRostro(S.rostroPref);
  $("rostro-svg").innerHTML = ICONOS.sinrostro;
}

export function mostrarRostro(e) {
  const r = e.rostro;
  const modo = e.navegador?.rostro === "apagado" ? "APAGADO" : r.modo;
  const [titulo, sub, icono] = MODOS[modo] ?? MODOS.SIN_ROSTRO;
  const rostro = $("rostro");
  if (rostro.getAttribute("data-modo") !== modo) {
    rostro.setAttribute("data-modo", modo);
    $("rostro-svg").innerHTML = ICONOS[icono];
  }
  poner($("rostro-titulo"), titulo);
  poner($("rostro-sub"), sub);
  const carga = r.modo === "CALIBRANDO" ? r.calibracion : r.modo === "CEJAS" ? r.pregunta : null;
  $("rostro-carga").hidden = carga === null;
  if (carga !== null) $("rostro-carga").firstElementChild.style.width = `${carga}%`;
  const conCara = r.cabeza !== null && r.calibracion >= 100 && r.modo !== "TAPADO";
  $("cejas").hidden = !conCara;
  if (conCara) {
    poner($("cejas-valor"), `x${r.cejas.toFixed(2)}`);
    const barra = $("cejas-barra");
    barra.style.width = `${fraccionCejas(r.cejas) * 100}%`;
    barra.classList.toggle("arriba", r.cejas >= S.umbralCejas);
    const [p, y, ro] = r.cabeza;
    const s = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v);
    poner($("cabeza"), `Cabeceo ${s(p)}° · Giro ${s(y)}° · Inclinación ${s(ro)}°`);
  }
}
