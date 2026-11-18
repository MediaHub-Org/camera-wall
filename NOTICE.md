# NOTICES AND INFORMATION

This project is MIT-licensed. The camera images are **not** bundled: they are
requested at runtime from the public sources below. Check each source's terms
before redistributing its images.

## Camera sources

- **CIC Tenerife** — Centro de Información de Carreteras, Cabildo de Tenerife:
  <https://cic.tenerife.es/web3/>. Public traffic-camera snapshots, roughly one
  frame every 15 s.
- **CanariasLife / SkylineWebcams** — camera index and public thumbnails:
  <https://canariaslife.com/> and <https://www.skylinewebcams.com/>. The
  catalogue uses the public `cdn.skylinewebcams.com/live<id>.jpg` thumbnails
  (photograms), not Skyline's live-video embed. Their FAQ states that live-video
  embedding is for webcam hosts; this project does not bypass that.
- **DGT** — Dirección General de Tráfico, open traffic-camera JSON and images:
  <https://www.dgt.es/conoce-el-estado-del-trafico/camaras-de-trafico/>. Public
  JPEGs served from `etraffic.dgt.es`; the catalogue uses the validated DGT
  feeds across Spain (1,917 cameras).
- **SCT / Generalitat de Catalunya** — open traffic-camera data:
  <https://transit.gencat.cat/ca/informacio-viaria/estat-transit/cameres-transit/>.
  Public SCT photograms; the catalogue uses 98 road cameras.
- **Ajuntament de Barcelona** — urban traffic cameras:
  <https://www.bcn.cat/>. Public GIF images; 25 city cameras.
- **Ajuntament de Terrassa** — urban traffic cameras:
  <https://www.terrassa.cat/>. Public JPEG images; 7 city cameras.
- **Mobilitat.ad / Govern d'Andorra** — public road cameras:
  <https://www.mobilitat.ad/>. The catalogue uses 24 GIF snapshots from
  `imgs.mobilitat.ad`, with a link to the source.
- **TfL JamCams / Transport for London** — public traffic cameras:
  <https://api.tfl.gov.uk/Place/Type/JamCam>. The catalogue uses 40 central
  London JPEG snapshots from TfL's public API.
- **Caltrans CCTV / California Department of Transportation** — public
  motorway cameras: <https://cctv.dot.ca.gov/>. The catalogue uses 24 JPEG
  snapshots from the public D11/D12 camera JSON.
- **Ayuntamiento de Las Palmas de Gran Canaria** — urban traffic cameras:
  <https://www.laspalmasgc.es/es/areas-tematicas/trafico-y-transportes/camaras-de-trafico/>.
  Public JPEGs served from `camaranew.laspalmasgc.es`.
- **YouTube (varios canales)** — directos públicos embebidos con
  `youtube-nocookie.com`: Tenerife Norte, Fuerteventura y Lanzarote
  (LanzaroteWebcam), Puerto de La Luz y vista aérea de Lanzarote (WingCam) y
  Pozo Izquierdo (PozoWinds). Cada tile enlaza al vídeo original.
- **Windy.com** — webcams provided by Windy.com through their Webcams API v3:
  <https://api.windy.com/webcams>. Requires a user-supplied API key and uses the
  embeddable player, not the expiring image URLs. Attribution and a link to the
  Windy webcam page stay visible on each tile.

## Software

- **tv-multiview** — the fallback policy and player-slot queue were adapted
  from <https://github.com/MediaHub-Org/tv-multiview> (MIT, Copyright (c) 2022
  Alplox). The vendored files live in `js/vendor/`.
- **Video.js** — <https://videojs.com/> (Apache-2.0) 8.24.1, vendored in
  `js/vendor/video.js/` (see its own `README.md` and `LICENSE`), loaded only
  if an HLS camera is added.
- **Bootstrap Icons** — not used; the interface uses inline SVG.
