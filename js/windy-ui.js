/**
 * Windy como fuente opcional: la clave en localStorage, el diálogo de
 * Fuentes, y las cámaras que llegan de `api.windy.com` cuando el usuario pega
 * una clave.
 *
 * No construye la UI del muro: mutar el catálogo avisa a `main.js` con
 * `onCatalogChanged`, que reconstruye selectores y pinta. La clave nunca sale
 * del navegador ni se registra.
 *
 * @module camera-wall/windy-ui
 */

import { WINDY_STORAGE_KEY, fetchWindyCameras } from './windy.js';

/**
 * @param {Record<string, any>} el
 * @param {Record<string, any>} state  el mismo objeto de estado de `main.js`
 * @param {{
 *   onCatalogChanged: () => void,
 *   saveSelection: () => void,
 *   toast: (message: string) => void,
 * }} options
 */
export function createWindyUi(el, state, { onCatalogChanged, saveSelection, toast }) {
    function readKey() {
        try {
            return localStorage.getItem(WINDY_STORAGE_KEY) ?? '';
        } catch {
            return '';
        }
    }

    /** @param {string} key */
    function storeKey(key) {
        state.windyKey = key;
        try {
            localStorage.setItem(WINDY_STORAGE_KEY, key);
        } catch {
            /* almacenamiento bloqueado: la clave vive solo en memoria */
        }
    }

    function removeKey() {
        state.windyKey = '';
        try {
            localStorage.removeItem(WINDY_STORAGE_KEY);
        } catch {
            /* nada que borrar */
        }
    }

    /** @param {string} text */
    function setStatus(text) {
        el.windyStatus.textContent = text;
    }

    function updateSourcesButton() {
        if (!state.catalogue) return;
        const active = state.catalogue.cameras.some(
            (camera) => camera.source?.name === 'Windy.com',
        );
        el.sources.classList.toggle('is-active', active);
        el.sources.title = active
            ? 'Fuentes de cámaras · Windy conectado'
            : 'Fuentes de cámaras y clave de Windy';
    }

    /**
     * @param {{ shouldRender?: boolean }} [options]
     * @returns {number}
     */
    function removeCameras({ shouldRender = true } = {}) {
        if (!state.catalogue) return 0;
        const ids = new Set(
            state.catalogue.cameras
                .filter((camera) => camera.id.startsWith('windy-'))
                .map((camera) => camera.id),
        );
        if (ids.size === 0) return 0;

        state.catalogue.cameras = state.catalogue.cameras.filter((camera) => !ids.has(camera.id));
        for (const id of ids) {
            state.cameraById.delete(id);
            state.selectedIds.delete(id);
        }
        saveSelection();
        if (shouldRender) onCatalogChanged();
        return ids.size;
    }

    /**
     * @param {import('./regions.js').Camera[]} cameras
     * @returns {number}
     */
    function mergeCameras(cameras) {
        if (!state.catalogue) return 0;
        const hadSelection = state.selectedIds.size > 0;
        removeCameras({ shouldRender: false });

        let added = 0;
        for (const camera of cameras) {
            if (!camera || state.cameraById.has(camera.id)) continue;
            state.catalogue.cameras.push(camera);
            state.cameraById.set(camera.id, camera);
            if (hadSelection) state.selectedIds.add(camera.id);
            added += 1;
        }
        saveSelection();
        onCatalogChanged();
        return added;
    }

    /**
     * @param {string} key
     * @param {{ silent?: boolean }} [options]
     */
    async function connect(key, { silent = false } = {}) {
        if (!state.catalogue || state.windyBusy) return;
        state.windyBusy = true;
        setStatus('Consultando Windy…');
        try {
            const cameras = await fetchWindyCameras({
                key,
                regions: state.catalogue.regionList,
            });
            if (cameras.length === 0) {
                setStatus('Windy no devolvió cámaras activas en Canarias.');
                if (!silent) toast('Windy no devolvió cámaras activas en Canarias.');
                return;
            }
            const added = mergeCameras(cameras);
            setStatus(`${added} cámaras de Windy cargadas.`);
            if (!silent) toast(`${added} cámaras de Windy añadidas al muro.`);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'error desconocido';
            setStatus(`No se pudo conectar: ${message}.`);
            if (!silent) toast(`Windy: ${message}.`);
        } finally {
            state.windyBusy = false;
        }
    }

    function openSources() {
        const key = readKey();
        el.windyKey.value = '';
        el.windyKey.placeholder = key
            ? 'Clave guardada · pega otra para cambiarla'
            : 'x-windy-api-key';
        setStatus(key ? 'Clave guardada en este navegador.' : 'Sin clave configurada.');
        if (!el.sourcesDialog.open) el.sourcesDialog.showModal();
        el.windyKey.focus();
    }

    function closeSources() {
        if (el.sourcesDialog.open) el.sourcesDialog.close();
    }

    function saveKeyFromDialog() {
        const key = el.windyKey.value.trim();
        if (!key) {
            setStatus('Pega una clave válida antes de guardar.');
            el.windyKey.focus();
            return;
        }
        storeKey(key);
        el.windyKey.value = '';
        setStatus('Clave guardada. Consultando Windy…');
        void connect(key);
    }

    function clearKeyFromDialog() {
        removeKey();
        el.windyKey.value = '';
        const removed = removeCameras();
        setStatus('Clave eliminada de este navegador.');
        if (removed > 0) toast(`${removed} cámaras de Windy quitadas.`);
    }

    return {
        readKey,
        storeKey,
        removeKey,
        setStatus,
        updateSourcesButton,
        removeCameras,
        mergeCameras,
        connect,
        openSources,
        closeSources,
        saveKeyFromDialog,
        clearKeyFromDialog,
    };
}
