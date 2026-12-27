import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import { formatClockDuration } from './core/format.js';

const SHORTCUT_KEY = 'toggle-shortcut';
const ENDS_AT_KEY = 'timer-ends-at';
const PAUSED_KEY = 'timer-paused-ms';
const MS_PER_SECOND = 1000;

const ACTIVITIES = Object.freeze([
    ['enable-media', 'Media controls'],
    ['enable-osd', 'Volume and brightness HUD'],
    ['enable-power', 'Power status'],
    ['enable-bluetooth', 'Bluetooth devices'],
]);

function buildActivities(settings) {
    const group = new Adw.PreferencesGroup({ title: 'Activities' });
    for (const [key, title] of ACTIVITIES) {
        const row = new Adw.SwitchRow({ title });
        settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
    }
    return group;
}

function acceleratorFromKey(controller, keyval, keycode, mods) {
    let symbol = keyval;
    if (mods & Gdk.ModifierType.SHIFT_MASK) {
        const display = controller.get_widget().get_display();
        const [found, unshifted] = display.translate_key(keycode, 0, controller.get_group());
        if (found)
            symbol = unshifted;
    }
    symbol = Gdk.keyval_to_lower(symbol);

    const functionKey = symbol >= Gdk.KEY_F1 && symbol <= Gdk.KEY_F35;
    const chord = (mods & ~Gdk.ModifierType.SHIFT_MASK) !== 0;
    if (!Gtk.accelerator_valid(symbol, mods) || (!chord && !functionKey))
        return null;
    return Gtk.accelerator_name(symbol, mods);
}

function captureShortcut(parent, settings) {
    const status = new Adw.StatusPage({
        title: 'Press a new shortcut',
        description: 'Escape cancels. Backspace clears.',
    });
    const view = new Adw.ToolbarView({ content: status });
    view.add_top_bar(new Adw.HeaderBar());
    const dialog = new Adw.Dialog({ title: 'Toggle island', content_width: 360, child: view });

    const keys = new Gtk.EventControllerKey({ propagation_phase: Gtk.PropagationPhase.CAPTURE });
    keys.connect('key-pressed', (controller, keyval, keycode, state) => {
        const mods = state & Gtk.accelerator_get_default_mod_mask();
        if (mods === 0 && keyval === Gdk.KEY_Escape) {
            dialog.close();
        } else if (mods === 0 && keyval === Gdk.KEY_BackSpace) {
            settings.set_strv(SHORTCUT_KEY, []);
            dialog.close();
        } else {
            const accelerator = acceleratorFromKey(controller, keyval, keycode, mods);
            if (accelerator !== null) {
                settings.set_strv(SHORTCUT_KEY, [accelerator]);
                dialog.close();
            }
        }
        return Gdk.EVENT_STOP;
    });
    dialog.add_controller(keys);
    dialog.present(parent);
}

function buildShortcut(window, settings, watch) {
    const group = new Adw.PreferencesGroup({ title: 'Shortcut' });
    const row = new Adw.ActionRow({ title: 'Toggle island' });

    const label = new Gtk.ShortcutLabel({ disabled_text: 'Not set', valign: Gtk.Align.CENTER });
    const change = new Gtk.Button({ label: 'Change', valign: Gtk.Align.CENTER });
    change.connect('clicked', () => captureShortcut(window, settings));
    const reset = new Gtk.Button({
        icon_name: 'edit-undo-symbolic',
        tooltip_text: 'Reset',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    reset.update_property([Gtk.AccessibleProperty.LABEL], ['Reset']);
    reset.connect('clicked', () => settings.reset(SHORTCUT_KEY));

    row.add_suffix(label);
    row.add_suffix(change);
    row.add_suffix(reset);
    group.add(row);

    watch([SHORTCUT_KEY], () => {
        label.accelerator = settings.get_strv(SHORTCUT_KEY)[0] ?? '';
    });
    return group;
}

function formatEndTime(endsAt, interfaceSettings) {
    const pattern = interfaceSettings.get_string('clock-format') === '12h' ? '%l:%M %p' : '%H:%M';
    return GLib.DateTime.new_from_unix_local(Math.floor(endsAt / MS_PER_SECOND)).format(pattern).trim();
}

function describeTimer(settings, interfaceSettings) {
    const endsAt = settings.get_int64(ENDS_AT_KEY);
    if (endsAt > 0)
        return { saved: true, text: `Ends at ${formatEndTime(endsAt, interfaceSettings)}` };
    const remaining = settings.get_int64(PAUSED_KEY);
    if (remaining > 0)
        return { saved: true, text: `Paused, ${formatClockDuration(remaining)} left` };
    return { saved: false, text: 'No timer saved' };
}

function buildTimer(settings, watch) {
    const group = new Adw.PreferencesGroup({ title: 'Focus timer' });
    const row = new Adw.ActionRow();
    const clear = new Gtk.Button({ label: 'Clear timer', valign: Gtk.Align.CENTER });
    clear.connect('clicked', () => {
        settings.set_int64(ENDS_AT_KEY, 0);
        settings.set_int64(PAUSED_KEY, 0);
    });
    row.add_suffix(clear);
    group.add(row);

    const interfaceSettings = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
    watch([ENDS_AT_KEY, PAUSED_KEY], () => {
        const { saved, text } = describeTimer(settings, interfaceSettings);
        row.title = text;
        clear.sensitive = saved;
    });
    return group;
}

export default class DynamicIslandPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const handlers = [];
        const watch = (keys, refresh) => {
            for (const key of keys)
                handlers.push(settings.connect(`changed::${key}`, refresh));
            refresh();
        };
        window.connect('close-request', () => {
            for (const id of handlers.splice(0))
                settings.disconnect(id);
            return false;
        });

        window.set_default_size(480, 600);
        window.search_enabled = false;

        const page = new Adw.PreferencesPage();
        page.add(buildActivities(settings));
        page.add(buildShortcut(window, settings, watch));
        page.add(buildTimer(settings, watch));
        window.add(page);
    }
}
