// Historial de traducciones: el texto se guarda en este equipo (localStorage) al limpiarlo, al volver a Home o al cerrar
// la página. Si el texto solo creció desde la última entrada, la reemplaza. Tocar una entrada la abre y muestra Copiar y Leer;
// cada una tiene su botón de borrar, y «Borrar historial» vacía todo con un segundo toque. Todo con toques, sin :hover.
import { $, poner, guardar, leer } from "./util.js";
import { S } from "./estado.js";

const CLAVE = "lsm-historial";
const MAXIMO = 20;
const AYUDA = "Toca una para abrirla.";
let avisoCopia = 0, tBorrar = null, abierta = null;          // abierta: la marca de tiempo de la entrada desplegada

function cargar() {
  try {
    const lista = JSON.parse(leer(CLAVE) ?? "[]");
    return Array.isArray(lista) ? lista.filter((x) => typeof x?.t === "string") : [];
  } catch (_) { return []; }
}

export function guardarTextoActual() {
  const texto = (S.textoPrevio ?? "").trim();
  if (!texto) return;
  const lista = cargar();
  const ultima = lista[0];
  if (ultima?.t === texto) return;
  const entrada = { t: texto, f: Date.now() };
  if (ultima && texto.startsWith(ultima.t)) lista[0] = entrada;        // el mismo texto, ampliado
  else lista.unshift(entrada);
  guardar(CLAVE, JSON.stringify(lista.slice(0, MAXIMO)));
  pintar();
}

function fecha(ms) {
  return new Date(ms).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function ayuda(texto) {
  poner($("historial-ayuda"), texto);
  clearTimeout(avisoCopia);
  avisoCopia = setTimeout(() => poner($("historial-ayuda"), AYUDA), 2000);
}

function copiar(texto) {
  const copia = navigator.clipboard?.writeText(texto);
  if (!copia) return ayuda("Este navegador no permite copiar.");
  copia.then(() => ayuda("Copiada.")).catch(() => ayuda("No se pudo copiar."));
}

// La voz del navegador (Web Speech): suena aunque la voz del traductor esté silenciada, como el botón Leer. iOS la exige dentro de un toque
function leerEnVoz(texto) {
  if (!globalThis.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return ayuda("Este navegador no puede leer en voz alta.");
  const dicho = new SpeechSynthesisUtterance(texto.replaceAll("_", " "));
  dicho.lang = "es-MX";
  speechSynthesis.cancel();
  speechSynthesis.speak(dicho);
  ayuda("Leyendo…");
}

function boton(clase, texto, alHacer, etiqueta) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = clase;
  b.textContent = texto;
  if (etiqueta) b.setAttribute("aria-label", etiqueta);
  b.addEventListener("click", alHacer);
  return b;
}

function span(clase, texto) {
  const s = document.createElement("span");
  s.className = clase;
  s.textContent = texto;
  return s;
}

function quitar(f, i) {
  guardar(CLAVE, JSON.stringify(cargar().filter((x) => x.f !== f)));
  if (abierta === f) abierta = null;
  pintar();
  ($("historial-lista").children[i]?.querySelector(".historial-item") ?? $("btn-historial")).focus();   // el foco no se pierde al borrar
  ayuda("Entrada borrada.");
}

function pintar() {
  const lista = cargar();
  const ul = $("historial-lista");
  ul.textContent = "";
  lista.forEach(({ t, f }, i) => {
    const li = document.createElement("li");
    const fila = document.createElement("div");
    fila.className = "historial-fila";
    const item = boton("historial-item", "", () => { abierta = abierta === f ? null : f; pintar(); ul.children[i]?.querySelector(".historial-item").focus(); });
    item.append(span("historial-texto", t), span("historial-fecha", fecha(f)));
    item.setAttribute("aria-expanded", String(abierta === f));
    fila.append(item, boton("historial-quitar", "×", () => quitar(f, i), `Borrar esta traducción: ${t.slice(0, 40)}`));
    li.append(fila);
    if (abierta === f) {
      const acciones = document.createElement("div");
      acciones.className = "historial-acciones";
      acciones.append(boton("", "Copiar", () => copiar(t)), boton("", "Leer en voz alta", () => leerEnVoz(t)));
      li.append(acciones);
    }
    ul.append(li);
  });
  $("historial-vacio").hidden = lista.length > 0;
  $("historial-borrar").hidden = lista.length === 0;
  poner($("historial-titulo"), lista.length ? `Historial · ${lista.length}` : "Historial");
}

// Borrar todo no se puede deshacer: dos toques, como Apagar
function restablecerBorrar() {
  const b = $("historial-borrar");
  b.classList.remove("confirmar");
  poner(b, "Borrar historial");
}

export function iniciarHistorial() {
  $("btn-historial").addEventListener("click", () => {
    const abrir = $("historial-cuerpo").hidden;
    $("historial-cuerpo").hidden = !abrir;
    $("btn-historial").setAttribute("aria-expanded", String(abrir));
    if (abrir) { pintar(); $("historial-cuerpo").scrollIntoView?.({ block: "nearest" }); }      // que no quede bajo el borde de la pantalla
  });
  $("historial-borrar").addEventListener("click", () => {
    const b = $("historial-borrar");
    if (!b.classList.contains("confirmar")) {
      b.classList.add("confirmar");
      poner(b, "¿Borrar todo? Toca otra vez");
      tBorrar = setTimeout(restablecerBorrar, 3000);
      return;
    }
    clearTimeout(tBorrar);
    restablecerBorrar();
    guardar(CLAVE, "[]");
    abierta = null;
    pintar();
  });
  addEventListener("pagehide", guardarTextoActual);
  pintar();
}
