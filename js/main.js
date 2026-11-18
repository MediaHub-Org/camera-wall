/**
 * Centro de control de seguridad — arranque y estado de la UI.
 *
 * La vista es siempre un mosaico: no hay "vista única" ni mapa principal. La
 * selección se hace con filtros y con el panel de cámaras, y el estado vive en
 * memoria + localStorage (solo ids seleccionados).
 *
 * @module camera-wall/main
 */

import { CAMERA_TYPE_LABELS, cameraTypeIcon, loadCatalogue } from './catalogue.js';
import { createLimiter } from './limiter.js';
import {
    cameraSourceKey,
    countCamerasByScope,
    filterCameras,
    isCameraInScope,
    isLiveCamera,
    isRegionWithin,
    regionPathIds,
    sortCamerasForWall,
} from './regions.js';
import { chooseDefaultView } from './defaultview.js';
import { createDialogs } from './dialogs.js';
import { createWindyUi } from './windy-ui.js';
import { createDrawer } from './drawer.js';
import { createGridController } from './grid-controller.js';
import { detectUserLocation } from './geolocation.js';
import { decodeViewState, encodeViewState } from './viewstate.js';

// El prototipo anterior (tv-multiview) registró su service worker en este
// mismo origen. Al separar el proyecto, ese SW puede seguir sirviendo el HTML
// viejo en `/`; lo damos de baja y limpiamos sus cachés para que una recarga
// normal ya traiga este proyecto. No hay SW propio.
if ('serviceWorker' in navigator) {
    navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => registrations.forEach((registration) => registration.unregister()))
        .catch(() => {});
}
if ('caches' in window) {
    caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch(() => {});
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
    const element = document.getElementById(id);
    if (!element) throw new Error(`Falta el elemento #${id}`);
    return element;
}

const el = {
    scopeCountry: /** @type {HTMLSelectElement} */ (byId('cc-scope-country')),
    scopeRegion: /** @type {HTMLSelectElement} */ (byId('cc-scope-region')),
    scopeProvince: /** @type {HTMLSelectElement} */ (byId('cc-scope-province')),
    scopeIsland: /** @type {HTMLSelectElement} */ (byId('cc-scope-island')),
    scopeCards: byId('cc-scope-cards'),
    phase: byId('cc-phase'),
    clock: /** @type {HTMLTimeElement} */ (byId('cc-clock')),
    date: byId('cc-date'),
    search: /** @type {HTMLInputElement} */ (byId('cc-search')),
    zones: byId('cc-zones'),
    type: /** @type {HTMLSelectElement} */ (byId('cc-type')),
    source: /** @type {HTMLSelectElement} */ (byId('cc-source')),
    selectAll: /** @type {HTMLButtonElement} */ (byId('cc-select-all')),
    refresh: /** @type {HTMLButtonElement} */ (byId('cc-refresh')),
    reset: /** @type {HTMLButtonElement} */ (byId('cc-reset')),
    locate: /** @type {HTMLButtonElement} */ (byId('cc-locate')),
    pause: /** @type {HTMLButtonElement} */ (byId('cc-pause')),
    interval: /** @type {HTMLSelectElement} */ (byId('cc-interval')),
    cameras: /** @type {HTMLButtonElement} */ (byId('cc-cameras')),
    fullscreen: /** @type {HTMLButtonElement} */ (byId('cc-fullscreen')),
    share: /** @type {HTMLButtonElement} */ (byId('cc-share')),
    sources: /** @type {HTMLButtonElement} */ (byId('cc-sources')),
    sourcesDialog: /** @type {HTMLDialogElement} */ (byId('cc-sources-dialog')),
    windyKey: /** @type {HTMLInputElement} */ (byId('cc-windy-key')),
    windyStatus: byId('cc-windy-status'),
    windySave: /** @type {HTMLButtonElement} */ (byId('cc-windy-save')),
    windyClear: /** @type {HTMLButtonElement} */ (byId('cc-windy-clear')),
    sourcesClose: /** @type {HTMLButtonElement} */ (byId('cc-sources-close')),
    info: /** @type {HTMLButtonElement} */ (byId('cc-info')),
    infoDialog: /** @type {HTMLDialogElement} */ (byId('cc-info-dialog')),
    infoClose: /** @type {HTMLButtonElement} */ (byId('cc-info-close')),
    videoDialog: /** @type {HTMLDialogElement} */ (byId('cc-video-dialog')),
    videoTitle: byId('cc-video-title'),
    videoBody: byId('cc-video-body'),
    videoMeta: byId('cc-video-meta'),
    videoClose: /** @type {HTMLButtonElement} */ (byId('cc-video-close')),
    videoFullscreen: /** @type {HTMLButtonElement} */ (byId('cc-video-fullscreen')),
    videoRefresh: /** @type {HTMLButtonElement} */ (byId('cc-video-refresh')),
    notice: byId('cc-notice'),
    noticeText: byId('cc-notice-text'),
    noticeAction: /** @type {HTMLButtonElement} */ (byId('cc-notice-action')),
    main: byId('cc-main'),
    wall: byId('cc-wall'),
    grid: byId('cc-grid'),
    empty: byId('cc-empty'),
    emptyTitle: byId('cc-empty-title'),
    emptyBody: byId('cc-empty-body'),
    emptyDrawer: /** @type {HTMLButtonElement} */ (byId('cc-empty-drawer')),
    emptyReset: /** @type {HTMLButtonElement} */ (byId('cc-empty-reset')),
    fatal: byId('cc-fatal'),
    fatalBody: byId('cc-fatal-body'),
    fatalRetry: /** @type {HTMLButtonElement} */ (byId('cc-fatal-retry')),
    loading: byId('cc-loading'),
    statVisible: byId('cc-stat-visible'),
    statStatus: byId('cc-stat-status'),
    statHealth: byId('cc-stat-health'),
    statUpdated: byId('cc-stat-updated'),
    statSource: byId('cc-stat-source'),
    drawer: byId('cc-drawer'),
    drawerBackdrop: byId('cc-drawer-backdrop'),
    drawerList: byId('cc-drawer-list'),
    drawerSearch: /** @type {HTMLInputElement} */ (byId('cc-drawer-search')),
    drawerClose: /** @type {HTMLButtonElement} */ (byId('cc-drawer-close')),
    drawerAll: /** @type {HTMLButtonElement} */ (byId('cc-drawer-all')),
    drawerPriority: /** @type {HTMLButtonElement} */ (byId('cc-drawer-priority')),
    drawerInvert: /** @type {HTMLButtonElement} */ (byId('cc-drawer-invert')),
    drawerNone: /** @type {HTMLButtonElement} */ (byId('cc-drawer-none')),
    drawerCount: byId('cc-drawer-count'),
    offline: byId('cc-offline'),
    toast: byId('cc-toast'),
};

/** @type {{ catalogue: import('./catalogue.js').Catalogue | null, limiter: import('./limiter.js').Limiter<any> | null, tiles: Map<string, ReturnType<typeof createCameraTile>>, selectedIds: Set<string>, cameraById: Map<string, import('./regions.js').Camera>, scopeId: string, zone: string, type: string, source: string, search: string, paused: boolean, refreshMs: number, intervalId: number | null, lastRefreshAt: number, observer: IntersectionObserver | null, drawerOpen: boolean, drawerFilter: string, lastFocus: HTMLElement | null, toastTimer: number | null, viewSyncTimer: number | null, noticeAction: (() => void) | null, windyKey: string, windyBusy: boolean, initialSelection: Set<string> | null, initialScope: string, drawerBuilt: boolean }} */
const state = {
    catalogue: null,
    limiter: null,
    tiles: new Map(),
    selectedIds: new Set(),
    cameraById: new Map(),
    scopeId: '',
    zone: 'all',
    type: 'all',
    source: 'all',
    search: '',
    paused: false,
    refreshMs: 10000,
    intervalId: null,
    lastRefreshAt: 0,
    observer: null,
    drawerOpen: false,
    drawerFilter: '',
    lastFocus: null,
    toastTimer: null,
    viewSyncTimer: null,
    noticeAction: null,
    windyKey: '',
    windyBusy: false,
    initialSelection: null,
    initialScope: '',
    drawerBuilt: false,
};

const dialogs = createDialogs(el, { toast: (message) => showToast(message) });
const windyUi = createWindyUi(el, state, {
    onCatalogChanged: () => {
        rebuildSourceUi();
        render();
    },
    saveSelection: () => saveSelection(),
    toast: (message) => showToast(message),
});
const drawer = createDrawer(el, state, {
    saveSelection: () => saveSelection(),
    render: () => render(),
    toast: (message) => showToast(message),
    onGlobalScope: () => {
        state.scopeId = 'global';
        buildScopeCascade();
        buildZoneChips();
    },
});
const grid = createGridController(el, state, { onExpand: dialogs.openCamera });

/** @type {Record<string, string>} */
const SOURCE_LABELS = {
    all: 'Fuente: todas',
    cic: 'CIC Tenerife',
    laspalmas: 'Las Palmas GC',
    dgt: 'DGT',
    sct: 'SCT Cataluña',
    bcn: 'Barcelona',
    terrassa: 'Terrassa',
    andorra: 'Andorra',
    tfl: 'TfL Londres',
    caltrans: 'Caltrans',
    skyline: 'CanariasLife/Skyline',
    youtube: 'YouTube',
    windy: 'Windy',
    other: 'Otras',
};

const SOURCE_ORDER = [
    'cic',
    'laspalmas',
    'dgt',
    'sct',
    'bcn',
    'terrassa',
    'andorra',
    'tfl',
    'caltrans',
    'skyline',
    'youtube',
    'windy',
    'other',
];

const LEVEL_LABELS = {
    global: 'Global',
    country: 'País',
    region: 'Región',
    province: 'Provincia',
    island: 'Isla',
    municipality: 'Municipio',
    district: 'Distrito',
};

const ZONE_ORDER = [
    'Santa Cruz',
    'La Laguna',
    'El Rosario',
    'Tacoronte',
    'El Sauzal',
    'La Matanza',
    'Santa Úrsula',
    'Puerto de la Cruz',
    'La Orotava',
    'Los Realejos',
    'Icod',
    'El Tanque',
    'Garachico',
    'Buenavista',
    'Candelaria',
    'Güímar',
    'Fasnia',
    'Granadilla',
    'Arona',
    'Adeje',
    'Santiago del Teide',
    'Guía de Isora',
    'San Miguel',
    // La Palma
    'Santa Cruz de La Palma',
    'Los Llanos',
    'Tazacorte',
    'Barlovento',
    'San Andrés y Sauces',
    'Tijarafe',
    // La Gomera
    'San Sebastián',
    'Alajeró',
    // El Hierro
    'La Frontera',
    'Valverde',
    'El Pinar',
    // Gran Canaria
    'Las Palmas',
    'Telde',
    'San Bartolomé de Tirajana',
    'Santa Lucía de Tirajana',
    'Mogán',
    // Lanzarote y La Graciosa
    'Arrecife',
    'Teguise',
    'Yaiza',
    'Tías',
    'San Bartolomé (Lanzarote)',
    'La Graciosa',
    // Fuerteventura
    'La Oliva',
    'Puerto del Rosario',
];

/** @type {Intl.DateTimeFormat | null} */
let clockTimeFormatter = null;
/** @type {Intl.DateTimeFormat | null} */
let clockDateFormatter = null;

function startClock() {
    if (!clockTimeFormatter) {
        clockTimeFormatter = new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Atlantic/Canary',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        });
    }
    if (!clockDateFormatter) {
        clockDateFormatter = new Intl.DateTimeFormat('es-ES', {
            timeZone: 'Atlantic/Canary',
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
        });
    }
    const tick = () => {
        const now = new Date();
        el.clock.textContent = clockTimeFormatter?.format(now) ?? '--:--:--';
        el.clock.dateTime = now.toISOString();
        el.date.textContent = clockDateFormatter?.format(now) ?? '';
    };
    tick();
    setInterval(tick, 1000);
}

/**
 * @param {import('./catalogue.js').Catalogue} catalogue
 * @returns {Set<string>}
 */
function defaultSelection(catalogue) {
    const priority = catalogue.cameras
        .filter((camera) => camera.priority)
        .map((camera) => camera.id);
    if (priority.length > 0) return new Set(priority);
    return new Set(catalogue.cameras.map((camera) => camera.id));
}

/**
 * @param {import('./catalogue.js').Catalogue} catalogue
 * @returns {Set<string> | null}
 */
function restoreSelection(catalogue) {
    try {
        const raw = localStorage.getItem(catalogue.config.storageKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return null;
        // Una selección vacía es una elección válida ("Ninguna"); solo se
        // vuelve a la selección por defecto si el almacenamiento está corrupto
        // o todas las ids guardadas desaparecieron del catálogo.
        if (parsed.length === 0) return new Set();
        const existing = new Set(catalogue.cameras.map((camera) => camera.id));
        const restored = parsed.filter((id) => typeof id === 'string' && existing.has(id));
        return restored.length > 0 ? new Set(restored) : null;
    } catch {
        return null;
    }
}

function saveSelection() {
    if (!state.catalogue) return;
    try {
        localStorage.setItem(
            state.catalogue.config.storageKey,
            JSON.stringify([...state.selectedIds]),
        );
    } catch {
        /* almacenamiento bloqueado: la selección sigue en memoria */
    }
}

/**
 * Estado de los filtros (no la selección) guardado en este navegador.
 *
 * @returns {{ scopeId?: string, zone?: string, type?: string, source?: string, search?: string } | null}
 */
function restoreViewState() {
    if (!state.catalogue) return null;
    try {
        const raw = localStorage.getItem(`${state.catalogue.config.storageKey}:view`);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        return parsed;
    } catch {
        return null;
    }
}

function saveViewState() {
    if (!state.catalogue) return;
    try {
        localStorage.setItem(
            `${state.catalogue.config.storageKey}:view`,
            JSON.stringify({
                scopeId: state.scopeId,
                zone: state.zone,
                type: state.type,
                source: state.source,
                search: state.search,
            }),
        );
    } catch {
        /* almacenamiento bloqueado: los filtros siguen en memoria */
    }
}

/**
 * @param {string} zone
 * @returns {boolean}
 */
function zoneExists(zone) {
    return Boolean(
        state.catalogue?.cameras.some((camera) => camera.zone === zone) || zone === 'all',
    );
}

/**
 * @param {string} scopeId
 * @returns {boolean}
 */
function scopeExists(scopeId) {
    return Boolean(state.catalogue?.scopes.some((scope) => scope.id === scopeId));
}

/**
 * @param {string} type
 * @returns {boolean}
 */
/**
 * @param {string} source
 * @returns {boolean}
 */
function sourceExists(source) {
    if (source === 'all') return true;
    return Boolean(state.catalogue?.cameras.some((camera) => cameraSourceKey(camera) === source));
}

/**
 * @param {string} type
 * @returns {boolean}
 */
function typeExists(type) {
    return (
        type === 'all' ||
        type === 'places' ||
        type === 'live' ||
        Boolean(state.catalogue?.cameras.some((camera) => camera.type === type))
    );
}

/**
 * Resume la selección actual en el formato del parámetro `sel`.
 *
 * @returns {'default'|'all'|'none'|{ kind: 'ids', ids: string[] }}
 */
function selectionParam() {
    if (!state.catalogue) return 'default';
    const cameras = state.catalogue.cameras;
    if (cameras.length > 0 && cameras.every((camera) => state.selectedIds.has(camera.id))) {
        return 'all';
    }
    if (state.selectedIds.size === 0) return 'none';
    const priority = cameras.filter((camera) => camera.priority).map((camera) => camera.id);
    if (
        priority.length > 0 &&
        priority.length === state.selectedIds.size &&
        priority.every((id) => state.selectedIds.has(id))
    ) {
        return 'default';
    }
    return { kind: 'ids', ids: [...state.selectedIds] };
}

/**
 * @param {{ kind: string, ids?: string[] }|undefined} selection
 * @param {import('./catalogue.js').Catalogue} catalogue
 * @returns {Set<string> | null} `null` si el enlace no trae una selección válida.
 */
function resolveSelection(selection, catalogue) {
    if (!selection) return null;
    if (selection.kind === 'all') return new Set(catalogue.cameras.map((camera) => camera.id));
    if (selection.kind === 'none') return new Set();
    if (selection.kind === 'default') return defaultSelection(catalogue);
    if (selection.kind === 'ids') {
        const existing = new Set(catalogue.cameras.map((camera) => camera.id));
        const ids = (selection.ids ?? []).filter((id) => existing.has(id));
        return ids.length > 0 ? new Set(ids) : null;
    }
    return null;
}

/** Sincroniza los controles visibles con el estado (sin volver a renderizar). */
function syncViewControls() {
    el.search.value = state.search;
    buildScopeCascade();
    el.type.value = state.type;
    if (![...el.source.options].some((option) => option.value === state.source)) {
        state.source = 'all';
    }
    el.source.value = state.source;
    for (const chip of el.zones.querySelectorAll('.cc-chip')) {
        const active = (chip.getAttribute('data-zone') ?? 'all') === state.zone;
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    drawer.syncCheckboxes();
    drawer.updateSelectionButton();
    drawer.updateSelectAllButton();
    drawer.updateCount();
    drawer.updateScope();
    updateNotice();
}

/** Lleva el estado actual al hash de la URL, sin recargar ni crear historial. */

// Migración única desde el nombre antiguo del proyecto. Conserva la selección,
// los filtros, la ubicación y la clave de Windy sin reconfigurar nada.
const LEGACY_STORAGE_KEYS = [
    ['tenerife-camera-control:selection:v1', 'camera-wall:selection:v1'],
    ['tenerife-camera-control:selection:v1:view', 'camera-wall:selection:v1:view'],
    ['tenerife-camera-control:windy-key', 'camera-wall:windy-key'],
    ['tenerife-camera-control:location', 'camera-wall:location'],
];

function migrateStorageKeys() {
    try {
        for (const [oldKey, newKey] of LEGACY_STORAGE_KEYS) {
            if (localStorage.getItem(newKey) !== null) continue;
            const value = localStorage.getItem(oldKey);
            if (value !== null) localStorage.setItem(newKey, value);
        }
    } catch {
        /* almacenamiento bloqueado */
    }
}

/**
 * Aplica la vista por defecto de una ubicación (GPS/IP/ciudades conocidas).
 *
 * @param {{ countryCode?: string, lat?: number, lng?: number, label?: string }} location
 */
function applyLocationView(location) {
    if (!state.catalogue) return;
    const view = chooseDefaultView(state.catalogue.cameras, location, {
        regions: state.catalogue.regions,
        max: 36,
    });
    state.initialScope = normalizeScopeId(view.scopeId);
    state.initialSelection =
        view.ids.length > 0 ? new Set(view.ids) : defaultSelection(state.catalogue);
    state.scopeId = state.initialScope;
    state.zone = 'all';
    state.type = 'all';
    state.source = 'all';
    state.search = '';
    state.selectedIds = new Set(state.initialSelection);
    saveSelection();
    buildScopeCascade();
    buildZoneChips();
    buildTypeSelect();
    buildSourceSelect();
    if (state.drawerBuilt) drawer.build();
    syncViewControls();
    render();
    showToast(
        location.label ? `Cámaras cerca de ${location.label}.` : 'Cámaras cercanas cargadas.',
    );
}

async function locateUser() {
    if (!state.catalogue || el.locate.disabled) return;
    el.locate.disabled = true;
    el.locate.setAttribute('aria-busy', 'true');
    showToast('Detectando ubicación…');
    try {
        const location = await detectUserLocation({ force: true, allowPrompt: true });
        applyLocationView(location);
    } finally {
        el.locate.disabled = false;
        el.locate.removeAttribute('aria-busy');
    }
}

function syncViewState() {
    if (!state.catalogue) return;
    const hash = `#${encodeViewState({
        scopeId: state.scopeId,
        zone: state.zone,
        type: state.type,
        search: state.search,
        selection: selectionParam(),
    })}`;
    if (location.hash === hash) return;
    try {
        history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
    } catch {
        location.hash = hash;
    }
}

function scheduleViewSync() {
    if (state.viewSyncTimer) window.clearTimeout(state.viewSyncTimer);
    state.viewSyncTimer = window.setTimeout(() => {
        state.viewSyncTimer = null;
        syncViewState();
    }, 250);
}

/**
 * Aplica un estado de vista ya decodificado (hash o almacenamiento).
 *
 * @param {{ scopeId?: string, zone?: string, type?: string, source?: string, search?: string, selection?: { kind: string, ids?: string[] } }} view
 */
function applyViewState(view) {
    if (!state.catalogue) return;
    if (view.scopeId && scopeExists(view.scopeId)) {
        state.scopeId = normalizeScopeId(view.scopeId);
    }
    // Un enlace completo siempre lleva `sel`; la ausencia de `z`, `t` o `q`
    // significa "sin filtro", no "conserva el filtro anterior".
    state.zone = view.zone && zoneExists(view.zone) ? view.zone : 'all';
    state.type = view.type && typeExists(view.type) ? view.type : 'all';
    state.search = typeof view.search === 'string' ? view.search : '';
    const selection = resolveSelection(view.selection, state.catalogue);
    if (selection) {
        state.selectedIds = selection;
        saveSelection();
    }
    drawer.ensureScopeHasSelection();
    syncViewControls();
    render();
}

/** @returns {string} */
function rebuildSourceUi() {
    buildScopeCascade();
    buildTypeSelect();
    buildSourceSelect();
    buildZoneChips();
    if (state.drawerBuilt) drawer.build();
    drawer.updateSelectionButton();
    drawer.updateSelectAllButton();
    drawer.updateCount();
    updateResetButton();
    windyUi.updateSourcesButton();
}

/**
 * @param {string} message
 */
function showToast(message) {
    el.toast.textContent = message;
    el.toast.classList.add('is-visible');
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
        el.toast.classList.remove('is-visible');
        state.toastTimer = null;
    }, 3200);
}

function updatePhaseBadge() {
    if (!state.catalogue) return;
    el.phase.textContent = state.catalogue.config.phaseLabel;
    el.phase.title = state.catalogue.config.phaseDescription;
}

/**
 * @param {string} parentId
 * @param {string} level
 * @returns {Array<import('./regions.js').Region>}
 */
function regionChildren(parentId, level) {
    return state.catalogue.regionList
        .filter((region) => region.parent === parentId && region.level === level)
        .sort((a, b) => regionLabel(a).localeCompare(regionLabel(b), 'es'));
}

/**
 * @param {import('./regions.js').Region|undefined} region
 * @returns {string}
 */
function regionLabel(region) {
    if (!region) return '';
    if (region.shortName && /^(Todo|Toda)\b/.test(region.shortName)) return region.shortName;
    if (region.level === 'province') return region.name.replace(/^Provincia de /, '');
    return region.shortName || region.name;
}

/**
 * @param {HTMLSelectElement} select
 * @param {Array<import('./regions.js').Region>} options
 * @param {string|undefined} selectedId
 * @param {Map<string, number>} counts
 * @param {boolean} disabled
 */
function fillScopeSelect(select, options, selectedId, counts, disabled) {
    select.replaceChildren();
    if (disabled || options.length === 0) {
        const empty = document.createElement('option');
        empty.value = '';
        empty.textContent = '—';
        select.append(empty);
        select.disabled = true;
        select.hidden = true;
        return;
    }

    for (const region of options) {
        const option = document.createElement('option');
        option.value = region.id;
        const label = regionLabel(region);
        const count = counts.get(region.id) ?? 0;
        option.textContent = `${label} (${count})`;
        option.title = region.name;
        select.append(option);
    }

    select.disabled = false;
    select.hidden = false;
    select.value = options.some((region) => region.id === selectedId)
        ? String(selectedId)
        : options[0].id;
}

/**
 * Convierte un ámbito antiguo (municipio) al nivel más cercano que sigue
 * existiendo en el cascade: isla, provincia, comunidad o país.
 *
 * @param {string} scopeId
 * @returns {string}
 */
function normalizeScopeId(scopeId) {
    if (!state.catalogue) return scopeId;
    const region = state.catalogue.regions.get(scopeId);
    if (!region) return state.catalogue.config.defaultScope;
    if (['global', 'country', 'region', 'province', 'island'].includes(region.level)) {
        return scopeId;
    }

    const path = regionPathIds(scopeId, state.catalogue.regions);
    for (let index = path.length - 1; index >= 0; index -= 1) {
        const candidate = state.catalogue.regions.get(path[index]);
        if (candidate?.level === 'island') return candidate.id;
    }
    return state.catalogue.config.defaultScope;
}

function buildScopeCascade() {
    if (!state.catalogue) return;
    const counts = countCamerasByScope(
        state.catalogue.cameras,
        state.catalogue.scopes,
        state.catalogue.regions,
    );
    const path = regionPathIds(state.scopeId, state.catalogue.regions);
    /** @type {Map<string, import('./regions.js').Region>} */
    const byLevel = new Map();
    for (const id of path) {
        const region = state.catalogue.regions.get(id);
        if (region) byLevel.set(region.level, region);
    }

    const country = byLevel.get('country');
    const region = byLevel.get('region');
    const province = byLevel.get('province');
    const island = byLevel.get('island');

    const countries = state.catalogue.regionList
        .filter((item) => item.level === 'country')
        .sort((a, b) => regionLabel(a).localeCompare(regionLabel(b), 'es'));
    /** @type {Array<import('./regions.js').Region>} */
    const countryOptions = [
        { id: 'global', name: 'Global', shortName: '🌍 Global', level: 'global', parent: null },
        ...countries,
    ];
    fillScopeSelect(
        el.scopeCountry,
        countryOptions,
        state.scopeId === 'global' ? 'global' : country?.id,
        counts,
        false,
    );

    const regionOptions = country ? regionChildren(country.id, 'region') : [];
    const regionAll = country ? [{ ...country, shortName: 'Todo el país' }] : [];
    fillScopeSelect(
        el.scopeRegion,
        [...regionAll, ...regionOptions],
        region?.id ?? country?.id,
        counts,
        !country,
    );

    const provinceOptions = region ? regionChildren(region.id, 'province') : [];
    const provinceAll = region ? [{ ...region, shortName: `Toda ${regionLabel(region)}` }] : [];
    fillScopeSelect(
        el.scopeProvince,
        [...provinceAll, ...provinceOptions],
        province?.id ?? region?.id,
        counts,
        !region,
    );

    const islandOptions = province ? regionChildren(province.id, 'island') : [];
    const islandAll = province ? [{ ...province, shortName: 'Toda la provincia' }] : [];
    fillScopeSelect(
        el.scopeIsland,
        [...islandAll, ...islandOptions],
        island?.id ?? province?.id,
        counts,
        !province,
    );
}

/**
 * Aplica un ámbito desde el cascade o desde una tarjeta del dashboard.
 *
 * @param {string} scopeId
 */
function selectScope(scopeId) {
    state.scopeId = normalizeScopeId(scopeId);
    buildScopeCascade();
    buildZoneChips();
    drawer.ensureScopeHasSelection(true);
    drawer.updateScope();
    drawer.updateSelectAllButton();
    render();
}

/**
 * Ámbito común más específico de un conjunto de cámaras.
 *
 * @param {import('./regions.js').Camera[]} cameras
 * @returns {string}
 */
function commonScopeForCameras(cameras) {
    if (!state.catalogue || cameras.length === 0) return '';
    const paths = cameras.map((camera) => regionPathIds(camera.regionId, state.catalogue.regions));
    let common = '';
    for (let index = 0; index < paths[0].length; index += 1) {
        const id = paths[0][index];
        if (paths.every((path) => path[index] === id)) common = id;
        else break;
    }
    return common;
}

function updateScopeCards() {
    if (!state.catalogue) return;
    const current = state.catalogue.regions.get(state.scopeId);
    if (!current) {
        el.scopeCards.hidden = true;
        el.scopeCards.replaceChildren();
        return;
    }

    const childLevels = /** @type {Record<string, string>} */ ({
        global: 'country',
        country: 'region',
        region: 'province',
        province: 'island',
    });
    const childLevel = childLevels[current.level];
    const children = childLevel ? regionChildren(current.id, childLevel) : [];
    if (children.length === 0) {
        el.scopeCards.hidden = true;
        el.scopeCards.replaceChildren();
        return;
    }

    const counts = countCamerasByScope(
        state.catalogue.cameras,
        state.catalogue.scopes,
        state.catalogue.regions,
    );
    el.scopeCards.replaceChildren();
    for (const child of children) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cc-scope-card';
        button.dataset.scopeId = child.id;
        const name = document.createElement('span');
        name.textContent = regionLabel(child);
        const count = document.createElement('strong');
        count.textContent = String(counts.get(child.id) ?? 0);
        const level = document.createElement('small');
        level.textContent = LEVEL_LABELS[child.level] ?? child.level;
        button.append(name, count, level);
        button.addEventListener('click', () => selectScope(child.id));
        el.scopeCards.append(button);
    }
    el.scopeCards.hidden = false;
}

function buildZoneChips() {
    if (!state.catalogue) return;
    // Solo las zonas del ámbito activo: al pasar de Tenerife a Canarias no
    // tiene sentido enseñar 45 chips de municipios de otras islas.
    const scoped = filterCameras(
        state.catalogue.cameras,
        { scopeId: state.scopeId },
        state.catalogue.regions,
    );
    const counts = new Map();
    for (const camera of scoped) {
        counts.set(camera.zone, (counts.get(camera.zone) ?? 0) + 1);
    }
    const zones = [...counts.keys()];
    // Municipios de más a menos cámaras; el orden geográfico solo desempata.
    zones.sort((a, b) => {
        const diff = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
        if (diff !== 0) return diff;
        const ai = ZONE_ORDER.indexOf(a);
        const bi = ZONE_ORDER.indexOf(b);
        if (ai === -1 && bi === -1) return a.localeCompare(b, 'es');
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
    });

    if (state.zone !== 'all' && !zones.includes(state.zone)) state.zone = 'all';

    el.zones.replaceChildren();
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'cc-chip';
    all.dataset.zone = 'all';
    all.textContent = 'Todas las zonas';
    el.zones.append(all);

    for (const zone of zones) {
        const count = counts.get(zone) ?? 0;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cc-chip';
        button.dataset.zone = zone;
        button.append(document.createTextNode(zone));
        const badge = document.createElement('span');
        badge.className = 'cc-chip-count';
        badge.textContent = String(count);
        button.append(badge);
        el.zones.append(button);
    }

    for (const chip of el.zones.querySelectorAll('.cc-chip')) {
        const active = (chip.getAttribute('data-zone') ?? 'all') === state.zone;
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
}

function buildTypeSelect() {
    if (!state.catalogue) return;
    const counts = new Map();
    for (const camera of state.catalogue.cameras) {
        counts.set(camera.type, (counts.get(camera.type) ?? 0) + 1);
    }
    const order = ['traffic', 'city', 'beach', 'port', 'nature', 'sport', 'panoramic', 'airport'];
    const types = [...counts.keys()].sort((a, b) => {
        const ai = order.indexOf(a);
        const bi = order.indexOf(b);
        if (ai === -1 && bi === -1) return a.localeCompare(b, 'es');
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
    });

    const total = state.catalogue.cameras.length;
    const placesCount = state.catalogue.cameras.filter(
        (camera) => camera.type !== 'traffic',
    ).length;

    el.type.replaceChildren();
    const all = document.createElement('option');
    all.value = 'all';
    all.textContent = `${cameraTypeIcon('all')} Tipo: todos (${total})`;
    all.title = `Todos los tipos (${total})`;
    el.type.append(all);

    const places = document.createElement('option');
    places.value = 'places';
    places.textContent = `${cameraTypeIcon('places')} Solo lugares (${placesCount})`;
    places.title = `Todo menos carreteras (${placesCount})`;
    el.type.append(places);

    const liveCount = state.catalogue.cameras.filter((camera) => isLiveCamera(camera)).length;
    const live = document.createElement('option');
    live.value = 'live';
    live.textContent = `${cameraTypeIcon('live')} Solo vídeo en directo (${liveCount})`;
    live.title = `Cámaras con vídeo o iframe en directo (${liveCount})`;
    el.type.append(live);

    for (const type of types) {
        const option = document.createElement('option');
        option.value = type;
        const label = CAMERA_TYPE_LABELS[type] ?? type;
        const count = counts.get(type) ?? 0;
        option.textContent = `${cameraTypeIcon(type)} ${label} (${count})`;
        option.title = `${label} (${count})`;
        el.type.append(option);
    }
    if (![...el.type.options].some((option) => option.value === state.type)) {
        state.type = 'all';
    }
    el.type.value = state.type;
}

function buildSourceSelect() {
    if (!state.catalogue) return;
    const counts = new Map();
    for (const camera of state.catalogue.cameras) {
        const key = cameraSourceKey(camera);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    el.source.replaceChildren();
    const all = document.createElement('option');
    all.value = 'all';
    all.textContent = `${SOURCE_LABELS.all} (${state.catalogue.cameras.length})`;
    el.source.append(all);

    for (const key of SOURCE_ORDER) {
        const count = counts.get(key) ?? 0;
        if (count === 0) continue;
        const option = document.createElement('option');
        option.value = key;
        option.textContent = `${SOURCE_LABELS[key]} (${count})`;
        el.source.append(option);
    }

    if (![...el.source.options].some((option) => option.value === state.source)) {
        state.source = 'all';
    }
    el.source.value = state.source;
}

function buildIntervalSelect() {
    if (!state.catalogue) return;
    el.interval.replaceChildren();
    for (const ms of state.catalogue.config.refreshOptionsMs) {
        const option = document.createElement('option');
        option.value = String(ms);
        option.textContent = `${Math.round(ms / 1000)} s`;
        el.interval.append(option);
    }
    el.interval.value = String(state.refreshMs);
}

function updateResetButton() {
    if (!state.catalogue) return;
    const active =
        Boolean(state.search) ||
        state.zone !== 'all' ||
        state.type !== 'all' ||
        state.source !== 'all' ||
        state.scopeId !== (state.initialScope || state.catalogue.config.defaultScope);
    el.reset.hidden = !active;
}

/**
 * @param {string} title
 * @param {string} body
 * @param {{ drawer?: boolean, reset?: boolean }} [actions]
 */
function setEmpty(title, body, actions = {}) {
    el.emptyTitle.textContent = title;
    el.emptyBody.textContent = body;
    el.emptyDrawer.hidden = !actions.drawer;
    el.emptyReset.hidden = !actions.reset;
    el.empty.hidden = false;
    el.grid.hidden = true;
}

function hideEmpty() {
    el.empty.hidden = true;
    el.grid.hidden = false;
}

function resetToDefaults() {
    if (!state.catalogue) return;
    state.search = '';
    el.search.value = '';
    state.zone = 'all';
    state.type = 'all';
    state.source = 'all';
    el.type.value = 'all';
    el.source.value = 'all';
    for (const chip of el.zones.querySelectorAll('.cc-chip')) {
        const active = chip.getAttribute('data-zone') === 'all';
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    state.scopeId = state.initialScope || state.catalogue.config.defaultScope;
    buildScopeCascade();
    state.selectedIds =
        state.initialSelection && state.initialSelection.size > 0
            ? new Set(state.initialSelection)
            : defaultSelection(state.catalogue);
    saveSelection();
    drawer.syncCheckboxes();
    drawer.updateSelectionButton();
    drawer.updateSelectAllButton();
    drawer.updateCount();
    drawer.updateScope();
    updateNotice();
    render();
}

function updateNotice() {
    if (!state.catalogue) return;
    const config = state.catalogue.config;
    const ingest = config.ingestScope;
    const scope = state.scopeId;
    const ingestRegion = ingest ? state.catalogue.regions.get(ingest) : null;
    const ingestName = ingestRegion?.shortName || ingestRegion?.name || ingest;
    const phase = config.phaseLabel || `Fase ${config.phase}`;
    const scopeCameras = filterCameras(
        state.catalogue.cameras,
        { scopeId: scope },
        state.catalogue.regions,
    ).length;
    let message = '';

    if (ingest && scope !== ingest) {
        if (isRegionWithin(ingest, scope, state.catalogue.regions)) {
            message = `${phase}: la ingesta está limitada a ${ingestName}. Este ámbito la incluye; las cámaras de otros municipios se añadirán en la siguiente fase.`;
        } else if (isRegionWithin(scope, ingest, state.catalogue.regions)) {
            if (scopeCameras === 0) {
                message = `Este ámbito todavía no tiene cámaras ingestadas. ${phase} cubre ${ingestName}.`;
            }
        } else {
            message =
                'Sin cámaras ingestadas en este ámbito. La siguiente fase habilitará la expansión a Canarias, España y global.';
        }
    }

    if (!message && scope === 'es-ml' && scopeCameras === 0) {
        message =
            'Melilla está en el catálogo, pero todavía no hay una cámara pública con reutilización clara. Se añadirá cuando exista una fuente verificada.';
    }

    let action = null;

    // Si hay un filtro activo y la selección deja cámaras fuera, se ofrece
    // añadirlas en un clic. Sin esto, elegir "Adeje" con la selección por
    // defecto parece que solo tiene una cámara.
    const filtering =
        state.zone !== 'all' ||
        state.type !== 'all' ||
        state.source !== 'all' ||
        Boolean(state.search);
    if (!message && filtering) {
        const candidates = filterCameras(
            state.catalogue.cameras,
            {
                scopeId: scope,
                search: state.search,
                zone: state.zone,
                type: state.type,
            },
            state.catalogue.regions,
        );
        const selected = candidates.filter((camera) => state.selectedIds.has(camera.id)).length;
        const missing = candidates.length - selected;
        if (missing > 0) {
            message = `${candidates.length} cámara${candidates.length === 1 ? '' : 's'} coinciden con el filtro; ${selected} ${selected === 1 ? 'está seleccionada' : 'están seleccionadas'}.`;
            action = {
                label: `Añadir ${missing}`,
                run: () => {
                    const next = new Set(state.selectedIds);
                    for (const camera of candidates) next.add(camera.id);
                    drawer.applySelection(next);
                    showToast(
                        `${missing} cámara${missing === 1 ? '' : 's'} añadida${missing === 1 ? '' : 's'} al muro.`,
                    );
                },
            };
        }
    }

    state.noticeAction = action?.run ?? null;
    el.noticeText.textContent = message;
    el.noticeAction.textContent = action?.label ?? '';
    el.noticeAction.hidden = !action;
    el.notice.hidden = !message;
}

function render() {
    if (!state.catalogue) return;
    const cameras = sortCamerasForWall(
        filterCameras(
            state.catalogue.cameras,
            {
                scopeId: state.scopeId,
                search: state.search,
                zone: state.zone,
                type: state.type,
                source: state.source,
                selectedIds: state.selectedIds,
            },
            state.catalogue.regions,
        ),
    );

    grid.reconcileTiles(cameras);
    drawer.updateScope();
    grid.updateCounts(cameras);
    updateNotice();
    updateScopeCards();

    if (cameras.length === 0) {
        if (state.selectedIds.size === 0) {
            setEmpty(
                'No hay cámaras seleccionadas',
                'Abre el panel de cámaras para elegir qué feeds quieres mantener en el muro.',
                { drawer: true, reset: true },
            );
        } else if (state.search || state.zone !== 'all' || state.type !== 'all') {
            setEmpty(
                'Ninguna cámara coincide',
                'Prueba con otro término de búsqueda o cambia el filtro de zona o tipo.',
                { drawer: false, reset: true },
            );
        } else {
            setEmpty(
                'Sin cámaras en este ámbito',
                'Selecciona otro ámbito en la barra superior o restablece los filtros para volver al ámbito de la fase actual.',
                { drawer: false, reset: true },
            );
        }
    } else {
        hideEmpty();
    }

    saveViewState();
    scheduleViewSync();
    updateResetButton();
    grid.layout();
}

function toggleFullscreen() {
    if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
    } else {
        document.documentElement.requestFullscreen().catch(() => {
            showToast('El navegador no permite pantalla completa en este contexto.');
        });
    }
}

function updateFullscreenButton() {
    const active = Boolean(document.fullscreenElement);
    const label = active ? 'Salir de pantalla completa' : 'Pantalla completa';
    el.fullscreen.classList.toggle('is-active', active);
    el.fullscreen.title = label;
    el.fullscreen.setAttribute('aria-label', label);
    el.fullscreen.setAttribute('aria-pressed', active ? 'true' : 'false');
    const sr = el.fullscreen.querySelector('.cc-sr-only');
    if (sr) sr.textContent = label;
    dialogs.syncFullscreenButton();
}

/**
 * Copia (o comparte) un enlace que reproduce el ámbito, los filtros y la
 * selección actuales. El hash ya está sincronizado, así que el enlace es
 * exactamente lo que se está viendo.
 */
async function shareView() {
    syncViewState();
    const url = location.href;
    const title = 'Centro de control · Tenerife';
    try {
        if (navigator.share) {
            await navigator.share({ title, url });
            return;
        }
    } catch (error) {
        // Cancelar la hoja de compartir no es un fallo.
        if (error instanceof Error && error.name === 'AbortError') return;
    }
    try {
        await navigator.clipboard.writeText(url);
        showToast('Enlace de esta vista copiado.');
    } catch {
        window.prompt('Copia el enlace de esta vista:', url);
    }
}

function bindEvents() {
    for (const select of [el.scopeCountry, el.scopeRegion, el.scopeProvince, el.scopeIsland]) {
        select.addEventListener('change', () => {
            if (!select.value) return;
            selectScope(select.value);
        });
    }

    el.zones.addEventListener('click', (event) => {
        const target = /** @type {HTMLElement | null} */ (
            event.target instanceof Element ? event.target.closest('.cc-chip') : null
        );
        if (!target) return;
        state.zone = target.dataset.zone ?? 'all';
        for (const chip of el.zones.querySelectorAll('.cc-chip')) {
            const active = chip === target;
            chip.classList.toggle('is-active', active);
            chip.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
        render();
    });

    let searchTimer = 0;
    el.search.addEventListener('input', () => {
        window.clearTimeout(searchTimer);
        searchTimer = window.setTimeout(() => {
            state.search = el.search.value;
            render();
        }, 120);
    });

    el.refresh.addEventListener('click', () => {
        grid.refreshVisible(true);
        showToast('Solicitada una actualización de las cámaras.');
    });

    el.reset.addEventListener('click', resetToDefaults);
    el.locate.addEventListener('click', () => void locateUser());

    el.pause.addEventListener('click', () => grid.setPaused(!state.paused));

    el.source.addEventListener('change', () => {
        state.source = el.source.value || 'all';
        if (state.source !== 'all' && state.catalogue) {
            const sourceCameras = state.catalogue.cameras.filter(
                (camera) => cameraSourceKey(camera) === state.source,
            );
            const next = new Set(state.selectedIds);
            for (const camera of sourceCameras) next.add(camera.id);
            state.selectedIds = next;
            saveSelection();
            drawer.syncCheckboxes();
            drawer.updateSelectionButton();
            drawer.updateSelectAllButton();
            drawer.updateCount();

            const inScope = sourceCameras.filter((camera) =>
                isCameraInScope(camera, state.scopeId, state.catalogue.regions),
            );
            if (inScope.length === 0 && sourceCameras.length > 0) {
                const common = commonScopeForCameras(sourceCameras);
                if (common) {
                    state.scopeId = common;
                    buildScopeCascade();
                    buildZoneChips();
                }
            }
        }
        render();
    });

    el.type.addEventListener('change', () => {
        state.type = el.type.value || 'all';
        if (state.type === 'live' && state.catalogue) {
            const live = state.catalogue.cameras.filter((camera) => isLiveCamera(camera));
            // Las 7 cámaras de vídeo están repartidas por varias islas. Si el
            // ámbito actual deja alguna fuera, se abre Canarias para que el
            // filtro "Solo vídeo" no muestre solo el aeropuerto de Tenerife.
            if (
                live.length > 0 &&
                !live.every((camera) =>
                    isCameraInScope(camera, state.scopeId, state.catalogue.regions),
                )
            ) {
                state.scopeId = 'es-cn';
                buildScopeCascade();
                buildZoneChips();
            }
            const next = new Set(state.selectedIds);
            for (const camera of live) next.add(camera.id);
            state.selectedIds = next;
            saveSelection();
            drawer.syncCheckboxes();
            drawer.updateSelectionButton();
            drawer.updateSelectAllButton();
            drawer.updateCount();
        }
        render();
    });

    el.selectAll.addEventListener('click', drawer.toggleSelectAll);

    el.interval.addEventListener('change', () => {
        const next = Number(el.interval.value);
        if (!Number.isFinite(next) || next < 1000) return;
        state.refreshMs = next;
        grid.restartLoop();
        showToast(`Refresco cada ${Math.round(next / 1000)} s.`);
    });

    el.cameras.addEventListener('click', drawer.open);
    el.drawerClose.addEventListener('click', drawer.close);
    el.drawerBackdrop.addEventListener('click', drawer.close);
    el.fullscreen.addEventListener('click', toggleFullscreen);
    el.share.addEventListener('click', () => void shareView());
    el.sources.addEventListener('click', windyUi.openSources);
    el.sourcesClose.addEventListener('click', windyUi.closeSources);
    el.windySave.addEventListener('click', windyUi.saveKeyFromDialog);
    el.windyClear.addEventListener('click', windyUi.clearKeyFromDialog);
    el.info.addEventListener('click', dialogs.openInfo);
    el.infoClose.addEventListener('click', dialogs.closeInfo);
    el.videoClose.addEventListener('click', dialogs.closeCamera);
    el.videoRefresh.addEventListener('click', dialogs.refreshSnapshot);
    el.videoFullscreen.addEventListener('click', dialogs.toggleFullscreen);
    document.addEventListener('fullscreenchange', updateFullscreenButton);

    el.emptyDrawer.addEventListener('click', drawer.open);
    el.emptyReset.addEventListener('click', resetToDefaults);
    el.noticeAction.addEventListener('click', () => state.noticeAction?.());
    el.fatalRetry.addEventListener('click', () => location.reload());

    el.drawerSearch.addEventListener('input', () => {
        state.drawerFilter = el.drawerSearch.value;
        drawer.filter();
    });

    el.drawerAll.addEventListener('click', () => {
        if (!state.catalogue) return;
        drawer.applySelection(state.catalogue.cameras.map((camera) => camera.id));
    });
    el.drawerPriority.addEventListener('click', () => {
        if (!state.catalogue) return;
        drawer.applySelection(defaultSelection(state.catalogue));
    });
    el.drawerNone.addEventListener('click', () => drawer.applySelection([]));
    el.drawerInvert.addEventListener('click', () => {
        if (!state.catalogue) return;
        drawer.applySelection(
            state.catalogue.cameras
                .filter((camera) => !state.selectedIds.has(camera.id))
                .map((camera) => camera.id),
        );
    });

    document.addEventListener('keydown', (event) => {
        const target = event.target;
        const typing =
            target instanceof HTMLInputElement ||
            target instanceof HTMLTextAreaElement ||
            target instanceof HTMLSelectElement;
        if (state.drawerOpen && event.key === 'Tab') {
            const focusables = /** @type {HTMLElement[]} */ (
                [
                    ...el.drawer.querySelectorAll(
                        'button:not([disabled]), input:not([disabled]), a[href], select:not([disabled]), [tabindex]:not([tabindex="-1"])',
                    ),
                ].filter((node) => node instanceof HTMLElement && node.offsetParent !== null)
            );
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (first && last) {
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
            return;
        }
        if (event.key === 'Escape') {
            if (state.drawerOpen) {
                drawer.close();
                return;
            }
            if (state.search) {
                state.search = '';
                el.search.value = '';
                render();
            }
            return;
        }
        if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key === '/') {
            event.preventDefault();
            el.search.focus();
        } else if (event.key.toLowerCase() === 'p') {
            event.preventDefault();
            grid.setPaused(!state.paused);
        } else if (event.key.toLowerCase() === 'f') {
            event.preventDefault();
            toggleFullscreen();
        } else if (event.key.toLowerCase() === 'r') {
            event.preventDefault();
            grid.refreshVisible(true);
            showToast('Actualizando todas las cámaras visibles…');
        }
    });

    window.addEventListener('online', () => {
        el.offline.hidden = true;
        grid.refreshVisible();
    });
    window.addEventListener('offline', () => {
        el.offline.hidden = false;
    });
    window.addEventListener('hashchange', () => {
        const view = decodeViewState(location.hash);
        if (view) applyViewState(view);
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            grid.scheduleLayout();
            grid.refreshVisible();
        }
    });

    window.addEventListener('resize', () => grid.scheduleLayout());
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(() => grid.scheduleLayout()).observe(el.wall);
    }
    window.addEventListener('orientationchange', () => grid.scheduleLayout());
}

async function init() {
    migrateStorageKeys();
    startClock();
    bindEvents();
    el.offline.hidden = navigator.onLine;
    el.loading.hidden = false;
    el.fatal.hidden = true;

    if (location.protocol === 'file:') {
        el.loading.hidden = true;
        el.grid.hidden = true;
        el.empty.hidden = true;
        el.fatal.hidden = false;
        el.fatalBody.textContent =
            'Abre la página desde el servidor local (http://127.0.0.1:8091/), no como archivo file://. El catálogo de cámaras se carga por fetch y el navegador lo bloquea en file://.';
        return;
    }

    try {
        const catalogue = await loadCatalogue();
        state.catalogue = catalogue;
        state.cameraById = new Map(catalogue.cameras.map((camera) => [camera.id, camera]));
        state.limiter = createLimiter(catalogue.config.maxConcurrentLoads);
        state.refreshMs = catalogue.config.defaultRefreshMs;
        state.windyKey = windyUi.readKey();

        // La primera visita elige cámaras cercanas (GPS/IP) o ciudades
        // conocidas si el visitante está fuera de España.
        const userLocation = await detectUserLocation();
        const defaultView = chooseDefaultView(catalogue.cameras, userLocation, {
            regions: catalogue.regions,
            max: 36,
        });
        state.initialScope = normalizeScopeId(defaultView.scopeId);
        state.initialSelection =
            defaultView.ids.length > 0 ? new Set(defaultView.ids) : defaultSelection(catalogue);

        // Prioridad: enlace compartido > estado guardado > ubicación > Tenerife.
        const fromHash = decodeViewState(location.hash);
        const storedView = restoreViewState();
        const initial = fromHash ?? storedView ?? {};
        const hashSelection = resolveSelection(fromHash?.selection, catalogue);
        const storedSelection = restoreSelection(catalogue);
        state.scopeId =
            initial.scopeId && catalogue.scopes.some((scope) => scope.id === initial.scopeId)
                ? normalizeScopeId(initial.scopeId)
                : hashSelection || storedSelection
                  ? catalogue.config.defaultScope
                  : state.initialScope;
        state.zone =
            initial.zone && catalogue.cameras.some((camera) => camera.zone === initial.zone)
                ? initial.zone
                : 'all';
        state.type =
            initial.type &&
            (initial.type === 'all' ||
                initial.type === 'places' ||
                catalogue.cameras.some((camera) => camera.type === initial.type))
                ? initial.type
                : 'all';
        state.search = typeof initial.search === 'string' ? initial.search : '';
        state.source = initial.source && sourceExists(initial.source) ? initial.source : 'all';
        state.selectedIds =
            hashSelection ??
            storedSelection ??
            state.initialSelection ??
            defaultSelection(catalogue);
        drawer.ensureScopeHasSelection();

        updatePhaseBadge();
        buildScopeCascade();
        buildZoneChips();
        buildTypeSelect();
        buildSourceSelect();
        buildIntervalSelect();
        drawer.updateSelectionButton();
        drawer.updateSelectAllButton();
        drawer.updateCount();
        updateNotice();
        syncViewControls();
        windyUi.updateSourcesButton();

        if ('IntersectionObserver' in window) {
            state.observer = new IntersectionObserver(
                (entries) => {
                    for (const entry of entries) {
                        const id = /** @type {HTMLElement} */ (entry.target).dataset.cameraId;
                        if (!id) continue;
                        state.tiles.get(id)?.setVisible(entry.isIntersecting);
                    }
                },
                { root: el.main, rootMargin: '200px 0px', threshold: 0.01 },
            );
        }

        el.loading.hidden = true;
        render();
        // IntersectionObserver arranca solo las cámaras visibles. Si no existe
        // o no llegó a notificar, se hace una pasada de emergencia para que el
        // muro no quede en blanco.
        if (!state.observer) {
            grid.refreshVisible();
        } else {
            window.setTimeout(() => {
                const anyActive = [...state.tiles.values()].some(
                    (tile) => tile.getState().status !== 'idle',
                );
                if (!anyActive) grid.refreshVisible();
            }, 1200);
        }
        grid.restartLoop();
        updateFullscreenButton();
        if (state.windyKey) void windyUi.connect(state.windyKey, { silent: true });

        if (catalogue.dropped.length > 0) {
            console.info(
                `Puerta de ingesta Fase ${catalogue.config.phase}: ${catalogue.dropped.length} cámara(s) fuera de ${catalogue.config.ingestScope}.`,
            );
        }
        window.setTimeout(() => grid.layout(), 0);
    } catch (error) {
        el.loading.hidden = true;
        el.grid.hidden = true;
        el.empty.hidden = true;
        el.fatal.hidden = false;
        const detail =
            error instanceof Error ? error.message : 'Error desconocido al cargar el catálogo.';
        el.fatalBody.textContent = `${detail} Si usas un bloqueador (AdGuard/uBlock), permite este origen y recarga.`;
        console.error('No se pudo cargar el centro de control:', error);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
    init();
}
