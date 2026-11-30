# Guía de integración — Recorrido 3D (Angular) dentro del showroom Skale On (React)

> **Protocolo 2.0** (ver `docs/new-changes.md` para el pedido completo del equipo de React
> y `docs/informe-de-cambios.md` para el informe formal de todo lo implementado).
> Versión del sobre: `version: "2.0"`. Skale On elige cómo interpretar el primer
> mensaje según este campo, así que este cambio no requiere coordinar el día.

---

## 0. Resumen en 30 segundos

- Mecanismo: `window.postMessage` + evento `message`. Sobre común:
  `{ source, type, version, payload }` con `version: "2.0"`.
- **Todo pasa por el código de Skale On** (el de la lista de precios): es el
  identificador de la unidad, el rótulo visible en el plano y la clave del CONFIG.
- Cuatro mensajes:

  | Mensaje | Dirección | Cuándo | Payload |
  |---|---|---|---|
  | `APP_READY` | 3D → showroom | Cuando la primera imagen ya está en pantalla | `{ units: ["1-1", "1-2"] }` |
  | `CONFIG` | showroom → 3D | Al recibir `APP_READY` y con cada cambio de disponibilidad | `{ units: [{ code, status }] }` |
  | `UNIT_SELECTED` | 3D → showroom | Al tocar una unidad (polígono o rótulo) | `{ code: "1-11" }` |
  | `FOCUS_UNIT` | showroom → 3D | Al tocar "Ver en 3D" en la ficha de una unidad | `{ code: "7-5" }` |

- El `CONFIG` es **completo y reemplaza al anterior**: una unidad que no viene
  se ve `UNAVAILABLE` (rojo). Sin Firestore en modo embebido.
- Estados: `AVAILABLE` verde · `RESERVED` ámbar · `SOLD` gris · `UNAVAILABLE` rojo.
  Un status desconocido se toma como `UNAVAILABLE`.
- Orígenes: solo se acepta mensaje de `window.parent` con origen en la allowlist
  (`https://*.skaleon.ai` en producción; ver §5). Las respuestas usan ese origen
  validado como `targetOrigin` — **nunca `*`** (excepto `APP_READY`, que aún no
  conoce al padre y no lleva datos de nadie).

---

## 1. Arquitectura: qué archivos manejan esto del lado Angular

| Archivo | Rol |
|---|---|
| `src/app/models/embed-protocol.ts` | **El contrato**: tipos, guards de validación, constructores de mensajes, mapeo de estados (`estadoInterno`), códigos (`codigoDeUnidad`, `codigosDibujados`) |
| `src/app/services/parent-bridge.service.ts` | **El puente**: listener de `message`, validación de origen, `avisarListo()` (APP_READY), `notificarUnidad()` (UNIT_SELECTED), `aplicarConfig()` (reemplazo total) |
| `src/app/components/main/main.component.ts` | Effects: aplica el CONFIG cuando llega o cuando cargan los pisos; envía `APP_READY` al pintar la primera imagen; `onDeptoClick` → `UNIT_SELECTED` |
| `src/app/models/building.models.ts` | `Apartment.code?` (código Skale On) y `estado: EstadoUnidad` (4 estados) |
| `src/app/data/data.json` | Fuente de los códigos: campo `code` en cada unidad (207 en el edificio de muestra) |

Fuera de modo embebido (abierta sola) la app no manda ni recibe nada: `avisarListo`
y `notificarUnidad` hacen `return` si `window.parent === window`.

---

## 2. Secuencia de vida (handshake)

```
3D (Angular)                         Showroom (React)
────────────────                     ────────────────
carga → primera imagen en pantalla
   ── APP_READY {units:[...]} ──▶    (registra el origen de la hija)
                                    ◀── CONFIG {units:[{code,status}]} ──
pinta los 4 estados (reemplazo total)
   ...
usuario toca una unidad
   ── UNIT_SELECTED {code} ──▶       abre SU ficha de la unidad
                                    (si cambió la disponibilidad:
                                     ◀── nuevo CONFIG ──
                                     repinta sin recargar)
                                    usuario toca "Ver en 3D" en la ficha
                                    ◀── FOCUS_UNIT {code} ──
abre ese piso y resalta la unidad
```

Reglas de timing:

- `APP_READY` se envía **una sola vez**, cuando la primera imagen está en
  pantalla (no en `ngOnInit`). El showroom muestra su propia carga hasta ese
  momento (y puede ofrecer reintento a los 20 s).
- El `CONFIG` **puede llegar antes de que carguen los pisos**: se aplica cuando
  estén (el effect vigila ambas señales). Puede llegar varias veces: cada uno
  reemplaza al anterior por completo.

---

## 3. Mensaje por mensaje

### 3.1 `APP_READY` — 3D → showroom

```json
{
  "source": "torre-angular",
  "type": "APP_READY",
  "version": "2.0",
  "payload": { "units": ["1-1", "1-2", "1-3"] }
}
```

- `payload.units`: **todos los códigos dibujados** (207 en la muestra). Sirve
  para que el showroom controle que no falte ninguno contra su lista de precios.
- `targetOrigin`: `*` (permitido por el contrato para este mensaje: todavía no
  se conoce al padre y no lleva datos de nadie).
- Construcción: `mensajeAppReady(codigos)` · envío: `bridge.avisarListo(codigos)`.

### 3.2 `CONFIG` — showroom → 3D (lo que RECIBIMOS)

```json
{
  "source": "skaleon-showroom",
  "type": "CONFIG",
  "version": "2.0",
  "payload": {
    "units": [
      { "code": "1-11", "status": "AVAILABLE" },
      { "code": "1-12", "status": "RESERVED" },
      { "code": "1-14", "status": "SOLD" },
      { "code": "1-1",  "status": "UNAVAILABLE" }
    ]
  }
}
```

#### Validación (antes de usar cualquier dato)

`esConfigMsg()` en `embed-protocol.ts` rechaza el mensaje **entero** si:

- `type !== 'CONFIG'`, o
- `payload.units` no es un array, o
- alguna unidad no tiene la forma `{ code: string (1..30), status: string }`.

Un `status` fuera de los cuatro válidos **no rechaza**: se toma como
`UNAVAILABLE` (regla del contrato, ver `estadoInterno()`).

#### Lógica de reemplazo total (importante)

`aplicarConfig(pisos, units)` recorre **todas** nuestras unidades:

1. Si su código está en el `CONFIG` → pinta el estado mapeado.
2. Si **no** está → `NO_DISPONIBLE` (rojo).

No hay estados heredados del JSON ni de Firestore en embebido: el `CONFIG` es
toda la verdad. Es idempotente: si Firestore reemplaza los pisos, el effect del
`MainComponent` vuelve a llamarlo y el `CONFIG` se re-aplica entero.

Mapeo (`estadoInterno`):

| Protocolo | Interno | Color |
|---|---|---|
| `AVAILABLE` | `DISPONIBLE` | verde `#4ade80` |
| `RESERVED` | `RESERVADO` | ámbar `#fbbf24` |
| `SOLD` | `VENDIDO` | gris `#9ca3af` |
| `UNAVAILABLE` / desconocido | `NO_DISPONIBLE` | rojo `#f87171` |

### 3.3 `UNIT_SELECTED` — 3D → showroom (lo que ENVIAMOS)

```json
{
  "source": "torre-angular",
  "type": "UNIT_SELECTED",
  "version": "2.0",
  "payload": { "code": "1-11" }
}
```

- Se envía al tocar el **polígono o el rótulo** de la unidad.
- Solo el código: sin precios, sin estados, sin datos extra (regla: "el 3D no
  manda precios ni estados").
- `targetOrigin`: el origen validado aprendido del `CONFIG` recibido. Si aún no
  llegó ningún mensaje válido del padre, **no se envía** (no hay destino
  validado).
- La hija **no abre nada propio** al tocar: el showroom abre SU ficha.
- Construcción: `mensajeUnitSelected(code)` · envío: `bridge.notificarUnidad(code)`.

### 3.4 `FOCUS_UNIT` — showroom → 3D (recibido)

Showroom → 3D: `{ code }` → el 3D **abre el piso donde está esa unidad y la
resalta** (contorno dorado + pulso en el badge), sin importar su estado.

- Es el flujo "Ver en 3D" desde la ficha de una unidad en el showroom.
- Si el usuario está **fuera** del recorrido: entra directo al edificio en ese
  piso (reproduce la transición habitual). Si está **adentro**: solo cambia de
  piso.
- Re-enviar el **mismo código** vuelve a disparar la acción (se tracking por
  secuencia, no por valor).
- Un `code` desconocido o con forma inválida se **ignora** en silencio (nunca
  rompe la vista).
- Cambiar de piso **manualmente** en el selector borra el resaltado.
- No requiere que haya llegado un `CONFIG` previo; si los pisos aún no se
  cargaron, la acción se aplica apenas estén listos.
- Forma del sobre: `{ type: 'FOCUS_UNIT', version: '2.0', payload: { code } }`
  · guard: `esFocusUnitMsg(msg)` · señal: `bridge.focusSolicitado`.
- **Sin respuesta hacia el padre** (es un comando, no un handshake).

---

## 4. Qué tienen que hacer los chicos de React (paso a paso)

### 4.1 Registrar el listener ANTES de crear el iframe

Si no, pueden perderse el `APP_READY`.

### 4.2 Ejemplo completo (React + TypeScript)

```tsx
useEffect(() => {
  const onMessage = (e: MessageEvent) => {
    // Origen validado (su allowlist) + forma del sobre
    if (!esOrigenAutorizado(e.origin)) return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object' || msg.version !== '2.0') return;

    if (msg.type === 'APP_READY') {
      // msg.payload.units = códigos dibujados por el 3D (control opcional)
      enviarConfig();                 // CONFIG completo con su estado actual
    }

    if (msg.type === 'UNIT_SELECTED') {
      abrirFichaUnidad(msg.payload.code);   // su modal, con SU modelo
    }
  };

  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}, []);

const enviarConfig = () => {
  iframeRef.current?.contentWindow?.postMessage(
    {
      source: 'skaleon-showroom',
      type: 'CONFIG',
      version: '2.0',
      payload: {
        units: unidades.map(u => ({ code: u.code, status: u.status })),
      },
    },
    ORIGEN_3D   // https://3d.estudio.com — nunca '*'
  );
};
```

### 4.3 Mapear su modelo → `units`

`code` = su código de lista de precios, tal cual (hasta 30 caracteres). En el
edificio de muestra coincide con `piso-número` (`"1-11"`), que es además el
rótulo del plano. `status`: su estado en los cuatro valores del contrato.

### 4.4 Reenviar `CONFIG` cuando cambien datos

Cada `CONFIG` reemplaza al anterior **entero**: manden siempre la lista completa
de unidades, no solo los cambios.

### 4.5 Enviar `FOCUS_UNIT` ("Ver en 3D" desde la ficha)

```ts
// El mismo iframe donde ya le mandan el CONFIG (mismo contentWindow)
iframe.contentWindow?.postMessage(
  {
    source: 'skaleon-showroom',
    type: 'FOCUS_UNIT',
    version: '2.0',
    payload: { code: unidad.code },   // código exacto de su lista de precios
  },
  'https://3d.skaleon.ai'            // origen del 3D (su allowlist)
);
```

No esperen respuesta: es un comando. Pueden enviarlo aunque el 3D aún esté en
la pantalla de inicio — entra solo.

### 4.6 Casos borde a contemplar

- El `CONFIG` puede llegar antes de que el 3D pinte el primer piso → se aplica
  cuando cargue.
- Unidades que no existen en el 3D → se ignoran (match por código).
- Unidades del 3D ausentes en su `CONFIG` → se verán `UNAVAILABLE`.

---

## 5. Nuestra configuración (referencia)

La validación vive en `src/app/models/embed-origins.ts` (`esOrigenAutorizado`)
y la config en `src/environments/environment*.ts`:

- **Producción**: `allowedPatterns: ["https://*.skaleon.ai"]` + lista exacta
  vacía. Sin orígenes localhost.
- **Desarrollo**: mismo wildcard + `http://localhost:5173` (showroom dev de
  Skale On), `http://localhost:4400` (nuestro arnés), `http://localhost:4200`
  (ng serve) y `http://localhost:4500` (Showroom-Test, simulador con selector
  de idioma).

El wildcard parsea la URL (no es un suffix-match ingenuo): exige protocolo
`https:`, forma canónica de origin (sin path/credenciales/puerto) y hostname
con sufijo `.skaleon.ai` **con el punto inicial** — así `evillskaleon.ai`,
`skaleon.ai.evil.com` o `evil.com/?x=skaleon.ai` no matchean jamás.
La verificación de los 24 casos límite: `node --experimental-strip-types
scripts/verify-origins.js`.

## 6. Seguridad (reglas de ambos lados)

Nuestro lado (en `parent-bridge.service.ts`):

1. `event.source === window.parent` — solo de nuestra ventana padre.
2. `event.origin` dentro de la allowlist — **si no, se ignora el mensaje**.
3. Forma validada por guards (`esMensajeEmbed`, `esConfigMsg`) antes de usar
   cualquier dato.
4. Respuestas con `targetOrigin` = origen validado, **nunca `*`**
   (excepto `APP_READY`).

Su lado:

1. Validar origen de la hija (`https://<su-dominio>`), nunca `*`.
2. Validar la forma de `APP_READY`/`UNIT_SELECTED` antes de usarla.
3. CSP recomendado en su hosting: `frame-ancestors https://*.skaleon.ai`
   (sin `X-Frame-Options: DENY/SAMEORIGIN`, que impedirían embeberlo).

---

## 7. Troubleshooting

| Síntoma | Causa probable |
|---|---|
| No llega `APP_READY` | El listener se registró después de crear el iframe; o el 3D está en standalone (sin iframe) |
| No se pintan estados nuevos | El `CONFIG` no pasó la validación (revisen `units` y `status`) o el origen no está en la allowlist |
| Todo en rojo | El `CONFIG` no incluye esas unidades (reemplazo total) o llegó vacío |
| No sale `UNIT_SELECTED` | Todavía no llegó un `CONFIG` válido (no hay origen aprendido) o la unidad no matchea por código |
| `FOCUS_UNIT` no hace nada | El `code` no existe en el 3D (match por código exacto, ≤30 chars) o tiene forma inválida (se ignora en silencio); revisen que sea el mismo de su lista de precios |
| `FOCUS_UNIT` no resalta | El usuario cambió de piso a mano después (eso borra el resaltado); reenvíen el mensaje |
| Estados viejos tras recargar | Deben mandar el `CONFIG` completo de nuevo tras `APP_READY` |

---

## 8. Cómo probarlo en local (nuestro harness)

- Arnés del padre: `padre/index.html` (puerto 4400) — simula el showroom,
  manda `CONFIG #1` con los 4 estados + un status inválido, responde a
  `UNIT_SELECTED` con un `CONFIG #2` (repinta sin recargar) y envía mensajes
  malformados a los 6 s (deben ignorarse).
- `embed-test.js` — e2e completo: APP_READY con 207 códigos, 4 estados,
  ausente = `no_disponible`, `UNIT_SELECTED {code}`, repinta con 2º CONFIG,
  malformados, standalone.
- `embed-security.js` — con build de producción: el harness (origen no
  autorizado) solo recibe el `APP_READY` y su `CONFIG` es rechazado
  (badges locales intactos).
- `focus-test.js` — `FOCUS_UNIT` end-to-end: entrada directa al piso de la
  unidad con resaltado, cambio de piso estando adentro, borrado al cambiar a
  mano y código inválido ignorado.
- `formas-test.js` / `phone-test.js` — formas de ventana (21:9, 4:3,
  vertical) y teléfono: contorno, badges dentro, cover+scroll en táctil y
  selección de video 720p (`videos/720p/`) vs 1080p.
- **Lectura interna `?debug=1`**: agregando ese parámetro a la URL del 3D
  aparece una caja (esquina inferior derecha) con el viewport, la calidad de
  video elegida (720p/1080p), el archivo en uso, estado, piso, foco e idioma.
  Herramienta de prueba: el padre no puede leer el DOM del iframe (otro
  origen), así que esa caja es la forma de verificar el comportamiento real.
  El Showroom-Test la activa por defecto con un checkbox.

---

## 9. Pendientes (ver `docs/new-changes.md`)

- ~~**Fase 2**: wildcard `https://*.skaleon.ai` + `localhost:5173`~~ ✓ hecho.
- ~~**Fase 3**: modo embebido~~ ✓ hecho.
- ~~**Fase 4**: `?lang=es|en|pt` + sin Firebase ni Google Fonts embebido~~ ✓ hecho.
- ~~**Fase 5**: forma de la imagen (fondo cover + edificio/plano contain)~~ ✓ hecho.
- ~~**Fase 6**: `FOCUS_UNIT` + videos 720p para móvil~~ ✓ hecho
  (`FOCUS_UNIT` §3.4; las transiciones se sirven desde `videos/720p/` cuando
  la ventana es ≤767px o el puntero es táctil — `matchMedia`, elegido antes de
  asignar el `src`).
- **Fase 7**: publicación en dominio propio con caché larga y CSP
  (bloqueada: falta definir el dominio y el hosting con headers).
