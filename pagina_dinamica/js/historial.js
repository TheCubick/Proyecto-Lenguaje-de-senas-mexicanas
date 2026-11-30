// Historial de traducciones: el texto se guarda en este equipo (localStorage) al limpiarlo, al volver a Home o al cerrar
// la página. Si el texto solo creció desde la última entrada, la reemplaza; tocar una entrada la copia.
import { $, poner, guardar, leer } from "./util.js";
import { S } from "./estado.js";

const CLAVE = "lsm-historial";
const MAXIMO = 20;
let avisoCopia = 0, tBorrar = null;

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
  avisoCopia = setTimeout(() => poner($("historial-ayuda"), "Toca una para copiarla."), 2000);
}

function copiar(texto) {
  const copia = navigator.clipboard?.writeText(texto);
  if (!copia) return ayuda("Este navegador no permite copiar.");
  copia.then(() => ayuda("Copiada.")).catch(() => ayuda("No se pudo copiar."));
}

function pintar() {
  const lista = cargar();
  const ul = $("historial-lista");
  ul.textContent = "";
  for (const { t, f } of lista) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "historial-item";
    const texto = document.createElement("span");
    texto.className = "historial-texto";
    texto.textContent = t;
    const cuando = document.createElement("span");
    cuando.className = "historial-fecha";
    cuando.textContent = fecha(f);
    b.append(texto, cuando);
    b.addEventListener("click", () => copiar(t));
    li.append(b);
    ul.append(li);
  }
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
    if (abrir) pintar();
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
    pintar();
  });
  addEventListener("pagehide", guardarTextoActual);
  pintar();
}
