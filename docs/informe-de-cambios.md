# Informe de cambios — Recorrido 3D (Arquitectos-V2) para su integración en los showrooms Skale On

**Destinatario:** equipo de desarrollo de Skale On (React)
**Asunto:** cambios implementados según lo pedido en `new-changes.md` (protocolo 2.0, modo embebido, idiomas, forma de la imagen, `FOCUS_UNIT` y rendimiento de video)
**Protocolo vigente:** 2.0
**Fecha:** 30 de noviembre de 2026
**Estado:** fases 1 a 6 implementadas y verificadas; fase 7 (publicación en dominio propio) pendiente de definir el dominio y el hosting.

---

## 1. Resumen

Se implementaron íntegramente los nueve puntos del pedido, más el `FOCUS_UNIT` marcado como deseable. El recorrido 3D queda listo para integrarse en un showroom de Skale On con las siguientes garantías:

| # | Pedido | Estado |
|---|--------|--------|
| 1 | Identificar y rotular cada unidad con su código de Skale On | ✓ |
| 2 | `CONFIG` como única verdad: sin Firestore embebido, ausente = no disponible | ✓ |
| 3 | Estado adicional «no disponible» | ✓ |
| 4 | Paleta verde / ámbar / gris / rojo | ✓ |
| 5 | Aceptar cualquier `https://*.skaleon.ai` y responder al origen validado | ✓ |
| 6 | Modo embebido: sin menú propio, sin pantalla completa, esquinas superiores libres | ✓ |
| 7 | Idiomas `es` / `en` / `pt` | ✓ |
| 8 | Publicación en dominio propio con HTTPS y caché larga | **pendiente** (requiere definir el dominio y el hosting) |
| 9 | Forma de la imagen: fondo que cubre, edificio y pisos enteros al centro | ✓ |
| — | `FOCUS_UNIT` (deseable) | ✓ |

Cada cambio fue verificado con pruebas automatizadas end-to-end (sección 5). No se modificó el mecanismo de comunicación (`window.postMessage`) ni la forma del sobre `{ source, type, version, payload }`.

---

## 2. Cambios implementados

### 2.1 Protocolo de comunicación 2.0

Los cuatro mensajes del contrato:

| Mensaje | Dirección | Cuándo | Payload |
|---------|-----------|--------|---------|
| `APP_READY` | 3D → showroom | Cuando la primera imagen ya está en pantalla | `{ units: ["1-1", "1-2", …] }` — los 207 códigos dibujados |
| `CONFIG` | showroom → 3D | Al recibir `APP_READY` y con cada cambio de disponibilidad | `{ units: [{ code, status }] }` |
| `UNIT_SELECTED` | 3D → showroom | Al tocar una unidad (polígono o rótulo) | `{ code: "1-11" }` |
| `FOCUS_UNIT` | showroom → 3D | «Ver en 3D» desde la ficha de una unidad | `{ code: "7-5" }` |

Detalles:

- **Código de Skale On como identificador único.** Se agregó el campo `code` a cada una de las 207 unidades de `data.json` (el de la lista de precios, hasta 30 caracteres). El mismo valor se usa como rótulo visible en el plano; el rótulo ahora tiene ancho dinámico para acomodar códigos de distinta longitud.
- **`APP_READY` al pintar la primera imagen**, no en `ngOnInit`, con la lista completa de códigos dibujados (control opcional del showroom).
- **`CONFIG` con reemplazo total**: cada mensaje reemplaza al anterior por completo; una unidad ausente se pinta `UNAVAILABLE` (rojo). Si llega antes de que carguen los pisos, se aplica cuando estén. No hay lectura de Firestore ni de `data.json` para estados en modo embebido.
- **Cuatro estados** extremo a extremo (datos → pintura → admin): `AVAILABLE` verde, `RESERVED` ámbar, `SOLD` gris, `UNAVAILABLE` rojo. Un estado desconocido se toma como `UNAVAILABLE`.
- **`UNIT_SELECTED`** se envía al tocar el polígono **o** el rótulo; solo el código, sin precios ni estados. El 3D no abre nada propio: el showroom abre su ficha.

### 2.2 Seguridad: orígenes de entrada y de respuesta

- **Allowlist en producción:** `https://*.skaleon.ai`. El wildcard parsea la URL (no es un coincidencia de sufijo ingenua): exige protocolo `https:`, origen canónico (sin path ni credenciales) y hostname con sufijo `.skaleon.ai` **con el punto inicial**; por lo tanto `evillskaleon.ai`, `skaleon.ai.evil.com` o `evil.com/?x=skaleon.ai` nunca matchean.
- **Orígenes de desarrollo:** `http://localhost:5173` (su showroom en desarrollo), `http://localhost:4400` (nuestro arnés), `http://localhost:4200` (ng serve) y `http://localhost:4500` (Showroom-Test).
- **`targetOrigin` aprendido, nunca `*`:** las respuestas (`CONFIG` aplicado, `UNIT_SELECTED`) se envían al origen validado del que recibió el mensaje. `APP_READY` es la única excepción permitida por el contrato: viaja con `*` porque aún no se conoce al padre y no contiene datos de nadie.
- Solo se aceptan mensajes de `window.parent` y con forma validada por guards (`esMensajeEmbed`, `esConfigMsg`, `esFocusUnitMsg`); cualquier otro mensaje se ignora en silencio.
- Verificación: `scripts/verify-origins.js` (24 casos límite) y prueba de seguridad end-to-end con build de producción.

### 2.3 Modo embebido

Detectado por `window.parent !== window`:

- **Se ocultan:** menú lateral (galería, tour 360° y videos), botón de ubicación, botón de pantalla completa y pantalla de carga propia.
- **Quedan:** girar el edificio, entrar, selector de pisos y volver (abajo a la izquierda).
- **Esquinas superiores reservadas para el showroom:** sin controles propios en un cuadrado de 80 × 80 px arriba a la izquierda y un rectángulo de 136 × 80 px arriba a la derecha, en píxeles CSS del iframe.
- **La pantalla completa es del showroom:** embebida, la app no ofrece el botón ni llama a `requestFullscreen`; `document.fullscreenEnabled` es `false` dentro del iframe.
- **Inicio:** el botón dice «Recorrido 3D» / «3D tour» / «Tour 3D» según el idioma.
- Fuera de un showroom (abierta sola) la app conserva su comportamiento habitual.

### 2.4 Idiomas

- `?lang=es` | `?lang=en` | `?lang=pt` en la dirección del iframe, con prioridad **URL > localStorage > navegador**, resuelto antes de pintar (no hay texto en español al cargar en inglés).
- Diccionarios `en.json` y `pt.json` con las mismas 47 claves que `es.json`; se tradujeron 26 textos que estaban embebidos en los templates.
- Textos cubiertos: botón de inicio, «Entrar», aviso de girar el teléfono, rótulos de navegación y todos los textos de la UI visible.

### 2.5 Sin terceros embebido

- **Firebase:** `BuildingDataService`, `AuthService` y `EdificioService` quedan inactivos cuando la app corre embebida (guard `esEmbebido()`); los estados provienen únicamente del `CONFIG`.
- **Tipografías:** Inter y JetBrains Mono empaquetadas en `public/fonts/` (13 archivos `woff2`); no se solicita nada a Google Fonts.
- Resultado: embebida, la app no realiza conexiones a servicios de terceros.

### 2.6 Forma de la imagen (cualquier forma de ventana)

Implementado **solo con CSS, sin tocar ni recomprimir ningún archivo de imagen o video** (para no arriesgar la calidad de los medios existentes):

- **Fondo que cubre:** una capa detrás del contenido (`backdrop` con `object-fit: cover` + `blur(30px)`, con sangrado de 40 px) llena toda la ventana en cualquier proporción, tanto en la pantalla de inicio como en el overlay de pisos.
- **Contenido que cabe:** poster, videos de transición e intro se dimensionan en `contain`; el contorno del plano pasa de `max()` a `min()` de modo que el edificio y el plano quedan **siempre enteros al centro**, con margen alrededor, en ventanas 21:9, 4:3 o verticales.
- **Teléfono (táctiles):** se conserva el comportamiento pedido en el contrato § Teléfono: plano en `cover` (más ancho que la pantalla) con desplazamiento horizontal para poder recorrer y tocar unidades; el aviso de girar el teléfono puede permanecer.
- No hay scroll horizontal en escritorio y los rótulos de unidades quedan dentro del viewport en todas las formas probadas.

### 2.7 `FOCUS_UNIT` («Ver en 3D»)

- Al recibir `{ type: "FOCUS_UNIT", version: "2.0", payload: { code } }`, el 3D:
  - si está **fuera** del recorrido, entra directo al edificio en el piso de esa unidad (reproduce la transición habitual);
  - si está **adentro**, cambia de piso y mantiene el foco.
- La unidad se resalta con contorno y pulso dorado en el badge, sin importar su estado.
- Re-enviar el **mismo código** vuelve a disparar la acción (se controla por secuencia, no por valor).
- Un código desconocido o con forma inválida se ignora en silencio; nunca rompe la vista.
- El cambio manual de piso en el selector borra el resaltado (una acción del usuario manda sobre un foco anterior).
- No requiere que haya llegado un `CONFIG` previo; si los pisos aún no se cargaron, la acción se aplica cuando estén listos.
- Es un comando: **el 3D no devuelve ningún mensaje** como respuesta.

### 2.8 Rendimiento: videos 720p para móvil

- Se generó una versión **720p** de los 10 videos de transición (1280×720, H.264, `faststart`), empaquetada en `public/videos/720p/`.
- Tamaño total: **11,6 MB frente a 16,6 MB** de los originales 1080p (**−30 %**); cada archivo pesa entre un 17 % y un 50 % menos que su original.
- La selección se hace **antes de asignar el `src`**, con `matchMedia('(max-width: 767px), (pointer: coarse)')`: pantallas táctiles o angostas usan `videos/720p/`; escritorio, los 1080p originales. No aplica a la galería de videos del menú ni al video de inicio (`inicial_web.mp4`).
- Los archivos originales 1080p permanecen intactos.

---

## 3. Qué debe implementar el equipo de React

El detalle completo con ejemplos de código está en **`docs/embed-protocol.md`** (guía de integración). Resumen:

1. **Registrar el listener de `message` antes de crear el iframe** para no perder el `APP_READY`.
2. **Validar cada mensaje entrante:** origen de la hija contra su allowlist (nunca `*`) y forma del sobre (`version === "2.0"`, `type` conocido, `payload` con la forma esperada).
3. **Responder a `APP_READY`** enviando el `CONFIG` completo con su estado actual (lista entera, no diferencias).
4. **Reenviar `CONFIG`** cada vez que cambie la disponibilidad.
5. **Escuchar `UNIT_SELECTED`** y abrir su ficha con el `code`; el 3D no envía precios ni estados.
6. **Enviar `FOCUS_UNIT`** desde el botón «Ver en 3D» de la ficha:

   ```ts
   iframe.contentWindow?.postMessage(
     { source: 'skaleon-showroom', type: 'FOCUS_UNIT', version: '2.0',
       payload: { code: unidad.code } },
     ORIGEN_3D   // origen exacto del 3D, nunca '*'
   );
   ```

7. **Idioma:** incluir `?lang=es|en|pt` en la URL del iframe.
8. **Esquinas superiores:** dejar libres 80 × 80 px arriba a la izquierda y 136 × 80 px arriba a la derecha (píxeles CSS del iframe), y colocar ahí sus controles flotantes en modo maximizado.
9. **Pantalla completa:** pedirla para la página entera desde su lado; el iframe no tiene ese permiso y la app no lo solicita.
10. **Origen de la respuesta:** usar siempre `targetOrigin` = origen validado del 3D.

---

## 4. Cómo probarlo en local

Servidores de prueba (levantados desde sus respectivas carpetas con `python3 -m http.server`):

| Puerto | Contenido |
|--------|-----------|
| `http://localhost:4300` | El 3D (build de desarrollo: acepta orígenes localhost) |
| `http://localhost:4400` | Arnés del padre (handshake completo, mensajes malformados) |
| `http://localhost:4500` | **Showroom-Test** (simulador con las herramientas de más abajo) |

### Showroom-Test (`localhost:4500`) — herramientas nuevas

- **Tamaño del iframe:** selector con presets 16:9, 21:9, 4:3, vertical 9:16, teléfono 390 × 844, libre (redimensionable arrastrando la esquina) y maximizado (sale con el botón 🗗 o `Escape`). Con «recargar al cambiar tamaño» (activado por defecto) el recorrido se reinicia para que elija la calidad de video correspondiente.
- **Badge «video» en el encabezado:** indica qué calidad corresponde al tamaño actual (720p ≤ 767 px o táctil; 1080p en el resto) y avisa si el tamaño cambió después de la última carga.
- **Lectura interna (`?debug=1`):** una caja en la esquina inferior derecha del 3D —visible solo con ese parámetro— que muestra el viewport, la calidad de video elegida (720p/1080p), el archivo de video en uso, el estado, el piso, el foco `FOCUS_UNIT` y el idioma. Es la herramienta para verificar el comportamiento real del iframe (el padre no puede leer su DOM por ser otro origen). El checkbox «lectura interna» del showroom la activa o desactiva.
- **Panel `FOCUS_UNIT`:** campo de código con botón «enviar», botón de prueba con código inválido (`ZZ-999`) y botón «▶ Ver en 3D» dentro de la ficha que abre el 3D. El flujo de la secuencia muestra el cuarto paso `FOCUS_UNIT`.
- Se conservan todas las herramientas anteriores: CONFIG (4 estados / todo disponible / vacío / malformado / JSON editado), idioma, zonas reservadas y log bidireccional.

---

## 5. Verificación

### 5.1 Pruebas automatizadas (todas en verde)

| Prueba | Cubre |
|--------|-------|
| `verify-origins.js` | 24 casos límite de validación de orígenes (24/24) |
| `embed-test.js` | Handshake 2.0 completo: APP_READY con 207 códigos, 4 estados, ausente = no disponible, UNIT_SELECTED, repinto con 2.º CONFIG, mensajes malformados, standalone |
| `embed-security.js` (build de producción) | Allowlist estricta: el origen no autorizado no es escuchado ni su CONFIG aplica; `targetOrigin` aprendido nunca `*` |
| `embed-ui-test.js` | Modo embebido: UI reducida, esquinas libres, sin fullscreen, «Recorrido 3D» |
| `lang-test.js` | `?lang=es/en/pt`, prioridad URL > almacenamiento > navegador |
| `third-parties-test.js` | Sin Firebase ni Google Fonts embebido |
| `showroom-test.js` | Circuito completo en Showroom-Test + FOCUS_UNIT (entrada, cambio de piso, inválido, borrado) + tamaños y selección 720p/1080p |
| `formas-test.js` | 21:9, 4:3 y vertical: fondo que cubre, plano entero, badges dentro del viewport, calidad de video según ancho |
| `phone-test.js` | Teléfono vertical táctil: plano cover y scrolleable, toque de unidades, video en 720p |
| `focus-test.js` | FOCUS_UNIT end-to-end: entrada desde INICIO, cambio de piso estando adentro, borrado manual, código inválido |

### 5.2 Lista de aceptación («cómo lo damos por bueno»)

- ✓ Embebido, manda `APP_READY 2.0` con los códigos que dibujó.
- ✓ Pinta los cuatro estados según el `CONFIG`; lo que no viene se ve no disponible.
- ✓ Un segundo `CONFIG` repinta sin recargar.
- ✓ Tocar una unidad manda `UNIT_SELECTED` con su código y no abre nada propio.
- ✓ Ignora mensajes de otro origen u otra ventana; nunca responde con `targetOrigin *`.
- ✓ Con `?lang=en` y `?lang=pt` no queda texto en español.
- ✓ Embebido no muestra menú, ubicación, pantalla completa ni carga propia; el inicio dice «Recorrido 3D».
- ✓ Sin controles propios en las esquinas superiores (80 × 80 izquierda, 136 × 80 derecha).
- ✓ En 21:9, 4:3 y vertical, el fondo llena todo y el edificio y los pisos se ven enteros.
- ✓ En teléfono vertical se puede recorrer y tocar unidades.
- ✓ `FOCUS_UNIT` abre el piso de la unidad y la resalta.
- ⬜ Se publica desde dominio propio con HTTPS, caché larga y sin Firebase — **pendiente (fase 7)**.

---

## 6. Pendientes

1. **Fase 7 — publicación:** definir el dominio de los recorridos (nunca un subdominio de `skaleon.ai`) y un hosting que permita enviar encabezados: `Cache-Control: public, max-age=31536000, immutable` para los archivos con hash y `Content-Security-Policy: frame-ancestors https://*.skaleon.ai`. GitHub Pages no resulta apto (tope de tráfico y sin configuración de encabezados).
2. **Lista de códigos por proyecto:** cuando tengan un proyecto real, compare su lista de precios con los códigos que el 3D dibuja (los 207 del edificio de muestra están en `data.json`, campo `code`).
3. **Fecha de coordinación** para el pase de 1.0 a 2.0 en su plataforma: el cambio es unilateral de nuestro lado y no requiere coordinación; ellos pueden migrar cuando esté desplegado.

---

## 7. Referencias

- `docs/embed-protocol.md` — guía de integración completa (mensaje a mensaje, con ejemplos en React).
- `docs/new-changes.md` — pedido original de Skale On (fuente de este informe).
- `scripts/verify-origins.js` — verificación de la validación de orígenes.

*Documento generado por el equipo de desarrollo del Recorrido 3D (Arquitectos-V2).*
