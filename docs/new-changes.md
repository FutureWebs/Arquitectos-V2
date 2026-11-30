# Recorrido 3D en Skale On: pedido al estudio

Nov 26, 2026 · @Martin Nicolas Ortiz

Para que cada recorrido 3D funcione en los showrooms de Skale On les pedimos ocho cambios en tres frentes: identificar cada unidad por su código de Skale On, tomar el estado solo de Skale On y comportarse como pieza embebida (sin menú propio, en tres idiomas y desde su dominio). Con su versión actual ya funciona en prueba; estos cambios la dejan lista para producción.

## Qué ya funciona

Su app actual (protocolo 1.0, rama experimental) ya funciona embebida en un showroom de Skale On, sin ningún cambio de su lado. Lo probamos con su código tal cual, servido en http://localhost:4300 y embebido desde http://localhost:4400, uno de los orígenes que acepta su build de desarrollo:

- El showroom abre el recorrido en un `<iframe>` maximizado: la página en pantalla completa y nuestros controles flotando en las esquinas de arriba (el menú del showroom, salir de pantalla completa y salir del recorrido). Restaurado, esos controles van en una barra arriba. El iframe ocupa todo el lugar, sea cual sea la forma de la ventana.

- Al recibir `APP_READY` le mandamos `CONFIG` con el estado de las 207 unidades del edificio de su muestra, y los rótulos del piso se pintan con ese estado.

- Al tocar un departamento recibimos `DEPTO_SELECTED` y abrimos nuestra ficha de la unidad: fotos y planos, estado, superficie, precio, "Consultar" y, para un vendedor con sesión, "Cotizar".

Skale On entiende las dos versiones del protocolo y elige por el campo `version` del primer mensaje. Pueden pasar a 2.0 cuando esté listo, sin coordinar el día del cambio.

## Qué cambiar y por qué

Cada cambio resuelve algo que hoy se ve mal o no escala a más proyectos. Los tres primeros son los que más importan: sin ellos, el 3D puede mostrar como disponible una unidad vendida.


| # | Tema | Hoy | Qué pasa | Pedido |
|---|------|-----|-----------|---------|
| 1 | Cómo se identifica una unidad | Piso + número (`P1Apto-11`, rótulo `1-11`) | Si en Skale On la unidad se llama distinto (`1A`), hay que mantener a mano una tabla de equivalencias por proyecto, y el 3D y la ficha la nombran distinto | Identificar y rotular cada unidad con su código de Skale On, el de la lista de precios |
| 2 | Quién dice el estado | `CONFIG` parcial; lo que no viene sale de `data.json` y de Firestore | Una unidad vendida en Skale On puede verse disponible en el 3D | Embebido, el `CONFIG` es toda la verdad: sin Firestore, y lo que no viene se ve "no disponible" |
| 3 | Estados posibles | Disponible, reservado y vendido | Una unidad que la desarrolladora guarda no tiene cómo verse; hoy la mandamos como vendida | Sumar "no disponible" |
| 4 | Colores | Vendido en rojo | No coincide con la torre del showroom, donde vendida es gris y no disponible es rojo | Verde, ámbar, gris y rojo, como la leyenda de Skale On |
| 5 | Quién puede embeberlo | Un origen fijo: `singapurtower.skaleon.ai` | No sirve para otro proyecto, ni para la plataforma, ni si cambia la dirección del showroom | Aceptar cualquier `https://*.skaleon.ai` y responder al origen validado |
| 6 | Interfaz embebida | Menú propio (galería, tour 360°, videos), ubicación, pantalla completa y carga propia | Repite lo que ya tiene el showroom, choca con nuestros controles (su pantalla completa los deja afuera) y no está traducido | Modo embebido con solo los controles del recorrido, sin pantalla completa propia y con las esquinas de arriba libres para los nuestros |
| 7 | Idiomas | Solo español | Los showrooms se leen en español, inglés y portugués | Idioma por `?lang=es`, `en` o `pt`, con todos los textos en los tres |
| 8 | Dónde se publica | GitHub Pages | Tope de tráfico de 100 GB por mes, caché de 10 minutos, y sus condiciones no lo admiten para un servicio comercial | Su propio dominio, con HTTPS y caché larga |
| 9 | Forma de la imagen | Los videos llenan la ventana recortando lo que sobra | En una ventana más ancha que 16:9 se pierden el cielo y el piso; en una más angosta, los costados | Que la página se acomode a cualquier forma: el fondo cubre toda la ventana y el edificio y los pisos quedan enteros al centro |

# Protocolo 2.0

Es el mismo mecanismo que hoy (`window.postMessage`) y el mismo sobre: { source, type, version, payload } con: version: "2.0". 
Cambian los nombres de dos mensajes y todo pasa a ir por el código de la unidad.


| Mensaje | Dirección | Cuándo | Payload |
|----------|-----------|---------|---------|
| `APP_READY` | 3D → showroom | Cuando la primera imagen ya está en pantalla | `{ "units": ["1-1", "1-2"] }` : los códigos que dibujaron (opcional, sirve para controlar que no falte ninguno) |
| `CONFIG` | showroom → 3D | Al recibir `APP_READY` y cada vez que cambia la disponibilidad | `{ "units": [{ "code": "1-11", "status": "AVAILABLE" }] }` |
| `UNIT_SELECTED` | 3D → showroom | Al tocar una unidad, en su polígono o su rótulo | `{ "code": "1-11" }` |
| `FOCUS_UNIT` (deseable) | showroom → 3D | "Ver en 3D" desde la ficha de una unidad | `{ "code": "1-11" }` : abrir ese piso y resaltar la unidad |

Así llega un `CONFIG`:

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
      { "code": "1-1", "status": "UNAVAILABLE" }
    ]
  }
}
```

Y así tienen que mandar el toque de una unidad:

```json
{
  "source": "<su app>",
  "type": "UNIT_SELECTED",
  "version": "2.0",
  "payload": {
    "code": "1-11"
  }
}
```

Reglas:
- El código es el de Skale On, tal cual: texto de hasta 30 caracteres, en mayúsculas. Es también el rótulo que se ve en el plano.

- Estados: `AVAILABLE` verde, `RESERVED` ámbar, `SOLD` gris y `UNAVAILABLE` rojo. Uno desconocido se toma como `UNAVAILABLE`.

- El `CONFIG` es completo: reemplaza al anterior, y una unidad que no viene se ve `UNAVAILABLE`. Puede llegar antes de que carguen los pisos (aplíquenlo cuando estén) y varias veces: el showroom lo vuelve a mandar con cada cambio.

- Orígenes: acepten un mensaje solo si `event.source === window.parent` y `event.origin` es `https://<algo>.skaleon.ai` (o un origen de desarrollo configurado: `http://localhost:5173` es nuestro showroom en desarrollo y `http://localhost:4400` su arnés de prueba). Validen la forma antes de usarlo y respondan con `targetOrigin = ese origen validado`, nunca `*`. `APP_READY` puede ir con `*`: todavía no conocen al padre y no lleva datos de nadie.

- Nada más: el 3D no manda precios ni estados, ni intenta navegar la página de Skale On. Skale On ignora cualquier otro mensaje.

# Secuencia

Imagen de la secuencia de mensajes entre el 3D y Skale On:
[img.png](img.png)

Skale On manda el estado al empezar y con cada cambio; del 3D solo espera `APP_READY` y el código de la unidad que se tocó.

# Modo embebido

Embebida (`window.parent !== window`, como ya lo detectan), la app muestra solo el recorrido: el showroom ya tiene galería, videos, ubicación y su propia barra arriba del iframe, de unos 72 px, con el nombre del proyecto y "Salir del recorrido".

- Se ocultan: el menú lateral (galería, tour 360° y videos), el botón de ubicación, el de pantalla completa y su pantalla de carga.

- Quedan: girar el edificio, entrar, el selector de pisos y volver. Pueden seguir usando los bordes de la pantalla como hoy, salvo las esquinas de arriba.
- Las esquinas de arriba son del showroom: el recorrido abre maximizado y el showroom pone sus controles flotando sobre el iframe, su menú arriba a la izquierda y "salir de pantalla completa" y "salir del recorrido" arriba a la derecha. Dejen sin controles propios un cuadrado de 80 × 80 px arriba a la izquierda y un rectángulo de 136 × 80 px arriba a la derecha, en píxeles CSS del iframe. Hoy el botón de volver de la vista de pisos está junto al menú: tiene que salir de esa zona.

- La pantalla completa es del showroom: la pide para la página entera, así su menú, la ficha de la unidad y sus botones siguen a la vista. El iframe no tiene permiso de pantalla completa: adentro, `document.fullscreenEnabled` es `false`, y con eso pueden ocultar su botón. Embebida, la app no la ofrece ni llama a `requestFullscreen`.

- Cualquier forma de ventana: el showroom le da al iframe todo el lugar, sin bandas, sea más ancho que 16:9 (una notebook con nuestra barra arriba, un monitor ultra ancho), más angosto (una tablet) o vertical (un teléfono). Hoy sus videos 16:9 llenan ese lugar recortando, y en una ventana ancha se pierden el cielo y el piso.

  **Pedido:** que la página se acomode sola a cualquier forma. El fondo (la vista satelital, el cielo, el entorno) cubre toda la ventana, y el edificio, los pisos y sus rótulos quedan siempre enteros al centro, con margen alrededor: por ejemplo, videos con aire alrededor del edificio o un fondo extendido detrás.

- Inicio: queda su pantalla de inicio, con el botón "Recorrido 3D" en lugar de "Descubrir" ("3D tour" en inglés, "Tour 3D" en portugués).

- Carga: manden `APP_READY` cuando la primera imagen ya está en pantalla, no en `ngOnInit`. Hasta ese momento el showroom muestra su propia carga; si no llega en 20 segundos, muestra "no está disponible ahora" y ofrece reintentar.

- Idioma: llega en la dirección del iframe, `?lang=es`, `en` o `pt`. Todo texto visible sale en los tres: el botón de inicio, "Entrar", el aviso de girar el teléfono y los rótulos que agreguen.

- Teléfono: en vertical se tiene que poder recorrer y tocar unidades, como hoy con el plano desplazable; el aviso de girar el teléfono puede quedar.

- Afuera de un showroom (abierta sola), la app puede seguir como hoy.

# Publicación y rendimiento

Cada recorrido se publica en su dominio, con HTTPS, y nos pasan su origen exacto (por ejemplo `https://3d.estudio.com`): la plataforma solo acepta direcciones de orígenes autorizados. Un proyecto nuevo con 3D es su build publicada y la dirección cargada en la plataforma; de nuestro lado no se programa nada por proyecto.
- Nunca un subdominio de `skaleon.ai`. Los showrooms viven ahí y pueden renovar la sesión de un vendedor logueado; código de terceros en ese dominio tendría el mismo acceso. Desde su propio dominio no lo tiene.

- Caché: los archivos con hash del build (`outputHashing: "all"`, ya lo tienen) con `Cache-Control: public, max-age=31536000, immutable`; los videos y las imágenes con el nombre versionado y la misma caché larga; `index.html` sin caché larga.

- Videos: hoy son 1080p a unos 7 Mbps (de 1,1 a 2,6 MB cada transición). Para teléfonos, una versión de 720p elegida antes de asignar el `src` (con `matchMedia`, por ejemplo).

- Sin terceros embebida: ni Firebase ni Google Fonts; las fuentes van empaquetadas con la app. Es más rápido y no conecta a nadie más al visitante del showroom.

- Encabezado recomendado:

```http
Content-Security-Policy: frame-ancestors https://*.skaleon.ai
```

para que ningún otro sitio lo embeba.

Sin:

```http
X-Frame-Options: DENY
```

ni:

```http
SAMEORIGIN
```

que impedirían embeberlo.

# Cómo lo damos por bueno

Lo probamos juntos en un showroom de Skale On con el recorrido de un proyecto real. Está listo cuando se cumple todo esto:

- Embebido en `https://<proyecto>.skaleon.ai`, manda `APP_READY 2.0` con los códigos que dibujó.

- Pinta los cuatro estados según el `CONFIG`, y lo que no viene en el `CONFIG` se ve "no disponible".

- Un segundo `CONFIG` repinta los estados sin recargar.

- Tocar una unidad, en su polígono o su rótulo, manda `UNIT_SELECTED` con su código y no abre nada propio.

- Ignora los mensajes de otro origen o de otra ventana, y nunca responde con `targetOrigin *`.

- Con `?lang=en` y con `?lang=pt` no queda ningún texto en español.

- Embebido no muestra menú, ubicación, pantalla completa ni su pantalla de carga, no pide pantalla completa, y el inicio dice "recorrido 3D".

- No hay controles suyos en las esquinas de arriba (80 × 80 px a la izquierda, 136 × 80 px a la derecha).

- En un iframe ancho (21:9), en uno de 4:3 y en uno vertical, el fondo llena todo y el edificio y los pisos se ven enteros.

- Se publica desde su dominio con HTTPS, caché larga en videos e imágenes, y sin conectarse a Firebase.

- En un teléfono en vertical se puede recorrer y tocar unidades.

# Para coordinar

- ¿En qué dominio van a publicar los recorridos? Lo necesitamos para autorizarlo en la plataforma.

- ¿Para qué fecha pueden tener el protocolo 2.0 y el modo embebido?

- ¿Pueden sumar `FOCUS_UNIT` (abrir el 3D en el piso de una unidad y resaltarla)? Si no, el botón "Ver en 3D" de la ficha queda para más adelante.

- Para cada proyecto, ¿nos pasan la lista de códigos que dibujaron? Así verificamos antes de publicarlo que coincide con las unidades cargadas en Skale On.
