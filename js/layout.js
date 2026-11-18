/**
 * Cálculo del mosaico del centro de control.
 *
 * A diferencia de `helperFitGrid` (16:9 y canales de TV), las cámaras del CIC
 * publican JPEG 4:3. Se elige el número de columnas que maximiza el tamaño de
 * cada tile sin que la rejilla desborde el área visible; si el viewport es
 * demasiado pequeño, se permite scroll en vez de dejar tiles ilegibles.
 *
 * Funciones puras: se testean sin DOM.
 *
 * @module camera-wall/layout
 */

export const SNAPSHOT_ASPECT = 4 / 3;

/**
 * @typedef {Object} GridFit
 * @property {number} cols
 * @property {number} rows
 * @property {number} tileWidth
 * @property {number} tileHeight
 * @property {number} gridWidth
 * @property {number} gridHeight
 * @property {boolean} scrolls
 */

/**
 * @param {{
 *   count: number,
 *   width: number,
 *   height: number,
 *   minCols?: number,
 *   maxCols?: number,
 *   gap?: number,
 *   aspect?: number,
 *   minTileWidth?: number,
 *   maxTileWidth?: number
 * }} options
 * @returns {GridFit}
 */
export function computeControlGrid({
    count,
    width,
    height,
    minCols = 1,
    maxCols = 8,
    gap = 8,
    aspect = SNAPSHOT_ASPECT,
    minTileWidth = 140,
    maxTileWidth = 0,
}) {
    const total = Math.max(0, Math.floor(Number(count) || 0));
    const viewportWidth = Math.max(0, Number(width) || 0);
    const viewportHeight = Math.max(0, Number(height) || 0);
    const safeGap = Math.max(0, Number(gap) || 0);
    const safeAspect = Number(aspect) > 0 ? Number(aspect) : SNAPSHOT_ASPECT;

    if (total === 0) {
        return {
            cols: 0,
            rows: 0,
            tileWidth: 0,
            tileHeight: 0,
            gridWidth: 0,
            gridHeight: 0,
            scrolls: false,
        };
    }

    const maxAllowed = Math.max(1, Math.min(Math.floor(Number(maxCols) || 1), total));
    const minAllowed = Math.max(1, Math.min(Math.floor(Number(minCols) || 1), maxAllowed));

    // Antes del primer layout (contenedor a 0) devolvemos una rejilla válida
    // para que la UI no tenga que bifurcar su render.
    if (viewportWidth === 0 || viewportHeight === 0) {
        const cols = maxAllowed;
        return {
            cols,
            rows: Math.ceil(total / cols),
            tileWidth: 0,
            tileHeight: 0,
            gridWidth: 0,
            gridHeight: 0,
            scrolls: true,
        };
    }

    /** @type {{ cols: number, rows: number, tileWidth: number, tileHeight: number } | null} */
    let best = null;

    for (let cols = minAllowed; cols <= maxAllowed; cols += 1) {
        const rows = Math.ceil(total / cols);
        const availableWidth = (viewportWidth - safeGap * (cols - 1)) / cols;
        const availableHeight = (viewportHeight - safeGap * (rows - 1)) / rows;
        if (availableWidth <= 0 || availableHeight <= 0) continue;

        const tileWidth = Math.min(availableWidth, availableHeight * safeAspect);
        if (!(tileWidth > 0)) continue;

        const candidate = {
            cols,
            rows,
            tileWidth,
            tileHeight: tileWidth / safeAspect,
        };

        if (!best || candidate.tileWidth > best.tileWidth + 0.5) {
            best = candidate;
        } else if (Math.abs(candidate.tileWidth - best.tileWidth) <= 0.5) {
            // Empate de tamaño: menos huecos en la última fila y, si también
            // empatan, más columnas (muro más ancho, menos filas).
            const candidateEmpty = candidate.cols * candidate.rows - total;
            const bestEmpty = best.cols * best.rows - total;
            if (
                candidateEmpty < bestEmpty ||
                (candidateEmpty === bestEmpty && candidate.cols > best.cols)
            ) {
                best = candidate;
            }
        }
    }

    if (!best) {
        // Con miles de cámaras ninguna rejilla cabe a lo alto; se usa el
        // máximo de columnas y el ancho mínimo legible, con scroll.
        const cols = maxAllowed;
        const rows = Math.ceil(total / cols);
        const tileWidth = Math.max(minTileWidth, (viewportWidth - safeGap * (cols - 1)) / cols);
        const tileHeight = tileWidth / safeAspect;
        return {
            cols,
            rows,
            tileWidth,
            tileHeight,
            gridWidth: cols * tileWidth + safeGap * (cols - 1),
            gridHeight: rows * tileHeight + safeGap * (rows - 1),
            scrolls: true,
        };
    }

    let result = best;

    // Con muy pocas cámaras el ajuste perfecto produce un tile gigante que
    // parece una "vista única". Se limita el tamaño para que siga siendo un
    // mosaico; la rejilla queda centrada y con aire alrededor.
    const tileCap = Number(maxTileWidth) || 0;
    if (tileCap > 0 && result.tileWidth > tileCap) {
        result = {
            cols: result.cols,
            rows: result.rows,
            tileWidth: tileCap,
            tileHeight: tileCap / safeAspect,
        };
    }

    // Si el ajuste perfecto deja tiles por debajo del mínimo legible, se fija
    // ese mínimo y se deja que el contenedor haga scroll vertical.
    if (best.tileWidth < minTileWidth) {
        const minimum = Math.max(1, Number(minTileWidth) || 1);
        const columnsByWidth = Math.max(
            1,
            Math.floor((viewportWidth + safeGap) / (minimum + safeGap)),
        );
        const cols = Math.max(1, Math.min(maxAllowed, columnsByWidth));
        const rows = Math.ceil(total / cols);
        const tileWidth = Math.max(minimum, (viewportWidth - safeGap * (cols - 1)) / cols);
        result = {
            cols,
            rows,
            tileWidth,
            tileHeight: tileWidth / safeAspect,
        };
    }

    const gridWidth = result.cols * result.tileWidth + safeGap * (result.cols - 1);
    const gridHeight = result.rows * result.tileHeight + safeGap * (result.rows - 1);

    return {
        cols: result.cols,
        rows: result.rows,
        tileWidth: result.tileWidth,
        tileHeight: result.tileHeight,
        gridWidth,
        gridHeight,
        scrolls: gridWidth > viewportWidth + 0.5 || gridHeight > viewportHeight + 0.5,
    };
}
