import { test } from 'node:test';
import assert from 'node:assert/strict';

import { computeControlGrid } from '../js/layout.js';

const ASPECT = 4 / 3;

/**
 * @param {{ cols: number, rows: number, tileWidth: number, tileHeight: number, gridWidth: number, gridHeight: number, scrolls: boolean }} fit
 * @param {{ count: number, width: number, height: number, gap: number }} expected
 */
function assertFit(fit, expected) {
    assert.equal(fit.rows, Math.ceil(expected.count / fit.cols));
    assert.ok(
        Math.abs(fit.tileWidth / fit.tileHeight - ASPECT) < 1e-9,
        `aspecto ${fit.tileWidth}/${fit.tileHeight}`,
    );
    assert.ok(
        Math.abs(fit.gridWidth - (fit.cols * fit.tileWidth + expected.gap * (fit.cols - 1))) < 1e-6,
    );
    assert.ok(
        Math.abs(fit.gridHeight - (fit.rows * fit.tileHeight + expected.gap * (fit.rows - 1))) <
            1e-6,
    );
    if (!fit.scrolls) {
        assert.ok(fit.gridWidth <= expected.width + 0.5, 'desborda a lo ancho');
        assert.ok(fit.gridHeight <= expected.height + 0.5, 'desborda a lo alto');
    }
}

test('12 cámaras en 1600x900 forman una rejilla 4x3 sin scroll', () => {
    const fit = computeControlGrid({ count: 12, width: 1600, height: 900, gap: 8, maxCols: 8 });
    assert.equal(fit.cols, 4);
    assert.equal(fit.rows, 3);
    assert.equal(fit.scrolls, false);
    assertFit(fit, { count: 12, width: 1600, height: 900, gap: 8 });
});

test('25 cámaras en 1600x900 forman una rejilla 5x5 sin scroll', () => {
    const fit = computeControlGrid({ count: 25, width: 1600, height: 900, gap: 8, maxCols: 8 });
    assert.equal(fit.cols, 5);
    assert.equal(fit.rows, 5);
    assert.equal(fit.scrolls, false);
    assertFit(fit, { count: 25, width: 1600, height: 900, gap: 8 });
});

test('una sola cámara ocupa el mayor 4:3 que cabe', () => {
    const fit = computeControlGrid({ count: 1, width: 800, height: 600, gap: 8 });
    assert.equal(fit.cols, 1);
    assert.equal(fit.rows, 1);
    assert.equal(fit.tileWidth, 800);
    assert.equal(fit.tileHeight, 600);
    assert.equal(fit.scrolls, false);
});

test('maxTileWidth evita que una sola cámara parezca una vista única', () => {
    const fit = computeControlGrid({
        count: 1,
        width: 1600,
        height: 900,
        gap: 8,
        maxTileWidth: 720,
    });
    assert.equal(fit.cols, 1);
    assert.equal(fit.rows, 1);
    assert.equal(fit.tileWidth, 720);
    assert.equal(fit.tileHeight, 540);
    assert.equal(fit.gridWidth, 720);
    assert.equal(fit.scrolls, false);

    // Sin tope, el mismo caso llena el ancho disponible.
    const uncapped = computeControlGrid({ count: 1, width: 1600, height: 900, gap: 8 });
    assert.ok(uncapped.tileWidth > fit.tileWidth);
});

test('maxTileWidth no agranda una rejilla que ya cabe', () => {
    const fit = computeControlGrid({
        count: 28,
        width: 1600,
        height: 900,
        gap: 8,
        maxCols: 8,
        maxTileWidth: 720,
    });
    assert.ok(fit.tileWidth < 720);
    assertFit(fit, { count: 28, width: 1600, height: 900, gap: 8 });
});

test('cuatro cámaras en 800x600 forman 2x2', () => {
    const fit = computeControlGrid({ count: 4, width: 800, height: 600, gap: 8 });
    assert.equal(fit.cols, 2);
    assert.equal(fit.rows, 2);
    assert.equal(fit.scrolls, false);
    assertFit(fit, { count: 4, width: 800, height: 600, gap: 8 });
});

test('cinco cámaras en 1000x500 aprovechan 3x2', () => {
    const fit = computeControlGrid({ count: 5, width: 1000, height: 500, gap: 8, maxCols: 8 });
    assert.equal(fit.cols, 3);
    assert.equal(fit.rows, 2);
    assert.equal(fit.scrolls, false);
    assertFit(fit, { count: 5, width: 1000, height: 500, gap: 8 });
});

test('en un empate de tamaño prefiere la rejilla con menos huecos', () => {
    const fit = computeControlGrid({ count: 25, width: 1576, height: 546, gap: 8, maxCols: 8 });
    assert.equal(fit.cols, 7);
    assert.equal(fit.rows, 4);
    assert.equal(fit.scrolls, false);
    assertFit(fit, { count: 25, width: 1576, height: 546, gap: 8 });
});

test('respeta minCols y maxCols', () => {
    const fit = computeControlGrid({
        count: 9,
        width: 1400,
        height: 900,
        minCols: 3,
        maxCols: 4,
    });
    assert.ok(fit.cols >= 3 && fit.cols <= 4);
    const forced = computeControlGrid({
        count: 3,
        width: 800,
        height: 600,
        minCols: 3,
        maxCols: 1,
    });
    // maxCols manda: no se puede pedir un mínimo por encima del máximo.
    assert.equal(forced.cols, 1);
});

test('si el tile quedaría por debajo del mínimo, se permite scroll vertical', () => {
    const fit = computeControlGrid({
        count: 25,
        width: 320,
        height: 480,
        gap: 8,
        maxCols: 8,
        minTileWidth: 140,
    });
    assert.equal(fit.cols, 2);
    assert.ok(fit.tileWidth >= 140);
    assert.equal(fit.scrolls, true);
    assert.ok(fit.gridHeight > 480);
});

test('2.352 cámaras a 1600x900 usan el máximo de columnas y permiten scroll', () => {
    const fit = computeControlGrid({
        count: 2352,
        width: 1600,
        height: 900,
        gap: 8,
        maxCols: 8,
        minTileWidth: 140,
    });
    assert.equal(fit.cols, 8);
    assert.ok(fit.tileWidth >= 140);
    assert.equal(fit.scrolls, true);
    assertFit(fit, { count: 2352, width: 1600, height: 900, gap: 8 });
});

test('sin dimensiones devuelve una rejilla válida pero sin medir', () => {
    const fit = computeControlGrid({ count: 7, width: 0, height: 0, maxCols: 4 });
    assert.equal(fit.cols, 4);
    assert.equal(fit.rows, 2);
    assert.equal(fit.tileWidth, 0);
    assert.equal(fit.scrolls, true);
});

test('cero cámaras devuelve una rejilla vacía', () => {
    const fit = computeControlGrid({ count: 0, width: 800, height: 600 });
    assert.deepEqual(fit, {
        cols: 0,
        rows: 0,
        tileWidth: 0,
        tileHeight: 0,
        gridWidth: 0,
        gridHeight: 0,
        scrolls: false,
    });
});
