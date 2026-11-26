---
name: verificar-lsm
description: Validaciones obligatorias del Traductor LSM después de editar python/, web/motor/ o static/ y antes de dar la tarea por terminada (pyflakes, node --check, paridad y humo). Usar siempre que se haya modificado código en esas carpetas.
---

# Verificar Traductor LSM

Corre esto desde la raíz del proyecto después de CUALQUIER edición en `python/`, `web/motor/` o `static/`, y reporta las cifras reales (no "pasó" a secas). Si algo falla, dilo con la salida y corrígelo antes de cerrar. `web/package.json` no tiene scripts (solo `"type": "module"`, para que Node cargue `web/motor/*.js` como módulos ES): los comandos son los de `CLAUDE.md`.

## 1. Siempre

```powershell
.\venv\Scripts\python.exe -m pyflakes python\*.py
node --check static/app.js
node --check static/sw.js
```

Más `node --check` de cada archivo de `web/motor/*.js` que hayas tocado. Pyflakes debe salir sin líneas. Si tocaste el import entre módulos: `.\venv\Scripts\python.exe -c "import sys; sys.path.insert(0, 'python'); import main, server"`.

## 2. Si tocaste `web/motor/` o una regla/umbral de `python/`

```powershell
node web/pruebas/humo.mjs
node web/pruebas/paridad.mjs
```

- `humo.mjs` debe terminar en `HUMO: el motor funciona de punta a punta`; anota los textos finales (`texto final JS == Python`).
- `paridad.mjs` debe terminar en `PARIDAD: idéntico a Python`; reporta fotogramas y diferencias de cada fixture (esperado: 0 en `senas, vistas, principal, texto, rostro, dtw`).
- Si cambiaste una regla o umbral de `python/`, replícalo en `web/motor/` y regenera los fixtures ANTES: `.\venv\Scripts\python.exe web\pruebas\generar_fixtures.py` (necesita los videos). Si cambiaste el dataset: `.\venv\Scripts\python.exe python\exportar_web.py`.
- Si faltan `web/pruebas/fixtures/`, dilo: sin ellos la paridad no corrió.

## 3. Reglas que no se rompen

- NO abrir navegadores headless ni pruebas automáticas de UI (Playwright, Chrome DevTools, etc.): el sistema los bloquea y la sesión se cuelga. Solo se escriben archivos; el usuario prueba en su navegador o teléfono. Excepción: solo si el pedido lo autoriza de forma explícita.
- NO mover umbrales a ciegas. Cada umbral tiene junto a su comentario el rango medido; cambiarlo exige medición real (sesión guiada, calibración separada de la prueba, código congelado antes de medir).
- NO hacer commit ni `npx vercel --prod` si el usuario no lo pidió.
- Lo que no se pudo verificar sin dispositivo (cámara, GPU, Service Worker, espejo de la trasera) se reporta como NO verificado, no como hecho.

## Cómo reportar

Una línea por comprobación con su resultado real, por ejemplo: `pyflakes: sin avisos · node --check: 3 archivos OK · humo: OK · paridad: 1975 y 2001 fotogramas, 0 diferencias`. Lo que falló o no se corrió, al principio.
