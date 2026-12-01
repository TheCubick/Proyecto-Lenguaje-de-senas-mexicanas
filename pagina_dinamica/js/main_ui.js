// Traductor LSM · interfaz web dinámica. Orquestador: arma los módulos en orden y arranca en Home (o en la vista que pida
// ?vista=traducir|practica). La interfaz no reconoce nada: muestra el estado JSON que manda el motor (server.py por
// WebSocket, o web/motor/motor.js en el navegador), dibuja el esqueleto encima del video y manda las acciones.
// Se importa todo desde aquí a propósito: el navegador pide los módulos en paralelo y no de uno en uno.
import { S, practica } from "./estado.js";
import { ANDROID } from "./constantes.js";
import { registrarServiceWorker } from "./pwa.js";
import { iniciarTema, iniciarAccesibilidad } from "./tema_accesibilidad.js";
import { iniciarMenu } from "./menu.js";
import { iniciarFps } from "./fps_ui.js";
import { iniciarAjustes } from "./traductor_ui.js";
import { iniciarRostro } from "./rostro_ui.js";
import { prepararVideo, iniciarCamaraUI } from "./camara_ui.js";
import { iniciarEsqueleto } from "./esqueleto.js";
import { iniciarBucle } from "./bucle.js";
import { iniciarGuia } from "./guia.js";
import { iniciarReferencia } from "./practica_ref.js";
import { iniciarPractica } from "./practica.js";
import { iniciarEvaluacion } from "./practica_eval.js";
import { iniciarHistorial } from "./historial.js";
import { iniciarTeclado } from "./teclado.js";
import { iniciarNavegacion } from "./navegacion.js";
import { conectar } from "./conexion.js";
import { mostrarEstado } from "./estado_ui.js";
import { configurar } from "./configuracion.js";

globalThis.lsm = { S, practica };                      // depurar desde la consola (chrome://inspect): lsm.S.socket, lsm.S.ultimo

document.documentElement.classList.toggle("android", ANDROID);   // css/android.css
registrarServiceWorker();
prepararVideo();                                       // con el motor del navegador, el <img> del MJPEG pasa a <video>
iniciarTema();                                         // primero: deja listos los colores del esqueleto
iniciarAccesibilidad();
iniciarMenu();
iniciarFps();
iniciarAjustes();
iniciarRostro();
iniciarCamaraUI();
iniciarEsqueleto();
iniciarBucle();
iniciarGuia();
iniciarReferencia();                                   // antes que Práctica: su arranque dibuja la referencia
iniciarPractica();
iniciarEvaluacion();
iniciarHistorial();
iniciarTeclado();

const pedida = new URLSearchParams(location.search).get("vista");
iniciarNavegacion(() => conectar({ estado: mostrarEstado, config: configurar }), ["traducir", "practica"].includes(pedida) ? pedida : "home");
