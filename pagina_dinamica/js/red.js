// Lo que la interfaz le manda al motor (WebSocket con server.py, o MotorLocal en el navegador: misma interfaz).
import { MOTOR_LOCAL } from "./constantes.js";
import { S } from "./estado.js";

const ABIERTO = 1;                                    // WebSocket.OPEN (MotorLocal también usa readyState = 1)

export function enviarJSON(obj) {
  if (S.socket && S.socket.readyState === ABIERTO) S.socket.send(JSON.stringify(obj));
}
export function enviar(accion) {
  enviarJSON({ accion });
}

// Preferencias que viven en el navegador y se mandan al motor en cada conexión (y al reanudar la cámara)
export function enviarPreferencias() {
  enviarJSON({ accion: "VOZ", activa: S.vozActiva, anunciar: false });
  enviarJSON({ accion: "VELOCIDAD", segundos: S.segundos });
  // preferencia: el modo rendimiento la guarda para cuando se apague, sin encender el rostro
  if (MOTOR_LOCAL) enviarJSON({ accion: "ROSTRO", activo: S.rostroPref, preferencia: true });
}
