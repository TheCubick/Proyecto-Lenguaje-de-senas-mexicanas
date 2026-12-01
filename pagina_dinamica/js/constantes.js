// Constantes de la interfaz: dónde corre el motor, rangos, textos de cada modo del rostro y rutas.

// Dónde corre el reconocimiento: con server.py (localhost) por WebSocket; publicado (Vercel u otro hosting estático)
// o con ?motor=navegador, en este mismo navegador (web/motor/motor.js, MediaPipe en JS). La interfaz es la misma.
export const MOTOR_LOCAL = new URLSearchParams(location.search).get("motor") === "navegador"
  || !["localhost", "127.0.0.1"].includes(location.hostname);
export const RUTA_MOTOR = globalThis.LSM_MOTOR ?? "/web/motor/motor.js";      // las pruebas en Node lo sustituyen
export const MOVIL = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);   // mismo criterio que web/motor/motor.js
export const ANDROID = /Android/i.test(navigator.userAgent);   // css/android.css: sin desenfoques ni sombras sobre el visor

export const LADOS = ["Izq", "Der"];
export const NOMBRE_LADO = { Izq: "Mano izquierda", Der: "Mano derecha" };
export const CIRCUNFERENCIA = 2 * Math.PI * 104;
export const CEJAS_MIN = 0.95;                       // rango del medidor de cejas
export const CEJAS_MAX = 1.20;
export const PUNTAS = new Set([4, 8, 12, 16, 20]);   // yemas de la mano (MediaPipe)
export const PALABRAS = ["SOL", "OSO", "MAMA", "CASA", "AGUA", "HOLA", "LUNA", "AMIGO", "FELIZ", "GRACIAS", "NIÑO",
                         "JUEGO", "QUESO", "KIWI", "MEXICO", "QUEJA", "ZANJA"];
// Niveles de dificultad (Práctica): frases por número de palabras; deletreo por largo y letras con movimiento
// 4 y 5: letras con movimiento y números del dataset, aparte (al traducir no se escriben como frase: gestos.py)
export const NIVELES = { 1: "Básico", 2: "Intermedio", 3: "Avanzado", 4: "Letras con movimiento", 5: "Números" };
export const VELOCIDADES = [1.5, 1, 0.7];            // s del hold-to-type: Lenta / Normal / Rápida
export const TITULOS = { home: "Traductor de señas", traducir: "Traducir", practica: "Práctica" };

export const ICONOS = {
  neutro: '<circle cx="12" cy="12" r="10"/><path d="M8 15h8"/><path d="M9 9h.01M15 9h.01"/>',
  pregunta: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  negacion: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
  afirmacion: '<circle cx="12" cy="12" r="10"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  calibrando: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/>',
  sinrostro: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="m8 8 8 8"/>',
  tapado: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.4 10.4 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>',
};

// modo facial -> [título, explicación, icono]
export const MODOS = {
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

export const VOZ = { lista: "Voz activa", silenciada: "Voz apagada", iniciando: "Iniciando voz", desactivada: "Voz apagada",
                     "no disponible": "Sin voz" };
