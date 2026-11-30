// Modo Práctica: modo (letras, deletreo, frases), tira de letras, palabras y frases agrupadas por nivel.
// Letras y deletreo se validan con los registros del hold-to-type; las frases, con el reconocedor de gestos del
// motor (gestos.py), que evalúa el movimiento al bajar las manos y manda el resultado en el estado (practica_eval.js).
import { $, poner, textoGesto } from "./util.js";
import { S, practica } from "./estado.js";
import { PALABRAS, NIVELES } from "./constantes.js";
import { enviarJSON } from "./red.js";
import { actualizarReferencia } from "./practica_ref.js";

// El motor solo evalúa gestos mientras haya un objetivo dinámico a la vista
export function sincronizarGesto() {
  const obj = practica.activa && practica.modo === "gestos" ? practica.gesto : null;
  enviarJSON({ accion: "GESTO", objetivo: obj });
}

function normalizarPalabra(t) {
  return [...t.toUpperCase()]
    .map((c) => (c === "Ñ" ? c : c.normalize("NFD").replace(/[̀-ͯ]/g, "")))
    .join("").replace(/[^A-ZÑ]/g, "").slice(0, 12);
}

// --- letras / palabras / frases ---
export function cambiarModo(modo) {
  practica.modo = modo;
  for (const b of document.querySelectorAll("[data-modo-practica]")) {
    b.setAttribute("aria-selected", String(b.dataset.modoPractica === modo));
  }
  $("selector-letras").hidden = modo !== "letras";
  $("selector-palabras").hidden = modo !== "palabras";
  $("selector-gestos").hidden = modo !== "gestos";
  practica.indice = 0;
  practica.mensajeHasta = 0;
  $("retro").setAttribute("aria-busy", "false");      // Letras y Deletreo no graban: su retroalimentación se anuncia
  actualizarReferencia();
  if (modo === "letras") centrarLetra();
  sincronizarGesto();
}

export function construirTira() {
  const tira = $("tira");
  tira.textContent = "";
  for (const c of S.claves) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.clave = c;
    b.textContent = c === "ESPACIO" ? "Esp" : c === "BORRAR" ? "Borrar" : c;
    b.title = S.guia[c].desc;
    b.setAttribute("role", "option");
    if (S.guia[c].mov) b.classList.add("dinamica");
    b.addEventListener("click", () => elegirLetra(c));
    tira.append(b);
  }
  marcarTira();
}

export function marcarTira() {
  for (const b of $("tira").children) {
    b.setAttribute("aria-selected", String(b.dataset.clave === practica.letra));
    b.classList.toggle("dominada", practica.dominadas.has(b.dataset.clave));
  }
}

export function centrarLetra() {
  const tira = $("tira");
  const b = tira.querySelector(`[data-clave="${CSS.escape(practica.letra)}"]`);
  if (b) {                                            // centrada; offsetLeft no sirve: se mide desde .app, no desde la tira
    const x = b.getBoundingClientRect().left - tira.getBoundingClientRect().left + tira.scrollLeft;
    tira.scrollTo({ left: x - tira.clientWidth / 2 + b.offsetWidth / 2 });
  }
}

export function elegirLetra(c) {
  practica.letra = c;
  marcarTira();
  centrarLetra();
  actualizarReferencia();
}

function moverLetra(paso) {
  if (!S.claves.length) return;
  const i = (S.claves.indexOf(practica.letra) + paso + S.claves.length) % S.claves.length;
  elegirLetra(S.claves[i]);
}

// Modo aleatorio: al activarlo salta a una letra al azar y, cada vez que aciertas, a otra (primero las que aún
// no dominas; cuando ya las dominas todas, cualquiera). Solo letras: Espacio, Borrar y ? quedan fuera
export function letraAlAzar() {
  const letras = S.claves.filter((c) => c.length === 1 && c !== "?" && c !== practica.letra);
  const pendientes = letras.filter((c) => !practica.dominadas.has(c));
  const pool = pendientes.length ? pendientes : letras;
  if (pool.length) elegirLetra(pool[Math.floor(Math.random() * pool.length)]);
}

// Grupos de chips por nivel (1 Básico, 2 Intermedio, 3 Avanzado), cada grupo ordenado de lo corto a lo largo
function construirNiveles(contenedor, items, nivel, texto, atributoDato, alElegir, ayuda) {
  contenedor.textContent = "";
  const orden = [...items].sort((a, b) => nivel(a) - nivel(b) || texto(a).length - texto(b).length ||
                                          texto(a).localeCompare(texto(b), "es", { numeric: true }));
  for (const n of [1, 2, 3, 4, 5]) {
    const del = orden.filter((i) => nivel(i) === n);
    if (!del.length) continue;
    const grupo = document.createElement("div");
    grupo.className = "nivel";
    grupo.dataset.nivel = String(n);
    const titulo = document.createElement("span");
    titulo.className = "nivel-titulo";
    const punto = document.createElement("i");
    const nota = document.createElement("small");
    nota.textContent = ayuda[n];
    titulo.append(punto, NIVELES[n], nota);
    const chips = document.createElement("div");
    chips.className = "chips";
    for (const i of del) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset[atributoDato] = i;
      b.textContent = texto(i);
      b.addEventListener("click", () => alElegir(i));
      chips.append(b);
    }
    grupo.append(titulo, chips);
    contenedor.append(grupo);
  }
}

function nivelPalabra(p) {
  const conMovimiento = [...p].filter((c) => S.guia[c]?.mov).length;
  if (!conMovimiento) return p.length <= 4 ? 1 : 2;
  return conMovimiento === 1 && p.length <= 5 ? 2 : 3;
}
export function construirChips() {
  construirNiveles($("chips-palabras"), PALABRAS, nivelPalabra, (p) => p, "palabra", elegirPalabra,
                   { 1: "palabras cortas", 2: "más letras", 3: "letras con movimiento" });
  marcarChips();
}
function marcarChips() {
  for (const b of $("chips-palabras").querySelectorAll("button[data-palabra]")) {
    b.setAttribute("aria-selected", String(b.dataset.palabra === practica.palabra));
  }
}
function elegirPalabra(p) {
  practica.palabra = p;
  practica.indice = 0;
  marcarChips();
  actualizarReferencia();
}

function nivelGesto(g) {
  if (/^([a-zñ]|ll|rr)$/.test(g)) return 4;            // mismo criterio que gestos.SOLO_DELETREO
  if (/^\d/.test(g)) return 5;
  return Math.min(3, g.split("_").length);
}
export function construirChipsGestos() {
  $("sin-gestos").hidden = S.gestos.length > 0;
  construirNiveles($("chips-gestos"), S.gestos, nivelGesto, textoGesto, "gesto", elegirGesto,
                   { 1: "una palabra", 2: "dos palabras", 3: "frases completas", 4: "J, K, LL, Ñ, Q, RR, X, Z", 5: "del 0 al trillón" });
  marcarChipsGestos();
}
export function marcarChipsGestos() {
  for (const b of $("chips-gestos").querySelectorAll("button[data-gesto]")) {
    b.setAttribute("aria-selected", String(b.dataset.gesto === practica.gesto));
    b.classList.toggle("dominada", practica.dominadas.has(b.dataset.gesto));
  }
}
function elegirGesto(g) {
  practica.gesto = g;
  practica.mensajeHasta = 0;
  marcarChipsGestos();
  actualizarReferencia();
  sincronizarGesto();
}

export function iniciarPractica() {
  for (const b of document.querySelectorAll("[data-modo-practica]")) {
    b.addEventListener("click", () => cambiarModo(b.dataset.modoPractica));
  }
  $("letra-anterior").addEventListener("click", () => moverLetra(-1));
  $("letra-siguiente").addEventListener("click", () => moverLetra(1));
  $("letra-azar").addEventListener("click", () => {
    practica.aleatorio = !practica.aleatorio;
    $("letra-azar").setAttribute("aria-pressed", String(practica.aleatorio));
    if (practica.aleatorio) letraAlAzar();
  });
  $("form-palabra").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const p = normalizarPalabra($("input-palabra").value);
    if (!p) return;
    $("input-palabra").value = "";
    $("input-palabra").blur();
    elegirPalabra(p);
  });
  poner($("mejor"), String(practica.mejor));
  construirChips();
  cambiarModo("letras");
}
