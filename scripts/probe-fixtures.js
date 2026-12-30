import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gvc from 'gi://Gvc';
import St from 'gi://St';

import { BrightnessScale } from 'resource:///org/gnome/shell/misc/brightnessManager.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import { QuickToggle } from 'resource:///org/gnome/shell/ui/quickSettings.js';
import { getMixerControl } from 'resource:///org/gnome/shell/ui/status/volume.js';

const { READWRITE } = GObject.ParamFlags;

const ProbeSink = GObject.registerClass({
    Properties: {
        'volume': GObject.ParamSpec.double('volume', null, null, READWRITE, 0, 1e6, 0),
        'is-muted': GObject.ParamSpec.boolean('is-muted', null, null, READWRITE, false),
    },
}, class ProbeSink extends GObject.Object {
    set_volume(volume) {
        const changed = volume !== this.volume;
        this.volume = volume;
        return changed;
    }

    push_volume() {
        this.pushes = (this.pushes ?? 0) + 1;
        return true;
    }

    change_is_muted(muted) {
        this.is_muted = muted;
    }
});

export function stubSink(level) {
    const control = getMixerControl();
    const sink = new ProbeSink({ volume: Math.round(level * control.get_vol_max_norm()) });
    control.get_state = () => Gvc.MixerControlState.READY;
    control.get_default_sink = () => sink;
    return {
        sink,
        level: () => sink.volume / control.get_vol_max_norm(),
    };
}

export function stubBrightness(level) {
    const manager = Main.brightnessManager;
    const scale = new BrightnessScale('Brightness', level, 20);
    manager._globalScale = scale;
    manager.emit('changed');
    return {
        scale,
        remove: () => {
            manager._globalScale = null;
            manager.emit('changed');
        },
    };
}

const quickMenu = () => Main.panel.statusArea.quickSettings;

export function nativeToggle(name) {
    return quickMenu()[name].quickSettingsItems[0];
}

export function stubToggles() {
    const menu = quickMenu();
    const make = params => new QuickToggle({ toggleMode: true, ...params });
    const radio = params => {
        const toggle = new QuickToggle(params);
        toggle.connect('clicked', () => {
            toggle.checked = !toggle.checked;
        });
        return toggle;
    };
    const wifi = radio({ title: 'Harbour Guest', iconName: 'network-wireless-signal-good-symbolic', checked: true });
    const bluetooth = radio({ title: 'Bluetooth', iconName: 'bluetooth-active-symbolic', checked: false });
    const night = make({ title: 'Night Light', iconName: 'night-light-symbolic', checked: false });
    const power = make({ title: 'Power Mode', subtitle: 'Balanced', iconName: 'power-profile-balanced-symbolic' });
    const holder = new St.Widget();
    [wifi, bluetooth, night, power].forEach(toggle => holder.add_child(toggle));
    let active = 'balanced';
    power._proxy = {
        Profiles: ['power-saver', 'balanced', 'performance'].map(name => ({ Profile: GLib.Variant.new_string(name) })),
        get ActiveProfile() {
            return active;
        },
        set ActiveProfile(profile) {
            active = profile;
            const subtitles = { 'power-saver': 'Power Saver', balanced: 'Balanced', performance: 'Performance' };
            power.set({
                subtitle: subtitles[profile],
                iconName: `power-profile-${profile}-symbolic`,
                checked: profile !== 'balanced',
            });
        },
    };
    menu._network = { _wirelessToggle: wifi };
    menu._bluetooth = { quickSettingsItems: [bluetooth] };
    menu._nightLight = { quickSettingsItems: [night] };
    menu._powerProfiles = { quickSettingsItems: [power] };
    menu._system._systemItem.powerToggle.set({
        title: '78%',
        gicon: new Gio.ThemedIcon({ name: 'battery-level-80-symbolic' }),
        fallbackIconName: 'battery-good-symbolic',
        visible: true,
    });
    return { wifi, bluetooth, night, power };
}

export function stubSession() {
    const actions = SystemActions.getDefault();
    const calls = [];
    for (const [property, method, call] of [
        ['canLockScreen', 'activateLockScreen', 'lock'],
        ['canSuspend', 'activateSuspend', 'suspend'],
        ['canLogout', 'activateLogout', 'logout'],
        ['canRestart', 'activateRestart', 'restart'],
        ['canPowerOff', 'activatePowerOff', 'powerOff'],
    ]) {
        Object.defineProperty(actions, property, { get: () => true, configurable: true });
        actions[method] = () => calls.push({ call, modal: Main.modalCount });
    }
    return calls;
}

export function postNotifications(entries, sourceParams = {}) {
    const source = new MessageTray.Source({ title: 'Field Notes', iconName: 'mail-unread-symbolic', ...sourceParams });
    Main.messageTray.add(source);
    const activated = [];
    const now = GLib.DateTime.new_now_local();
    const notifications = entries.map(({ minutes = 0, ...entry }) => {
        const notification = new MessageTray.Notification({
            source,
            useBodyMarkup: true,
            datetime: now.add_minutes(-minutes),
            ...entry,
        });
        notification.connect('activated', () => activated.push([entry.title, Main.modalCount]));
        source.addNotification(notification);
        return notification;
    });
    return { source, notifications, activated };
}
