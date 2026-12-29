export class Scope {
    constructor() {
        this._cleanups = new Set();
        this._disposed = false;
    }

    defer(fn) {
        if (typeof fn !== 'function')
            return () => {};
        if (this._disposed) {
            try {
                fn();
            } catch (error) {
                console.error(error);
            }
            return () => {};
        }
        let active = true;
        const release = () => {
            if (!active)
                return;
            active = false;
            this._cleanups.delete(release);
            try {
                fn();
            } catch (error) {
                console.error(error);
            }
        };
        this._cleanups.add(release);
        return release;
    }

    connect(object, signal, handler) {
        const id = object.connect(signal, handler);
        return this.defer(() => {
            try {
                object.disconnect(id);
            } catch (_error) {
            }
        });
    }

    override(target, key, wrap) {
        const hasOwn = Object.prototype.hasOwnProperty.call(target, key);
        const original = target[key];
        const replacement = wrap(original);
        target[key] = replacement;
        return this.defer(() => {
            if (target[key] !== replacement)
                return;
            if (hasOwn)
                target[key] = original;
            else
                delete target[key];
        });
    }

    own(actor) {
        this.defer(() => {
            try {
                actor.destroy();
            } catch (_error) {
            }
        });
        return actor;
    }

    timeout(glib, priority, ms, callback) {
        let id = glib.timeout_add(priority, ms, () => {
            const keep = callback();
            if (!keep) {
                id = 0;
                release();
            }
            return keep;
        });
        const release = this.defer(() => {
            if (id !== 0) {
                glib.source_remove(id);
                id = 0;
            }
        });
        return release;
    }

    dispose() {
        if (this._disposed)
            return;
        this._disposed = true;
        for (const release of [...this._cleanups].reverse())
            release();
    }
}
