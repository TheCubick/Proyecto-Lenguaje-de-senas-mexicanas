// Menú desplegable de la barra superior (tema, guía, accesibilidad y ajustes). Es un panel con botones, no un menú ARIA:
// Tab recorre sus filas; Escape o tocar fuera lo cierra.
import { $ } from "./util.js";

function abrir(si) {
  $("menu").hidden = !si;
  $("menu-fondo").hidden = !si;
  $("btn-menu").setAttribute("aria-expanded", String(si));
}

export function cerrarMenu() {
  if (!$("menu").hidden) abrir(false);
}

export function iniciarMenu() {
  $("btn-menu").addEventListener("click", () => abrir($("menu").hidden));
  $("menu-fondo").addEventListener("click", cerrarMenu);
  // Abrir la guía o pausar / reanudar la cámara lo cierra; los interruptores (tema, voz, texto) lo dejan abierto para ver el cambio
  for (const id of ["btn-guia", "btn-motor"]) $(id).addEventListener("click", cerrarMenu);
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || $("menu").hidden) return;
    abrir(false);
    $("btn-menu").focus();
  });
}
