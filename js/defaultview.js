/**
 * Selección inicial del muro según la ubicación del visitante.
 *
 * Si está en España y hay coordenadas, elige el ámbito más cercano (isla,
 * provincia o comunidad) y las cámaras prioritarias/cercanas. Si está en un
 * país de la Fase 6 con cámaras (Andorra, Reino Unido o EE. UU.), abre el
 * ámbito más específico de ese país. En cualquier otro caso muestra una muestra
 * de las ciudades españolas más conocidas.
 *
 * @module camera-wall/defaultview
 */

import { isCameraInScope, regionPathIds } from './regions.js';

/** @type {Array<{ name: string, lat: number, lng: number }>} */
export const TYPICAL_CITIES = [
    { name: 'Madrid', lat: 40.4168, lng: -3.7038 },
    { name: 'Barcelona', lat: 41.3874, lng: 2.1686 },
    { name: 'Valencia', lat: 39.4699, lng: -0.3763 },
    { name: 'Sevilla', lat: 37.3891, lng: -5.9845 },
    { name: 'Zaragoza', lat: 41.6488, lng: -0.8891 },
    { name: 'Málaga', lat: 36.7213, lng: -4.4214 },
    { name: 'Bilbao', lat: 43.263, lng: -2.935 },
    { name: 'Murcia', lat: 37.9922, lng: -1.1307 },
    { name: 'Palma', lat: 39.5696, lng: 2.6502 },
    { name: 'Las Palmas de Gran Canaria', lat: 28.1235, lng: -15.4363 },
    { name: 'Santa Cruz de Tenerife', lat: 28.4636, lng: -16.2518 },
];

/**
 * @param {number} lat1
 * @param {number} lng1
 * @param {number} lat2
 * @param {number} lng2
 * @returns {number}
 */
function distanceSq(lat1, lng1, lat2, lng2) {
    const dLat = lat1 - lat2;
    const dLng = (lng1 - lng2) * Math.cos((lat1 * Math.PI) / 180);
    return dLat * dLat + dLng * dLng;
}

/**
 * @param {import('./regions.js').Camera} camera
 * @returns {boolean}
 */
function hasPosition(camera) {
    const lat = Number(camera.location?.lat);
    const lng = Number(camera.location?.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;
}

/**
 * Ámbito más específico que contiene una cámara: isla, provincia, comunidad,
 * país o global.
 *
 * @param {import('./regions.js').Camera} camera
 * @param {Map<string, import('./regions.js').Region>} regions
 * @returns {string}
 */
function scopeForCamera(camera, regions) {
    const path = regionPathIds(camera.regionId, regions);
    for (const level of ['island', 'province', 'region', 'country']) {
        const id = [...path].reverse().find((regionId) => regions.get(regionId)?.level === level);
        if (id) return id;
    }
    return 'global';
}

/**
 * Nodo de país cuyo `code` coincide con el código ISO del visitante.
 *
 * @param {string|undefined} code
 * @param {Map<string, import('./regions.js').Region>} regions
 * @returns {import('./regions.js').Region | null}
 */
function countryForCode(code, regions) {
    const wanted = String(code ?? '')
        .trim()
        .toUpperCase();
    if (!wanted) return null;
    for (const region of regions.values()) {
        if (
            region.level === 'country' &&
            String(region.code ?? '')
                .trim()
                .toUpperCase() === wanted
        ) {
            return region;
        }
    }
    return null;
}

/**
 * @param {import('./regions.js').Camera[]} cameras
 * @param {number} lat
 * @param {number} lng
 * @param {{ max: number, regions: Map<string, import('./regions.js').Region>, stopScopeId: string }} options
 * @returns {{ scopeId: string, ids: string[] }}
 */
function nearestSelection(cameras, lat, lng, { max, regions, stopScopeId }) {
    let nearest = cameras[0];
    let nearestDistance = Infinity;
    for (const camera of cameras) {
        const distance = distanceSq(
            lat,
            lng,
            Number(camera.location.lat),
            Number(camera.location.lng),
        );
        if (distance < nearestDistance) {
            nearestDistance = distance;
            nearest = camera;
        }
    }

    let scopeId = scopeForCamera(nearest, regions);
    let scoped = cameras.filter((camera) => isCameraInScope(camera, scopeId, regions));
    // Si el ámbito más cercano tiene muy pocas cámaras, se sube al siguiente
    // nivel para que el muro no arranque casi vacío. Nunca se sale del país
    // del visitante ni se cae en España.
    while (
        scoped.length < 8 &&
        scopeId !== stopScopeId &&
        scopeId !== 'es' &&
        scopeId !== 'global'
    ) {
        const parent = regions.get(scopeId)?.parent;
        if (!parent) break;
        scopeId = parent;
        scoped = cameras.filter((camera) => isCameraInScope(camera, scopeId, regions));
    }

    const selected = [...scoped]
        .sort((a, b) => {
            const priority = Number(Boolean(b.priority)) - Number(Boolean(a.priority));
            if (priority !== 0) return priority;
            return (
                distanceSq(lat, lng, Number(a.location.lat), Number(a.location.lng)) -
                distanceSq(lat, lng, Number(b.location.lat), Number(b.location.lng))
            );
        })
        .slice(0, max);

    return { scopeId, ids: selected.map((camera) => camera.id) };
}

/**
 * @param {import('./regions.js').Camera[]} cameras
 * @param {{ countryCode?: string, lat?: number, lng?: number } | null} location
 * @param {{ max?: number, regions: Map<string, import('./regions.js').Region> }} options
 * @returns {{ scopeId: string, ids: string[] }}
 */
export function chooseDefaultView(cameras, location, { max = 36, regions }) {
    const positioned = cameras.filter(hasPosition);
    if (positioned.length === 0) {
        return { scopeId: 'es', ids: cameras.slice(0, max).map((camera) => camera.id) };
    }

    const lat = Number(location?.lat);
    const lng = Number(location?.lng);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
    // Si hay coordenadas mandan ellas: un GPS con país mal etiquetado no debe
    // abrir España cuando el visitante está en el extranjero.
    const inSpain = hasCoords
        ? lat > 27 && lat < 44 && lng > -18.5 && lng < 4.5
        : location?.countryCode === 'ES';

    if (hasCoords) {
        if (inSpain) {
            return nearestSelection(positioned, lat, lng, {
                max,
                regions,
                stopScopeId: 'es',
            });
        }

        // Fase 6 básica: si el país del visitante tiene cámaras, se abre su
        // ámbito más cercano en vez de las ciudades españolas de ejemplo.
        const country = countryForCode(location?.countryCode, regions);
        // España ya se ha descartado por coordenadas; no se vuelve a ella solo
        // porque el GPS traiga un código de país equivocado.
        if (country && country.id !== 'es') {
            const countryCameras = positioned.filter((camera) =>
                isCameraInScope(camera, country.id, regions),
            );
            if (countryCameras.length > 0) {
                return nearestSelection(countryCameras, lat, lng, {
                    max,
                    regions,
                    stopScopeId: country.id,
                });
            }
        }
    }

    // Fuera de España (sin cámaras propias) o sin coordenadas: muestra una
    // muestra de ciudades conocidas, con las cámaras más cercanas a cada centro.
    const ids = new Set();
    for (const city of TYPICAL_CITIES) {
        const near = positioned
            .filter(
                (camera) =>
                    distanceSq(
                        city.lat,
                        city.lng,
                        Number(camera.location.lat),
                        Number(camera.location.lng),
                    ) <
                    45 * 45,
            )
            .sort(
                (a, b) =>
                    distanceSq(city.lat, city.lng, Number(a.location.lat), Number(a.location.lng)) -
                    distanceSq(city.lat, city.lng, Number(b.location.lat), Number(b.location.lng)),
            )
            .slice(0, 4);
        for (const camera of near) ids.add(camera.id);
    }

    if (ids.size === 0) {
        return {
            scopeId: 'es',
            ids: positioned
                .filter((camera) => camera.priority)
                .slice(0, max)
                .map((camera) => camera.id),
        };
    }

    return { scopeId: 'es', ids: [...ids].slice(0, max) };
}
