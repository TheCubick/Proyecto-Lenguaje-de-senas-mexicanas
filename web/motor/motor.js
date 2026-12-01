// Motor en el navegador: hace lo que en local hacen server.py + main.capturar, sin servidor (para Vercel o cualquier
// hosting estático). Se presenta a pagina_dinamica/js/ como si fuera el WebSocket /ws: misma interfaz (readyState, send,
// onopen, onmessage, onclose) y mismos mensajes ("config", "estado" por fotograma, "pausa", "error").
// Cámara: getUserMedia (aquí no hay Python que la ocupe). Manos y rostro: MediaPipe Tasks (WASM + GPU), la misma
// versión 0.10.18 con la que se extrajo el dataset. El fotograma se espeja ANTES de MediaPipe, como en Python.
import { LADOS, MAX_MANOS, ProgresoSuave, leerManos } from "./manos.js";
import { leerRostro } from "./rostro.js";
import { ReconocedorGestos, leerPlantillas } from "./gestos.js";
import { Traductor, VELOCIDAD_MAX, VELOCIDAD_MIN } from "./traductor.js";
import { estadoWeb, manoPrincipal, vistaMano } from "./presentacion.js";
import { PoliticaVoz, VozNavegador } from "./voz.js";

const MEDIAPIPE = globalThis.LSM_MEDIAPIPE ?? "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18";   // las pruebas en Node lo sustituyen
const MODELO_MANOS = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const MODELO_ROSTRO = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const DATOS = new URL("../datos/", import.meta.url);
// Ligero (= model_complexity 0 de Python solo en los landmarks): palm_detection_full + hand_landmark_lite (2.1 MB vs
// 5.5 MB). Google solo publica el .task completo; este lo arma python/exportar_web.py con los .tflite del venv.
// En Python, el modelo 0 cambió la letra en 16-30 % de los fotogramas: solo donde el completo no da los FPS
const MODELO_MANOS_LIGERO = new URL("hand_landmarker_lite.task", DATOS).href;
const ACCIONES_TEXTO = new Set(["ESPACIO", "BORRAR", "LIMPIAR"]);

// Teléfonos y tabletas (iPadOS se presenta como Macintosh). Medido 2026-11-19 en la versión de Vercel: iPhone 18 Pro
// 56-62 FPS; iPhone SE 2 9-15; Android (Honor X6b Plus, Galaxy A33, Moto G05) 2-5 FPS con 232 ms solo de manos;
// 2026-11-20 Moto G7 Play (Android 10): 0-3 FPS con mano (495-963 ms) y 3-4 con el rostro apagado (327-402 ms).
// 2026-11-26, mismo G7 por CDP (Chrome 158, cámara 360x480, modelo ligero), por inferencia: con UNA mano a la vista
// GPU 84 ms con numHands 1 y 271 ms con 2 (CPU 158 / 495); sin manos GPU 157 ms (CPU 346); rostro con cara GPU
// 107 ms (CPU 176), sin cara 30 ms; primera inferencia (compila sombreadores) ~1.2 s y al arrancar 2-7 s
const UA = globalThis.navigator?.userAgent ?? "";
const MOVIL = /Android|iPhone|iPad|iPod|Mobile/i.test(UA) || (/Macintosh/.test(UA) && globalThis.navigator?.maxTouchPoints > 1);
// Android (cualquier RAM: 2, 4, 6 u 8 GB dan lo mismo; lo que pesa es la GPU y la tubería de Chrome): ver MS_UNA_MANO
const ANDROID = /Android/i.test(UA);
const PARAMETROS = new URLSearchParams(globalThis.location?.search ?? "");
// En el móvil, cámara chica: los modelos reducen a 192-256 px; subir 1080p a WebGL/WASM solo cuesta (GPUs Mali).
// Android pide 24 FPS (con 7-8 inferencias por segundo sobran; menos fotogramas que decodificar y componer junto a
// WebGL); iOS corre a 33-35 FPS y no se toca
const VIDEO = MOVIL ? { width: { ideal: 480, max: 640 }, height: { ideal: 360, max: 480 },
  frameRate: ANDROID ? { ideal: 24, max: 30 } : { ideal: 30 } }
  : { width: { ideal: 640 }, height: { ideal: 480 } };
// Lado mayor del lienzo que recibe MediaPipe Manos (0 = el de la cámara, como Python). La cámara del teléfono puede
// ignorar ideal/max y entregar 640x480 o 1280x720, y subir ese lienzo a WebGL (y leerlo de vuelta con el delegado CPU)
// cuesta en GPUs viejas. Reducir más no ahorra: en Python tampoco y a 320 se perdían manos (classifier_hands.
// MODELO_MANOS); en el G7, 240x320 dio 100 ms contra 84 a 360x480 (GPU) y 154 contra 158 (CPU): los modelos reducen a
// 192-224 px por dentro. Por eso el modo rendimiento NO cambia la entrada. ?entrada=256|320|480|0 la fuerza. El
// rostro, con más detalle (cejas y solvePnP; CARA_ERROR_MAX deja poco margen): hasta 640 en el móvil
const ENTRADA_MOVIL = 480;
const ENTRADA_ROSTRO = MOVIL ? 640 : 0;
const ENTRADA_FORZADA = PARAMETROS.has("entrada") ? Math.max(0, Number(PARAMETROS.get("entrada")) || 0) : null;
// Un solo delegado, elegido al arrancar: ?delegado=cpu|gpu lo fija antes de crear manos y rostro; sin parámetro, GPU
// (WebGL) y CPU (WASM) solo si la GPU no se deja crear. Nada de medirlos en caliente: crear el segundo HandLandmarker
// para comparar GPU con CPU congeló la pestaña del Moto G7 Play a los ~2 s (2026-11-20, dos intentos). En GPUs viejas
// (Adreno 5xx, Mali) la CPU puede ganar: comparar a mano con ?delegado=cpu
const DELEGADO = { cpu: "CPU", gpu: "GPU" }[PARAMETROS.get("delegado")?.toLowerCase()] ?? null;
const ROSTRO_CADA_LIGERO = 4;        // móvil o equipo lento: Face Landmarker 1 de cada 4 fotogramas (~5 FPS a 20)
// FPS reales del motor en ventanas de 2 s (vigilar). < 12: modelo ligero de manos y rostro 1 de cada 4 (aligerar).
// < 8: modo rendimiento (ponerRendimiento): 1 mano (con 2, mientras solo hay una a la vista MediaPipe corre el
// detector de palmas en cada fotograma buscando la otra: en Python 37 -> 76 ms; en el G7 84 -> 271 ms), sin rostro y un
// fotograma libre para la interfaz entre inferencias; sin manos a la vista, como máximo 5 inferencias por segundo
const FPS_LIGERO = 12;
const FPS_RENDIMIENTO = 8;
const SEGUNDOS_VENTANA = 2.0;
const INTERVALO_SIN_MANOS = 0.2;     // s entre inferencias sin manos a la vista, en modo rendimiento
// Android, por milisegundos reales y no por RAM: si una ventana de 2 s promedia más de MS_UNA_MANO ms por fotograma
// procesado (manos + rostro + reglas), baja a 1 mano antes de mirar los FPS. G7 Play: 2 manos 271 ms, 1 mano 84 ms; con
// 1 mano ya no hay más que bajar aquí y siguen las reglas de FPS. ESPERA_MANOS_MS: lo pedido a Manos (numHands, modelo)
// espera un fotograma sin manos para no cortar una seña, pero con una mano siempre a la vista se aplica a los 1.5 s
// (sin esto el G7 se quedaba en 2 manos, 3.5 FPS, mientras hubiera una mano; con 1 mano 8.4)
const MS_UNA_MANO = 70;
const ESPERA_MANOS_MS = 1500;
// ?perf=1: cada 5 s, mediana y p95 de cada etapa en la consola (para comparar configuraciones en chrome://inspect)
// y marcas manos / rostro / motor en la pestaña Performance (fila Timings)
const PERF = PARAMETROS.get("perf") === "1";
const SEGUNDOS_PERF = 5.0;
// Reconfigurar MediaPipe Manos (numHands, modelo) reconstruye su grafo y bloquea el hilo principal: solo con el bucle
// en pausa (cambiarManos). RESPIRO_MS: lo que se cede antes y después para que la interfaz pinte y atienda toques;
// LIMITE_MS: si no responde en ese tiempo, cuenta como fallo
const RESPIRO_MS = 100;
const LIMITE_MS = 15000;
// Un hueco así entre dos cuadros solo lo explica el hilo principal bloqueado (un fotograma del Moto G7 Play tarda
// hasta ~1 s): fotograma() lo avisa en la consola con el último paso registrado
const BLOQUEO_MS = 2000;
const r1 = (x) => Math.round(x * 10) / 10;
const msDesde = (t0) => Math.round(performance.now() - t0);
const respiro = (espera = RESPIRO_MS) => new Promise((r) => setTimeout(r, espera));
function cuantil(xs, q) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.round(q * (s.length - 1))];
}
// La promesa, o un error si no llega en `limite` ms; si llega después, siLlegaTarde(resultado) (p. ej. cerrar la tarea)
function conLimite(promesa, limite, siLlegaTarde) {
  let vencida = false, reloj;
  const tiempo = new Promise((_, rechazar) => {
    reloj = setTimeout(() => { vencida = true; rechazar(new Error(`sin respuesta en ${limite / 1000} s`)); }, limite);
  });
  return Promise.race([promesa.then((r) => { if (vencida) siLlegaTarde?.(r); return r; }), tiempo])
    .finally(() => clearTimeout(reloj));
}

// -> [tarea, delegado]. GPU (WebGL) si se puede; si el navegador no la da, CPU (WASM). delegado "CPU": solo CPU
async function crear(Tarea, archivos, opciones, delegado = DELEGADO) {
  const con = (d) => Tarea.createFromOptions(archivos, { ...opciones, baseOptions: { ...opciones.baseOptions, delegate: d } });
  if (delegado === "CPU") return [await con("CPU"), "CPU"];
  try {
    return [await con("GPU"), "GPU"];
  } catch (e) {
    console.warn("[motor] MediaPipe sin GPU (WebGL), uso CPU (WASM):", e?.message ?? e);
    return [await con("CPU"), "CPU"];
  }
}

const OPCIONES_MANOS = { runningMode: "VIDEO", numHands: MAX_MANOS,
  minHandDetectionConfidence: 0.7, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.6 };
const OPCIONES_ROSTRO = { baseOptions: { modelAssetPath: MODELO_ROSTRO }, runningMode: "VIDEO", numFaces: 1,
  minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5 };
const nombreDelegado = (d) => (d === "GPU" ? "GPU (WebGL)" : "CPU (WASM)");
const nombreCamara = (c) => (c === "user" ? "frontal" : "trasera");
// {numHands?, modelo?} -> "1 mano, modelo ligero" (solo lo que trae)
const describirManos = ({ numHands, modelo }) => [numHands && `${numHands} mano${numHands > 1 ? "s" : ""}`,
  modelo && `modelo ${modelo}`].filter(Boolean).join(", ");
const SIN_MANOS = "MediaPipe Manos dejó de responder al reconfigurarse. Recarga la página.";

// -> [tarea, delegado, "ligero" | "completo"]; si el ligero no carga (archivo ausente, versión), el completo
async function crearManos(vision, archivos, ligero, numHands = MAX_MANOS, delegado = DELEGADO) {
  const opciones = { ...OPCIONES_MANOS, numHands };
  if (ligero) {
    try { return [...await crear(vision.HandLandmarker, archivos, { ...opciones, baseOptions: { modelAssetPath: MODELO_MANOS_LIGERO } }, delegado), "ligero"]; }
    catch (e) { console.warn("[motor] no cargó el modelo ligero de manos, uso el completo:", e?.message ?? e); }
  }
  return [...await crear(vision.HandLandmarker, archivos, { ...opciones, baseOptions: { modelAssetPath: MODELO_MANOS } }, delegado), "completo"];
}

function mensajeCamara(e) {
  if (e?.name === "NotAllowedError") return "No hay permiso para usar la cámara. Permítela en el candado de la barra de direcciones y pulsa Reintentar.";
  if (e?.name === "NotFoundError") return "No se encontró ninguna cámara. Conecta una y pulsa Reintentar.";
  if (e?.name === "NotReadableError") return "Otra aplicación está usando la cámara (¿el traductor de Python?). Ciérrala y pulsa Reintentar.";
  return `No se pudo abrir la cámara (${e?.name ?? "error"}). Pulsa Reintentar.`;
}

function registrarEnConsola(r) {                           // como la línea [gesto] de la terminal en Python
  if (r.mejor === null) console.info(`[gesto] ${r.cierre}, ${r.segundos} s: descartado (${r.motivo})`);
  else console.info(`[gesto] ${r.cierre}, ${r.segundos} s: ${r.mejor} dist ${r.distancia.toFixed(2)} sep ${r.separacion.toFixed(2)} -> `
    + `${r.aceptado ? "ACEPTADO" : "rechazado: " + r.motivo} | top: ${r.top.map(([e, d]) => `${e} ${d.toFixed(2)}`).join(", ")}`);
}

export class MotorLocal {
  constructor() {
    this.readyState = 1;          // WebSocket.OPEN: la interfaz puede mandar acciones desde ya (se guardan hasta cargar)
    this.onopen = this.onmessage = this.onclose = null;
    this.listo = false;
    this.cargando = false;
    this.pendientes = [];
    this.activo = false;
    this.stream = null;
    this.diagnostico = false;
    this.camara = "user";                                   // "user" (frontal, espejo) | "environment" (trasera)
    this.camaras = 1;                                       // cámaras de video del equipo (para el botón Voltear)
    // ?modelo=completo / ?modelo=ligero fuerzan el de manos (para comparar en chrome://inspect)
    this.ligero = PARAMETROS.get("modelo") ? PARAMETROS.get("modelo") === "ligero" : MOVIL;
    this.rostroCada = MOVIL ? ROSTRO_CADA_LIGERO : 1;
    // ?rendimiento=1: modo rendimiento desde el arranque (Manos se crea ya con 1 mano: nada que reconstruir después);
    // ?rendimiento=0: nunca automático. "auto" | "si" | "no" (el interruptor manda)
    this.modoRendimiento = { 1: "si", 0: "no" }[PARAMETROS.get("rendimiento")] ?? "auto";
    this.rendimiento = this.modoRendimiento === "si";
    this.rostroActivo = !this.rendimiento;                  // interruptor del rastreo facial (gama baja)
    this.rostroAntes = true;                                // el que vuelve al apagar el modo rendimiento
    this.entrada = ENTRADA_FORZADA ?? (MOVIL ? ENTRADA_MOVIL : 0);
    this.numManos = this.rendimiento ? 1 : MAX_MANOS;       // el numHands que tiene MediaPipe ahora
    this.pedido = null;                                     // {numHands?, modelo?} por aplicar (cambiarManos)
    this.ocupado = false;                                   // reconfigurando MediaPipe: el bucle está en pausa
    this.siguiente = 0;                                     // modo rendimiento: no inferir antes de (ms)
    this.ceder = false;                                     // modo rendimiento: el próximo cuadro es para la interfaz
    this.paso = "creado";                                   // el último cambio de estado registrado en la consola
    this.tCuadro = null;                                    // hora del cuadro anterior (vigilante de bloqueos)
    globalThis.document?.addEventListener?.("visibilitychange", () => { this.tCuadro = null; });   // oculta: no es bloqueo
    setTimeout(() => this.preparar(), 0);                   // primero la interfaz (js/conexion.js) engancha onopen / onmessage
  }

  emitir(mensaje) { this.onmessage?.({ data: JSON.stringify(mensaje) }); }

  async preparar() {
    if (this.cargando || this.listo) return;
    this.cargando = true;
    try {
      this.emitir({ tipo: "cargando", mensaje: "Cargando el reconocedor en tu navegador (la primera vez descarga unos 25 MB)…" });
      const [config, [meta, binario], vision, poses] = await Promise.all([
        fetch(new URL("config.json", DATOS)).then((r) => r.json()),
        // el .bin se pide con ?v=<versión de la exportación>: pagina_dinamica/sw.js lo guarda sin caducar y se renueva solo
        fetch(new URL("plantillas.json", DATOS)).then((r) => r.json()).then(async (m) => {
          const url = new URL("plantillas.bin", DATOS);
          if (m.version) url.searchParams.set("v", m.version);
          return [m, await fetch(url).then((r) => r.arrayBuffer())];
        }),
        import(`${MEDIAPIPE}/vision_bundle.mjs`),
        // pose de cada letra para la tarjeta de Práctica (aquí no hay videos de demostración); opcional
        fetch(new URL("poses.json", DATOS)).then((r) => r.json()).catch(() => ({})),
      ]);
      config.poses = poses;
      const archivos = await vision.FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`);
      this.vision = vision;
      this.archivos = archivos;
      let t = performance.now();
      this.registrar(`creando MediaPipe Manos (modelo ${this.ligero ? "ligero" : "completo"}, `
        + `${describirManos({ numHands: this.numManos })}, ${DELEGADO ? `${DELEGADO} por ?delegado` : "GPU si se deja"})…`);
      [this.manos, this.delegadoManos, this.modeloManos] = await crearManos(vision, archivos, this.ligero, this.numManos);
      this.registrar(`Manos lista en ${msDesde(t)} ms; creando MediaPipe Rostro en ${nombreDelegado(this.delegadoManos)}…`);
      t = performance.now();
      // con el delegado de las manos: si ahí la GPU ya falló, no se vuelve a intentar
      [this.rostro, this.delegadoRostro] = await crear(vision.FaceLandmarker, archivos, OPCIONES_ROSTRO, this.delegadoManos);
      this.registrar(`Rostro listo en ${msDesde(t)} ms`);
      console.info(`[motor] manos: modelo ${this.modeloManos} en ${nombreDelegado(this.delegadoManos)}, `
        + `${describirManos({ numHands: this.numManos })} · rostro en ${nombreDelegado(this.delegadoRostro)}`
        + `${this.rostroCada > 1 ? `, 1 de cada ${this.rostroCada} fotogramas` : ""}${MOVIL ? " (móvil)" : ""}`
        + `${DELEGADO ? ` · delegado forzado ${DELEGADO}` : ""}${this.rendimiento ? " · modo rendimiento desde el arranque" : ""}`);
      this.gestos = new ReconocedorGestos(leerPlantillas(binario, meta), { registrar: registrarEnConsola });
      this.traductor = new Traductor(this.gestos);
      this.voz = new VozNavegador();
      this.politica = new PoliticaVoz(this.voz);
      this.config = config;
    } catch (e) {
      this.cargando = false;
      this.emitir({ tipo: "error", mensaje: `No se pudo cargar el reconocedor (${e?.message ?? e}). Revisa la conexión y pulsa Reintentar.` });
      return;
    }
    this.cargando = false;
    this.listo = true;
    this.onopen?.();
    this.emitir(this.config);
    for (const m of this.pendientes.splice(0)) this.atender(m);
    await this.iniciar();
  }

  send(texto) {
    let mensaje;
    try { mensaje = JSON.parse(texto); } catch (_) { return; }
    if (!this.listo) {
      if (mensaje.accion === "INICIAR") this.preparar();    // reintento tras un error de carga
      else this.pendientes.push(mensaje);
      return;
    }
    this.atender(mensaje);
  }

  // Lo que server.py._recibir + la cola de main.capturar hacen con cada acción (aquí se aplica al instante)
  atender({ accion, ...m }) {
    const { escritor, analizador, gestos } = this.traductor;
    if (accion === "SALIR") { this.pausar(false); this.readyState = 3; this.onclose?.(); }
    else if (accion === "INICIAR") this.iniciar();
    else if (accion === "PAUSAR") this.pausar();
    else if (accion === "VOZ") {
      this.voz.silenciar(!m.activa);
      if (m.activa && m.anunciar) this.voz.decir("Voz activada", "palabra");
    } else if (accion === "VELOCIDAD") {
      if (typeof m.segundos === "number" && VELOCIDAD_MIN <= m.segundos && m.segundos <= VELOCIDAD_MAX) escritor.segundos = m.segundos;
    } else if (accion === "GESTO") gestos.ponerObjetivo(typeof m.objetivo === "string" ? m.objetivo : null);
    else if (ACCIONES_TEXTO.has(accion)) escritor.ejecutar(accion, performance.now() / 1000);
    else if (accion === "VOLTEAR") this.voltear();
    else if (accion === "ROSTRO") {
      // La preferencia guardada (al conectar o reanudar) no le gana al modo rendimiento; el interruptor, sí
      if (m.preferencia && this.rendimiento) this.rostroAntes = m.activo !== false;
      else this.rostroActivo = this.rostroAntes = m.activo !== false;
      this.registrar(`rostro ${this.rostroActivo ? "activo" : "en pausa"} (${m.preferencia ? "preferencia guardada" : "interruptor"})`);
    } else if (accion === "RENDIMIENTO") {
      this.modoRendimiento = m.activo ? "si" : "no";
      this.ponerRendimiento(!!m.activo, "interruptor");
    }
    else if (accion === "DIAGNOSTICO") this.diagnostico = !this.diagnostico;
    else if (accion === "RECALIBRAR") analizador.recalibrar();
    else if (accion === "GUARDAR_MUESTRA") gestos.guardarMuestra();
    else if (accion === "LEER") this.voz.decir(escritor.texto.toLowerCase(), "palabra", true);
  }

  // Trasera con exact: sin ella (laptop) falla en lugar de abrir la frontal sin espejo. Si el teléfono no acepta los
  // máximos (algunos rotan 640 x 480 a 480 x 640 en vertical), se pide solo el tamaño ideal
  async abrirCamara() {
    const facingMode = this.camara === "user" ? "user" : { exact: "environment" };
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { ...VIDEO, facingMode }, audio: false });
    } catch (e) {
      if (!MOVIL || e?.name !== "OverconstrainedError") throw e;
    }
    return navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 480 }, height: { ideal: 360 }, facingMode }, audio: false });
  }

  async iniciar(avisar = true) {                           // -> true si la cámara quedó abierta
    if (this.activo || this.abriendo) return this.activo;
    if (!this.manos && !this.ocupado) {                     // se perdió al reconfigurarse (cambiarManos)
      this.emitir({ tipo: "error", mensaje: SIN_MANOS });
      return false;
    }
    this.abriendo = true;
    this.registrar(`abriendo la cámara ${nombreCamara(this.camara)}…`);
    try {
      this.stream = await this.abrirCamara();
      this.video = Object.assign(document.createElement("video"), { muted: true, playsInline: true, srcObject: this.stream });
      await this.video.play();
    } catch (e) {
      this.cerrarCamara();
      if (avisar) this.emitir({ tipo: "error", mensaje: mensajeCamara(e) });
      this.registrar(`no abrió la cámara ${nombreCamara(this.camara)}: ${e?.name ?? e}`, "warn");
      return false;
    } finally {
      this.abriendo = false;
    }
    this.registrar(`cámara ${nombreCamara(this.camara)} abierta (${this.video.videoWidth}x${this.video.videoHeight}); bucle en marcha`);
    navigator.mediaDevices.enumerateDevices?.()             // con permiso ya se pueden contar (botón Voltear)
      .then((d) => { this.camaras = d.filter((x) => x.kind === "videoinput").length; })
      .catch(() => {});
    this.lienzo ??= document.createElement("canvas");       // el mismo lienzo al voltear o reanudar
    this.pincel ??= this.lienzo.getContext("2d");
    this.barra = new ProgresoSuave();
    this.principal = null;
    this.fps = 0;
    this.tAnterior = null;
    this.n = 0;
    this.marca ??= 0;                                       // detectForVideo: marcas crecientes de por vida
    this.ventana = null;                                    // vigilar: la primera ventana es de calentamiento
    this.calentando = true;
    this.tamanoVisto = "";
    this.cara = null;
    this.tCuadro = null;
    this.activo = true;
    this.programar();
    return true;
  }

  // Frontal <-> trasera: cierra las pistas de la actual antes de abrir la otra; si la otra no abre, vuelve
  async voltear() {
    if (!this.activo || this.abriendo) return;
    const anterior = this.camara;
    this.camara = anterior === "user" ? "environment" : "user";
    this.registrar(`voltear: cierro la cámara ${nombreCamara(anterior)} y abro la ${nombreCamara(this.camara)}…`);
    this.cerrarCamara();
    if (!(await this.iniciar(false))) {
      this.camara = anterior;
      this.registrar(`voltear: vuelvo a la cámara ${nombreCamara(anterior)}…`, "warn");
      await this.iniciar();
    }
  }

  // Cada cambio de estado a la consola de DevTools, antes ("…") y después: si la pestaña se congela, la última línea
  // dice en qué paso fue. fotograma() repite el último paso si ve el hilo principal bloqueado
  registrar(texto, nivel = "info") {
    this.paso = texto;
    console[nivel](`[motor] ${texto}`);
  }

  // Escritorio con el modelo completo que no da FPS_LIGERO: rostro 1 de cada 4 (al instante) y modelo ligero de
  // manos (reconstruye el grafo: se pide a cambiarManos)
  aligerar(motivo) {
    if (this.ligero) return;
    this.ligero = true;
    this.rostroCada = ROSTRO_CADA_LIGERO;
    this.registrar(`${motivo}: rostro 1 de cada ${ROSTRO_CADA_LIGERO}`);
    this.pedirManos({ modelo: "ligero" }, motivo);
  }

  // Modo rendimiento (ver FPS_RENDIMIENTO): lo enciende vigilar (auto) o el interruptor. Lo ligero vale desde el
  // siguiente fotograma sin tocar MediaPipe: rostro en pausa (la tarea sigue creada), 1 cuadro libre para la interfaz y,
  // sin manos a la vista, ≤ 5 inferencias por segundo. Bajar a 1 mano (lo que más ahorra: ver ENTRADA_MOVIL y
  // FPS_RENDIMIENTO) reconstruye el grafo de Manos: se pide a cambiarManos. Al apagarlo vuelven las 2 manos y el
  // rostro que había; el modelo ligero se queda
  ponerRendimiento(si, motivo) {
    if (si === this.rendimiento) return;
    this.registrar(`modo rendimiento: ${si ? "encendiendo" : "apagando"} (${motivo})…`);
    this.rendimiento = si;
    if (si) {
      this.rostroAntes = this.rostroActivo;
      this.rostroActivo = false;
    } else {
      this.rostroActivo = this.rostroAntes ?? this.rostroActivo;
      this.ceder = false;
      this.siguiente = 0;
    }
    this.ventana = null;
    this.registrar(`modo rendimiento ${si ? "ENCENDIDO" : "apagado"} (${motivo}): rostro `
      + `${this.rostroActivo ? "activo" : "en pausa"}${si ? ", 1 cuadro libre entre inferencias y sin manos ≤ 5 por segundo" : ""}`);
    if (si) this.aligerar("modo rendimiento");             // escritorio: el modelo ligero va en el mismo pedido
    this.pedirManos({ numHands: si ? 1 : MAX_MANOS }, `modo rendimiento ${si ? "encendido" : "apagado"}`);
  }

  // numHands o modelo de Manos nuevos. No se aplican aquí: reconstruyen el grafo y bloquean el hilo principal, así que
  // procesar llama a cambiarManos al terminar el primer fotograma sin manos a la vista (no corta una seña) o, con manos
  // siempre a la vista, a los ESPERA_MANOS_MS
  pedirManos(cambio, motivo) {
    if (!this.pedido) this.pedidoDesde = performance.now();
    this.pedido = { ...this.pedido, ...cambio };
    this.registrar(`manos: pido ${describirManos(cambio)} (${motivo}); va en el primer fotograma sin manos a la vista `
      + `(o a los ${ESPERA_MANOS_MS / 1000} s), con el bucle en pausa`);
  }

  // Aplica this.pedido sin tocar MediaPipe con el bucle corriendo ni tener dos instancias de Manos (crear la segunda
  // congeló el Moto G7 Play): 1) pausa el bucle; 2) respiro: detectForVideo es síncrono, así que el fotograma que lo
  // pidió ya terminó, y la interfaz pinta; 3) setOptions sobre la MISMA instancia (reconstruye el grafo sin otro WASM
  // ni otro contexto WebGL), con límite de tiempo; si falla, close(), respiro y una instancia nueva; 4) respiro (el
  // primer fotograma tras reconstruir también es largo) y reanuda. Cada paso, con su duración, a la consola
  async cambiarManos() {
    const p = { numHands: this.numManos, modelo: this.modeloManos, ...this.pedido };
    this.pedido = null;
    if (p.numHands === this.numManos && p.modelo === this.modeloManos) {          // se deshizo antes de aplicarse
      this.registrar(`manos: lo pedido ya no cambia nada (siguen ${describirManos(p)})`);
      return;
    }
    const que = `manos -> ${describirManos(p)}`, t0 = performance.now();
    this.ocupado = true;
    globalThis.cancelAnimationFrame?.(this.raf);
    this.registrar(`${que}: 1/4 bucle en pausa`);
    await respiro();
    const opciones = { numHands: p.numHands };
    if (p.modelo !== this.modeloManos) {
      opciones.baseOptions = { modelAssetPath: p.modelo === "ligero" ? MODELO_MANOS_LIGERO : MODELO_MANOS };
    }
    this.registrar(`${que}: 2/4 sin inferencias en curso; setOptions(${JSON.stringify(opciones)})…`);
    let t = performance.now();
    try {
      await conLimite(this.manos.setOptions(opciones), LIMITE_MS);
      [this.numManos, this.modeloManos] = [p.numHands, p.modelo];
      this.registrar(`${que}: 3/4 setOptions listo en ${msDesde(t)} ms (misma instancia)`);
    } catch (e) {
      this.registrar(`${que}: setOptions falló (${e?.message ?? e}); close() y una instancia nueva…`, "warn");
      try { this.manos.close?.(); } catch (_) { /* ya estaba rota */ }
      this.manos = null;
      await respiro();
      t = performance.now();
      try {
        [this.manos, this.delegadoManos, this.modeloManos] = await conLimite(crearManos(this.vision, this.archivos,
          p.modelo === "ligero", p.numHands, this.delegadoManos), LIMITE_MS, ([tarde]) => tarde.close?.());
        this.numManos = p.numHands;
        this.registrar(`${que}: 3/4 instancia nueva en ${msDesde(t)} ms (modelo ${this.modeloManos}, `
          + `${nombreDelegado(this.delegadoManos)})`);
      } catch (e2) {
        this.registrar(`${que}: tampoco se pudo crear de nuevo (${e2?.message ?? e2})`, "error");
        this.ocupado = false;
        this.pausar(false);
        this.emitir({ tipo: "error", mensaje: SIN_MANOS });
        return;
      }
    }
    await respiro();
    this.ocupado = false;
    this.ventana = null;                                    // la pausa no cuenta para los FPS
    this.calentando = true;                                 // ni la primera ventana: el grafo nuevo compila sombreadores (1.ª inferencia lenta)
    this.tCuadro = null;
    this.programar();
    this.registrar(`${que}: 4/4 bucle reanudado (pausa total ${msDesde(t0)} ms)`);
  }

  // Un proceso por fotograma nuevo de la cámara (patrón de los ejemplos de MediaPipe: requestAnimationFrame y solo
  // si cambió currentTime; requestVideoFrameCallback no siempre avisa con un <video> que no está en la página).
  // Mientras cambiarManos trabaja (ocupado) no se piden cuadros: el bucle queda en pausa
  programar() {
    if (this.activo && !this.ocupado) this.raf = requestAnimationFrame(() => this.fotograma());
  }

  fotograma() {
    if (!this.activo) return;
    const t = performance.now();
    if (this.tCuadro !== null && t - this.tCuadro > BLOQUEO_MS) {
      console.warn(`[motor] hilo principal bloqueado ${msDesde(this.tCuadro)} ms (último paso: ${this.paso})`);
    }
    this.tCuadro = t;
    try {
      if (this.ceder) this.ceder = false;                   // modo rendimiento: este cuadro es para la interfaz
      else if (this.video.readyState >= 2 && this.video.currentTime !== this.tVideo && !this.ocupado
               && performance.now() >= this.siguiente) {
        this.tVideo = this.video.currentTime;
        this.procesar();
      }
    } catch (e) {
      console.error("[motor] fotograma omitido:", e);       // un fotograma defectuoso no detiene el motor
    }
    this.programar();
  }

  // Tamaño de la entrada de MediaPipe con lado mayor `lado` (0 = el de la cámara), sin agrandar nunca
  medidas(lado) {
    const ancho = this.video.videoWidth, alto = this.video.videoHeight;
    const k = lado > 0 ? Math.min(1, lado / Math.max(ancho, alto)) : 1;
    return [Math.round(ancho * k), Math.round(alto * k)];
  }

  // El fotograma espejado (MediaPipe espera la imagen espejada) en un lienzo de lado mayor `lado`
  espejar(lienzo, pincel, lado) {
    const [w, h] = this.medidas(lado);
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    pincel.setTransform(-1, 0, 0, 1, w, 0);
    pincel.drawImage(this.video, 0, 0, w, h);
    return lienzo;
  }

  procesar() {
    const tInicio = performance.now(), capturaMs = Date.now();
    const ancho = this.video.videoWidth, alto = this.video.videoHeight;
    this.espejar(this.lienzo, this.pincel, this.entrada);
    if (`${ancho}x${alto}` !== this.tamanoVisto) {          // la resolución que de verdad entrega la cámara
      this.tamanoVisto = `${ancho}x${alto}`;
      console.info(`[motor] cámara ${nombreCamara(this.camara)}: entrega ${ancho}x${alto} (pedido `
        + `${MOVIL ? "ideal 480x360, máx 640x480" : "ideal 640x480"}) -> MediaPipe manos ${this.lienzo.width}x${this.lienzo.height}`);
    }
    this.marca = Math.max(this.marca + 1, Math.round(tInicio));   // detectForVideo exige marcas crecientes (ms)
    const tManos = performance.now();
    // Coordenadas normalizadas de la entrada reducida x tamaño de la cámara: todo lo de abajo sigue en sus píxeles
    const detecciones = leerManos(this.manos.detectForVideo(this.lienzo, this.marca), ancho, alto);
    const tRostro = performance.now();
    // Rostro 1 de cada rostroCada (como PROCESAR_ROSTRO_CADA de main.py: entre medias el analizador no se toca),
    // salvo mientras calibra: son 45 fotogramas de rostro y con 1 de cada 4 tardaba 4 veces más (en el replay de
    // frases se perdía el primer «?»). Apagado: sin cara, el analizador queda en SIN_ROSTRO y no pausa ni escribe
    const conRostro = !this.rostroActivo || this.traductor.analizador.baseCejas === null || (this.n + 1) % this.rostroCada === 0;
    const rostroCorre = conRostro && this.rostroActivo;
    if (rostroCorre) {                                      // su propio lienzo solo si su entrada es de otro tamaño
      const [w, h] = this.medidas(ENTRADA_ROSTRO);
      let fuente = this.lienzo;
      if (w !== this.lienzo.width || h !== this.lienzo.height) {
        this.lienzoRostro ??= document.createElement("canvas");
        this.pincelRostro ??= this.lienzoRostro.getContext("2d");
        fuente = this.espejar(this.lienzoRostro, this.pincelRostro, ENTRADA_ROSTRO);
      }
      this.cara = leerRostro(this.rostro.detectForVideo(fuente, this.marca), ancho, alto);
    } else if (conRostro) this.cara = null;
    const tMotor = performance.now();
    const ahora = tInicio / 1000;
    const { escritor } = this.traductor;
    const [manos] = this.traductor.paso(detecciones, this.cara, ahora, [ancho, alto], conRostro);
    const tFin = performance.now();

    for (const ev of escritor.sacarEventos()) this.politica.evento(ev, escritor.texto, ahora);
    this.politica.tick(escritor.texto, ahora);

    const vistas = {};
    for (const lado of LADOS) {
      const v = vistaMano(manos[lado], escritor.manos[lado], ahora);
      v.progreso = this.traductor.canales[lado].barra.actualizar(v.progreso);
      vistas[lado] = v;
    }
    this.principal = manoPrincipal(vistas, this.principal);
    const progreso = this.barra.actualizar(this.principal ? vistas[this.principal].progreso : 0.0);
    if (this.tAnterior !== null && ahora > this.tAnterior) {
      const instantaneo = 1 / (ahora - this.tAnterior);
      this.fps = this.fps === 0 ? instantaneo : this.fps * 0.9 + instantaneo * 0.1;
    }
    this.tAnterior = ahora;
    // El rostro de cada fotograma mientras calibra es pasajero: no cuenta para decidir si el equipo es lento
    const calibrando = rostroCorre && this.rostroCada > 1 && (this.n + 1) % this.rostroCada !== 0;
    const pasajero = calibrando ? (tMotor - tRostro) / 1000 : 0;
    this.vigilar(ahora, pasajero, tFin - tInicio - pasajero * 1000);
    if (this.rendimiento) {                                 // el hilo principal también es de la interfaz
      this.ceder = true;
      this.siguiente = detecciones.length ? 0 : tInicio + INTERVALO_SIN_MANOS * 1000;
    }
    const tiempos = { n: ++this.n, captura_ms: capturaMs, proceso_ms: r1(performance.now() - tInicio),
      manos_ms: r1(tRostro - tManos), rostro_ms: r1(tMotor - tRostro), motor_ms: r1(tFin - tMotor), descartados: 0 };
    const estado = estadoWeb(this.traductor, manos, vistas, this.principal, progreso, this.fps, this.voz.estadoWeb,
      [ancho, alto], this.diagnostico, tiempos);
    estado.gesto = this.gestos.web(ahora);
    const rostro = !this.rostroActivo ? (this.rendimiento ? "en pausa" : "apagado")
      : this.rostroCada > 1 ? `1 de cada ${this.rostroCada}` : "cada fotograma";
    estado.navegador = { camara: this.camara, camaras: this.camaras, rostro: this.rostroActivo ? "activo" : "apagado",
      rendimiento: this.rendimiento };
    const config = `manos ${this.modeloManos} en ${nombreDelegado(this.delegadoManos)}, ${this.numManos} `
      + `mano${this.numManos > 1 ? "s" : ""}, entrada ${this.lienzo.width}x${this.lienzo.height} · rostro ${rostro}`
      + `${this.rostroActivo ? ` en ${nombreDelegado(this.delegadoRostro)}` : ""} · cámara `
      + `${nombreCamara(this.camara)} ${ancho}x${alto}${MOVIL ? " · móvil" : ""}`
      + `${this.rendimiento ? " · MODO RENDIMIENTO" : ""}`
      + `${this.pedido ? ` · pendiente: ${describirManos(this.pedido)} (sin manos a la vista o a los ${ESPERA_MANOS_MS / 1000} s)` : ""}`;
    estado.diagnostico?.splice(1, 0, `MediaPipe: ${config}`);
    this.emitir(estado);
    if (PERF) {
      performance.measure("manos", { start: tManos, end: tRostro });
      if (rostroCorre) performance.measure("rostro", { start: tRostro, end: tMotor });
      performance.measure("motor", { start: tMotor, end: tFin });
      this.medir(tiempos, rostroCorre, ahora, config);
    }
    // pausa el bucle; este fotograma ya terminó (detectForVideo es síncrono: nunca hay dos inferencias a la vez)
    if (this.pedido && (!detecciones.length || performance.now() - this.pedidoDesde > ESPERA_MANOS_MS)) this.cambiarManos();
  }

  // FPS reales en ventanas de SEGUNDOS_VENTANA. La primera tras abrir la cámara o tras reconstruir Manos (cambiarManos) es de
  // calentamiento (MediaPipe compila sombreadores; no se cambia nada) y una con un hueco (pestaña oculta, cambio de modelo) se descarta. Después:
  // Android con 2 manos y > MS_UNA_MANO ms por fotograma -> 1 mano; < FPS_RENDIMIENTO -> modo rendimiento; < FPS_LIGERO -> modelo ligero.
  // pasajero: segundos de este fotograma que no se repetirán (rostro forzado mientras calibra); ms: lo que costó procesarlo, sin ellos
  vigilar(ahora, pasajero, ms) {
    const v = this.ventana;
    if (!v) { this.ventana = { t0: ahora, n: 0, pasajero: 0, ms: 0 }; return; }
    v.n++;
    v.pasajero += pasajero;
    v.ms += ms;
    const dt = ahora - v.t0;
    if (dt < SEGUNDOS_VENTANA) return;
    this.ventana = { t0: ahora, n: 0, pasajero: 0, ms: 0 };
    const fps = v.n / Math.max(dt - v.pasajero, 1e-3), msMedio = v.ms / v.n;
    if (this.calentando) this.registrar(`calentamiento: ${fps.toFixed(1)} FPS en ${dt.toFixed(1)} s (no cuenta; no se cambia nada)`);
    if (this.calentando || dt > 3 * SEGUNDOS_VENTANA) {
      this.calentando = false;
      return;
    }
    if (ANDROID && this.modoRendimiento === "auto" && this.numManos > 1 && !this.pedido?.numHands && msMedio > MS_UNA_MANO) {
      this.pedirManos({ numHands: 1 }, `${msMedio.toFixed(0)} ms por fotograma > ${MS_UNA_MANO} en ${dt.toFixed(1)} s`);
    } else if (!this.rendimiento && this.modoRendimiento === "auto" && fps < FPS_RENDIMIENTO) {
      this.ponerRendimiento(true, `${fps.toFixed(1)} FPS < ${FPS_RENDIMIENTO} en ${dt.toFixed(1)} s`
        + `${v.pasajero ? ` sin contar ${v.pasajero.toFixed(1)} s de calibración del rostro` : ""}`);
    } else if (!this.ligero && fps < FPS_LIGERO) this.aligerar(`${fps.toFixed(1)} FPS < ${FPS_LIGERO}`);
  }

  medir(t, conRostro, ahora, config) {
    const m = (this.perf ??= { t0: ahora, manos: [], rostro: [], motor: [], total: [] });
    m.manos.push(t.manos_ms);
    if (conRostro) m.rostro.push(t.rostro_ms);
    m.motor.push(t.motor_ms);
    m.total.push(t.proceso_ms);
    if (ahora - m.t0 < SEGUNDOS_PERF) return;
    const s = (xs) => `${cuantil(xs, 0.5).toFixed(0)}/${cuantil(xs, 0.95).toFixed(0)}`;
    console.info(`[perf] ${(m.manos.length / (ahora - m.t0)).toFixed(1)} FPS · ms mediana/p95: manos ${s(m.manos)} · `
      + `rostro ${s(m.rostro)} (${m.rostro.length} de ${m.manos.length}) · motor ${s(m.motor)} · total ${s(m.total)} | ${config}`);
    this.perf = null;
  }

  cerrarCamara() {
    globalThis.cancelAnimationFrame?.(this.raf);
    this.activo = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }

  pausar(avisar = true) {                                  // pausar_motor: la cámara se apaga; texto y práctica siguen
    if (this.activo) this.registrar("cámara en pausa");
    this.cerrarCamara();
    this.gestos?.ponerObjetivo(this.gestos.objetivo);       // sin un gesto a medias al reanudar
    if (avisar) this.emitir({ tipo: "pausa" });
  }

  close() { this.pausar(false); this.readyState = 3; }
}
