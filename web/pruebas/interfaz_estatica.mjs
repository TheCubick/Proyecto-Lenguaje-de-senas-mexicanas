// Revisión estática de la interfaz (pagina_dinamica/): sin navegador ni dependencias. Busca lo que más se rompe al dividir y
// rediseñar: ids que el JS pide y no existen, imports que faltan o sobran, propiedades de S o de practica mal escritas,
// variables de CSS sin definir, archivos referenciados que no están y archivos demasiado largos.
// Uso (desde la raíz): node web/pruebas/interfaz_estatica.mjs
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";

const raiz = new URL("../../", import.meta.url);
const leer = (p) => readFileSync(new URL(p, raiz), "utf8");
const listar = (carpeta, ext) => readdirSync(new URL(carpeta, raiz)).filter((f) => f.endsWith(ext)).sort();
const LIMITE_LINEAS = 350;
let fallas = 0;
const comprobar = (ok, texto, detalle = "") => { console.log(`${ok ? "  ok " : "FALLA"} ${texto}${ok ? "" : ": " + detalle}`); if (!ok) fallas++; };

// Quita comentarios y cadenas; de las plantillas deja solo lo que va dentro de ${ }
function sinTextos(c) {
  let salida = "", i = 0;
  const hasta = (fin) => { while (i < c.length && !c.startsWith(fin, i)) i += c[i] === "\\" ? 2 : 1; i += fin.length; };
  const plantilla = () => {
    while (i < c.length && c[i] !== "`") {
      if (c[i] === "\\") { i += 2; continue; }
      if (c.startsWith("${", i)) {
        i += 2;
        let n = 1, ini = i;
        while (i < c.length && n) { n += c[i] === "{" ? 1 : c[i] === "}" ? -1 : 0; i++; }
        salida += " " + sinTextos(c.slice(ini, i - 1)) + " ";
      } else i++;
    }
    i++;
  };
  while (i < c.length) {
    if (c.startsWith("//", i)) hasta("\n");
    else if (c.startsWith("/*", i)) { i += 2; hasta("*/"); }
    else if (c[i] === '"' || c[i] === "'") { const q = c[i++]; hasta(q); salida += '""'; }
    else if (c[i] === "`") { i++; plantilla(); }
    else salida += c[i++];
  }
  return salida;
}

// ---------- archivos ----------
const html = leer("pagina_dinamica/index.html");
const modulos = listar("pagina_dinamica/js/", ".js");
const hojas = listar("pagina_dinamica/css/", ".css");
const codigo = Object.fromEntries(modulos.map((f) => [f, leer(`pagina_dinamica/js/${f}`)]));
const estilos = Object.fromEntries(hojas.map((f) => [f, leer(`pagina_dinamica/css/${f}`)]));

console.log(`# ${modulos.length} módulos JS, ${hojas.length} hojas CSS, index.html`);
const largos = [["index.html", html], ...modulos.map((f) => [f, codigo[f]]), ...hojas.map((f) => [f, estilos[f]])]
  .map(([n, t]) => [n, t.split("\n").length - (t.endsWith("\n") ? 1 : 0)]).filter(([, n]) => n > LIMITE_LINEAS);
comprobar(!largos.length, `ningún archivo pasa de ${LIMITE_LINEAS} líneas`, largos.map(([n, l]) => `${n} ${l}`).join(", "));

// ---------- HTML: ids, enlaces ----------
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const repetidos = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
comprobar(!repetidos.length, `ids únicos en index.html (${ids.length})`, repetidos.join(", "));
const faltanArchivos = [...html.matchAll(/(?:href|src)="(\/pagina_dinamica\/[^"?#]+)"/g)].map((m) => m[1]).filter((r) => !existsSync(new URL(r.slice(1), raiz)));
comprobar(!faltanArchivos.length, "todos los href / src de index.html existen", faltanArchivos.join(", "));
const enlazadas = [...html.matchAll(/href="\/pagina_dinamica\/css\/([^"]+)"/g)].map((m) => m[1]);
comprobar(hojas.every((h) => enlazadas.includes(h)) && enlazadas.every((h) => hojas.includes(h)), "index.html enlaza cada hoja de css/ y solo esas", hojas.filter((h) => !enlazadas.includes(h)).join(", "));
// un botón con solo icono necesita aria-label; uno con texto, ese texto
const botones = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
const sinNombre = botones.filter(([, atr, dentro]) => !/aria-label="[^"]+"/.test(atr) && !dentro.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").trim());
comprobar(!sinNombre.length, `todo <button> de index.html tiene nombre accesible: texto o aria-label (${botones.length})`, sinNombre.map(([, atr]) => atr.trim().slice(0, 60)).join(" | "));
const manifiesto = JSON.parse(leer("pagina_dinamica/manifest.json"));
comprobar(manifiesto.icons.every((i) => existsSync(new URL(i.src.slice(1), raiz))), "los íconos del manifest.json existen");

// ---------- JS: ids pedidos ----------
const usados = new Set();
for (const [f, c] of Object.entries(codigo)) {
  for (const m of c.matchAll(/(?:\$|getElementById)\(\s*"([^"]+)"\s*\)/g)) usados.add(m[1]);
  for (const m of c.matchAll(/\$\(\s*`([\w-]*)\$\{(\w+)\}`\s*\)/g)) ["Izq", "Der"].forEach((l) => usados.add(m[1] + l));   // mini-${l}, chip-${l}
}
const sinId = [...usados].filter((x) => !ids.includes(x));
comprobar(!sinId.length, `todos los ids que pide el JS existen (${usados.size})`, sinId.join(", "));

// ---------- JS: imports / exports ----------
const exporta = {};
for (const [f, c] of Object.entries(codigo)) {
  const s = new Set();
  for (const m of c.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([\w$]+)/gm)) s.add(m[1]);
  exporta[f] = s;
}
const todos = new Set(Object.values(exporta).flatMap((s) => [...s]));
const problemas = [];
for (const [f, c] of Object.entries(codigo)) {
  const limpio = sinTextos(c);
  const cuerpo = limpio.replace(/^import[\s\S]*?from\s*""\s*;?/gm, "");
  const importados = new Set();
  for (const m of c.matchAll(/^import\s*\{([^}]*)\}\s*from\s*"\.\/([\w]+\.js)"/gm)) {
    for (const n of m[1].split(",").map((x) => x.trim()).filter(Boolean)) {
      importados.add(n);
      if (!exporta[m[2]]) problemas.push(`${f}: importa de un módulo que no existe (${m[2]})`);
      else if (!exporta[m[2]].has(n)) problemas.push(`${f}: ${m[2]} no exporta ${n}`);
      if (!new RegExp(`(?<![\\w$.])${n.replace("$", "\\$")}(?![\\w$])`).test(cuerpo)) problemas.push(`${f}: importa ${n} y no lo usa`);
    }
  }
  const locales = new Set(importados);
  for (const m of cuerpo.matchAll(/\b(?:function\*?|const|let|var|class)\s+([\w$]+)/g)) locales.add(m[1]);
  for (const m of cuerpo.matchAll(/\b(?:const|let|var)\s*[[{]([^\]}=]*)[\]}]\s*=/g)) m[1].split(",").forEach((n) => locales.add(n.split(":").pop().trim()));
  for (const m of cuerpo.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)/g)) {
    const nombre = m[1], antes = cuerpo.slice(0, m.index).trimEnd().at(-1), despues = cuerpo.slice(m.index + nombre.length).trimStart()[0];
    if (!todos.has(nombre) || locales.has(nombre) || (despues === ":" && (antes === "{" || antes === ","))) continue;
    problemas.push(`${f}: usa ${nombre} sin importarlo`);
  }
}
comprobar(!problemas.length, `imports y exports consistentes (${Object.values(exporta).reduce((a, s) => a + s.size, 0)} exportados)`, [...new Set(problemas)].join("; "));

// ---------- JS: propiedades de S y practica ----------
const claves = (nombre) => {
  const cuerpo = new RegExp(`export const ${nombre} = \\{([\\s\\S]*?)\\n\\};`).exec(codigo["estado.js"])[1];
  return new Set([...cuerpo.matchAll(/^ {2}([\w$]+):/gm)].map((m) => m[1]));
};
for (const nombre of ["S", "practica"]) {
  const validas = claves(nombre), malas = new Set();
  for (const [f, c] of Object.entries(codigo)) {
    for (const m of sinTextos(c).matchAll(new RegExp(`(?<![\\w$.])${nombre}\\.([\\w$]+)`, "g"))) if (!validas.has(m[1])) malas.add(`${f}: ${nombre}.${m[1]}`);
  }
  comprobar(!malas.size, `${nombre}.propiedad: todas existen en estado.js (${validas.size})`, [...malas].join("; "));
}

// ---------- CSS ----------
const definidas = new Set();
for (const t of Object.values(estilos)) for (const m of t.matchAll(/(--[\w-]+)\s*:/g)) definidas.add(m[1]);
for (const c of Object.values(codigo)) for (const m of c.matchAll(/(?:setProperty\(\s*[`"]|\bvar\()?(--[\w-]+)/g)) if (/setProperty\(\s*[`"]--/.test(m[0])) definidas.add(m[1]);
for (const [h, t] of Object.entries(estilos)) {
  const sinComentarios = t.replace(/\/\*[\s\S]*?\*\//g, "");
  comprobar(sinComentarios.split("{").length === sinComentarios.split("}").length, `${h}: llaves balanceadas`);
  const sinDefinir = [...new Set([...sinComentarios.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]).filter((v) => !definidas.has(v)))];
  comprobar(!sinDefinir.length, `${h}: toda var(--x) está definida`, sinDefinir.join(", "));
  const urls = [...sinComentarios.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]).filter((u) => !existsSync(new URL(`pagina_dinamica/css/${u}`, raiz)));
  comprobar(!urls.length, `${h}: los url() existen`, urls.join(", "));
}
const idsEnCss = new Set();
for (const t of Object.values(estilos)) for (const m of t.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/#([a-z][\w-]*)(?=[\s,.{:>[)+~]|$)/gi)) if (!/^[0-9a-f]{3,8}$/i.test(m[1])) idsEnCss.add(m[1]);
const cssSinId = [...idsEnCss].filter((x) => !ids.includes(x));
comprobar(!cssSinId.length, `los #id de las hojas existen en index.html (${idsEnCss.size})`, cssSinId.join(", "));

// Clips de referencia de Práctica (versión web, python/exportar_clips.py): los de config.json existen y pesan poco para el celular y el despliegue
const demosWeb = Object.values(JSON.parse(leer("web/datos/config.json")).demos ?? {});
const pesos = demosWeb.map((d) => { const u = new URL(d.url.slice(1), raiz); return existsSync(u) ? statSync(u).size : -1; });
comprobar(demosWeb.length > 0 && pesos.every((p) => p > 0), `los ${demosWeb.length} clips de config.json existen en disco`, demosWeb.filter((_, i) => pesos[i] < 0).map((d) => d.url).join(", "));
comprobar(Math.max(...pesos) <= 200 * 1024 && pesos.reduce((a, b) => a + b, 0) <= 12 * 1024 * 1024, `y pesan poco: máx ${(Math.max(...pesos) / 1024).toFixed(0)} KB, total ${(pesos.reduce((a, b) => a + b, 0) / 1048576).toFixed(2)} MB (límite 200 KB y 12 MB)`);
const cfgWeb = JSON.parse(leer("web/datos/config.json"));
const sinClip = (cfgWeb.gestos ?? []).filter((g) => !cfgWeb.demos?.[g]);
comprobar(sinClip.length === 0, `todas las palabras, frases y números de Práctica (${cfgWeb.gestos?.length}) tienen su clip`, sinClip.join(", "));

console.log(fallas ? `\nINTERFAZ ESTÁTICA: ${fallas} fallas` : "\nINTERFAZ ESTÁTICA: sin fallas");
process.exit(fallas ? 1 : 0);
