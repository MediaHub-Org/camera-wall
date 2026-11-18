import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { buildWindyUrl, fetchWindyCameras, normalizeWindyWebcam, windyType } from '../js/windy.js';

const regions = JSON.parse(
    readFileSync(new URL('../data/regions.json', import.meta.url), 'utf8'),
).regions;

function fixture(overrides = {}) {
    return {
        webcamId: 123456,
        title: 'Playa de ejemplo',
        status: 'active',
        categories: [{ id: 'beach', name: 'Beach' }],
        images: { current: { preview: 'https://images.windy.com/example.jpg' } },
        location: {
            city: 'Adeje',
            region: 'Canarias',
            country: 'Spain',
            latitude: 28.1,
            longitude: -16.7,
        },
        player: { day: { embed: 'https://www.windy.com/webcams/123456/player' } },
        urls: { detail: 'https://www.windy.com/webcams/123456' },
        ...overrides,
    };
}

test('la URL de Windy incluye bbox, límite, idioma e includes', () => {
    const url = new URL(buildWindyUrl({ limit: 20, lang: 'es' }));
    assert.equal(url.origin + url.pathname, 'https://api.windy.com/webcams/api/v3/webcams');
    assert.equal(url.searchParams.get('bbox'), '27.5,-18.3,29.5,-13.3');
    assert.equal(url.searchParams.get('limit'), '20');
    assert.equal(url.searchParams.get('offset'), '0');
    assert.equal(url.searchParams.get('lang'), 'es');
    assert.match(url.searchParams.get('include') ?? '', /location/);
    assert.match(url.searchParams.get('include') ?? '', /player/);
});

test('mapea categorías de Windy a los tipos del muro', () => {
    assert.equal(windyType({ categories: [{ id: 'traffic' }] }), 'traffic');
    assert.equal(windyType({ categories: [{ id: 'beach' }] }), 'beach');
    assert.equal(windyType({ categories: [{ id: 'port' }] }), 'port');
    assert.equal(windyType({ categories: [{ id: 'city' }] }), 'city');
    assert.equal(windyType({ categories: [{ id: 'landscape' }] }), 'nature');
    assert.equal(windyType({ categories: [{ id: 'sport' }] }), 'sport');
    assert.equal(windyType({ categories: [{ id: 'airport' }] }), 'airport');
    assert.equal(windyType({ categories: [] }), 'panoramic');
});

test('normaliza una webcam activa con ciudad y reproductor embebible', () => {
    const camera = normalizeWindyWebcam(fixture(), regions);
    assert.ok(camera);
    assert.equal(camera.id, 'windy-123456');
    assert.equal(camera.type, 'beach');
    assert.equal(camera.regionId, 'es-cn-tf-adeje');
    assert.equal(camera.zone, 'Adeje');
    assert.equal(camera.location.island, 'Tenerife');
    assert.equal(camera.location.province, 'Santa Cruz de Tenerife');
    assert.equal(camera.preferredSignal, 'iframe_url');
    assert.equal(camera.signals.iframe_url[0], 'https://www.windy.com/webcams/123456/player');
    assert.equal(camera.source.name, 'Windy.com');
    assert.equal(camera.source.url, 'https://www.windy.com/webcams/123456');
    assert.equal(camera.priority, false);
    assert.equal(camera.refreshMs, 0);
});

test('descarta webcams inactivas o sin reproductor', () => {
    assert.equal(normalizeWindyWebcam(fixture({ status: 'inactive' }), regions), null);
    assert.equal(normalizeWindyWebcam(fixture({ player: {}, urls: {} }), regions), null);
});

test('si la ciudad no coincide, usa la isla por coordenadas', () => {
    const camera = normalizeWindyWebcam(
        fixture({
            location: {
                city: 'Municipio desconocido',
                region: 'Canarias',
                latitude: 28.1,
                longitude: -15.5,
            },
        }),
        regions,
    );
    assert.ok(camera);
    assert.equal(camera.regionId, 'es-cn-gc-grancanaria');
    assert.equal(camera.location.island, 'Gran Canaria');
});

test('fetchWindyCameras manda la clave y normaliza la respuesta', async () => {
    let received = null;
    const cameras = await fetchWindyCameras({
        key: 'test-key',
        regions,
        fetchImpl: async (url, options) => {
            received = { url, options };
            return {
                ok: true,
                status: 200,
                async json() {
                    return { webcams: [fixture()] };
                },
            };
        },
    });

    assert.equal(received?.options?.headers?.['x-windy-api-key'], 'test-key');
    assert.match(received?.url ?? '', /bbox=27.5/);
    assert.equal(cameras.length, 1);
    assert.equal(cameras[0].id, 'windy-123456');
});

test('pagina la lista de Windy hasta una página incompleta', async () => {
    let calls = 0;
    const cameras = await fetchWindyCameras({
        key: 'test-key',
        regions,
        limit: 1,
        fetchImpl: async (url) => {
            calls += 1;
            const offset = Number(new URL(url).searchParams.get('offset'));
            const page =
                offset === 0
                    ? [fixture({ webcamId: 1 })]
                    : offset === 1
                      ? [fixture({ webcamId: 2 })]
                      : [];
            return {
                ok: true,
                status: 200,
                async json() {
                    return { webcams: page };
                },
            };
        },
    });
    assert.equal(calls, 3);
    assert.equal(cameras.length, 2);
    assert.deepEqual(
        cameras.map((camera) => camera.id),
        ['windy-1', 'windy-2'],
    );
});

test('fetchWindyCameras explica una clave rechazada', async () => {
    await assert.rejects(
        fetchWindyCameras({
            key: 'bad-key',
            regions,
            fetchImpl: async () => ({ ok: false, status: 403 }),
        }),
        /clave no válida/,
    );
});
