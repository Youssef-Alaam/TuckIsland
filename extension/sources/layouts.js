import { getInputSourceManager } from 'resource:///org/gnome/shell/ui/status/keyboard.js';

import { nextSource } from '../core/controls.js';
import { createLive } from './live.js';

export function createLayouts() {
    const sources = manager => Object.values(manager.inputSources).sort((a, b) => a.index - b.index);

    const live = createLive((scope, notify) => {
        const manager = getInputSourceManager();
        for (const signal of ['current-source-changed', 'sources-changed'])
            scope.connect(manager, signal, notify);
    });

    const read = () => {
        const manager = getInputSourceManager();
        const { currentSource } = manager;
        return {
            available: sources(manager).length > 1 && Boolean(currentSource),
            label: currentSource?.shortName ?? '',
            name: currentSource?.displayName ?? '',
        };
    };

    const next = () => {
        const manager = getInputSourceManager();
        nextSource(sources(manager), manager.currentSource?.index)?.activate(true);
    };

    return { ...live, read, next };
}
