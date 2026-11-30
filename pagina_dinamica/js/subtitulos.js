// Texto traducido (la caja bajo el visor) y la línea de diagnóstico del reconocedor de frases.
import { $, poner, atributo, textoGesto } from "./util.js";
import { S } from "./estado.js";

// Lo nuevo entra con una animación breve
export function mostrarTexto(e) {
  if (e.texto === S.textoPrevio) return;
  const caja = $("texto");
  const cont = $("texto-contenido");
  const previo = S.textoPrevio;
  const crecio = previo !== null && e.texto.length > previo.length && e.texto.startsWith(previo);
  const frase = e.gesto?.resultado?.escrito;          // frase dinámica: entra completa y se resalta
  const i = frase ? e.texto.lastIndexOf(frase) : -1;
  cont.textContent = "";
  if (i >= 0) {
    const resaltada = document.createElement("span");
    resaltada.className = "frase-confirmada";
    resaltada.textContent = frase;
    cont.append(e.texto.slice(0, i), resaltada, e.texto.slice(i + frase.length));
  } else if (crecio) {
    const nuevo = document.createElement("span");
    nuevo.className = "nuevo";
    nuevo.textContent = e.texto.slice(previo.length);
    cont.append(previo, nuevo);
  } else {
    cont.textContent = e.texto;
  }
  caja.classList.toggle("vacio", e.texto.length === 0);
  caja.scrollTop = caja.scrollHeight;
  S.textoPrevio = e.texto;
}

// Diagnóstico del reconocedor de frases (calibración): la última evaluación queda a la vista bajo el texto,
// pero solo con el Diagnóstico activo (botón o tecla D). Sin él, solo se ve unos segundos el aviso de «Guardada…»
export function mostrarDiagnosticoGesto(g, diagnostico) {
  const el = $("gesto-diag");
  if (!g) { el.hidden = true; return; }
  if (g.aviso) S.avisoHasta = Date.now() + 5000;
  const r = g.resultado;
  if (r && !r.mejor) {
    S.diagGesto = { tono: "no", texto: `Gesto descartado: ${r.motivo} · cierre: ${r.cierre}` };
  } else if (r && r.objetivo) {                 // práctica: cuenta si el objetivo quedó como el más cercano
    S.diagGesto = { tono: r.acierto ? "ok" : "no",
      texto: `Candidato: ${textoGesto(r.mejor)} | Dist: ${r.distancia.toFixed(2)} | Objetivo: ${textoGesto(r.objetivo)} ` +
             `(${r.distancia_objetivo.toFixed(2)}) | Estado: ${r.acierto ? "ACEPTADA" : "RECHAZADA, " + r.motivo} · ${r.cierre}` };
  } else if (r) {
    S.diagGesto = { tono: r.aceptado ? "ok" : "no",
      texto: `Candidato: ${textoGesto(r.mejor)} | Dist: ${r.distancia.toFixed(2)} | Sep: ${r.separacion.toFixed(2)} | ` +
             `Estado: ${r.aceptado ? "ACEPTADA" : "RECHAZADA, " + r.motivo} · ${r.cierre}` };
  }
  if (g.aviso) S.diagGesto = { tono: g.aviso.startsWith("Guardada") ? "ok" : "no", texto: g.aviso, aviso: true };
  el.hidden = !(diagnostico || (S.diagGesto?.aviso && Date.now() < S.avisoHasta));
  const boton = $("guardar-muestra");
  if (boton.disabled !== !g.muestra) boton.disabled = !g.muestra;
  poner($("muestras-propias"), `${g.propias} ${g.propias === 1 ? "muestra tuya" : "muestras tuyas"}`);
  const grabando = g.fase === "grabando" ? `● Grabando ${g.segundos.toFixed(1)}\u00a0s${g.pausa ? " (letras en pausa)" : ""}` : "";
  const ultimo = S.diagGesto ? S.diagGesto.texto : "Frases: haz el movimiento y baja las manos o haz una pausa";
  atributo(el, "data-tono", grabando ? "grabando" : S.diagGesto ? S.diagGesto.tono : "nada");
  poner(el, grabando ? `${grabando}  ·  último: ${ultimo}` : ultimo);
}
