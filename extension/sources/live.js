import { Scope } from '../shell/scope.js';

let subscriptions = 0;

export const countSubscriptions = () => subscriptions;

export function createLive(connect, reportError = error => console.error(error)) {
    const listeners = new Set();
    let scope = null;

    const notify = () => {
        for (const listener of [...listeners]) {
            if (listeners.has(listener))
                listener();
        }
    };

    const settle = () => {
        if (listeners.size > 0)
            return;
        const finished = scope;
        scope = null;
        finished?.dispose();
    };

    const subscribe = callback => {
        const listener = () => callback();
        const release = () => {
            if (!listeners.delete(listener))
                return;
            subscriptions--;
            settle();
        };
        listeners.add(listener);
        subscriptions++;
        if (scope !== null)
            return release;
        scope = new Scope();
        try {
            connect(scope, notify);
        } catch (error) {
            release();
            reportError(error);
        }
        return release;
    };

    return { subscribe };
}
