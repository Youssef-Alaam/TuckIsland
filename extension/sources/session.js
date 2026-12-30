import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { createLive } from './live.js';

const SETTINGS_ID = 'org.gnome.Settings.desktop';
const GUARDS = ['can-lock-screen', 'can-suspend', 'can-logout', 'can-restart', 'can-power-off'];

export function createSession(scope) {
    let pendingShot = 0;
    const laters = global.compositor.get_laters();

    const attempt = action => {
        try {
            action();
        } catch (error) {
            console.warn(`Dynamic Island: system action failed: ${error.message}`);
        }
    };

    const live = createLive((connections, notify) => {
        const actions = SystemActions.getDefault();
        for (const property of GUARDS)
            connections.connect(actions, `notify::${property}`, notify);
        actions.forceUpdate();
    });

    const read = () => {
        const actions = SystemActions.getDefault();
        return {
            lock: actions.canLockScreen,
            suspend: actions.canSuspend,
            logout: actions.canLogout,
            restart: actions.canRestart,
            powerOff: actions.canPowerOff,
        };
    };

    const cancelShot = () => {
        if (pendingShot !== 0)
            laters.remove(pendingShot);
        pendingShot = 0;
    };
    scope.defer(cancelShot);

    return {
        ...live,
        read,
        lock: () => attempt(() => SystemActions.getDefault().activateLockScreen()),
        suspend: () => attempt(() => SystemActions.getDefault().activateSuspend()),
        logout: () => attempt(() => SystemActions.getDefault().activateLogout()),
        restart: () => attempt(() => SystemActions.getDefault().activateRestart()),
        powerOff: () => attempt(() => SystemActions.getDefault().activatePowerOff()),
        openSettings: () => attempt(() => {
            const app = Shell.AppSystem.get_default().lookup_app(SETTINGS_ID);
            Main.overview.hide();
            app?.activate();
        }),
        screenshot: () => {
            cancelShot();
            pendingShot = laters.add(Meta.LaterType.BEFORE_REDRAW, () => {
                pendingShot = 0;
                Main.screenshotUI.open().catch(error =>
                    console.warn(`Dynamic Island: screenshot failed: ${error.message}`));
                return GLib.SOURCE_REMOVE;
            });
        },
    };
}
