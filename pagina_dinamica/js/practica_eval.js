// Validación del Modo Práctica con los datos de cada fotograma: aciertos, fallos, racha, celebración y confeti.
import { $, poner, atributo, reiniciarAnimacion, nombreSena, textoGesto, fase, guardar, sinMovimiento } from "./util.js";
import { S, practica, objetivo } from "./estado.js";
import { LADOS } from "./constantes.js";
import { enviar } from "./red.js";
import { marcarTira, marcarChipsGestos, letraAlAzar } from "./practica.js";
import { actualizarReferencia, pintarFichas } from "./practica_ref.js";

export function evaluarPractica(e) {
  // Registros nuevos de este frame: una mano que acaba de pasar a "registrada"
  const registros = [];
  for (const l of LADOS) {
    const m = e.manos[l], p = practica.previo[l];
    if (m.estado === "registrada" && m.sena && (p.estado !== "registrada" || p.sena !== m.sena)) registros.push(m.sena);
    practica.previo[l] = { estado: m.estado, sena: m.sena };
  }
  if (!practica.activa) return;
  if (practica.modo === "gestos") return evaluarGesto(e);

  const obj = objetivo();
  if (!practica.ocupada) {
    if (registros.includes(obj)) return acierto(obj);
    const fallida = registros.find((s) => s.length === 1 && s !== obj);   // ESPACIO / BORRAR no castigan
    if (fallida) fallo(fallida, obj);
  }

  // Retroalimentación en vivo: ¿alguna mano hace la seña (o su base)?
  const manos = LADOS.map((l) => e.manos[l]).filter((m) => m.caja);
  const exacta = manos.find((m) => m.sena === obj);
  const base = manos.find((m) => m.sena && (S.bases[obj] ?? []).includes(m.sena));
  const retro = $("retro");
  let tono = "nada", texto = "Muestra tu mano a la cámara", pct = 0, f = "nada";
  if (exacta && exacta.estado !== "pose") {
    tono = "bien";
    pct = exacta.progreso;
    f = fase(exacta.estado, exacta.progreso);
    texto = exacta.estado === "mover" ? "¡Esa es! Quédate quieto para registrarla" : "¡Esa es! Mantenla quieta…";
  } else if (base || exacta) {
    tono = "casi";
    texto = `Bien, ${nombreSena((base || exacta).sena)} es la base: ahora haz el movimiento`;
  } else if (manos.length) {
    const vista = manos.find((m) => m.sena);
    tono = vista ? "otra" : "nada";
    texto = vista ? `Detecto «${nombreSena(vista.sena)}». Compárala con la referencia` : "Mano detectada: forma la seña";
  }
  atributo(retro, "data-tono", tono);
  atributo(retro, "data-fase", f);
  poner($("retro-texto"), texto);
  $("retro-barra").style.width = `${pct}%`;
  $("tarjeta-video").classList.toggle("coincide", tono === "bien");
}

// Frases: el motor graba mientras las manos están arriba y evalúa al bajarlas (e.gesto.resultado, una vez)
function evaluarGesto(e) {
  const g = e.gesto;
  const r = g?.resultado;
  // Mientras graba, el contador cambia cada 0.1 s: aria-busy calla la región en vivo; se apaga antes de escribir el
  // resultado (llega cuando ya no graba) para que ese sí se anuncie
  atributo($("retro"), "aria-busy", String(g?.fase === "grabando"));
  if (r && r.mejor && r.objetivo === practica.gesto && !practica.ocupada) {
    if (r.acierto) acierto(r.objetivo);
    else falloGesto(r);
  }
  const retro = $("retro");
  let tono = "nada", texto = "Sube las manos y haz la frase completa", pct = 0;
  if (!g) {
    texto = S.gestos.length ? "Conectando con el reconocedor de gestos…" : "Sin frases en dataset/";
  } else if (g.fase === "grabando") {
    tono = "casi";
    texto = `Grabando el movimiento… ${g.segundos.toLocaleString("es-MX")}\u00a0s · baja las manos al terminar`;
    pct = Math.min(100, (g.segundos / 4) * 100);
  }
  if (Date.now() < practica.mensajeHasta) return;      // deja a la vista el resultado de la evaluación
  atributo(retro, "data-tono", tono);
  atributo(retro, "data-fase", tono === "casi" ? "medio" : "nada");
  poner($("retro-texto"), texto);
  $("retro-barra").style.width = `${pct}%`;
  $("tarjeta-video").classList.toggle("coincide", tono === "casi");
}

// Muestra propia: el motor guarda la última ejecución evaluada en dataset/<frase>/pablo_seq_XX.npy y la usa ya
export function guardarMuestra() {
  enviar("GUARDAR_MUESTRA");                 // la respuesta llega como e.gesto.aviso en la línea de diagnóstico
}

function falloGesto(r) {
  practica.racha = 0;
  poner($("racha"), "0");
  reiniciarAnimacion($("ref"), "sacudida");
  atributo($("retro"), "data-tono", "otra");
  poner($("retro-texto"), `Pareció «${textoGesto(r.mejor)}»; buscamos «${textoGesto(r.objetivo)}». Inténtalo otra vez`);
  $("retro-barra").style.width = "0%";
  $("tarjeta-video").classList.remove("coincide");
  practica.mensajeHasta = Date.now() + 2500;
  bloquear(700);
}

function sumar(id, valor) {
  const el = $(id);
  el.textContent = valor;
  reiniciarAnimacion(el, "sube");
}

function acierto(obj) {
  practica.aciertos += 1;
  practica.racha += 1;
  if (practica.racha > practica.mejor) {
    practica.mejor = practica.racha;
    guardar("lsm-mejor-racha", String(practica.mejor));
    sumar("mejor", practica.mejor);
  }
  sumar("aciertos", practica.aciertos);
  sumar("racha", practica.racha);
  practica.dominadas.add(obj);
  marcarTira();

  if (practica.modo === "gestos") {
    marcarChipsGestos();
    practica.mensajeHasta = 0;
    celebrar("¡Gesto correcto!", `${textoGesto(obj)} · racha ${practica.racha}`, 2000);
    return;
  }
  if (practica.modo === "letras") {
    celebrar("¡Correcto!", `${nombreSena(obj)} · racha ${practica.racha}`, 1800,
             practica.aleatorio ? letraAlAzar : undefined);
    return;
  }
  practica.indice += 1;
  if (practica.indice >= [...practica.palabra].length) {
    pintarFichas();
    celebrar("¡Palabra completa!", `${practica.palabra} · racha ${practica.racha}`, 2300, () => {
      practica.indice = 0;
      actualizarReferencia();
    });
  } else {
    destelloVideo(900);
    actualizarReferencia();
    bloquear(500);
  }
}

function fallo(hecha, buscada) {
  practica.racha = 0;
  poner($("racha"), "0");
  reiniciarAnimacion($("ref"), "sacudida");
  poner($("retro-texto"), `Esa fue «${nombreSena(hecha)}»; buscamos «${nombreSena(buscada)}»`);
  bloquear(700);
}

function bloquear(ms) {
  practica.ocupada = true;
  setTimeout(() => { practica.ocupada = false; }, ms);
}

function destelloVideo(ms) {
  const v = $("tarjeta-video");
  v.classList.add("exito");
  reiniciarAnimacion($("sello"), "activo");
  setTimeout(() => v.classList.remove("exito"), ms);
}

function celebrar(titulo, sub, ms, alTerminar) {
  poner($("exito-titulo"), titulo);
  poner($("exito-sub"), sub);
  const ref = $("ref");
  ref.classList.add("volteada");
  lanzarConfeti();
  destelloVideo(1300);
  practica.ocupada = true;
  setTimeout(() => {
    ref.classList.remove("volteada");
    practica.ocupada = false;
    if (alTerminar) alTerminar();
  }, ms);
}

function lanzarConfeti() {
  if (sinMovimiento()) return;
  const caja = $("confeti");
  const estilo = getComputedStyle(document.documentElement);
  const colores = ["--verde", "--azul", "--ambar", "--azul-claro", "--der"].map((v) => estilo.getPropertyValue(v).trim());
  for (let i = 0; i < 28; i++) {
    const p = document.createElement("i");
    const ang = Math.random() * Math.PI * 2;
    const dist = 60 + Math.random() * 90;
    p.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
    p.style.setProperty("--dy", `${Math.sin(ang) * dist * 0.7 - 30}px`);
    p.style.setProperty("--giro", `${Math.round(Math.random() * 720 - 360)}deg`);
    p.style.background = colores[i % colores.length];
    p.style.animationDelay = `${Math.random() * 120}ms`;
    caja.append(p);
    setTimeout(() => p.remove(), 1400);
  }
}

export function iniciarEvaluacion() {
  $("guardar-muestra").addEventListener("click", guardarMuestra);
}
