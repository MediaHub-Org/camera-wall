#!/usr/bin/env node
/**
 * Comprueba que los snapshots del catálogo responden desde la red actual.
 *
 * No se ejecuta en `pnpm test` a propósito: depende de Internet y de las
 * fuentes (CIC y Skyline). Úsalo antes de publicar cambios de datos:
 *
 *   node tools/check_snapshots.mjs
 *   node tools/check_snapshots.mjs --json
 *   node tools/check_snapshots.mjs --only=3m-tv-14 --timeout=15000
 *
 * Sale con código 1 si alguna cámara falla.
 */

import { readFileSync } from 'node:fs';

const args = new Set(process.argv.slice(2));

/**
 * @param {string} name
 * @param {number} fallback
 * @returns {number}
 */
function numberArg(name, fallback) {
    const prefix = `--${name}=`;
    const value = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
    if (!value) return fallback;
    const parsed = Number(value.slice(prefix.length));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * @param {string} name
 * @returns {string|undefined}
 */
function stringArg(name) {
    const prefix = `--${name}=`;
    return process.argv
        .slice(2)
        .find((arg) => arg.startsWith(prefix))
        ?.slice(prefix.length);
}

if (args.has('--help') || args.has('-h')) {
    console.log(`Uso: node tools/check_snapshots.mjs [opciones]

Opciones:
  --json             Salida JSON
  --only=<id>        Comprobar solo una cámara
  --timeout=<ms>     Timeout por petición (por defecto 12000)
  --concurrency=<n>  Peticiones simultáneas (por defecto 4)
  --help             Esta ayuda`);
    process.exit(0);
}

const timeoutMs = numberArg('timeout', 12000);
const concurrency = Math.max(1, Math.floor(numberArg('concurrency', 4)));
const only = stringArg('only');
const json = args.has('--json');

const catalogue = JSON.parse(
    readFileSync(new URL('../data/cameras.json', import.meta.url), 'utf8'),
);

const selected = catalogue.cameras.filter((camera) => !only || camera.id === only);
const cameras = selected
    .map((camera) => ({
        id: camera.id,
        name: camera.name,
        url: camera.signals?.snapshot_url?.[0],
    }))
    .filter((camera) => typeof camera.url === 'string' && camera.url);
const skipped = selected.filter(
    (camera) =>
        !(typeof camera.signals?.snapshot_url?.[0] === 'string' && camera.signals.snapshot_url[0]),
);

if (cameras.length === 0) {
    if (only && skipped.length > 0) {
        console.log(`${only} no tiene snapshot (señal iframe/HLS/YouTube).`);
        process.exit(0);
    }
    console.error(only ? `No existe la cámara ${only} o no tiene snapshot.` : 'No hay snapshots.');
    process.exit(1);
}

/**
 * @typedef {Object} Result
 * @property {string} id
 * @property {string} name
 * @property {string} url
 * @property {boolean} ok
 * @property {number} [status]
 * @property {number} [bytes]
 * @property {string} [contentType]
 * @property {string} [error]
 */

/**
 * @param {{ id: string, name: string, url: string }} camera
 * @returns {Promise<Result>}
 */
async function checkOne(camera) {
    const url = `${camera.url}${camera.url.includes('?') ? '&' : '?'}t=${Date.now()}`;
    let lastError = 'respuesta no válida o imagen vacía';
    let lastStatus;

    // El CIC devuelve 504/errores sueltos bajo carga. Un reintento evita
    // marcar como muerta una cámara que solo perdió una petición.
    for (let attempt = 0; attempt < 2; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetch(url, {
                signal: controller.signal,
                headers: {
                    'user-agent': 'camera-wall-check/1.0',
                    accept: 'image/jpeg,image/*',
                },
            });
            const buffer = await response.arrayBuffer();
            const contentType = response.headers.get('content-type') ?? '';
            const ok =
                response.ok &&
                buffer.byteLength > 300 &&
                contentType.toLowerCase().startsWith('image/');
            if (ok) {
                return {
                    ...camera,
                    ok,
                    status: response.status,
                    bytes: buffer.byteLength,
                    contentType,
                };
            }
            lastStatus = response.status;
            lastError = `respuesta no válida o imagen vacía (${response.status})`;
        } catch (error) {
            lastError = error instanceof Error ? error.message : String(error);
        } finally {
            clearTimeout(timer);
        }
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 700));
    }

    return {
        ...camera,
        ok: false,
        status: lastStatus,
        error: lastError,
    };
}

/**
 * @param {Array<{ id: string, name: string, url: string }>} items
 * @param {number} size
 * @returns {Promise<Result[]>}
 */
async function runPool(items, size) {
    /** @type {Result[]} */
    const results = new Array(items.length);
    let next = 0;
    async function worker() {
        while (next < items.length) {
            const index = next;
            next += 1;
            results[index] = await checkOne(items[index]);
        }
    }
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, () => worker()));
    return results;
}

const started = Date.now();
const results = await runPool(cameras, concurrency);
const elapsed = Date.now() - started;
const failures = results.filter((result) => !result.ok);

if (json) {
    console.log(
        JSON.stringify(
            {
                checkedAt: new Date().toISOString(),
                elapsedMs: elapsed,
                total: results.length,
                ok: results.length - failures.length,
                failed: failures.length,
                skipped: skipped.map((camera) => camera.id),
                results,
            },
            null,
            2,
        ),
    );
} else {
    for (const result of results) {
        if (result.ok) {
            console.log(
                `[ok] ${result.id.padEnd(22)} ${String(result.bytes).padStart(7)} B  ${result.contentType}`,
            );
        } else {
            console.log(
                `[fail] ${result.id.padEnd(20)} ${result.status ?? '---'}  ${result.error ?? ''}`,
            );
        }
    }
    const skippedNote =
        skipped.length > 0
            ? ` (${skipped.length} sin snapshot: ${skipped.map((camera) => camera.id).join(', ')})`
            : '';
    console.log(
        `\n${results.length - failures.length}/${results.length} snapshots OK en ${elapsed} ms${skippedNote}.`,
    );
}

process.exit(failures.length > 0 ? 1 : 0);
