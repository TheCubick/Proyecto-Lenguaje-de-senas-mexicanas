// Prueba de la interfaz (pagina_dinamica/) en Node, sin navegador: un DOM de mentira armado con index.html (dom_falso.mjs),
// el motor REAL del navegador (web/motor/motor.js con MediaPipe simulado y los landmarks del fixture de Python) y los módulos
// de js/. Recorre Home -> Práctica -> Traducir -> Home y comprueba lo que la interfaz hace con lo que el motor manda.
// Uso (desde la raíz; necesita web/pruebas/fixtures/, que genera generar_fixtures.py): node web/pruebas/interfaz.mjs
import { readFileSync } from "node:fs";
import { crearDocumento, Elemento } from "./dom_falso.mjs";

const aqui = new URL(".", import.meta.url);
const raiz = new URL("../../", aqui);
globalThis.LSM_MEDIAPIPE = new URL("mp_falso", aqui).href;
globalThis.LSM_MOTOR = new URL("web/motor/motor.js", raiz).href;
console.info = () => {};                                    // el motor cuenta cada paso en la consola

// ---------- reloj, cuadros de animación, cámara y datos simulados (como humo.mjs) ----------
let reloj = 0;
Object.defineProperty(globalThis, "performance", { value: { now: () => reloj }, configurable: true });
const marcos = new Map();
let ultimoMarco = 0, copiado = null;
globalThis.requestAnimationFrame = (cb) => { marcos.set(++ultimoMarco, cb); return ultimoMarco; };
globalThis.cancelAnimationFrame = (id) => marcos.delete(id);
const camara = { abiertas: 0, cerradas: 0 };
Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
  userAgent: "prueba-node", maxTouchPoints: 0, clipboard: { writeText: async (t) => { copiado = t; } },
  mediaDevices: { getUserMedia: async () => { camara.abiertas++; return { getTracks: () => [{ stop: () => camara.cerradas++ }] }; } } } });
globalThis.fetch = async (url) => {
  const datos = readFileSync(new URL(url));
  return { json: async () => JSON.parse(datos.toString("utf8")), arrayBuffer: async () => datos.buffer.slice(datos.byteOffset, datos.byteOffset + datos.byteLength) };
};

// ---------- navegador de mentira ----------
const doc = crearDocumento(readFileSync(new URL("pagina_dinamica/index.html", raiz), "utf8"));
Object.assign(globalThis, { document: doc, window: globalThis, Element: Elemento, devicePixelRatio: 1, CSS: { escape: (s) => s },
  location: { search: "?motor=navegador", hostname: "localhost", host: "localhost:8000", href: "http://localhost:8000/pagina_dinamica/index.html?motor=navegador" }, matchMedia: () => ({ matches: false }),
  getComputedStyle: () => ({ getPropertyValue: (n) => ({ "--izq": "#7b93ff", "--der": "#22d3ee", "--verde": "#34e0a1", "--suave": "#b4c0d9" }[n] ?? "") }),
  ResizeObserver: class { observe() {} },
  HTMLInputElement: class { static [Symbol.hasInstance](x) { return x instanceof Elemento && x.tagName === "INPUT"; } } });
const almacen = new Map();
globalThis.localStorage = { getItem: (k) => almacen.get(k) ?? null, setItem: (k, v) => void almacen.set(k, String(v)) };
const oyentes = {};
globalThis.addEventListener = (t, f) => (oyentes[t] ??= []).push(f);
const disparar = (t, ev = {}) => (oyentes[t] ?? []).forEach((f) => f({ type: t, ...ev }));
const entradas = [{ state: null }];
let pos = 0;
globalThis.history = {                                      // Atrás avisa con popstate, como el navegador (después, no al instante)
  get state() { return entradas[pos].state; },
  pushState(s, _t, url) { entradas.splice(pos + 1); entradas.push({ state: s, url }); pos++; },
  replaceState(s, _t, url) { entradas[pos].state = s; entradas[pos].url = url; },
  back() { if (pos) { pos--; queueMicrotask(() => disparar("popstate", { state: entradas[pos].state })); } },
};

// ---------- ayudas ----------
let fallas = 0;
const comprobar = (ok, texto, detalle = "") => { console.log(`${ok ? "  ok " : "FALLA"} ${texto}${ok || detalle === "" ? "" : ": " + detalle}`); if (!ok) fallas++; };
process.on("uncaughtException", (e) => { console.log(`FALLA excepción no capturada: ${e.stack}`); fallas++; });
process.on("unhandledRejection", (e) => { console.log(`FALLA promesa rechazada: ${e?.stack ?? e}`); fallas++; });
const $ = (id) => doc.getElementById(id);
const tick = () => new Promise((r) => setTimeout(r, 0));
const esperar = async (cond, ms = 4000) => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) return false; await tick(); } return true; };
const tecla = (key) => doc.dispatchEvent({ type: "keydown", key, target: doc.body, ctrlKey: false, metaKey: false, altKey: false, repeat: false, preventDefault() {} });
const nombreSena = (s) => (s === "ESPACIO" ? "Espacio" : s === "BORRAR" ? "Borrar" : s);

const fx = JSON.parse(readFileSync(new URL("fixtures/fixture_alfabeto.json", aqui), "utf8"));
globalThis.FIXTURE_TAMANO = fx.tamano;
globalThis.FIXTURE_CUADRO = fx.cuadros[0];
let cuadro = 0;
async function paso() {                                     // un fotograma: el reloj, el video del motor y los cuadros de animación
  const s = lsm.S.socket, interfaz = $("video");
  if (s?.video) { [s.video.videoWidth, s.video.videoHeight] = fx.tamano; s.video.currentTime = reloj / 1000; }
  [interfaz.videoWidth, interfaz.videoHeight] = interfaz.srcObject ? fx.tamano : [0, 0];   // un <video> sin stream no tiene tamaño
  const pendientes = [...marcos.values()];
  marcos.clear();
  pendientes.forEach((cb) => cb(reloj));
  await tick();
}
async function avanzar(hasta, parar = () => false) {        // fotogramas del fixture hasta el índice `hasta`
  while (cuadro < Math.min(hasta, fx.cuadros.length) && !parar()) {
    globalThis.FIXTURE_CUADRO = fx.cuadros[cuadro];
    reloj = fx.cuadros[cuadro++].entrada.t * 1000;
    await paso();
  }
}
async function repetir(n) {                                 // el último fotograma otra vez, con el reloj adelantado
  for (let k = 0; k < n; k++) { reloj += 50; await paso(); }
}

await import(new URL("pagina_dinamica/js/main_ui.js", raiz).href);
const S = lsm.S, practica = lsm.practica;

// ---------- 1. Home ----------
console.log("# Home");
comprobar(S.pantalla === "home" && $("vista-camara").hidden && !$("vista-home").hidden, "arranca en Home y la vista de cámara está oculta");
comprobar($("btn-volver").hidden && $("titulo-vista").textContent === "Traductor de señas" && doc.getElementById("app").dataset.pantalla === "home", "Home: sin flecha de regreso y con su título");
comprobar(!S.motorIniciado && camara.abiertas === 0, "en Home no se conecta el motor ni se pide la cámara");
comprobar(history.state?.vista === "home" && !entradas[0].url.includes("vista="), "la primera entrada del historial es Home y su URL no lleva ?vista");

// ---------- 2. Traducir y volver a Home antes de que el motor termine de cargar ----------
console.log("# Carrera: volver a Home mientras carga");
$("ir-traducir").click();
$("btn-volver").click();
await tick();
comprobar(S.pantalla === "home" && S.motorIniciado && !S.motorListo, "se vuelve a Home con el motor todavía cargando");
comprobar(await esperar(() => S.socket?.activo), "el motor termina de cargar y abre la cámara");
await repetir(2);
comprobar(await esperar(() => S.pausado && !S.socket.activo), "el primer estado ve que la persona está en Home y pausa la cámara", `pausado=${S.pausado} activo=${S.socket.activo}`);
const abiertasAntes = camara.abiertas;

// ---------- 3. Práctica ----------
console.log("# Practicar: letras, poses y aciertos");
$("ir-practica").click();
comprobar(S.pantalla === "practica" && practica.activa && !$("practica").hidden && $("sena").hidden && $("titulo-vista").textContent === "Práctica", "Practicar abre la vista de Práctica");
comprobar(!$("btn-volver").hidden && history.state?.vista === "practica" && entradas.length === 2, "con flecha de regreso y una entrada nueva en el historial");
comprobar(entradas.at(-1).url.includes("vista=practica") && entradas.at(-1).url.includes("motor=navegador"), "la URL refleja la vista y conserva los demás parámetros");
comprobar(Elemento.enfocado?.id === "titulo-vista", "al salir de Home el foco pasa al título de la vista nueva");
comprobar(await esperar(() => S.socket?.activo), "el motor carga y abre la cámara al entrar", `abiertas=${camara.abiertas}`);
comprobar(camara.abiertas === abiertasAntes + 1, "la cámara pausada se reabre al entrar (INICIAR)");
comprobar(S.claves.length > 20 && $("tira").children.length === S.claves.length && $("guia-lista").children.length === S.claves.length, `la guía y la tira se arman con la configuración (${S.claves.length} señas)`);
const demos = S.demos, claves = Object.keys(demos).filter((c) => S.claves.includes(c));   // demos también trae las palabras, frases y números
const video = $("demo-video"), sinClip = [];
for (const b of $("tira").children) {
  b.click();
  const d = demos[b.dataset.clave];
  if (d && (video.getAttribute("src") !== d.url || $("ref-demo").hidden || !$("ref-pose").hidden || !$("ref-demo").classList.contains("cuadrado"))) sinClip.push(b.dataset.clave);
}
comprobar(claves.length === 27 && !sinClip.length, `las ${claves.length} letras con clip lo muestran en la tarjeta (cuadrado, sin la pose encima)`, sinClip.join(" "));
comprobar(["autoplay", "loop", "muted", "playsinline"].every((a) => video.hasAttribute(a)) && video.muted === true, "el video de referencia lleva autoplay loop muted playsinline (iOS Safari lo reproduce dentro de la tarjeta)");
S.demos = {};                                              // sin clip: el respaldo es la pose animada
const conPose = S.claves.filter((c) => S.poses[c]), animadas = conPose.filter((c) => S.poses[c].cuadros.length > 1);
let sinPintar = [];
for (const b of $("tira").children) {
  b.click();
  if (S.poses[b.dataset.clave] && (S.poseActual !== S.poses[b.dataset.clave] || $("ref-pose").hidden || !$("ref-demo").hidden)) sinPintar.push(b.dataset.clave);
}
comprobar(conPose.length === 27 && !sinPintar.length, `sin clip, las ${conPose.length} poses del alfabeto se dibujan en la tarjeta (respaldo)`, sinPintar.join(" "));
comprobar(["J", "K", "Ñ", "Q", "X", "Z"].every((l) => animadas.includes(l)), `poses animadas con varios cuadros: ${animadas.join(" ")}`);
$("tira").children.find((b) => b.dataset.clave === "A").click();
comprobar(practica.letra === "A" && S.poseActual === S.poses.A, "elegir A en la tira deja su pose");
S.demos = demos;
$("tira").children.find((b) => b.dataset.clave === "B").click();
$("tira").children.find((b) => b.dataset.clave === "A").click();
comprobar(video.getAttribute("src") === demos.A.url && $("ref-pose").hidden && S.poseActual === null, "con clip vuelve a verse el video y la pose se quita");
await avanzar(400, () => practica.aciertos >= 1);
comprobar(!S.pausado && practica.aciertos === 1 && practica.dominadas.has("A") && $("aciertos").textContent === "1" && $("racha").textContent === "1", "hacer la A suma un acierto y una racha");
comprobar($("ref").classList.contains("volteada"), "la tarjeta de referencia gira al acertar");
const conA = ["Izq", "Der"].find((l) => S.ultimo.manos[l].sena === "A");
const letraMini = () => $(`mini-${conA}`).querySelector(".mini-letra").textContent;
comprobar(!!conA && !S.panelAbierto && letraMini() === "–" && $("rostro").getAttribute("data-modo") !== S.ultimo.rostro.modo,
  "con Avanzado cerrado las tarjetas de Manos y Rostro no se tocan (no se ven; ahorra DOM en cada fotograma)", String(conA));
$("btn-menu").click();
comprobar(S.panelAbierto && $(`mini-${conA}`).getAttribute("data-estado") === S.ultimo.manos[conA].estado && letraMini() === "A",
  "al abrir Avanzado las tarjetas de manos se pintan al instante con el último estado", String(conA));
comprobar($("rostro").getAttribute("data-modo") === (S.ultimo.navegador?.rostro === "apagado" ? "APAGADO" : S.ultimo.rostro.modo), "y la del rostro sigue el modo del motor también en Práctica");
await repetir(2);
comprobar(letraMini() === (S.ultimo.manos[conA].sena ? nombreSena(S.ultimo.manos[conA].sena) : "–"), "y con el panel abierto siguen la mano en vivo");
$("menu-cerrar").click();
comprobar(!S.panelAbierto, "al cerrarlo vuelven a quedar quietas");

// ---------- 4. Traducir ----------
console.log("# Traducir: texto, manos, voltear cámara");
comprobar(!doc.querySelector(".pestanas") && !doc.querySelector("#vista-camara button[data-vista]"), "en las vistas de cámara no hay selector Traducir ↔ Práctica");
$("btn-volver").click();
comprobar(await esperar(() => S.pantalla === "home"), "de Práctica se vuelve a Home (←) para cambiar de vista");
$("ir-traducir").click();
comprobar(S.pantalla === "traducir" && !practica.activa && !$("sena").hidden && $("practica").hidden && entradas.length === 2 && history.state.vista === "traducir", "Traducir se elige desde Home y no apila historial de más");
comprobar(entradas.at(-1).url.includes("vista=traducir"), "y la URL pasa a ?vista=traducir");
$("saltar").click();
comprobar(Elemento.enfocado?.id === "vista-camara", "«Saltar al contenido» enfoca la vista de cámara");
await avanzar(600);
const e = S.ultimo;
comprobar(!!e && $("letra").textContent === nombreSena(e.sena ?? "–"), "la seña grande es la que reporta el motor", `${$("letra").textContent} vs ${e?.sena}`);
comprobar($("fps").textContent !== "--" && $("conexion").getAttribute("data-conexion") === "vivo", "la pastilla muestra En vivo y los FPS");
comprobar($("lienzo").classList.contains("con-video") && $("aviso").hidden, "el video del motor se engancha y el aviso desaparece");
comprobar($("btn-voltear").hidden, "con una sola cámara el botón de voltear no aparece");
S.socket.camaras = 2;
await repetir(2);
comprobar(!$("btn-voltear").hidden, "con 2 cámaras aparece el botón de voltear (dentro del visor)");
$("btn-voltear").click();
comprobar($("btn-voltear").disabled && !$("aviso").hidden, "voltear: botón bloqueado y aviso «Cambiando de cámara»");
await esperar(() => S.socket.camara === "environment" && S.socket.activo);
await repetir(3);
comprobar($("lienzo").classList.contains("trasera") && !$("btn-voltear").disabled, "con la trasera el visor lleva .trasera (video y esqueleto sin espejo)");
$("btn-voltear").click();
await esperar(() => S.socket.camara === "user" && S.socket.activo);
await repetir(3);
comprobar(!$("lienzo").classList.contains("trasera"), "al volver a la frontal se quita .trasera");
await avanzar(fx.cuadros.length);
await repetir(2);
const finalPython = fx.cuadros.at(-1).salida.tx;
comprobar($("texto-contenido").textContent === finalPython && finalPython.length > 20, "el texto traducido es el mismo que el de Python", `${$("texto-contenido").textContent} vs ${finalPython}`);

// ---------- 5. Historial ----------
console.log("# Historial");
doc.querySelector('[data-accion="LIMPIAR"]').click();
const guardado = JSON.parse(almacen.get("lsm-historial") ?? "[]");
comprobar(guardado.length === 1 && guardado[0].t === finalPython.trim(), "Limpiar guarda el texto en el historial");
await repetir(2);
comprobar($("texto-contenido").textContent === "" && $("texto").classList.contains("vacio"), "y el texto traducido queda vacío");

// ---------- 6. Volver a Home pausa la cámara ----------
console.log("# Volver a Home");
$("btn-volver").click();
comprobar(await esperar(() => S.pantalla === "home"), "la flecha vuelve a Home (Atrás del historial)");
comprobar(!$("vista-home").hidden && $("vista-camara").hidden && $("btn-volver").hidden && $("titulo-vista").textContent === "Traductor de señas", "Home se muestra de nuevo");
comprobar(Elemento.enfocado?.id === "titulo-vista" && !entradas[pos].url.includes("vista="), "con el foco en su título y la URL sin ?vista");
$("saltar").click();
comprobar(Elemento.enfocado?.id === "vista-home", "«Saltar al contenido» enfoca Home");
comprobar($("btn-menu").getAttribute("aria-label") === "Menú" && $("menu-titulo").textContent === "Menú" && $("menu-cerrar").getAttribute("aria-label") === "Cerrar menú", "en Home el botón de la barra vuelve a ser «Menú» (☰)");
$("btn-menu").click();
comprobar(!$("menu").hidden && Elemento.enfocado?.id === "menu-cerrar", "en Home el menú desplegable manda el foco a su botón de cierre");
comprobar(["btn-tema", "btn-guia", "tam-texto", "btn-movimiento", "voz"].every((id) => !!$(id).closest(".solo-home")) && ["velocidad", "mini-Izq", "rostro", "btn-fps", "btn-motor"].every((id) => !$(id).closest(".solo-home") && !!$(id).closest(".solo-camara")),
  "Menú (Home): solo tema, guía, accesibilidad, movimiento y voz; lo de Avanzado queda fuera de él");
comprobar([...$("tam-texto").children].map((b) => b.textContent).join("|") === "Normal|Grande|Muy Grande", "Accesibilidad: Normal | Grande | Muy Grande");
$("btn-tema").click();
comprobar(doc.documentElement.dataset.theme === "light" && almacen.get("lsm-tema") === "light" && $("btn-tema").getAttribute("aria-checked") === "false" && $("meta-tema").content === "#f5f7fb", "Tema: pasa a claro, lo guarda y cambia theme-color");
tecla("t");
comprobar(doc.documentElement.dataset.theme === "dark" && almacen.get("lsm-tema") === "dark", "la tecla T lo devuelve a oscuro");
$("tam-texto").children[1].click();
comprobar(doc.documentElement.style["--escala"] === "1.15" && almacen.get("lsm-texto") === "1.15" && $("tam-texto").children[1].getAttribute("aria-checked") === "true", "Accesibilidad: texto Grande (--escala 1.15)");
$("btn-movimiento").click();
comprobar(doc.documentElement.dataset.movimiento === "reducido" && almacen.get("lsm-movimiento") === "on", "Accesibilidad: reducir movimiento");
$("voz").click();
comprobar($("voz").getAttribute("aria-pressed") === "false" && almacen.get("lsm-voz") === "off", "Menú: el interruptor de voz la apaga");
tecla("Escape");
comprobar(await esperar(() => S.pausado && !S.socket.activo), "al volver a Home el motor pausa la cámara", `pausado=${S.pausado} activo=${S.socket.activo}`);
comprobar(camara.cerradas >= camara.abiertas - 1 && camara.cerradas >= 1, `la cámara se suelta (abiertas ${camara.abiertas}, cerradas ${camara.cerradas})`);
$("btn-historial").click();
comprobar(!$("historial-cuerpo").hidden && $("historial-lista").children.length === 1 && $("historial-titulo").textContent === "Historial · 1" && $("btn-historial").getAttribute("aria-expanded") === "true", "el historial de Home lista lo guardado");
$("historial-lista").children[0].querySelector(".historial-item").click();
let abierta = $("historial-lista").children[0];
comprobar(abierta.querySelector(".historial-item").getAttribute("aria-expanded") === "true" && abierta.querySelectorAll(".historial-acciones button").length === 2 && Elemento.enfocado?.className === "historial-item",
  "tocar una entrada la abre (Copiar y Leer) y el foco se queda en ella");
const [bCopiar, bLeer] = abierta.querySelectorAll(".historial-acciones button");
bCopiar.click();
await tick();
comprobar(copiado === finalPython.trim(), "Copiar copia el texto de la entrada");
const dicho = [];
globalThis.speechSynthesis = { cancel() {}, speak: (u) => dicho.push(`${u.text}|${u.lang}`) };
globalThis.SpeechSynthesisUtterance = class { constructor(texto) { this.text = texto; } };
bLeer.click();
comprobar(dicho.length === 1 && dicho[0] === `${finalPython.trim().replaceAll("_", " ")}|es-MX`, "Leer en voz alta la dice con la voz del navegador, en es-MX");
almacen.set("lsm-historial", JSON.stringify([{ t: "hola", f: 1 }, { t: "adiós", f: 2 }]));
$("btn-historial").click();
$("btn-historial").click();
comprobar($("historial-lista").children.length === 2 && $("historial-lista").children.every((li) => /^Borrar esta traducción: /.test(li.querySelector(".historial-quitar").getAttribute("aria-label"))),
  "cada entrada tiene su botón de borrar con nombre accesible");
$("historial-lista").children[0].querySelector(".historial-quitar").click();
const quedan = JSON.parse(almacen.get("lsm-historial"));
comprobar(quedan.length === 1 && quedan[0].t === "adiós" && $("historial-lista").children.length === 1 && Elemento.enfocado?.className === "historial-item", "borrar una entrada la quita sin pedir confirmación y deja el foco en la siguiente");
$("historial-borrar").click();
comprobar($("historial-lista").children.length === 1 && $("historial-borrar").classList.contains("confirmar"), "Borrar historial pide confirmación: el primer toque no borra");
$("historial-borrar").click();
comprobar($("historial-lista").children.length === 0 && !$("historial-vacio").hidden && !$("historial-borrar").classList.contains("confirmar"), "y el segundo toque lo vacía");

// ---------- 7. Reanudar ----------
console.log("# Traducir otra vez");
const abiertas = camara.abiertas;
$("ir-traducir").click();
comprobar(S.pantalla === "traducir" && !$("vista-camara").hidden, "Traducir muestra la vista de cámara");
comprobar(await esperar(() => S.socket.activo) && camara.abiertas === abiertas + 1, "la cámara se vuelve a abrir (INICIAR)");
await repetir(3);
comprobar(!S.pausado && $("conexion").getAttribute("data-conexion") === "vivo", "el primer estado saca a la interfaz de la pausa");
tecla("d");
await repetir(2);
comprobar(!$("diagnostico").hidden && doc.querySelector('[data-accion="DIAGNOSTICO"]').classList.contains("activo"), "la tecla D enciende el Diagnóstico");
tecla("d");
await repetir(2);
comprobar($("diagnostico").hidden, "y otra vez D lo apaga");

// ---------- 8. Avanzado: el engranaje de Traducir y Práctica ----------
console.log("# Avanzado");
const accion = (a) => doc.querySelector(`[data-accion="${a}"]`);
comprobar($("btn-menu").getAttribute("aria-label").startsWith("Avanzado") && $("btn-menu").title === "Avanzado" && $("menu-titulo").textContent === "Avanzado" && $("menu-cerrar").getAttribute("aria-label") === "Cerrar avanzado"
  && $("btn-menu").getAttribute("aria-haspopup") === "dialog" && $("menu").getAttribute("role") === "dialog", "en Traducir el botón de la barra es el engranaje «Avanzado» y abre un diálogo");
comprobar(["velocidad", "velocidad-ayuda", "mini-Izq", "mini-Der", "rostro", "btn-rostro", "ajuste-rendimiento", "btn-fps", "btn-motor"].every((id) => $("menu").contains($(id)) && !!$(id).closest(".solo-camara")) && ["RECALIBRAR", "DIAGNOSTICO"].every((a) => $("menu").contains(accion(a))),
  "Avanzado: velocidad, manos, rostro, calibración, FPS y rendimiento están dentro del panel");
comprobar(["btn-tema", "btn-guia", "tam-texto", "btn-movimiento", "voz"].every((id) => !!$(id).closest(".solo-home") && !$(id).closest(".solo-camara")), "y el menú de Home (tema, guía, accesibilidad, voz) no aparece en las vistas de cámara");
const barra = [...doc.querySelector(".acciones").children].map((b) => b.dataset.accion ?? b.id);
comprobar(barra.join() === "ESPACIO,BORRAR,LIMPIAR,LEER,guardar-muestra", "la barra de acciones solo trae Espacio, Borrar, Limpiar y Leer (más Guardar, que solo aparece en Práctica > Frases)", barra.join());
const enviados = [], enviarOriginal = S.socket.send.bind(S.socket);
S.socket.send = (m) => { enviados.push(JSON.parse(m).accion); enviarOriginal(m); };
$("btn-menu").click();
comprobar(!$("menu").hidden && !$("menu-fondo").hidden && $("btn-menu").getAttribute("aria-expanded") === "true" && Elemento.enfocado?.id === "menu-cerrar", "el engranaje abre Avanzado con aria-expanded y el foco en el botón ×");
$("saltar").focus();
comprobar(Elemento.enfocado?.id === "menu-cerrar", "con el panel abierto el foco no se va al fondo: Tab vuelve al panel");
accion("RECALIBRAR").focus();
accion("RECALIBRAR").click();
accion("DIAGNOSTICO").click();
await repetir(2);
comprobar(enviados.includes("RECALIBRAR") && enviados.includes("DIAGNOSTICO") && !$("diagnostico").hidden && accion("DIAGNOSTICO").classList.contains("activo") && Elemento.enfocado === accion("RECALIBRAR"),
  "Recalibrar y Diagnóstico funcionan desde el panel (el diagnóstico se enciende) y el foco se queda en el botón");
accion("DIAGNOSTICO").click();
await repetir(2);
comprobar($("diagnostico").hidden && !accion("DIAGNOSTICO").classList.contains("activo"), "y Diagnóstico se apaga otra vez");
delete S.socket.send;
$("velocidad").children[2].click();
comprobar(S.segundos === 0.7 && $("velocidad-ayuda").textContent.includes("0.7"), "la velocidad Rápida se elige desde el panel");
$("velocidad").children[1].click();
comprobar($("app").dataset.fps === "oculto" && $("btn-fps").getAttribute("aria-checked") === "false", "el indicador FPS · ms de la barra superior está oculto de fábrica");
$("btn-fps").click();
comprobar($("app").dataset.fps === "visible" && $("btn-fps").getAttribute("aria-checked") === "true" && almacen.get("lsm-fps") === "on", "el interruptor FPS lo muestra y lo recuerda");
$("btn-fps").click();
comprobar($("app").dataset.fps === "oculto" && almacen.get("lsm-fps") === "off", "y lo vuelve a ocultar");
$("btn-motor").click();
comprobar($("menu").hidden && await esperar(() => S.pausado), "Pausar cámara (en Avanzado) cierra el panel y pausa");
$("btn-motor").click();
comprobar(await esperar(() => S.socket.activo), "y Iniciar cámara la reanuda");
await repetir(3);
$("btn-menu").click();
tecla("Escape");
comprobar($("menu").hidden && $("menu-fondo").hidden && $("btn-menu").getAttribute("aria-expanded") === "false" && Elemento.enfocado?.id === "btn-menu", "Escape cierra Avanzado y el foco vuelve al engranaje");
$("btn-menu").click();
$("menu-cerrar").click();
comprobar($("menu").hidden && Elemento.enfocado?.id === "btn-menu", "el botón × lo cierra");
$("btn-menu").click();
$("menu-fondo").click();
comprobar($("menu").hidden && $("menu-fondo").hidden, "tocar fuera (el velo) lo cierra");
doc.querySelector('[data-accion="ESPACIO"]').focus();
doc.querySelector('[data-accion="ESPACIO"]').click();
comprobar(Elemento.enfocado !== doc.querySelector('[data-accion="ESPACIO"]'), "en la barra de acciones el botón sigue soltando el foco al pulsarlo");

// ---------- 9. Guía ----------
console.log("# Guía");
$("btn-guia-panel").click();
comprobar($("guia").classList.contains("abierta") && !$("guia-fondo").hidden && $("btn-guia-panel").getAttribute("aria-expanded") === "true", "Guía del alfabeto: el botón del panel abre la hoja");
$("guia-cerrar").click();
comprobar(!$("guia").classList.contains("abierta") && $("btn-guia-panel").getAttribute("aria-expanded") === "false", "y su × la cierra");
$("btn-volver").click();
await esperar(() => S.pantalla === "home");
$("btn-menu").click();
$("btn-guia").click();
comprobar($("guia").classList.contains("abierta") && !$("guia-fondo").hidden && $("menu").hidden, "Guía del alfabeto (Menú de Home): abre la hoja y cierra el menú");
const elegida = S.claves[3];
$("guia-lista").children[3].click();
comprobar(S.pantalla === "practica" && practica.letra === elegida && !$("guia").classList.contains("abierta"), `tocar una letra de la guía la practica (${elegida})`);
console.log("# Práctica: deletreo, frases, velocidad y rostro");
doc.querySelector('[data-modo-practica="palabras"]').click();
comprobar(!$("selector-palabras").hidden && $("selector-letras").hidden && $("chips-palabras").children.length >= 3 && $("fichas").children.length === practica.palabra.length, "Deletreo: chips por nivel y fichas de la palabra");
$("input-palabra").value = "niño";
$("form-palabra").dispatchEvent({ type: "submit", preventDefault() {} });
comprobar(practica.palabra === "NIÑO" && $("fichas").children.length === 4, "una palabra propia se normaliza y arma sus fichas");
doc.querySelector('[data-modo-practica="gestos"]').click();
await repetir(3);
comprobar(!$("selector-gestos").hidden && S.gestos.length > 10 && $("chips-gestos").children.length >= 3 && !!practica.gesto, `Frases: chips por nivel con las del dataset (${S.gestos.length})`);
comprobar($("retro-texto").textContent !== "" && $("ref-tipo").textContent === "Dinámica", "Frases: la retroalimentación y la referencia son de frases");
$("velocidad").children[0].click();
comprobar(S.segundos === 1.5 && almacen.get("lsm-velocidad") === "1.5" && $("velocidad-ayuda").textContent.includes("1.5"), "Velocidad Lenta: se guarda y cambia la ayuda");
$("btn-rostro").click();
comprobar($("btn-rostro").getAttribute("aria-checked") === "false" && S.rostroPref === false && almacen.get("lsm-rostro") === "off", "el interruptor de rostro lo apaga y lo guarda");
$("btn-rostro").click();
comprobar($("btn-rostro").getAttribute("aria-checked") === "true", "y lo vuelve a encender");
doc.querySelector('[data-modo-practica="letras"]').click();
tecla("g");
comprobar($("guia").classList.contains("abierta"), "la tecla G abre la guía");
tecla("Escape");
comprobar(!$("guia").classList.contains("abierta"), "Escape la cierra");
disparar("popstate", { state: { vista: "home" } });
comprobar(S.pantalla === "home", "Atrás del sistema (popstate) vuelve a Home");
disparar("pagehide");

console.log(fallas ? `\nINTERFAZ: ${fallas} fallas` : "\nINTERFAZ: la interfaz funciona de punta a punta con el motor del navegador");
process.exit(fallas ? 1 : 0);
