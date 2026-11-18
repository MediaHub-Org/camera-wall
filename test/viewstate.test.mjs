import assert from 'node:assert/strict';
import test from 'node:test';

import {
    decodeSelection,
    decodeViewState,
    encodeSelection,
    encodeViewState,
} from '../js/viewstate.js';

test('codifica y decodifica el estado completo de la vista', () => {
    const hash = encodeViewState({
        scopeId: 'es-cn-tf-tenerife',
        zone: 'Adeje',
        type: 'places',
        source: 'dgt',
        search: 'playa',
        selection: { kind: 'ids', ids: ['a', 'b'] },
    });

    assert.equal(hash, 's=es-cn-tf-tenerife&z=Adeje&t=places&src=dgt&q=playa&sel=ids%3Aa%2Cb');

    const view = decodeViewState(`#${hash}`);
    assert.equal(view?.scopeId, 'es-cn-tf-tenerife');
    assert.equal(view?.zone, 'Adeje');
    assert.equal(view?.type, 'places');
    assert.equal(view?.source, 'dgt');
    assert.equal(view?.search, 'playa');
    assert.deepEqual(view?.selection, { kind: 'ids', ids: ['a', 'b'] });
});

test('omite los filtros por defecto pero conserva sel explícito', () => {
    assert.equal(encodeViewState({}), 'sel=default');
    assert.equal(encodeViewState({ zone: 'all', type: 'all', search: '   ' }), 'sel=default');
    assert.equal(encodeViewState({ selection: 'all' }), 'sel=all');
    assert.equal(encodeViewState({ selection: 'none' }), 'sel=none');
});

test('codifica selecciones especiales y rechaza formas inválidas', () => {
    assert.equal(encodeSelection({ kind: 'all' }), 'all');
    assert.equal(encodeSelection({ kind: 'none' }), 'none');
    assert.equal(encodeSelection({ kind: 'default' }), 'default');
    assert.equal(encodeSelection({ kind: 'ids', ids: [] }), 'none');
    assert.equal(encodeSelection({ kind: 'ids', ids: ['x', 'x', '', 'y'] }), 'ids:x,y');
    assert.equal(encodeSelection(null), 'default');

    assert.deepEqual(decodeSelection('all'), { kind: 'all' });
    assert.deepEqual(decodeSelection('none'), { kind: 'none' });
    assert.deepEqual(decodeSelection('ids:x,y'), { kind: 'ids', ids: ['x', 'y'] });
    assert.equal(decodeSelection('ids:'), undefined);
    assert.equal(decodeSelection('otra-cosa'), undefined);
});

test('un hash vacío o desconocido no produce estado', () => {
    assert.equal(decodeViewState(''), null);
    assert.equal(decodeViewState('#'), null);
    assert.equal(decodeViewState('#seccion-3'), null);
    assert.equal(decodeViewState('#solo=desconocido'), null);
});

test('acepta hash sin # y valores con espacios o acentos', () => {
    const view = decodeViewState('s=es-cn-tf-sct&z=Santa%20Cruz&q=gu%C3%ADa&sel=default');
    assert.equal(view?.zone, 'Santa Cruz');
    assert.equal(view?.search, 'guía');
    assert.deepEqual(view?.selection, { kind: 'default' });
});

test('limita listas enormes de ids en vez de romper la URL', () => {
    const ids = Array.from({ length: 700 }, (_, index) => `id-${index}`);
    const encoded = encodeSelection({ kind: 'ids', ids });
    const decoded = decodeSelection(encoded);
    assert.equal(decoded?.kind, 'ids');
    assert.equal(decoded?.ids?.length, 500);
    assert.equal(decoded?.ids?.[0], 'id-0');
});
