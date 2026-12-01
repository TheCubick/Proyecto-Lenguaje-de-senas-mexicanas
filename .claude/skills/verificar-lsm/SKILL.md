---
name: verificar-lsm
description: Validaciones obligatorias del Traductor LSM después de editar python/, web/motor/ o pagina_dinamica/ y antes de dar la tarea por terminada (pyflakes, node --check, paridad, humo y revisión de la interfaz). Usar siempre que se haya modificado código en esas carpetas.
---

# Verificar Traductor LSM

Corre esto desde la raíz del proyecto después de CUALQUIER edición en `python/`, `web/motor/` o `pagina_dinamica/`, y reporta las cifras reales (no "pasó" a secas). Si algo falla, dilo con la salida y corrígelo antes de cerrar. `web/package.json` no tiene scripts (solo `"type": "module"`, para que Node cargue `web/motor/*.js` como módulos ES): los comandos son los de `CLAUDE.md`.

## 1. Siempre

```powershell
.\venv\Scripts\python.exe -m pyflakes python\*.py
node --check pagina_dinamica/sw.js
```

Más `node --check` de cada archivo que hayas tocado: `pagina_dinamica/js/*.js`, `web/motor/*.js` y `web/pruebas/*.mjs`. Pyflakes debe salir sin líneas. Si tocaste el import entre módulos: `.\venv\Scripts\python.exe -c "import sys; sys.path.insert(0, 'python'); import main, server"`.

## 2. Si tocaste `web/motor/` o una regla/umbral de `python/`

```powershell
node web/pruebas/humo.mjs
node web/pruebas/paridad.mjs
```

- `humo.mjs` debe terminar en `HUMO: el motor funciona de punta a punta`; anota los textos finales (`texto final JS == Python`).
- `paridad.mjs` debe terminar en `PARIDAD: idéntico a Python`; reporta fotogramas y diferencias de cada fixture (esperado: 0 en `senas, vistas, principal, texto, rostro, dtw`).
- Si cambiaste una regla o umbral de `python/`, replícalo en `web/motor/` y regenera los fixtures ANTES: `.\venv\Scripts\python.exe web\pruebas\generar_fixtures.py` (necesita los videos). Si cambiaste el dataset: `.\venv\Scripts\python.exe python\exportar_web.py`.
- Si faltan `web/pruebas/fixtures/`, dilo: sin ellos la paridad no corrió.

## 2b. Si tocaste `pagina_dinamica/` (HTML, CSS, JS) o los colores de `tokens.css`

```powershell
node web/pruebas/interfaz_estatica.mjs
node web/pruebas/interfaz.mjs
node web/pruebas/contraste.mjs
```

- `interfaz_estatica.mjs` debe terminar en `INTERFAZ ESTÁTICA: sin fallas`: ids únicos y existentes, imports y exports consistentes, propiedades de `S` y `practica`, variables de CSS definidas y ningún archivo de más de 350 líneas.
- `interfaz.mjs` debe terminar en `INTERFAZ: la interfaz funciona de punta a punta con el motor del navegador`: monta los módulos de `js/` sobre un DOM falso armado con `index.html` y el motor REAL con los fixtures (sin navegador); reporta cuántas comprobaciones dio. Necesita `web/pruebas/fixtures/`.
- `contraste.mjs` debe terminar en `CONTRASTE: N pares, todos cumplen WCAG AA` (solo si cambiaste colores).
- Nada de esto mide lo visual (layout real, `:has`, área segura, tamaños en el teléfono): repórtalo como NO verificado.

## 3. Reglas que no se rompen

- Navegador: permitido solo con el MCP Playwright y con las salvaguardas de `CLAUDE.md` (servidor de prueba sin cámara en puerto aparte, tiempos límite, `browser_close` y puerto liberado al terminar). Nada de `chrome --headless` ni Chrome DevTools MCP. Si se traba o el sistema bloquea, parar y avisar. Lo que exige un teléfono real sigue siendo NO verificado.
- NO mover umbrales a ciegas. Cada umbral tiene junto a su comentario el rango medido; cambiarlo exige medición real (sesión guiada, calibración separada de la prueba, código congelado antes de medir).
- NO hacer commit ni `npx vercel --prod` si el usuario no lo pidió.
- Lo que no se pudo verificar sin dispositivo (cámara, GPU, Service Worker, espejo de la trasera) se reporta como NO verificado, no como hecho.

## Cómo reportar

Una línea por comprobación con su resultado real, por ejemplo: `pyflakes: sin avisos · node --check: 42 archivos OK · humo: OK · paridad: 1975 y 2001 fotogramas, 0 diferencias · interfaz: estática sin fallas, 100 comprobaciones OK · contraste: 88 pares OK`. Lo que falló o no se corrió, al principio.
