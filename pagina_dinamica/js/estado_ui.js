// Un estado del motor (uno por fotograma) -> toda la interfaz: seña, manos, rostro, texto, sistema y Práctica.
import { $, poner, atributo } from "./util.js";
import { S, bus } from "./estado.js";
import { VOZ } from "./constantes.js";
import { enviar, enviarPreferencias } from "./red.js";
import { actualizarAviso, estadoConexion, marcarMotor } from "./avisos.js";
import { iniciarVideo } from "./camara_ui.js";
import { mostrarSena, mostrarMinis, mostrarChips } from "./sena_ui.js";
import { mostrarRostro, marcarRostro, marcarRendimiento } from "./rostro_ui.js";
import { mostrarTexto, mostrarDiagnosticoGesto } from "./subtitulos.js";
import { evaluarPractica } from "./practica_eval.js";

export function mostrarEstado(e) {
  S.ultimo = e;
  if (S.pausado || S.errorMotor) {                     // la cámara volvió (Iniciar)
    S.pausado = false;
    S.errorMotor = false;
    marcarMotor(false);
    estadoConexion("vivo", "En vivo");
    enviarPreferencias();
  }
  const ar = (e.tamano[0] / e.tamano[1]).toFixed(4);   // cambia al voltear la cámara o girar el teléfono
  if (ar !== S.relacion) {
    S.relacion = ar;
    $("lienzo").style.setProperty("--ar", ar);
  }
  if (!S.motorListo) {                                 // primer estado de esta conexión: el motor ya tiene la cámara
    S.motorListo = true;
    if (S.estadoVideo === "pendiente") iniciarVideo();
    actualizarAviso();
    if (S.pantalla === "home") enviar("PAUSAR");       // volvieron a Home mientras el motor cargaba
  }
  if (e.navegador) {
    const ocultar = S.sinOtraCamara || e.navegador.camaras < 2;
    if ($("btn-voltear").hidden !== ocultar) $("btn-voltear").hidden = ocultar;
    marcarRostro(e.navegador.rostro === "activo");
    marcarRendimiento(!!e.navegador.rendimiento);
  }
  mostrarSena(e);
  mostrarChips(e);
  if (S.panelAbierto) pintarPanel(e);                  // las tarjetas de Manos y Rostro están en Avanzado: cerrado, no se ven y no se tocan
  mostrarTexto(e);
  mostrarDiagnosticoGesto(e.gesto, !!e.diagnostico);
  mostrarSistema(e);
  evaluarPractica(e);
}

function pintarPanel(e) {
  mostrarMinis(e);
  mostrarRostro(e);
}

// Al abrir Avanzado se pinta ya con el último estado, sin esperar al siguiente fotograma (a 7 FPS se notaría)
bus.addEventListener("avanzado", (ev) => {
  if (ev.detail && S.ultimo) pintarPanel(S.ultimo);
});

function mostrarSistema(e) {
  poner($("fps"), e.fps.toFixed(0));
  atributo($("voz"), "data-voz", e.voz);
  poner($("voz-texto"), VOZ[e.voz] ?? e.voz);
  const diag = $("diagnostico");
  diag.hidden = !e.diagnostico;
  if (e.diagnostico) poner(diag, e.diagnostico.join("\n"));
  document.querySelector('[data-accion="DIAGNOSTICO"]').classList.toggle("activo", !!e.diagnostico);
}
