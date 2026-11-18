/**
 * Estado de la vista en la URL y en el almacenamiento local.
 *
 * Módulo puro (sin DOM) para poder probarlo en Node. El formato vive en el
 * hash —`#s=…&z=…&t=…&q=…&sel=…`— y no en la query, para que funcione igual
 * con cualquier servidor estático y no rompa el enrutado de `/security/`.
 *
 * @module camera-wall/viewstate
 */

const SELECTION_DEFAULT = 'default';
const SELECTION_ALL = 'all';
const SELECTION_NONE = 'none';
const SELECTION_IDS_PREFIX = 'ids:';
const MAX_IDS = 500;

/**
 * @typedef {'default'|'all'|'none'|'ids'} SelectionKind
 * @typedef {{ kind: SelectionKind, ids?: string[] }} SelectionState
 * @typedef {Object} ViewState
 * @property {string} [scopeId]
 * @property {string} [zone]
 * @property {string} [type]
 * @property {string} [source]
 * @property {string} [search]
 * @property {SelectionState} [selection]
 */

/**
 * Serializa una selección al parámetro `sel`.
 *
 * @param {SelectionState|string|null|undefined} selection
 * @returns {string}
 */
export function encodeSelection(selection) {
    if (!selection) return SELECTION_DEFAULT;
    if (typeof selection === 'string') {
        if (selection === SELECTION_ALL || selection === SELECTION_NONE) return selection;
        return SELECTION_DEFAULT;
    }
    if (selection.kind === 'all') return SELECTION_ALL;
    if (selection.kind === 'none') return SELECTION_NONE;
    if (selection.kind === 'ids') {
        const ids = [
            ...new Set((selection.ids ?? []).filter((id) => typeof id === 'string' && id)),
        ];
        if (ids.length === 0) return SELECTION_NONE;
        return `${SELECTION_IDS_PREFIX}${ids.slice(0, MAX_IDS).join(',')}`;
    }
    return SELECTION_DEFAULT;
}

/**
 * @param {string|null} value
 * @returns {SelectionState|undefined}
 */
export function decodeSelection(value) {
    if (!value) return undefined;
    if (value === SELECTION_ALL) return { kind: 'all' };
    if (value === SELECTION_NONE) return { kind: 'none' };
    if (value === SELECTION_DEFAULT) return { kind: 'default' };
    if (value.startsWith(SELECTION_IDS_PREFIX)) {
        const ids = value
            .slice(SELECTION_IDS_PREFIX.length)
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean)
            .slice(0, MAX_IDS);
        return ids.length > 0 ? { kind: 'ids', ids } : undefined;
    }
    return undefined;
}

/**
 * Codifica el estado de la vista como cadena de hash (sin `#`).
 *
 * @param {{
 *   scopeId?: string,
 *   zone?: string,
 *   type?: string,
 *   source?: string,
 *   search?: string,
 *   selection?: SelectionState|string|null
 * }} view
 * @returns {string}
 */
export function encodeViewState(view = {}) {
    const params = new URLSearchParams();
    if (view.scopeId) params.set('s', view.scopeId);
    if (view.zone && view.zone !== 'all') params.set('z', view.zone);
    if (view.type && view.type !== 'all') params.set('t', view.type);
    if (view.source && view.source !== 'all') params.set('src', view.source);
    const search = String(view.search ?? '').trim();
    if (search) params.set('q', search);
    // `sel` va siempre: así un enlace compartido no depende de lo que el
    // navegador de destino tenga guardado en localStorage.
    params.set('sel', encodeSelection(view.selection));
    return params.toString();
}

/**
 * Lee un hash (con o sin `#`). Devuelve `null` si no hay nada reconocible,
 * para no pisar el estado guardado con un ancla cualquiera.
 *
 * @param {string|null|undefined} raw
 * @returns {ViewState|null}
 */
export function decodeViewState(raw) {
    const text = String(raw ?? '').replace(/^#/, '');
    if (!text) return null;

    let params;
    try {
        params = new URLSearchParams(text);
    } catch {
        return null;
    }

    /** @type {ViewState} */
    const view = {};
    const scopeId = params.get('s');
    if (scopeId) view.scopeId = scopeId;
    const zone = params.get('z');
    if (zone) view.zone = zone;
    const type = params.get('t');
    if (type) view.type = type;
    const source = params.get('src');
    if (source) view.source = source;
    const search = params.get('q');
    if (search) view.search = search;
    const selection = decodeSelection(params.get('sel'));
    if (selection) view.selection = selection;

    return Object.keys(view).length > 0 ? view : null;
}
