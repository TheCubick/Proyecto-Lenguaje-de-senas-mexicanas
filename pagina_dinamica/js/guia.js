// Guía del alfabeto: la lista (se arma con la configuración del motor) y su panel (hoja inferior en el móvil).
import { $, nombreSena } from "./util.js";
import { S, avisar } from "./estado.js";

export function construirGuia(lista) {
  const ul = $("guia-lista");
  ul.textContent = "";
  S.guia = {};
  S.claves = lista.map((g) => g.clave);
  for (const g of lista) {
    const li = document.createElement("li");
    if (g.mov) li.className = "dinamica";
    const clave = document.createElement("span");
    clave.className = "guia-clave";
    clave.textContent = nombreSena(g.clave);
    const desc = document.createElement("span");
    desc.className = "guia-desc";
    desc.textContent = g.desc;
    if (g.mov) {
      const mov = document.createElement("small");
      mov.textContent = g.mov;
      desc.append(mov);
    }
    li.append(clave, desc);
    // Tocar una letra la practica (js/navegacion.js); con teclado: Tab hasta ella y Enter o Espacio (un <li> no hace click solo)
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.addEventListener("click", () => { abrirGuia(false); avisar("practicar", g.clave); });
    li.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      ev.preventDefault();                                  // Espacio no desplaza la lista
      ev.stopPropagation();                                 // ni escribe un espacio en el traductor
      li.click();
    });
    ul.append(li);
    S.guia[g.clave] = { ...g, li };
  }
}

export function abrirGuia(abrir) {
  const panel = $("guia");
  abrir = abrir ?? !panel.classList.contains("abierta");
  panel.classList.toggle("abierta", abrir);
  panel.setAttribute("aria-hidden", String(!abrir));
  $("guia-fondo").hidden = !abrir;
  $("btn-guia-panel").setAttribute("aria-expanded", String(abrir));    // botón de la guía en el panel de la vista de cámara
}

export function iniciarGuia() {
  $("btn-guia").addEventListener("click", () => abrirGuia());
  $("btn-guia-panel").addEventListener("click", () => abrirGuia());
  $("guia-cerrar").addEventListener("click", () => abrirGuia(false));
  $("guia-fondo").addEventListener("click", () => abrirGuia(false));
}
