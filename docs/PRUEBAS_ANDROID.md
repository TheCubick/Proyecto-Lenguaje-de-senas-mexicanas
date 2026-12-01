# Pruebas en un Android por USB

Prueba la versión web (motor en el navegador) en un teléfono real sin desplegar a Vercel: el celular abre `http://localhost:8000`, que por `adb reverse` es esta laptop.

## Una sola vez

1. Laptop: `winget install Genymobile.scrcpy` (trae `adb` y `scrcpy`). Python del venv ya está.
2. Teléfono: Ajustes > Acerca del teléfono > toca 7 veces "Número de compilación"; luego Opciones de desarrollador > **Depuración por USB**.
3. Conecta el cable y acepta "¿Permitir depuración por USB?" (marca "Permitir siempre").

## Cada prueba

Desde la raíz del proyecto:

```powershell
powershell -ExecutionPolicy Bypass -File web\pruebas\android.ps1 -Espejo
```

El script, en orden: busca `adb`, comprueba que haya un equipo autorizado (`adb devices`), hace `adb reverse tcp:8000 tcp:8000`, abre la URL de prueba en el Chrome del celular, abre `chrome://inspect/#devices` en la laptop, lanza `scrcpy` (con `-Espejo`: la pantalla del teléfono en la laptop) y deja corriendo `web\pruebas\servir.py` (servidor sin caché) hasta Ctrl+C. Si no pasa a `-Espejo`, no abre `scrcpy`. Otro puerto: `-Puerto 8001`.

Para ver la consola: en `chrome://inspect/#devices` pulsa **Inspect** bajo la pestaña del celular y abre la pestaña **Console**. Con `?perf=1` sale cada 5 s una línea `[perf]` con FPS y mediana/p95 de manos, rostro y total. Con **D** (o el botón Diagnóstico del engranaje *Avanzado*, en *Calibración y herramientas*) la segunda línea del panel dice qué corre: modelo, delegado, manos, entrada, cámara.

Paso a mano, si no quieres el script: `adb devices` (debe decir `device`), `adb reverse tcp:8000 tcp:8000`, `python web\pruebas\servir.py 8000` y en el celular `http://localhost:8000/pagina_dinamica/index.html?motor=navegador&perf=1` (con `&vista=traducir` entra directo a la cámara, sin pasar por Home).

## Parámetros de la URL

Se agregan con `&` después de `?motor=navegador&perf=1`:

| Parámetro | Efecto |
|---|---|
| `perf=1` | `[perf]` cada 5 s en la consola y marcas en la pestaña Performance |
| `delegado=gpu` / `delegado=cpu` | Fija GPU (WebGL) o CPU (WASM) al arrancar; sin él, GPU y CPU solo si la GPU falla. Nunca cambia en caliente |
| `entrada=256` / `320` / `480` / `0` | Lado mayor de la imagen que recibe MediaPipe Manos (0 = la de la cámara) |
| `modelo=ligero` / `completo` | Modelo de manos |
| `rendimiento=1` / `0` | 1: modo rendimiento desde el arranque (1 mano y sin rostro); 0: nunca automático |
| `sw=0` | Quita el Service Worker y vacía sus cachés (ver abajo) |

Para comparar configuraciones cambia un solo parámetro por prueba, deja pasar la calibración del rostro (unos 2 s) y anota la línea `MediaPipe:` del Diagnóstico y un `[perf]`.

## Si algo falla

| Síntoma | Qué hacer |
|---|---|
| `unauthorized` / el script dice que no autorizó | Mira la pantalla del teléfono y acepta la depuración; si no sale, desconecta, `adb kill-server` y vuelve a conectar. Revoca autorizaciones en Opciones de desarrollador si sigue |
| "No hay ningún Android conectado" | Cable de datos (no solo de carga), modo USB "Transferencia de archivos", `adb devices` |
| Chrome del celular: `ERR_CONNECTION_REFUSED` | `adb reverse` se pierde al reconectar el cable o reiniciar `adb`: vuelve a correr el script. Revisa que `servir.py` siga abierto |
| Puerto 8000 ocupado | `netstat -ano \| findstr :8000` y cierra ese proceso, o usa `-Puerto 8001` |
| No aparece el dispositivo en `chrome://inspect` | Abre la URL en Chrome (no en otro navegador), pantalla encendida, y "Discover USB devices" activado |
| Sigue la versión vieja | `servir.py` manda `no-store`, así que casi seguro es el Service Worker o la caché del celular: abre la URL con `&sw=0`, recarga, y quita `&sw=0` (también sirve Chrome > Configuración del sitio > Borrar datos). En DevTools: Application > Storage > Clear site data |
| La cámara no abre | Debe ser `localhost` (por `adb reverse`), no la IP de la laptop: sin HTTPS el navegador no deja usar la cámara |
| La página se congela | Anota la última línea `[motor] …` de la consola: dice en qué paso fue (ver "Modo web" en `CLAUDE.md`) |
