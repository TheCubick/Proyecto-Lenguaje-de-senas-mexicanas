// Cámara en la interfaz: el video del motor (MJPEG de Python o MediaStream del navegador), frontal / trasera,
// pausa y reanudación, y Apagar (solo con server.py). El motor es el dueño de la cámara; aquí solo se presenta.
import { $, poner } from "./util.js";
import { S, practica } from "./estado.js";
import { MOTOR_LOCAL } from "./constantes.js";
import { enviar } from "./red.js";
import { aviso, actualizarAviso, estadoConexion, marcarMotor } from "./avisos.js";
import { limpiarEsqueleto } from "./esqueleto.js";
import { mostrarDemo, actualizarReferencia } from "./practica_ref.js";

let video;

// Con el motor del navegador la cámara llega como MediaStream: un <video> en lugar del <img> del MJPEG
export function prepararVideo() {
  video = $("video");
  if (!MOTOR_LOCAL) return;
  const v = Object.assign(document.createElement("video"), { id: video.id, className: video.className, muted: true, playsInline: true, autoplay: true });
  v.setAttribute("aria-label", video.alt);
  video.replaceWith(v);
  video = v;
}

// Python es el único dueño de la cámara (en Windows el navegador no puede abrirla a la vez). El <img> consume el
// flujo multipart que manda server.py; el esqueleto se dibuja encima con las coordenadas del WebSocket.
export function iniciarVideo() {
  S.estadoVideo = "pendiente";
  actualizarAviso();
  if (MOTOR_LOCAL) {                                // la misma cámara que procesa el motor del navegador
    video.srcObject = S.socket.stream;
    video.play().catch(() => {});
    marcarCamara();
    return;
  }
  video.src = `/video_feed?t=${Date.now()}`;       // parámetro nuevo: nunca reutilizar un flujo cerrado de caché
}

// Un flujo MJPEG no dispara "load" de forma fiable en todos los navegadores: el primer fotograma se detecta en
// el bucle de dibujo (naturalWidth > 0). Si la petición falla (503, servidor caído), salta "error".
export function revisarVideo() {
  if (S.estadoVideo === "pendiente" && (video.naturalWidth || video.videoWidth) > 0) {
    S.estadoVideo = "lista";
    $("lienzo").classList.remove("solo-esqueleto");
    $("lienzo").classList.add("con-video");
    $("modo-esqueleto").hidden = true;
    actualizarAviso();
  }
}

function soloEsqueleto(motivo) {
  S.estadoVideo = "esqueleto";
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
  const trasera = S.socket.camara === "environment";
  $("lienzo").classList.toggle("trasera", trasera);
  const b = $("btn-voltear");
  if (S.camaraPedida && S.socket.camara !== S.camaraPedida) {
    S.sinOtraCamara = true;                         // se pidió la otra y volvió la misma: no hay dos cámaras útiles
    console.info("[cámara] este equipo no abrió la cámara", S.camaraPedida);
  }
  S.camaraPedida = null;
  b.disabled = false;
  const etiqueta = trasera ? "Cambiar a la cámara frontal" : "Cambiar a la cámara trasera";
  b.setAttribute("aria-label", etiqueta);
  b.title = etiqueta;
  S.dibujado = null;
}

export function detenerVideo() {
  video.removeAttribute("src");                     // cierra la conexión del flujo
  if (MOTOR_LOCAL) video.srcObject = null;
  $("lienzo").classList.remove("con-video", "solo-esqueleto");
  $("modo-esqueleto").hidden = true;
  S.estadoVideo = "pendiente";
}

// La cámara se suelta (cierre, pausa o cambio de cámara): hasta el próximo estado no hay nada que dibujar
export function soltarCamara() {
  S.motorListo = false;
  S.ultimo = null;
  limpiarEsqueleto();
  detenerVideo();
}

export function mostrarPausa() {
  S.pausado = true;
  soltarCamara();
  mostrarDemo(null);
  marcarMotor(true);
  estadoConexion("error", "En pausa");
  actualizarAviso();
  if (practica.activa) actualizarReferencia();         // la demostración puede seguir viéndose en pausa
}

export function iniciarCamara() {
  $("btn-motor").disabled = true;                     // se reactiva al llegar el primer estado o un error
  $("aviso-iniciar").hidden = true;
  S.errorMotor = false;
  aviso("Encendiendo la cámara…");
  enviar("INICIAR");
}

export function iniciarCamaraUI() {
  video.addEventListener("error", () => {
    if (video.getAttribute("src")) soloEsqueleto("No llega el video del motor: solo esqueleto");
  });
  // Sin servidor no hay nada que apagar (Apagar dejaba la pantalla muerta): en su lugar va Voltear cámara
  $("btn-detener").hidden = MOTOR_LOCAL;
  $("btn-voltear").hidden = true;                    // aparece cuando el motor del navegador cuenta 2+ cámaras (estado_ui.js)
  $("btn-voltear").addEventListener("click", () => {
    if (!MOTOR_LOCAL || !S.motorListo || S.pausado || S.errorMotor) return;
    $("btn-voltear").disabled = true;
    S.camaraPedida = S.socket.camara === "user" ? "environment" : "user";
    soltarCamara();                                  // el próximo estado vuelve a enganchar el video (otro stream)
    aviso("Cambiando de cámara…");
    enviar("VOLTEAR");
  });
  $("btn-motor").addEventListener("click", () => {
    if (S.pausado || S.errorMotor) iniciarCamara();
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
    S.detenido = true;
    detenerVideo();
    enviar("SALIR");
    b.disabled = true;
    $("btn-motor").disabled = true;
    poner($("detener-texto"), "Apagado");
  });
}

// Al ir de Home a una vista de cámara: la cámara se reanuda si estaba en pausa; al volver a Home se pausa (la luz de la
// cámara no debe quedar encendida en el inicio). Si el motor aún carga, el primer estado lo pausa (estado_ui.js)
export function reanudarCamara() {
  if (S.pausado || S.errorMotor) iniciarCamara();
}
export function pausarCamara() {
  if (S.motorIniciado && S.motorListo && !S.pausado && !S.errorMotor) enviar("PAUSAR");
}
