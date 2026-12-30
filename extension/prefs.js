import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import { MAX_PINNED_APPS, WIDGETS } from './core/tokens.js';
import { createPins } from './sources/apps.js';
import { formatClockDuration } from './core/format.js';

const SHORTCUT_KEY = 'toggle-shortcut';
const WIDGET_KEY = 'utility-widget';
const ENDS_AT_KEY = 'timer-ends-at';
const PAUSED_KEY = 'timer-paused-ms';
const MS_PER_SECOND = 1000;

const WIDGET_NAMES = Object.freeze({
    timer: 'Focus timer',
    todo: 'To-Do list',
    clipboard: 'Clipboard history',
});

const ACTIVITIES = Object.freeze([
    ['enable-tuck', 'Tuck companion', 'Animated gnome buddy on the right side of the island'],
    ['enable-media', 'Media controls'],
    ['enable-notifications', 'Notification popups', 'Expand the island when desktop notifications arrive'],
    ['enable-osd', 'Volume and brightness HUD'],
    ['enable-power', 'Power status'],
    ['enable-bluetooth', 'Bluetooth devices'],
    ['minimal-top-bar', 'Minimal top bar', 'Also hides screen recording and screen sharing indicators'],
]);

function appRow(info, id) {
    const row = new Adw.ActionRow({ title: info?.get_display_name() ?? id, use_markup: false });
    const icon = new Gtk.Image({ pixel_size: 32, opacity: info ? 1 : 0.5 });
    if (info?.get_icon())
        icon.gicon = info.get_icon();
    else
        icon.icon_name = 'application-x-executable-symbolic';
    if (!info)
        row.subtitle = 'Unavailable';
    row.add_prefix(icon);
    return row;
}

function chooseApp(parent, pins) {
    const dialog = new Adw.Dialog({ title: 'Add app', content_width: 420, content_height: 480 });
    const search = new Gtk.SearchEntry({ placeholder_text: 'Search apps' });
    const list = new Gtk.ListBox({
        selection_mode: Gtk.SelectionMode.NONE,
        css_classes: ['boxed-list'],
        valign: Gtk.Align.START,
    });
    list.set_placeholder(new Gtk.Label({
        label: 'No apps found',
        margin_top: 24,
        margin_bottom: 24,
        css_classes: ['dim-label'],
    }));
    const installed = Gio.AppInfo.get_all().filter(info =>
        info.should_show() && pins.inspect(info.get_id()) === 'add');
    installed.sort((a, b) => a.get_display_name().localeCompare(b.get_display_name()));
    for (const info of installed) {
        const row = appRow(info, info.get_id());
        row.activatable = true;
        row.connect('activated', () => {
            pins.edit('add', info.get_id());
            dialog.close();
        });
        list.append(row);
    }
    list.set_filter_func(row => row.title.toLowerCase().includes(search.text.toLowerCase().trim()));
    search.connect('search-changed', () => list.invalidate_filter());
    const content = new Gtk.Box({
        orientation: Gtk.Orientation.VERTICAL, spacing: 12,
        margin_start: 16, margin_end: 16, margin_bottom: 16, margin_top: 8,
    });
    content.append(search);
    content.append(new Gtk.ScrolledWindow({ child: list, vexpand: true }));
    const view = new Adw.ToolbarView({ content });
    view.add_top_bar(new Adw.HeaderBar());
    dialog.child = view;
    dialog.present(parent);
    search.grab_focus();
}

function buildPins(window, settings, watch) {
    const pins = createPins(settings);
    const group = new Adw.PreferencesGroup({ title: 'Pinned apps' });
    const add = new Gtk.Button({ label: 'Add app', valign: Gtk.Align.CENTER });
    add.connect('clicked', () => chooseApp(window, pins));
    group.header_suffix = add;
    const rows = [];
    watch(['pinned-apps'], () => {
        for (const row of rows.splice(0))
            group.remove(row);
        const ids = pins.read();
        add.sensitive = ids.length < MAX_PINNED_APPS;
        group.description = ids.length ? null : 'Drag apps from the Dash or choose up to four here.';
        ids.forEach((id, index) => {
            const row = appRow(GioUnix.DesktopAppInfo.new(id), id);
            const action = (name, icon, sensitive, callback) => {
                const button = new Gtk.Button({
                    icon_name: icon, tooltip_text: name, sensitive,
                    valign: Gtk.Align.CENTER, css_classes: ['flat'],
                });
                button.update_property([Gtk.AccessibleProperty.LABEL], [name]);
                button.connect('clicked', callback);
                row.add_suffix(button);
            };
            action('Move up', 'go-up-symbolic', index > 0, () => pins.edit('move', id, index - 1));
            action('Move down', 'go-down-symbolic', index + 1 < ids.length,
                () => pins.edit('move', id, index + 1));
            action('Remove', 'user-trash-symbolic', true, () => pins.edit('remove', id));
            group.add(row);
            rows.push(row);
        });
    });
    return group;
}

function buildUtility(settings, watch) {
    const group = new Adw.PreferencesGroup();
    const row = new Adw.ComboRow({
        title: 'Utility slot',
        subtitle: 'Shown between Notifications and Settings',
        model: Gtk.StringList.new(WIDGETS.map(widget => WIDGET_NAMES[widget])),
    });
    group.add(row);
    watch([WIDGET_KEY], () => {
        row.selected = WIDGETS.indexOf(settings.get_string(WIDGET_KEY));
    });
    row.connect('notify::selected', () => settings.set_string(WIDGET_KEY, WIDGETS[row.selected]));
    return group;
}

function buildActivities(settings) {
    const group = new Adw.PreferencesGroup({ title: 'Activities' });
    for (const [key, title, subtitle = ''] of ACTIVITIES) {
        const row = new Adw.SwitchRow({ title, subtitle });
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

export default class TuckIslandPreferences extends ExtensionPreferences {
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

        window.set_default_size(520, 740);
        window.search_enabled = false;

        const page = new Adw.PreferencesPage();
        page.add(buildPins(window, settings, watch));
        page.add(buildUtility(settings, watch));
        page.add(buildActivities(settings));
        page.add(buildShortcut(window, settings, watch));
        page.add(buildTimer(settings, watch));
        window.add(page);
    }
}
