// PWA: Service Worker del motor en el navegador (pagina_dinamica/sw.js). Con el motor de Python no se usa.
import { MOTOR_LOCAL } from "./constantes.js";

// El segundo arranque en el celular no vuelve a bajar los ~25 MB. ?sw=0 lo quita y vacía las cachés (depurar)
export function registrarServiceWorker() {
  if (!MOTOR_LOCAL || !("serviceWorker" in navigator)) return;
  if (new URLSearchParams(location.search).get("sw") === "0") {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
    caches.keys().then((ks) => ks.forEach((k) => caches.delete(k)));
  } else navigator.serviceWorker.register("sw.js").catch(() => {});
}
