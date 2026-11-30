// Configuración que manda el motor una vez por conexión: guía, bases de los trazos, huesos, demos, poses y frases.
import { $ } from "./util.js";
import { S, practica } from "./estado.js";
import { fraccionCejas } from "./rostro_ui.js";
import { construirGuia } from "./guia.js";
import { construirTira, construirChips, construirChipsGestos, sincronizarGesto } from "./practica.js";
import { actualizarReferencia } from "./practica_ref.js";

export function configurar(cfg) {
  S.umbralCejas = cfg.umbral_cejas;
  S.bases = cfg.bases;
  S.demos = cfg.demos ?? {};
  S.poses = cfg.poses ?? {};
  S.conexiones = cfg.conexiones;
  $("cejas-umbral").style.left = `${fraccionCejas(S.umbralCejas) * 100}%`;
  construirGuia(cfg.guia);
  construirTira();
  construirChips();                     // los niveles del deletreo dependen de qué letras llevan movimiento
  S.gestos = cfg.gestos ?? [];
  if (!S.gestos.includes(practica.gesto)) practica.gesto = S.gestos[0] ?? null;
  construirChipsGestos();
  actualizarReferencia();
  sincronizarGesto();                   // en cada conexión: el motor pudo reiniciarse sin objetivo
}
