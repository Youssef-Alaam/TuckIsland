import Gio from 'gi://Gio';

import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { showsLevel } from '../core/controls.js';

const SHELL_MAJOR = Number.parseInt(Config.PACKAGE_VERSION, 10) || 49;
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
        scope.override(Main.osdWindowManager, 'show', original => function (first, second, third, fourth, fifth) {
            if (typeof first === 'number') {
                if (!settings.get_boolean(ENABLED_KEY))
                    return original.call(this, first, second, third, fourth, fifth);
                if (first === Main.layoutManager.primaryIndex) {
                    if (covered(second))
                        return;
                    if (accepts(second, fourth)) {
                        emitSignal(levelSignal(second, third, fourth, fifth));
                        return;
                    }
                }
                return original.call(this, first, second, third, fourth, fifth);
            }
            const [icon, label, levels] = [first, second, third];
            if (!settings.get_boolean(ENABLED_KEY))
                return original.call(this, icon, label, levels);
            const primaryIndex = Main.layoutManager.primaryIndex;
            const { [primaryIndex]: primary, ...others } = levels ?? {};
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
            if (SHELL_MAJOR < 49) {
                for (let index = 0; index < monitors.length; index++) {
                    if (index !== primaryIndex)
                        this.show(index, icon, label, level, maxLevel);
                }
            } else {
                const others = Object.fromEntries(monitors
                    .map((_monitor, index) => [index, { level, maxLevel }])
                    .filter(([index]) => index !== primaryIndex));
                this.show(icon, label, others);
            }
            if (!hidden)
                emitSignal(levelSignal(icon, label, level, maxLevel));
        }),
    ];

    return { detach: () => releases.forEach(release => release()) };
}
