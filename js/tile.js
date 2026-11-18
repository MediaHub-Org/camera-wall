/**
 * Tile de cámara: snapshot con refresco, iframe o HLS.
 *
 * El tile nunca abre una "vista única": su único trabajo es ocupar una celda
 * del mosaico. Así se elimina el patrón de foco individual que tenía la vista
 * de TV y no se depende de un mapa para seleccionar.
 *
 * @module camera-wall/tile
 */

import { acquirePlayerSlotHandle } from './vendor/helperPlayerSlots.js';
import { cameraTypeIcon, cameraTypeLabel, pickSignal, signalKindLabel } from './catalogue.js';

export const SNAPSHOT_TIMEOUT_MS = 9000;
export const SNAPSHOT_ATTEMPTS = 2;
export const SNAPSHOT_RETRY_DELAY_MS = 900;
const HLS_LOAD_TIMEOUT_MS = 15000;

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @type {Promise<any> | null} */
let videoJsLoader = null;

/**
 * Carga video.js solo si el catálogo incluye una señal HLS. El catálogo actual
 * usa snapshots, así que no se descarga nada hasta que haga falta — pero
 * ahora de `js/vendor/video.js/` (8.24.1, vendido igual que los helpers de
 * tv-multiview), no de `unpkg.com`: una URL de CDN sin fallback local ni hash
 * SRI dejaba cada cámara HLS sin montar si unpkg fallaba o estaba bloqueado.
 * Ver `js/vendor/video.js/README.md`.
 *
 * @returns {Promise<any>}
 */
function loadVideoJs() {
    const existing = /** @type {any} */ (globalThis).videojs;
    if (existing) return Promise.resolve(existing);
    if (videoJsLoader) return videoJsLoader;

    videoJsLoader = new Promise((resolve, reject) => {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = './js/vendor/video.js/video-js.min.css';
        document.head.append(css);

        const script = document.createElement('script');
        script.src = './js/vendor/video.js/video.min.js';
        script.async = true;
        script.onload = () => {
            const videojs = /** @type {any} */ (globalThis).videojs;
            if (videojs) resolve(videojs);
            else reject(new Error('video.js cargó pero no expuso window.videojs'));
        };
        script.onerror = () => reject(new Error('No se pudo cargar video.js'));
        document.head.append(script);
    });

    return videoJsLoader;
}

/**
 * @param {string} src
 * @param {number} timeoutMs
 * @returns {Promise<void>}
 */
export function preloadImage(src, timeoutMs) {
    return new Promise((resolve, reject) => {
        const probe = new Image();
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            reject(new Error('Timeout de snapshot'));
        }, timeoutMs);

        probe.decoding = 'async';
        probe.referrerPolicy = 'no-referrer';
        probe.onload = () => {
            if (settled) return;
            // Un JPEG vacío/placeholder de 1×1 no es una cámara: se trata
            // como fallo y se reintenta, en vez de pintar un tile en blanco.
            if (probe.naturalWidth < 80 || probe.naturalHeight < 60) {
                settled = true;
                clearTimeout(timer);
                reject(new Error('Snapshot vacío o demasiado pequeño'));
                return;
            }
            settled = true;
            clearTimeout(timer);
            resolve();
        };
        probe.onerror = () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error('No se pudo cargar el snapshot'));
        };
        probe.src = src;
    });
}

/**
 * Reintenta `preloadImage` hasta `attempts` veces, esperando `retryDelayMs`
 * entre intentos. Extraído de `loadSnapshot` para poder probarlo sin DOM: no
 * toca `document`, solo la señal que le pase `preload` (por defecto,
 * `preloadImage`, que sí usa `Image`).
 *
 * @param {{
 *   makeSrc: () => string,
 *   attempts?: number,
 *   timeoutMs?: number,
 *   retryDelayMs?: number,
 *   limiter?: import('./limiter.js').Limiter<void>,
 *   priority?: number,
 *   isCancelled?: () => boolean,
 *   preload?: (src: string, timeoutMs: number) => Promise<void>,
 * }} options
 * @returns {Promise<{ ok: true, src: string } | { ok: false }>}
 */
export async function loadSnapshotWithRetry({
    makeSrc,
    attempts = SNAPSHOT_ATTEMPTS,
    timeoutMs = SNAPSHOT_TIMEOUT_MS,
    retryDelayMs = SNAPSHOT_RETRY_DELAY_MS,
    limiter,
    priority = 0,
    isCancelled,
    preload = preloadImage,
}) {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (isCancelled?.()) return { ok: false };
        const src = makeSrc();
        try {
            const task = () => preload(src, timeoutMs);
            if (limiter) await limiter.run(task, priority);
            else await task();
            if (isCancelled?.()) return { ok: false };
            return { ok: true, src };
        } catch {
            // 504/errores sueltos del CIC y fotogramas vacíos de Skyline se
            // recuperan con un segundo intento.
            if (attempt < attempts - 1) await wait(retryDelayMs);
        }
    }
    return { ok: false };
}

/**
 * @param {string} src
 * @returns {string}
 */
function cacheBust(src) {
    return `${src}${src.includes('?') ? '&' : '?'}t=${Date.now()}`;
}

/** @type {Intl.DateTimeFormat | null} */
let clockFormatter = null;

/**
 * @param {number} timestamp
 * @returns {string}
 */
function formatTime(timestamp) {
    if (!clockFormatter) {
        clockFormatter = new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Atlantic/Canary',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        });
    }
    return clockFormatter.format(new Date(timestamp));
}

/**
 * @typedef {Object} TileOptions
 * @property {import('./limiter.js').Limiter<any>} [limiter]
 * @property {string} [hostname]
 * @property {(state: { cameraId: string, status: string, lastLoadedAt: number }) => void} [onStatusChange]
 * @property {(camera: import('./regions.js').Camera) => void} [onExpand]
 */

/**
 * @param {import('./regions.js').Camera} camera
 * @param {TileOptions} [options]
 * @returns {{
 *   element: HTMLElement,
 *   refresh: (force?: boolean) => Promise<boolean>,
 *   setVisible: (visible: boolean) => void,
 *   destroy: () => void,
 *   getState: () => { status: string, lastLoadedAt: number }
 * }}
 */
export function createCameraTile(camera, options = {}) {
    const signal = pickSignal(camera, { hostname: options.hostname });
    const limiter = options.limiter;

    /** @type {HTMLElement} */
    const article = document.createElement('article');
    article.className = 'cam-tile';
    article.dataset.cameraId = camera.id;
    article.setAttribute('role', 'listitem');
    article.setAttribute('aria-label', `${camera.name}, ${camera.location.municipality}`);
    article.title = camera.source?.name
        ? `${camera.name} · ${camera.location.municipality} · ${camera.source.name}`
        : `${camera.name} · ${camera.location.municipality}`;
    article.dataset.status = 'idle';

    const frame = document.createElement('div');
    frame.className = 'cam-frame';

    const image = document.createElement('img');
    image.className = 'cam-image';
    image.alt = `Cámara ${camera.name} en ${camera.location.municipality}`;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    image.hidden = true;
    image.addEventListener('error', () => {
        if (destroyed || !lastImageSrc) return;
        setStatus('offline');
    });
    frame.append(image);

    const placeholder = document.createElement('div');
    placeholder.className = 'cam-placeholder';
    const placeholderName = document.createElement('span');
    placeholderName.className = 'cam-placeholder-name';
    placeholderName.textContent = camera.shortName || camera.name;
    const placeholderText = document.createElement('span');
    placeholderText.className = 'cam-placeholder-text';
    placeholderText.textContent = signal ? 'Cargando…' : 'Sin señal configurada';
    placeholder.append(placeholderName, placeholderText);
    frame.append(placeholder);

    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'cam-retry';
    retry.textContent = 'Reintentar';
    retry.hidden = true;
    retry.addEventListener('click', () => {
        void loadSnapshot(true);
    });
    frame.append(retry);

    const topbar = document.createElement('div');
    topbar.className = 'cam-topbar';
    const badge = document.createElement('span');
    badge.className = 'cam-badge';
    const dot = document.createElement('span');
    dot.className = 'cam-dot';
    dot.setAttribute('aria-hidden', 'true');
    const kind = document.createElement('span');
    kind.className = 'cam-kind';
    kind.textContent = signal ? signalKindLabel(signal.kind) : 'SIN SEÑAL';
    badge.append(dot, kind);
    const time = document.createElement('time');
    time.className = 'cam-time';
    time.textContent = '--:--:--';
    topbar.append(badge, time);
    frame.append(topbar);

    const bottombar = document.createElement('div');
    bottombar.className = 'cam-bottombar';
    const name = document.createElement('div');
    name.className = 'cam-name';
    name.textContent = camera.name;
    const meta = document.createElement('div');
    meta.className = 'cam-meta';
    const corridor = document.createElement('span');
    corridor.className = 'cam-corridor';
    corridor.textContent = camera.zone;
    const place = document.createElement('span');
    place.className = 'cam-place';
    place.textContent = `${cameraTypeIcon(camera.type)} ${cameraTypeLabel(camera.type)}`;
    meta.append(corridor, place);
    bottombar.append(name, meta);
    frame.append(bottombar);

    if (signal) {
        // Un clic/toque en cualquier cámara abre la vista grande. Los enlaces y
        // botones internos (fuente, reintentar, ampliar) siguen haciendo lo suyo.
        frame.addEventListener('click', (event) => {
            const target = /** @type {HTMLElement | null} */ (event.target);
            if (target?.closest('a, button')) return;
            options.onExpand?.(camera);
        });

        const expand = document.createElement('button');
        expand.type = 'button';
        expand.className = 'cam-expand';
        expand.textContent = '⤢';
        const isVideo = signal.kind !== 'snapshot';
        expand.title = isVideo ? 'Ver el vídeo en pantalla completa' : 'Ver la cámara en grande';
        expand.setAttribute(
            'aria-label',
            isVideo
                ? `Ver el vídeo de ${camera.name} en pantalla completa`
                : `Ver la cámara ${camera.name} en grande`,
        );
        expand.addEventListener('click', (event) => {
            event.stopPropagation();
            options.onExpand?.(camera);
        });
        frame.append(expand);
    }

    if (camera.source?.url) {
        const source = document.createElement('a');
        source.className = 'cam-source';
        source.href = camera.source.url;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        source.referrerPolicy = 'no-referrer';
        source.title = camera.source.name ?? 'Abrir la fuente de la cámara';
        source.setAttribute('aria-label', `Abrir la fuente de ${camera.name}`);
        source.textContent = '↗';
        frame.append(source);
    }

    article.append(frame);

    /** @type {'idle'|'loading'|'online'|'offline'} */
    let status = 'idle';
    let lastLoadedAt = 0;
    let lastImageSrc = '';
    let inFlight = false;
    let visible = true;
    let destroyed = false;
    /** @type {any} */
    let player = null;
    /** @type {any} */
    let playerSlot = null;

    /**
     * @param {'idle'|'loading'|'online'|'offline'} next
     */
    function setStatus(next) {
        status = next;
        article.dataset.status = next;
        article.classList.toggle('is-loading', next === 'loading');
        article.classList.toggle('is-online', next === 'online');
        article.classList.toggle('is-offline', next === 'offline');
        retry.hidden = !(next === 'offline' && signal?.kind === 'snapshot');
        options.onStatusChange?.({
            cameraId: camera.id,
            status: next,
            lastLoadedAt,
        });
    }

    /**
     * @param {string} text
     */
    function showPlaceholder(text) {
        placeholderText.textContent = text;
        placeholder.hidden = false;
        image.hidden = true;
    }

    async function loadSnapshot(force = false) {
        if (!signal || signal.kind !== 'snapshot' || inFlight || destroyed) return false;
        if (!visible) return false;

        // Cada fuente tiene su cadencia: el CIC publica cada ~15 s y los
        // fotogramas de Skyline cambian mucho más despacio. El botón de
        // actualizar pasa force=true para saltarse esta espera.
        // 1 s de tolerancia para que un tick de 15 s no se pierda por el
        // tiempo que tardó la carga anterior.
        const minRefresh = Math.max(0, (Number(camera.refreshMs) || 0) - 1000);
        if (!force && lastImageSrc && minRefresh && Date.now() - lastLoadedAt < minRefresh) {
            return false;
        }

        inFlight = true;
        // En la primera carga se ve el estado "cargando"; en los refrescos
        // sucesivos se mantiene el último estado bueno hasta saber el nuevo,
        // para que el muro no parpadee en amarillo cada 15 s.
        if (!lastImageSrc) setStatus('loading');

        const result = await loadSnapshotWithRetry({
            makeSrc: () => cacheBust(signal.src),
            limiter,
            // La cadencia es la prioridad: un fotograma de 5 min no puede
            // quedar detrás de todos los de 15 s de este tick.
            priority: Number(camera.refreshMs) || 0,
            isCancelled: () => destroyed,
        });

        inFlight = false;
        if (destroyed) return false;

        if (result.ok) {
            image.src = result.src;
            image.hidden = false;
            placeholder.hidden = true;
            lastImageSrc = result.src;
            lastLoadedAt = Date.now();
            time.textContent = formatTime(lastLoadedAt);
            time.dateTime = new Date(lastLoadedAt).toISOString();
            setStatus('online');
            return true;
        }

        setStatus('offline');
        if (!lastImageSrc) {
            showPlaceholder('Sin señal');
        } else {
            // Conserva la última imagen buena: en un muro de vigilancia es
            // preferible una foto algo vieja a un hueco negro.
            placeholder.hidden = true;
            image.hidden = false;
        }
        return false;
    }

    /**
     * @param {string} src
     * @param {string} signalKind
     */
    function mountIframe(src, signalKind) {
        const iframe = document.createElement('iframe');
        iframe.className = 'cam-iframe';
        iframe.src = src;
        iframe.title = camera.name;
        iframe.loading = 'lazy';
        // YouTube rechaza el embed si no recibe un referer/origen válido
        // (error 153); strict-origin envía solo el origen, no la ruta.
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        iframe.allowFullscreen = true;
        frame.insertBefore(iframe, topbar);
        placeholder.hidden = true;
        kind.textContent =
            signalKind === 'youtube' ? 'YT' : signalKind === 'twitch' ? 'TWITCH' : 'WEB';
        lastLoadedAt = Date.now();
        time.textContent = formatTime(lastLoadedAt);
        setStatus('online');
    }

    async function mountHls() {
        if (!signal || signal.kind !== 'hls') return;
        const video = document.createElement('video');
        video.className = 'video-js vjs-fill cam-video';
        video.controls = true;
        video.muted = true;
        video.playsInline = true;
        video.setAttribute('playsinline', '');
        frame.insertBefore(video, topbar);
        placeholder.hidden = true;

        try {
            const videojs = await loadVideoJs();
            if (destroyed) return;
            playerSlot = await acquirePlayerSlotHandle();
            if (destroyed) {
                playerSlot.release();
                return;
            }
            player = videojs(video, {
                controls: true,
                autoplay: false,
                muted: true,
                fill: true,
                preload: 'metadata',
                html5: { vhs: { enableLowInitialPlaylist: true } },
            });
            player.src({ src: signal.src, type: 'application/x-mpegURL' });

            // Un HLS que acepta la conexión y nunca manda datos dejaría el cupo
            // bloqueado para siempre; el timeout lo libera.
            const loadTimeoutId = window.setTimeout(() => {
                if (destroyed || player?.isDisposed?.()) return;
                playerSlot?.release();
                setStatus('offline');
                showPlaceholder('Señal HLS no disponible');
            }, HLS_LOAD_TIMEOUT_MS);

            player.on('loadeddata', () => {
                window.clearTimeout(loadTimeoutId);
                playerSlot?.release();
                lastLoadedAt = Date.now();
                time.textContent = formatTime(lastLoadedAt);
                setStatus('online');
            });
            player.on('error', () => {
                window.clearTimeout(loadTimeoutId);
                playerSlot?.release();
                setStatus('offline');
                showPlaceholder('Señal HLS no disponible');
            });
            player.on('dispose', () => {
                window.clearTimeout(loadTimeoutId);
                playerSlot?.release();
            });
            player.ready(() => {
                player?.play()?.catch(() => {});
            });
        } catch {
            playerSlot?.release();
            setStatus('offline');
            showPlaceholder('No se pudo cargar el reproductor');
        }
    }

    if (!signal) {
        setStatus('offline');
    } else if (signal.kind === 'snapshot') {
        setStatus('idle');
    } else if (signal.kind === 'hls') {
        setStatus('loading');
        void mountHls();
    } else {
        mountIframe(signal.src, signal.kind);
    }

    return {
        element: article,
        async refresh(force = false) {
            if (destroyed) return false;
            if (!signal) return false;
            if (signal.kind === 'snapshot') return loadSnapshot(force);
            return status === 'online';
        },
        setVisible(next) {
            visible = Boolean(next);
            if (visible && signal?.kind === 'snapshot' && !lastImageSrc && !inFlight) {
                void loadSnapshot();
            }
        },
        destroy() {
            destroyed = true;
            if (player && typeof player.dispose === 'function') player.dispose();
            player = null;
            playerSlot?.release();
            playerSlot = null;
            article.remove();
        },
        getState() {
            return { status, lastLoadedAt };
        },
    };
}
