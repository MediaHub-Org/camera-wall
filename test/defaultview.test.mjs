import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { chooseDefaultView } from '../js/defaultview.js';
import { indexRegions } from '../js/regions.js';

const dataDir = new URL('../data/', import.meta.url);
const regionsData = JSON.parse(readFileSync(new URL('regions.json', dataDir), 'utf8'));
const camerasData = JSON.parse(readFileSync(new URL('cameras.json', dataDir), 'utf8'));
const regions = indexRegions(regionsData.regions);
const cameras = camerasData.cameras;

test('en Tenerife arranca en la isla y mezcla prioritarias con cercanas', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'ES', lat: 28.4636, lng: -16.2518 },
        { regions },
    );
    assert.equal(view.scopeId, 'es-cn-tf-tenerife');
    assert.equal(view.ids.length, 36);
    assert.ok(
        view.ids.some((id) => cameras.find((camera) => camera.id === id)?.priority),
        'debe incluir prioritarias',
    );
});

test('en Madrid arranca en la provincia y elige cámaras de Madrid', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'ES', lat: 40.4168, lng: -3.7038 },
        { regions },
    );
    assert.equal(view.scopeId, 'es-md-madrid');
    assert.equal(view.ids.length, 36);
    for (const id of view.ids) {
        assert.equal(cameras.find((camera) => camera.id === id)?.regionId, 'es-md-madrid');
    }
});

test('fuera de España muestra ciudades conocidas y ámbito España', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'FR', lat: 48.8566, lng: 2.3522 },
        { regions },
    );
    assert.equal(view.scopeId, 'es');
    assert.equal(view.ids.length, 36);
    const provinces = new Set(
        view.ids.map((id) => cameras.find((camera) => camera.id === id)?.location.province),
    );
    assert.ok(provinces.has('Madrid'));
    assert.ok(provinces.has('Barcelona'));
    assert.ok(provinces.has('Valencia') || provinces.has('Sevilla'));
});

test('sin ubicación usa también las ciudades conocidas', () => {
    const view = chooseDefaultView(cameras, null, { regions });
    assert.equal(view.scopeId, 'es');
    assert.ok(view.ids.length > 0);
});

test('en Barcelona arranca en la provincia de Barcelona (Cataluña)', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'ES', lat: 41.3874, lng: 2.1686 },
        { regions },
    );
    assert.equal(view.scopeId, 'es-ct-barcelona');
    assert.equal(view.ids.length, 36);
});

test('en Gran Canaria arranca en la isla y respeta el máximo', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'ES', lat: 28.1235, lng: -15.4363 },
        { regions, max: 12 },
    );
    assert.equal(view.scopeId, 'es-cn-gc-grancanaria');
    assert.equal(view.ids.length, 12);
});

test('un GPS fuera de España no se deja engañar por countryCode ES', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'ES', lat: 48.8566, lng: 2.3522 },
        { regions },
    );
    assert.equal(view.scopeId, 'es');
    const provinces = new Set(
        view.ids.map((id) => cameras.find((camera) => camera.id === id)?.location.province),
    );
    assert.ok(provinces.has('Madrid'));
    assert.ok(provinces.has('Barcelona'));
});

test('en Andorra abre el ámbito andorrano', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'AD', lat: 42.5063, lng: 1.5218 },
        { regions },
    );
    assert.equal(view.scopeId, 'ad-andorra');
    assert.equal(view.ids.length, 24);
    for (const id of view.ids) {
        assert.equal(cameras.find((camera) => camera.id === id)?.location.country, 'AD');
    }
});

test('en Londres abre el ámbito de Londres', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'GB', lat: 51.5074, lng: -0.1278 },
        { regions },
    );
    assert.equal(view.scopeId, 'gb-eng-london');
    assert.equal(view.ids.length, 36);
    for (const id of view.ids) {
        assert.equal(cameras.find((camera) => camera.id === id)?.regionId, 'gb-eng-london');
    }
});

test('en California abre el ámbito de California', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'US', lat: 34.0522, lng: -118.2437 },
        { regions },
    );
    assert.equal(view.scopeId, 'us-ca');
    assert.equal(view.ids.length, 24);
    for (const id of view.ids) {
        assert.equal(cameras.find((camera) => camera.id === id)?.location.country, 'US');
    }
});

test('en un país sin cámaras sigue mostrando ciudades españolas', () => {
    const view = chooseDefaultView(
        cameras,
        { countryCode: 'FR', lat: 48.8566, lng: 2.3522 },
        { regions },
    );
    assert.equal(view.scopeId, 'es');
    const countries = new Set(
        view.ids.map((id) => cameras.find((camera) => camera.id === id)?.location.country),
    );
    assert.deepEqual([...countries], ['ES']);
});
