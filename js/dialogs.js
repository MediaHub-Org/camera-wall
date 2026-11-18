/**
 * Los diálogos del muro: la cámara ampliada (`cc-video-dialog`) y el ⓘ de
 * información (`cc-info-dialog`).
 *
 * Es el primer trozo de `main.js` con DOM propio que sale a un módulo. No
 * conoce el estado del muro: `openCamera()` recibe la cámara ya elegida y todo
 * lo demás (filtros, selección, rejilla) se queda en `main.js`. El único
 * callback que necesita es `toast`, para avisar cuando una cámara no tiene
 * señal.
 *
 * @module camera-wall/dialogs
 */

import { pickSignal } from './catalogue.js';

/**
 * @param {string} url
 * @returns {string}
 */
function cacheBust(url) {
    try {
        const next = new URL(url);
        next.searchParams.set('t', String(Date.now()));
        return next.toString();
    } catch {
        return url;
    }
}

/**
 * @param {Record<string, any>} el  el mapa de elementos de `main.js`
 * @param {{ toast: (message: string) => void }} options
 */
export function createDialogs(el, { toast }) {
    /** @type {import('./regions.js').Camera | null} */
    let camera = null;
    let openedAt = 0;

    function syncFullscreenButton() {
        const active =
            Boolean(document.fullscreenElement) ||
            el.videoDialog.classList.contains('is-maximized');
        const label = active ? 'Salir de pantalla completa' : 'Pantalla completa';
        el.videoFullscreen.classList.toggle('is-active', active);
        el.videoFullscreen.title = label;
        el.videoFullscreen.setAttribute('aria-label', label);
        el.videoFullscreen.setAttribute('aria-pressed', active ? 'true' : 'false');
        const sr = el.videoFullscreen.querySelector('.cc-sr-only');
        if (sr) sr.textContent = label;
    }

    /**
     * @param {import('./regions.js').Camera} next
     */
    function openCamera(next) {
        const signal = pickSignal(next);
        if (!signal) {
            toast('Esta cámara no tiene señal.');
            return;
        }

        camera = next;
        openedAt = Date.now();
        el.videoTitle.textContent = next.name;
        el.videoBody.replaceChildren();
        const isSnapshot = signal.kind === 'snapshot';
        el.videoDialog.classList.toggle('is-photo', isSnapshot);
        el.videoRefresh.hidden = !isSnapshot;

        if (isSnapshot) {
            const image = document.createElement('img');
            image.className = 'cc-video-image';
            image.alt = `Cámara ${next.name}`;
            image.src = cacheBust(signal.src);
            image.referrerPolicy = 'no-referrer';
            el.videoBody.append(image);
        } else if (signal.kind === 'hls') {
            const video = document.createElement('video');
            video.controls = true;
            video.autoplay = true;
            video.muted = true;
            video.playsInline = true;
            video.src = signal.src;
            el.videoBody.append(video);
        } else {
            const iframe = document.createElement('iframe');
            iframe.src = signal.src;
            iframe.title = next.name;
            iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
            iframe.allowFullscreen = true;
            iframe.referrerPolicy = 'strict-origin-when-cross-origin';
            el.videoBody.append(iframe);
        }

        el.videoMeta.replaceChildren(
            document.createTextNode(
                `${next.location.municipality} · ${next.source?.name ?? 'fuente pública'} · `,
            ),
        );
        if (next.source?.url) {
            const link = document.createElement('a');
            link.href = next.source.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = 'Abrir fuente';
            el.videoMeta.append(link);
        }

        el.videoDialog.classList.remove('is-maximized');
        if (!el.videoDialog.open) el.videoDialog.showModal();
        syncFullscreenButton();
        el.videoClose.focus();
    }

    function refreshSnapshot() {
        if (!camera) return;
        const signal = pickSignal(camera);
        if (!signal || signal.kind !== 'snapshot') return;
        const image = /** @type {HTMLImageElement | null} */ (
            el.videoBody.querySelector('img.cc-video-image')
        );
        if (image) image.src = cacheBust(signal.src);
    }

    function closeCamera() {
        if (el.videoDialog.open) el.videoDialog.close();
        if (document.fullscreenElement === el.videoDialog) {
            document.exitFullscreen().catch(() => {});
        }
        el.videoDialog.classList.remove('is-maximized', 'is-photo');
        el.videoRefresh.hidden = true;
        camera = null;
        el.videoBody.replaceChildren();
        syncFullscreenButton();
    }

    /**
     * Pantalla completa del vídeo. Si el navegador no permite la Fullscreen
     * API (por ejemplo en algunos navegadores móviles), el diálogo se maximiza
     * con CSS y sigue ocupando toda la pantalla.
     */
    function toggleFullscreen() {
        if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => {});
            return;
        }
        if (el.videoDialog.classList.contains('is-maximized')) {
            el.videoDialog.classList.remove('is-maximized');
            syncFullscreenButton();
            return;
        }
        if (typeof el.videoDialog.requestFullscreen !== 'function') {
            el.videoDialog.classList.add('is-maximized');
            syncFullscreenButton();
            return;
        }
        el.videoDialog.requestFullscreen().catch(() => {
            el.videoDialog.classList.add('is-maximized');
            syncFullscreenButton();
        });
    }

    // El diálogo se limpia solo al cerrarse: ni `main.js` ni el botón de
    // cerrar tienen que acordarse de reiniciar el vídeo.
    el.videoDialog.addEventListener('close', () => {
        el.videoDialog.classList.remove('is-maximized', 'is-photo');
        el.videoRefresh.hidden = true;
        camera = null;
        el.videoBody.replaceChildren();
        syncFullscreenButton();
    });

    // Un doble clic en una foto abre el diálogo con el primer clic; el
    // segundo no debe cerrarlo al caer sobre el fondo.
    el.videoDialog.addEventListener('click', (event) => {
        if (event.target === el.videoDialog && Date.now() - openedAt > 500) closeCamera();
    });

    function openInfo() {
        if (!el.infoDialog.open) el.infoDialog.showModal();
    }

    function closeInfo() {
        if (el.infoDialog.open) el.infoDialog.close();
    }

    return {
        openCamera,
        refreshSnapshot,
        closeCamera,
        toggleFullscreen,
        syncFullscreenButton,
        openInfo,
        closeInfo,
        /** Cuándo se abrió la cámara, para ignorar el clic del fondo inmediato. */
        get openedAt() {
            return openedAt;
        },
        get camera() {
            return camera;
        },
    };
}
