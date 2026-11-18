/**
 * Carga, validación y normalización del catálogo de cámaras.
 *
 * Reutiliza `pickEmbedFallback` del núcleo de tv-multiview: la política de
 * respaldo (YouTube → iframe → Twitch) es la misma que ya usa el reproductor
 * de canales. El resto del catálogo es independiente del JSON de TV.
 *
 * @module camera-wall/catalogue
 */

import { pickEmbedFallback } from './vendor/helperStreamFallback.js';
import { applyIngestGate, indexRegions, listScopes, regionPathIds } from './regions.js';

const FETCH_TIMEOUT_MS = 15000;
const FETCH_ATTEMPTS = 2;
const FETCH_RETRY_DELAY_MS = 600;
const VALID_LEVELS = new Set([
    'global',
    'country',
    'region',
    'province',
    'island',
    'municipality',
    'district',
]);

/**
 * @typedef {import('./regions.js').Camera} Camera
 * @typedef {import('./regions.js').Region} Region
 */

/**
 * @typedef {Object} SecurityConfig
 * @property {number} phase
 * @property {string} phaseLabel
 * @property {string} phaseDescription
 * @property {string|null} ingestScope
 * @property {string} defaultScope
 * @property {number} defaultRefreshMs
 * @property {number[]} refreshOptionsMs
 * @property {number} maxConcurrentLoads
 * @property {number} maxColumns
 * @property {number} minTileWidth
 * @property {number} [maxTileWidth]
 * @property {number} gridGapPx
 * @property {string} storageKey
 */

/**
 * @typedef {Object} Catalogue
 * @property {SecurityConfig} config
 * @property {Map<string, Region>} regions
 * @property {Region[]} regionList
 * @property {Array<Region & { depth: number }>} scopes
 * @property {Camera[]} cameras
 * @property {Array<{ camera: Camera, reason: string }>} dropped
 * @property {{ name?: string, url?: string, attribution?: string }} source
 */

/**
 * @param {string} url
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<any>}
 */
async function loadJson(url, fetchImpl = fetch) {
    /** @type {unknown} */
    let lastError = null;

    // Algunos bloqueadores (AdGuard/uBlock) abortan la primera petición a
    // localhost o la retienen; un segundo intento corto evita el falso fatal.
    for (let attempt = 0; attempt < FETCH_ATTEMPTS; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        try {
            const response = await fetchImpl(url, {
                signal: controller.signal,
                cache: 'no-cache',
                headers: { accept: 'application/json' },
            });
            if (!response.ok) throw new Error(`HTTP ${response.status} al cargar ${url}`);
            return await response.json();
        } catch (error) {
            lastError = error;
            if (attempt < FETCH_ATTEMPTS - 1) {
                await new Promise((resolve) => setTimeout(resolve, FETCH_RETRY_DELAY_MS));
            }
        } finally {
            clearTimeout(timer);
        }
    }

    throw lastError instanceof Error ? lastError : new Error(`No se pudo cargar ${url}`);
}

/**
 * @param {string|undefined} value
 * @returns {boolean}
 */
const ALLOWED_HTTP_HOSTS = new Set(['mct.gencat.cat']);

/**
 * @param {string|undefined} value
 * @returns {boolean}
 */
function isHttpsUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    try {
        const url = new URL(value);
        // La SCT de Cataluña solo publica sus fotogramas por HTTP; se permite
        // ese host concreto porque la app se sirve en local por HTTP.
        return (
            url.protocol === 'https:' ||
            (url.protocol === 'http:' && ALLOWED_HTTP_HOSTS.has(url.host))
        );
    } catch {
        return false;
    }
}

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function toStringArray(value) {
    if (!Array.isArray(value)) return [];
    return value
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => item.trim());
}

/**
 * @param {any} raw
 * @returns {Camera}
 */
function normalizeCamera(raw) {
    const location = raw?.location && typeof raw.location === 'object' ? raw.location : {};
    const signals = raw?.signals && typeof raw.signals === 'object' ? raw.signals : {};
    return {
        ...raw,
        id: String(raw?.id ?? ''),
        name: String(raw?.name ?? ''),
        shortName: String(raw?.shortName ?? raw?.name ?? ''),
        zone: String(raw?.zone ?? raw?.corridor ?? 'General'),
        corridor: String(raw?.corridor ?? raw?.zone ?? 'General'),
        type: String(raw?.type ?? raw?.category ?? 'camera'),
        category: String(raw?.category ?? 'camera'),
        refreshMs: Number(raw?.refreshMs) >= 0 ? Number(raw.refreshMs) : 0,
        regionId: String(raw?.regionId ?? ''),
        location: {
            municipality: String(location.municipality ?? ''),
            island: String(location.island ?? ''),
            province: String(location.province ?? ''),
            region: String(location.region ?? ''),
            country: String(location.country ?? ''),
            lat: Number(location.lat),
            lng: Number(location.lng),
            precision: location.precision === 'exact' ? 'exact' : 'approximate',
        },
        signals: {
            ...signals,
            snapshot_url: toStringArray(signals.snapshot_url),
            m3u8_url: toStringArray(signals.m3u8_url),
            iframe_url: toStringArray(signals.iframe_url),
            yt_id: typeof signals.yt_id === 'string' ? signals.yt_id.trim() : '',
            yt_embed: typeof signals.yt_embed === 'string' ? signals.yt_embed.trim() : '',
            twitch_id: typeof signals.twitch_id === 'string' ? signals.twitch_id.trim() : '',
        },
        preferredSignal: typeof raw?.preferredSignal === 'string' ? raw.preferredSignal : '',
        priority: Boolean(raw?.priority),
        status: typeof raw?.status === 'string' ? raw.status : 'active',
        source: raw?.source && typeof raw.source === 'object' ? raw.source : {},
    };
}

/**
 * Validación de datos. Devuelve una lista de errores legibles; vacía = OK.
 * No descarta cámaras fuera del ámbito: eso lo hace `applyIngestGate`, porque
 * tenerlas en el JSON es precisamente lo que permite ampliar de fase sin tocar la vista.
 *
 * @param {{ config: any, regions: any, cameras: any }} data
 * @returns {string[]}
 */
export function validateCatalogue(data) {
    /** @type {string[]} */
    const errors = [];
    const config = data?.config;
    const regions = data?.regions?.regions;
    const cameras = data?.cameras?.cameras;

    if (!config || typeof config !== 'object') {
        errors.push('config.json: falta el objeto de configuración');
    } else {
        if (!Number.isInteger(config.phase) || config.phase < 1) {
            errors.push('config.json: phase debe ser un entero >= 1');
        }
        if (typeof config.ingestScope !== 'string' || !config.ingestScope) {
            errors.push('config.json: ingestScope debe ser un id de región');
        }
        if (!Number.isFinite(config.defaultRefreshMs) || config.defaultRefreshMs < 1000) {
            errors.push('config.json: defaultRefreshMs debe ser >= 1000');
        }
        if (!Number.isInteger(config.maxConcurrentLoads) || config.maxConcurrentLoads < 1) {
            errors.push('config.json: maxConcurrentLoads debe ser >= 1');
        }
        if (!Number.isInteger(config.maxColumns) || config.maxColumns < 1) {
            errors.push('config.json: maxColumns debe ser >= 1');
        }
        if (typeof config.storageKey !== 'string' || !config.storageKey) {
            errors.push('config.json: storageKey debe ser una cadena no vacía');
        }
    }

    if (!Array.isArray(regions) || regions.length === 0) {
        errors.push('regions.json: no hay regiones');
        return errors;
    }

    /** @type {Map<string, Region>} */
    let index;
    try {
        index = indexRegions(regions);
    } catch (error) {
        errors.push(`regions.json: ${error instanceof Error ? error.message : String(error)}`);
        return errors;
    }

    for (const region of regions) {
        if (!VALID_LEVELS.has(region.level)) {
            errors.push(`regions.json: nivel desconocido en ${region.id}: ${region.level}`);
        }
        if (region.parent && !index.has(region.parent)) {
            errors.push(
                `regions.json: ${region.id} apunta a un padre inexistente (${region.parent})`,
            );
        }
        if (regionPathIds(region.id, index).length === 0) {
            errors.push(`regions.json: ciclo o jerarquía rota en ${region.id}`);
        }
    }

    if (config?.ingestScope && !index.has(config.ingestScope)) {
        errors.push(`config.json: ingestScope no existe en regions.json (${config.ingestScope})`);
    }
    if (config?.defaultScope && !index.has(config.defaultScope)) {
        errors.push(`config.json: defaultScope no existe en regions.json (${config.defaultScope})`);
    }

    if (!Array.isArray(cameras) || cameras.length === 0) {
        errors.push('cameras.json: no hay cámaras');
        return errors;
    }

    const ids = new Set();
    const urls = new Set();

    for (const raw of cameras) {
        const camera = normalizeCamera(raw);
        const label = camera.id || '(sin id)';

        if (!camera.id) errors.push(`cameras.json: cámara sin id (${camera.name || 'sin nombre'})`);
        if (ids.has(camera.id)) errors.push(`cameras.json: id duplicado (${camera.id})`);
        ids.add(camera.id);
        if (!camera.name) errors.push(`cameras.json: ${label} sin name`);
        if (!camera.zone) errors.push(`cameras.json: ${label} sin zona`);
        if (!camera.type) errors.push(`cameras.json: ${label} sin tipo`);
        if (!camera.regionId) {
            errors.push(`cameras.json: ${label} sin regionId`);
        } else if (!index.has(camera.regionId)) {
            errors.push(
                `cameras.json: ${label} apunta a una región inexistente (${camera.regionId})`,
            );
        }
        if (!Number.isFinite(camera.location.lat) || !Number.isFinite(camera.location.lng)) {
            errors.push(`cameras.json: ${label} sin coordenadas válidas`);
        }
        if (!camera.location.municipality) {
            errors.push(`cameras.json: ${label} sin municipio`);
        }

        const signalValues = [
            ...camera.signals.snapshot_url,
            ...camera.signals.m3u8_url,
            ...camera.signals.iframe_url,
            camera.signals.yt_id,
            camera.signals.yt_embed,
            camera.signals.twitch_id,
        ].filter(Boolean);
        if (signalValues.length === 0) {
            errors.push(`cameras.json: ${label} no tiene ninguna señal`);
        }
        for (const url of [
            ...camera.signals.snapshot_url,
            ...camera.signals.m3u8_url,
            ...camera.signals.iframe_url,
        ]) {
            if (!isHttpsUrl(url)) {
                errors.push(`cameras.json: ${label} tiene una URL no https (${url})`);
            }
            if (urls.has(url)) errors.push(`cameras.json: URL repetida (${url})`);
            urls.add(url);
        }
        if (camera.source?.url && !isHttpsUrl(camera.source.url)) {
            errors.push(`cameras.json: ${label} source.url no es https`);
        }
    }

    return errors;
}

/**
 * Construye el catálogo ya validado, normalizado y filtrado por la puerta de
 * ingesta de la fase actual.
 *
 * @param {{ config: SecurityConfig, regions: { regions: Region[] }, cameras: { cameras: any[], source?: any } }} data
 * @returns {Catalogue}
 */
export function buildCatalogue(data) {
    const errors = validateCatalogue(data);
    if (errors.length > 0) {
        throw new Error(`Catálogo inválido:\n- ${errors.join('\n- ')}`);
    }

    const refreshOptionsMs = (
        Array.isArray(data.config.refreshOptionsMs)
            ? data.config.refreshOptionsMs.filter((ms) => Number.isFinite(ms) && ms >= 1000)
            : [5000, 10000, 15000, 30000, 60000]
    )
        .slice()
        .sort((a, b) => a - b);
    if (!refreshOptionsMs.includes(data.config.defaultRefreshMs)) {
        refreshOptionsMs.push(data.config.defaultRefreshMs);
        refreshOptionsMs.sort((a, b) => a - b);
    }

    const config = {
        ...data.config,
        phaseLabel: data.config.phaseLabel || `Fase ${data.config.phase}`,
        phaseDescription: data.config.phaseDescription || '',
        refreshOptionsMs,
    };
    const regionList = data.regions.regions;
    const regions = indexRegions(regionList);
    const scopes = listScopes(regions);
    const normalized = data.cameras.cameras.map(normalizeCamera);
    const gate = applyIngestGate(normalized, config, regions);

    return {
        config,
        regions,
        regionList,
        scopes,
        cameras: gate.cameras,
        dropped: gate.dropped,
        source: data.cameras.source ?? {},
    };
}

/**
 * Carga los tres JSON del módulo y devuelve el catálogo listo para pintar.
 *
 * @param {{ baseUrl?: string, fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<Catalogue>}
 */
export async function loadCatalogue({ baseUrl = './data/', fetchImpl = fetch } = {}) {
    const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const [config, regions, cameras] = await Promise.all([
        loadJson(`${base}config.json`, fetchImpl),
        loadJson(`${base}regions.json`, fetchImpl),
        loadJson(`${base}cameras.json`, fetchImpl),
    ]);
    return buildCatalogue({ config, regions, cameras });
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function firstHttpUrl(value) {
    return toStringArray(value).find((url) => isHttpsUrl(url)) ?? '';
}

/**
 * Elige la señal que debe pintar el tile. Mantiene el orden del núcleo:
 * primero la preferida, luego snapshot/HLS/iframe, y por último el respaldo
 * embebible de `pickEmbedFallback` (YouTube → iframe → Twitch).
 *
 * @param {Camera} camera
 * @param {{ hostname?: string, origin?: string }} [options]
 * @returns {{ kind: 'snapshot'|'hls'|'iframe'|'youtube'|'twitch', src: string, signalKey: string } | null}
 */
export function pickSignal(
    camera,
    {
        hostname = globalThis.location?.hostname ?? 'localhost',
        origin = globalThis.location?.origin ?? '',
    } = {},
) {
    const signals = camera?.signals ?? {};
    const preferred = camera?.preferredSignal;
    const originQuery = origin ? `&origin=${encodeURIComponent(origin)}` : '';

    /**
     * @param {string} key
     * @returns {{ kind: 'snapshot'|'hls'|'iframe'|'youtube'|'twitch', src: string, signalKey: string } | null}
     */
    const byKey = (key) => {
        if (key === 'snapshot_url') {
            const src = firstHttpUrl(signals.snapshot_url);
            return src ? { kind: 'snapshot', src, signalKey: key } : null;
        }
        if (key === 'm3u8_url') {
            const src = firstHttpUrl(signals.m3u8_url);
            return src ? { kind: 'hls', src, signalKey: key } : null;
        }
        if (key === 'iframe_url') {
            const src = firstHttpUrl(signals.iframe_url);
            return src ? { kind: 'iframe', src, signalKey: key } : null;
        }
        if (key === 'yt_id' && signals.yt_id) {
            return {
                kind: 'youtube',
                signalKey: key,
                src: `https://www.youtube-nocookie.com/embed/live_stream?channel=${encodeURIComponent(
                    signals.yt_id,
                )}&autoplay=1&mute=1&playsinline=1&rel=0${originQuery}`,
            };
        }
        if (key === 'yt_embed' && signals.yt_embed) {
            return {
                kind: 'youtube',
                signalKey: key,
                src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                    signals.yt_embed,
                )}?autoplay=1&mute=1&playsinline=1&rel=0${originQuery}`,
            };
        }
        if (key === 'twitch_id' && signals.twitch_id) {
            return {
                kind: 'twitch',
                signalKey: key,
                src: `https://player.twitch.tv/?channel=${encodeURIComponent(
                    signals.twitch_id,
                )}&parent=${encodeURIComponent(hostname)}&autoplay=true&muted=true`,
            };
        }
        return null;
    };

    if (preferred) {
        const chosen = byKey(preferred);
        if (chosen) return chosen;
    }

    for (const key of ['snapshot_url', 'm3u8_url', 'iframe_url']) {
        const chosen = byKey(key);
        if (chosen) return chosen;
    }

    const fallback = pickEmbedFallback(signals);
    if (fallback) return byKey(fallback);

    // `pickEmbedFallback` (núcleo de TV) no mira `yt_embed`; el catálogo de
    // cámaras sí lo admite como única señal.
    return byKey('yt_embed');
}

/**
 * @param {string} kind
 * @returns {string}
 */
export function signalKindLabel(kind) {
    /** @type {Record<string, string>} */
    const labels = {
        snapshot: 'FOTO',
        hls: 'HLS',
        iframe: 'WEB',
        youtube: 'YT',
        twitch: 'TWITCH',
    };
    return labels[kind] ?? kind.toUpperCase();
}

/** @type {Record<string, string>} */
export const CAMERA_TYPE_ICONS = {
    all: '▦',
    places: '📍',
    live: '▶',
    traffic: '🛣️',
    city: '🏙️',
    beach: '🏖️',
    port: '⚓',
    nature: '🏔️',
    sport: '🏄',
    panoramic: '🌄',
    airport: '✈️',
};

/** @type {Record<string, string>} */
export const CAMERA_TYPE_LABELS = {
    all: 'Todos',
    places: 'Solo lugares',
    traffic: 'Carreteras',
    city: 'Ciudades y plazas',
    beach: 'Playas',
    port: 'Puertos',
    nature: 'Montañas',
    sport: 'Deportes',
    panoramic: 'Panorámicas',
    airport: 'Aeropuertos',
};

/**
 * @param {string} type
 * @returns {string}
 */
export function cameraTypeLabel(type) {
    return CAMERA_TYPE_LABELS[type] ?? type;
}

/**
 * @param {string} type
 * @returns {string}
 */
export function cameraTypeIcon(type) {
    return CAMERA_TYPE_ICONS[type] ?? '▦';
}

export { isHttpsUrl };
