/**
 * Jerarquía de regiones y filtrado geográfico del centro de control.
 *
 * Este módulo es puro (sin DOM ni red) para que cada fase pueda añadir países,
 * provincias, islas o municipios cambiando solo `data/regions.json`.
 *
 * @module camera-wall/regions
 */

/**
 * @typedef {Object} Region
 * @property {string} id
 * @property {string} name
 * @property {string} [shortName]
 * @property {'global'|'country'|'region'|'province'|'island'|'municipality'|'district'} level
 * @property {string|null} parent
 * @property {string} [code]
 * @property {{ lat: number, lng: number }} [center]
 */

/**
 * @typedef {Object} CameraLocation
 * @property {string} municipality
 * @property {string} island
 * @property {string} province
 * @property {string} region
 * @property {string} country
 * @property {number} lat
 * @property {number} lng
 * @property {'exact'|'approximate'} [precision]
 */

/**
 * @typedef {Object} Camera
 * @property {string} id
 * @property {string} name
 * @property {string} [shortName]
 * @property {string} zone
 * @property {string} [corridor]
 * @property {string} type
 * @property {string} category
 * @property {number} [refreshMs]
 * @property {string} regionId
 * @property {CameraLocation} location
 * @property {{
 *   snapshot_url?: string[],
 *   m3u8_url?: string[],
 *   iframe_url?: string[],
 *   yt_id?: string,
 *   yt_embed?: string,
 *   twitch_id?: string,
 *   [key: string]: string|string[]|undefined
 * }} signals
 * @property {string} [preferredSignal]
 * @property {boolean} [priority]
 * @property {string} [status]
 * @property {{ name?: string, url?: string }} [source]
 */

const MAX_REGION_DEPTH = 32;

/**
 * Construye el índice id → región. Falla pronto si hay ids duplicados:
 * un duplicado haría que un municipio apunte al padre equivocado en silencio.
 *
 * @param {Region[]} regions
 * @returns {Map<string, Region>}
 */
export function indexRegions(regions) {
    /** @type {Map<string, Region>} */
    const index = new Map();
    for (const region of regions) {
        if (!region || typeof region.id !== 'string' || !region.id) {
            throw new Error('Región sin id válido');
        }
        if (index.has(region.id)) {
            throw new Error(`Región duplicada: ${region.id}`);
        }
        index.set(region.id, region);
    }
    return index;
}

/**
 * Cadena de ids desde la raíz hasta la región indicada.
 * Devuelve [] si la región no existe o si la jerarquía tiene un ciclo.
 *
 * @param {string} regionId
 * @param {Map<string, Region>} index
 * @returns {string[]}
 */
export function regionPathIds(regionId, index) {
    /** @type {string[]} */
    const path = [];
    const seen = new Set();
    let current = index.get(regionId);

    while (current) {
        if (seen.has(current.id) || path.length > MAX_REGION_DEPTH) return [];
        seen.add(current.id);
        path.unshift(current.id);
        current = current.parent ? index.get(current.parent) : undefined;
    }

    return path;
}

/**
 * Profundidad de una región dentro del árbol (global = 0).
 *
 * @param {string} regionId
 * @param {Map<string, Region>} index
 * @returns {number}
 */
export function regionDepth(regionId, index) {
    return Math.max(0, regionPathIds(regionId, index).length - 1);
}

/**
 * `true` si `regionId` está dentro de `ancestorId` (incluida ella misma).
 * Es la operación que hace que seleccionar "Canarias" incluya Santa Cruz de
 * Tenerife sin enumerar municipios en el código.
 *
 * @param {string} regionId
 * @param {string} ancestorId
 * @param {Map<string, Region>} index
 * @returns {boolean}
 */
export function isRegionWithin(regionId, ancestorId, index) {
    if (!regionId || !ancestorId) return false;
    return regionPathIds(regionId, index).includes(ancestorId);
}

/**
 * @param {Camera} camera
 * @param {string|null|undefined} scopeId
 * @param {Map<string, Region>} index
 * @returns {boolean}
 */
export function isCameraInScope(camera, scopeId, index) {
    if (!scopeId) return true;
    return isRegionWithin(camera.regionId, scopeId, index);
}

/**
 * Regiones seleccionables, en orden de árbol (profundidad y luego nombre).
 *
 * @param {Map<string, Region>} index
 * @returns {Array<Region & { depth: number }>}
 */
export function listScopes(index) {
    return [...index.values()]
        .map((region) => ({
            ...region,
            depth: regionDepth(region.id, index),
        }))
        .sort((a, b) => a.depth - b.depth || a.name.localeCompare(b.name, 'es'));
}

/**
 * Aplica la puerta de ingesta de la fase actual. En Fase 3 `ingestScope` es
 * `es-cn`, así que una cámara de la Península se descarta aunque esté en el
 * JSON: la expansión se hace cambiando la configuración, no el código de la
 * vista.
 *
 * @param {Camera[]} cameras
 * @param {{ phase?: number, ingestScope?: string|null }} config
 * @param {Map<string, Region>} index
 * @returns {{ cameras: Camera[], dropped: Array<{ camera: Camera, reason: string }> }}
 */
export function applyIngestGate(cameras, config, index) {
    /** @type {Camera[]} */
    const kept = [];
    /** @type {Array<{ camera: Camera, reason: string }>} */
    const dropped = [];
    const ingestScope = config?.ingestScope ?? null;

    for (const camera of cameras) {
        if (camera.status && camera.status !== 'active') {
            dropped.push({ camera, reason: `estado ${camera.status}` });
            continue;
        }
        if (ingestScope && !isCameraInScope(camera, ingestScope, index)) {
            dropped.push({ camera, reason: `fuera de ${ingestScope}` });
            continue;
        }
        kept.push(camera);
    }

    return { cameras: kept, dropped };
}

/**
 * `true` si la cámara tiene una señal de vídeo (iframe, HLS o YouTube/Twitch),
 * no solo un fotograma.
 *
 * @param {Camera} camera
 * @returns {boolean}
 */
export function isLiveCamera(camera) {
    const signals = camera?.signals ?? {};
    return Boolean(
        (signals.iframe_url?.length ?? 0) > 0 ||
        (signals.m3u8_url?.length ?? 0) > 0 ||
        signals.yt_embed ||
        signals.yt_id ||
        signals.twitch_id,
    );
}

/**
 * Clave corta de la fuente de una cámara, para el filtro por fuente.
 *
 * @param {Camera} camera
 * @returns {string}
 */
export function cameraSourceKey(camera) {
    const name = normalizeText(camera?.source?.name ?? '');
    if (name.includes('cic')) return 'cic';
    if (name.includes('las palmas')) return 'laspalmas';
    if (name.includes('dgt')) return 'dgt';
    if (name.includes('sct') || name.includes('generalitat')) return 'sct';
    if (name.includes('barcelona')) return 'bcn';
    if (name.includes('terrassa')) return 'terrassa';
    if (name.includes('mobilitat')) return 'andorra';
    if (name.includes('tfl')) return 'tfl';
    if (name.includes('caltrans')) return 'caltrans';
    if (name.includes('skyline') || name.includes('canariaslife')) return 'skyline';
    if (name.includes('youtube')) return 'youtube';
    if (name.includes('windy')) return 'windy';
    return 'other';
}

/**
 * Normaliza texto para buscar sin acentos ni mayúsculas.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeText(value) {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

/**
 * Caché por índice de regiones: el texto de búsqueda de una cámara no cambia
 * mientras el catálogo esté cargado, y así escribir en el buscador no repite
 * la normalización de 208 cámaras en cada pulsación.
 *
 * @type {WeakMap<Map<string, Region>, WeakMap<Camera, string>>}
 */
const searchableCache = new WeakMap();

/**
 * @param {Camera} camera
 * @param {Map<string, Region>} index
 * @returns {string}
 */
function searchableText(camera, index) {
    let perIndex = searchableCache.get(index);
    if (!perIndex) {
        perIndex = new WeakMap();
        searchableCache.set(index, perIndex);
    }
    const cached = perIndex.get(camera);
    if (cached !== undefined) return cached;

    const region = index.get(camera.regionId);
    const text = normalizeText(
        [
            camera.name,
            camera.shortName,
            camera.zone,
            camera.corridor,
            camera.type,
            camera.category,
            camera.location?.municipality,
            camera.location?.island,
            camera.location?.province,
            camera.location?.region,
            camera.source?.name,
            region?.name,
            region?.shortName,
        ]
            .filter(Boolean)
            .join(' '),
    );
    perIndex.set(camera, text);
    return text;
}

/**
 * Filtro combinado de la vista: ámbito geográfico + zona + tipo + búsqueda +
 * selección manual. `selectedIds` vacío significa "ninguna cámara", no
 * "todas"; la UI decide qué conjunto inicial pasa.
 *
 * @param {Camera[]} cameras
 * @param {{
 *   scopeId?: string|null,
 *   search?: string,
 *   zone?: string,
 *   type?: string,
 *   source?: string,
 *   selectedIds?: Iterable<string>|null
 * }} filters
 * @param {Map<string, Region>} index
 * @returns {Camera[]}
 */
export function filterCameras(cameras, filters, index) {
    const scopeId = filters.scopeId ?? null;
    const search = normalizeText(filters.search ?? '');
    const zone = filters.zone && filters.zone !== 'all' ? filters.zone : null;
    const type = filters.type && filters.type !== 'all' ? filters.type : null;
    const source = filters.source && filters.source !== 'all' ? filters.source : null;
    const selected = filters.selectedIds ? new Set(filters.selectedIds) : null;

    return cameras.filter((camera) => {
        if (scopeId && !isCameraInScope(camera, scopeId, index)) return false;
        if (zone && camera.zone !== zone) return false;
        if (type === 'places') {
            if (camera.type === 'traffic') return false;
        } else if (type === 'live') {
            if (!isLiveCamera(camera)) return false;
        } else if (type && camera.type !== type) {
            return false;
        }
        if (source && cameraSourceKey(camera) !== source) return false;
        if (selected && !selected.has(camera.id)) return false;
        if (search && !searchableText(camera, index).includes(search)) return false;
        return true;
    });
}

/** Orden visual del muro: primero lugares, las carreteras al final. */
/** @type {Record<string, number>} */
const WALL_TYPE_ORDER = {
    city: 0,
    port: 1,
    nature: 2,
    beach: 3,
    sport: 4,
    panoramic: 5,
    airport: 6,
    traffic: 9,
};

/**
 * Ordena el resultado del filtro para que el muro muestre primero calles,
 * plazas, puertos, montañas y playas, y deje las carreteras al final. Así la
 * primera impresión no es "solo carreteras".
 *
 * @param {Camera[]} cameras
 * @returns {Camera[]}
 */
export function sortCamerasForWall(cameras) {
    return [...cameras].sort((a, b) => {
        const aOrder = WALL_TYPE_ORDER[a.type] ?? 7;
        const bOrder = WALL_TYPE_ORDER[b.type] ?? 7;
        if (aOrder !== bOrder) return aOrder - bOrder;

        // Dentro de cada tipo, comunidad → provincia → municipio → nombre, en
        // orden A-Z. Así "Todas las cámaras" no queda en el orden arbitrario en
        // que llegaron los feeds. La prioridad solo decide qué cámaras entran
        // en la vista inicial, no dónde se colocan en el muro.
        for (const field of ['region', 'province', 'municipality']) {
            const aValue = normalizeText(/** @type {any} */ (a.location)?.[field] ?? '');
            const bValue = normalizeText(/** @type {any} */ (b.location)?.[field] ?? '');
            const comparison = aValue.localeCompare(bValue, 'es');
            if (comparison !== 0) return comparison;
        }
        const byName = normalizeText(a.name).localeCompare(normalizeText(b.name), 'es');
        if (byName !== 0) return byName;
        return 0;
    });
}

/**
 * Cuenta cámaras por ámbito para el selector de región, sin duplicar la lógica
 * de filtrado en la UI.
 *
 * @param {Camera[]} cameras
 * @param {Array<Region & { depth?: number }>} scopes
 * @param {Map<string, Region>} index
 * @returns {Map<string, number>}
 */
export function countCamerasByScope(cameras, scopes, index) {
    /** @type {Map<string, number>} */
    const counts = new Map();
    for (const scope of scopes) counts.set(scope.id, 0);

    // Una sola pasada: cada cámara suma en todos los nodos de su ruta. Antes
    // se filtraban las 2.352 cámaras por cada uno de los 132 ámbitos (~114 ms
    // por llamada); así baja a ~2 ms.
    /** @type {Map<string, string[]>} */
    const pathCache = new Map();
    for (const camera of cameras) {
        let path = pathCache.get(camera.regionId);
        if (!path) {
            path = regionPathIds(camera.regionId, index);
            pathCache.set(camera.regionId, path);
        }
        for (const id of path) {
            const current = counts.get(id);
            if (current !== undefined) counts.set(id, current + 1);
        }
    }
    return counts;
}
