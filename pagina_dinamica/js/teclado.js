// Botones de acción y atajos de teclado: Espacio, Backspace, C (limpiar), L (leer), D (diagnóstico), N / R (recalibrar),
// G (guía; en Práctica > Frases guarda la muestra), T (tema) y Escape. Las acciones de texto solo valen en las vistas de cámara.
import { S, practica } from "./estado.js";
import { enviar } from "./red.js";
import { abrirGuia } from "./guia.js";
import { alternarTema } from "./tema_accesibilidad.js";
import { guardarMuestra } from "./practica_eval.js";
import { guardarTextoActual } from "./historial.js";

const TECLAS = { " ": "ESPACIO", Backspace: "BORRAR", c: "LIMPIAR", l: "LEER", d: "DIAGNOSTICO", n: "RECALIBRAR", r: "RECALIBRAR" };

function ejecutar(accion) {
  if (accion === "LIMPIAR") guardarTextoActual();    // lo que se va a borrar queda en el historial
  enviar(accion);
}

function destellar(accion) {
  const b = document.querySelector(`[data-accion="${accion}"]`);
  if (!b) return;
  b.classList.add("presionado");
  setTimeout(() => b.classList.remove("presionado"), 140);
}

export function iniciarTeclado() {
  for (const b of document.querySelectorAll("[data-accion]")) {
    b.addEventListener("click", () => { ejecutar(b.dataset.accion); if (!b.closest("#menu")) b.blur(); });   // en el panel de configuración el foco se queda
  }
  document.addEventListener("keydown", (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target instanceof HTMLInputElement) return;     // escribiendo una palabra de práctica
    // Espacio con un control enfocado por TECLADO (Tab: botón, pestaña, interruptor): lo activa, como en cualquier
    // página. :focus-visible no se cumple tras un clic con el mouse, así que ahí Espacio sigue escribiendo un espacio
    if (ev.key === " " && ev.target instanceof Element && ev.target !== document.body && ev.target.matches(":focus-visible")) return;
    const tecla = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (tecla === "Escape") { abrirGuia(false); return; }
    if (tecla === "g" || tecla === "t") {
      if (!ev.repeat) {
        if (tecla === "g" && practica.activa && practica.modo === "gestos") guardarMuestra();   // ahí la guía no aplica
        else if (tecla === "g") abrirGuia();
        else alternarTema();
      }
      ev.preventDefault();
      return;
    }
    const accion = TECLAS[tecla];
    if (!accion || S.pantalla === "home") return;
    ev.preventDefault();
    if (ev.repeat && accion !== "BORRAR" && accion !== "ESPACIO") return;
    ejecutar(accion);
    destellar(accion);
  });
}
