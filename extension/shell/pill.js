import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Pango from 'gi://Pango';
import St from 'gi://St';

import { clampText, formatClockDuration, formatPercent } from '../core/format.js';

const BUTTONS = St.ButtonMask.ONE | St.ButtonMask.TWO;
const SCROLL_STEP = 1;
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
    const value = source || fallback;
    if (typeof value === 'string') {
        if (icon.icon_name !== value)
            icon.icon_name = value;
    } else if (icon.gicon !== value) {
        icon.gicon = value;
    }
}

export function setTone(actor, tone) {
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
    return { button, icon };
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
    return button;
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
    const update = url => {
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

function createWingButton(styleClass, onPress, onMiddle) {
    const button = new St.Button({
        style_class: `di-wing ${styleClass}`,
        button_mask: BUTTONS,
        can_focus: true,
        track_hover: true,
        clip_to_allocation: true,
    });
    button.connect('clicked', (_button, clickedButton) => {
        if (clickedButton === Clutter.BUTTON_MIDDLE)
            onMiddle();
        else
            onPress();
    });
    return button;
}

function placeWings(view, lead, trail, layout) {
    view.set_size(layout.width, layout.height);
    lead.set_position(0, 0);
    lead.set_size(layout.leadWidth, layout.height);
    trail.set_position(layout.width - layout.trailWidth, 0);
    trail.set_size(layout.trailWidth, layout.height);
}

function setSolo(wing, solo) {
    if (solo)
        wing.add_style_class_name('di-wing-solo');
    else
        wing.remove_style_class_name('di-wing-solo');
}

function createCompactView(emitGesture) {
    const view = new St.Widget({ style_class: 'di-view' });
    const toggle = () => emitGesture({ tag: 'media', action: 'toggle' });
    let leadTarget = 'lead';
    let trailTarget = 'trail';

    const lead = createWingButton('di-wing-lead',
        () => emitGesture({ tag: 'press', target: leadTarget }), toggle);
    const timerIcon = new St.Icon({ style_class: 'di-icon di-secondary' });
    const art = createArt('di-art-compact');
    const title = createLabel('di-compact-title');
    const leadBox = createRow('di-wing-content', {
        x_align: Clutter.ActorAlign.START,
        x_expand: true,
    });
    leadBox.add_child(timerIcon);
    leadBox.add_child(art.actor);
    leadBox.add_child(title);
    lead.set_child(leadBox);

    const trail = createWingButton('di-wing-trail',
        () => emitGesture({ tag: 'press', target: trailTarget }), toggle);
    const trailIcon = new St.Icon({ style_class: 'di-icon di-secondary' });
    const time = createLabel('di-figure');
    const trailBox = createRow('di-wing-content-tight', {
        x_align: Clutter.ActorAlign.END,
        x_expand: true,
    });
    trailBox.add_child(trailIcon);
    trailBox.add_child(time);
    trail.set_child(trailBox);

    view.add_child(lead);
    view.add_child(trail);

    const update = (face, { layout, indicatorWidth }) => {
        placeWings(view, lead, trail, layout);
        const media = face.lead;
        const countdown = face.trail;
        const timerOnly = !media && Boolean(countdown);
        const mediaOnly = Boolean(media) && !countdown;
        const remaining = countdown ? formatClockDuration(countdown.remainingMs) : '';
        const timerGlyph = countdown?.running ? 'alarm-symbolic' : 'media-playback-pause-symbolic';
        leadTarget = timerOnly ? 'trail' : 'lead';
        trailTarget = mediaOnly ? 'lead' : 'trail';

        lead.visible = Boolean(media || countdown);
        trail.visible = lead.visible;
        setSolo(lead, timerOnly);
        setSolo(trail, mediaOnly);
        leadBox.x_align = timerOnly ? Clutter.ActorAlign.CENTER : Clutter.ActorAlign.START;
        trailBox.x_align = mediaOnly ? Clutter.ActorAlign.CENTER : Clutter.ActorAlign.END;
        art.actor.visible = title.visible = Boolean(media);
        timerIcon.visible = timerOnly;
        trailIcon.visible = !timerOnly;
        time.visible = Boolean(countdown);
        trail.set_style(indicatorWidth > 0 ? `padding-left: ${indicatorWidth}px;` : null);

        if (media) {
            art.update(media.artUrl);
            const text = clampText(media.title || media.artist || 'Unknown track', MAX_TEXT);
            setText(title, text);
            lead.accessible_name = `Now playing ${text}`;
        }
        if (timerOnly) {
            setIcon(timerIcon, timerGlyph);
            lead.accessible_name = 'Open focus timer';
        }
        if (countdown) {
            setIcon(trailIcon, timerGlyph);
            setText(time, remaining);
            trail.accessible_name = `Focus timer ${remaining}`;
        } else if (media) {
            setIcon(trailIcon, media.playing
                ? 'media-playback-start-symbolic'
                : 'media-playback-pause-symbolic');
            trail.accessible_name = 'Open media controls';
        }
    };

    return { actor: view, update };
}

function createPassiveWings() {
    const view = new St.Widget({ style_class: 'di-view' });
    const lead = createRow('di-passive-lead', { clip_to_allocation: true });
    const trail = createRow('di-passive-trail', { clip_to_allocation: true });
    view.add_child(lead);
    view.add_child(trail);
    return { view, lead, trail };
}

function createIconText(lead) {
    const icon = new St.Icon({ style_class: 'di-icon', y_align: Clutter.ActorAlign.CENTER });
    const label = createLabel('di-wing-label');
    const box = createRow('di-wing-content', {
        x_align: Clutter.ActorAlign.START,
        x_expand: true,
    });
    box.add_child(icon);
    box.add_child(label);
    lead.add_child(box);
    return { icon, label };
}

function createLevelView() {
    const { view, lead, trail } = createPassiveWings();
    const { icon, label } = createIconText(lead);
    label.add_style_class_name('di-figure');

    const track = new St.Widget({
        style_class: 'di-level-track',
        x_align: Clutter.ActorAlign.END,
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
    });
    const fill = new St.Widget({ style_class: 'di-level-fill' });
    fill.add_constraint(new Clutter.BindConstraint({
        source: track,
        coordinate: Clutter.BindCoordinate.SIZE,
    }));
    track.add_child(fill);
    trail.add_child(track);

    const update = (face, { layout }) => {
        placeWings(view, lead, trail, layout);
        setIcon(icon, face.icon, 'audio-volume-high-symbolic');
        const value = Number.isFinite(face.value) ? Math.max(0, face.value) : 0;
        const maxLevel = face.maxLevel > 0 ? face.maxLevel : 1;
        const over = value > 1;
        setText(label, over ? `${Math.round(value * 100)}%` : formatPercent(value));
        fill.scale_x = Math.min(1, value / maxLevel);
        if (over)
            fill.add_style_class_name('di-level-over');
        else
            fill.remove_style_class_name('di-level-over');
        view.accessible_name = `${face.label || 'Level'} ${label.text}`;
    };

    return { actor: view, update };
}

function createStatusView() {
    const { view, lead, trail } = createPassiveWings();
    const { icon, label } = createIconText(lead);
    const figure = createLabel('di-figure', {
        x_align: Clutter.ActorAlign.END,
        x_expand: true,
    });
    trail.add_child(figure);

    const update = (face, { layout }) => {
        placeWings(view, lead, trail, layout);
        setIcon(icon, face.icon, 'dialog-information-symbolic');
        setText(label, clampText(face.label, MAX_TEXT));
        setText(figure, face.figure);
        setTone(icon, face.tone);
        setTone(figure, face.tone);
        view.accessible_name = [label.text, figure.text].filter(Boolean).join(' ');
    };

    return { actor: view, update };
}

function createElapsedView(emitGesture) {
    const { view, lead, trail } = createPassiveWings();
    const { icon, label } = createIconText(lead);
    icon.icon_name = 'alarm-symbolic';
    setTone(icon, 'warning');
    label.text = 'Focus done';
    view.accessible_name = 'Focus timer finished';
    const dismiss = createTextButton('Dismiss', 'di-button di-button-small',
        () => emitGesture({ tag: 'dismiss' }), 'Dismiss focus timer alert');
    lead.add_style_class_name('di-passive-snug');
    trail.add_style_class_name('di-passive-action');
    dismiss.x_align = Clutter.ActorAlign.END;
    dismiss.x_expand = true;
    trail.add_child(dismiss);

    const update = (_face, { layout }) => {
        placeWings(view, lead, trail, layout);
    };

    return { actor: view, update };
}

function createNoticeView(emitGesture) {
    const view = createColumn('di-view di-notice');
    const icon = new St.Icon({ style_class: 'di-icon', y_align: Clutter.ActorAlign.CENTER });
    const header = createRow('di-card-header');
    header.add_child(icon);
    header.add_child(new St.Widget({ x_expand: true }));
    header.add_child(createIconButton('window-close-symbolic', 'Dismiss',
        () => emitGesture({ tag: 'dismiss' }), 'di-icon-button di-icon-button-small').button);

    const title = createLabel('di-notice-title');
    const body = createLabel('di-notice-body');
    const text = createColumn('di-notice-text', {
        y_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
    });
    text.add_child(title);
    text.add_child(body);

    view.add_child(header);
    view.add_child(text);

    const update = (face, { layout, headerHeight }) => {
        view.set_size(layout.width, layout.height);
        header.height = headerHeight;
        setIcon(icon, face.icon, 'dialog-information-symbolic');
        setTone(icon, face.tone);
        setText(title, clampText(face.title, MAX_TEXT));
        const detail = clampText(face.body, MAX_TEXT);
        setText(body, detail);
        body.visible = detail.length > 0;
        view.accessible_name = [title.text, detail].filter(Boolean).join(', ');
    };

    return { actor: view, update };
}

export function createPillViews({ emitGesture }) {
    return {
        compact: createCompactView(emitGesture),
        level: createLevelView(),
        status: createStatusView(),
        elapsed: createElapsedView(emitGesture),
        notice: createNoticeView(emitGesture),
    };
}

export function createClock({ emitGesture }) {
    const label = new St.Label({
        style_class: 'di-clock-label',
        x_align: Clutter.ActorAlign.CENTER,
        y_align: Clutter.ActorAlign.CENTER,
    });
    label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    const button = createWingButton('di-clock',
        () => emitGesture({ tag: 'press', target: 'clock' }),
        () => emitGesture({ tag: 'media', action: 'toggle' }));
    button.clip_to_allocation = false;
    button.set_child(label);

    const dot = new St.Icon({
        style_class: 'di-unread',
        icon_name: 'message-indicator-symbolic',
        visible: false,
    });

    let styleKey = '';
    const update = (text, style) => {
        setText(label, text);
        button.accessible_name = text;
        if (style.label !== styleKey) {
            styleKey = style.label;
            label.set_style(style.label);
            dot.set_style(style.dot);
        }
    };

    return { button, dot, update };
}

export function createScrollWinder(emitGesture) {
    let accumulated = 0;
    const emit = direction => emitGesture({ tag: 'wind', minutes: direction * SCROLL_STEP });
    return event => {
        if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED)
            return Clutter.EVENT_STOP;
        const direction = event.get_scroll_direction();
        if (direction === Clutter.ScrollDirection.UP) {
            emit(1);
        } else if (direction === Clutter.ScrollDirection.DOWN) {
            emit(-1);
        } else if (direction === Clutter.ScrollDirection.SMOOTH) {
            const [, dy] = event.get_scroll_delta();
            accumulated -= dy;
            while (Math.abs(accumulated) >= 1) {
                const sign = Math.sign(accumulated);
                accumulated -= sign;
                emit(sign);
            }
        }
        return Clutter.EVENT_STOP;
    };
}
