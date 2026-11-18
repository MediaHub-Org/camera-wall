# video.js (vendored)

`video.min.js` and `video-js.min.css` are the unmodified `dist/` build of
[video.js](https://videojs.com/) 8.24.1 (Apache-2.0, see `LICENSE` in this
folder), copied from the official npm package
(`npm pack video.js@8.24.1`, 2026-11-02). `video-js.min.css` embeds its own
icon font as a base64 data URI, so nothing else needs vendoring alongside it.

Vendored here instead of loaded from `unpkg.com` at runtime: a bare CDN URL
with no local fallback and no SRI hash meant every HLS camera would silently
fail to mount if unpkg was down or blocked, and contradicted this project's
own stated principle elsewhere (the `tv-multiview` helpers next to this
folder are vendored for the same reason). See `js/tile.js`'s `loadVideoJs()`.

To upgrade: `npm pack video.js@<version>`, replace both files from its
`dist/`, update this note and the version in `js/tile.js`'s `loadVideoJs()`
comment and in `NOTICE.md`.

Not vendored: video.js's WebVTT support (`vtt.js`) lazy-loads from
`vjs.zencdn.net` if a camera ever gets a text/caption track — unused today
(no camera has one), configurable via the player's `vtt.js` option if that
changes.
