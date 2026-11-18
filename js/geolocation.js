/**
 * Localización del visitante: GPS (solo si ya hay permiso), IP y, como último
 * recurso, la zona horaria. No toca el DOM ni el estado del muro: devuelve una
 * ubicación y `main.js` decide qué vista abrir con ella.
 *
 * El resultado se cachea en localStorage `camera-wall:location` durante unas
 * horas para no pedir permiso ni golpear los proveedores de IP en cada carga.
 *
 * @module camera-wall/geolocation
 */

/**
 * @typedef {Object} Location
 * @property {string} [countryCode]
 * @property {number} [lat]
 * @property {number} [lng]
 * @property {number} [at]        instante en que se cacheó
 * @property {string} [source]    gps | ip | timezone | none
 * @property {string} [label]
 */

export const LOCATION_STORAGE_KEY = 'camera-wall:location';
export const LOCATION_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * @returns {Location | null}
 */
export function readCachedLocation() {
    try {
        const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        return parsed;
    } catch {
        return null;
    }
}

/** @param {Location} location */
export function saveCachedLocation(location) {
    try {
        localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify({ ...location, at: Date.now() }));
    } catch {
        /* almacenamiento bloqueado */
    }
}

/**
 * Pide las coordenadas solo si el permiso ya está concedido, salvo que
 * `allowPrompt` sea cierto (el botón "Cámaras cerca de mí" sí puede preguntar).
 *
 * @param {boolean} [allowPrompt]
 * @returns {Promise<Location | null>}
 */
export async function geolocationIfGranted(allowPrompt = false) {
    if (!navigator.geolocation) return null;
    if (!allowPrompt) {
        if (!navigator.permissions) return null;
        try {
            const status = await navigator.permissions.query({ name: 'geolocation' });
            if (status.state !== 'granted') return null;
        } catch {
            return null;
        }
    }
    return await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
            (position) =>
                resolve({
                    // Sin país fijo: las coordenadas mandan y la vista decide
                    // si están dentro de España por su caja geográfica.
                    lat: position.coords.latitude,
                    lng: position.coords.longitude,
                    source: 'gps',
                    label: 'tu ubicación',
                }),
            () => resolve(null),
            { timeout: 4000, maximumAge: 600000 },
        );
    });
}

/**
 * Último recurso cuando no hay GPS ni respuesta de los proveedores de IP.
 *
 * @param {string} timeZone
 * @returns {Location}
 */
export function timezoneFallback(timeZone) {
    if (timeZone === 'Atlantic/Canary') {
        return {
            countryCode: 'ES',
            lat: 28.4636,
            lng: -16.2518,
            source: 'timezone',
            label: 'Santa Cruz de Tenerife',
        };
    }
    if (timeZone === 'Africa/Ceuta') {
        return {
            countryCode: 'ES',
            lat: 35.8894,
            lng: -5.3213,
            source: 'timezone',
            label: 'Ceuta',
        };
    }
    if (timeZone === 'Europe/Madrid') {
        return {
            countryCode: 'ES',
            lat: 40.4168,
            lng: -3.7038,
            source: 'timezone',
            label: 'Madrid',
        };
    }
    return { countryCode: null, source: 'none' };
}

/**
 * @param {{ force?: boolean, allowPrompt?: boolean }} [options]
 * @returns {Promise<Location>}
 */
export async function detectUserLocation({ force = false, allowPrompt = false } = {}) {
    const cached = readCachedLocation();
    if (!force && cached && Date.now() - Number(cached.at || 0) < LOCATION_MAX_AGE_MS) {
        return cached;
    }

    const gps = await geolocationIfGranted(allowPrompt);
    if (gps) {
        saveCachedLocation(gps);
        return gps;
    }

    if (navigator.onLine) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 4000);
        try {
            const response = await fetch('https://ipinfo.io/json', {
                signal: controller.signal,
                cache: 'no-store',
            });
            if (response.ok) {
                const data = await response.json();
                const [lat, lng] = String(data?.loc ?? '')
                    .split(',')
                    .map(Number);
                if (data?.country && Number.isFinite(lat) && Number.isFinite(lng)) {
                    const location = {
                        countryCode: data.country,
                        lat,
                        lng,
                        source: 'ip',
                        label: data.city || data.region || '',
                    };
                    saveCachedLocation(location);
                    return location;
                }
            }
        } catch {
            /* sin IP o bloqueado */
        } finally {
            window.clearTimeout(timer);
        }

        const fallback = new AbortController();
        const fallbackTimer = window.setTimeout(() => fallback.abort(), 3000);
        try {
            const response = await fetch('https://ipwho.is/', {
                signal: fallback.signal,
                cache: 'no-store',
            });
            if (response.ok) {
                const data = await response.json();
                if (data?.success && data.latitude && data.longitude) {
                    const location = {
                        countryCode: data.country_code,
                        lat: Number(data.latitude),
                        lng: Number(data.longitude),
                        source: 'ip',
                        label: data.city || data.region || '',
                    };
                    saveCachedLocation(location);
                    return location;
                }
            }
        } catch {
            /* segundo proveedor bloqueado */
        } finally {
            window.clearTimeout(fallbackTimer);
        }
    }

    return timezoneFallback(Intl.DateTimeFormat().resolvedOptions().timeZone);
}
