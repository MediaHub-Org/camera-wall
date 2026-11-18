/**
 * El muro en sí: crear/destruir tiles, colocarlos, medir la rejilla 4:3 y
 * llevar el bucle de refresco.
 *
 * No decide qué cámaras se ven (eso es `render()` en `main.js`, que le pasa
 * la lista ya filtrada): recibe cámaras, mantiene `state.tiles`, y avisa con
 * `onExpand` cuando alguien pide ver una en grande.
 *
 * @module camera-wall/grid-controller
 */

import { computeControlGrid } from './layout.js';
import { createCameraTile } from './tile.js';

/** @type {Intl.DateTimeFormat | null} */
let clockFormatter = null;

/**
 * @param {number} timestamp
 * @returns {string}
 */
function formatTime(timestamp) {
    if (!timestamp) return '--:--:--';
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
 * @param {Record<string, any>} el
 * @param {Record<string, any>} state
 * @param {{ onExpand: (camera: import('./regions.js').Camera) => void }} options
 */
export function createGridController(el, state, { onExpand }) {
    function updateStatusCounters() {
        let online = 0;
        let offline = 0;
        let loading = 0;
        let idle = 0;
        let lastLoadedAt = 0;
        /** @type {Map<string, { online: number, total: number }>} */
        const health = new Map();

        for (const [id, tile] of state.tiles) {
            const { status, lastLoadedAt: loadedAt } = tile.getState();
            if (status === 'online') online += 1;
            else if (status === 'offline') offline += 1;
            else if (status === 'loading') loading += 1;
            else idle += 1;
            if (loadedAt > lastLoadedAt) lastLoadedAt = loadedAt;

            const camera = state.cameraById.get(id);
            const label = camera?.type === 'traffic' ? 'Tráfico' : 'Lugares';
            const group = health.get(label) ?? { online: 0, total: 0 };
            group.total += 1;
            if (status === 'online') group.online += 1;
            health.set(label, group);
        }

        const parts = [`${online} en línea`];
        if (offline) parts.push(`${offline} sin señal`);
        if (loading) parts.push(`${loading} cargando`);
        if (idle) parts.push(`${idle} fuera de vista`);
        if (state.paused) parts.push('pausado');
        el.statStatus.textContent = parts.join(' · ');

        const healthText = [...health]
            .sort((a, b) => (a[0] === 'Lugares' ? -1 : b[0] === 'Lugares' ? 1 : 0))
            .map(([label, group]) => `${label} ${group.online}/${group.total}`)
            .join(' · ');
        el.statHealth.textContent = healthText || '—';
        el.statHealth.title = 'Cámaras en línea por tipo, contando solo el muro actual.';

        el.statUpdated.textContent = lastLoadedAt
            ? `Última imagen ${formatTime(lastLoadedAt)}`
            : 'Sin imágenes todavía';
    }

    /**
     * @param {import('./regions.js').Camera[]} cameras
     */
    function updateCounts(cameras) {
        if (!state.catalogue) return;
        const total = state.catalogue.cameras.length;
        const selected = state.selectedIds.size;
        el.statVisible.textContent = `${cameras.length} de ${total} visibles · ${selected} seleccionadas`;
        el.statVisible.title = `${cameras.length} cámaras en el muro, ${selected} seleccionadas de ${total}.`;
        el.statSource.textContent = `Fuente: ${state.catalogue.source.name ?? 'CIC Tenerife'}`;
        updateStatusCounters();
    }

    function layout() {
        const width = el.wall.clientWidth;
        const height = el.wall.clientHeight;
        if (!state.catalogue) return;
        const gap = Number(state.catalogue.config.gridGapPx) || 8;
        el.grid.style.setProperty('--gap', `${gap}px`);
        const fit = computeControlGrid({
            count: state.tiles.size,
            width,
            height,
            maxCols: state.catalogue.config.maxColumns,
            gap,
            aspect: 4 / 3,
            minTileWidth: state.catalogue.config.minTileWidth,
            maxTileWidth: state.catalogue.config.maxTileWidth,
        });

        if (!fit.tileWidth || !fit.tileHeight) {
            el.grid.style.removeProperty('--tile-w');
            el.grid.style.removeProperty('--tile-h');
            el.grid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(220px, 1fr))';
            el.grid.style.gridAutoRows = 'auto';
            el.grid.style.width = '';
            el.grid.style.height = '';
            return;
        }

        const tileWidth = Math.max(1, Math.floor(fit.tileWidth));
        const tileHeight = Math.max(1, Math.floor(fit.tileHeight));
        el.grid.style.setProperty('--tile-w', `${tileWidth}px`);
        el.grid.style.setProperty('--tile-h', `${tileHeight}px`);
        el.grid.style.gridTemplateColumns = `repeat(${fit.cols}, ${tileWidth}px)`;
        el.grid.style.gridAutoRows = `${tileHeight}px`;
        el.grid.style.width = `${Math.floor(fit.gridWidth)}px`;
        el.grid.style.height = `${Math.floor(fit.gridHeight)}px`;
        el.wall.classList.toggle('is-scroll', fit.scrolls);
    }

    function scheduleLayout() {
        window.requestAnimationFrame(layout);
    }

    /**
     * @param {import('./regions.js').Camera[]} cameras
     */
    function reconcileTiles(cameras) {
        if (!state.catalogue) return;
        const wanted = new Set(cameras.map((camera) => camera.id));

        for (const [id, tile] of state.tiles) {
            if (wanted.has(id)) continue;
            state.observer?.unobserve(tile.element);
            tile.destroy();
            state.tiles.delete(id);
        }

        for (const camera of cameras) {
            if (state.tiles.has(camera.id)) continue;
            const tile = createCameraTile(camera, {
                limiter: state.limiter ?? undefined,
                onStatusChange: updateStatusCounters,
                onExpand,
            });
            state.tiles.set(camera.id, tile);
            state.observer?.observe(tile.element);
            if (!state.observer) tile.setVisible(true);
        }

        // Inserta solo lo que está fuera de sitio: mover un iframe existente
        // en el DOM puede recargarlo y romper un directo.
        cameras.forEach((camera, index) => {
            const tile = state.tiles.get(camera.id);
            if (!tile) return;
            const current = el.grid.children[index];
            if (current !== tile.element) {
                el.grid.insertBefore(tile.element, current ?? null);
            }
        });
    }

    function refreshVisible(force = false) {
        if (!force && (state.paused || document.hidden)) return;
        if (!navigator.onLine) return;
        state.lastRefreshAt = Date.now();
        for (const tile of state.tiles.values()) {
            tile.refresh(force).catch(() => {});
        }
        updateStatusCounters();
    }

    function restartLoop() {
        if (state.intervalId) window.clearInterval(state.intervalId);
        state.intervalId = window.setInterval(() => refreshVisible(), state.refreshMs);
    }

    /**
     * @param {boolean} paused
     */
    function setPaused(paused) {
        state.paused = paused;
        el.pause.classList.toggle('is-active', paused);
        el.pause.setAttribute('aria-pressed', paused ? 'true' : 'false');
        el.pause.title = paused ? 'Reanudar la actualización' : 'Pausar la actualización';
        const pauseLabel = el.pause.querySelector('span');
        if (pauseLabel) pauseLabel.textContent = paused ? 'Reanudar' : 'Pausar';
        if (!paused) refreshVisible();
        updateStatusCounters();
    }

    return {
        updateStatusCounters,
        updateCounts,
        layout,
        scheduleLayout,
        reconcileTiles,
        refreshVisible,
        restartLoop,
        setPaused,
    };
}
