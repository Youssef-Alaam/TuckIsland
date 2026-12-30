import Gvc from 'gi://Gvc';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { getMixerControl } from 'resource:///org/gnome/shell/ui/status/volume.js';

import { stepVolume, volumeIcon } from '../core/controls.js';
import { Scope } from '../shell/scope.js';
import { createLive } from './live.js';

const UNMUTE_VOLUME = 0.25;
const ABSENT = Object.freeze({ available: false, value: 0, muted: false, icon: volumeIcon(0, true) });

function follow(scope, bind) {
    let bound = null;
    const rebind = () => {
        bound?.dispose();
        bound = new Scope();
        bind(bound);
    };
    scope.defer(() => bound?.dispose());
    rebind();
    return rebind;
}

function createVolume() {
    const sinkOf = control =>
        control.get_state() === Gvc.MixerControlState.READY ? control.get_default_sink() : null;

    const live = createLive((scope, notify) => {
        const control = getMixerControl();
        const rebind = follow(scope, bound => {
            const sink = sinkOf(control);
            if (!sink)
                return;
            bound.connect(sink, 'notify::volume', notify);
            bound.connect(sink, 'notify::is-muted', notify);
        });
        for (const signal of ['state-changed', 'default-sink-changed']) {
            scope.connect(control, signal, () => {
                rebind();
                notify();
            });
        }
    });

    const read = () => {
        const control = getMixerControl();
        const sink = sinkOf(control);
        if (!sink)
            return ABSENT;
        const value = sink.volume / control.get_vol_max_norm();
        const muted = sink.is_muted;
        return { available: true, value, muted, icon: volumeIcon(value, muted) };
    };

    const write = (sink, volume) => {
        if (sink.set_volume(volume))
            sink.push_volume();
    };

    const set = value => {
        const control = getMixerControl();
        const sink = sinkOf(control);
        if (!sink)
            return;
        const volume = Math.round(Math.min(1, Math.max(0, value)) * control.get_vol_max_norm());
        const silent = volume < 1;
        write(sink, volume);
        if (sink.is_muted !== silent)
            sink.change_is_muted(silent);
    };

    const step = direction => {
        const next = stepVolume(read(), direction);
        if (next !== null)
            set(next);
    };

    const toggleMute = () => {
        const control = getMixerControl();
        const sink = sinkOf(control);
        if (!sink)
            return;
        const muted = sink.is_muted;
        if (muted && sink.volume === 0)
            write(sink, UNMUTE_VOLUME * control.get_vol_max_norm());
        sink.change_is_muted(!muted);
    };

    return { ...live, read, set, step, toggleMute };
}

function createBrightness() {
    const legacyItem = () => Main.panel.statusArea.quickSettings?._brightness?.quickSettingsItems?.[0] ?? null;
    const scaleOf = () => Main.brightnessManager?.globalScale ?? null;

    const live = createLive((scope, notify) => {
        const manager = Main.brightnessManager;
        if (manager) {
            const rebind = follow(scope, bound => {
                const scale = scaleOf();
                if (scale)
                    bound.connect(scale, 'notify::value', notify);
            });
            scope.connect(manager, 'changed', () => {
                rebind();
                notify();
            });
            return;
        }
        const item = legacyItem();
        if (!item)
            return;
        scope.connect(item, 'notify::visible', notify);
        if (item.slider)
            scope.connect(item.slider, 'notify::value', notify);
    });

    const read = () => {
        const scale = scaleOf();
        if (scale !== null)
            return { available: true, value: scale.value };
        const item = legacyItem();
        if (item?.visible && item.slider)
            return { available: true, value: item.slider.value };
        return { available: false, value: 0 };
    };

    const set = value => {
        const clamped = Math.min(1, Math.max(0, value));
        const scale = scaleOf();
        if (scale) {
            scale.value = clamped;
            return;
        }
        const item = legacyItem();
        if (item?.slider)
            item.slider.value = clamped;
    };

    return { ...live, read, set };
}

export function createSliders() {
    return { volume: createVolume(), brightness: createBrightness() };
}
