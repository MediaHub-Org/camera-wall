# Handoff — Camera Wall

## 2026-11-18 — repositorio local

Por solicitud del usuario se inicializó Git local en esta carpeta, rama `main`,
sin remoto; el usuario pidió registrar el estado existente en un primer commit.
Los commits históricos mencionados en este documento no forman parte del nuevo
historial. `node --test` pasó 87/87; no se publicó ni configuró un remoto.

Last updated: 2026-11-02 (Claude Code)
Read with [`AGENTS.md`](../../AGENTS.md); if this file and the repo disagree,
the repo wins.

## Objective now

Phase 6 is live in a deliberately basic form: Spain is complete (2,264
cameras) and `ingestScope` is now `global`, with a small sample outside Spain —
Andorra (24), London (40) and California (24). The next work is widening that
sample only if it stays maintainable. Windy.com is integrated and only needs
the user to paste an API key in the Sources dialog.

## Done and verified

- **Separate project**: moved out of `tv-multiview/security/`. The new project
  has its own `package.json`, ESLint/Prettier/`tsc`, tests, data, docs and
  favicon. It imports nothing from `tv-multiview` at runtime; the two helper
  modules are vendored in `js/vendor/` with the MIT notice.
- **2,352 cameras (Spain + basic international sample)**:
    - 96 CIC traffic cameras in Tenerife — `refreshMs: 15000`.
    - 9 urban traffic cameras from Las Palmas de Gran Canaria — `refreshMs: 60000`.
    - 1,917 DGT traffic cameras across Spain (including 3 in Ceuta) —
      `refreshMs: 60000`; 18 DGT feeds were discarded over time because their
      images stopped responding (16 at ingest, 2 later).
    - 130 Catalonia traffic cameras: 98 SCT, 25 Barcelona city, 7 Terrassa.
    - 24 Andorra road cameras from Mobilitat.ad — `refreshMs: 300000` (GIFs
      are ~1.2 MB, so the sample is capped).
    - 40 central-London TfL JamCams — `refreshMs: 120000`.
    - 24 California Caltrans CCTV cameras (D11 San Diego, D12 Orange County) —
      `refreshMs: 60000`.
    - 105 CanariasLife/Skyline place cameras across all eight islands —
      `refreshMs: 120000`.
    - 7 live YouTube cameras (2 airports, 2 ports, windsurf, panoramic, plus
      the original Tenerife North airport) — iframe, `refreshMs: 0`.
    - 28 priority Tenerife cameras enter first in the initial selection; the
      nearest cameras complete it.
- **Geography**: Phase 6 `ingestScope: "global"`, `defaultScope:
"es-cn-tf-tenerife"` (the initial view can move to the visitor's scope).
  Spain: Tenerife 158, Gran Canaria 29, Lanzarote 10, La Palma 10,
  Fuerteventura 3, El Hierro 3, La Gomera 2, La Graciosa 2, Ceuta 3, Melilla 0,
  and 2,046 across the peninsula, Balearic Islands and Catalonia (2,264 total).
  Outside Spain: Andorra 24, London 40, California 24. 132 region nodes,
  119 zones.
- **Geography**: four-level cascade País → Región/Comunidad → Provincia → Isla.
  Municipalities are not scopes; they remain zone chips. Each level loads only
  its children, levels without a parent are hidden, and child cards show counts.
- **Filters**: zone chips are scoped to the active geography (Tenerife shows 22,
  Canarias shows 46) and sorted by camera count descending; type selector with
  icons and counts (8 types), search without accents.
- **Select all**: prominent `Todas las cámaras / Ninguna` button in the toolbar,
  toggling every camera in the catalogue. The drawer also has `Todas`,
  `Prioritarias`, `Invertir` and `Ninguna`, plus `Toda la zona / Quitar zona`
  per group. Switching to a scope with none of the selected cameras adds all
  cameras of that scope, so an island never opens empty.
- **Deep links**: the view (scope, zone, type, search and selection) is encoded
  in the hash (`#s=…&z=…&t=…&q=…&sel=…`); the share button copies the current
  URL. `hashchange` applies pasted links without reloading.
- **View persistence**: selection in
  `localStorage["camera-wall:selection:v1"]`; filters in
  `…:view`. A shared link wins over stored state, which wins over defaults.
- **Health summary**: the status bar splits online cameras into `Lugares` and
  `Tráfico`, counting only the current wall.
- **Actionable notice**: when a filter matches cameras that are not selected,
  the notice shows the count and an `Añadir N` button.
- **Info dialog**: ⓘ explains the project, authorship, technologies, sources,
  privacy and attribution.
- **Initial view**: GPS (only if already granted) or IP (`ipinfo.io`, fallback
  `ipwho.is`) picks the nearest scope/cameras. Outside Spain, if the visitor's
  country has cameras (AD/GB/US) it opens the nearest scope there; otherwise it
  shows a sample of known Spanish cities. The **Cámaras cerca de mí** toolbar
  button repeats the detection and may prompt for GPS; reset returns to that
  location view.
  Scope lists are A-Z; the wall orders by type, community, province,
  municipality and name (A-Z).
- **Performance**: the 2,352-row camera drawer is built lazily on first open;
  scope counts are computed in one pass (~2 ms instead of ~114 ms).
- **Camera popup**: a click/tap on any tile opens the large dialog. Photos show
  the image with an Actualizar button; videos/iframes show the player and a
  fullscreen button. The ⤢ button is on every tile, and videos also accept
  double-click/double-tap. Dialog actions (refresh, fullscreen, close) are
  icon-only buttons with title/aria-label; the fullscreen icon swaps between
  enter/exit and the app fullscreen button uses the same pattern. On mobile the
  dialog fills the viewport, and the fullscreen button falls back to a CSS
  `is-maximized` state if the Fullscreen API is unavailable. A click on the
  backdrop is ignored for 500 ms after opening so a double click cannot open
  and immediately close it.
- **Filter clarity**: type options show their catalogue count, the status bar
  separates visible from selected cameras, and a reset button appears whenever
  the scope or a filter differs from the initial view.
- **Per-source cadence**: each tile has a `refreshMs`; the 15 s loop skips a
  tile until its cadence is due. The manual refresh passes `force=true`.
- **Grid**: 4:3 fit, max 8 columns, scrolls below 140 px, and caps a lone tile
  at 720 px so a filtered result never looks like a single-view mode.
- **Stale PWA cache**: `js/main.js` unregisters the old tv-multiview service
  worker and clears its caches; CSS/JS URLs are versioned (`?v=20261101w`).
  `tools/serve.py` / `pnpm serve` sends `no-store` and ignores conditional
  requests, so the browser cannot mix old and new ES modules;
  `/security/` redirects to `/`; opening the page as `file://` shows an error.
- **Verification**: 63 tests pass, lint/format/typecheck clean,
  `check:cameras` reports 2,345/2,345 snapshots + 7 iframes without snapshot, and
  headless Chromium verified desktop/mobile, drawer, zone bulk selection,
  invert, deep links, hash navigation, notice action and clipboard sharing.
  The Sources dialog stores the Windy key only in localStorage; the Windy
  provider uses the embeddable player, so image-token expiry is not an issue.
- **`limiter.js` unit-tested** (2026-11-02): concurrency cap honored, FIFO
  drain order, a failing task releases its slot, `clear()` rejects what's
  pending — `test/limiter.test.mjs`, 5 tests.
- **`tile.js`'s retry/timeout path unit-tested** (2026-11-02): extracted the
  inline retry loop out of `loadSnapshot` into an exported, DOM-free
  `loadSnapshotWithRetry({ makeSrc, preload, limiter, isCancelled, ... })`,
  and exported `preloadImage`/`SNAPSHOT_ATTEMPTS`/`SNAPSHOT_RETRY_DELAY_MS`/
  `SNAPSHOT_TIMEOUT_MS` so both are directly testable — `preloadImage` with a
  fake `Image`, the retry loop with an injected `preload`. `loadSnapshot`
  itself is unchanged behaviorally, just thinner. `test/tile.test.mjs`, 10
  tests. Total suite: 63 → 78 tests, all passing; lint and format clean
  (`tsc` itself errors in this environment — missing
  `@typescript/typescript-win32-x64`, unrelated to this change, not checked
  before either).
- **video.js self-hosted** (2026-11-02): `js/tile.js`'s `loadVideoJs()` now
  loads `./js/vendor/video.js/{video.min.js,video-js.min.css}` (8.24.1,
  vendored like the `tv-multiview` helpers — see
  `js/vendor/video.js/README.md`) instead of a bare `unpkg.com` URL with no
  fallback or SRI hash. `index.html`'s CSP no longer allows `unpkg.com`
  anywhere (`script-src`/`style-src`/`font-src` tightened to drop it).
  Verified served correctly by `tools/serve.py` (200, correct byte counts,
  correct license header). video.js's own WebVTT loader
  (`vjs.zencdn.net/vttjs`) is a separate, still-remote lazy-load, but it's
  unreachable in practice — no camera has a text/caption track — documented
  in the vendor README, not fixed (out of scope for this item; configurable
  via the player's `vtt.js` option if that ever changes).
- **The limiter is cadence-aware** (2026-11-02): `createLimiter().run(task,
priority)` keeps the queue ordered by priority (higher first, FIFO within
  a priority, so no-priority callers behave exactly as before); `tile.js`
  passes `camera.refreshMs`, so a due 5-minute frame is no longer stuck
  behind a tick full of 15-second ones. 3 new tests (slow-first, FIFO
  tie-break, non-numeric priority as 0). Total suite: 81.
- **`tools/serve.py` compresses** (2026-11-02): compressible types
  (`text/*`, JSON, JS, XML, SVG) are gzip-encoded when the client accepts it,
  with a per-path cache keyed on mtime+size; `Vary: Accept-Encoding` is sent
  and `Cache-Control: no-store` is unchanged. Measured: `cameras.json`
  3,021,024 → 111,873 bytes (27×), `main.js` 90,612 → 21,255, `index.html`
  25,960 → 5,230. Images/GIFs are left alone. Verified with curl both with
  and without `Accept-Encoding`, plus 404 and directory paths.
- **`main.js` split finished** (2026-11-02): four modules out of what was a
  2,598-line monolith — `dialogs.js` (camera + info dialogs),
  `drawer.js` (the 2,352-row panel, search, zone toggles, selection
  counters), `windy-ui.js` (key storage, Sources dialog, Windy merge) and
  `grid-controller.js` (tiles, 4:3 layout, refresh loop, status counters),
  after `geolocation.js` earlier. `main.js` is **1,651 lines** and keeps
  what is genuinely its job: state, scope cascade, filters, render()
  orchestration and view/hash persistence. Each module receives `el`/`state`
  plus explicit callbacks (`render`, `saveSelection`, `toast`, `onExpand`),
  so none of them reaches back into `main.js`. Verified through CDP after
  every step: wall renders, camera/info/sources dialogs open and clean up,
  drawer builds 2,352 rows in 119 groups, search filters to 74, a zone
  toggle moves the selection and announces it, and selection persists
  across reloads. 87 tests, lint/format clean.
- **`js/dialogs.js` extracted** (2026-11-02, split item 1 continued):
  the camera dialog (`openCamera`/`refreshSnapshot`/`closeCamera`/
  `toggleFullscreen`/`syncFullscreenButton`), the ⓘ dialog and their own
  `close`/backdrop listeners live in `createDialogs(el, { toast })`. It knows
  nothing about wall state: `main.js` hands it a camera and it calls
  `pickSignal` itself. `main.js` 2,443 → 2,280 lines. Verified through
  Chrome DevTools Protocol, not just by "it renders": clicking a tile's ⤢
  opens the dialog with the right title/photo/refresh button, closing it
  empties the body and clears `is-maximized`, and ⓘ opens/closes. 87 tests
  unchanged, lint/format clean.
- **`main.js` split started** (2026-11-02): `js/geolocation.js` now owns
  cached-location storage, the permission-aware GPS read, the IP providers
  and the timezone fallback; `main.js` only calls `detectUserLocation()` and
  applies the result, so it lost 155 lines (2,598 → 2,443). 6 new tests
  (`test/geolocation.test.mjs`), total suite 87. Verified in headless
  Chromium: the wall initialises to 36 of 2,352 cameras, phase badge and
  counters correct, no JS console errors (only D-Bus noise from the
  container). Version bumped to 0.24.0 and asset URLs to `?v=20261102a`.

## In progress / uncommitted

Nothing.

## Next action

Decided 2026-11-02: actively work through the code-review backlog below
(AgentHub's `categories/research-analysis/2026-11-01-camera-wall-review/`,
file/line references still valid), roughly in priority order. The
content/data items (Windy key, sample widening) continue alongside it, not
instead of it. The code-level backlog is **cleared**: limiter priority,
serve.py gzip and the `main.js` split are done. What is left is data/access
work, below.

1. **`main.js` split — done 2026-11-02.** 2,598 → 1,651 lines across
   `geolocation.js`, `dialogs.js`, `drawer.js`, `windy-ui.js` and
   `grid-controller.js`; `geolocation.js` and `dialogs.js` landed in their
   own commits, the last three together (`6f87d40`) after one CDP pass, each
   step with the suite green.
2. **Split or lazy-load `cameras.json` by scope** using the existing
   country → community → province → island cascade. Defer until the
   international sample grows enough to make it worth it.
3. Paste the Windy API key in the app (Sources dialog) and verify the
   number of Canarias/Ceuta/Melilla webcams it returns.
4. Phase 6 basic is done. Only widen the international sample (Portugal,
   France, Italy…) if each new source stays public, stable and light; keep
   `ingestScope: global` and the country → region tree.
5. Windy.com is implemented in `js/windy.js`; the key is user-provided and
   never committed. Source survey and decisions: [`SOURCES.md`](SOURCES.md).
6. Keep checking the 7 YouTube cams, the 9 Las Palmas cams and the new
   Andorra/TfL/Caltrans samples; replace any that stop responding. Two DGT
   cameras were removed after returning empty images.

## Open questions / decisions

- **Skyline thumbnails**: the project uses the public `media.php` photograms,
  not the live-video embed. Skyline's FAQ reserves live embeds for webcam
  hosts. Check terms before a public launch.
- **Snapshot cadence**: CIC ~15 s, Skyline ~2–5 min. The UI labels all
  snapshot tiles as `FOTO`; the timestamp is the fetch time, not the capture
  time.
- **Coordinates** are approximate; filtering is by `regionId`, not geofence.
- **Public deployment**: direct hotlinking from many clients can hammer the
  sources. A cache/proxy or a longer default interval is advisable. The
  Andorra GIFs are especially heavy (~1.2 MB each).
- **Phase 6 sample size**: 24 Andorra + 40 London + 24 California is a demo of
  the global tree, not worldwide coverage. Add countries one at a time.
- **Teide / Masca / rural cameras** are included from the source index even
  when the municipality is a best-effort match; the `regionId` is the
  authoritative filter.
