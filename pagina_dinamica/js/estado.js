// Estado compartido de la interfaz. Un módulo ES no puede reasignar lo que importa, así que todo lo que cambia entre
// módulos vive en este objeto (S) y en `practica`. Los avisos entre módulos que no deben depender uno del otro
// (cambió el tema, cambió la velocidad, tocaron una letra de la guía) pasan por `bus`.
import { VELOCIDADES, PALABRAS } from "./constantes.js";
import { leer } from "./util.js";

export const bus = new EventTarget();
export const avisar = (nombre, detalle) => bus.dispatchEvent(new CustomEvent(nombre, { detail: detalle }));

export const S = {
  pantalla: "home",              // "home" | "traducir" | "practica" (js/navegacion.js)
  motorIniciado: false,          // ya se llamó a conectar(): el motor y la cámara se piden al entrar en una vista de cámara
  socket: null,
  detenido: false,               // Apagar: el servidor ya no está
  motorListo: false,             // ya llegó un estado del motor en esta conexión
  errorMotor: false,             // el motor reportó un error (sin cámara, señal perdida)
  pausado: false,                // cámara en pausa (botón Pausar / Iniciar, o al volver a Home)
  estadoVideo: "pendiente",      // "pendiente" | "lista" (llega el video) | "esqueleto" (sin video)
  camaraPedida: null,            // a qué cámara se pidió voltear (si vuelve la otra, el equipo no tiene esa)
  sinOtraCamara: false,
  guia: {},                      // clave -> {clave, desc, mov, li}
  claves: [],                    // orden del alfabeto (para la tira de práctica)
  bases: {},                     // seña con movimiento -> configuraciones base (J <- I, Y)
  gestos: [],                    // palabras y frases con muestras en dataset/ (práctica dinámica)
  demos: {},                     // clave -> {url, inicio, fin}: clip de cómo se hace
  poses: {},                     // clave -> {fps, punto, cuadros}: pose de la seña sin video de demostración (web)
  poseActual: null,              // la que se dibuja en la tarjeta de referencia
  conexiones: [],                // huesos de la mano: pares de índices (llegan en config)
  umbralCejas: 1.08,
  coloresMano: {},               // colores del esqueleto según el tema
  segundos: VELOCIDADES.includes(Number(leer("lsm-velocidad"))) ? Number(leer("lsm-velocidad")) : 1,
  vozActiva: leer("lsm-voz") !== "off",                 // preferencia de la persona (se manda al motor al conectar)
  rostroPref: leer("lsm-rostro") !== "off",             // rastreo facial guardado (solo motor del navegador)
  ultimo: null,                  // último estado recibido (lo dibuja requestAnimationFrame)
  dibujado: null,                // último estado ya dibujado
  latencia: null,                // ms desde la captura hasta el dibujo (media móvil)
  tLatencia: 0,
  nMedido: null,                 // número de fotograma de la última medición de latencia
  relacion: null,                // ancho / alto del fotograma (--ar del visor)
  textoPrevio: null,
  estadoPrevio: null,
  diagGesto: null,               // última evaluación del reconocedor de frases: { texto, tono }
  avisoHasta: 0,                 // el aviso «Guardada…» se queda a la vista hasta este instante (ms)
  panelAbierto: false,           // Avanzado (o el Menú de Home) a la vista: solo entonces se pintan las tarjetas de Manos y Rostro
};

// Modo Práctica: una letra, una palabra para deletrear o una frase con movimiento (gesto del dataset)
export const practica = {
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

// Lo que hay que hacer ahora mismo: una letra, la letra que toca de la palabra o una frase
export function objetivo() {
  if (practica.modo === "gestos") return practica.gesto;
  return practica.modo === "letras" ? practica.letra : [...practica.palabra][practica.indice];
}
