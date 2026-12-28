import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { newestFirst, plainBody } from '../core/feed.js';
import { clampText } from '../core/format.js';
import { createLive } from './live.js';

const MAX_TITLE = 120;
const US_PER_MS = GLib.TIME_SPAN_MILLISECOND;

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
                app: clampText(notification.source.title, MAX_TITLE),
                icon: notification.source.icon ?? notification.gicon,
                title: clampText(notification.title, MAX_TITLE),
                body: plainBody(notification.body, notification.useBodyMarkup),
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
