import { editPins, inspectPin, normalizePins } from '../core/pins.js';

export function createPins(settings) {
    const read = () => normalizePins(settings.get_strv('pinned-apps'));
    const edit = (action, id, index) => {
        const current = read();
        const next = editPins(current, action, id, index);
        if (current.length === next.length && current.every((value, i) => value === next[i]))
            return false;
        return settings.set_strv('pinned-apps', next);
    };
    return { read, inspect: id => inspectPin(read(), id), edit };
}

export function createApps(settings, system, scope) {
    const pins = createPins(settings);
    const resolve = id => id ? system.lookup_app(id) : null;
    const attach = emit => {
        const refresh = () => emit({ tag: 'pins', ids: pins.read() });
        scope.connect(system, 'installed-changed', () => {
            const ids = pins.read();
            if (ids.length)
                emit({ tag: 'pins', ids });
        });
        scope.connect(settings, 'changed::pinned-apps', refresh);
        refresh();
    };
    return {
        ...pins,
        resolve,
        attach,
        activate: id => resolve(id)?.activate(),
    };
}
