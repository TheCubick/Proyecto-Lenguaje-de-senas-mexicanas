// Traductor LSM: cliente web. Muestra el video de la cámara que transmite el motor (/video_feed, MJPEG), recibe
// por WebSocket el estado JSON de server.py (señas, texto, rostro y coordenadas de las manos), dibuja el esqueleto
// en un <canvas> encima del video y manda las acciones de botones y teclado. El reconocimiento vive en Python; aquí solo se presenta y,
// en el Modo Práctica, se compara lo que llega con la seña elegida.
"use strict";

const $ = (id) => document.getElementById(id);

// Dónde corre el reconocimiento: con server.py (localhost) por WebSocket; publicado (Vercel u otro hosting estático)
// o con ?motor=navegador, en este mismo navegador (web/motor/motor.js, MediaPipe en JS). La interfaz es la misma.
const MOTOR_LOCAL = new URLSearchParams(location.search).get("motor") === "navegador"
  || !["localhost", "127.0.0.1"].includes(location.hostname);
let MotorLocal = null;                                     // clase de web/motor/motor.js (se importa al conectar)
if (MOTOR_LOCAL) {                                         // la cámara llega como MediaStream: <video> en lugar de <img>
  const img = $("video");
  const v = Object.assign(document.createElement("video"), { id: img.id, className: img.className, muted: true, playsInline: true, autoplay: true });
  v.setAttribute("aria-label", img.alt);
  img.replaceWith(v);
  // static/sw.js: el segundo arranque no vuelve a bajar los ~25 MB. ?sw=0 lo quita y vacía las cachés (depurar)
  if ("serviceWorker" in navigator) {
    if (new URLSearchParams(location.search).get("sw") === "0") {
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
      caches.keys().then((ks) => ks.forEach((k) => caches.delete(k)));
    } else navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}
// Sin servidor no hay nada que apagar (Apagar dejaba la pantalla muerta): en su lugar va Voltear cámara
$("btn-detener").hidden = MOTOR_LOCAL;
const MOVIL = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);   // mismo criterio que web/motor/motor.js
const LADOS = ["Izq", "Der"];
const NOMBRE_LADO = { Izq: "Mano izquierda", Der: "Mano derecha" };
const CIRCUNFERENCIA = 2 * Math.PI * 104;
const CEJAS_MIN = 0.95, CEJAS_MAX = 1.20;     // rango del medidor de cejas
const PALABRAS = ["SOL", "OSO", "MAMA", "CASA", "AGUA", "HOLA", "LUNA", "AMIGO", "FELIZ", "GRACIAS", "NIÑO",
                  "JUEGO", "QUESO", "KIWI", "MEXICO", "QUEJA", "ZANJA"];
// Niveles de dificultad (Práctica): frases por número de palabras; deletreo por largo y letras con movimiento
// 4 y 5: letras con movimiento y números del dataset, aparte (al traducir no se escriben como frase: gestos.py)
const NIVELES = { 1: "Básico", 2: "Intermedio", 3: "Avanzado", 4: "Letras con movimiento", 5: "Números" };
const VELOCIDADES = [1.5, 1, 0.7];                  // s del hold-to-type: Lenta / Normal / Rápida

const ICONOS = {
  neutro: '<circle cx="12" cy="12" r="10"/><path d="M8 15h8"/><path d="M9 9h.01M15 9h.01"/>',
  pregunta: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  negacion: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
  afirmacion: '<circle cx="12" cy="12" r="10"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  calibrando: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/>',
  sinrostro: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="m8 8 8 8"/>',
  tapado: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.4 10.4 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>',
};

// modo facial -> [título, explicación, icono]
const MODOS = {
  SIN_ROSTRO: ["Sin rostro", "Colócate de frente a la cámara", "sinrostro"],
  TAPADO: ["Cara tapada", "Una mano cubre la cara: gestos en pausa", "tapado"],
  CALIBRANDO: ["Calibrando", "Mantén la cara neutra un momento", "calibrando"],
  NEUTRO: ["Neutro", "Cejas = ? · negar = borrar · asentir = confirmar", "neutro"],
  CEJAS: ["Pregunta", "Mantén las cejas arriba…", "pregunta"],
  PREGUNTA: ["Pregunta", "Se agregó «?» al texto", "pregunta"],
  NEGACION: ["Negación", "Se borró la última letra", "negacion"],
  AFIRMACION: ["Afirmación", "Palabra confirmada", "afirmacion"],
  APAGADO: ["Rostro apagado", "Enciéndelo para usar cejas (?), negar y asentir", "sinrostro"],
};

const VOZ = { lista: "Voz activa", silenciada: "Voz apagada", iniciando: "Iniciando voz", desactivada: "Voz apagada",
              "no disponible": "Sin voz" };

let socket = null;
let detenido = false;
let guia = {};                 // clave -> {clave, desc, mov, li}
let claves = [];               // orden del alfabeto (para la tira de práctica)
let bases = {};                // seña con movimiento -> configuraciones base (J <- I, Y)
let gestos = [];               // palabras y frases con muestras en dataset/ (práctica dinámica)
let diagGesto = null;          // última evaluación del reconocedor de frases: { texto, tono }
let segundos = VELOCIDADES.includes(Number(leer("lsm-velocidad"))) ? Number(leer("lsm-velocidad")) : 1;
let vozActiva = leer("lsm-voz") !== "off";    // preferencia de la persona (se manda al motor al conectar)
let pausado = false;                                 // cámara en pausa (botón Pausar / Iniciar)
let demos = {};                                      // clave -> {url, inicio, fin}: clip de cómo se hace
let umbralCejas = 1.08;
let textoPrevio = null;
let estadoPrevio = null;
let motorListo = false;        // ya llegó un estado del motor en esta conexión
let errorMotor = false;        // el motor reportó un error (sin cámara, señal perdida)
let estadoVideo = "pendiente"; // "pendiente" | "lista" (llega el MJPEG) | "esqueleto" (sin video)
let conexiones = [];           // huesos de la mano: pares de índices (llegan en config)
let coloresMano = {};          // colores del esqueleto según el tema
let ultimo = null;             // último estado recibido (lo dibuja requestAnimationFrame)
let dibujado = null;           // último estado ya dibujado
let latencia = null;           // ms desde la captura hasta el dibujo (media móvil)
let tLatencia = 0;
let nMedido = null;            // número de fotograma de la última medición de latencia
let camaraPedida = null;       // a qué cámara se pidió voltear (si vuelve la otra, el equipo no tiene esa)
let rostroPref = leer("lsm-rostro") !== "off";       // rastreo facial guardado (solo motor del navegador)
let relacion = null;           // ancho / alto del fotograma (--ar del visor)
let poses = {};                // clave -> {fps, punto, cuadros}: pose de la seña sin video de demostración (web)
let poseActual = null;         // la que se dibuja en la tarjeta de referencia

// ---------- utilidades ----------
function poner(el, texto) {
  if (el.textContent !== texto) el.textContent = texto;
}
function atributo(el, nombre, valor) {
  if (el.getAttribute(nombre) !== valor) el.setAttribute(nombre, valor);
}
function guardar(clave, valor) {
  try { localStorage.setItem(clave, valor); } catch (_) { /* almacenamiento bloqueado: solo esta sesión */ }
}
function leer(clave) {
  try { return localStorage.getItem(clave); } catch (_) { return null; }
}
function reiniciarAnimacion(el, clase) {
  el.classList.remove(clase);
  void el.offsetWidth;
  el.classList.add(clase);
}
function enviar(accion) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ accion }));
}
function aviso(texto, error = false, conIniciar = false) {
  const el = $("aviso");
  el.hidden = texto === null;
  el.classList.toggle("error", error);
  el.classList.toggle("pausa", conIniciar && !error);
  $("aviso-iniciar").hidden = !conIniciar;
  poner($("aviso-iniciar").lastElementChild, error ? "Reintentar" : "Iniciar cámara");
  if (texto !== null) poner($("aviso-texto"), texto);
}
function nombreSena(s) {
  return s === "ESPACIO" ? "Espacio" : s === "BORRAR" ? "Borrar" : s;
}
function textoGesto(id) {                // "mi_nombre_es" -> "MI NOMBRE ES"
  return id.replaceAll("_", " ").toUpperCase();
}
// Fase de color del hold-to-type: 0-50 % neutro, 50-99 % procesando, 100 % éxito
function fase(estado, progreso) {
  if (estado === "registrada") return "listo";
  if (estado === "sostener") return progreso >= 100 ? "listo" : progreso >= 50 ? "medio" : "bajo";
  if (estado === "pose" || estado === "mover") return "pose";
  return "nada";
}

// ---------- tema claro / oscuro ----------
function aplicarTema(tema) {
  document.documentElement.dataset.theme = tema;
  $("meta-tema").content = tema === "light" ? "#edf1f8" : "#090c13";     // barra del sistema / ventana instalada
  const b = $("btn-tema");
  b.setAttribute("aria-checked", String(tema === "dark"));
  b.setAttribute("aria-label", tema === "dark" ? "Tema oscuro" : "Tema claro");
  guardar("lsm-tema", tema);
  const css = getComputedStyle(document.documentElement);
  coloresMano = { Izq: css.getPropertyValue("--izq").trim(), Der: css.getPropertyValue("--der").trim(),
                  exito: css.getPropertyValue("--verde").trim(), hueso: css.getPropertyValue("--suave").trim() };
  dibujado = null;                                    // redibujar el esqueleto con los colores nuevos
  if (poseActual) dibujarPose();
}
// Interruptor de voz: al activarla el motor dice "Voz activada" (sirve de prueba de bocinas)
function enviarJSON(obj) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(obj));
}
function alternarVoz() {
  vozActiva = !vozActiva;
  guardar("lsm-voz", vozActiva ? "on" : "off");
  $("voz").setAttribute("aria-pressed", String(vozActiva));
  enviarJSON({ accion: "VOZ", activa: vozActiva, anunciar: true });
  reiniciarAnimacion($("voz"), "sube");
}
$("voz").addEventListener("click", alternarVoz);
$("voz").setAttribute("aria-pressed", String(vozActiva));

// Preferencias que viven en el navegador y se mandan al motor en cada conexión (y al reanudar la cámara)
function enviarPreferencias() {
  enviarJSON({ accion: "VOZ", activa: vozActiva, anunciar: false });
  enviarJSON({ accion: "VELOCIDAD", segundos });
  // preferencia: el modo rendimiento la guarda para cuando se apague, sin encender el rostro
  if (MOTOR_LOCAL) enviarJSON({ accion: "ROSTRO", activo: rostroPref, preferencia: true });
}

// Interruptores del motor del navegador. Muestran lo que el motor reporta en cada estado (e.navegador): el modo
// rendimiento puede apagar el rostro o encenderse solo
// - Rostro: apagarlo ahorra el Face Landmarker en equipos de gama baja (se pierden ?, negar y asentir)
// - Modo rendimiento: 1 mano, sin rostro y la interfaz con aire (web/motor/motor.js)
function marcarRostro(activo) {
  const b = $("btn-rostro");
  if (b.getAttribute("aria-checked") === String(activo)) return;
  b.setAttribute("aria-checked", String(activo));
  b.title = activo ? "Apagar el rastreo facial (ahorra batería y FPS en equipos lentos)" : "Encender el rastreo facial";
}
function marcarRendimiento(activo) {
  atributo($("btn-rendimiento"), "aria-checked", String(activo));
}
$("btn-rostro").hidden = !MOTOR_LOCAL;                // con Python el rostro siempre se procesa
$("ajuste-rendimiento").hidden = !MOTOR_LOCAL;
$("btn-rostro").addEventListener("click", () => {
  const activo = $("btn-rostro").getAttribute("aria-checked") !== "true";
  rostroPref = activo;
  guardar("lsm-rostro", activo ? "on" : "off");
  marcarRostro(activo);
  enviarJSON({ accion: "ROSTRO", activo });
});
$("btn-rendimiento").addEventListener("click", () => {
  const activo = $("btn-rendimiento").getAttribute("aria-checked") !== "true";
  marcarRendimiento(activo);
  enviarJSON({ accion: "RENDIMIENTO", activo });
});
marcarRostro(rostroPref);

// ---------- velocidad del hold-to-type (vista Traducir) ----------
function elegirVelocidad(s) {
  segundos = s;
  guardar("lsm-velocidad", String(s));
  for (const b of $("velocidad").children) b.setAttribute("aria-checked", String(Number(b.dataset.segundos) === s));
  poner($("velocidad-ayuda"), `Sostén la seña quieta ${s.toLocaleString("es-MX")} s`);
  enviarJSON({ accion: "VELOCIDAD", segundos: s });
  if (practica.activa) actualizarReferencia();
}
for (const b of $("velocidad").children) b.addEventListener("click", () => elegirVelocidad(Number(b.dataset.segundos)));

$("btn-tema").addEventListener("click", () =>
  aplicarTema(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
aplicarTema(document.documentElement.dataset.theme === "light" ? "light" : "dark");

// ---------- conexión ----------
function actualizarAviso() {
  if (errorMotor) return;                             // el mensaje de error del motor se queda a la vista
  if (pausado) {
    aviso("Cámara en pausa. El texto y tu práctica se conservan.", false, true);
    return;
  }
  if (!motorListo) aviso("Conectando con el motor de reconocimiento…");
  else if (estadoVideo === "pendiente") aviso("Cargando el video de la cámara…");
  else aviso(null);
}

function conectar() {
  if (MOTOR_LOCAL && !MotorLocal) {
    aviso("Cargando el motor de reconocimiento…");
    import("/web/motor/motor.js")
      .then((m) => { MotorLocal = m.MotorLocal; conectar(); })
      .catch(() => aviso("No se pudo cargar el motor. Revisa la conexión y recarga la página.", true));
    return;
  }
  socket = MOTOR_LOCAL ? new MotorLocal() : new WebSocket(`ws://${location.host}/ws`);
  socket.onopen = () => {
    errorMotor = false;
    atributo($("conexion"), "data-conexion", "vivo");
    poner($("conexion-texto"), "En vivo");
    enviarPreferencias();
    actualizarAviso();
  };
  socket.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.tipo === "estado") return mostrarEstado(msg);
    if (msg.tipo === "config") return configurar(msg);
    if (msg.tipo === "pausa") return mostrarPausa();
    if (msg.tipo === "cargando") return aviso(msg.mensaje);   // motor en el navegador: descargando modelos
    if (msg.tipo === "error") {
      errorMotor = true;
      marcarMotor(true);                                // el botón Iniciar sirve para reintentar
      $("btn-voltear").disabled = false;
      atributo($("conexion"), "data-conexion", "error");
      poner($("conexion-texto"), "Sin cámara");
      aviso(msg.mensaje, true, true);
    }
  };
  socket.onclose = () => {
    motorListo = false;
    ultimo = null;
    limpiarEsqueleto();
    detenerVideo();                     // se reabre al reconectar (el servidor pudo reiniciarse)
    if (detenido) {
      atributo($("conexion"), "data-conexion", "error");
      poner($("conexion-texto"), "Detenido");
      aviso("Traductor apagado. La cámara está apagada; ya puedes cerrar esta pestaña.", true);
      return;
    }
    atributo($("conexion"), "data-conexion", "conectando");
    poner($("conexion-texto"), "Reconectando");
    aviso("Conexión perdida con el servidor. Reintentando…");
    setTimeout(conectar, 1000);
  };
}

// ---------- video del motor (MJPEG por /video_feed) ----------
// Python es el único dueño de la cámara (en Windows el navegador no puede abrirla a la vez). El <img> consume el
// flujo multipart que manda server.py; el esqueleto se dibuja encima con las coordenadas del WebSocket.
const video = $("video");

function iniciarVideo() {
  estadoVideo = "pendiente";
  actualizarAviso();
  if (MOTOR_LOCAL) {                                // la misma cámara que procesa el motor del navegador
    video.srcObject = socket.stream;
    video.play().catch(() => {});
    marcarCamara();
    return;
  }
  video.src = `/video_feed?t=${Date.now()}`;       // parámetro nuevo: nunca reutilizar un flujo cerrado de caché
}

// Un flujo MJPEG no dispara "load" de forma fiable en todos los navegadores: el primer fotograma se detecta en
// el bucle de dibujo (naturalWidth > 0). Si la petición falla (503, servidor caído), salta "error".
video.addEventListener("error", () => {
  if (video.getAttribute("src")) soloEsqueleto("No llega el video del motor: solo esqueleto");
});

function revisarVideo() {
  if (estadoVideo === "pendiente" && (video.naturalWidth || video.videoWidth) > 0) {
    estadoVideo = "lista";
    $("lienzo").classList.remove("solo-esqueleto");
    $("lienzo").classList.add("con-video");
    $("modo-esqueleto").hidden = true;
    actualizarAviso();
  }
}

function soloEsqueleto(motivo) {
  estadoVideo = "esqueleto";
  $("lienzo").classList.remove("con-video");
  $("lienzo").classList.add("solo-esqueleto");
  poner($("modo-esqueleto-texto"), motivo);
  $("modo-esqueleto").hidden = false;
  actualizarAviso();
}

// Cámara frontal (la capa de video + esqueleto se ve espejada, como un espejo) o trasera (vista real, sin espejo).
// La clase .trasera del visor es la ÚNICA decisión de espejo: la usan el CSS de .capa-camara y enPantalla(). El motor
// espeja antes de MediaPipe con las dos cámaras: Izq / Der son siempre las manos reales de quien seña frente a la
// cámara (con la trasera, la persona a la que apuntas)
function marcarCamara() {
  const trasera = socket.camara === "environment";
  $("lienzo").classList.toggle("trasera", trasera);
  const b = $("btn-voltear");
  if (camaraPedida && socket.camara !== camaraPedida) {
    sinOtraCamara = true;                           // se pidió la otra y volvió la misma: no hay dos cámaras útiles
    console.info("[cámara] este equipo no abrió la cámara", camaraPedida);
  }
  camaraPedida = null;
  b.disabled = false;
  const etiqueta = trasera ? "Cambiar a la cámara frontal" : "Cambiar a la cámara trasera";
  b.setAttribute("aria-label", etiqueta);
  b.title = etiqueta;
  dibujado = null;
}
let sinOtraCamara = false;
$("btn-voltear").hidden = true;                      // aparece cuando el motor del navegador cuenta 2+ cámaras (mostrarEstado)
$("btn-voltear").addEventListener("click", () => {
  if (!MOTOR_LOCAL || !motorListo || pausado || errorMotor) return;
  $("btn-voltear").disabled = true;
  camaraPedida = socket.camara === "user" ? "environment" : "user";
  motorListo = false;                               // el próximo estado vuelve a enganchar el video (otro stream)
  ultimo = null;
  limpiarEsqueleto();
  detenerVideo();
  aviso("Cambiando de cámara…");
  enviar("VOLTEAR");
});

function detenerVideo() {
  video.removeAttribute("src");                     // cierra la conexión del flujo
  if (MOTOR_LOCAL) video.srcObject = null;
  $("lienzo").classList.remove("con-video", "solo-esqueleto");
  $("modo-esqueleto").hidden = true;
  estadoVideo = "pendiente";
}

// ---------- esqueleto en el canvas ----------
const esqueleto = $("esqueleto");
const pincel = esqueleto.getContext("2d");
const PUNTAS = new Set([4, 8, 12, 16, 20]);

// Solo con el ResizeObserver (nunca por fotograma). Móvil: densidad topada a 1.5 (un lienzo 3x cuesta 4x pintarlo)
function ajustarLienzo() {
  const r = esqueleto.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, MOVIL ? 1.5 : Infinity);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (esqueleto.width !== w || esqueleto.height !== h) {
    esqueleto.width = w;
    esqueleto.height = h;
    dibujado = null;
  }
}
new ResizeObserver(ajustarLienzo).observe($("lienzo"));

function limpiarEsqueleto() {
  pincel.clearRect(0, 0, esqueleto.width, esqueleto.height);
  dibujado = null;
}

// Profundidad relativa a la muñeca (negativa = más cerca de la cámara) -> tamaño de las articulaciones
function factorProfundidad(z) {
  return Math.min(1.5, Math.max(0.75, 1 - z * 3));
}

// Encuadre: coordenadas normalizadas de la imagen ESPEJADA (las de MediaPipe) -> fracción de la capa, que es el
// fotograma SIN espejar (fx = ax + bx·x, bx < 0) recortado como el object-fit: cover del video (en el móvil el visor
// tiene alto fijo). El canvas y el video están dentro de .capa-camara y el CSS espeja la capa ENTERA o nada: video y
// esqueleto llevan siempre la misma transformación. En escritorio el visor tiene la proporción del fotograma
const encuadre = { ax: 1, bx: -1, ay: 0, by: 1 };
function calcularEncuadre(tamano) {
  const W = esqueleto.width, H = esqueleto.height, [iw, ih] = tamano;
  const s = Math.max(W / iw, H / ih), bx = (iw * s) / W, by = (ih * s) / H;
  encuadre.bx = -bx;                                 // sin espejar: 1 - x
  encuadre.ax = (1 + bx) / 2;
  encuadre.by = by;
  encuadre.ay = (1 - by) / 2;
}
// x de la capa -> x en pantalla, para lo que va fuera de la capa (etiquetas de cada mano: texto legible)
function enPantalla(x) {
  return $("lienzo").classList.contains("trasera") ? x : 1 - x;
}

const XY = new Float32Array(42);                     // 21 puntos de una mano en píxeles del lienzo (sin arrays por cuadro)

function dibujarEsqueleto(e) {
  const W = esqueleto.width, H = esqueleto.height;
  const k = Math.max(1, W / 640);                    // grosores proporcionales al tamaño en pantalla
  calcularEncuadre(e.tamano);
  const { ax, bx, ay, by } = encuadre;
  pincel.clearRect(0, 0, W, H);
  pincel.lineCap = "round";
  pincel.lineJoin = "round";
  for (const l of LADOS) {
    const m = e.manos[l];
    if (!m.puntos) continue;
    const color = m.estado === "registrada" ? coloresMano.exito : coloresMano[l];
    for (let i = 0; i < 21; i++) {
      XY[2 * i] = (ax + bx * m.puntos[i][0]) * W;
      XY[2 * i + 1] = (ay + by * m.puntos[i][1]) * H;
    }

    // Estela del trazo (J, Z, ?, vaivenes): tenue y fina al inicio, intensa al final
    if (m.estela && m.estela.length > 1) {
      pincel.strokeStyle = color;
      for (let i = 1; i < m.estela.length; i++) {
        const f = i / m.estela.length, p = m.estela[i - 1], q = m.estela[i];
        pincel.globalAlpha = 0.12 + 0.68 * f;
        pincel.lineWidth = (1 + 3 * f) * k;
        pincel.beginPath();
        pincel.moveTo((ax + bx * p[0]) * W, (ay + by * p[1]) * H);
        pincel.lineTo((ax + bx * q[0]) * W, (ay + by * q[1]) * H);
        pincel.stroke();
      }
      pincel.globalAlpha = 1;
    }

    // Huesos: trazo claro translúcido con un halo del color de la mano (sin halo en el móvil: shadowBlur es lo más
    // caro de pintar en GPUs de gama baja)
    pincel.save();
    if (!MOVIL) {
      pincel.shadowColor = color;
      pincel.shadowBlur = 10 * k;
    }
    pincel.strokeStyle = "rgba(238, 242, 250, 0.72)";
    pincel.lineWidth = 2.2 * k;
    pincel.beginPath();
    for (let j = 0; j < conexiones.length; j++) {
      const a = conexiones[j][0], b = conexiones[j][1];
      pincel.moveTo(XY[2 * a], XY[2 * a + 1]);
      pincel.lineTo(XY[2 * b], XY[2 * b + 1]);
    }
    pincel.stroke();
    pincel.restore();

    // Articulaciones: puntos del color de la mano; las yemas, más grandes y con un aro
    pincel.fillStyle = color;
    pincel.strokeStyle = color;
    for (let i = 0; i < 21; i++) {
      const x = XY[2 * i], y = XY[2 * i + 1], z = m.puntos[i][2];
      const r = (PUNTAS.has(i) ? 4.2 : 2.8) * k * factorProfundidad(z);
      pincel.beginPath();
      pincel.arc(x, y, r, 0, Math.PI * 2);
      pincel.fill();
      if (PUNTAS.has(i)) {
        pincel.globalAlpha = 0.45;
        pincel.lineWidth = 1.2 * k;
        pincel.beginPath();
        pincel.arc(x, y, r + 3.2 * k, 0, Math.PI * 2);
        pincel.stroke();
        pincel.globalAlpha = 1;
      }
    }
  }
}

// Bucle de dibujo: solo redibuja cuando llegó un estado nuevo (o cambió el tamaño o el tema)
function cuadro() {
  requestAnimationFrame(cuadro);
  revisarVideo();
  if (!ultimo || ultimo === dibujado) return;
  dibujarEsqueleto(ultimo);
  if (ultimo.tiempos && ultimo.tiempos.n !== nMedido) {   // una medición por estado, no por redibujo
    nMedido = ultimo.tiempos.n;
    const l = Date.now() - ultimo.tiempos.captura_ms;   // captura -> dibujo (mismo reloj: misma computadora)
    if (l >= 0 && l < 5000) latencia = latencia === null ? l : latencia * 0.9 + l * 0.1;
    const ahora = performance.now();
    if (ahora - tLatencia > 250 && latencia !== null) {   // texto 4 veces por segundo: legible, sin parpadeo
      tLatencia = ahora;
      poner($("latencia"), String(Math.round(latencia)));
      const t = ultimo.tiempos;
      $("rendimiento").title = `Latencia captura → dibujo: ${Math.round(latencia)} ms · proceso: ${t.proceso_ms} ms ` +
        `(manos ${t.manos_ms}, rostro ${t.rostro_ms}, motor ${t.motor_ms}) · fotogramas viejos descartados: ${t.descartados}`;
    }
  }
  dibujado = ultimo;
}
requestAnimationFrame(cuadro);

// ---------- configuración (una vez por conexión) ----------
function configurar(cfg) {
  umbralCejas = cfg.umbral_cejas;
  bases = cfg.bases;
  demos = cfg.demos ?? {};
  poses = cfg.poses ?? {};
  conexiones = cfg.conexiones;
  $("cejas-umbral").style.left = `${fraccionCejas(umbralCejas) * 100}%`;
  const lista = $("guia-lista");
  lista.textContent = "";
  guia = {};
  claves = cfg.guia.map((g) => g.clave);
  for (const g of cfg.guia) {
    const li = document.createElement("li");
    if (g.mov) li.className = "dinamica";
    const clave = document.createElement("span");
    clave.className = "guia-clave";
    clave.textContent = nombreSena(g.clave);
    const desc = document.createElement("span");
    desc.className = "guia-desc";
    desc.textContent = g.desc;
    if (g.mov) {
      const mov = document.createElement("small");
      mov.textContent = g.mov;
      desc.append(mov);
    }
    li.append(clave, desc);
    // Tocar una letra la practica; con teclado: Tab hasta ella y Enter o Espacio (un <li> no hace click solo)
    li.tabIndex = 0;
    li.setAttribute("role", "button");
    li.addEventListener("click", () => { abrirGuia(false); practicarLetra(g.clave); });
    li.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      ev.preventDefault();                                  // Espacio no desplaza la lista
      ev.stopPropagation();                                 // ni escribe un espacio en el traductor
      li.click();
    });
    lista.append(li);
    guia[g.clave] = { ...g, li };
  }
  construirTira();
  construirChips();                     // los niveles del deletreo dependen de qué letras llevan movimiento
  gestos = cfg.gestos ?? [];
  if (!gestos.includes(practica.gesto)) practica.gesto = gestos[0] ?? null;
  construirChipsGestos();
  actualizarReferencia();
  sincronizarGesto();                   // en cada conexión: el motor pudo reiniciarse sin objetivo
}

function fraccionCejas(r) {
  return Math.min(1, Math.max(0, (r - CEJAS_MIN) / (CEJAS_MAX - CEJAS_MIN)));
}

// ---------- estado de cada frame ----------
function textoEstado(e) {
  switch (e.estado) {
    case "registrada": return "Registrada";
    case "sostener": return `Mantén la seña quieta · ${Math.round(e.progreso)} %`;
    case "mover": return "En movimiento: haz el trazo o sostenla quieta";
    case "pose": return `Mueve la mano para escribir ${e.sena}`;
    default: return "Muestra una seña a la cámara con cualquier mano";
  }
}

function mostrarEstado(e) {
  // --- Primer estado de esta conexión: el motor ya tiene la cámara; se pide su video ---
  ultimo = e;
  if (pausado || errorMotor) {                         // la cámara volvió (Iniciar)
    pausado = false;
    errorMotor = false;
    marcarMotor(false);
    atributo($("conexion"), "data-conexion", "vivo");
    poner($("conexion-texto"), "En vivo");
    enviarPreferencias();
  }
  const ar = (e.tamano[0] / e.tamano[1]).toFixed(4);   // cambia al voltear la cámara o girar el teléfono
  if (ar !== relacion) {
    relacion = ar;
    $("lienzo").style.setProperty("--ar", ar);
  }
  if (!motorListo) {
    motorListo = true;
    if (estadoVideo === "pendiente") iniciarVideo();
    actualizarAviso();
  }
  if (e.navegador) {
    const ocultar = sinOtraCamara || e.navegador.camaras < 2;
    if ($("btn-voltear").hidden !== ocultar) $("btn-voltear").hidden = ocultar;
    marcarRostro(e.navegador.rostro === "activo");
    marcarRendimiento(!!e.navegador.rendimiento);
  }

  // --- Seña principal y anillo ---
  const tarjeta = $("sena");
  const sena = e.sena ?? "–";
  atributo(tarjeta, "data-estado", e.estado);
  atributo(tarjeta, "data-fase", fase(e.estado, e.progreso));
  poner($("letra"), nombreSena(sena));
  $("letra").classList.toggle("larga", sena.length > 1);
  const pct = e.estado === "ninguna" ? 0 : e.progreso;
  $("anillo").style.strokeDashoffset = (CIRCUNFERENCIA * (1 - pct / 100)).toFixed(2);
  if (e.estado === "registrada" && estadoPrevio !== "registrada") reiniciarAnimacion(tarjeta, "pulso");
  estadoPrevio = e.estado;
  const lado = $("lado");
  atributo(lado, "data-lado", e.lado ?? "");
  poner(lado, e.lado ? NOMBRE_LADO[e.lado] : "Sin mano");
  poner($("estado-texto"), textoEstado(e));

  const g = guia[e.sena];
  $("como").hidden = !g;
  if (g) {
    poner($("como-desc"), g.desc);
    const pista = e.lado ? e.manos[e.lado].pista : null;
    poner($("como-mov"), g.mov ? `Movimiento: ${g.mov}` : pista ? `También: ${pista}` : "");
  }
  for (const clave in guia) guia[clave].li.classList.toggle("activa", clave === e.sena);

  // --- Cada mano: tarjeta mini y etiqueta flotante sobre el video ---
  for (const l of LADOS) {
    const m = e.manos[l];
    const mini = $(`mini-${l}`);
    atributo(mini, "data-estado", m.estado);
    mini.classList.toggle("ausente", !m.caja);
    poner(mini.querySelector(".mini-letra"), m.sena ? nombreSena(m.sena) : "–");
    mini.querySelector(".mini-letra").classList.toggle("larga", !!m.sena && m.sena.length > 1);   // Espacio, Borrar
    poner(mini.querySelector(".mini-estado"), !m.caja ? "Sin detectar" : {
      registrada: "Registrada", sostener: "Sosteniendo", mover: "En movimiento", pose: "Haz el trazo",
    }[m.estado] ?? "Detectada");
    mini.querySelector(".mini-barra span").style.width = `${m.estado === "ninguna" ? 0 : m.progreso}%`;

    const chip = $(`chip-${l}`);
    chip.hidden = !m.caja;
    if (m.caja) {
      calcularEncuadre(e.tamano);             // la caja, en el mismo encuadre que el esqueleto
      const { ax, bx, ay, by } = encuadre;
      const x0 = Math.min(enPantalla(ax + bx * m.caja[0]), enPantalla(ax + bx * m.caja[2]));
      const y0 = ay + by * m.caja[1], y1 = ay + by * m.caja[3];
      const abajo = y0 < 0.12;                // sin espacio arriba: la etiqueta va debajo de la mano
      chip.classList.toggle("abajo", abajo);
      chip.style.left = `${Math.min(Math.max(x0, 0), 0.82) * 100}%`;
      chip.style.top = `${(abajo ? Math.min(y1, 0.92) : y0) * 100}%`;
      atributo(chip, "data-estado", m.estado);
      atributo(chip, "data-fase", fase(m.estado, m.progreso));
      poner(chip.querySelector(".chip-letra"), m.sena ? nombreSena(m.sena) : "·");
      chip.querySelector(".chip-barra span").style.width = `${m.progreso}%`;
    }
  }

  // --- Rostro ---
  const r = e.rostro;
  const modo = e.navegador?.rostro === "apagado" ? "APAGADO" : r.modo;
  const [titulo, sub, icono] = MODOS[modo] ?? MODOS.SIN_ROSTRO;
  const rostro = $("rostro");
  if (rostro.getAttribute("data-modo") !== modo) {
    rostro.setAttribute("data-modo", modo);
    $("rostro-svg").innerHTML = ICONOS[icono];
  }
  poner($("rostro-titulo"), titulo);
  poner($("rostro-sub"), sub);
  const carga = r.modo === "CALIBRANDO" ? r.calibracion : r.modo === "CEJAS" ? r.pregunta : null;
  $("rostro-carga").hidden = carga === null;
  if (carga !== null) $("rostro-carga").firstElementChild.style.width = `${carga}%`;
  const conCara = r.cabeza !== null && r.calibracion >= 100 && r.modo !== "TAPADO";
  $("cejas").hidden = !conCara;
  if (conCara) {
    poner($("cejas-valor"), `x${r.cejas.toFixed(2)}`);
    const barra = $("cejas-barra");
    barra.style.width = `${fraccionCejas(r.cejas) * 100}%`;
    barra.classList.toggle("arriba", r.cejas >= umbralCejas);
    const [p, y, ro] = r.cabeza;
    const s = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v);
    poner($("cabeza"), `Cabeceo ${s(p)}° · Giro ${s(y)}° · Inclinación ${s(ro)}°`);
  }

  // --- Subtítulos: lo nuevo entra con una animación breve ---
  if (e.texto !== textoPrevio) {
    const caja = $("texto");
    const cont = $("texto-contenido");
    const crecio = textoPrevio !== null && e.texto.length > textoPrevio.length && e.texto.startsWith(textoPrevio);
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
      nuevo.textContent = e.texto.slice(textoPrevio.length);
      cont.append(textoPrevio, nuevo);
    } else {
      cont.textContent = e.texto;
    }
    caja.classList.toggle("vacio", e.texto.length === 0);
    caja.scrollTop = caja.scrollHeight;
    textoPrevio = e.texto;
  }

  mostrarDiagnosticoGesto(e.gesto, !!e.diagnostico);

  // --- Sistema ---
  poner($("fps"), e.fps.toFixed(0));
  atributo($("voz"), "data-voz", e.voz);
  poner($("voz-texto"), VOZ[e.voz] ?? e.voz);
  const diag = $("diagnostico");
  diag.hidden = !e.diagnostico;
  if (e.diagnostico) poner(diag, e.diagnostico.join("\n"));
  document.querySelector('[data-accion="DIAGNOSTICO"]').classList.toggle("activo", !!e.diagnostico);

  evaluarPractica(e);
}

// =====================================================================================
// Modo Práctica: una letra, una palabra para deletrear o una frase con movimiento (gesto del dataset).
// Letras y deletreo se validan con los registros del hold-to-type; las frases, con el reconocedor de gestos del
// motor (gestos.py), que evalúa el movimiento al bajar las manos y manda el resultado en el estado.
// =====================================================================================
const practica = {
  activa: false,
  modo: "letras",              // "letras" | "palabras" (deletreo) | "gestos" (frases dinámicas)
  letra: "A",
  palabra: PALABRAS[0],
  gesto: null,
  mensajeHasta: 0,             // el resultado de un gesto se queda a la vista hasta este instante (ms)
  indice: 0,
  aciertos: 0,
  racha: 0,
  mejor: Number(leer("lsm-mejor-racha")) || 0,
  ocupada: false,              // durante la celebración no se cuentan registros nuevos
  aleatorio: false,            // letras: al acertar pasa sola a otra letra al azar
  previo: { Izq: { estado: "ninguna", sena: null }, Der: { estado: "ninguna", sena: null } },
  dominadas: new Set(),
};

function objetivo() {
  if (practica.modo === "gestos") return practica.gesto;
  return practica.modo === "letras" ? practica.letra : [...practica.palabra][practica.indice];
}

// El motor solo evalúa gestos mientras haya un objetivo dinámico a la vista
function sincronizarGesto() {
  const obj = practica.activa && practica.modo === "gestos" ? practica.gesto : null;
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ accion: "GESTO", objetivo: obj }));
}

function normalizarPalabra(t) {
  return [...t.toUpperCase()]
    .map((c) => (c === "Ñ" ? c : c.normalize("NFD").replace(/[̀-ͯ]/g, "")))
    .join("").replace(/[^A-ZÑ]/g, "").slice(0, 12);
}

// --- pestañas Traducir / Práctica ---
function cambiarVista(vista) {
  practica.activa = vista === "practica";
  $("tab-traducir").setAttribute("aria-selected", String(!practica.activa));
  $("tab-practica").setAttribute("aria-selected", String(practica.activa));
  document.querySelector(".panel").dataset.vista = vista;
  $("sena").hidden = practica.activa;
  $("rostro").hidden = practica.activa;
  $("practica").hidden = !practica.activa;
  $("tarjeta-video").classList.remove("coincide");
  guardar("lsm-vista", vista);
  if (practica.activa) { actualizarReferencia(); centrarLetra(); } else mostrarDemo(null);
  sincronizarGesto();
}
for (const b of document.querySelectorAll("[data-vista]")) b.addEventListener("click", () => cambiarVista(b.dataset.vista));

// --- letras / palabras ---
function cambiarModo(modo) {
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
for (const b of document.querySelectorAll("[data-modo-practica]")) {
  b.addEventListener("click", () => cambiarModo(b.dataset.modoPractica));
}

function construirTira() {
  const tira = $("tira");
  tira.textContent = "";
  for (const c of claves) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.clave = c;
    b.textContent = c === "ESPACIO" ? "Esp" : c === "BORRAR" ? "Borrar" : c;
    b.title = guia[c].desc;
    b.setAttribute("role", "option");
    if (guia[c].mov) b.classList.add("dinamica");
    b.addEventListener("click", () => elegirLetra(c));
    tira.append(b);
  }
  marcarTira();
}

function marcarTira() {
  for (const b of $("tira").children) {
    b.setAttribute("aria-selected", String(b.dataset.clave === practica.letra));
    b.classList.toggle("dominada", practica.dominadas.has(b.dataset.clave));
  }
}

function centrarLetra() {
  const tira = $("tira");
  const b = tira.querySelector(`[data-clave="${CSS.escape(practica.letra)}"]`);
  if (b) {                                            // centrada; offsetLeft no sirve: se mide desde .app, no desde la tira
    const x = b.getBoundingClientRect().left - tira.getBoundingClientRect().left + tira.scrollLeft;
    tira.scrollTo({ left: x - tira.clientWidth / 2 + b.offsetWidth / 2 });
  }
}

function elegirLetra(c) {
  practica.letra = c;
  marcarTira();
  centrarLetra();
  actualizarReferencia();
}

function practicarLetra(c) {
  if (!practica.activa) cambiarVista("practica");
  if (practica.modo !== "letras") cambiarModo("letras");
  elegirLetra(c);
}

function moverLetra(paso) {
  if (!claves.length) return;
  const i = (claves.indexOf(practica.letra) + paso + claves.length) % claves.length;
  elegirLetra(claves[i]);
}
$("letra-anterior").addEventListener("click", () => moverLetra(-1));
$("letra-siguiente").addEventListener("click", () => moverLetra(1));
// Modo aleatorio: al activarlo salta a una letra al azar y, cada vez que aciertas, a otra (primero las que aún
// no dominas; cuando ya las dominas todas, cualquiera). Solo letras: Espacio, Borrar y ? quedan fuera
function letraAlAzar() {
  const letras = claves.filter((c) => c.length === 1 && c !== "?" && c !== practica.letra);
  const pendientes = letras.filter((c) => !practica.dominadas.has(c));
  const pool = pendientes.length ? pendientes : letras;
  if (pool.length) elegirLetra(pool[Math.floor(Math.random() * pool.length)]);
}
$("letra-azar").addEventListener("click", () => {
  practica.aleatorio = !practica.aleatorio;
  $("letra-azar").setAttribute("aria-pressed", String(practica.aleatorio));
  if (practica.aleatorio) letraAlAzar();
});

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
  const conMovimiento = [...p].filter((c) => guia[c]?.mov).length;
  if (!conMovimiento) return p.length <= 4 ? 1 : 2;
  return conMovimiento === 1 && p.length <= 5 ? 2 : 3;
}
function construirChips() {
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
$("form-palabra").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const p = normalizarPalabra($("input-palabra").value);
  if (!p) return;
  $("input-palabra").value = "";
  $("input-palabra").blur();
  elegirPalabra(p);
});

function nivelGesto(g) {
  if (/^([a-zñ]|ll|rr)$/.test(g)) return 4;            // mismo criterio que gestos.SOLO_DELETREO
  if (/^\d/.test(g)) return 5;
  return Math.min(3, g.split("_").length);
}
function construirChipsGestos() {
  $("sin-gestos").hidden = gestos.length > 0;
  construirNiveles($("chips-gestos"), gestos, nivelGesto, textoGesto, "gesto", elegirGesto,
                   { 1: "una palabra", 2: "dos palabras", 3: "frases completas", 4: "J, K, LL, Ñ, Q, RR, X, Z", 5: "del 0 al trillón" });
  marcarChipsGestos();
}
function marcarChipsGestos() {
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

function pintarFichas() {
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

// --- tarjeta de referencia ---
// Pose de la seña cuando no hay video de demostración: en la versión web los videos de terceros no se publican y la
// tarjeta quedaba con el ícono de relleno. python/exportar_web.py la saca del video del alfabeto con el mismo
// MediaPipe: 21 puntos [x, y] en un cuadro de 0 a 1, espejados como se ve tu mano en la cámara; con movimiento,
// varios cuadros en bucle y el recorrido de la yema que traza (punto)
const refPose = $("ref-pose");
const pincelPose = refPose.getContext("2d");
let tPose = 0, rafPose = 0;
function mostrarPose(clave) {
  const p = practica.activa && clave && !demos[clave] ? poses[clave] ?? null : null;
  refPose.hidden = !p;
  $("ref-frente").classList.toggle("con-pose", !!p);
  poner($("ref-pie"), p ? "Así se ve en tu cámara" : "Imagen de la seña");
  if (p === poseActual) return;
  poseActual = p;
  cancelAnimationFrame(rafPose);
  tPose = performance.now();
  if (p) dibujarPose();
}
function dibujarPose() {
  const p = poseActual, W = refPose.width, H = refPose.height;
  if (!p) return;
  if (W < 2) { rafPose = requestAnimationFrame(dibujarPose); return; }   // recién mostrado: el ResizeObserver aún no midió
  const n = p.cuadros.length;
  const c = p.cuadros[n > 1 ? Math.floor(((performance.now() - tPose) / 1000) * p.fps) % n : 0];
  const lado = Math.min(W, H) * 0.84, x0 = (W - lado) / 2, y0 = (H - lado) / 2 + lado * 0.03;
  const k = lado / 100;
  pincelPose.clearRect(0, 0, W, H);
  pincelPose.lineCap = "round";
  pincelPose.lineJoin = "round";
  if (n > 1) {                                       // el trazo completo, tenue: por dónde pasa la yema
    pincelPose.strokeStyle = coloresMano.Der;
    pincelPose.globalAlpha = 0.35;
    pincelPose.lineWidth = 1.6 * k;
    pincelPose.beginPath();
    p.cuadros.forEach((q, i) => pincelPose[i ? "lineTo" : "moveTo"](x0 + q[2 * p.punto] * lado, y0 + q[2 * p.punto + 1] * lado));
    pincelPose.stroke();
    pincelPose.globalAlpha = 1;
  }
  pincelPose.strokeStyle = coloresMano.hueso;
  pincelPose.lineWidth = 2.4 * k;
  pincelPose.beginPath();
  for (const [a, b] of conexiones) {
    pincelPose.moveTo(x0 + c[2 * a] * lado, y0 + c[2 * a + 1] * lado);
    pincelPose.lineTo(x0 + c[2 * b] * lado, y0 + c[2 * b + 1] * lado);
  }
  pincelPose.stroke();
  pincelPose.fillStyle = coloresMano.Der;
  for (let i = 0; i < 21; i++) {
    pincelPose.beginPath();
    pincelPose.arc(x0 + c[2 * i] * lado, y0 + c[2 * i + 1] * lado, (PUNTAS.has(i) ? 3.4 : 2.4) * k, 0, Math.PI * 2);
    pincelPose.fill();
  }
  if (n > 1) rafPose = requestAnimationFrame(dibujarPose);
}
new ResizeObserver(() => {                           // tamaño del canvas solo al cambiar el de la tarjeta
  const r = refPose.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  refPose.width = Math.max(1, Math.round(r.width * dpr));
  refPose.height = Math.max(1, Math.round(r.height * dpr));
  if (poseActual && poseActual.cuadros.length === 1) dibujarPose();
}).observe(refPose);

// Demostración: clip del video original de la seña (ui_panel.demostraciones), en bucle entre inicio y fin
const demo = $("demo-video");
let demoActual = null;
function mostrarDemo(clave) {
  mostrarPose(clave);
  const d = practica.activa && clave ? demos[clave] : null;
  $("ref-demo").hidden = !d;
  $("ref-frente").classList.toggle("con-demo", !!d);
  if (!d) {
    demo.pause();
    demoActual = null;
    return;
  }
  if (demoActual === d) return;
  demoActual = d;
  if (demo.getAttribute("src") !== d.url) demo.src = d.url;   // mismo video (alfabeto): solo se salta al tramo
  if (demo.readyState >= 1) demo.currentTime = d.inicio;
  demo.play().catch(() => { /* el navegador puede bloquear la reproducción hasta que haya un clic */ });
}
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

function actualizarReferencia() {
  const obj = objetivo();
  mostrarDemo(obj);
  if (practica.modo === "gestos") return referenciaGesto(obj);
  const g = guia[obj];
  if (practica.modo === "palabras") pintarFichas();
  if (!g) return;
  const conMovimiento = !!g.mov;
  $("ref-letra").removeAttribute("data-largo");
  poner($("ref-letra"), nombreSena(obj));
  poner($("ref-nombre"), obj.length > 1 ? nombreSena(obj) : obj === "?" ? "Pregunta (?)" : `Letra ${obj}`);
  atributo($("ref-tipo"), "data-tipo", conMovimiento ? "movimiento" : "estatica");
  poner($("ref-tipo"), conMovimiento ? "Con movimiento" : "Estática");
  poner($("ref-desc"), g.desc);
  poner($("ref-mov"), conMovimiento ? g.mov : `Sostenla quieta ${segundos.toLocaleString("es-MX")} s`);
}

function referenciaGesto(g) {
  atributo($("ref-tipo"), "data-tipo", "dinamica");
  poner($("ref-tipo"), "Dinámica");
  $("ref-letra").setAttribute("data-largo", "");
  poner($("ref-letra"), g ? textoGesto(g) : "—");
  poner($("ref-nombre"), g ? textoGesto(g) : "Sin frases");
  poner($("ref-desc"), g ? (demos[g] ? "Mira el video: la seña completa, normal y luego lenta."
                               : "Seña en movimiento, comparada con las ejecuciones de los videos del dataset.")
    : "Extrae videos con video_extractor.py para practicar frases.");
  poner($("ref-mov"), "Empieza con las manos abajo, haz el movimiento completo y continuo frente a la cámara " +
    "y vuelve a bajarlas: al bajarlas se evalúa.");
}

// --- validación con los datos del WebSocket ---
function evaluarPractica(e) {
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
  const base = manos.find((m) => m.sena && (bases[obj] ?? []).includes(m.sena));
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

// Diagnóstico del reconocedor de frases (calibración): la última evaluación queda a la vista bajo los subtítulos,
// pero solo con el Diagnóstico activo (botón o tecla D). Sin él, solo se ve unos segundos el aviso de «Guardada…»
let avisoHasta = 0;
function mostrarDiagnosticoGesto(g, diagnostico) {
  const el = $("gesto-diag");
  if (!g) { el.hidden = true; return; }
  if (g.aviso) avisoHasta = Date.now() + 5000;
  const r = g.resultado;
  if (r && !r.mejor) {
    diagGesto = { tono: "no", texto: `Gesto descartado: ${r.motivo} · cierre: ${r.cierre}` };
  } else if (r && r.objetivo) {                 // práctica: cuenta si el objetivo quedó como el más cercano
    diagGesto = { tono: r.acierto ? "ok" : "no",
      texto: `Candidato: ${textoGesto(r.mejor)} | Dist: ${r.distancia.toFixed(2)} | Objetivo: ${textoGesto(r.objetivo)} ` +
             `(${r.distancia_objetivo.toFixed(2)}) | Estado: ${r.acierto ? "ACEPTADA" : "RECHAZADA, " + r.motivo} · ${r.cierre}` };
  } else if (r) {
    diagGesto = { tono: r.aceptado ? "ok" : "no",
      texto: `Candidato: ${textoGesto(r.mejor)} | Dist: ${r.distancia.toFixed(2)} | Sep: ${r.separacion.toFixed(2)} | ` +
             `Estado: ${r.aceptado ? "ACEPTADA" : "RECHAZADA, " + r.motivo} · ${r.cierre}` };
  }
  if (g.aviso) diagGesto = { tono: g.aviso.startsWith("Guardada") ? "ok" : "no", texto: g.aviso, aviso: true };
  el.hidden = !(diagnostico || (diagGesto?.aviso && Date.now() < avisoHasta));
  const boton = $("guardar-muestra");
  if (boton.disabled !== !g.muestra) boton.disabled = !g.muestra;
  poner($("muestras-propias"), `${g.propias} ${g.propias === 1 ? "muestra tuya" : "muestras tuyas"}`);
  const grabando = g.fase === "grabando" ?`● Grabando ${g.segundos.toFixed(1)} s${g.pausa ? " (letras en pausa)" : ""}` : "";
  const ultimo = diagGesto ? diagGesto.texto : "Frases: haz el movimiento y baja las manos o haz una pausa";
  atributo(el, "data-tono", grabando ? "grabando" : diagGesto ? diagGesto.tono : "nada");
  poner(el, grabando ? `${grabando}  ·  último: ${ultimo}` : ultimo);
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
    texto = gestos.length ? "Conectando con el reconocedor de gestos…" : "Sin frases en dataset/";
  } else if (g.fase === "grabando") {
    tono = "casi";
    texto = `Grabando el movimiento… ${g.segundos.toLocaleString("es-MX")} s · baja las manos al terminar`;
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
function guardarMuestra() {
  enviar("GUARDAR_MUESTRA");                 // la respuesta llega como e.gesto.aviso en el cuadro de diagnóstico
}
$("guardar-muestra").addEventListener("click", guardarMuestra);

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
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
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

// ---------- guía ----------
function abrirGuia(abrir) {
  const panel = $("guia");
  abrir = abrir ?? !panel.classList.contains("abierta");
  panel.classList.toggle("abierta", abrir);
  panel.setAttribute("aria-hidden", String(!abrir));
  $("guia-fondo").hidden = !abrir;
  $("tab-guia").setAttribute("aria-selected", String(abrir));         // pestaña Guía de la barra inferior (móvil)
}
$("btn-guia").addEventListener("click", () => abrirGuia());
$("tab-guia").addEventListener("click", () => abrirGuia());
for (const b of document.querySelectorAll("[data-vista]")) b.addEventListener("click", () => abrirGuia(false));   // elegir Traducir / Práctica cierra la hoja
$("guia-cerrar").addEventListener("click", () => abrirGuia(false));
$("guia-fondo").addEventListener("click", () => abrirGuia(false));

// ---------- botones y teclado ----------
function destellar(accion) {
  const b = document.querySelector(`[data-accion="${accion}"]`);
  if (!b) return;
  b.classList.add("presionado");
  setTimeout(() => b.classList.remove("presionado"), 140);
}
for (const b of document.querySelectorAll("[data-accion]")) {
  b.addEventListener("click", () => { enviar(b.dataset.accion); b.blur(); });
}

// Cámara: Pausar la apaga sin cerrar el servidor (el texto se conserva); Iniciar la vuelve a abrir
function marcarMotor(enPausa) {
  const b = $("btn-motor");
  atributo(b, "data-motor", enPausa ? "pausado" : "activo");
  poner($("motor-texto"), enPausa ? "Iniciar" : "Pausar");
  b.title = enPausa ? "Encender la cámara y reanudar la traducción" : "Pausar la cámara (el servidor y el texto siguen)";
  b.disabled = false;
}
function mostrarPausa() {
  pausado = true;
  motorListo = false;
  ultimo = null;
  limpiarEsqueleto();
  detenerVideo();
  mostrarDemo(null);
  marcarMotor(true);
  atributo($("conexion"), "data-conexion", "error");
  poner($("conexion-texto"), "En pausa");
  actualizarAviso();
  if (practica.activa) actualizarReferencia();         // la demostración puede seguir viéndose en pausa
}
function iniciarCamara() {
  $("btn-motor").disabled = true;                     // se reactiva al llegar el primer estado o un error
  $("aviso-iniciar").hidden = true;
  errorMotor = false;
  aviso("Encendiendo la cámara…");
  enviar("INICIAR");
}
$("btn-motor").addEventListener("click", () => {
  if (pausado || errorMotor) iniciarCamara();
  else { $("btn-motor").disabled = true; enviar("PAUSAR"); }
});
$("aviso-iniciar").addEventListener("click", iniciarCamara);

let tDetener = null;
$("btn-detener").addEventListener("click", () => {
  const b = $("btn-detener");
  if (!b.classList.contains("confirmar")) {          // dos pasos: evita apagar por accidente
    b.classList.add("confirmar");
    poner($("detener-texto"), "¿Apagar?");
    tDetener = setTimeout(() => { b.classList.remove("confirmar"); poner($("detener-texto"), "Apagar"); }, 3000);
    return;
  }
  clearTimeout(tDetener);
  detenido = true;
  detenerVideo();
  enviar("SALIR");
  b.disabled = true;
  $("btn-motor").disabled = true;
  poner($("detener-texto"), "Apagado");
});

const TECLAS = { " ": "ESPACIO", Backspace: "BORRAR", c: "LIMPIAR", l: "LEER", d: "DIAGNOSTICO", n: "RECALIBRAR",
                 r: "RECALIBRAR" };
document.addEventListener("keydown", (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.target instanceof HTMLInputElement) return;     // escribiendo una palabra de práctica
  // Espacio con un control enfocado por TECLADO (Tab: botón, pestaña, interruptor): lo activa, como en cualquier
  // página. :focus-visible no se cumple tras un clic con el mouse, así que ahí Espacio sigue escribiendo un espacio
  if (ev.key === " " && ev.target instanceof Element && ev.target !== document.body && ev.target.matches(":focus-visible")) return;
  const tecla = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  if (tecla === "Escape") { abrirGuia(false); return; }
  if (tecla === "g" || tecla === "t") {
    if (!ev.repeat) {
      if (tecla === "g" && practica.activa && practica.modo === "gestos") guardarMuestra();   // ahí la guía no aplica
      else if (tecla === "g") abrirGuia();
      else aplicarTema(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    }
    ev.preventDefault();
    return;
  }
  const accion = TECLAS[tecla];
  if (!accion) return;
  ev.preventDefault();
  if (ev.repeat && accion !== "BORRAR" && accion !== "ESPACIO") return;
  enviar(accion);
  destellar(accion);
});

// ---------- arranque ----------
$("rostro-svg").innerHTML = ICONOS.sinrostro;
poner($("mejor"), String(practica.mejor));
construirChips();
for (const b of $("velocidad").children) b.setAttribute("aria-checked", String(Number(b.dataset.segundos) === segundos));
poner($("velocidad-ayuda"), `Sostén la seña quieta ${segundos.toLocaleString("es-MX")} s`);
cambiarModo("letras");
cambiarVista(leer("lsm-vista") === "practica" ? "practica" : "traducir");
conectar();
