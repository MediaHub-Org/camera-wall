import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    applyIngestGate,
    cameraSourceKey,
    countCamerasByScope,
    filterCameras,
    indexRegions,
    isCameraInScope,
    isLiveCamera,
    isRegionWithin,
    listScopes,
    normalizeText,
    regionPathIds,
    sortCamerasForWall,
} from '../js/regions.js';

const dataDir = new URL('../data/', import.meta.url);
const config = JSON.parse(readFileSync(new URL('config.json', dataDir), 'utf8'));
const regionsData = JSON.parse(readFileSync(new URL('regions.json', dataDir), 'utf8'));
const camerasData = JSON.parse(readFileSync(new URL('cameras.json', dataDir), 'utf8'));

const index = indexRegions(regionsData.regions);
const gated = applyIngestGate(camerasData.cameras, config, index).cameras;

test('la jerarquía resuelve la ruta completa hasta Santa Cruz de Tenerife', () => {
    assert.deepEqual(regionPathIds('es-cn-tf-sct', index), [
        'global',
        'es',
        'es-cn',
        'es-cn-tf',
        'es-cn-tf-tenerife',
        'es-cn-tf-sct',
    ]);
});

test('una región está dentro de sus ancestros y no de sus vecinos', () => {
    assert.equal(isRegionWithin('es-cn-tf-sct', 'es-cn', index), true);
    assert.equal(isRegionWithin('es-cn-tf-sct', 'global', index), true);
    assert.equal(isRegionWithin('es-cn-tf-sct', 'es-cn-tf-tenerife', index), true);
    assert.equal(isRegionWithin('es-cn-tf-ll', 'es-cn-tf-sct', index), false);
    assert.equal(isRegionWithin('es-cn-tf-sct', 'es-cn-tf-ll', index), false);
    assert.equal(isRegionWithin('no-existe', 'global', index), false);
});

test('el selector de ámbitos empieza en Global y respeta la profundidad', () => {
    const scopes = listScopes(index);
    assert.equal(scopes[0].id, 'global');
    assert.equal(scopes[0].depth, 0);
    const tenerife = scopes.find((scope) => scope.id === 'es-cn-tf-tenerife');
    assert.equal(tenerife?.depth, 4);
    assert.ok(scopes.some((scope) => scope.id === 'es-cn-gc-laspalmas'));
});

test('la puerta de ingesta respeta el ámbito configurado', () => {
    const outside = {
        ...camerasData.cameras[0],
        id: 'fake-global',
        name: 'Cámara de prueba fuera de España',
        regionId: 'global',
        location: { ...camerasData.cameras[0].location, island: 'Fuera' },
    };
    const spainOnly = applyIngestGate(
        [...camerasData.cameras, outside],
        { ...config, ingestScope: 'es' },
        index,
    );
    assert.equal(spainOnly.cameras.length, 2264);
    assert.equal(spainOnly.dropped.length, 89);
    const fake = spainOnly.dropped.find((entry) => entry.camera.id === 'fake-global');
    assert.ok(fake);
    assert.match(fake.reason, /fuera de es/);

    const global = applyIngestGate([...camerasData.cameras, outside], config, index);
    assert.equal(global.cameras.length, camerasData.cameras.length + 1);
    assert.equal(global.dropped.length, 0);
});

test('la Fase 6 mantiene España y añade la muestra internacional', () => {
    assert.equal(gated.length, 2352);
    const islands = new Set();
    const countries = new Map();
    for (const camera of gated) {
        assert.equal(
            isCameraInScope(camera, config.ingestScope, index),
            true,
            `${camera.id} debería estar dentro de ${config.ingestScope}`,
        );
        if (camera.location.country === 'ES') islands.add(camera.location.island);
        countries.set(camera.location.country, (countries.get(camera.location.country) ?? 0) + 1);
        assert.ok(camera.zone, `${camera.id} sin zona`);
        assert.ok(camera.type, `${camera.id} sin tipo`);
    }
    assert.equal(islands.size, 10);
    assert.equal(countries.get('ES'), 2264);
    assert.equal(countries.get('AD'), 24);
    assert.equal(countries.get('GB'), 40);
    assert.equal(countries.get('US'), 24);
});

test('el filtro por ámbito es inclusivo hacia los ancestros', () => {
    const allIds = gated.map((camera) => camera.id);
    const filters = { selectedIds: allIds };

    assert.equal(
        filterCameras(gated, { ...filters, scopeId: 'es-cn-tf-tenerife' }, index).length,
        158,
    );
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'es-cn-tf' }, index).length, 173);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'es-cn-gc' }, index).length, 44);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'es-cn' }, index).length, 217);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'es' }, index).length, 2264);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'global' }, index).length, 2352);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'ad' }, index).length, 24);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'gb' }, index).length, 40);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'gb-eng-london' }, index).length, 40);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'us' }, index).length, 24);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'us-ca' }, index).length, 24);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'es-cn-tf-sct' }, index).length, 47);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'es-cn-tf-adeje' }, index).length, 14);
    assert.equal(filterCameras(gated, { ...filters, scopeId: 'es-cn-tf-ll' }, index).length, 12);
    assert.equal(
        filterCameras(gated, { ...filters, scopeId: 'es-cn-tf-lapalma' }, index).length,
        10,
    );
    assert.equal(
        filterCameras(gated, { ...filters, scopeId: 'es-cn-gc-grancanaria' }, index).length,
        29,
    );
    assert.equal(
        filterCameras(gated, { ...filters, scopeId: 'es-cn-gc-lanzarote' }, index).length,
        10,
    );
    assert.equal(
        filterCameras(gated, { ...filters, scopeId: 'es-cn-gc-lagraciosa' }, index).length,
        2,
    );
});

test('el filtro combina búsqueda sin acentos, zona, tipo y selección manual', () => {
    const allIds = gated.map((camera) => camera.id);

    assert.equal(filterCameras(gated, { selectedIds: allIds, search: 'tf-5.8' }, index).length, 1);
    assert.equal(filterCameras(gated, { selectedIds: allIds, search: 'masca' }, index).length, 2);
    assert.equal(filterCameras(gated, { selectedIds: allIds, search: 'plaza' }, index).length, 6);
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, search: 'SOMOSIERRA' }, index).length,
        3,
    );
    assert.equal(filterCameras(gated, { selectedIds: allIds, zone: 'Adeje' }, index).length, 14);
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, zone: 'Santa Cruz' }, index).length,
        47,
    );
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, type: 'traffic' }, index).length,
        2240,
    );
    assert.equal(filterCameras(gated, { selectedIds: allIds, type: 'beach' }, index).length, 68);
    assert.equal(filterCameras(gated, { selectedIds: allIds, type: 'city' }, index).length, 18);
    assert.equal(filterCameras(gated, { selectedIds: allIds, type: 'airport' }, index).length, 3);
    assert.equal(filterCameras(gated, { selectedIds: allIds, type: 'port' }, index).length, 9);
    assert.equal(filterCameras(gated, { selectedIds: allIds, type: 'sport' }, index).length, 5);
    assert.equal(filterCameras(gated, { selectedIds: allIds, type: 'nature' }, index).length, 3);
    assert.equal(filterCameras(gated, { selectedIds: allIds, type: 'panoramic' }, index).length, 6);
    assert.equal(filterCameras(gated, { selectedIds: allIds, type: 'live' }, index).length, 7);
    assert.equal(filterCameras(gated, { selectedIds: allIds, zone: 'Mogán' }, index).length, 11);
    assert.equal(filterCameras(gated, { selectedIds: allIds, zone: 'Ceuta' }, index).length, 3);
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, zone: 'Las Palmas' }, index).length,
        13,
    );
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, zone: 'La Graciosa' }, index).length,
        2,
    );
    assert.equal(filterCameras(gated, { selectedIds: allIds.slice(0, 2) }, index).length, 2);
    assert.equal(filterCameras(gated, { selectedIds: [] }, index).length, 0);
});

test('isLiveCamera distingue vídeo de fotogramas', () => {
    const live = gated.filter((camera) => isLiveCamera(camera));
    assert.equal(live.length, 7);
    assert.ok(live.every((camera) => camera.preferredSignal !== 'snapshot_url'));
});

test('el filtro por fuente separa todas las fuentes, incluidas las de la Fase 6', () => {
    const allIds = gated.map((camera) => camera.id);
    assert.equal(filterCameras(gated, { selectedIds: allIds, source: 'cic' }, index).length, 96);
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, source: 'skyline' }, index).length,
        105,
    );
    assert.equal(filterCameras(gated, { selectedIds: allIds, source: 'youtube' }, index).length, 7);
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, source: 'laspalmas' }, index).length,
        9,
    );
    assert.equal(filterCameras(gated, { selectedIds: allIds, source: 'dgt' }, index).length, 1917);
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, source: 'andorra' }, index).length,
        24,
    );
    assert.equal(filterCameras(gated, { selectedIds: allIds, source: 'tfl' }, index).length, 40);
    assert.equal(
        filterCameras(gated, { selectedIds: allIds, source: 'caltrans' }, index).length,
        24,
    );
    const counts = new Map();
    for (const camera of gated) {
        const key = cameraSourceKey(camera);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    assert.equal(counts.get('cic'), 96);
    assert.equal(counts.get('skyline'), 105);
    assert.equal(counts.get('youtube'), 7);
    assert.equal(counts.get('laspalmas'), 9);
    assert.equal(counts.get('dgt'), 1917);
    assert.equal(counts.get('sct'), 98);
    assert.equal(counts.get('bcn'), 25);
    assert.equal(counts.get('terrassa'), 7);
    assert.equal(counts.get('andorra'), 24);
    assert.equal(counts.get('tfl'), 40);
    assert.equal(counts.get('caltrans'), 24);
});

test('el muro pone los lugares antes que las carreteras', () => {
    const allIds = gated.map((camera) => camera.id);
    const wall = sortCamerasForWall(filterCameras(gated, { selectedIds: allIds }, index));
    assert.equal(wall[0].type, 'city');
    assert.equal(wall[wall.length - 1].type, 'traffic');
});

test('countCamerasByScope refleja la jerarquía', () => {
    const scopes = listScopes(index);
    const counts = countCamerasByScope(gated, scopes, index);
    assert.equal(counts.get('es-cn-tf-tenerife'), 158);
    assert.equal(counts.get('es-cn-tf'), 173);
    assert.equal(counts.get('es-cn-gc'), 44);
    assert.equal(counts.get('es-cn'), 217);
    assert.equal(counts.get('es'), 2264);
    assert.equal(counts.get('global'), 2352);
    assert.equal(counts.get('ad'), 24);
    assert.equal(counts.get('ad-andorra'), 24);
    assert.equal(counts.get('gb'), 40);
    assert.equal(counts.get('gb-eng'), 40);
    assert.equal(counts.get('gb-eng-london'), 40);
    assert.equal(counts.get('us'), 24);
    assert.equal(counts.get('us-ca'), 24);
    assert.equal(counts.get('es-cn-tf-sct'), 47);
    assert.equal(counts.get('es-cn-tf-adeje'), 14);
    assert.equal(counts.get('es-cn-tf-ll'), 12);
    assert.equal(counts.get('es-cn-tf-lapalma'), 10);
    assert.equal(counts.get('es-cn-gc-grancanaria'), 29);
    assert.equal(counts.get('es-cn-gc-lanzarote'), 10);
    assert.equal(counts.get('es-ga-acoruna'), 169);
    assert.equal(counts.get('es-ce'), 3);
    assert.equal(counts.get('es-ml'), 0);
    assert.equal(counts.get('es-md'), 361);
    assert.equal(counts.get('es-an'), 246);
    assert.equal(counts.get('es-ga'), 338);
    assert.equal(counts.get('es-ct'), 130);
    assert.equal(counts.get('es-ct-barcelona'), 105);
    assert.equal(counts.get('es-ct-girona'), 13);
    assert.equal(counts.get('es-ct-lleida'), 3);
    assert.equal(counts.get('es-ct-tarragona'), 9);
    assert.equal(counts.get('es-cn-gc-laspalmas'), 13);
    assert.equal(counts.get('es-cn-gc-lagraciosa'), 2);
});

test('normalizeText ignora acentos y mayúsculas', () => {
    assert.equal(normalizeText('  Canál  '), 'canal');
    assert.equal(normalizeText(null), '');
    assert.equal(normalizeText('Añaza'), 'anaza');
});

test('una jerarquía con ciclo no produce una ruta infinita', () => {
    const cyclic = indexRegions([
        { id: 'a', name: 'A', level: 'country', parent: 'b' },
        { id: 'b', name: 'B', level: 'country', parent: 'a' },
    ]);
    assert.deepEqual(regionPathIds('a', cyclic), []);
});

test('countCamerasByScope coincide con el recuento exhaustivo', () => {
    const counts = countCamerasByScope(gated, regionsData.regions, index);
    for (const scope of regionsData.regions) {
        assert.equal(
            counts.get(scope.id),
            gated.filter((camera) => isCameraInScope(camera, scope.id, index)).length,
            scope.id,
        );
    }
});

test('el muro agrupa por tipo y ordena cada grupo por comunidad, provincia y nombre', () => {
    const wall = sortCamerasForWall(gated);
    const rank = { city: 0, port: 1, nature: 2, beach: 3, sport: 4, panoramic: 5, airport: 6 };
    const key = (camera) =>
        [
            camera.location.region,
            camera.location.province,
            camera.location.municipality,
            camera.name,
        ].map((value) => normalizeText(value ?? ''));
    for (let i = 1; i < wall.length; i += 1) {
        const previous = wall[i - 1];
        const current = wall[i];
        const previousRank = rank[previous.type] ?? 7;
        const currentRank = rank[current.type] ?? 7;
        assert.ok(previousRank <= currentRank, `${previous.type} antes de ${current.type}`);
        if (previousRank !== currentRank) continue;
        const previousKey = key(previous);
        const currentKey = key(current);
        for (let field = 0; field < previousKey.length; field += 1) {
            const comparison = previousKey[field].localeCompare(currentKey[field], 'es');
            if (comparison !== 0) {
                assert.ok(
                    comparison < 0,
                    `${previous.name} antes de ${current.name} (campo ${field})`,
                );
                break;
            }
        }
    }
});
