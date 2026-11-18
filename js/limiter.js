/**
 * Cola de concurrencia para cargas de snapshots.
 *
 * Es el mismo problema que resuelve `vendor/helperPlayerSlots.js` para
 * video.js: si se piden 86 JPEG a la vez, el navegador encola igualmente pero
 * el muro tarda en pintar y los servidores reciben una ráfaga innecesaria.
 * Aquí se limita a N cargas simultáneas y se libera el turno también cuando
 * una carga falla.
 *
 * La cola admite prioridad. Sin ella, un tick con decenas de cámaras de 15 s
 * por delante deja esperando a la de 5 min que acaba de vencer, y esa espera
 * pesa mucho más: su siguiente turno no llega hasta dentro de cinco minutos.
 * Por eso `tile.js` pasa `refreshMs` como prioridad (más cadencia, antes
 * entra) y a igual prioridad se conserva el orden de llegada.
 *
 * @module camera-wall/limiter
 */

/**
 * @typedef {{ active: number, queued: number, max: number }} LimiterStats
 */

/**
 * @template T
 * @typedef {Object} Limiter
 * @property {(task: () => T | Promise<T>, priority?: number) => Promise<T>} run
 * @property {() => LimiterStats} stats
 * @property {() => void} clear
 */

/**
 * @template T
 * @param {number} [limit]
 * @returns {Limiter<T>}
 */
export function createLimiter(limit = 6) {
    const max = Math.max(1, Math.floor(Number(limit) || 1));
    let active = 0;
    /** @type {Array<{ task: () => T | Promise<T>, resolve: (value: T) => void, reject: (reason?: any) => void, priority: number }>} */
    const queue = [];

    /**
     * Inserta manteniendo la cola ordenada por prioridad descendente. Las
     * tareas con la misma prioridad quedan detrás de las que ya esperaban,
     * así que sin prioridad el comportamiento sigue siendo FIFO.
     *
     * @param {{ task: () => T | Promise<T>, resolve: (value: T) => void, reject: (reason?: any) => void, priority: number }} item
     */
    const enqueue = (item) => {
        let index = queue.length;
        while (index > 0 && queue[index - 1].priority < item.priority) index -= 1;
        queue.splice(index, 0, item);
    };

    const next = () => {
        if (active >= max || queue.length === 0) return;
        const item = queue.shift();
        if (!item) return;
        active += 1;
        Promise.resolve()
            .then(item.task)
            .then(item.resolve, item.reject)
            .finally(() => {
                active = Math.max(0, active - 1);
                next();
            });
    };

    return {
        /**
         * @param {() => T | Promise<T>} task
         * @param {number} [priority] mayor = antes; por defecto 0 (FIFO)
         */
        run(task, priority = 0) {
            return new Promise((resolve, reject) => {
                enqueue({ task, resolve, reject, priority: Number(priority) || 0 });
                next();
            });
        },
        stats() {
            return { active, queued: queue.length, max };
        },
        clear() {
            const pending = queue.splice(0);
            for (const item of pending) item.reject(new Error('Cola cancelada'));
        },
    };
}
