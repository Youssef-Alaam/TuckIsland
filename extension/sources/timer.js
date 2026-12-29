import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { QuickMenuToggle, SystemIndicator } from 'resource:///org/gnome/shell/ui/quickSettings.js';

import { Scope } from '../shell/scope.js';

const ENDS_AT_KEY = 'timer-ends-at';
const PAUSED_KEY = 'timer-paused-ms';
const SHORTCUT_KEY = 'toggle-shortcut';
const TIMER_ICON = 'alarm-symbolic';
const PRESET_MINUTES = Object.freeze([5, 25, 50]);
const DEFAULT_MINUTES = 25;

const FocusToggle = GObject.registerClass(
class DynamicIslandFocusToggle extends QuickMenuToggle {
    _init(sendGesture) {
        super._init({ title: 'Focus timer', iconName: TIMER_ICON });
        this._sendGesture = sendGesture;
        this._countdown = null;
        this.menu.setHeader(TIMER_ICON, 'Focus timer');
        for (const minutes of PRESET_MINUTES) {
            this.menu.addAction(`${minutes} minutes`, () =>
                this._sendGesture({ tag: 'timer', action: 'start', minutes }));
        }
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._stopItem = this.menu.addAction('Stop', () =>
            this._sendGesture({ tag: 'timer', action: 'stop' }));
        this.connect('clicked', () => this._sendGesture(this._primaryGesture()));
        this.showCountdown(null);
    }

    _primaryGesture() {
        if (this._countdown === null)
            return { tag: 'timer', action: 'start', minutes: DEFAULT_MINUTES };
        const action = this._countdown.tag === 'running' ? 'pause' : 'resume';
        return { tag: 'timer', action };
    }

    showCountdown(countdown) {
        this._countdown = countdown;
        this.checked = countdown !== null;
        this.subtitle = countdown && (countdown.tag === 'running' ? 'Running' : 'Paused');
        this._stopItem.setSensitive(countdown !== null);
    }
});

const FocusIndicator = GObject.registerClass(
class DynamicIslandFocusIndicator extends SystemIndicator {
    _init(toggle) {
        super._init();
        this.quickSettingsItems.push(toggle);
    }
});

function readCountdown(settings) {
    const endsAt = settings.get_int64(ENDS_AT_KEY);
    if (endsAt > 0)
        return { tag: 'running', endsAt };
    const remainingMs = settings.get_int64(PAUSED_KEY);
    return remainingMs > 0 ? { tag: 'paused', remainingMs } : null;
}

function writeCountdown(settings, countdown) {
    settings.set_int64(ENDS_AT_KEY, Math.round(countdown?.endsAt ?? 0));
    settings.set_int64(PAUSED_KEY, Math.round(countdown?.remainingMs ?? 0));
}

function announceCompletion(host) {
    global.display.get_sound_player()
        .play_from_theme('complete', 'Focus countdown finished', null);
    if (!host.isHidden() && !Main.sessionMode.isLocked)
        return;
    const source = MessageTray.getSystemSource();
    source.addNotification(new MessageTray.Notification({
        source,
        title: 'Time is up',
        body: 'Focus countdown finished',
        iconName: TIMER_ICON,
        urgency: MessageTray.Urgency.CRITICAL,
    }));
}

export function attachTimer({ scope, settings, extension, host, dispatch, now }) {
    const local = new Scope();
    const detach = scope.defer(() => local.dispose());
    const sendGesture = gesture => dispatch({ type: 'touch', at: now(), gesture });

    const toggle = new FocusToggle(sendGesture);
    const indicator = new FocusIndicator(toggle);
    local.own(indicator);
    local.own(toggle);
    local.defer(() => toggle.menu.destroy());
    Main.panel.statusArea.quickSettings.addExternalIndicator(indicator);

    const bindingAction = Main.wm.addKeybinding(
        SHORTCUT_KEY,
        settings,
        Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
        Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
        () => sendGesture({ tag: 'toggle' }));
    if (bindingAction === Meta.KeyBindingAction.NONE)
        extension.getLogger().warn(`Shortcut ${settings.get_strv(SHORTCUT_KEY)} is unavailable`);
    local.defer(() => Main.wm.removeKeybinding(SHORTCUT_KEY));

    let writing = false;
    const forgetCleared = () => {
        if (writing || readCountdown(settings) !== null)
            return;
        toggle.showCountdown(null);
        dispatch({ type: 'sense', at: now(), signal: { tag: 'countdown', countdown: null } });
    };
    for (const key of [ENDS_AT_KEY, PAUSED_KEY])
        local.connect(settings, `changed::${key}`, forgetCleared);

    const perform = ({ action, countdown }) => {
        if (action === 'persist') {
            writing = true;
            try {
                writeCountdown(settings, countdown);
            } finally {
                writing = false;
            }
            toggle.showCountdown(countdown);
        } else if (action === 'complete') {
            announceCompletion(host);
        }
    };

    const restored = readCountdown(settings);
    toggle.showCountdown(restored);
    dispatch({ type: 'sense', at: now(), signal: { tag: 'countdown', countdown: restored } });

    return { perform, detach };
}
