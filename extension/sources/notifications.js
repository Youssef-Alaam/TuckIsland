import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import { newestFirst, plainBody } from '../core/feed.js';
import { clampText } from '../core/format.js';
import { Scope } from '../shell/scope.js';
import { createLive } from './live.js';

const MAX_TITLE = 120;
const US_PER_MS = GLib.TIME_SPAN_MILLISECOND;
const ENABLED_KEY = 'enable-notifications';

function preview(notification) {
    const app = clampText(notification.source.title, MAX_TITLE);
    return {
        app,
        icon: notification.source.icon ?? notification.gicon,
        title: clampText(notification.title, MAX_TITLE) || app,
        body: plainBody(notification.body, notification.useBodyMarkup),
    };
}

export function attachNotifications({ scope, settings, host, emitSignal, isExpanded }) {
    const tray = Main.messageTray;
    if (typeof tray?._showNotification !== 'function' || !Array.isArray(tray._notificationQueue))
        return { detach() {} };

    const local = new Scope();
    const previews = new Map();
    let active = true;
    const release = id => {
        const entry = previews.get(id);
        if (!entry)
            return;
        previews.delete(id);
        entry.disconnect();
        if (entry.notification.isTransient)
            entry.notification.destroy(MessageTray.NotificationDestroyedReason.EXPIRED);
    };
    const perform = ({ action, id }) => {
        try {
            if (action === 'activate')
                previews.get(id)?.notification.activate();
        } finally {
            release(id);
        }
    };
    const detach = scope.defer(() => {
        active = false;
        for (const id of previews.keys())
            release(id);
        local.dispose();
    });
    local.connect(settings, `changed::${ENABLED_KEY}`, () => {
        if (!settings.get_boolean(ENABLED_KEY)) {
            for (const id of previews.keys())
                emitSignal({ tag: 'retract', id });
        }
    });
    local.override(tray, '_showNotification', original => function (...args) {
        const next = tray._notificationQueue?.[0];
        if (!active || !next || !settings.get_boolean(ENABLED_KEY) || host.isHidden() ||
            Main.sessionMode.isLocked || isExpanded() || next.urgency === MessageTray.Urgency.CRITICAL)
            return original.apply(this, args);

        const content = preview(next);
        let entry = Array.from(previews.values()).find(item => item.notification === next);
        if (!entry) {
            const id = Symbol('notice');
            const disconnect = local.connect(next, 'destroy', () => {
                previews.delete(id);
                disconnect();
                emitSignal({ tag: 'retract', id });
            });
            entry = { id, notification: next, disconnect };
            previews.set(id, entry);
        }
        tray._notificationQueue.shift();
        tray.emit('queue-changed');
        next.acknowledged = true;
        if (previews.has(entry.id)) {
            emitSignal({ tag: 'notice', id: entry.id, ...content });
            next.playSound?.();
        }
        if (tray._notificationQueue.length && typeof tray._updateState === 'function') {
            local.timeout(GLib, GLib.PRIORITY_DEFAULT_IDLE, 0, () => {
                tray._updateState();
                return GLib.SOURCE_REMOVE;
            });
        }
    });
    return { perform, detach };
}

export function createNotifications() {
    let lastId = 0;
    let quiet = false;
    const ids = new WeakMap();
    const tray = () => Main.messageTray;

    const pending = () => tray().getSources()
        .flatMap(source => source.notifications)
        .filter(notification => !notification.isTransient);

    const idOf = notification => {
        if (!ids.has(notification))
            ids.set(notification, ++lastId);
        return ids.get(notification);
    };
    const find = id => pending().find(notification => ids.get(notification) === id);

    const live = createLive((scope, notify) => {
        const changed = () => {
            if (!quiet)
                notify();
        };
        const watched = new Map();
        const release = object => {
            watched.get(object)?.forEach(disconnect => disconnect());
            watched.delete(object);
        };
        const watchNotification = notification => {
            if (watched.has(notification))
                return;
            watched.set(notification, [scope.connect(notification, 'notify', (_notification, { name }) => {
                if (name !== 'acknowledged')
                    changed();
            })]);
        };
        const watchSource = source => {
            if (watched.has(source))
                return;
            watched.set(source, [
                scope.connect(source, 'notification-added', (_source, notification) => {
                    watchNotification(notification);
                    changed();
                }),
                scope.connect(source, 'notification-removed', (_source, notification) => {
                    release(notification);
                    changed();
                }),
            ]);
            source.notifications.forEach(watchNotification);
        };
        scope.connect(tray(), 'source-added', (_tray, source) => {
            watchSource(source);
            changed();
        });
        scope.connect(tray(), 'source-removed', (_tray, source) => {
            source.notifications.forEach(release);
            release(source);
            changed();
        });
        tray().getSources().forEach(watchSource);
    });

    const read = () => {
        const all = pending();
        const items = newestFirst(all.map(notification => ({
            notification,
            at: notification.datetime.to_unix_usec() / US_PER_MS,
        })));
        return {
            count: all.length,
            items: items.map(({ notification, at }) => ({
                id: idOf(notification),
                at,
                ...preview(notification),
            })),
        };
    };

    const acknowledge = shown => {
        for (const notification of pending()) {
            if (shown.has(ids.get(notification)) && !notification.acknowledged)
                notification.acknowledged = true;
        }
    };

    const clear = () => {
        quiet = true;
        try {
            pending().forEach(notification => notification.destroy());
        } finally {
            quiet = false;
        }
    };

    return {
        ...live,
        read,
        acknowledge,
        clear,
        activate: id => find(id)?.activate(),
        dismiss: id => find(id)?.destroy(),
    };
}
