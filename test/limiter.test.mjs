import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createLimiter } from '../js/limiter.js';

/** Resuelve en el siguiente tick, para forzar que varias tareas coincidan en curso. */
function later(value) {
    return new Promise((resolve) => setTimeout(() => resolve(value), 0));
}

test('nunca supera el máximo de tareas activas a la vez', async () => {
    const limiter = createLimiter(2);
    let active = 0;
    let maxSeen = 0;
    const task = () => {
        active += 1;
        maxSeen = Math.max(maxSeen, active);
        return later().then(() => {
            active -= 1;
        });
    };

    await Promise.all([1, 2, 3, 4, 5, 6].map(() => limiter.run(task)));
    assert.equal(maxSeen, 2);
    assert.deepEqual(limiter.stats(), { active: 0, queued: 0, max: 2 });
});

test('drena la cola en orden de llegada (FIFO)', async () => {
    const limiter = createLimiter(1);
    const order = [];
    const make = (id) => () => later().then(() => order.push(id));

    await Promise.all([make('a'), make('b'), make('c')].map((task) => limiter.run(task)));
    assert.deepEqual(order, ['a', 'b', 'c']);
});

test('la cadencia más lenta entra antes que la ráfaga de 15 s', async () => {
    const limiter = createLimiter(1);
    const order = [];
    let release;
    const blocker = limiter.run(() => new Promise((resolve) => (release = resolve)));

    const fast = [1, 2, 3].map((n) => limiter.run(() => order.push(`rapida${n}`), 15000));
    const slow = limiter.run(() => order.push('lenta'), 300000);

    await later();
    assert.deepEqual(limiter.stats(), { active: 1, queued: 4, max: 1 });
    release();

    await Promise.all([blocker, ...fast, slow]);
    assert.deepEqual(order, ['lenta', 'rapida1', 'rapida2', 'rapida3']);
});

test('a igual prioridad se respeta el orden de llegada', async () => {
    const limiter = createLimiter(1);
    const order = [];
    let release;
    const blocker = limiter.run(() => new Promise((resolve) => (release = resolve)));

    const first = limiter.run(() => order.push('a'), 60000);
    const second = limiter.run(() => order.push('b'), 60000);

    await later();
    release();
    await Promise.all([blocker, first, second]);
    assert.deepEqual(order, ['a', 'b']);
});

test('una prioridad no numérica se trata como 0', async () => {
    const limiter = createLimiter(1);
    const order = [];
    let release;
    const blocker = limiter.run(() => new Promise((resolve) => (release = resolve)));

    const noPriority = limiter.run(() => order.push('sin'), Number.NaN);
    const high = limiter.run(() => order.push('alta'), 1000);

    await later();
    release();
    await Promise.all([blocker, noPriority, high]);
    assert.deepEqual(order, ['alta', 'sin']);
});

test('una tarea que falla libera su turno para la siguiente', async () => {
    const limiter = createLimiter(1);
    const order = [];

    const failing = limiter
        .run(() => Promise.reject(new Error('falla simulada')))
        .catch((err) => {
            order.push(`error:${err.message}`);
        });
    const following = limiter.run(() => later('ok').then((v) => order.push(v)));

    await Promise.all([failing, following]);
    assert.deepEqual(order, ['error:falla simulada', 'ok']);
    assert.equal(limiter.stats().active, 0);
});

test('clear() rechaza las tareas pendientes en cola y no toca las activas', async () => {
    const limiter = createLimiter(1);
    let releaseActive;
    const active = limiter.run(() =>
        new Promise((resolve) => (releaseActive = resolve)).then(() => 'activa'),
    );

    const pending = limiter.run(() => 'nunca debería ejecutarse');
    const rejection = assert.rejects(pending, /Cola cancelada/);

    limiter.clear();
    await rejection;
    assert.equal(limiter.stats().queued, 0);

    releaseActive();
    assert.equal(await active, 'activa');
});

test('cuenta activos y en cola mientras una tarea está en curso', async () => {
    const limiter = createLimiter(1);
    let releaseFirst;
    const first = limiter.run(() => new Promise((resolve) => (releaseFirst = resolve)));
    const second = limiter.run(() => 'segunda');

    await later();
    assert.deepEqual(limiter.stats(), { active: 1, queued: 1, max: 1 });

    releaseFirst();
    assert.equal(await second, 'segunda');
    await later(); // deja que el `finally` interno del limiter libere el turno
    assert.equal(limiter.stats().active, 0);
    await first;
});
