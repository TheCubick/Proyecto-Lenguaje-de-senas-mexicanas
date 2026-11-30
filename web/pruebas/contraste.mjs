// Contraste WCAG de la paleta real (pagina_dinamica/css/tokens.css), en claro y en oscuro: texto 4.5:1 sobre cada superficie
// (y sobre su propio tinte del 12 %, que es el fondo de los botones de tono) y controles / bordes 3:1.
// Uso (desde la raíz): node web/pruebas/contraste.mjs     Repítelo si cambias un color de tokens.css.
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../pagina_dinamica/css/tokens.css", import.meta.url), "utf8");
const bloque = (selector) => {                              // el bloque que EMPIEZA una línea con ese selector (no el comentario de arriba)
  const cuerpo = new RegExp("^" + selector.replace(/[[\]().]/g, "\\$&") + "\\s*\\{([\\s\\S]*?)\\n\\}", "m").exec(css)[1];
  return Object.fromEntries([...cuerpo.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));
};
const temas = { oscuro: bloque(':root, [data-theme="dark"]'), claro: bloque('[data-theme="light"]') };

const luz = (h) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const razon = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mezcla = (a, b, p) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * p + parseInt(b.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, "0")).join("");

let fallas = 0, pares = 0;
for (const [tema, v] of Object.entries(temas)) {
  console.log(`# Tema ${tema} (${Object.keys(v).length} colores leídos)`);
  const revisar = (nombre, fg, bg, minimo) => {
    const r = razon(fg, bg);
    pares++;
    if (r < minimo) { fallas++; console.log(`FALLA ${nombre}: ${r.toFixed(2)} < ${minimo}  (${fg} sobre ${bg})`); }
    return r;
  };
  const textos = ["--texto", "--suave", "--tenue", "--azul", "--azul-claro", "--verde", "--ambar", "--rojo", "--violeta"];
  const minimos = {};
  for (const t of textos) {
    const sobre = { fondo: v["--fondo"], superficie: v["--superficie"], "superficie-2": v["--superficie-2"], tinte: mezcla(v[t], v["--superficie-2"], 0.12) };
    minimos[t] = Math.min(...Object.entries(sobre).map(([n, bg]) => revisar(`${t} sobre ${n}`, v[t], bg, 4.5)));
  }
  revisar("--sub-texto sobre --pantalla (texto traducido)", v["--sub-texto"], v["--pantalla"], 4.5);
  revisar("--tenue sobre --pantalla (aviso vacío)", v["--tenue"], v["--pantalla"], 4.5);
  revisar("--sobre-color sobre --primario (botón principal)", v["--sobre-color"], v["--primario"], 4.5);
  revisar("--sobre-color sobre --violeta-fill (pestaña Práctica)", v["--sobre-color"], v["--violeta-fill"], 4.5);
  revisar("--sobre-verde sobre --verde", v["--sobre-verde"], v["--verde"], 4.5);
  revisar("--borde-control sobre --superficie", v["--borde-control"], v["--superficie"], 3);
  revisar("--borde-control sobre --fondo", v["--borde-control"], v["--fondo"], 3);
  revisar("--primario sobre --fondo (botón sin texto)", v["--primario"], v["--fondo"], 3);
  console.log("  peor caso de texto: " + Object.entries(minimos).map(([n, r]) => `${n.slice(2)} ${r.toFixed(2)}`).join(" · "));
}
console.log(fallas ? `\nCONTRASTE: ${fallas} de ${pares} pares fallan` : `\nCONTRASTE: ${pares} pares, todos cumplen WCAG AA`);
process.exit(fallas ? 1 : 0);
