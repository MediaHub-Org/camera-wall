# Fuentes de cámaras — registro de la Fase 6

Fecha: 2026-11-01. Solo se añaden cámaras públicas con reutilización clara y
enlace a la fuente original. No se scrapean reproductores privados ni se
saltan políticas de embed.

## Añadidas

| Fuente                        | Cámaras | Tipo de señal                                | Notas                                                                                              |
| ----------------------------- | ------: | -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| CIC Tenerife (Cabildo)        |      96 | JPEG ~15 s                                   | Carreteras y accesos urbanos de Tenerife.                                                          |
| Las Palmas GC (Ayuntamiento)  |       9 | JPEG ~60 s                                   | Cruces urbanos de Las Palmas; solo las que respondían al comprobarlas.                             |
| DGT · Cámaras de tráfico      |   1.917 | JPEG ~60 s                                   | Península y Baleares; 3 en Ceuta. 16 feeds descartados al ingerir y 2 después por responder vacío. |
| SCT Cataluña                  |      98 | JPEG ~60 s                                   | Datos abiertos de la Generalitat; cámaras de carretera.                                            |
| Ajuntament de Barcelona       |      25 | GIF ~60 s                                    | Cámaras urbanas de Barcelona.                                                                      |
| Ajuntament de Terrassa        |       7 | JPEG ~60 s                                   | Cámaras urbanas de Terrassa.                                                                       |
| Mobilitat.ad (Andorra)        |      24 | GIF ~5 min                                   | API pública `app.mobilitat.ad/api/v1/cameras`; muestra de 24 por peso (~1,2 MB/GIF).               |
| TfL JamCams (Londres)         |      40 | JPEG ~2 min                                  | API pública `api.tfl.gov.uk/Place/Type/JamCam`; muestra del centro de Londres.                     |
| Caltrans CCTV (California)    |      24 | JPEG ~60 s                                   | JSON público de los distritos D11 (San Diego) y D12 (Orange County); 12 por distrito.              |
| CanariasLife / SkylineWebcams |     105 | `cdn.skylinewebcams.com/live<id>.jpg` ~2 min | Registro público de CanariasLife. Se usa el fotograma, no el player live de Skyline.               |
| YouTube — LanzaroteWebcam     |       4 | iframe `youtube-nocookie`                    | Tenerife Norte, Fuerteventura, aeropuerto de Lanzarote y dársena de cruceros de Los Mármoles.      |
| YouTube — WingCam             |       2 | iframe `youtube-nocookie`                    | Puerto de La Luz (Las Palmas) y vista aérea de Lanzarote.                                          |
| YouTube — PozoWinds           |       1 | iframe `youtube-nocookie`                    | Pozo Izquierdo (windsurf).                                                                         |

Los 7 directos de YouTube se comprobaron con `isLiveNow: true` y
`playableInEmbed: true` antes de añadirlos. Si un canal deja de emitir, el tile
queda sin señal y hay que sustituirlo.

## Windy.com

Integrado en la app, pero **requiere una clave propia**:

- La clave se pega en el botón **Fuentes** de la barra de herramientas y se
  guarda en `localStorage["camera-wall:windy-key"]`. No se escribe
  en el repositorio ni se imprime en la interfaz.
- La app llama a `https://api.windy.com/webcams/api/v3/webcams` con
  `bbox=27.5,-18.3,29.5,-13.3` y `include=categories,images,location,player,urls`.
- Se usa el **reproductor embebible** (`player.*.embed` / `urls.player`), no la
  URL de imagen: en el plan gratuito las imágenes caducan a los 10–15 minutos.
- Atribución: cada tile enlaza a la ficha de la webcam en Windy.com; el diálogo
  recuerda que la clave es personal.
- Si publicas la app, no repartas la clave: pon un proxy que firme las
  peticiones.
- Nota: con una clave inválida Windy responde 401 sin cabeceras CORS y el
  navegador lo muestra como error de red; la app lo traduce a “no se pudo
  contactar con api.windy.com; comprueba la clave y la conexión”.

## Carga inicial

La primera visita usa GPS (solo si el permiso ya está concedido) o la IP
pública mediante `ipinfo.io` (respaldo: `ipwho.is`) para elegir el ámbito y las
cámaras cercanas. El botón «Cámaras cerca de mí» fuerza la detección y puede
pedir permiso de GPS. El resultado se guarda 6 h en `localStorage`; la IP no se
guarda. Fuera de España, si el país tiene cámaras (Andorra, Reino Unido o EE. UU.) se
abre el ámbito más cercano; en cualquier otro caso se muestra una muestra de
Madrid, Barcelona, Valencia, Sevilla, Zaragoza, Málaga, Bilbao, Murcia, Palma,
Las Palmas y Santa Cruz de Tenerife.

## Fase 6 — muestra internacional

La Fase 6 es **básica a propósito**: no intenta cobertura mundial, solo
demostrar que el árbol global, el filtro por país y la carga inicial funcionan.
Se añadieron tres fuentes con URL de imagen estable:

- **Andorra** — `https://app.mobilitat.ad/api/v1/cameras` devuelve 69 cámaras
  con `url_gif` en `imgs.mobilitat.ad`. Los GIF pesan ~1,2 MB, así que se queda
  una muestra de 24 repartida por carreteras y se refresca cada 5 min.
- **Londres** — `https://api.tfl.gov.uk/Place/Type/JamCam` devuelve 890 cámaras
  con `imageUrl` en S3. Se queda una muestra de 40 del centro (bbox
  51.47–51.56, -0.22–0.02), priorizando lugares conocidos.
- **California** — los JSON de Caltrans de los distritos 11 y 12 traen
  `currentImageURL` estable. Se queda una cámara por localidad, 12 por distrito.

Descartadas en esta fase:

- **Singapur** — la API de data.gov.sg es pública, pero la URL de imagen lleva
  fecha y UUID y cambia en cada actualización; no sirve como snapshot fijo.
- **Alemania** — la API de Autobahn responde, pero `/services/webcam` devolvió
  listas vacías en las autopistas probadas.
- **Países Bajos** — Rijkswaterstaat excluye la reutilización del vídeo.
- **Francia / Italia** — las webs de autoroutes y autostrade bloquean o
  esconden las imágenes tras JS; no se añadió nada sin URL verificable.
- **Nueva York** — `webcams.nyctmc.org` no respondió desde este entorno.

## Descartadas

- **Cámaras “expuestas” / insecam** — cámaras privadas sin protección. No son
  fuentes públicas con términos de reutilización; no se añaden.
- **Skyline live embed** — su FAQ reserva el vídeo en directo para hosts de
  webcams. Se mantiene el fotograma público.
- **Agregadores tipo Webcams.travel** — o enlazan a las mismas fuentes ya
  cubiertas, o no publican términos de reutilización claros.
- **Páginas de CanariasLife sin directo** — Vista sur de Santa Cruz, Amarilla
  Golf y Los Cancajos tenían solo imagen estática o un YouTube que ya no emitía
  (`isLiveNow: false`). No se añaden como si fueran cámaras en vivo.
- **Teide / observatorios** — las webcams del IAC y de los telescopios tienen
  copyright y no son cámaras de lugar reutilizables; CanariasLife ya cubre la
  vista del Teide.
- **Autoridad Portuaria de Santa Cruz de Tenerife** — su antigua webcam está
  archivada y no hay una publicación actual equivalente.
- **DGT** — publica un JSON abierto con cámaras de toda España. En Canarias no
  hay cámaras de autopista, pero sí 3 en Ceuta. Melilla no tiene ninguna.
- **Melilla** — sin fuente pública verificada: DGT no tiene cámaras, el puerto
  no publica webcam y la única cámara encontrada (Angelcam) tiene términos de
  reutilización poco claros. El nodo existe con 0 cámaras.

## Comprobación

```bash
pnpm check:cameras                 # 2.345 snapshots + 7 iframes
pnpm test                          # 63 tests
pnpm run lint && pnpm run format:check && pnpm run typecheck
```
