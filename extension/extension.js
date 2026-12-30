import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { createConductor } from './core/conductor.js';
import { createInitialState } from './core/island.js';
import { clearIconCache } from './shell/icons.js';
import { Scope } from './shell/scope.js';
import { createSurface } from './shell/surface.js';
import { attachTopBar } from './shell/topBar.js';
import { createApps } from './sources/apps.js';
import { createAudio } from './sources/audio.js';
import { createClipboard } from './sources/clipboard.js';
import { createDesk } from './sources/desk.js';
import { createLayouts } from './sources/layouts.js';
import { countSubscriptions } from './sources/live.js';
import { createNotifications } from './sources/notifications.js';
import { createSession } from './sources/session.js';
import { createSliders } from './sources/sliders.js';
import { createToggles } from './sources/toggles.js';
import { createUtility } from './sources/utility.js';
import { createWeb } from './sources/web.js';

const US_PER_MS = 1000;
const MS_PER_SECOND = 1000;
const COARSE_WAKE_MIN_MS = 5000;
const MAX_COARSE_WAKE_SECONDS = 30;

function createScheduler() {
    let latestMs = -Infinity;
    let latestMonotonicUs = GLib.get_monotonic_time();

    const now = () => {
        const monotonicUs = GLib.get_monotonic_time();
        const elapsedMs = (monotonicUs - latestMonotonicUs) / US_PER_MS;
        latestMs = Math.max(GLib.get_real_time() / US_PER_MS, latestMs + elapsedMs);
        latestMonotonicUs = monotonicUs;
        return Math.floor(latestMs);
    };

    const wakeAt = (at, fn) => {
        let sourceId = 0;
        const onTimeout = () => {
            sourceId = 0;
            if (now() < at)
                arm();
            else
                fn();
            return GLib.SOURCE_REMOVE;
        };
        const arm = () => {
            const delayMs = Math.max(0, Math.ceil(at - now()));
            if (delayMs < COARSE_WAKE_MIN_MS) {
                sourceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delayMs, onTimeout);
                return;
            }
            const seconds = Math.min(MAX_COARSE_WAKE_SECONDS, Math.floor(delayMs / MS_PER_SECOND) - 1);
            sourceId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, onTimeout);
        };
        arm();
        return () => {
            if (sourceId !== 0)
                GLib.source_remove(sourceId);
            sourceId = 0;
        };
    };

    return { now, wakeAt };
}

export default class DynamicIslandExtension extends Extension {
    enable() {
        this._scope = new Scope();
        try {
            this._start();
        } catch (error) {
            this.disable();
            throw error;
        }
    }

    _start() {
        const scope = this._scope;
        scope.defer(clearIconCache);
        const settings = this.getSettings();
        const clock = createScheduler();
        const initialState = this._carriedState ?? createInitialState();
        this._carriedState = null;

        const dispatch = event => this._conductor?.dispatch(event);
        const getState = () => this._conductor?.getState() ?? initialState;
        const getFace = () => this._conductor?.getFace() ?? { tag: 'idle' };

        const apps = createApps(settings, Shell.AppSystem.get_default(), scope);
        const utility = createUtility(settings, scope);
        const clipboard = createClipboard(settings, scope);
        const controls = {
            sliders: createSliders(),
            toggles: createToggles(),
            layouts: createLayouts(),
            session: createSession(scope),
        };
        const surface = createSurface({
            settings,
            apps,
            web: createWeb(Shell.AppSystem.get_default(), scope),
            audio: createAudio(),
            utility,
            clipboard,
            controls,
            notifications: createNotifications(),
            now: clock.now,
            preferences: () => this.openPreferences(),
            scope,
            emitGesture: gesture => dispatch({ type: 'touch', at: clock.now(), gesture }),
        });
        attachTopBar(settings, scope);
        const getLayout = () => surface.getLayout();
        const desk = createDesk({
            extension: this,
            apps,
            utility,
            clipboard,
            settings,
            host: surface.getHost(),
            scope,
            dispatch,
            getState,
            getFace,
            setTuck: animation => surface.setTuck(animation),
            now: clock.now,
        });

        this._conductor = createConductor({ desk, surface, clock, initialState });
        surface.syncEnvironment();
        this._controller = {
            dispatch,
            getState,
            getFace,
            getLayout,
            getMetrics: () => surface.getMetrics(),
            running: () => surface.running(),
            setTuck: animation => surface.setTuck(animation),
            tuckMoving: () => surface.tuckMoving(),
            hasWake: () => this._conductor.hasWake(),
            getHost: () => surface.getHost(),
            now: clock.now,
            subscriptions: countSubscriptions,
        };
    }

    disable() {
        const survivingState = this._conductor?.stop() ?? null;
        this._carriedState = Main.sessionMode.isLocked ? survivingState : null;
        this._conductor = null;
        this._controller = null;
        this._scope?.dispose();
        this._scope = null;
    }

    getController() {
        return this._controller ?? null;
    }
}
