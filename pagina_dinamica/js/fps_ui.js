// Indicador «FPS · ms» de la barra superior. De fábrica va oculto para dejar la barra limpia; el interruptor FPS de «Avanzado»
// lo muestra y la elección se recuerda (lsm-fps). El motor sigue midiendo aunque no se vea: solo cambia lo que pinta el CSS.
import { $, guardar, leer } from "./util.js";

function mostrarFps(visible) {
  $("app").dataset.fps = visible ? "visible" : "oculto";       // css/componentes.css: .app[data-fps="oculto"] .fps
  $("btn-fps").setAttribute("aria-checked", String(visible));
}

export function iniciarFps() {
  mostrarFps(leer("lsm-fps") === "on");
  $("btn-fps").addEventListener("click", () => {
    const visible = $("btn-fps").getAttribute("aria-checked") !== "true";
    mostrarFps(visible);
    guardar("lsm-fps", visible ? "on" : "off");
  });
}
