import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import {
    buildCatalogue,
    cameraTypeIcon,
    cameraTypeLabel,
    isHttpsUrl,
    pickSignal,
    signalKindLabel,
    validateCatalogue,
} from '../js/catalogue.js';

const dataDir = new URL('../data/', import.meta.url);
const config = JSON.parse(readFileSync(new URL('config.json', dataDir), 'utf8'));
const regions = JSON.parse(readFileSync(new URL('regions.json', dataDir), 'utf8'));
const cameras = JSON.parse(readFileSync(new URL('cameras.json', dataDir), 'utf8'));
const rawData = { config, regions, cameras };

test('el catálogo pasa la validación', () => {
    assert.deepEqual(validateCatalogue(rawData), []);
});

test('la Fase 6 construye 2.352 cámaras y no descarta ninguna', () => {
    const catalogue = buildCatalogue(rawData);
    assert.equal(catalogue.config.phase, 6);
    assert.equal(catalogue.config.ingestScope, 'global');
    assert.equal(catalogue.cameras.length, 2352);
    assert.equal(catalogue.dropped.length, 0);
    assert.ok(catalogue.scopes.length > 1, 'el selector debe tener varios ámbitos');
});

test('todas las cámaras tienen zona, tipo y coordenadas coherentes', () => {
    const seenIds = new Set();
    const seenUrls = new Set();
    const islands = new Set();
    let priority = 0;
    const typeCounts = new Map();

    for (const camera of cameras.cameras) {
        assert.equal(typeof camera.id, 'string');
        assert.equal(seenIds.has(camera.id), false, `id duplicado: ${camera.id}`);
        seenIds.add(camera.id);

        if (camera.location.country === 'ES') {
            islands.add(camera.location.island);
            assert.ok(camera.location.lat > 27.5 && camera.location.lat < 44.0);
            assert.ok(camera.location.lng > -18.3 && camera.location.lng < 5.0);
        } else {
            assert.ok(Number.isFinite(camera.location.lat));
            assert.ok(Number.isFinite(camera.location.lng));
        }
        assert.equal(camera.status, 'active');
        assert.ok(camera.zone, `${camera.id} sin zona`);
        assert.ok(camera.type, `${camera.id} sin tipo`);
        typeCounts.set(camera.type, (typeCounts.get(camera.type) ?? 0) + 1);
        if (camera.priority) priority += 1;

        assert.ok(camera.source?.url?.startsWith('https://'));

        if (camera.signals.snapshot_url.length > 0) {
            const url = camera.signals.snapshot_url[0];
            assert.equal(isHttpsUrl(url), true);
            const host = new URL(url).host;
            assert.ok(
                host === 'cic.tenerife.es' ||
                    host === 'cdn.skylinewebcams.com' ||
                    host === 'camaranew.laspalmasgc.es' ||
                    host === 'etraffic.dgt.es' ||
                    host === 'mct.gencat.cat' ||
                    host === 'www.bcn.cat' ||
                    host === 'emap.terrassa.cat' ||
                    host === 'imgs.mobilitat.ad' ||
                    host === 's3-eu-west-1.amazonaws.com' ||
                    host === 'cwwp2.dot.ca.gov',
                `host inesperado: ${host}`,
            );
            assert.equal(seenUrls.has(url), false, `URL duplicada: ${url}`);
            seenUrls.add(url);
            assert.ok(camera.refreshMs > 0, `${camera.id} sin cadencia`);
        } else {
            assert.ok(camera.signals.yt_embed, `${camera.id} sin snapshot ni yt_embed`);
            assert.equal(camera.refreshMs, 0);
        }
    }

    assert.equal(seenIds.size, 2352);
    assert.equal(islands.size, 10);
    assert.equal(priority, 28);
    assert.equal(typeCounts.get('traffic'), 2240);
    assert.equal(typeCounts.get('beach'), 68);
    assert.equal(typeCounts.get('city'), 18);
    assert.equal(typeCounts.get('airport'), 3);
});

test('pickSignal elige snapshot, YouTube y respeta la señal preferida', () => {
    const catalogue = buildCatalogue(rawData);
    const cic = catalogue.cameras.find((camera) => camera.id === '3m-tv-14');
    assert.equal(pickSignal(cic)?.kind, 'snapshot');

    const skyline = catalogue.cameras.find((camera) => camera.id.startsWith('tfe-'));
    assert.equal(pickSignal(skyline)?.kind, 'snapshot');

    const airport = catalogue.cameras.find((camera) => camera.id === 'tfe-airport-tfn');
    const airportSignal = pickSignal(airport);
    assert.equal(airportSignal?.kind, 'youtube');
    assert.match(airportSignal?.src ?? '', /youtube-nocookie\.com\/embed\/yrx0fvj-4QI/);

    const hlsCamera = {
        ...cic,
        preferredSignal: 'm3u8_url',
        signals: { ...cic.signals, m3u8_url: ['https://example.test/live.m3u8'] },
    };
    assert.equal(pickSignal(hlsCamera)?.kind, 'hls');
});

test('pickSignal cae al respaldo embebible si la preferida está vacía', () => {
    const base = buildCatalogue(rawData).cameras[0];
    const camera = {
        ...base,
        preferredSignal: 'm3u8_url',
        signals: {
            ...base.signals,
            snapshot_url: [],
            m3u8_url: [],
            iframe_url: ['https://example.test/embed'],
        },
    };
    const picked = pickSignal(camera);
    assert.equal(picked?.kind, 'iframe');
    assert.equal(picked?.src, 'https://example.test/embed');

    const onlyEmbed = {
        ...base,
        preferredSignal: '',
        signals: {
            ...base.signals,
            snapshot_url: [],
            m3u8_url: [],
            iframe_url: [],
            yt_id: '',
            yt_embed: 'abcdefghijk',
            twitch_id: '',
        },
    };
    assert.equal(pickSignal(onlyEmbed)?.kind, 'youtube');
});

test('las etiquetas de señal y de tipo son estables', () => {
    assert.equal(signalKindLabel('snapshot'), 'FOTO');
    assert.equal(signalKindLabel('youtube'), 'YT');
    assert.equal(cameraTypeLabel('city'), 'Ciudades y plazas');
    assert.equal(cameraTypeLabel('airport'), 'Aeropuertos');
    assert.equal(cameraTypeLabel('desconocido'), 'desconocido');
    assert.equal(cameraTypeIcon('nature'), '🏔️');
    assert.equal(cameraTypeIcon('traffic'), '🛣️');
    assert.equal(cameraTypeIcon('airport'), '✈️');
    assert.equal(cameraTypeIcon('desconocido'), '▦');
});

test('la puerta de ingesta respeta el ámbito configurado', () => {
    const outside = {
        ...cameras.cameras[0],
        id: 'fake-fuera',
        name: 'Cámara fuera de ámbito',
        regionId: 'global',
        location: { ...cameras.cameras[0].location, island: 'Fuera' },
        signals: {
            ...cameras.cameras[0].signals,
            snapshot_url: ['https://example.test/fuera.jpg'],
        },
    };
    const spainOnly = buildCatalogue({
        ...rawData,
        config: { ...config, ingestScope: 'es' },
        cameras: { ...cameras, cameras: [...cameras.cameras, outside] },
    });
    assert.equal(spainOnly.cameras.length, 2264);
    assert.equal(spainOnly.dropped.length, 89);
    assert.ok(spainOnly.dropped.some((entry) => entry.camera.id === 'fake-fuera'));

    const global = buildCatalogue({
        ...rawData,
        cameras: { ...cameras, cameras: [...cameras.cameras, outside] },
    });
    assert.equal(global.cameras.length, 2353);
    assert.equal(global.dropped.length, 0);
});

test('la validación detecta ids y URLs duplicadas', () => {
    const duplicateId = {
        ...cameras.cameras[0],
        signals: {
            ...cameras.cameras[0].signals,
            snapshot_url: ['https://cic.tenerife.es/e-Traffic3/data/otra.jpg'],
        },
    };
    const idErrors = validateCatalogue({
        ...rawData,
        cameras: { ...cameras, cameras: [...cameras.cameras, duplicateId] },
    });
    assert.ok(idErrors.some((error) => error.includes('id duplicado')));

    const duplicateUrl = {
        ...cameras.cameras[0],
        id: 'otra-id',
    };
    const urlErrors = validateCatalogue({
        ...rawData,
        cameras: { ...cameras, cameras: [...cameras.cameras, duplicateUrl] },
    });
    assert.ok(urlErrors.some((error) => error.includes('URL repetida')));
});

test('el proyecto es independiente y no importa el núcleo de tv-multiview', () => {
    const jsDir = new URL('../js/', import.meta.url);
    const sources = readdirSync(jsDir)
        .filter((name) => name.endsWith('.js'))
        .map((name) => [name, readFileSync(new URL(name, jsDir), 'utf8')]);

    for (const [name, source] of sources) {
        assert.equal(
            /from\s+['"][^'"]*(\.\.\/\.\.\/|tv-multiview|assets\/js)[^'"]*['"]/.test(source),
            false,
            `${name} importa el proyecto de TV`,
        );
    }

    const catalogueSource = sources.find(([name]) => name === 'catalogue.js')?.[1] ?? '';
    assert.match(catalogueSource, /vendor\/helperStreamFallback\.js/);
    const tileSource = sources.find(([name]) => name === 'tile.js')?.[1] ?? '';
    assert.match(tileSource, /vendor\/helperPlayerSlots\.js/);

    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    for (const map of ['leaflet', 'mapbox', 'google.maps', 'openstreetmap']) {
        assert.equal(html.toLowerCase().includes(map), false, `el HTML menciona ${map}`);
    }
    assert.match(html, /cc-select-all/);
    assert.match(html, /cc-type/);
    assert.match(html, /css\/control\.css/);
    assert.match(html, /favicon\.svg/);
});

test('la clase del tile que crea el JS existe en la hoja de estilos', () => {
    const tileSource = readFileSync(new URL('../js/tile.js', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../css/control.css', import.meta.url), 'utf8');
    const match = /article\.className = '([^']+)'/.exec(tileSource);
    assert.ok(match, 'tile.js debe asignar una clase al <article>');
    const className = match[1];
    assert.match(css, new RegExp(`\\.${className}\\s*\\{`), `falta .${className} en control.css`);
});
