import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Config from 'resource:///org/gnome/shell/misc/config.js';

import { clampText, formatClockDuration, formatPercent } from '../core/format.js';
import { PRESS_SCALE } from '../core/tokens.js';
import { islandIcon } from './icons.js';
import { createWave } from './wave.js';

const SHELL_MAJOR = Number.parseInt(Config.PACKAGE_VERSION, 10) || 49;

const PRESS_MS = 100;
const TONES = ['positive', 'warning', 'critical'];
const MAX_TEXT = 120;

export function createLabel(styleClass, params = {}) {
    const label = new St.Label({
        style_class: styleClass,
        y_align: Clutter.ActorAlign.CENTER,
        ...params,
    });
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

export function setText(label, value) {
    const text = String(value ?? '');
    if (label.text !== text)
        label.text = text;
}

export function setIcon(icon, source, fallback) {
    const value = islandIcon(source || fallback);
    if (typeof value === 'string') {
        if (icon.icon_name !== value)
            icon.icon_name = value;
    } else if (icon.gicon !== value) {
        icon.gicon = value;
    }
}

export function createIcon(source, styleClass = 'di-icon', params = {}) {
    const icon = new St.Icon({ style_class: styleClass, ...params });
    setIcon(icon, source);
    return icon;
}

function setTone(actor, tone) {
    for (const name of TONES) {
        if (name === tone)
            actor.add_style_class_name(`di-tone-${name}`);
        else
            actor.remove_style_class_name(`di-tone-${name}`);
    }
}

export function createRow(styleClass, params = {}) {
    return new St.BoxLayout({ style_class: styleClass, ...params });
}

export function createColumn(styleClass, params = {}) {
    return new St.BoxLayout({
        style_class: styleClass,
        ...(SHELL_MAJOR >= 48 ? { orientation: Clutter.Orientation.VERTICAL } : { vertical: true }),
        ...params,
    });
}

export function addPressFeedback(button) {
    button.set_pivot_point(0.5, 0.5);
    button.connect('notify::pressed', () => {
        const scale = button.pressed ? PRESS_SCALE : 1;
        button.remove_all_transitions();
        if (St.Settings.get().enable_animations) {
            button.ease({ scale_x: scale, scale_y: scale, duration: PRESS_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD });
        } else {
            button.set_scale(1, 1);
        }
    });
    return button;
}

export function createIconButton(iconName, accessibleName, onClick, styleClass = 'di-icon-button') {
    const icon = createIcon(iconName);
    const button = new St.Button({
        style_class: styleClass,
        child: icon,
        can_focus: true,
        track_hover: true,
        y_align: Clutter.ActorAlign.CENTER,
        accessible_name: accessibleName,
    });
    button.connect('clicked', onClick);
    return { button: addPressFeedback(button), icon };
}

export function createTextButton(text, styleClass, onClick, accessibleName) {
    const button = new St.Button({
        style_class: styleClass,
        label: text,
        can_focus: true,
        track_hover: true,
        y_align: Clutter.ActorAlign.CENTER,
        accessible_name: accessibleName ?? text,
    });
    button.connect('clicked', onClick);
    return addPressFeedback(button);
}

function localArtUri(url) {
    if (typeof url !== 'string' || url.length === 0)
        return null;
    let file = null;
    if (url.startsWith('file://'))
        file = Gio.File.new_for_uri(url);
    else if (url.startsWith('/'))
        file = Gio.File.new_for_path(url);
    return file?.query_exists(null) ? file.get_uri() : null;
}

export function createArt(styleClass) {
    const fallback = createIcon('music', 'di-art-fallback', {
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
        x_expand: true,
        y_expand: true,
    });
    const actor = new St.Widget({
        style_class: styleClass,
        layout_manager: new Clutter.BinLayout(),
        y_align: Clutter.ActorAlign.CENTER,
    });
    actor.add_child(fallback);
    let current;
    const update = (url, icon) => {
        setIcon(fallback, icon, 'music');
        if (url === current)
            return;
        current = url;
        const uri = localArtUri(url);
        fallback.visible = uri === null;
        actor.set_style(uri === null
            ? null
            : `background-image: url("${uri}"); background-size: cover;`);
    };
    return { actor, update };
}

export function createCompact(apps, audio) {
    const actor = createRow('di-compact');
    const art = createArt('di-art-compact');
    const wave = createWave(audio);
    const pause = createIcon('media-pause');
    const alarm = createIcon('timer');
    const time = createLabel('di-figure');
    const space = () => new St.Widget({ x_expand: true });
    const left = space();
    const right = space();
    for (const child of [art.actor, left, wave.actor, pause, right, alarm, time])
        actor.add_child(child);
    const update = ({ media, countdown }, { besideTuck = false } = {}) => {
        actor.text_direction = besideTuck ? Clutter.TextDirection.LTR : Clutter.get_default_text_direction();
        art.actor.visible = Boolean(media);
        left.visible = Boolean(media) && !besideTuck;
        wave.update(Boolean(media?.playing));
        pause.visible = Boolean(media && !media.playing);
        right.visible = Boolean(media && countdown);
        time.visible = alarm.visible = Boolean(countdown);
        alarm.x_expand = !media;
        alarm.x_align = Clutter.ActorAlign.START;
        if (media)
            art.update(media.artUrl, apps.resolve(media.desktopId)?.get_app_info()?.get_icon());
        if (countdown) {
            setIcon(alarm, countdown.running ? 'timer' : 'media-pause');
            setText(time, formatClockDuration(countdown.remainingMs));
        }
    };
    return { actor, update, sleep: () => wave.update(false) };
}

export function createFeedback(emit) {
    const actor = createRow('di-feedback');
    const icon = new St.Icon({ style_class: 'di-icon', y_align: Clutter.ActorAlign.CENTER });
    const text = createColumn('di-text', { y_align: Clutter.ActorAlign.CENTER, x_expand: true });
    const title = createLabel('di-title');
    const detail = createLabel('di-secondary');
    text.add_child(title);
    text.add_child(detail);
    const track = new St.Widget({ style_class: 'di-scrub-track', x_expand: true,
        y_align: Clutter.ActorAlign.CENTER });
    const fill = new St.Widget({ style_class: 'di-scrub-fill' });
    fill.add_constraint(new Clutter.BindConstraint({ source: track, coordinate: Clutter.BindCoordinate.SIZE }));
    track.add_child(fill);
    const figure = createLabel('di-figure');
    const dismiss = createIconButton('close', 'Dismiss',
        () => emit({ tag: 'dismiss' })).button;
    for (const child of [icon, text, track, figure, dismiss])
        actor.add_child(child);
    const update = face => {
        const level = face.tag === 'level';
        const elapsed = face.tag === 'elapsed';
        const notice = face.tag === 'notice';
        icon.style_class = notice ? 'di-notice-icon' : 'di-icon';
        if (notice && face.icon instanceof Gio.Icon)
            icon.gicon = face.icon;
        else
            setIcon(icon, face.icon, elapsed ? 'timer' : 'bell');
        setTone(icon, elapsed ? 'warning' : face.tone);
        setTone(figure, face.tone);
        track.visible = level;
        text.visible = !level;
        figure.visible = level || Boolean(face.figure);
        dismiss.visible = elapsed;
        setText(title, clampText(face.title || face.label, MAX_TEXT));
        setText(detail, clampText(face.body || face.detail, MAX_TEXT));
        detail.visible = Boolean(detail.text);
        if (level) {
            fill.scale_x = face.percent / 100;
            setText(figure, face.value > 1 ? `${Math.round(face.value * 100)}%` : formatPercent(face.value));
            setTone(fill, face.value > 1 ? 'warning' : null);
        } else {
            setText(figure, face.figure);
        }
        actor.accessible_name = [face.label || face.title, detail.text, figure.text].filter(Boolean).join(' ');
    };
    return { actor, update };
}
