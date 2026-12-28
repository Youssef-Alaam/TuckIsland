import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import St from 'gi://St';

import { clampText, formatClockDuration, formatPercent } from '../core/format.js';
import { PRESS_SCALE } from '../core/tokens.js';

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

function setIcon(icon, source, fallback) {
    const value = source || fallback;
    if (typeof value === 'string') {
        if (icon.icon_name !== value)
            icon.icon_name = value;
    } else if (icon.gicon !== value) {
        icon.gicon = value;
    }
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
        orientation: Clutter.Orientation.VERTICAL,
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
    const icon = new St.Icon({ icon_name: iconName, style_class: 'di-icon' });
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
    const fallback = new St.Icon({
        icon_name: 'audio-x-generic-symbolic',
        style_class: 'di-art-fallback',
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
        setIcon(fallback, icon, 'audio-x-generic-symbolic');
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

export function createCompact(apps) {
    const actor = createRow('di-compact');
    const art = createArt('di-art-compact');
    const playback = createRow('di-bars', { y_align: Clutter.ActorAlign.CENTER });
    [8, 16, 12].forEach(height => {
        const bar = new St.Widget({ style_class: 'di-bar', y_align: Clutter.ActorAlign.CENTER });
        bar.set_style(`height: ${height}px;`);
        playback.add_child(bar);
    });
    const pause = new St.Icon({ icon_name: 'media-playback-pause-symbolic', style_class: 'di-icon' });
    const alarm = new St.Icon({ style_class: 'di-icon' });
    const time = createLabel('di-figure');
    const space = () => new St.Widget({ x_expand: true });
    const left = space();
    const right = space();
    for (const child of [art.actor, left, playback, pause, right, alarm, time])
        actor.add_child(child);
    const update = ({ media, countdown }) => {
        art.actor.visible = left.visible = Boolean(media);
        playback.visible = Boolean(media?.playing);
        pause.visible = Boolean(media && !media.playing);
        right.visible = Boolean(media && countdown);
        time.visible = alarm.visible = Boolean(countdown);
        alarm.x_expand = !media;
        alarm.x_align = Clutter.ActorAlign.START;
        if (media)
            art.update(media.artUrl, apps.resolve(media.desktopId)?.get_app_info()?.get_icon());
        if (countdown) {
            alarm.icon_name = countdown.running ? 'alarm-symbolic' : 'media-playback-pause-symbolic';
            setText(time, formatClockDuration(countdown.remainingMs));
        }
    };
    return { actor, update };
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
    const dismiss = createIconButton('window-close-symbolic', 'Dismiss',
        () => emit({ tag: 'dismiss' })).button;
    for (const child of [icon, text, track, figure, dismiss])
        actor.add_child(child);
    const update = face => {
        const level = face.tag === 'level';
        const elapsed = face.tag === 'elapsed';
        setIcon(icon, face.icon, elapsed ? 'alarm-symbolic' : 'dialog-information-symbolic');
        setTone(icon, elapsed ? 'warning' : face.tone);
        setTone(figure, face.tone);
        track.visible = level;
        text.visible = !level;
        figure.visible = level || Boolean(face.figure);
        dismiss.visible = elapsed || face.tag === 'notice';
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

export function createDots(pages) {
    const row = createRow('di-dots', {
        x_expand: true,
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.START,
    });
    const dots = pages.map(() => {
        const dot = new St.Widget({ style_class: 'di-dot' });
        row.add_child(dot);
        return dot;
    });
    const actor = new St.Bin({ style_class: 'di-pager', child: row, visible: false });
    const update = page => {
        dots.forEach((dot, index) => {
            if (index === page)
                dot.add_style_pseudo_class('selected');
            else
                dot.remove_style_pseudo_class('selected');
        });
    };
    return { actor, update };
}
