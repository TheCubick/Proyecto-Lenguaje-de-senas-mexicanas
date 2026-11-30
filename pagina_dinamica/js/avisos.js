// Avisos sobre el visor (cargando, en pausa, error con Reintentar), la pastilla «En vivo» y el estado del botón de cámara.
import { $, poner, atributo } from "./util.js";
import { S } from "./estado.js";

export function aviso(texto, error = false, conIniciar = false) {
  const el = $("aviso");
  el.hidden = texto === null;
  el.classList.toggle("error", error);
  el.classList.toggle("pausa", conIniciar && !error);
  $("aviso-iniciar").hidden = !conIniciar;
  poner($("aviso-iniciar").lastElementChild, error ? "Reintentar" : "Iniciar cámara");
  if (texto !== null) poner($("aviso-texto"), texto);
}

export function actualizarAviso() {
  if (S.errorMotor) return;                           // el mensaje de error del motor se queda a la vista
  if (S.pausado) {
    aviso("Cámara en pausa. El texto y tu práctica se conservan.", false, true);
    return;
  }
  if (!S.motorListo) aviso("Conectando con el motor de reconocimiento…");
  else if (S.estadoVideo === "pendiente") aviso("Cargando el video de la cámara…");
  else aviso(null);
}

// estado: "vivo" | "conectando" | "error"
export function estadoConexion(estado, texto) {
  atributo($("conexion"), "data-conexion", estado);
  poner($("conexion-texto"), texto);
}

// Cámara: Pausar la apaga sin cerrar el servidor (el texto se conserva); Iniciar la vuelve a abrir
export function marcarMotor(enPausa) {
  const b = $("btn-motor");
  atributo(b, "data-motor", enPausa ? "pausado" : "activo");
  poner($("motor-texto"), enPausa ? "Iniciar" : "Pausar");
  b.title = enPausa ? "Encender la cámara y reanudar la traducción" : "Pausar la cámara (el servidor y el texto siguen)";
  b.disabled = false;
}
