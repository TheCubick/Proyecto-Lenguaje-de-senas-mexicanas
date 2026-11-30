// Service Worker del motor en el navegador (app.js lo registra solo con ?motor=navegador o fuera de localhost; el
// modo Python no lo usa). Para que el segundo arranque en el celular no baje otra vez los ~25 MB:
// - cache primero (sin red): plantillas.bin?v=<versión> (la versión sale de plantillas.json, así que un export nuevo
//   es otra URL), el modelo ligero de manos, los íconos y lo de los CDN de MediaPipe (wasm y modelos, con versión en
//   la URL). Si re-exportas hand_landmarker_lite.task, sube VERSION.
// - red primero (3 s) con copia de respaldo: HTML, JS, CSS y los .json, para no servir código viejo y para abrir sin red.
// Lo que no es GET, trae Range o no está en estas listas pasa sin tocar.
const VERSION = "lsm-v1";
const ESTATICO = `${VERSION}-estatico`;
const GRANDE = `${VERSION}-grande`;
const ESPERA_RED_MS = 3000;
const CDN = new Set(["cdn.jsdelivr.net", "storage.googleapis.com"]);
const SIN_CADUCAR = /\/icono[^/]*\.(png|svg)$|\/hand_landmarker_lite\.task$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys()
    .then((claves) => Promise.all(claves.filter((k) => !k.startsWith(`${VERSION}-`)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));

async function primeroCache(peticion) {
  const cache = await caches.open(GRANDE);
  const guardada = await cache.match(peticion);
  if (guardada) return guardada;
  const respuesta = await fetch(peticion);
  if (respuesta.ok) cache.put(peticion, respuesta.clone()).catch(() => {});   // no guarda opacas (status 0) ni 206
  return respuesta;
}

async function primeroRed(peticion) {
  const cache = await caches.open(ESTATICO);
  const red = fetch(peticion).then((r) => { if (r.ok) cache.put(peticion, r.clone()).catch(() => {}); return r; });
  const guardada = await cache.match(peticion, { ignoreSearch: peticion.mode === "navigate" });
  if (!guardada) return red;
  const lenta = new Promise((listo) => setTimeout(() => listo(guardada), ESPERA_RED_MS));
  return Promise.race([red, lenta]).catch(() => guardada);                    // sin red: la copia
}

self.addEventListener("fetch", (e) => {
  const peticion = e.request;
  if (peticion.method !== "GET" || peticion.headers.has("range")) return;
  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin) {
    if (CDN.has(url.hostname)) e.respondWith(primeroCache(peticion));
  } else if (SIN_CADUCAR.test(url.pathname) || (url.pathname.endsWith("/plantillas.bin") && url.searchParams.has("v"))) {
    e.respondWith(primeroCache(peticion));
  } else if (peticion.mode === "navigate" || /^\/(pagina_dinamica|web)\//.test(url.pathname)) {
    e.respondWith(primeroRed(peticion));
  }
});
