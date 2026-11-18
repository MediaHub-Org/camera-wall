import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';

import {
    LOCATION_STORAGE_KEY,
    readCachedLocation,
    saveCachedLocation,
    timezoneFallback,
} from '../js/geolocation.js';

const originalLocalStorage = globalThis.localStorage;

afterEach(() => {
    if (originalLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalLocalStorage;
});

/** localStorage mínimo en memoria, suficiente para estas funciones. */
function memoryStorage(initial = {}) {
    const values = new Map(Object.entries(initial));
    return {
        getItem: (key) => (values.has(key) ? values.get(key) : null),
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: (key) => values.delete(key),
    };
}

test('la zona horaria canaria cae en Santa Cruz de Tenerife', () => {
    const location = timezoneFallback('Atlantic/Canary');
    assert.equal(location.source, 'timezone');
    assert.equal(location.label, 'Santa Cruz de Tenerife');
    assert.equal(location.countryCode, 'ES');
    assert.ok(Math.abs(location.lat - 28.46) < 0.01);
});

test('Ceuta y Madrid tienen su propio respaldo', () => {
    assert.equal(timezoneFallback('Africa/Ceuta').label, 'Ceuta');
    assert.equal(timezoneFallback('Europe/Madrid').label, 'Madrid');
});

test('una zona sin respaldo no inventa país', () => {
    assert.deepEqual(timezoneFallback('America/New_York'), {
        countryCode: null,
        source: 'none',
    });
});

test('readCachedLocation devuelve null sin nada guardado', () => {
    globalThis.localStorage = memoryStorage();
    assert.equal(readCachedLocation(), null);
});

test('saveCachedLocation guarda la ubicación con su instante', () => {
    const storage = memoryStorage();
    globalThis.localStorage = storage;

    saveCachedLocation({ countryCode: 'ES', lat: 28.4, lng: -16.2, source: 'gps' });
    const stored = JSON.parse(storage.getItem(LOCATION_STORAGE_KEY));

    assert.equal(stored.countryCode, 'ES');
    assert.equal(stored.lat, 28.4);
    assert.equal(typeof stored.at, 'number');
    assert.equal(readCachedLocation().source, 'gps');
});

test('readCachedLocation tolera JSON corrupto y almacenamiento bloqueado', () => {
    globalThis.localStorage = memoryStorage({ [LOCATION_STORAGE_KEY]: '{roto' });
    assert.equal(readCachedLocation(), null);

    globalThis.localStorage = {
        getItem() {
            throw new Error('bloqueado');
        },
    };
    assert.equal(readCachedLocation(), null);
});
