/**
 * Integración con la API pública de webcams de Windy.com.
 *
 * La clave se guarda solo en `localStorage`; este módulo no la escribe en el
 * DOM ni en el catálogo. Las URLs de imagen de Windy caducan, así que se usa el
 * reproductor embebible (`player.*.embed` / `urls.player`), no el JPEG directo.
 *
 * @module camera-wall/windy
 */

import { normalizeText } from './regions.js';

export const WINDY_STORAGE_KEY = 'camera-wall:windy-key';
export const WINDY_BBOX = '27.5,-18.3,29.5,-13.3';
const WINDY_API = 'https://api.windy.com/webcams/api/v3/webcams';

/**
 * @param {{ bbox?: string, limit?: number, offset?: number, lang?: string, include?: string }} [options]
 * @returns {string}
 */
export function buildWindyUrl({
    bbox = WINDY_BBOX,
    limit = 50,
    offset = 0,
    lang = 'es',
    include = 'categories,images,location,player,urls',
} = {}) {
    const params = new URLSearchParams({
        bbox,
        limit: String(limit),
        offset: String(offset),
        include,
        lang,
    });
    return `${WINDY_API}?${params.toString()}`;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function firstUrl(value) {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object') {
        const record = /** @type {Record<string, unknown>} */ (value);
        for (const key of ['embed', 'player', 'link', 'url']) {
            if (typeof record[key] === 'string') return record[key];
        }
    }
    return '';
}

/**
 * @param {any} raw
 * @returns {string}
 */
function playerUrl(raw) {
    return (
        firstUrl(raw?.urls?.player) ||
        firstUrl(raw?.player?.day?.embed) ||
        firstUrl(raw?.player?.live?.embed) ||
        firstUrl(raw?.player?.day) ||
        firstUrl(raw?.player?.live) ||
        ''
    );
}

/**
 * @param {any} raw
 * @returns {string}
 */
function detailUrl(raw) {
    return (
        firstUrl(raw?.urls?.detail) ||
        firstUrl(raw?.urls?.current?.desktop) ||
        (raw?.webcamId ? `https://www.windy.com/webcams/${raw.webcamId}` : 'https://www.windy.com/')
    );
}

/**
 * @param {any} raw
 * @returns {string}
 */
function categoryText(raw) {
    const categories = Array.isArray(raw?.categories) ? raw.categories : [];
    return categories
        .map((/** @type {any} */ category) => {
            const item = /** @type {any} */ (category);
            if (typeof item === 'string') return item;
            return `${item?.id ?? ''} ${item?.name ?? ''}`;
        })
        .join(' ')
        .toLowerCase();
}

/**
 * @param {any} raw
 * @returns {string}
 */
export function windyType(raw) {
    const text = categoryText(raw);
    if (/airport|aeropuerto/.test(text)) return 'airport';
    if (/traffic|road|carretera|trafico/.test(text)) return 'traffic';
    if (/sport|surf|deporte/.test(text)) return 'sport';
    if (/port|marina|harbor|puerto/.test(text)) return 'port';
    if (/beach|playa/.test(text)) return 'beach';
    if (/city|town|ciudad/.test(text)) return 'city';
    if (/landscape|nature|mountain|volcano|paisaje|monta/.test(text)) return 'nature';
    return 'panoramic';
}

const LEVEL_RANK = {
    municipality: 5,
    island: 4,
    province: 3,
    region: 2,
    country: 1,
    global: 0,
};

const ISLAND_BOXES = [
    { id: 'es-cn-gc-lagraciosa', minLat: 29.2, maxLat: 29.3, minLng: -13.56, maxLng: -13.44 },
    { id: 'es-cn-gc-lanzarote', minLat: 28.8, maxLat: 29.3, minLng: -13.95, maxLng: -13.4 },
    { id: 'es-cn-gc-fuerteventura', minLat: 28.0, maxLat: 28.8, minLng: -14.6, maxLng: -13.7 },
    { id: 'es-cn-gc-grancanaria', minLat: 27.6, maxLat: 28.25, minLng: -15.95, maxLng: -15.3 },
    { id: 'es-cn-tf-tenerife', minLat: 27.9, maxLat: 28.6, minLng: -16.95, maxLng: -16.05 },
    { id: 'es-cn-tf-lapalma', minLat: 28.4, maxLat: 28.9, minLng: -18.05, maxLng: -17.7 },
    { id: 'es-cn-tf-lagomera', minLat: 27.95, maxLat: 28.25, minLng: -17.35, maxLng: -17.05 },
    { id: 'es-cn-tf-elhierro', minLat: 27.6, maxLat: 27.9, minLng: -18.2, maxLng: -17.85 },
];

/**
 * @param {Array<{ id: string, name: string, shortName?: string, level: string, parent: string|null }>} regions
 * @returns {{ byName: Map<string, any>, byId: Map<string, any> }}
 */
function regionLookup(regions) {
    const byName = new Map();
    const byId = new Map();
    for (const region of regions) {
        byId.set(region.id, region);
        for (const name of [region.name, region.shortName]) {
            const key = normalizeText(name);
            if (!key) continue;
            const current = byName.get(key);
            const ranks = /** @type {Record<string, number>} */ (LEVEL_RANK);
            if (!current || (ranks[region.level] ?? 0) > (ranks[current.level] ?? 0)) {
                byName.set(key, region);
            }
        }
    }
    return { byName, byId };
}

/**
 * @param {string} id
 * @param {Map<string, any>} byId
 * @param {string} level
 * @returns {any|null}
 */
function ancestorAtLevel(id, byId, level) {
    let current = byId.get(id);
    let guard = 0;
    while (current && guard < 16) {
        if (current.level === level) return current;
        current = current.parent ? byId.get(current.parent) : null;
        guard += 1;
    }
    return null;
}

/**
 * @param {any} location
 * @param {Map<string, any>} byName
 * @param {Map<string, any>} byId
 * @returns {any|null}
 */
function matchRegion(location, byName, byId) {
    const cityKey = normalizeText(location?.city);
    if (cityKey) {
        const cityRegion = byName.get(cityKey);
        if (cityRegion) return cityRegion;
    }

    const lat = Number(location?.latitude);
    const lng = Number(location?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
        for (const box of ISLAND_BOXES) {
            if (
                lat >= box.minLat &&
                lat <= box.maxLat &&
                lng >= box.minLng &&
                lng <= box.maxLng &&
                byId.has(box.id)
            ) {
                return byId.get(box.id);
            }
        }
    }

    const regionKey = normalizeText(location?.region);
    if (regionKey) {
        const region = byName.get(regionKey);
        if (region) return region;
    }
    return null;
}

/**
 * @param {any} raw
 * @param {Array<any>} regions
 * @returns {import('./regions.js').Camera|null}
 */
export function normalizeWindyWebcam(raw, regions) {
    if (!raw || raw.status === 'inactive') return null;
    const player = playerUrl(raw);
    if (!player) return null;

    const webcamId = raw.webcamId ?? raw.id;
    if (webcamId === undefined || webcamId === null) return null;

    const { byName, byId } = regionLookup(regions);
    const region = matchRegion(raw.location, byName, byId) ?? byId.get('es-cn');
    if (!region) return null;

    const island = ancestorAtLevel(region.id, byId, 'island');
    const province = ancestorAtLevel(region.id, byId, 'province');
    const islandName = island?.name?.replace(/^Isla de /, '') || island?.shortName || 'Canarias';
    const provinceName =
        province?.name?.replace(/^Provincia de /, '') || province?.shortName || 'Canarias';
    const city = String(raw.location?.city ?? '').trim();
    const title = String(raw.title ?? raw.name ?? `Webcam ${webcamId}`).trim();
    const zone =
        region.level === 'municipality'
            ? region.shortName || region.name
            : island?.shortName || islandName;
    const name =
        city && !normalizeText(title).includes(normalizeText(city)) ? `${title} · ${city}` : title;

    return {
        id: `windy-${webcamId}`,
        name,
        shortName: title,
        zone,
        corridor: zone,
        type: windyType(raw),
        category: categoryText(raw) || 'windy',
        regionId: region.id,
        location: {
            municipality: city || zone,
            island: islandName,
            province: provinceName,
            region: 'Canarias',
            country: 'ES',
            lat: Number(raw.location?.latitude) || 0,
            lng: Number(raw.location?.longitude) || 0,
            precision: 'approximate',
        },
        signals: {
            snapshot_url: [],
            m3u8_url: [],
            iframe_url: [player],
            yt_id: '',
            yt_embed: '',
            twitch_id: '',
        },
        preferredSignal: 'iframe_url',
        refreshMs: 0,
        priority: false,
        status: 'active',
        source: {
            name: 'Windy.com',
            url: detailUrl(raw),
        },
    };
}

/**
 * Descarga las webcams activas de Canarias. La API devuelve el reproductor
 * embebible, que no caduca como las URLs de imagen.
 *
 * @param {{
 *   key: string,
 *   regions: Array<any>,
 *   fetchImpl?: typeof fetch,
 *   bbox?: string,
 *   limit?: number,
 *   lang?: string
 * }} options
 * @returns {Promise<import('./regions.js').Camera[]>}
 */
export async function fetchWindyCameras({
    key,
    regions,
    fetchImpl = fetch,
    bbox = WINDY_BBOX,
    limit = 50,
    lang = 'es',
}) {
    if (!key) throw new Error('Falta la clave de Windy');

    /** @param {string} include @param {number} offset */
    const request = async (include, offset) => {
        let response;
        try {
            response = await fetchImpl(buildWindyUrl({ bbox, limit, offset, lang, include }), {
                headers: { 'x-windy-api-key': key },
                cache: 'no-store',
            });
        } catch {
            throw new Error(
                'no se pudo contactar con api.windy.com; comprueba la clave y la conexión',
            );
        }
        if (response.status === 400 && include.includes('player')) return null;
        if (!response.ok) {
            const reason =
                response.status === 401 || response.status === 403
                    ? 'clave no válida o sin permiso'
                    : `HTTP ${response.status}`;
            throw new Error(reason);
        }
        return response.json();
    };

    let include = 'categories,images,location,player,urls';
    let data = await request(include, 0);
    if (!data) {
        include = 'categories,images,location,urls';
        data = await request(include, 0);
    }

    /** @param {any} value */
    const pageOf = (value) => (Array.isArray(value) ? value : (value?.webcams ?? []));
    const collected = pageOf(data);
    let page = collected;
    let offset = page.length;

    // La API pagina de 50 en 50; Canarias puede superar esa cifra. Se piden
    // páginas hasta que una venga incompleta, con un tope defensivo.
    while (page.length >= limit && offset < 250) {
        const next = await request(include, offset);
        const list = pageOf(next);
        if (list.length === 0) break;
        collected.push(...list);
        offset += list.length;
        page = list;
    }

    return collected
        .map((/** @type {any} */ webcam) => normalizeWindyWebcam(webcam, regions))
        .filter((/** @type {any} */ camera) => camera !== null);
}
