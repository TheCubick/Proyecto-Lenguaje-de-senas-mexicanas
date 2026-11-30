// Ajustes del traductor que vive el navegador y manda al motor: voz y velocidad para escribir (hold-to-type).
import { $, poner, guardar, reiniciarAnimacion } from "./util.js";
import { S, avisar } from "./estado.js";
import { enviarJSON } from "./red.js";

// Interruptor de voz: al activarla el motor dice "Voz activada" (sirve de prueba de bocinas)
function alternarVoz() {
  S.vozActiva = !S.vozActiva;
  guardar("lsm-voz", S.vozActiva ? "on" : "off");
  $("voz").setAttribute("aria-pressed", String(S.vozActiva));
  enviarJSON({ accion: "VOZ", activa: S.vozActiva, anunciar: true });
  reiniciarAnimacion($("voz"), "sube");
}

function marcarVelocidad(s) {
  for (const b of $("velocidad").children) b.setAttribute("aria-checked", String(Number(b.dataset.segundos) === s));
  poner($("velocidad-ayuda"), `Sostén la seña quieta ${s.toLocaleString("es-MX")}\u00a0s`);
}

function elegirVelocidad(s) {
  S.segundos = s;
  guardar("lsm-velocidad", String(s));
  marcarVelocidad(s);
  enviarJSON({ accion: "VELOCIDAD", segundos: s });
  avisar("velocidad");                               // la tarjeta de Práctica dice «Sostenla quieta N s»
}

export function iniciarAjustes() {
  $("voz").addEventListener("click", alternarVoz);
  $("voz").setAttribute("aria-pressed", String(S.vozActiva));
  for (const b of $("velocidad").children) b.addEventListener("click", () => elegirVelocidad(Number(b.dataset.segundos)));
  marcarVelocidad(S.segundos);
}
