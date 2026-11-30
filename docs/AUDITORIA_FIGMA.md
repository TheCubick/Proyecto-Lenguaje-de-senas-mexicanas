# Auditoría Figma: guía para rehacer el diseño móvil a mano

Archivo `LSM` de Figma, página `Page 1`, tres secciones: `Home-lsm`, `Menu abierto` y `Camara-lsm`. Esta guía se hizo leyendo el archivo con el MCP de Figma (estructura, variables, medidas y capturas) y calculando los contrastes WCAG con la fórmula oficial de luminancia relativa. No cambia nada del código (`python/`, `pagina_dinamica/`, `web/`).

Cómo leerla: cada punto dice **qué hay ahora → por qué falla → cómo arreglarlo en Figma**. Lo medido va marcado como **[medido]**; lo propuesto, como **[propuesta]**. Los HEX propuestos tienen su contraste calculado.

## 0. Qué hay hoy en el archivo (resumen)

| Sección | Contenido encontrado | Medidas |
|---|---|---|
| `Home-lsm` (434x895) | Marco `iPhone 18` (402x874), título `Traductor de señas`, icono `topbar`, banner de letras `banner(letras)-senas 1` con el texto `TC-LSM` en amarillo, botones `traducir` y `Practicar`, tarjeta `historial` con 3 ítems | `traducir` 228x96 (y 344), `Practicar` 236x96 (y 455), banner 328x139, `historial` 348x244 (x 40) |
| `Menu abierto` (424x895) | Icono `menu_open` (34x34) y un menú de 3 ítems (`Tema`, `Accesibilidad`, `Avanzado`) con fondo amarillo claro tipo nota adhesiva | menú 200x212, ítems de 56 px de alto |
| `Camara-lsm` (428x894) | `arrow_back` (37x28), `topbar` (37x32), visor `camara` (288x625) con botón de voltear, marco `Chat` (339x90) con `Textarea Field` (241x86) y los iconos `Delete` (20x20), `Volume 2` (27x24) y un vector de espacio (20x12) | visor y = 111; `Chat` y = 773 |

Hallazgos globales **[medido]**:

- El archivo mezcla tres sistemas de diseño: Material 3 (botones, menú, Roboto), "Simple Design System" (Inter, tokens `--sds-*`) y los controles nativos de iOS (SF Pro). Resultado: dos familias tipográficas en pantalla y radios de borde que no coinciden.
- Los colores de marca de `colors.txt` (`#00205B`, `#009FDF`, `#FFCD00`) **no están como variables en Figma**. Los colores que sí son variables vienen de los kits (`#1E1E1E`, `#1D1B20`, `#F3EDF7`, `#D9D9D9`, `#CAC4D0`).
- El botón `traducir` está en estado `Hovered` y `Practicar` en `Enabled`: se ven distintos por el estado, no por jerarquía.
- Todos los iconos de acción son más chicos de 44 px (20x20, 27x24, 20x12, 32x32, 34x34, 37x28).
- No hay versión oscura de ninguna pantalla.

## 1. Sistema de diseño base

### 1.1 Paleta (HEX exactos y contraste)

Contrastes calculados con la fórmula WCAG 2.x. Umbrales: texto normal AA 4.5:1 (AAA 7:1), texto grande (≥ 24 px, o ≥ 18.7 px en negrita) AA 3:1, iconos y bordes de controles 3:1.

**Colores de marca (los de `colors.txt`):**

| Rol | HEX | Sobre blanco | Sobre `#00205B` |
|---|---|---|---|
| Azul marino | `#00205B` | 15.47:1 AAA | |
| Turquesa | `#009FDF` | 2.99:1 (falla texto; límite en iconos) | 5.17:1 AA |
| Amarillo | `#FFCD00` | **1.50:1 (falla)** | 10.30:1 AAA |

Conclusión **[medido]**: el amarillo y el turquesa solo sirven como texto sobre el azul marino. Sobre fondo claro hay que oscurecerlos o cambiar la pareja.

**Modo claro [propuesta]:**

| Token | HEX | Uso | Contraste |
|---|---|---|---|
| `bg/app` | `#F5F7FB` | fondo de pantalla | |
| `bg/surface` | `#FFFFFF` | tarjetas, menú, hoja inferior | |
| `text/primary` | `#00205B` | títulos y cuerpo | 15.47:1 sobre blanco AAA |
| `text/secondary` | `#5B6477` | texto de apoyo | 5.94:1 sobre blanco AA |
| `brand/primary` | `#0070A8` | relleno de botón primario (texto blanco) | 5.41:1 AA; sobre `#F5F7FB` 5.04:1 |
| `brand/primary-text` | `#FFFFFF` | texto sobre `brand/primary` | 5.41:1 |
| `brand/accent` | `#FFCD00` | solo relleno decorativo, nunca texto | texto `#00205B` encima: 10.30:1 |
| `border/control` | `#8A93A6` | borde de botón secundario y campos | 3.09:1 sobre blanco (cumple 3:1) |
| `border/subtle` | `#D9D9D9` | divisores de lista (decorativos) | n/a |
| `state/success` | `#0A7A41` | "registrada" | 5.42:1 sobre blanco |
| `state/danger` | `#B3261E` | errores y alerta | 6.09:1 sobre `#F5F7FB` |
| `state/warning-text` | `#8A6D00` | texto ámbar | 4.92:1 sobre blanco |

Por qué `#0070A8` y no el `#009FDF` de la paleta: el turquesa con texto blanco da 2.99:1 y no pasa AA. `#0070A8` mantiene el tono azul claro de la marca y llega a 5.41:1. Si quieres conservar `#009FDF` en botones, el texto tiene que ser `#00205B` (5.17:1, AA).

**Modo oscuro [propuesta]:**

| Token | HEX | Uso | Contraste |
|---|---|---|---|
| `bg/app` | `#0B1B3A` | fondo | |
| `bg/surface` | `#12254A` | tarjetas y menú | |
| `text/primary` | `#E6EBF5` | texto principal | 12.64:1 sobre `#12254A` AAA |
| `text/secondary` | `#A9B4CC` | texto de apoyo | 7.26:1 sobre `#12254A` AAA |
| `brand/primary` | `#4DC3F0` | relleno de botón primario | texto `#0B1B3A` encima: 8.42:1 AAA |
| `brand/accent` | `#FFD633` | `TC-LSM` y acentos | 12.11:1 sobre `#0B1B3A` AAA |
| `border/control` | `#7B88A8` | bordes de controles | 4.27:1 sobre `#12254A` (cumple 3:1) |
| `state/success` | `#34E0A1` | "registrada" | 10.00:1 sobre `#0B1B3A` |
| `state/danger` | `#FF7A8C` | errores | 6.83:1 sobre `#0B1B3A` |

Corrección clave: el título `TC-LSM` amarillo sobre blanco da **1.50:1**. Opciones, de más simple a más completa:

1. Poner el banner (manos + `TC-LSM`) sobre un panel azul marino `#00205B` con esquinas de 24 px. Amarillo sobre marino: 10.30:1.
2. En modo claro, escribir `TC-LSM` en `#00205B` y dejar el amarillo como subrayado de 4 px bajo el texto.
3. Dejar el amarillo solo en el logotipo como imagen (el logotipo está exento de contraste en WCAG) y el título de texto en `#00205B`.

### 1.2 Escala tipográfica

Elige **una sola familia**: Inter (ya la usa el kit SDS). Quita Roboto y SF Pro de tus textos propios; SF Pro dentro del marco del iPhone es del sistema y no cuenta.

**[medido]** hoy: títulos 24 px Semi Bold (tracking -2), cuerpo 16 px Regular y Semi Bold (interlineado 1.4), Roboto 24/32 y 16/24 en los componentes Material.

**[propuesta]** escala:

| Estilo | Tamaño / interlineado | Peso | Uso |
|---|---|---|---|
| `display` | 32 / 40 | Bold (700) | `TC-LSM` si va como texto |
| `title` | 24 / 32 | SemiBold (600) | título de pantalla (`Traductor de señas`) |
| `subtitle` | 20 / 28 | SemiBold (600) | `Historial`, encabezados de tarjeta |
| `body` | 16 / 24 | Regular (400) | ítems de lista, texto traducido |
| `body-strong` | 16 / 24 | Medium (500) | etiquetas de botón |
| `caption` | 13 / 18 | Regular (400) | estados, pistas (mínimo 12) |

Reglas: tracking en 0 (el -2 del título actual aprieta las letras); cuerpo nunca menor de 16 px; interlineado del cuerpo 1.5.

### 1.3 Retícula, espaciado y radios

Base de 8 pt; el marco del iPhone en el archivo es de 402 px de ancho.

- Márgenes laterales: **24 px** en toda la app. **[medido]** hoy: `historial` empieza en x 40, el visor en x 71, el título en x 36, el menú a 202: no hay un margen común.
- Escala de espacio: 4 · 8 · 12 · 16 · 24 · 32 · 48.
- Separación vertical entre bloques: 24 px; entre elementos de un grupo: 8-12 px.
- Radios: 8 (campos, ítems), 16 (tarjetas), 24 (visor y hoja inferior), píldora (botones principales, altura/2).
- Alto mínimo de cualquier control: **44 px**; separación mínima entre dos controles táctiles: **8 px**.
- Sombras: una sola, `0 2 8 rgba(0,0,0,.12)`, para tarjetas y menú. Quitar la `Elevation Light/2` de Material.

## 2. Auditoría pantalla por pantalla

### 2.1 `Home-lsm`

| # | Qué está mal **[medido]** | Cómo arreglarlo en Figma |
|---|---|---|
| 1 | `TC-LSM` amarillo `#FFCD00` sobre fondo claro: 1.50:1 | Ver 1.1: panel `#00205B` o texto `#00205B`. Selecciona el texto, cambia el relleno y vincula la variable `text/primary` |
| 2 | El banner `banner(letras)-senas 1` (328x139) es una imagen: el título y el nombre de la app no son texto real. Los guiones del lema de la imagen se leen como un guion grueso entre las manos | Si la imagen lleva el texto "TC-LSM", ponle texto alternativo en el nombre de capa (`Logo TC-LSM`). Para el título real, usa una capa de texto aparte con estilo `display` |
| 3 | `traducir` mide 228x96 y `Practicar` 236x96: dos botones de 96 px de alto y anchos distintos. En la captura `Practicar` parece un botón fantasma deshabilitado (borde claro `#CAC4D0` = 1.70:1, sin relleno) | Los dos con el mismo ancho (`Fill container`, 354 px) y alto 56 px. `Traducir`: relleno `brand/primary`, texto blanco. `Practicar`: borde 2 px `border/control` (`#8A93A6`) y texto `text/primary`, relleno blanco. Así se ve secundario y no apagado |
| 4 | Iconos de los botones desalineados: el de `Practicar` es una ilustración detallada en negro (maletín con birrete, imagen `practicas 1` de 40x40) y el de `Traducir` es un icono lineal blanco de Material | Un solo estilo: iconos lineales de 24x24 con 2 px de trazo, color igual al del texto. Auto Layout horizontal, gap 12 px, centrado |
| 5 | El botón `traducir` está en estado `Hovered` y el otro en `Enabled` | Deja ambos en `Enabled` en la pantalla; el hover y el pressed viven como variantes del componente, no en el frame |
| 6 | `Historial`: el icono de reloj cae **debajo** del título (y 28, título y 8) en vez de al lado. Los 3 ítems son filas de 46 px sin icono de acción ni flecha; el primero mide 285 de ancho y los otros 332 | Fila de encabezado en Auto Layout horizontal: reloj 20x20 + `Historial` (subtitle). Los 3 ítems con ancho `Fill`, alto 48 px, texto a la izquierda y chevron `›` a la derecha; hover/pressed con fondo `#EEF2F8` |
| 7 | La tarjeta empieza en x 40 y mide 348: margen de 40 a la izquierda y 14 a la derecha del marco de 402 | Ancho `Fill` con margen de 24 px a cada lado |
| 8 | El icono de menú `topbar` mide 32x32 y el título está en el mismo renglón pero a otra altura | Barra superior de 56 px de alto, Auto Layout horizontal, `space-between`: título a la izquierda, botón de menú de **44x44** a la derecha |

### 2.2 `Menu abierto`

| # | Qué está mal | Cómo arreglarlo en Figma |
|---|---|---|
| 1 | El menú tiene fondo amarillo claro (estilo nota adhesiva), 200x212, pegado al borde derecho y sin separación del borde. **[medido]**: antes de este audit el fondo era `#F3EDF7` (lila Material); hoy se ve amarillo, así que el relleno no está ligado a una variable | Menú modal/hoja: fondo `bg/surface`, radio 16, sombra única, margen de 16 px del borde |
| 2 | La pantalla de detrás sigue brillante: el menú no se separa del contenido | Capa de backdrop a pantalla completa: relleno negro al 40-60 %. El menú va encima. Contraste del texto blanco sobre ese scrim: 5.74:1 |
| 3 | Tres ítems de solo texto (`Tema`, `Accesibilidad`, `Avanzado`), de 56 px, sin pista de qué hacen | Cada ítem: icono 24x24 a la izquierda + etiqueta + control a la derecha. `Tema`: interruptor claro/oscuro (pista 52x32, área táctil 52x44). `Accesibilidad`: chevron `›` (abre subpantalla). `Avanzado`: chevron `›` |
| 4 | El icono que cierra (`menu_open`, 34x34) es de otra variante que el de abrir | Un solo componente de botón de menú con dos estados (`cerrado` ☰ y `abierto` ✕) y 44x44 |
| 5 | No hay una forma obvia de cerrar tocando fuera | Documenta en el prototipo: clic en el backdrop = volver a la pantalla anterior (interacción `Navigate back`) |

### 2.3 `Camara-lsm`

| # | Qué está mal **[medido]** | Cómo arreglarlo en Figma |
|---|---|---|
| 1 | El visor es una foto de relleno (calle) con una franja gris oscura arriba. En el panel de capas aparece como componente `camara` (con el prefijo ✦ de componente) | Sustituye la foto por un rectángulo oscuro `#0B1B3A` con la etiqueta de capa `Visor de cámara`. Renombra el componente a `Visor` y quita el ✦ del nombre visible (renombra la capa) |
| 2 | `arrow_back` mide 37x28 y `topbar` 37x32, por debajo de 44 px | Los dos botones de **44x44**, con 16 px de margen al borde. Barra superior de 56 px: ← a la izquierda, título `Traducir` al centro, menú a la derecha |
| 3 | El botón para voltear la cámara es un círculo de ~34 px sobre el visor | **44x44**, círculo translúcido (negro 40 %), icono blanco 24x24, en la esquina superior derecha del visor con 12 px de margen |
| 4 | No hay HUD: la app real muestra estado de manos, progreso y alertas y el diseño no | HUD translúcido dentro del visor, arriba a la izquierda, con Auto Layout vertical y gap 8: (a) píldora de manos `Izq` y `Der` con punto de color (gris sin mano, azul detectada, verde registrada) y etiqueta de texto, no solo color; (b) anillo de progreso de captura 56x56 con la letra grande al centro; (c) banda de alerta abajo (`Cara tapada`, `Pocas manos`) con relleno `state/danger` y texto blanco. Todo sobre fondo negro al 50-60 % para que el texto cumpla 4.5:1 sobre cualquier imagen |
| 5 | El marco `Chat` (339x90, y 773) contiene un `Textarea Field` con el texto `Palabras traducidas` y tres iconos sueltos a la derecha (20x20, 27x24, 20x12). El nombre de la capa (`Chat`) no describe lo que es: es el texto traducido | Renombra `Chat` → `Texto traducido`. Título pequeño `Texto traducido` (caption) sobre el campo; campo con alto mínimo 88 y texto 16 px |
| 6 | `Borrar`, `Leer` y `Espacio` son iconos sueltos junto al campo, de 12-27 px, juntos y sin etiqueta | Barra inferior táctil fija, abajo (alto 72, relleno `bg/surface`, borde superior 1 px). Tres botones iguales, cada uno de **44x44 mínimo** (recomendado 56 de ancho), con icono 24x24 y etiqueta `Borrar`, `Leer`, `Espacio` de 13 px debajo. Espacio entre ellos: 8 px como mínimo. Añade `Limpiar` al final si quieres paridad con la app |
| 7 | Todo el diseño ocupa casi todo el alto: el visor llega a y 736 y el campo empieza a 773 | Estructura vertical (Auto Layout): barra superior 56 → visor (`Fill`, relación 3:4) → texto traducido → barra de acciones. Márgenes de 24 px |

### 2.4 Pantallas que faltan

**`Practicar`** (la app ya tiene el modo; el diseño solo tiene el botón de entrada):

1. Barra superior: ← y título `Practicar`.
2. Selector de modo: control segmentado `Letras · Palabras · Frases` (alto 44, relleno `brand/primary` en el activo).
3. Tarjeta de la seña objetivo (grande, 24 px de radio): letra a 96 px (`display` ampliado), nombre de la seña y **dibujo de la pose** (lienzo de 280x280 con el esqueleto de la mano, 21 puntos). Las poses animadas (J, K, Ñ, Q, X, Z) son una secuencia de cuadros: en Figma, componente con variantes `cuadro 1…n` y una interacción `After delay` de 100 ms con `Smart animate` para el prototipo.
4. Tira de letras A-Z deslizable con chips de 44x44.
5. Botones `← Anterior` y `Siguiente →` de 56 de alto, con un indicador de racha.
6. Estado de acierto: borde y sello `state/success`, mensaje corto.

**`Modo oscuro`:**

1. Crea las variables de color en una colección con dos modos (`Light` y `Dark`) y vincula todos los rellenos a ellas.
2. Para cada frame: duplicar frame → en el panel de propiedades elegir el modo `Dark` (`Layout → Variable mode`). Si todo está vinculado, cambia solo.
3. Revisa a mano lo que no sea variable: imágenes (el logo sobre claro no sirve en oscuro; usa la variante sobre marino), sombras (en oscuro mejor un borde de 1 px `border/subtle` que una sombra).

## 3. Higiene profesional en Figma

### 3.1 Nombres

- Páginas: `00 Portada`, `01 Sistema`, `02 Pantallas`, `03 Componentes`, `99 Archivo`.
- Frames de pantalla: `Home / claro`, `Home / oscuro`, `Camara / claro`, `Practicar / claro`. Nada de `Frame 123` ni `iPhone 17` renombrado por el sistema: el nombre debe decir qué es.
- Capas: sustantivo en minúsculas separado por `/` o `-` (`boton/traducir`, `hud/estado-manos`, `barra/acciones`). Los nombres de capa pasan a ser nombres de clase en tu frontend.
- Variables: `color/bg/app`, `color/text/primary`, `space/16`, `radius/16` (mismo nombre que el token CSS).
- Quita los nombres con ✦, las copias (`Copy`, `Copia`) y las capas ocultas que sobran.

### 3.2 Auto Layout (`Shift + A`)

- Todo contenedor con más de un hijo va en Auto Layout; si lo hace una persona con la regla en la mano, no hay posiciones a ojo (`x 40`, `x 71`...).
- Padding de 24 en el marco de pantalla; gap de 8, 12, 16 o 24 según el grupo.
- Hijos con `Fill container` en el eje horizontal (botones, tarjetas, campos) y `Hug` en etiquetas.
- Barra inferior y barra superior con `Fixed` en alto y `space-between`.
- Activa `Constraints` (izquierda/derecha) en el marco para que cambie bien de 360 a 430 px de ancho. Prueba los dos anchos: 360x640 y 390x844.

### 3.3 Variables

1. Local variables → colección `Color` con modos `Light` y `Dark` (tabla 1.1).
2. Colección `Espacio` (4, 8, 12, 16, 24, 32, 48) y `Radio` (8, 16, 24, 999).
3. Estilos de texto (`display`, `title`, `subtitle`, `body`, `body-strong`, `caption`).
4. Regla: ningún relleno ni radio con valor suelto; todo ligado. Un buen test: cambia `brand/primary` y mira si todo el archivo cambia.

### 3.4 Componentes

Crea (Ctrl/Cmd + Alt + K) y deja solo estos, con variantes (`Ctrl/Cmd + Alt + B` para agregar variante):

| Componente | Variantes / propiedades |
|---|---|
| `Boton` | `tipo`: primario, secundario, texto · `estado`: enabled, hover, pressed, disabled, focus · `icono` (booleano) · `etiqueta` (texto). Alto 56, radio 28 |
| `Boton-icono` | 44x44, `estado`; propiedad `icono` (instance swap) |
| `Barra-superior` | `izquierda`: atrás/ninguna · `titulo` (texto) · `derecha`: menú/ninguna |
| `Pastilla-estado` | `estado`: sin-mano, detectada, registrada, alerta; punto + etiqueta de texto |
| `Fila-lista` | `etiqueta`, `icono`, `control`: chevron/interruptor/ninguno |
| `Interruptor` | `on`/`off`, área táctil de 52x44 |
| `Tarjeta` | radio 16, padding 16, `bg/surface` |
| `Visor` | `estado`: reposo, mano, registrada (borde blanco, azul, verde) |

Usa instancias de estos componentes en las tres pantallas; si dos pantallas necesitan un botón, usan el mismo, no un duplicado con otro tamaño.

## 4. Checklist final antes de dar el diseño por bueno

- [ ] Ningún texto con contraste menor de 4.5:1 (3:1 si es grande); iconos y bordes de controles ≥ 3:1.
- [ ] Todos los controles táctiles ≥ 44x44 y separados 8 px.
- [ ] Una sola familia tipográfica y la escala de 6 estilos.
- [ ] Márgenes laterales de 24 px en las tres pantallas.
- [ ] Ningún color suelto: todo ligado a variables, con modos Light y Dark.
- [ ] El estado (manos, progreso, alertas) se ve también sin color: icono o texto además del color.
- [ ] Frames probados a 360x640 y 390x844.
- [ ] Capas con nombres de verdad; sin `Frame 123`, copias ni capas ocultas.
- [ ] Cada botón tiene sus 5 estados definidos; el frame muestra solo `enabled`.
- [ ] Prototipo conectado: Home → Camara, Home → Practicar, ← regresa, menú abre y cierra con el backdrop.

## Apéndice: lo que no se pudo medir

- El relleno exacto del botón `Traducir` y del texto `TC-LSM` no está como variable; los HEX de marca son los de `colors.txt` (cuentagotas en Figma para confirmarlos).
- El texto de `Menu abierto` está en `#1D1B20` (variable `on-surface`), pero el amarillo del fondo no es una variable: toma el HEX con el cuentagotas antes de sustituirlo.
- No se auditaron interacciones del prototipo (el MCP no las expone).
