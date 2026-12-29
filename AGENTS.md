# Agent notes — Camera Wall

Engineering standard: follow [STANDARDS.md](https://github.com/David7ce/AgenticHub/blob/main/STANDARDS.md); the rules in this file add to it.

Read this first, then [`README.md`](README.md). Open work is in the AgenticHub
central roadmap; `docs/agent/` was retired (git history keeps it). If
this file and the code disagree, the code wins.

## What this repo is

A standalone static PWA-style page: a grid-only camera wall for Canarias.
There is no build step. It has no runtime dependency on `tv-multiview`; the two
helpers adapted from it live in `js/vendor/`.

- `index.html` — the whole UI
- `data/` — config, region tree, camera catalogue
- `js/` — pure logic + DOM
- `css/control.css` — styles
- `test/` — `node --test`
- `tools/check_snapshots.mjs` — live source check

## How to check a change

```bash
pnpm install
pnpm run lint
pnpm run format:check
pnpm run typecheck
pnpm test
pnpm check:cameras   # hits CIC + Skyline; run before changing data
pnpm serve           # http://127.0.0.1:8091/ (no-store)
```

`pnpm serve` uses `tools/serve.py` (gzip for text/JSON, still
`Cache-Control: no-store`); do not
use `python3 -m http.server`, because a 304 can leave an old ES module mixed
with a new one.

`check:cameras` is manual because it depends on public sources.

## Rules

- **The view is always a grid.** No permanent single-view mode, no map-based
  selection. Live video tiles may open a temporary enlarged dialog
  (`cc-video-dialog`); closing it returns to the mosaic. A click/tap on any
  tile opens it: photos show the image with an Actualizar button, videos show
  the player and fullscreen button. The ⤢ button is on every tile; on videos,
  double-click/double-tap also works. On mobile the dialog fills the viewport
  and falls back to `is-maximized` if the Fullscreen API is unavailable.
  Selection is region + zone + type + search + checkboxes. Dialog actions are
  icon buttons with `title`/`aria-label` and `cc-sr-only` text; keep them
  consistent instead of adding text-only buttons.
- **Phase 6 is a basic global sample.** The gate is
  `config.ingestScope === "global"` and `applyIngestGate()` in `js/regions.js`.
  Spain is complete; outside it the catalogue only carries a small sample
  (Andorra, London, California). The default scope stays
  `es-cn-tf-tenerife`. Do not bypass the gate with a UI-only filter.
- **Expansion is data, not code.** Add a camera with a `regionId`, add a region
  node with `parent`, then widen `ingestScope` and bump `phase`.
- **Scope is country → region → province → island.** Municipalities are
  never scope options; they stay as zone chips. Each level only renders its
  children, so a global tree never dumps hundreds of provinces. Scope lists are
  A-Z. The initial view may be chosen by GPS/IP (`ipinfo.io`, fallback
  `ipwho.is`): if the visitor's country has cameras it opens the nearest scope
  there; otherwise it falls back to known Spanish cities.
- **Only public sources with clear reuse terms.** Current sources: CIC Tenerife,
  Las Palmas de Gran Canaria urban traffic, DGT, SCT Cataluña, Barcelona and
  Terrassa city traffic, Mobilitat.ad (Andorra), TfL JamCams (London),
  Caltrans CCTV (California), CanariasLife/SkylineWebcams public photograms,
  seven public YouTube live streams and the Windy Webcams API (user-supplied
  key). Do not add private cameras, scraped players or tokens. Melilla has no
  verified public source yet.
- **The Windy key never enters the repo.** It lives in
  `localStorage["camera-wall:windy-key"]`, is entered through the
  Sources dialog, and is used only against `api.windy.com`. Do not log it or
  put it in a URL.
- **Attribution stays visible.** Each tile links to its source page; `NOTICE.md`
  lists the sources. Do not strip it.
- **No secrets in the repo.** There is no backend and no auth.
- **A tile must survive a failed refresh.** Keep the last good snapshot.
- **Per-source cadence matters.** CIC ~15 s, Skyline ~2 min, Andorra ~5 min
  (its GIFs are ~1.2 MB). Do not turn every tile into a 5 s poller.
- **CSP is part of the feature.** New remote origins need a justified entry in
  `index.html`.

## Data at a glance

- `data/config.json` — phase, `ingestScope`, default scope, refresh options,
  concurrency, grid limits, storage key.
- `data/regions.json` — `global → country → region → province → island →
municipality`; every node has `id`, `name`, `level`, `parent`, optional
  ISO-ish `code` and `center`.
- `data/cameras.json` — cameras with `zone`, `type`, `regionId`, `location`,
  `signals`, `preferredSignal`, `refreshMs`, `priority`, `status`, `source`.
- `js/regions.js` — pure hierarchy/filter/gate.
- `js/catalogue.js` — load, validate, normalize, `pickSignal`.
- `js/layout.js` — pure 4:3 mosaic fit.
- `js/tile.js` — snapshot/iframe/HLS/YouTube tile; passes `refreshMs` as
  limiter priority so a slow-cadence tile is not starved by a fast tick.
- `js/geolocation.js` — cached location, permission-aware GPS, IP providers,
  timezone fallback (no DOM, no wall state).
- `js/dialogs.js` — camera and info dialogs (`createDialogs(el, { toast })`),
  including their close/backdrop listeners; no wall state.
- `js/drawer.js` — the cameras panel: rows by zone, search, zone toggles,
  selection buttons and counters (`createDrawer(el, state, callbacks)`).
- `js/windy-ui.js` — Windy key storage, Sources dialog and merging/removing
  its cameras (`createWindyUi(el, state, callbacks)`).
- `js/grid-controller.js` — tiles, 4:3 layout, refresh loop and status
  counters (`createGridController(el, state, { onExpand })`).
- `js/main.js` — state, scope cascade, filters, `render()` orchestration and
  view/hash persistence (1,651 lines after the split).

## Session continuity

- Open work goes to the AgenticHub central roadmap; the local handoff/journal are archive.
- Leave the working tree where `pnpm test` passes.
