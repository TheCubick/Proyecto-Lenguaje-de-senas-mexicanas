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
const conPose = S.claves.filter((c) => S.poses[c]), animadas = conPose.filter((c) => S.poses[c].cuadros.length > 1);
let sinPintar = [];
for (const b of $("tira").children) {
  b.click();
  if (S.poses[b.dataset.clave] && (S.poseActual !== S.poses[b.dataset.clave] || $("ref-pose").hidden)) sinPintar.push(b.dataset.clave);
}
comprobar(conPose.length === 27 && !sinPintar.length, `las ${conPose.length} poses del alfabeto se muestran en la tarjeta`, sinPintar.join(" "));
comprobar(["J", "K", "Ñ", "Q", "X", "Z"].every((l) => animadas.includes(l)), `poses animadas con varios cuadros: ${animadas.join(" ")}`);
$("tira").children.find((b) => b.dataset.clave === "A").click();
comprobar(practica.letra === "A" && S.poseActual === S.poses.A, "elegir A en la tira deja su pose");
await avanzar(400, () => practica.aciertos >= 1);
comprobar(!S.pausado && practica.aciertos === 1 && practica.dominadas.has("A") && $("aciertos").textContent === "1" && $("racha").textContent === "1", "hacer la A suma un acierto y una racha");
comprobar($("ref").classList.contains("volteada"), "la tarjeta de referencia gira al acertar");

// ---------- 4. Traducir ----------
console.log("# Traducir: texto, manos, voltear cámara");
$("tab-traducir").click();
comprobar(S.pantalla === "traducir" && !practica.activa && !$("sena").hidden && $("practica").hidden && entradas.length === 2 && history.state.vista === "traducir", "la pestaña Traducir cambia de vista sin apilar historial");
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
comprobar(await esperar(() => S.pausado && !S.socket.activo), "al volver a Home el motor pausa la cámara", `pausado=${S.pausado} activo=${S.socket.activo}`);
comprobar(camara.cerradas >= camara.abiertas - 1 && camara.cerradas >= 1, `la cámara se suelta (abiertas ${camara.abiertas}, cerradas ${camara.cerradas})`);
$("btn-historial").click();
comprobar(!$("historial-cuerpo").hidden && $("historial-lista").children.length === 1 && $("historial-titulo").textContent === "Historial · 1" && $("btn-historial").getAttribute("aria-expanded") === "true", "el historial de Home lista lo guardado");
$("historial-lista").children[0].children[0].click();
await tick();
comprobar(copiado === finalPython.trim(), "tocar una entrada del historial la copia");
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

// ---------- 8. Menú, tema y accesibilidad ----------
console.log("# Menú");
$("btn-menu").click();
comprobar(!$("menu").hidden && !$("menu-fondo").hidden && $("btn-menu").getAttribute("aria-expanded") === "true", "el botón de menú lo abre");
tecla("Escape");
comprobar($("menu").hidden && $("menu-fondo").hidden && $("btn-menu").getAttribute("aria-expanded") === "false", "Escape lo cierra");
$("btn-menu").click();
$("btn-tema").click();
comprobar(doc.documentElement.dataset.theme === "light" && almacen.get("lsm-tema") === "light" && $("btn-tema").getAttribute("aria-checked") === "false" && $("meta-tema").content === "#f5f7fb", "Tema: pasa a claro, lo guarda y cambia theme-color");
tecla("t");
comprobar(doc.documentElement.dataset.theme === "dark" && almacen.get("lsm-tema") === "dark", "la tecla T lo devuelve a oscuro");
$("tam-texto").children[1].click();
comprobar(doc.documentElement.style["--escala"] === "1.15" && almacen.get("lsm-texto") === "1.15" && $("tam-texto").children[1].getAttribute("aria-checked") === "true", "Accesibilidad: texto Grande (--escala 1.15)");
$("btn-movimiento").click();
comprobar(doc.documentElement.dataset.movimiento === "reducido" && almacen.get("lsm-movimiento") === "on", "Accesibilidad: reducir movimiento");
$("voz").click();
comprobar($("voz").getAttribute("aria-pressed") === "false" && almacen.get("lsm-voz") === "off", "Ajustes: el interruptor de voz la apaga");
$("btn-motor").click();
comprobar($("menu").hidden && await esperar(() => S.pausado), "Ajustes: Pausar cámara cierra el menú y pausa");
$("btn-motor").click();
comprobar(await esperar(() => S.socket.activo), "y Iniciar cámara la reanuda");
await repetir(3);

// ---------- 9. Guía ----------
console.log("# Guía");
$("btn-menu").click();
$("btn-guia").click();
comprobar($("guia").classList.contains("abierta") && !$("guia-fondo").hidden && $("menu").hidden, "Guía del alfabeto: abre la hoja y cierra el menú");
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
