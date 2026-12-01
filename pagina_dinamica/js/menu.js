// Menú de la barra superior. En Home es «Menú», un desplegable (tema, guía, accesibilidad, movimiento y voz); en Traducir y Práctica
// es «Avanzado» (cajón en escritorio, hoja en el móvil; css/ajustes.css): velocidad para escribir, manos, rostro, calibración y FPS,
// que salieron de la pantalla principal. Nunca se ven los dos a la vez. El foco entra al abrirlo y no sale al fondo con Tab; Escape,
// el botón de cierre o tocar fuera lo cierran y el foco vuelve al botón de la barra.
import { $, poner } from "./util.js";
import { S, avisar } from "./estado.js";

const abierto = () => !$("menu").hidden;
const primero = () => $("menu-cerrar");

function abrir(si) {
  $("menu").hidden = !si;
  $("menu-fondo").hidden = !si;
  $("btn-menu").setAttribute("aria-expanded", String(si));
  S.panelAbierto = si;
  avisar("avanzado", si);                              // estado_ui.js pinta las tarjetas del panel al abrirlo
  if (si) primero().focus();
}

export function cerrarMenu() {
  if (abierto()) abrir(false);
}

function cerrarYVolver() {
  cerrarMenu();
  $("btn-menu").focus();
}

// Home: «Menú» (☰). Traducir y Práctica: «Avanzado» (engranaje; el icono lo cambia css/ajustes.css)
export function nombrarMenu(enCamara) {
  const nombre = enCamara ? "Avanzado" : "Menú";
  poner($("menu-titulo"), nombre);
  $("btn-menu").setAttribute("aria-label", enCamara ? "Avanzado: configuración y sensores" : nombre);
  $("btn-menu").title = nombre;
  $("menu-cerrar").setAttribute("aria-label", `Cerrar ${nombre.toLowerCase()}`);
}

export function iniciarMenu() {
  $("btn-menu").addEventListener("click", () => abrir(!abierto()));
  $("menu-fondo").addEventListener("click", cerrarYVolver);
  $("menu-cerrar").addEventListener("click", cerrarYVolver);
  // Abrir la guía o pausar / reanudar la cámara lo cierra; los interruptores (tema, voz, texto) lo dejan abierto para ver el cambio
  for (const id of ["btn-guia", "btn-motor"]) $(id).addEventListener("click", cerrarMenu);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && abierto()) cerrarYVolver();
  });
  document.addEventListener("focusin", (ev) => {       // Tab desde el último control o Mayús+Tab desde el primero: de vuelta al panel
    if (abierto() && ev.target !== $("btn-menu") && !$("menu").contains(ev.target)) primero().focus();
  });
}
