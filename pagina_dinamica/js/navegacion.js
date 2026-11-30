// Navegación entre las tres vistas: Home, Traducir y Práctica. El motor y la cámara se piden al entrar en una vista de
// cámara y la cámara se pausa al volver a Home. El botón Atrás del teléfono o del navegador vuelve a Home (history) y la
// URL refleja la vista (?vista=traducir | practica; Home no lleva parámetro) sin perder los demás parámetros (motor, perf...).
import { $, poner } from "./util.js";
import { S, practica, bus } from "./estado.js";
import { TITULOS } from "./constantes.js";
import { cambiarModo, elegirLetra, centrarLetra, sincronizarGesto } from "./practica.js";
import { actualizarReferencia, mostrarDemo } from "./practica_ref.js";
import { abrirGuia } from "./guia.js";
import { cerrarMenu } from "./menu.js";
import { reanudarCamara, pausarCamara } from "./camara_ui.js";
import { guardarTextoActual } from "./historial.js";

let arrancarMotor = null;                            // conecta con el motor (main_ui.js), la primera vez que se pide una cámara

function urlDe(vista) {
  const url = new URL(location.href);
  if (vista === "home") url.searchParams.delete("vista");
  else url.searchParams.set("vista", vista);
  return url.href;
}

// Lo que cambia en pantalla al pasar de vista (el historial y el foco los maneja cambiarVista)
function mostrarVista(vista) {
  const enCamara = vista !== "home";
  S.pantalla = vista;
  $("app").dataset.pantalla = vista;
  $("vista-home").hidden = enCamara;
  $("vista-camara").hidden = !enCamara;
  $("btn-volver").hidden = !enCamara;
  poner($("titulo-vista"), TITULOS[vista]);
  abrirGuia(false);                                  // elegir otra vista cierra la hoja de la guía
  cerrarMenu();
  practica.activa = vista === "practica";
  if (enCamara) {
    $("tab-traducir").setAttribute("aria-selected", String(!practica.activa));
    $("tab-practica").setAttribute("aria-selected", String(practica.activa));
    document.querySelector(".panel").dataset.vista = vista;
    $("sena").hidden = practica.activa;
    $("rostro").hidden = practica.activa;
    $("practica").hidden = !practica.activa;
    $("tarjeta-video").classList.remove("coincide");
    if (practica.activa) { actualizarReferencia(); centrarLetra(); } else mostrarDemo(null);
    if (S.motorIniciado) reanudarCamara();
    else { S.motorIniciado = true; arrancarMotor(); }
  } else {
    mostrarDemo(null);
    guardarTextoActual();
    pausarCamara();
  }
  sincronizarGesto();
}

export function cambiarVista(vista, desdeHistorial = false) {
  const anterior = S.pantalla;
  mostrarVista(vista);
  // Al entrar o salir de Home la lectura (teclado o lector de pantalla) empieza por el título de la vista nueva: el botón
  // que se tocó ya no está a la vista. Entre Traducir y Práctica el foco se queda en la pestaña
  if (anterior === "home" || vista === "home") $("titulo-vista").focus({ preventScroll: true });
  if (!desdeHistorial && typeof history !== "undefined") {
    if (anterior === "home" && vista !== "home") history.pushState({ vista }, "", urlDe(vista));
    else history.replaceState({ vista }, "", urlDe(vista));
  }
}

// La flecha de la barra superior: con historial es el mismo Atrás del sistema (así no se apila nada)
function volverAlInicio() {
  if (typeof history !== "undefined" && history.state?.vista && history.state.vista !== "home") history.back();
  else cambiarVista("home");
}

// Tocar una letra de la guía la practica (js/guia.js avisa)
function practicarLetra(c) {
  if (!practica.activa) cambiarVista("practica");
  if (practica.modo !== "letras") cambiarModo("letras");
  elegirLetra(c);
}

export function iniciarNavegacion(conectarMotor, vistaInicial) {
  arrancarMotor = conectarMotor;
  for (const b of document.querySelectorAll("[data-vista]")) {
    b.addEventListener("click", () => (b.dataset.vista === "home" ? volverAlInicio() : cambiarVista(b.dataset.vista)));
  }
  bus.addEventListener("practicar", (ev) => practicarLetra(ev.detail));
  $("saltar").addEventListener("click", (ev) => {    // saltar la barra superior sin tocar la URL (un #ancla dispararía popstate)
    ev.preventDefault();
    $(S.pantalla === "home" ? "vista-home" : "vista-camara").focus({ preventScroll: true });
  });
  if (typeof history !== "undefined") {              // la primera entrada es siempre Home: Atrás desde una cámara vuelve a ella
    addEventListener("popstate", (ev) => cambiarVista(ev.state?.vista ?? "home", true));
    history.replaceState({ vista: "home" }, "", urlDe("home"));
    if (vistaInicial !== "home") history.pushState({ vista: vistaInicial }, "", urlDe(vistaInicial));
  }
  mostrarVista(vistaInicial);
}
