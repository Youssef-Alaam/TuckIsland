import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import { formatDateWithCFormatString, formatTime } from 'resource:///org/gnome/shell/misc/dateUtils.js';

import { FLOORS } from '../core/tokens.js';
import { createLive } from '../sources/live.js';
import { createRail } from './pager.js';
import { addPressFeedback, createColumn, createIconButton, createLabel, createRow, setIcon, setText } from './pill.js';
import { createBrightnessRow, createVolumeRow } from './slider.js';

const TILES_PER_ROW = 3;

function createTime() {
    const settings = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
    const format = createLive((scope, notify) => scope.connect(settings, 'changed::clock-format', notify));
    const actor = createColumn('di-card');
    const center = createColumn('di-stack', { y_expand: true, y_align: Clutter.ActorAlign.CENTER });
    const line = createRow('di-clock-row', { x_align: Clutter.ActorAlign.CENTER });
    const time = createLabel('di-clock');
    const period = createLabel('di-clock-period', { y_align: Clutter.ActorAlign.END });
    const date = createLabel('di-date', { x_align: Clutter.ActorAlign.CENTER });
    line.add_child(time);
    line.add_child(period);
    center.add_child(line);
    center.add_child(date);
    actor.add_child(center);

    let shown = null;
    let release = null;
    const draw = () => {
        const twelveHour = settings.get_string('clock-format') === '12h';
        setText(time, formatTime(shown, { timeOnly: true, ampm: false }).trim());
        setText(period, twelveHour ? formatDateWithCFormatString(shown, '%p') : '');
        period.visible = period.text.length > 0;
        setText(date, formatDateWithCFormatString(shown, '%A, %B %-d'));
    };
    const wake = minute => {
        shown = new Date(minute);
        release ??= format.subscribe(draw);
        draw();
    };
    const sleep = () => {
        release?.();
        release = null;
    };
    return { actor, wake, sleep };
}

function createTile(press) {
    const icon = new St.Icon({ style_class: 'di-icon', x_align: Clutter.ActorAlign.CENTER });
    const title = createLabel('di-tile-title', { x_align: Clutter.ActorAlign.CENTER });
    const detail = createLabel('di-tile-detail', { x_align: Clutter.ActorAlign.CENTER });
    const content = createColumn('di-tile-content', { x_expand: true, y_align: Clutter.ActorAlign.CENTER });
    for (const child of [icon, title, detail])
        content.add_child(child);
    const button = new St.Button({
        style_class: 'di-tile',
        child: content,
        can_focus: true,
        track_hover: true,
        accessible_role: Atk.Role.TOGGLE_BUTTON,
    });
    let id = null;
    button.connect('clicked', () => press(id));
    const update = tile => {
        ({ id } = tile);
        setIcon(icon, tile.icon);
        setText(title, tile.title);
        setText(detail, tile.detail);
        button.checked = tile.active;
        button.reactive = button.can_focus = tile.available;
        button.opacity = tile.available ? 255 : 110;
        button.accessible_name = `${tile.title}, ${tile.detail}`;
    };
    return { button: addPressFeedback(button), update };
}

function createPanel({ sliders, toggles, layouts, session }, emit, { resized, finishMotion }) {
    const actor = createColumn('di-card di-panel');

    const leaveFor = action => () => {
        emit({ tag: 'close' });
        finishMotion();
        action();
    };
    const gap = () => new St.Widget({ x_expand: true });
    const group = children => {
        const row = createRow('di-bar-group');
        children.forEach(child => row.add_child(child));
        return row;
    };

    const charge = new St.Icon({ style_class: 'di-icon' });
    const percent = createLabel('di-figure');
    const battery = createRow('di-battery');
    battery.add_child(charge);
    battery.add_child(percent);
    const language = addPressFeedback(new St.Button({
        style_class: 'di-icon-button di-text-button',
        can_focus: true,
        track_hover: true,
    }));
    language.connect('clicked', () => layouts.next());
    const screenshot = createIconButton('screenshot', 'Take screenshot', leaveFor(session.screenshot)).button;
    const settings = createIconButton('settings', 'System settings',
        leaveFor(session.openSettings)).button;
    const lock = createIconButton('lock', 'Lock', leaveFor(session.lock)).button;
    const sleepButton = createIconButton('sleep', 'Sleep', leaveFor(session.suspend)).button;
    const logout = createIconButton('logout', 'Log out', leaveFor(session.logout)).button;
    const restart = createIconButton('restart', 'Restart', leaveFor(session.restart)).button;
    const powerOff = createIconButton('power', 'Power off', leaveFor(session.powerOff)).button;
    const bar = createRow('di-panel-bar');
    for (const child of [
        group([battery, language]), gap(),
        group([screenshot, settings]), gap(),
        group([lock, sleepButton, logout, restart, powerOff]),
    ])
        bar.add_child(child);

    const volume = createVolumeRow(sliders.volume, emit, false);
    const brightness = createBrightnessRow(sliders.brightness, emit, resized);
    const levels = createColumn('di-stack');
    levels.add_child(volume.actor);
    levels.add_child(brightness.actor);

    const tiles = [];
    const grid = createColumn('di-grid');
    toggles.read().forEach((_tile, index) => {
        if (index % TILES_PER_ROW === 0)
            grid.add_child(createRow('di-grid'));
        const tile = createTile(toggles.press);
        tiles.push(tile);
        grid.get_last_child().add_child(tile.button);
    });

    for (const child of [bar, levels, grid])
        actor.add_child(child);

    const drawToggles = () => {
        toggles.read().forEach((tile, index) => tiles[index].update(tile));
        const charged = toggles.battery();
        battery.visible = charged !== null;
        if (charged) {
            setIcon(charge, charged.icon, charged.fallback);
            setText(percent, charged.text);
            battery.accessible_name = `Battery ${charged.text}`;
        }
    };
    const drawLanguage = () => {
        const { available, label, name } = layouts.read();
        language.visible = available;
        language.label = label;
        language.accessible_name = `Input language: ${name}`;
    };
    const drawSession = () => {
        const available = session.read();
        lock.visible = available.lock;
        sleepButton.visible = available.suspend;
        logout.visible = available.logout;
        restart.visible = available.restart;
        powerOff.visible = available.powerOff;
    };

    const feeds = [[toggles, drawToggles], [layouts, drawLanguage], [session, drawSession]];
    let releases = null;
    const sleep = () => {
        const held = releases ?? [];
        releases = null;
        held.forEach(release => release());
        volume.sleep();
        brightness.sleep();
    };
    const wake = () => {
        if (releases)
            return;
        releases = [];
        for (const [source, draw] of feeds) {
            releases.push(source.subscribe(draw));
            draw();
        }
        volume.wake();
        brightness.wake();
    };
    return { actor, wake, sleep, guards: target => bar.contains(target) };
}

export function createHome(controls, emit, hooks) {
    const actor = new St.Widget({ style_class: 'di-home' });
    const time = createTime();
    const panel = createPanel(controls, emit, hooks);
    const rail = createRail(FLOORS, emit);
    for (const child of [time.actor, panel.actor, rail.actor])
        actor.add_child(child);

    let width = 0;
    let rise = 0;
    const arrange = (cardWidth, floorHeight) => {
        width = cardWidth;
        rise = floorHeight;
        time.actor.set_size(width, rise);
        panel.actor.set_width(width);
    };
    const slide = (floor, height) => {
        const shown = Math.min(1, Math.max(0, floor));
        time.actor.visible = shown < 1;
        time.actor.opacity = Math.round(255 * (1 - shown));
        time.actor.translation_y = -floor * rise;
        panel.actor.visible = shown > 0;
        panel.actor.opacity = Math.round(255 * shown);
        panel.actor.translation_y = (1 - floor) * rise;
        rail.actor.set_position(width - rail.actor.width, Math.round((height - rail.actor.height) / 2));
    };
    const sleep = () => {
        time.sleep();
        panel.sleep();
    };
    const update = face => {
        rail.update(face.floor);
        if (face.floor === 0) {
            panel.sleep();
            time.wake(face.minute);
        } else {
            time.sleep();
            panel.wake();
        }
    };
    return { actor, arrange, slide, update, sleep, guards: panel.guards };
}
