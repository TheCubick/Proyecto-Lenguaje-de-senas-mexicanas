// DOM mínimo para probar la interfaz (pagina_dinamica/) en Node, sin navegador. Se arma con el árbol real de index.html
// (mismos id, clases y atributos) y falla en voz alta si el JS pide un id o un selector que no existe. No calcula estilos
// ni dibuja: recuerda lo que la interfaz le hace (texto, atributos, clases, estilos y oyentes) para poder comprobarlo.
const VACIOS = new Set(["meta", "link", "img", "input", "br", "hr", "source", "col", "base", "wbr"]);
const ENTIDADES = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&nbsp;": " " };
const kebab = (s) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

function contexto2D() {                                    // cualquier método del canvas existe y no hace nada
  return new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}

// Selector compuesto: etiqueta, #id, .clase y [atributo] / [atributo="valor"]; los espacios son descendientes
function parteSelector(texto) {
  const m = /^([a-zA-Z][\w-]*)?((?:[#.][\w-]+|\[[^\]]+\])*)$/.exec(texto);
  if (!m) throw new Error(`selector no soportado por dom_falso: ${texto}`);
  const reglas = [...m[2].matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g)];
  return (e) => (!m[1] || e.localName === m[1]) && reglas.every(([, id, clase, nombre, v1, v2, v3]) => {
    if (id) return e.id === id;
    if (clase) return e.classList.contains(clase);
    const v = v1 ?? v2 ?? v3;
    return v === undefined ? e.attrs.has(nombre) : e.attrs.get(nombre) === v;
  });
}

export class Elemento {
  constructor(etiqueta, atributos = {}) {
    this.localName = etiqueta;
    this.tagName = etiqueta.toUpperCase();
    this.attrs = new Map(Object.entries(atributos));
    this.hijos = [];
    this.padre = null;
    this.oyentes = {};
    this.style = Object.assign(Object.create(null), { setProperty(n, v) { this[n] = String(v); }, getPropertyValue(n) { return this[n] ?? ""; } });
    this.value = "";
    this.width = 300; this.height = 150;
    this.readyState = 4; this.videoWidth = 0; this.videoHeight = 0; this.naturalWidth = 0; this.currentTime = 0;
    this.scrollTop = 0; this.scrollLeft = 0; this.scrollHeight = 0; this.offsetWidth = 40; this.clientWidth = 300;
    this.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === "string" ? this.attrs.get("data-" + kebab(k)) : undefined),
      set: (_, k, v) => { this.attrs.set("data-" + kebab(k), String(v)); return true; },
      deleteProperty: (_, k) => { this.attrs.delete("data-" + kebab(k)); return true; },
    });
    const clases = () => new Set((this.attrs.get("class") ?? "").split(/\s+/).filter(Boolean));
    const guardar = (s) => this.attrs.set("class", [...s].join(" "));
    this.classList = {
      add: (...c) => { const s = clases(); c.forEach((x) => s.add(x)); guardar(s); },
      remove: (...c) => { const s = clases(); c.forEach((x) => s.delete(x)); guardar(s); },
      toggle: (c, f) => { const s = clases(), poner = f ?? !s.has(c); poner ? s.add(c) : s.delete(c); guardar(s); return poner; },
      contains: (c) => clases().has(c),
    };
  }
  get id() { return this.attrs.get("id") ?? ""; }
  set id(v) { this.attrs.set("id", v); }
  get className() { return this.attrs.get("class") ?? ""; }
  set className(v) { this.attrs.set("class", v); }
  get title() { return this.attrs.get("title") ?? ""; }
  set title(v) { this.attrs.set("title", v); }
  get hidden() { return this.attrs.has("hidden"); }
  set hidden(v) { v ? this.attrs.set("hidden", "") : this.attrs.delete("hidden"); }
  get disabled() { return this.attrs.has("disabled"); }
  set disabled(v) { v ? this.attrs.set("disabled", "") : this.attrs.delete("disabled"); }
  get type() { return this.attrs.get("type") ?? ""; }
  set type(v) { this.attrs.set("type", v); }
  get src() { return this.attrs.get("src") ?? ""; }
  set src(v) { this.attrs.set("src", v); }
  get alt() { return this.attrs.get("alt") ?? ""; }
  get content() { return this.attrs.get("content") ?? ""; }
  set content(v) { this.attrs.set("content", v); }
  get textContent() { return this.hijos.map((h) => (typeof h === "string" ? h : h.textContent)).join(""); }
  set textContent(v) { this.hijos.forEach((h) => { if (typeof h !== "string") h.padre = null; }); this.hijos = v === "" ? [] : [String(v)]; }
  get children() { return this.hijos.filter((h) => typeof h !== "string"); }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  getAttribute(n) { return this.attrs.get(n) ?? null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  hasAttribute(n) { return this.attrs.has(n); }
  append(...nodos) { for (const n of nodos) { if (n instanceof Elemento) n.padre = this; this.hijos.push(n instanceof Elemento ? n : String(n)); } }
  replaceWith(otro) {
    const i = this.padre.hijos.indexOf(this);
    this.padre.hijos[i] = otro; otro.padre = this.padre; this.padre = null;
  }
  remove() { if (this.padre) this.padre.hijos = this.padre.hijos.filter((h) => h !== this); this.padre = null; }
  *descendientes() { for (const h of this.children) { yield h; yield* h.descendientes(); } }
  encaja(partes) {                                      // la última parte en este elemento y las demás en sus ancestros
    if (!partes.at(-1)(this)) return false;
    let a = this.padre;
    for (let i = partes.length - 2; i >= 0; i--) { while (a && !partes[i](a)) a = a.padre; if (!a) return false; a = a.padre; }
    return true;
  }
  querySelectorAll(sel) {
    const partes = sel.trim().split(/\s+/).map(parteSelector);
    return [...this.descendientes()].filter((e) => e.encaja(partes));
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  matches(sel) { return sel === ":focus-visible" ? false : this.encaja(sel.trim().split(/\s+/).map(parteSelector)); }
  closest(sel) { for (let e = this; e; e = e.padre) if (e.matches(sel)) return e; return null; }
  contains(otro) { for (let e = otro; e; e = e.padre) if (e === this) return true; return false; }
  addEventListener(tipo, f) { (this.oyentes[tipo] ??= []).push(f); }
  removeEventListener(tipo, f) { this.oyentes[tipo] = (this.oyentes[tipo] ?? []).filter((x) => x !== f); }
  dispatchEvent(ev) { ev.target ??= this; for (const f of this.oyentes[ev.type] ?? []) f(ev); return true; }
  click() { if (!this.disabled) this.dispatchEvent({ type: "click", target: this, preventDefault() {}, stopPropagation() {} }); }
  focus() { Elemento.enfocado = this; Elemento.alEnfocar?.(this); }             // enfocado: el que tiene el foco; alEnfocar: el aviso focusin
  blur() { if (Elemento.enfocado === this) Elemento.enfocado = null; }
  scrollTo() {} pause() {}
  async play() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }; }
  getContext() { return (this.ctx ??= contexto2D()); }
}

function atributos(texto) {
  const r = {};
  for (const m of texto.matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) r[m[1]] = m[2] ?? m[3] ?? m[4] ?? "";
  return r;
}

export function parsearHTML(texto) {
  const raiz = new Elemento("#documento");
  const pila = [raiz];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*(\/?)>|([^<]+)/gi;
  let m;
  while ((m = re.exec(texto))) {
    if (m[1]) {
      const i = pila.findLastIndex((e) => e.localName === m[1].toLowerCase());
      if (i > 0) pila.length = i;
    } else if (m[2]) {
      const etiqueta = m[2].toLowerCase(), el = new Elemento(etiqueta, atributos(m[3]));
      pila.at(-1).append(el);
      if (etiqueta === "script" || etiqueta === "style") re.lastIndex = texto.indexOf(">", texto.indexOf("</" + etiqueta, re.lastIndex)) + 1;
      else if (!VACIOS.has(etiqueta) && !m[4]) pila.push(el);
    } else if (m[5] !== undefined) {
      pila.at(-1).hijos.push(m[5].replace(/&\w+;/g, (e) => ENTIDADES[e] ?? e));
    }
  }
  return raiz;
}

export function crearDocumento(html) {
  const raiz = parsearHTML(html);
  const cache = new Map();
  const enArbol = (e) => { while (e.padre) e = e.padre; return e === raiz; };
  const oyentes = {};
  const doc = {
    raiz, hidden: false,
    documentElement: raiz.querySelector("html"), body: raiz.querySelector("body"),
    getElementById(id) {
      let e = cache.get(id);
      if (!e || !enArbol(e)) {
        e = [...raiz.descendientes()].find((x) => x.id === id);
        if (!e) throw new Error(`id inexistente en index.html: ${id}`);
        cache.set(id, e);
      }
      return e;
    },
    querySelector: (s) => raiz.querySelector(s),
    querySelectorAll: (s) => raiz.querySelectorAll(s),
    createElement: (etiqueta) => new Elemento(etiqueta),
    addEventListener(tipo, f) { (oyentes[tipo] ??= []).push(f); },
    dispatchEvent(ev) { for (const f of oyentes[ev.type] ?? []) f(ev); },
  };
  Elemento.alEnfocar = (el) => doc.dispatchEvent({ type: "focusin", target: el });    // como el navegador: focus() avisa a quien escucha focusin
  return doc;
}
