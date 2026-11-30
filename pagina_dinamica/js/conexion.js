// Conexión con el motor: WebSocket a server.py o MotorLocal (web/motor/motor.js) en el navegador. Reparte los mensajes
// ("estado" por fotograma, "config", "pausa", "cargando", "error") a los manejadores que le pasa main_ui.js.
import { MOTOR_LOCAL, RUTA_MOTOR } from "./constantes.js";
import { S } from "./estado.js";
import { $ } from "./util.js";
import { enviarPreferencias } from "./red.js";
import { aviso, actualizarAviso, estadoConexion, marcarMotor } from "./avisos.js";
import { mostrarPausa, soltarCamara } from "./camara_ui.js";

let MotorLocal = null;                                     // clase de web/motor/motor.js (se importa al conectar)
let manejadores = null;                                    // { estado(msg), config(msg) }

export function conectar(m = manejadores) {
  manejadores = m;
  if (MOTOR_LOCAL && !MotorLocal) {
    aviso("Cargando el motor de reconocimiento…");
    import(RUTA_MOTOR)
      .then((mod) => { MotorLocal = mod.MotorLocal; conectar(); })
      .catch(() => aviso("No se pudo cargar el motor. Revisa la conexión y recarga la página.", true));
    return;
  }
  S.socket = MOTOR_LOCAL ? new MotorLocal() : new WebSocket(`ws://${location.host}/ws`);
  S.socket.onopen = () => {
    S.errorMotor = false;
    estadoConexion("vivo", "En vivo");
    enviarPreferencias();
    actualizarAviso();
  };
  S.socket.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.tipo === "estado") return manejadores.estado(msg);
    if (msg.tipo === "config") return manejadores.config(msg);
    if (msg.tipo === "pausa") return mostrarPausa();
    if (msg.tipo === "cargando") return aviso(msg.mensaje);   // motor en el navegador: descargando modelos
    if (msg.tipo === "error") {
      S.errorMotor = true;
      marcarMotor(true);                                // el botón Iniciar sirve para reintentar
      $("btn-voltear").disabled = false;
      estadoConexion("error", "Sin cámara");
      aviso(msg.mensaje, true, true);
    }
  };
  S.socket.onclose = () => {
    soltarCamara();                     // se reabre al reconectar (el servidor pudo reiniciarse)
    if (S.detenido) {
      estadoConexion("error", "Detenido");
      aviso("Traductor apagado. La cámara está apagada; ya puedes cerrar esta pestaña.", true);
      return;
    }
    estadoConexion("conectando", "Reconectando");
    aviso("Conexión perdida con el servidor. Reintentando…");
    setTimeout(conectar, 1000);
  };
}
