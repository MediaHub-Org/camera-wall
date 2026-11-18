# Camera Wall

STATUS: active · Fase 6 · España + muestra internacional

Muro de cámaras en mosaico para España (Canarias, península, Baleares, Ceuta y
Melilla) más una muestra de Andorra, Londres y California: **calles, plazas,
pueblos, playas, puertos, montañas y carreteras**. Sin vista única y sin mapa
principal. La selección se hace con filtros de zona/tipo, búsqueda y un panel de
cámaras.

- Web local: `pnpm serve` → `http://127.0.0.1:8091/` o `http://<IP-de-WSL>:8091/` si AdGuard bloquea localhost.
- Datos: `data/`
- Tests: `pnpm test`
- Comprobación de snapshots: `pnpm check:cameras`

## Proyecto separado

Este proyecto nació dentro de `tv-multiview` y se separó para no mezclar dos
productos: la app de TV (catálogo, visión única, reproductor de canales) y el
muro de cámaras (mosaico, geografía, fuentes de imágenes). No hay dependencia
de runtime entre ambos: los dos helpers que se reutilizan están copiados en
`js/vendor/` con su aviso de licencia.

## Cobertura actual

**2.352 cámaras**: **2.240 de carreteras y 112 de lugares**. España completa
más una muestra de Andorra, Londres y California.

| Fuente                        | Cámaras | Cadencia | Cobertura                                      |
| ----------------------------- | ------: | -------- | ---------------------------------------------- |
| CIC Tenerife (Cabildo)        |      96 | ~15 s    | Carreteras y accesos urbanos de Tenerife       |
| Las Palmas GC (Ayuntamiento)  |       9 | ~60 s    | Cruces urbanos de Las Palmas de Gran Canaria   |
| DGT · Cámaras de tráfico      |   1.917 | ~60 s    | Carreteras de toda España                      |
| SCT Cataluña                  |      98 | ~60 s    | Carreteras catalanas                           |
| Ajuntament de Barcelona       |      25 | ~60 s    | Tráfico urbano de Barcelona                    |
| Ajuntament de Terrassa        |       7 | ~60 s    | Tráfico urbano de Terrassa                     |
| Mobilitat.ad (Andorra)        |      24 | ~5 min   | Carreteras andorranas (muestra)                |
| TfL JamCams (Londres)         |      40 | ~2 min   | Tráfico urbano del centro de Londres (muestra) |
| Caltrans CCTV (California)    |      24 | ~60 s    | Autopistas de San Diego y Orange County        |
| CanariasLife / SkylineWebcams |     105 | ~2–5 min | Playas, calles, puertos, miradores y montañas  |
| YouTube (varios canales)      |       7 | directo  | Aeropuertos, puertos, deportes y panorámicas   |

Desglose por territorio:

| Territorio                    | Cámaras |
| ----------------------------- | ------: |
| Tenerife                      |     158 |
| Gran Canaria                  |      29 |
| Lanzarote                     |      10 |
| La Palma                      |      10 |
| Fuerteventura                 |       3 |
| El Hierro                     |       3 |
| La Gomera                     |       2 |
| La Graciosa                   |       2 |
| Ceuta                         |       3 |
| Melilla                       |       0 |
| Resto de península y Baleares |   1.914 |
| Cataluña                      |     130 |
| Andorra                       |      24 |
| Londres                       |      40 |
| California                    |      24 |

- **28 cámaras prioritarias** de Tenerife entran primero en la selección
  inicial; el resto se completa con las más cercanas a la ubicación.
- **Melilla** está en el árbol, pero todavía no tiene una cámara pública con
  reutilización clara; se añadirá cuando exista una fuente verificada.
- **119 zonas** agrupadas por provincia/isla/ciudad autónoma. Los chips de zona solo muestran las zonas del
  ámbito activo: al elegir Tenerife no aparecen los municipios de otras islas.
- 8 tipos: Carreteras, Ciudades y plazas, Playas, Puertos, Montañas, Deportes,
  Panorámicas, Aeropuertos.
- El botón **Todas las cámaras / Ninguna** selecciona o quita todas las
  cámaras del catálogo. El panel **Cámaras** permite ajustar una a una.

### Fase 6 y fuentes

- La puerta de ingesta es `global`. España sigue completa (2.264 cámaras) y se
  añade una **muestra básica** fuera: Andorra (24), Londres (40) y California
  (24). El ámbito inicial sigue siendo Tenerife.
- La muestra internacional es deliberadamente pequeña: no pretende cobertura
  mundial, solo demostrar el árbol global y el filtro por país. Los GIF de
  Andorra pesan ~1,2 MB, así que se limita a 24 y se refresca cada 5 min.
- CanariasLife publica el registro de sus cámaras y sus fotogramas Skyline; se
  usa el mismo criterio que en Tenerife (fotograma público, no el player live).
- Los 7 directos de YouTube se comprobaron uno a uno: `isLiveNow`, embebibles y
  con enlace a la fuente original.
- **Windy.com está integrado, pero necesita tu clave**: abre el botón
  **Fuentes** (icono de controles, junto al enlace) y pega la clave de
  `api.windy.com/keys`. Se guarda solo en `localStorage` de este navegador,
  nunca en el repositorio. La app pide las webcams activas de Canarias y usa su
  reproductor embebible (no las URLs de imagen, que caducan a los 10–15 min).
  Si publicas la app, pon un proxy en lugar de repartir la clave.
- Registro de fuentes, descartes y comprobaciones:
  [`docs/agent/SOURCES.md`](docs/agent/SOURCES.md).

## Carga inicial por ubicación

En la primera visita la app intenta usar el GPS (solo si el permiso ya está
concedido) o la IP (`ipinfo.io`, con `ipwho.is` como respaldo) para abrir el
ámbito y las cámaras más cercanas. El botón **Cámaras cerca de mí** repite la
detección y sí puede pedir permiso de ubicación.
Si el visitante está en un país con cámaras (Andorra, Reino Unido o EE. UU.),
abre el ámbito más cercano de ese país. En cualquier otro caso muestra una
muestra de Madrid, Barcelona, Valencia, Sevilla, Zaragoza, Málaga, Bilbao,
Murcia, Palma, Las Palmas y Santa Cruz de Tenerife. El resultado se guarda 6 h;
la IP no se almacena.

## Ámbito geográfico

El selector es un cascade de cuatro niveles, con las listas en orden A-Z:

**País → Región/Comunidad → Provincia → Isla**

- Los **municipios ya no aparecen** en el ámbito: siguen como chips de zona y
  como grupos del panel de cámaras.
- Cada nivel carga solo los hijos del anterior, así que nunca se pintan cientos
  de provincias de golpe.
- Los niveles con una sola opción se auto-seleccionan y los niveles sin padre
  se ocultan hasta que haga falta.
- El ámbito inicial es **Tenerife**; el enlace y el estado guardado se mantienen.
- Al elegir una comunidad o provincia aparecen **tarjetas** con sus provincias o
  islas y el número de cámaras de cada una, para entrar con un clic.

## Cómo se ve

- **Mosaico adaptable**: calcula columnas y filas para maximizar el tile 4:3;
  si hay demasiadas cámaras o la pantalla es pequeña, permite scroll en vez de
  dejar tiles ilegibles. Un resultado de una sola cámara se limita a 720 px
  para que siga siendo un tile, no una vista única. El orden pone primero
  plazas, calles, playas, puertos y montañas; las carreteras quedan al final.
  Dentro de cada tipo, las cámaras van por comunidad → provincia → municipio →
  nombre, en orden A-Z.
- **Abrir una cámara en grande**: toca o haz clic en **cualquier** cámara
  (foto o vídeo) para abrirla en un **diálogo ampliado temporal**. Las fotos
  incluyen **Actualizar**; los vídeos, el reproductor y el botón de pantalla
  completa. Las acciones del diálogo son **iconos** con tooltip (actualizar,
  pantalla completa, cerrar). El botón ⤢ de cada tile hace lo mismo. En móvil el diálogo ocupa
  toda la pantalla y, si la Fullscreen API falla, se maximiza con CSS. No hay
  una vista única que sustituya al muro ni selección sobre un mapa.
- **Cámaras cerca de mí**: botón en la barra que vuelve a detectar la ubicación
  (GPS si lo permites; si no, IP) y abre el ámbito y las cámaras más cercanas.
  El botón de restablecer vuelve a esa vista, no a una fija.
- **Refresco por fuente**: el CIC cada 15 s y Skyline cada 2 min; el bucle
  global solo despierta a cada tile cuando le toca. El botón de actualizar
  fuerza una pasada.
- **Última imagen buena**: si un snapshot falla, se conserva la imagen anterior
  en vez de dejar un hueco negro. Cada snapshot se reintenta una vez (504 del
  CIC, fotogramas vacíos) y un tile offline ofrece **Reintentar**.
- **Solo lugares**: el selector de tipo incluye esta opción para ocultar las
  carreteras y quedarse con calles, plazas, playas, puertos, montañas y deportes.
  Cada opción muestra su recuento (`Solo lugares (112)`, `Playas (68)`…).
- **Municipios por número de cámaras**: los chips de zona (municipios) del ámbito
  activo se ordenan de más a menos cámaras (Santa Cruz 47, Adeje 14, La Laguna
  12…). El panel de selección va en orden A-Z. Al cambiar de isla se aplica igual.
- **Iconos por tipo**: 🛣️ carreteras, 🏙️ ciudades, 🏖️ playas, ⚓ puertos,
  🏔️ montañas, 🏄 deportes, 🌄 panorámicas y ✈️ aeropuertos, tanto en el
  selector como en cada tile.
- **Información del proyecto**: botón ⓘ con qué es, quiénes somos,
  tecnologías, fuentes, privacidad y aviso de uso.
- **Filtro por fuente**: selector para quedarse con CIC Tenerife, Las Palmas GC,
  DGT (1.917), SCT Cataluña (98), Barcelona (25), Terrassa (7), Andorra (24),
  TfL Londres (40), Caltrans (24), CanariasLife/Skyline o YouTube. Al elegir una fuente se añaden sus
  cámaras a la selección y, si el ámbito actual no tiene ninguna, se abre el
  ámbito común de esa fuente.
- **Solo vídeo en directo**: opción del selector de tipo que deja las 7
  cámaras con vídeo/iframe (aeropuertos, puertos, Pozo Izquierdo y vista aérea
  de Lanzarote) y cambia el ámbito a Canarias si hace falta para verlas todas.
  El resto del catálogo son fotogramas JPEG que se refrescan periódicamente.
- **Vista y selección**: la barra inferior separa lo que hay en el muro de lo
  seleccionado (`28 de 217 visibles · 28 seleccionadas`), y el botón
  **Restablecer la vista** aparece en cuanto hay un filtro o un ámbito distinto
  del inicial.
- **Panel multi-isla**: las filas del panel añaden la isla cuando no es
  Tenerife, y las zonas se agrupan por su nombre local.
- **Concurrencia limitada**: 6 cargas simultáneas; solo se refrescan las
  cámaras visibles (IntersectionObserver).
- **Persistencia**: la selección se guarda en
  `localStorage["camera-wall:selection:v1"]` y los filtros
  (ámbito, zona, tipo y búsqueda) en la clave `:view`. Al recargar se recupera
  la última vista.
- **Enlaces compartibles**: el estado de la vista vive en el hash
  (`#s=…&z=…&t=…&q=…&sel=…`), así que un enlace reproduce exactamente el mismo
  ámbito, filtros y selección. El botón de enlace copia la URL actual.
- **Selección por zona**: cada grupo del panel **Cámaras** tiene un botón
  **Toda la zona / Quitar zona**, y el panel incluye **Invertir**. Con 217
  cámaras esto evita marcar una a una.
- **Salud por tipo**: la barra inferior separa las cámaras en línea de
  **Lugares** y **Tráfico** para ver de un vistazo qué grupo está fallando.
- **Aviso accionable**: si un filtro deja cámaras fuera de la selección, el
  aviso indica cuántas coinciden y ofrece **Añadir N** en un clic.
- **Accesibilidad**: navegación por teclado (`/` busca, `P` pausa, `F` pantalla
  completa, `R` refresca, `Esc` cierra el panel), `aria-live` en avisos, foco
  atrapado en el panel y `prefers-reduced-motion`.

## Modelo de datos

```
data/
  config.json     fase, ingestScope, cadencia, límites, storageKey
  regions.json    Global → España → Canarias → provincia → isla → municipio
  cameras.json    217 cámaras con zone, type, signals, source, priority
```

Cada cámara:

```json
{
    "id": "tfe-171",
    "name": "Plaza de España · Santa Cruz",
    "zone": "Santa Cruz",
    "type": "city",
    "regionId": "es-cn-tf-sct",
    "location": {
        "municipality": "Santa Cruz de Tenerife",
        "island": "Tenerife",
        "province": "Santa Cruz de Tenerife",
        "region": "Canarias",
        "country": "ES",
        "lat": 28.4679326,
        "lng": -16.2472648687291
    },
    "signals": {
        "snapshot_url": ["https://cdn.skylinewebcams.com/live171.jpg"],
        "m3u8_url": [],
        "iframe_url": [],
        "yt_embed": ""
    },
    "preferredSignal": "snapshot_url",
    "refreshMs": 120000,
    "priority": true,
    "status": "active",
    "source": {
        "name": "CanariasLife · SkylineWebcams",
        "url": "https://canariaslife.com/camaras-de-tenerife/santa-cruz-de-tenerife/plaza-de-espana/"
    }
}
```

- `regionId` manda en el filtro geográfico; las coordenadas son informativas.
- `zone` alimenta los chips y el panel; `type` alimenta el selector de tipo.
- `signals` conserva la forma del catálogo de TV. `preferredSignal` elige la
  señal; si está vacía, `pickSignal()` cae a snapshot → HLS → iframe → YouTube →
  Twitch.
- `refreshMs` es la cadencia mínima de esa cámara. El CIC usa 15 s, Skyline
  120 s y el iframe de YouTube 0 (no se refresca).

## Fases

- **Fase 1** (histórica): solo Santa Cruz de Tenerife.
- **Fase 2** (histórica): toda la isla de Tenerife
  (`ingestScope: "es-cn-tf-tenerife"`).
- **Fase 3** (histórica): Canarias (`ingestScope: "es-cn"`), con Tenerife como
  ámbito inicial. Incluye Gran Canaria, Lanzarote, Fuerteventura, La Palma,
  La Gomera, El Hierro y La Graciosa.
- **Fase 4** (histórica): Canarias, Ceuta y Melilla.
- **Fase 5** (histórica): España completa (`ingestScope: "es"`), con las 17
  comunidades autónomas, Ceuta y Melilla. Se añadieron 1.919 cámaras DGT
  validadas y 130 cámaras de Cataluña (SCT, Barcelona y Terrassa).
- **Fase 6** (actual, básica): `ingestScope: "global"` con una muestra de
  Andorra, Londres y California. Para ampliar:
    1. Añade cámaras con el `regionId` más específico.
    2. Añade nodos de región con su `parent` si falta la ciudad/región.
    3. Si la fuente es nueva, añade su host al CSP y su etiqueta al filtro.
    4. No hay que tocar la vista: el selector, los contadores y la puerta de
       ingesta leen la misma jerarquía.

## Ejecutar y comprobar

```bash
pnpm install
pnpm test
pnpm run lint && pnpm run format:check && pnpm run typecheck
pnpm check:cameras       # 2.345 snapshots + 7 cámaras sin snapshot

# servidor local
pnpm serve                # python3 tools/serve.py 8091 --host 0.0.0.0, sin caché
# abrir http://127.0.0.1:8091/ o http://<IP-de-WSL>:8091/
```

La URL buena es la **raíz** (`/`), no `/security/`. Esa ruta se conserva solo
como redirección al proyecto nuevo. Si el navegador todavía muestra el
prototipo antiguo de `tv-multiview`, abre una vez
`http://127.0.0.1:8091/?v=20261101w`: el módulo da de baja el service worker
viejo y limpia sus cachés. No abras `index.html` como `file://`: el catálogo se
carga con `fetch` y el navegador lo bloquea.

`check_snapshots.mjs` acepta `--json`, `--only=<id>`, `--timeout=<ms>` y
`--concurrency=<n>`; sale con código 1 si algún snapshot falla. No está en
`pnpm test` porque depende de Internet y de las fuentes.

## Límites conocidos

- **Son snapshots, no vídeo continuo**, salvo las 7 cámaras de YouTube
  (aeropuertos, puertos, deportes y una panorámica). El CIC publica JPEG cada
  ~15 s; Skyline sirve fotogramas que cambian cada pocos minutos. No se intenta
  saltar el embed de vídeo de Skyline.
- **Resolución**: el CIC sirve 352×288 y Skyline thumbnails de ~344 px. En un
  muro de 2.352 tiles se ven pequeños; por eso existen prioridad, zonas y tipos.
- **Coordenadas aproximadas**: el filtro usa `regionId`, no geocercas.
- **Hotlink**: si una fuente cambia la ruta o bloquea el referer, hay que
  actualizar `data/cameras.json`; `pnpm check:cameras` lo detecta.
- **Sin backend**: no hay grabación, alertas ni autenticación. Es un muro de
  consulta.
- **Despliegue público**: cada visitante pide las imágenes directamente a las
  fuentes. Para un sitio público conviene subir el intervalo, reducir la
  selección por defecto o poner una caché/proxy. No conviene martillear el CIC
  ni Skyline.
