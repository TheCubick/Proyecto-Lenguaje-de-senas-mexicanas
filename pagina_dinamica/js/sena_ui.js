// Seña actual con su anillo de hold-to-type, «cómo se hace», y el estado de cada mano (etiqueta sobre el video y tarjeta mini).
import { $, poner, atributo, reiniciarAnimacion, nombreSena, fase } from "./util.js";
import { S } from "./estado.js";
import { LADOS, NOMBRE_LADO, CIRCUNFERENCIA } from "./constantes.js";
import { calcularEncuadre, encuadre, enPantalla } from "./esqueleto.js";

function textoEstado(e) {
  switch (e.estado) {
    case "registrada": return "Registrada";
    case "sostener": return `Mantén la seña quieta · ${Math.round(e.progreso)} %`;
    case "mover": return "En movimiento: haz el trazo o sostenla quieta";
    case "pose": return `Mueve la mano para escribir ${e.sena}`;
    default: return "Muestra una seña a la cámara con cualquier mano";
  }
}

export function mostrarSena(e) {
  const tarjeta = $("sena");
  const sena = e.sena ?? "–";
  atributo(tarjeta, "data-estado", e.estado);
  atributo(tarjeta, "data-fase", fase(e.estado, e.progreso));
  poner($("letra"), nombreSena(sena));
  $("letra").classList.toggle("larga", sena.length > 1);
  const pct = e.estado === "ninguna" ? 0 : e.progreso;
  $("anillo").style.strokeDashoffset = (CIRCUNFERENCIA * (1 - pct / 100)).toFixed(2);
  if (e.estado === "registrada" && S.estadoPrevio !== "registrada") reiniciarAnimacion(tarjeta, "pulso");
  S.estadoPrevio = e.estado;
  const lado = $("lado");
  atributo(lado, "data-lado", e.lado ?? "");
  poner(lado, e.lado ? NOMBRE_LADO[e.lado] : "Sin mano");
  poner($("estado-texto"), textoEstado(e));

  const g = S.guia[e.sena];
  $("como").hidden = !g;
  if (g) {
    poner($("como-desc"), g.desc);
    const pista = e.lado ? e.manos[e.lado].pista : null;
    poner($("como-mov"), g.mov ? `Movimiento: ${g.mov}` : pista ? `También: ${pista}` : "");
  }
  for (const clave in S.guia) S.guia[clave].li.classList.toggle("activa", clave === e.sena);
}

// Tarjeta mini de cada mano (panel Avanzado: estado_ui.js solo la pinta con el panel abierto)
export function mostrarMinis(e) {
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
  }
}

// Etiqueta flotante de cada mano sobre el video (siempre a la vista)
export function mostrarChips(e) {
  for (const l of LADOS) {
    const m = e.manos[l];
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
}
