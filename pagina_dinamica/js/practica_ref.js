// Tarjeta de referencia del Modo Práctica: el clip de demostración (los dos motores), la pose animada si la seña no tiene clip,
// la descripción de la letra o frase y las fichas de la palabra que se deletrea.
import { $, poner, atributo, nombreSena, textoGesto } from "./util.js";
import { S, practica, bus, objetivo } from "./estado.js";
import { PUNTAS } from "./constantes.js";

let refPose, pincelPose, demo, demoActual = null;
let tPose = 0, rafPose = 0;

export function pintarFichas() {
  const fichas = $("fichas");
  fichas.textContent = "";
  [...practica.palabra].forEach((c, i) => {
    const s = document.createElement("span");
    s.textContent = c;
    if (i < practica.indice) s.className = "hecha";
    else if (i === practica.indice) s.className = "actual";
    fichas.append(s);
  });
}

// Pose de la seña cuando no hay video de demostración: en la versión web los videos de terceros no se publican y la
// tarjeta quedaba con el ícono de relleno. python/exportar_web.py la saca del video del alfabeto con el mismo
// MediaPipe: 21 puntos [x, y] en un cuadro de 0 a 1, espejados como se ve tu mano en la cámara; con movimiento,
// varios cuadros en bucle y el recorrido de la yema que traza (punto)
function mostrarPose(clave) {
  const p = practica.activa && clave && !S.demos[clave] ? S.poses[clave] ?? null : null;
  refPose.hidden = !p;
  $("ref-frente").classList.toggle("con-pose", !!p);
  poner($("ref-pie"), p ? "Así se ve en tu cámara" : "Imagen de la seña");
  if (p === S.poseActual) return;
  S.poseActual = p;
  cancelAnimationFrame(rafPose);
  tPose = performance.now();
  if (p) dibujarPose();
}

function dibujarPose() {
  const p = S.poseActual, W = refPose.width, H = refPose.height;
  if (!p) return;
  if (W < 2) { rafPose = requestAnimationFrame(dibujarPose); return; }   // recién mostrado: el ResizeObserver aún no midió
  const n = p.cuadros.length;
  const c = p.cuadros[n > 1 ? Math.floor(((performance.now() - tPose) / 1000) * p.fps) % n : 0];
  const lado = Math.min(W, H) * 0.84, x0 = (W - lado) / 2, y0 = (H - lado) / 2 + lado * 0.03;
  const k = lado / 100;
  const colores = S.coloresMano;
  pincelPose.clearRect(0, 0, W, H);
  pincelPose.lineCap = "round";
  pincelPose.lineJoin = "round";
  if (n > 1) {                                       // el trazo completo, tenue: por dónde pasa la yema
    pincelPose.strokeStyle = colores.Der;
    pincelPose.globalAlpha = 0.35;
    pincelPose.lineWidth = 1.6 * k;
    pincelPose.beginPath();
    p.cuadros.forEach((q, i) => pincelPose[i ? "lineTo" : "moveTo"](x0 + q[2 * p.punto] * lado, y0 + q[2 * p.punto + 1] * lado));
    pincelPose.stroke();
    pincelPose.globalAlpha = 1;
  }
  pincelPose.strokeStyle = colores.hueso;
  pincelPose.lineWidth = 2.4 * k;
  pincelPose.beginPath();
  for (const [a, b] of S.conexiones) {
    pincelPose.moveTo(x0 + c[2 * a] * lado, y0 + c[2 * a + 1] * lado);
    pincelPose.lineTo(x0 + c[2 * b] * lado, y0 + c[2 * b + 1] * lado);
  }
  pincelPose.stroke();
  pincelPose.fillStyle = colores.Der;
  for (let i = 0; i < 21; i++) {
    pincelPose.beginPath();
    pincelPose.arc(x0 + c[2 * i] * lado, y0 + c[2 * i + 1] * lado, (PUNTAS.has(i) ? 3.4 : 2.4) * k, 0, Math.PI * 2);
    pincelPose.fill();
  }
  if (n > 1) rafPose = requestAnimationFrame(dibujarPose);
}

// Demostración: clip de la seña en bucle. Python: tramo del video original (ui_panel.demostraciones, entre inicio y fin); web: clip
// chico de pagina_dinamica/video/ (python/exportar_clips.py, ya cortado)
export function mostrarDemo(clave) {
  mostrarPose(clave);
  const d = practica.activa && clave ? S.demos[clave] : null;
  $("ref-demo").hidden = !d;
  $("ref-frente").classList.toggle("con-demo", !!d);
  $("ref-frente").classList.toggle("demo-cuadrado", !!d?.cuadrado);        // clip de la versión web: 320 x 320, junto al texto
  $("ref-demo").classList.toggle("cuadrado", !!d?.cuadrado);
  if (!d) {
    demo.pause();
    demoActual = null;
    return;
  }
  if (demoActual === d) return;
  demoActual = d;
  if (demo.getAttribute("src") !== d.url) demo.src = d.url;   // mismo video (alfabeto): solo se salta al tramo
  if (demo.readyState >= 1) demo.currentTime = d.inicio;
  demo.muted = true;                                          // iOS Safari solo reproduce solo, dentro de la tarjeta, un video mudo
  demo.play().catch(() => { /* el navegador puede bloquear la reproducción hasta que haya un clic */ });
}

export function actualizarReferencia() {
  const obj = objetivo();
  mostrarDemo(obj);
  if (practica.modo === "gestos") return referenciaGesto(obj);
  const g = S.guia[obj];
  if (practica.modo === "palabras") pintarFichas();
  if (!g) return;
  const conMovimiento = !!g.mov;
  $("ref-letra").removeAttribute("data-largo");
  poner($("ref-letra"), nombreSena(obj));
  poner($("ref-nombre"), obj.length > 1 ? nombreSena(obj) : obj === "?" ? "Pregunta (?)" : `Letra ${obj}`);
  atributo($("ref-tipo"), "data-tipo", conMovimiento ? "movimiento" : "estatica");
  poner($("ref-tipo"), conMovimiento ? "Con movimiento" : "Estática");
  poner($("ref-desc"), g.desc);
  poner($("ref-mov"), conMovimiento ? g.mov : `Sostenla quieta ${S.segundos.toLocaleString("es-MX")}\u00a0s`);
}

function referenciaGesto(g) {
  atributo($("ref-tipo"), "data-tipo", "dinamica");
  poner($("ref-tipo"), "Dinámica");
  $("ref-letra").setAttribute("data-largo", "");
  poner($("ref-letra"), g ? textoGesto(g) : "—");
  poner($("ref-nombre"), g ? textoGesto(g) : "Sin frases");
  poner($("ref-desc"), g ? (S.demos[g] ? "Mira el video: la seña completa, normal y luego lenta."
                               : "Seña en movimiento, comparada con las ejecuciones de los videos del dataset.")
    : "Extrae videos con video_extractor.py para practicar frases.");
  poner($("ref-mov"), "Empieza con las manos abajo, haz el movimiento completo y continuo frente a la cámara " +
    "y vuelve a bajarlas: al bajarlas se evalúa.");
}

export function iniciarReferencia() {
  refPose = $("ref-pose");
  pincelPose = refPose.getContext("2d");
  demo = $("demo-video");
  new ResizeObserver(() => {                         // tamaño del canvas solo al cambiar el de la tarjeta
    const r = refPose.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    refPose.width = Math.max(1, Math.round(r.width * dpr));
    refPose.height = Math.max(1, Math.round(r.height * dpr));
    if (S.poseActual && S.poseActual.cuadros.length === 1) dibujarPose();
  }).observe(refPose);
  demo.addEventListener("loadedmetadata", () => { if (demoActual) demo.currentTime = demoActual.inicio; });
  demo.addEventListener("timeupdate", () => {
    if (demoActual && (demo.currentTime >= demoActual.fin || demo.currentTime < demoActual.inicio - 0.5)) {
      demo.currentTime = demoActual.inicio;
    }
  });
  $("demo-lento").addEventListener("click", () => {
    const lento = $("demo-lento").getAttribute("aria-pressed") !== "true";
    $("demo-lento").setAttribute("aria-pressed", String(lento));
    demo.defaultPlaybackRate = demo.playbackRate = lento ? 0.5 : 1;   // default: se conserva al cambiar de video
    demo.play().catch(() => {});
  });
  bus.addEventListener("tema", () => { if (S.poseActual) dibujarPose(); });                // otros colores de mano
  bus.addEventListener("velocidad", () => { if (practica.activa) actualizarReferencia(); }); // «Sostenla quieta N s»
}
