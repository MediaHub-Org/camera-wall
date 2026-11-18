import { test } from 'node:test';
import assert from 'node:assert/strict';

import { preloadImage, loadSnapshotWithRetry } from '../js/tile.js';
import { createLimiter } from '../js/limiter.js';

/**
 * Sustituye `globalThis.Image` por una cámara falsa controlable: quien llama
 * decide qué pasa cuando se asigna `.src`, sin tocar el DOM real.
 * @param {(image: { naturalWidth: number, naturalHeight: number, onload: (() => void) | null, onerror: (() => void) | null }) => void} onSrcSet
 */
function stubImage(onSrcSet) {
    const original = globalThis.Image;
    class FakeImage {
        constructor() {
            this.naturalWidth = 0;
            this.naturalHeight = 0;
            this.onload = null;
            this.onerror = null;
            this._src = '';
        }
        set src(value) {
            this._src = value;
            onSrcSet(this);
        }
        get src() {
            return this._src;
        }
    }
    globalThis.Image = FakeImage;
    return () => {
        globalThis.Image = original;
    };
}

test('preloadImage resuelve cuando la imagen carga con tamaño real', async () => {
    const restore = stubImage((image) => {
        image.naturalWidth = 320;
        image.naturalHeight = 240;
        setTimeout(() => image.onload?.(), 0);
    });
    try {
        await assert.doesNotReject(preloadImage('https://example.test/snap.jpg', 1000));
    } finally {
        restore();
    }
});

test('preloadImage rechaza un placeholder de 1x1 como si fuera un fallo', async () => {
    const restore = stubImage((image) => {
        image.naturalWidth = 1;
        image.naturalHeight = 1;
        setTimeout(() => image.onload?.(), 0);
    });
    try {
        await assert.rejects(preloadImage('https://example.test/empty.jpg', 1000), /vacío/);
    } finally {
        restore();
    }
});

test('preloadImage rechaza cuando la imagen dispara onerror', async () => {
    const restore = stubImage((image) => {
        setTimeout(() => image.onerror?.(), 0);
    });
    try {
        await assert.rejects(
            preloadImage('https://example.test/broken.jpg', 1000),
            /No se pudo cargar/,
        );
    } finally {
        restore();
    }
});

test('preloadImage rechaza por timeout si la imagen nunca responde', async () => {
    const restore = stubImage(() => {
        // Nunca llama onload ni onerror: la cámara está colgada.
    });
    try {
        await assert.rejects(preloadImage('https://example.test/stuck.jpg', 15), /Timeout/);
    } finally {
        restore();
    }
});

test('loadSnapshotWithRetry devuelve ok al primer intento si preload resuelve', async () => {
    let calls = 0;
    const result = await loadSnapshotWithRetry({
        makeSrc: () => `https://example.test/cam.jpg?t=${calls}`,
        preload: async (src) => {
            calls += 1;
        },
        attempts: 2,
        retryDelayMs: 5,
    });
    assert.deepEqual(result, { ok: true, src: 'https://example.test/cam.jpg?t=0' });
    assert.equal(calls, 1);
});

test('loadSnapshotWithRetry reintenta tras un fallo y luego tiene éxito', async () => {
    let calls = 0;
    const result = await loadSnapshotWithRetry({
        makeSrc: () => `https://example.test/cam.jpg?t=${calls}`,
        preload: async () => {
            calls += 1;
            if (calls === 1) throw new Error('504 puntual');
        },
        attempts: 2,
        retryDelayMs: 5,
    });
    assert.deepEqual(result, { ok: true, src: 'https://example.test/cam.jpg?t=1' });
    assert.equal(calls, 2);
});

test('loadSnapshotWithRetry agota los intentos y devuelve ok:false', async () => {
    let calls = 0;
    const result = await loadSnapshotWithRetry({
        makeSrc: () => 'https://example.test/cam.jpg',
        preload: async () => {
            calls += 1;
            throw new Error('siempre falla');
        },
        attempts: 3,
        retryDelayMs: 5,
    });
    assert.deepEqual(result, { ok: false });
    assert.equal(calls, 3);
});

test('loadSnapshotWithRetry no reintenta si isCancelled ya es verdad', async () => {
    let calls = 0;
    const result = await loadSnapshotWithRetry({
        makeSrc: () => 'https://example.test/cam.jpg',
        preload: async () => {
            calls += 1;
        },
        isCancelled: () => true,
    });
    assert.deepEqual(result, { ok: false });
    assert.equal(calls, 0);
});

test('loadSnapshotWithRetry corta entre intentos si se cancela a medio camino', async () => {
    let calls = 0;
    let cancelled = false;
    const result = await loadSnapshotWithRetry({
        makeSrc: () => 'https://example.test/cam.jpg',
        preload: async () => {
            calls += 1;
            cancelled = true;
            throw new Error('falla y se destruye el tile');
        },
        attempts: 3,
        retryDelayMs: 5,
        isCancelled: () => cancelled,
    });
    assert.deepEqual(result, { ok: false });
    assert.equal(calls, 1);
});

test('loadSnapshotWithRetry pasa por el limiter cuando se le da uno', async () => {
    const limiter = createLimiter(1);
    let ranInsideLimiter = false;
    const result = await loadSnapshotWithRetry({
        makeSrc: () => 'https://example.test/cam.jpg',
        limiter,
        preload: async () => {
            ranInsideLimiter = limiter.stats().active === 1;
        },
    });
    assert.deepEqual(result, { ok: true, src: 'https://example.test/cam.jpg' });
    assert.ok(ranInsideLimiter, 'la carga debería haber pasado por el limiter');
});
