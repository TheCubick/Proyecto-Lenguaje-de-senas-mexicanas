// Utilidades pequeñas del DOM y del almacenamiento. Sin estado.

export const $ = (id) => document.getElementById(id);

export function poner(el, texto) {
  if (el.textContent !== texto) el.textContent = texto;
}
export function atributo(el, nombre, valor) {
  if (el.getAttribute(nombre) !== valor) el.setAttribute(nombre, valor);
}
export function guardar(clave, valor) {
  try { localStorage.setItem(clave, valor); } catch (_) { /* almacenamiento bloqueado: solo esta sesión */ }
}
export function leer(clave) {
  try { return localStorage.getItem(clave); } catch (_) { return null; }
}
export function reiniciarAnimacion(el, clase) {
  el.classList.remove(clase);
  void el.offsetWidth;
  el.classList.add(clase);
}
export function nombreSena(s) {
  return s === "ESPACIO" ? "Espacio" : s === "BORRAR" ? "Borrar" : s;
}
export function textoGesto(id) {                // "mi_nombre_es" -> "MI NOMBRE ES"
  return id.replaceAll("_", " ").toUpperCase();
}
// Fase de color del hold-to-type: 0-50 % neutro, 50-99 % procesando, 100 % éxito
export function fase(estado, progreso) {
  if (estado === "registrada") return "listo";
  if (estado === "sostener") return progreso >= 100 ? "listo" : progreso >= 50 ? "medio" : "bajo";
  if (estado === "pose" || estado === "mover") return "pose";
  return "nada";
}
// Preferencia de menos movimiento: la del sistema o el interruptor del menú (Accesibilidad)
export function sinMovimiento() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.movimiento === "reducido";
}
