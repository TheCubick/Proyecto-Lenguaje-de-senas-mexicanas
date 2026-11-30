// Tema claro / oscuro y opciones de accesibilidad del menú: tamaño del texto principal y menos movimiento.
import { $, guardar, leer } from "./util.js";
import { S, avisar } from "./estado.js";

const COLOR_BARRA = { light: "#f5f7fb", dark: "#0b1b3a" };     // theme-color: barra del sistema / ventana instalada
const ESCALAS = ["1", "1.15", "1.3"];                          // Normal / Grande / Muy grande (variable --escala)

// persistir = false al arrancar: el tema que se ve puede venir del sistema, y eso no es una elección de la persona
export function aplicarTema(tema, persistir = true) {
  const raiz = document.documentElement;
  raiz.dataset.theme = tema;
  $("meta-tema").content = COLOR_BARRA[tema];
  $("btn-tema").setAttribute("aria-checked", String(tema === "dark"));
  if (persistir) guardar("lsm-tema", tema);
  const css = getComputedStyle(raiz);
  S.coloresMano = { Izq: css.getPropertyValue("--izq").trim(), Der: css.getPropertyValue("--der").trim(),
                    exito: css.getPropertyValue("--verde").trim(), hueso: css.getPropertyValue("--suave").trim() };
  S.dibujado = null;                                  // redibujar el esqueleto con los colores nuevos
  avisar("tema");                                     // la pose de la tarjeta de Práctica también se repinta
}

export function alternarTema() {
  aplicarTema(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
}

function aplicarEscala(escala) {
  document.documentElement.style.setProperty("--escala", escala);
  for (const b of $("tam-texto").children) b.setAttribute("aria-checked", String(b.dataset.escala === escala));
}

function aplicarMovimiento(reducido) {
  if (reducido) document.documentElement.dataset.movimiento = "reducido";
  else delete document.documentElement.dataset.movimiento;
  $("btn-movimiento").setAttribute("aria-checked", String(reducido));
}

export function iniciarTema() {
  $("btn-tema").addEventListener("click", alternarTema);
  aplicarTema(document.documentElement.dataset.theme === "light" ? "light" : "dark", false);
}

export function iniciarAccesibilidad() {
  const guardada = leer("lsm-texto");
  aplicarEscala(ESCALAS.includes(guardada) ? guardada : "1");
  for (const b of $("tam-texto").children) {
    b.addEventListener("click", () => { aplicarEscala(b.dataset.escala); guardar("lsm-texto", b.dataset.escala); });
  }
  aplicarMovimiento(leer("lsm-movimiento") === "on");
  $("btn-movimiento").addEventListener("click", () => {
    const reducido = $("btn-movimiento").getAttribute("aria-checked") !== "true";
    aplicarMovimiento(reducido);
    guardar("lsm-movimiento", reducido ? "on" : "off");
  });
}
