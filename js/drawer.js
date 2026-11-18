/**
 * El panel de cámaras: las 2.352 filas agrupadas por zona, el buscador, los
 * botones Todas/Prioritarias/Invertir/Ninguna, los toggles de zona y los
 * contadores de selección.
 *
 * Sigue siendo el trozo más grande de la UI, pero ya no vive dentro de
 * `main.js`: recibe el mismo `state`, avisa con `render()` cuando cambia la
 * selección y deja el ámbito global a `onGlobalScope` (que reconstruye el
 * cascade y los chips en `main.js`).
 *
 * @module camera-wall/drawer
 */

import { filterCameras, isCameraInScope, normalizeText } from './regions.js';

/**
 * @param {Record<string, any>} el
 * @param {Record<string, any>} state
 * @param {{
 *   saveSelection: () => void,
 *   render: () => void,
 *   toast: (message: string) => void,
 *   onGlobalScope: () => void,
 * }} options
 */
export function createDrawer(el, state, { saveSelection, render, toast, onGlobalScope }) {
    /**
     * @param {import('./catalogue.js').Catalogue} catalogue
     * @param {import('./regions.js').Camera} camera
     * @returns {string}
     */
    function drawerSearchText(catalogue, camera) {
        const region = catalogue.regions.get(camera.regionId);
        return normalizeText(
            [
                camera.name,
                camera.shortName,
                camera.zone,
                camera.type,
                camera.category,
                camera.location.municipality,
                camera.source?.name,
                region?.name,
            ]
                .filter(Boolean)
                .join(' '),
        );
    }

    function build() {
        if (!state.catalogue) return;
        state.drawerBuilt = true;
        const cameras = state.catalogue.cameras;
        /** @type {Map<string, import('./regions.js').Camera[]>} */
        const byZone = new Map();
        for (const camera of cameras) {
            const list = byZone.get(camera.zone) ?? [];
            list.push(camera);
            byZone.set(camera.zone, list);
        }

        const zones = [...byZone.keys()].sort((a, b) => a.localeCompare(b, 'es'));

        el.drawerList.replaceChildren();
        for (const zone of zones) {
            const section = document.createElement('section');
            section.className = 'cc-drawer-group';
            section.dataset.group = zone;
            const head = document.createElement('div');
            head.className = 'cc-drawer-group-head';
            const heading = document.createElement('h3');
            heading.textContent = `${zone} · ${byZone.get(zone)?.length ?? 0}`;
            const zoneToggle = document.createElement('button');
            zoneToggle.type = 'button';
            zoneToggle.className = 'cc-btn cc-btn-sm cc-zone-toggle';
            zoneToggle.dataset.zone = zone;
            zoneToggle.textContent = 'Toda la zona';
            zoneToggle.addEventListener('click', () => toggleZone(zone));
            head.append(heading, zoneToggle);
            section.append(head);

            for (const camera of byZone.get(zone) ?? []) {
                const row = document.createElement('label');
                row.className = 'cc-camera-row';
                row.dataset.cameraId = camera.id;
                row.dataset.search = drawerSearchText(state.catalogue, camera);

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.value = camera.id;
                checkbox.checked = state.selectedIds.has(camera.id);
                checkbox.addEventListener('change', () => {
                    if (checkbox.checked) state.selectedIds.add(camera.id);
                    else state.selectedIds.delete(camera.id);
                    saveSelection();
                    updateSelectionButton();
                    updateSelectAllButton();
                    updateCount();
                    render();
                });

                const main = document.createElement('span');
                main.className = 'cc-camera-row-main';
                const rowName = document.createElement('span');
                rowName.className = 'cc-camera-row-name';
                rowName.textContent = camera.name;
                const rowMeta = document.createElement('span');
                rowMeta.className = 'cc-camera-row-meta';
                const island =
                    camera.location.island && camera.location.island !== 'Tenerife'
                        ? `, ${camera.location.island}`
                        : '';
                rowMeta.textContent = `${camera.shortName || camera.id} · ${camera.location.municipality}${island}`;
                main.append(rowName, rowMeta);

                const note = document.createElement('span');
                note.className = 'cc-camera-scope-note';
                note.textContent = 'fuera del ámbito';
                note.hidden = true;

                row.append(checkbox, main, note);
                section.append(row);
            }
            el.drawerList.append(section);
        }
        el.drawerSearch.value = state.drawerFilter;
        filter();
        updateScope();
        updateCount();
        syncZoneToggles();
    }

    function updateScope() {
        if (!state.catalogue) return;
        for (const row of el.drawerList.querySelectorAll('.cc-camera-row')) {
            const id = /** @type {HTMLElement} */ (row).dataset.cameraId;
            const camera = id ? state.cameraById.get(id) : undefined;
            if (!camera) continue;
            const inScope = isCameraInScope(camera, state.scopeId, state.catalogue.regions);
            const note = row.querySelector('.cc-camera-scope-note');
            if (note) /** @type {HTMLElement} */ (note).hidden = inScope;
            row.classList.toggle('is-out-of-scope', !inScope);
        }
    }

    function updateCount() {
        if (!state.catalogue) return;
        const total = state.catalogue.cameras.length;
        el.drawerCount.textContent = `${state.selectedIds.size} de ${total} seleccionadas`;
    }

    function updateSelectionButton() {
        if (!state.catalogue) return;
        el.cameras.textContent = `Cámaras · ${state.selectedIds.size}/${state.catalogue.cameras.length}`;
    }

    function updateSelectAllButton() {
        if (!state.catalogue) return;
        const allSelected =
            state.catalogue.cameras.length > 0 &&
            state.catalogue.cameras.every((camera) => state.selectedIds.has(camera.id));
        el.selectAll.textContent = allSelected ? 'Ninguna' : 'Todas las cámaras';
        el.selectAll.setAttribute('aria-pressed', allSelected ? 'true' : 'false');
        el.selectAll.title = allSelected
            ? 'Quitar todas las cámaras del catálogo'
            : 'Seleccionar todas las cámaras del catálogo';
    }

    function toggleSelectAll() {
        if (!state.catalogue) return;
        const allSelected = state.catalogue.cameras.every((camera) =>
            state.selectedIds.has(camera.id),
        );
        if (!allSelected && state.scopeId !== 'global') {
            // "Todas las cámaras" debe enseñar todo el catálogo, no solo el
            // ámbito en el que estabas; si no, seleccionas 2.352 y ves 158.
            onGlobalScope();
        }
        applySelection(allSelected ? [] : state.catalogue.cameras.map((camera) => camera.id));
    }

    function syncCheckboxes() {
        for (const row of el.drawerList.querySelectorAll('.cc-camera-row')) {
            const id = /** @type {HTMLElement} */ (row).dataset.cameraId ?? '';
            const checkbox = /** @type {HTMLInputElement | null} */ (row.querySelector('input'));
            if (checkbox) checkbox.checked = state.selectedIds.has(id);
        }
        syncZoneToggles();
    }

    function syncZoneToggles() {
        if (!state.catalogue) return;
        for (const section of el.drawerList.querySelectorAll('.cc-drawer-group')) {
            const zone = /** @type {HTMLElement} */ (section).dataset.group;
            const button = /** @type {HTMLButtonElement | null} */ (
                section.querySelector('.cc-zone-toggle')
            );
            if (!zone || !button) continue;
            const cameras = state.catalogue.cameras.filter((camera) => camera.zone === zone);
            const allSelected =
                cameras.length > 0 && cameras.every((camera) => state.selectedIds.has(camera.id));
            button.textContent = allSelected ? 'Quitar zona' : 'Toda la zona';
            button.setAttribute('aria-pressed', allSelected ? 'true' : 'false');
            button.title = allSelected
                ? `Quitar las ${cameras.length} cámaras de ${zone}`
                : `Añadir las ${cameras.length} cámaras de ${zone}`;
        }
    }

    /**
     * Añade o quita de golpe todas las cámaras de una zona.
     *
     * @param {string} zone
     */
    function toggleZone(zone) {
        if (!state.catalogue) return;
        const cameras = state.catalogue.cameras.filter((camera) => camera.zone === zone);
        if (cameras.length === 0) return;
        const allSelected = cameras.every((camera) => state.selectedIds.has(camera.id));
        const next = new Set(state.selectedIds);
        for (const camera of cameras) {
            if (allSelected) next.delete(camera.id);
            else next.add(camera.id);
        }
        applySelection(next);
        toast(
            allSelected
                ? `${cameras.length} cámaras de ${zone} quitadas.`
                : `${cameras.length} cámaras de ${zone} añadidas.`,
        );
    }

    /**
     * Si el ámbito activo no tiene ninguna cámara seleccionada, añade todas
     * las del ámbito. Evita que cambiar de isla deje el muro vacío.
     *
     * @param {boolean} [notify]
     * @returns {boolean}
     */
    function ensureScopeHasSelection(notify = false) {
        if (!state.catalogue || state.selectedIds.size === 0) return false;
        const selectedInScope = filterCameras(
            state.catalogue.cameras,
            { scopeId: state.scopeId, selectedIds: state.selectedIds },
            state.catalogue.regions,
        );
        if (selectedInScope.length > 0) return false;

        const scoped = filterCameras(
            state.catalogue.cameras,
            { scopeId: state.scopeId },
            state.catalogue.regions,
        );
        if (scoped.length === 0) return false;

        const next = new Set(state.selectedIds);
        for (const camera of scoped) next.add(camera.id);
        state.selectedIds = next;
        saveSelection();
        syncCheckboxes();
        updateSelectionButton();
        updateSelectAllButton();
        updateCount();

        if (notify) {
            const region = state.catalogue.regions.get(state.scopeId);
            const label = region?.shortName || region?.name || 'este ámbito';
            toast(`${scoped.length} cámaras de ${label} añadidas al muro.`);
        }
        return true;
    }

    /**
     * @param {Iterable<string>} ids
     */
    function applySelection(ids) {
        state.selectedIds = new Set(ids);
        saveSelection();
        syncCheckboxes();
        updateSelectionButton();
        updateSelectAllButton();
        updateCount();
        render();
    }

    function open() {
        if (state.drawerOpen) return;
        // El panel de 2.352 filas se construye la primera vez que se abre:
        // así la carga inicial no paga ese coste si el visitante no lo usa.
        if (!state.drawerBuilt) build();
        state.drawerOpen = true;
        state.lastFocus =
            document.activeElement instanceof HTMLElement &&
            document.activeElement !== document.body
                ? document.activeElement
                : el.cameras;
        el.drawerBackdrop.hidden = false;
        el.drawer.classList.add('is-open');
        el.drawer.setAttribute('aria-hidden', 'false');
        document.body.classList.add('cc-drawer-open');
        updateScope();
        // El panel pasa de `visibility:hidden` a visible en este mismo tick;
        // el foco hay que darlo después del recálculo de estilo.
        window.requestAnimationFrame(() => {
            const first = /** @type {HTMLInputElement | null} */ (
                el.drawer.querySelector('input[type="checkbox"]')
            );
            first?.focus();
        });
    }

    function close() {
        if (!state.drawerOpen) return;
        state.drawerOpen = false;
        el.drawer.classList.remove('is-open');
        el.drawer.setAttribute('aria-hidden', 'true');
        el.drawerBackdrop.hidden = true;
        document.body.classList.remove('cc-drawer-open');
        state.lastFocus?.focus();
        state.lastFocus = null;
    }

    function filter() {
        const query = normalizeText(state.drawerFilter);
        for (const section of el.drawerList.querySelectorAll('.cc-drawer-group')) {
            let visibleRows = 0;
            for (const row of section.querySelectorAll('.cc-camera-row')) {
                const element = /** @type {HTMLElement} */ (row);
                const matches = !query || (element.dataset.search ?? '').includes(query);
                element.classList.toggle('is-hidden', !matches);
                if (matches) visibleRows += 1;
            }
            section.classList.toggle('is-hidden', visibleRows === 0);
        }
    }

    return {
        build,
        updateScope,
        updateCount,
        updateSelectionButton,
        updateSelectAllButton,
        toggleSelectAll,
        syncCheckboxes,
        syncZoneToggles,
        toggleZone,
        ensureScopeHasSelection,
        applySelection,
        open,
        close,
        filter,
    };
}
