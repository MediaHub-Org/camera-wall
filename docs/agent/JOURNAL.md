# Journal — Camera Wall

Newest first. Append-only.

## 2026-11-18 — repositorio local

Inicializado Git local en `main` y solicitado commit inicial; sin remoto.
`node --test`: 87/87. No se publicaron archivos.

## 2026-11-02 — drawer, windy-ui and grid-controller: the split is done

Finished the review's largest item. `main.js` went 2,598 → **1,651 lines**; the
last three modules, in the order that kept dependencies one-way:

- `drawer.js` — the 2,352 rows, search, zone toggles and the selection
  buttons/counters (`createDrawer(el, state, { saveSelection, render, toast,
onGlobalScope })`). It is the biggest piece and the one with the most
  callbacks, but it owns no scope logic: switching to "Todas" delegates the
  global-scope rebuild to `main.js`.
- `windy-ui.js` — key storage, Sources dialog, merge/remove of its cameras
  (`createWindyUi(el, state, { onCatalogChanged, saveSelection, toast })`).
- `grid-controller.js` — tiles, 4:3 fit, refresh loop, status counters
  (`createGridController(el, state, { onExpand })`), plus its own clock
  formatter so `main.js` stopped carrying one.

`main.js` now keeps what is actually global: state, scope cascade, filters,
`render()` orchestration and hash/localStorage persistence. No module reaches
back into it — they get `el`, `state` and explicit callbacks. `geolocation.js`
and `dialogs.js` had their own commits; these three went in together
(`6f87d40`).

Verified with CDP after each module (not just a DOM dump): the wall renders,
camera/info/sources dialogs open and clean up, the drawer builds 2,352 rows in
119 groups, search narrows to 74, a zone toggle moves the selection and toasts
it, and the selection survives a reload. 87 tests, lint/format clean,
v0.24.4, `?v=20261102d`.

## 2026-11-02 — dialogs.js, the second module out of main.js

The review's split item, continued in the order the handoff set: `dialogs.js`
first because the camera dialog was the most self-contained DOM slice.

- `createDialogs(el, { toast })` owns the camera dialog (open, refresh,
  close, fullscreen with the CSS `is-maximized` fallback, its button state)
  and the ⓘ dialog, plus the `close` and backdrop-click listeners that used to
  sit in `bindEvents`. It imports `pickSignal` itself and knows nothing about
  selection, filters or the grid — `main.js` hands it a camera.
- `main.js` 2,443 → 2,280 lines; `pickSignal` and the dialog helpers left its
  imports.
- Verified through CDP against real Chromium rather than eyeballing the DOM
  dump: a tile's ⤢ opens the dialog with the right title/photo/refresh
  visibility, closing empties the body and clears `is-maximized`, and ⓘ
  opens and closes. 87 tests still pass; lint/format clean.
- v0.24.1, assets `?v=20261102b`.

## 2026-11-02 — cadence-aware limiter, gzip, and the first module out of main.js

Continues the review backlog after the limiter/tile tests and the video.js
vendoring.

- **Limiter priority.** One 6-slot queue served every source in arrival
  order, so a tick with dozens of 15 s CIC cameras due could push a due
  5-minute Skyline or Andorra tile to the back — and for those the delay is
  a much larger share of their cycle. `run(task, priority)` now inserts by
  priority (higher first, FIFO within a priority, so callers that pass none
  are unchanged) and `tile.js` passes `camera.refreshMs`. 3 tests.
- **gzip in the dev server.** `data/cameras.json` is 3 MB and `no-store`
  means every reload re-downloads it. `tools/serve.py` now gzips
  compressible types with a per-path mtime+size cache, sends
  `Vary: Accept-Encoding`, and keeps `no-store` untouched: 3,021,024 →
  111,873 bytes for the catalogue, `main.js` 90,612 → 21,255. Images are
  left alone. Verified with and without `Accept-Encoding`, plus 404s.
- **`geolocation.js` extracted.** Cached location, GPS with/without prompt,
  ipinfo.io/ipwho.is and the timezone fallback are now their own module;
  `main.js` just calls `detectUserLocation()`. −155 lines (2,598 → 2,443),
  6 tests including the timezone cases and a blocked-storage path.
- 87 tests, lint/format clean. Headless Chromium: 36 of 2,352 cameras on
  load, correct phase badge and counters, no JS errors. Version 0.24.0,
  assets `?v=20261102a`.
- Found and stopped a leftover `tools/serve.py` on 8091 from an earlier
  session that was still holding the port and serving the old handler.

## 2026-11-02 — self-host video.js instead of a bare unpkg.com URL

- Item 3 of the AgentHub code-review backlog. `tile.js`'s `loadVideoJs()`
  loaded video.js from `unpkg.com` with no local fallback and no SRI hash —
  every HLS camera would silently fail to mount if unpkg was down or
  blocked, contradicting the project's own vendoring principle.
- Vendored video.js 8.24.1's `dist/video.min.js` and `dist/video-js.min.css`
  (unmodified, from the official npm package) into `js/vendor/video.js/`,
  next to the `tv-multiview` helpers — same pattern, own `README.md` and
  `LICENSE` (Apache-2.0). The CSS embeds its icon font as a base64 data URI,
  so nothing else needed vendoring.
- `loadVideoJs()` now points at the local files; `index.html`'s CSP no
  longer allows `unpkg.com` anywhere. Verified served correctly by
  `tools/serve.py` (200, correct byte counts, correct license header).
- Excluded `js/vendor/video.js/` from ESLint and Prettier (third-party
  minified code, same as it would be for any other vendored bundle).
- Not fixed, documented instead: video.js's own WebVTT loader
  (`vjs.zencdn.net/vttjs`) is a second, separate remote dependency, unused
  in practice since no camera has a caption track.

## 2026-11-02 — unit tests for limiter.js and tile.js's retry path

- Started working the AgentHub code-review backlog (decided 2026-11-02, see
  HANDOFF). Items 1-2: `test/limiter.test.mjs` (5 tests: concurrency cap,
  FIFO drain, a failing task releases its slot, `clear()` rejects pending
  work) and `test/tile.test.mjs` (10 tests: `preloadImage` with a fake
  `Image` — success, 1x1 placeholder rejected, `onerror`, timeout — plus the
  retry loop).
- To make the retry loop testable without mocking the DOM, extracted it out
  of `loadSnapshot` into an exported, DOM-free `loadSnapshotWithRetry()` in
  `tile.js`; `preloadImage`/`SNAPSHOT_ATTEMPTS`/`SNAPSHOT_RETRY_DELAY_MS`/
  `SNAPSHOT_TIMEOUT_MS` are now exported too. `loadSnapshot` itself is
  behaviorally unchanged.
- 63 → 78 tests, all passing; lint/format clean. `tsc` errors in this
  environment on a missing `@typescript/typescript-win32-x64` package,
  unrelated to this change.

## 2026-11-01 — rename to Camera Wall

- Project and repo renamed from `tenerife-camera-control` to `camera-wall`; the
  folder was moved inside `MediaHub-Org/` and the git history is unchanged.
- `package.json` is now `camera-wall` 0.23.0 with a Spain + international
  description; module JSDoc and the tools use the new name.
- `localStorage` keys are now `camera-wall:*`. A one-time migration copies the
  old selection, view, Windy key and location keys so nothing is lost.
- Still local only: no remote. v0.23 / `?v=20261101w`.

## 2026-11-01 — icon-only dialog actions

- Replaced the dialog's text buttons (Actualizar, Pantalla completa) with icon
  buttons, consistent with the tile expand/source and dialog close buttons.
  Text stays as `title`, `aria-label` and `cc-sr-only`.
- The fullscreen button now has enter/exit SVG icons that swap with
  `aria-pressed`; the app-level fullscreen button uses the same `cc-fs-btn`
  pattern.
- Mobile dialog actions are 36×36 px. Refresh still reloads the snapshot with a
  cache-buster; verified at 390×844 and 1600×900. 63 tests. v0.22 /
  `?v=20261101v`.

## 2026-11-01 — any camera opens in the large dialog

- A single click/tap on **any** tile now opens the enlarged dialog, not only
  the 7 video tiles. Photos show the image plus an **Actualizar** button;
  videos keep the player and fullscreen button.
- The ⤢ button is now on every tile (36×36 on touch) with photo/video-specific
  labels. On videos, double-click/double-tap still works.
- The dialog backdrop ignores clicks during its first 500 ms, so a double click
  cannot open and immediately close it.
- Verified at 390×844 (photo dialog 390×844, image loaded, refresh visible) and
  1600×900 (photo dialog 1100×862, 4:3 body); video dialog unchanged. 63 tests.
  v0.21 / `?v=20261101u`.

## 2026-11-01 — mobile fullscreen video action

- Video tiles now open the enlarged dialog with a double-click/double-tap, not
  only with the tiny ⤢ button. On touch screens the button grows to 36×36 px.
- On mobile the dialog fills the viewport without depending on the Fullscreen
  API; if `requestFullscreen` is unavailable or rejected, it adds
  `is-maximized`. The dialog button updates its label/`aria-pressed`.
- `touch-action: manipulation` on tiles prevents double-tap zoom.
- Verified at 390×844: single tap does nothing, double tap opens the dialog at
  390×844, the fallback works, and closing resets the state. 63 tests still
  pass. v0.20 / `?v=20261101t`.

## 2026-11-01 — Phase 6 basic: Andorra, London and California

- `ingestScope` is now `global` (phase 6): Spain stays complete at 2,264 and a
  small international sample adds Andorra 24 (Mobilitat.ad), London 40 (TfL
  JamCams) and California 24 (Caltrans D11/D12), 2,352 total.
- New country → region nodes: Andorra, Reino Unido → Inglaterra → Londres,
  EE. UU. → California. 132 region nodes, 119 zones.
- The initial view opens the visitor's country when it has cameras; France and
  other countries without coverage still get the known Spanish cities.
- "Todas las cámaras" widens to `global` so all 2,352 are visible.
- Removed 2 DGT cameras that started returning empty images; DGT is 1,917.
- 63 tests, 2,345/2,345 snapshots + 7 iframes. v0.19 / `?v=20261101s`.

## 2026-11-01 — Locate button, lazy drawer and A-Z wall fix

- Added the **Cámaras cerca de mí** toolbar button: forces GPS (prompting if
  needed), falls back to IP (`ipinfo.io` → `ipwho.is`) and timezone; reset
  returns to that location view.
- Fixed the wall's final A-Z tie-break: the sort read `name` from `location`,
  so cameras inside a municipality kept feed order. "Todas" now sorts strictly
  by type → community → province → municipality → name. Priority still picks
  the initial cameras but no longer reorders the wall.
- The 2,266-row drawer is built on first open (~430 ms) instead of during the
  initial load.
- Scope counts are computed in one pass (~2 ms vs ~114 ms for 125 scopes ×
  2,266 cameras).
- GPS no longer hard-codes `countryCode: ES`; coordinates decide whether the
  visitor is in Spain.
- Verification: 59 tests, 2,259/2,259 snapshots + 7 iframes. v0.18 /
  `?v=20261101r`.

## 2026-11-01 — Catalonia, location defaults and A-Z order

- Added 130 Catalonia cameras from the SCT open data: 98 SCT, 25 Barcelona
  city and 7 Terrassa. Catalonia now has Barcelona 105, Girona 13, Lleida 3
  and Tarragona 9.
- Initial view uses GPS (only if already granted) or IP (`ipinfo.io`, fallback
  `ipwho.is`) to pick the nearest scope/cameras; outside Spain it shows a
  sample of known cities.
- Scope lists are A-Z; the wall sorts by type, priority, community, province
  and name, so selecting all cameras is predictable.
- Catalogue: 2,266 cameras (2,154 traffic + 112 places), 93 zones, 125 region
  nodes, 28 priority. `check:cameras` 2,259/2,259 + 7 iframes; 54 tests.
- Version v0.17 / `?v=20261101q`.

## 2026-11-01 — Phase 5: all of Spain

- Added 1,919 validated DGT traffic cameras across the peninsula and Balearic
  Islands from the open DGT JSON; 16 feeds whose images did not respond were
  discarded.
- Generated 16 autonomous-community nodes and 48 province nodes; the tree now
  has 125 region nodes. The cascade works for every community/province.
- Phase 5, `ingestScope: es`, 2,136 cameras: 2,024 traffic + 112 places, 89
  zones, 28 priority.
- `check:cameras` 2,129/2,129 snapshots + 7 iframes; 50 tests.
- Version v0.16 / `?v=20261101p`.

## 2026-11-01 — Ceuta, Melilla node and source filter

- Added 3 public DGT cameras on the N-352 in Ceuta from the open DGT JSON.
- Added Ceuta and Melilla as autonomous-city regions under Spain; Melilla has 0
  cameras because no public source with clear reuse terms was found.
- Widened `ingestScope` to `es` and bumped the phase to 4 (España).
- Added a source filter: CIC Tenerife, Las Palmas GC, DGT, CanariasLife/Skyline
  and YouTube. Selecting a source adds its cameras and opens its common scope
  when the current scope has none.
- Version v0.15 / `?v=20261101o`; 50 tests; 213/213 snapshots.

## 2026-11-01 — Geographic cascade without municipalities

- Replaced the single scope select with four cascading selects: country →
  community → province → island. Municipalities remain zone chips only.
- Each level loads only its children and hides when it has no parent, so no
  hundreds of provinces are rendered. Single-option levels auto-select.
- Added dashboard cards for the child provinces/islands with camera counts.
- Old municipality scopes in links/storage are normalized to their island.
- Version v0.14 / `?v=20261101n`; 49 tests.

## 2026-11-01 — Municipality ranking, type icons, info and video popup

- Zone chips and drawer groups now sort municipalities by camera count
  descending (Santa Cruz 47, Adeje 14, La Laguna 12…), applied to every island.
- Added emoji icons per camera type in the selector and tile metadata.
- Added an ⓘ info dialog with what/who/technologies/sources/privacy/notice.
- Video/iframe tiles get an expand button that opens a large dialog with a
  fullscreen button; closing it returns to the grid.
- Version v0.13 / `?v=20261101m`; 49 tests.

## 2026-11-01 — Live-video filter and blocker resilience

- Added **Solo vídeo en directo (7)** to the type selector. It filters the seven
  iframe/YouTube cameras and switches the scope to Canarias when the current
  scope would hide some of them.
- `isLiveCamera()` in `js/regions.js` distinguishes video/iframe signals from
  JPEG snapshots.
- Catalogue loading now retries once and waits 15 s before aborting; AdGuard
  was marking `localhost` as a bounce tracker and aborting the first fetch.
- The fatal error now suggests allowing the origin in AdGuard/uBlock.
- Version v0.12 / `?v=20261101l`; 49 tests.

## 2026-11-01 — No-cache server and AdGuard workaround

- `tools/serve.py` / `pnpm serve` serves the repo with `Cache-Control: no-store`
  and ignores `If-Modified-Since`/`If-None-Match`, so a new `main.js` cannot be
  paired with an old cached `regions.js`.
- AdGuard marks `localhost` as a bounce tracker and aborts the catalogue fetch;
  the app retries once and the recommended URL is `127.0.0.1` or the WSL IP.
- Added **Solo vídeo en directo (7)** to the type selector; it switches to
  Canarias when needed so all seven video/iframe cameras are visible.

## 2026-11-01 — Las Palmas traffic cams and Windy integration

- Added 9 working urban traffic cameras from the Ayuntamiento de Las Palmas de
  Gran Canaria (`camaranew.laspalmasgc.es`), verified one by one; the other
  eight listed cameras return 404 and were left out.
- Added `js/windy.js`: Windy Webcams API v3 client that requests the Canarias
  bbox, maps categories/cities/coordinates to the region tree, and uses the
  embeddable player instead of the expiring image URLs.
- Added a **Fuentes** dialog (toolbar) to paste a Windy API key. The key is
  stored only in `localStorage` and never written to the repo; invalid keys
  fail with a readable message.
- CSP now allows `api.windy.com` (connect), `www.windy.com`/`embed.windy.com`
  (frame) and `camaranew.laspalmasgc.es` (img).
- Catalogue: 217 cameras (105 traffic + 112 places), 8 islands, 46 zones,
  28 priority. `check:cameras` 210/210 snapshots + 7 iframes; 49 tests.

## 2026-11-01 — Filter clarity and multi-island polish

- Type selector options now show their catalogue counts (`Tipo: todos (208)`,
  `Solo lugares (112)`, `Playas (68)`…), which matters on mobile where titles
  are not visible.
- Status bar now separates what is on the wall from what is selected:
  `28 de 208 visibles · 28 seleccionadas`.
- Added a **Restablecer la vista** button that appears only when the scope or a
  filter differs from the initial Tenerife view.
- Drawer rows include the island for non-Tenerife cameras, and three awkward
  Skyline names were cleaned (Playa Melenara, Arrecife, Playa Blanca).
- Tile `title` now carries camera, municipality and source.
- Version bumped to v0.6 / `?v=20261101f`.

## 2026-11-01 — Phase 3: the rest of Canarias

- Widened the ingest gate from `es-cn-tf-tenerife` to `es-cn`; the default
  scope is still Tenerife.
- Added 50 cameras across the other islands:
    - 44 CanariasLife/Skyline photograms: Gran Canaria 18, La Palma 10,
      Lanzarote 7, Fuerteventura 2, El Hierro 3, La Gomera 2, La Graciosa 2.
    - 6 live YouTube cameras verified one by one (`isLiveNow` + embeddable):
      Fuerteventura airport, Las Palmas port, Pozo Izquierdo, Los Mármoles,
      Lanzarote airport and a Lanzarote panoramic view.
- Added 3 island nodes (Lanzarote, Fuerteventura, La Graciosa) and 21
  municipality nodes; the tree now has all eight islands.
- Zone chips now only list zones in the active geography, so Tenerife keeps its
  22 chips instead of showing 46.
- Catalogue: 208 cameras (96 traffic + 112 places), 46 zones, 8 types, 28
  priority. `check:cameras` 201/201 snapshots + 7 iframes.
- Windy.com was evaluated and left pending: its Webcams API needs a key and
  tokenized image URLs; no scraping.
- Tests updated to the Phase 3 counts (40 pass); lint/format/typecheck clean.

## 2026-11-01 — Deep links, view persistence and faster selection

- Added `js/viewstate.js` (pure, tested): encodes scope, zone, type, search and
  selection in the URL hash (`#s=…&z=…&t=…&q=…&sel=…`).
- Shared links now reproduce the exact view; `hashchange` applies pasted links
  without reloading, and the new share button copies the current URL.
- Persisted the filters in `localStorage[…:view]`; priority is link > stored >
  defaults. Selection storage is unchanged.
- Drawer: per-zone `Toda la zona / Quitar zona` and a new `Invertir` action.
- Status bar: per-source health (`Lugares x/y · CIC x/y`) for the current wall.
- Notice bar: when a filter matches unselected cameras it shows `Añadir N`.
- Grid: `maxTileWidth` (720 px) so a one-camera filter result stays a tile, not
  a single-view screen.
- Performance: memoized searchable text per region index and an id → camera Map
  for drawer scope updates.
- Layout: zone chips moved to their own full-width row (22 zones visible without
  horizontal scrolling on desktop); mobile controls wrap instead of hiding the
  type/interval selectors.
- Tests: 40 (6 new for view state, 2 for the tile cap); lint/format/typecheck
  clean; 157/157 snapshots reachable.

## 2026-10-31 — Separated and expanded to the whole island

- Created this standalone project from `tv-multiview/security/`.
- Vendored `helperStreamFallback.js` and `helperPlayerSlots.js`; no runtime
  dependency on tv-multiview.
- Expanded the catalogue from 25 CIC traffic cameras in Santa Cruz to 87
  cameras across Tenerife:
    - 25 CIC traffic cameras.
    - 61 CanariasLife/Skyline place cameras (streets, squares, beaches, ports,
      mountains, sports).
    - 1 YouTube live airport camera.
- Added 15 zones and 8 types; zone chips, type selector, search, scope counts.
- Added a prominent `Todas / Ninguna` select-all toggle for the current scope.
- Added per-camera `refreshMs` so CIC (15 s) and Skyline (~2 min) do not share
  one aggressive cadence.
- Phase 2 gate: `ingestScope: "es-cn-tf-tenerife"`.
- Added standalone package/tooling, favicon, license, notice, README, AGENTS
  and this baton.
