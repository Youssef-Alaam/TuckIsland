import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { showsLevel } from '../core/controls.js';

const ENABLED_KEY = 'enable-osd';

const LABELS = Object.freeze([
    ['microphone', 'Microphone'],
    ['audio-input', 'Microphone'],
    ['audio', 'Volume'],
    ['keyboard', 'Keyboard backlight'],
    ['brightness', 'Brightness'],
]);

function iconNameOf(icon) {
    return icon instanceof Gio.ThemedIcon ? icon.get_names()[0] : icon.to_string();
}

function labelOf(label, iconName) {
    return label || (LABELS.find(([fragment]) => iconName.includes(fragment))?.[1] ?? 'Level');
}

function levelSignal(icon, label, level, maxLevel) {
    const iconName = iconNameOf(icon);
    return {
        tag: 'level',
        icon: iconName,
        label: labelOf(label, iconName),
        value: level,
        maxLevel: maxLevel > 0 ? maxLevel : 1,
    };
}

export function attachOsd({ scope, settings, host, emitSignal, isExpanded, getFace }) {
    const covered = icon => Boolean(icon) && showsLevel(getFace(), iconNameOf(icon));
    const accepts = (icon, level) =>
        Boolean(icon) &&
        Number.isFinite(level) &&
        !host.isHidden() &&
        !host.isCalendarOpen() &&
        !isExpanded();

    const releases = [
        scope.override(Main.osdWindowManager, 'show', original => function (icon, label, levels) {
            if (!settings.get_boolean(ENABLED_KEY))
                return original.call(this, icon, label, levels);
            const primaryIndex = Main.layoutManager.primaryIndex;
            const { [primaryIndex]: primary, ...others } = levels;
            if (primary && covered(icon)) {
                original.call(this, icon, label, others);
                return;
            }
            if (!accepts(icon, primary?.level)) {
                original.call(this, icon, label, levels);
                return;
            }
            original.call(this, icon, label, others);
            emitSignal(levelSignal(icon, label, primary.level, primary.maxLevel));
        }),
        scope.override(Main.osdWindowManager, 'showAll', original => function (icon, label, level, maxLevel) {
            if (!settings.get_boolean(ENABLED_KEY))
                return original.call(this, icon, label, level, maxLevel);
            const hidden = covered(icon);
            if (!hidden && !accepts(icon, level)) {
                original.call(this, icon, label, level, maxLevel);
                return;
            }
            const { monitors, primaryIndex } = Main.layoutManager;
            const others = Object.fromEntries(monitors
                .map((_monitor, index) => [index, { level, maxLevel }])
                .filter(([index]) => index !== primaryIndex));
            this.show(icon, label, others);
            if (!hidden)
                emitSignal(levelSignal(icon, label, level, maxLevel));
        }),
    ];

    return { detach: () => releases.forEach(release => release()) };
}
