import Clutter from 'gi://Clutter';
import St from 'gi://St';

import { clampText, formatClockDuration, formatSignedRemaining } from '../core/format.js';
import {
    createArt,
    createColumn,
    createIconButton,
    createLabel,
    createRow,
    createTextButton,
    setText,
} from './pill.js';

const US_PER_SECOND = 1000000;
const MS_PER_SECOND = 1000;
const KEY_SEEK_US = 5 * US_PER_SECOND;
const PRESET_MINUTES = [5, 25, 50];
const PRIMARY_PRESET = 25;
const ADD_MINUTES = 5;
const MAX_TEXT = 160;

function createHeader(emitGesture) {
    const header = createRow('di-card-header');
    header.add_child(new St.Widget({ x_expand: true }));
    header.add_child(createIconButton('window-close-symbolic', 'Close',
        () => emitGesture({ tag: 'close' }), 'di-icon-button di-icon-button-small').button);
    return header;
}

function createScrub(emitGesture) {
    const fill = new St.Widget({ style_class: 'di-scrub-fill' });
    const track = new St.Widget({
        style_class: 'di-scrub-track',
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
    });
    fill.add_constraint(new Clutter.BindConstraint({
        source: track,
        coordinate: Clutter.BindCoordinate.SIZE,
    }));
    track.add_child(fill);

    const area = new St.Widget({
        style_class: 'di-scrub',
        layout_manager: new Clutter.BinLayout(),
        reactive: true,
        can_focus: true,
        track_hover: true,
        x_expand: true,
        accessible_name: 'Seek',
    });
    area.add_child(track);

    const elapsed = createLabel('di-time');
    const remaining = createLabel('di-time di-time-end');
    const row = createRow('di-scrub-row');
    row.add_child(elapsed);
    row.add_child(area);
    row.add_child(remaining);

    let lengthUs = 0;
    let positionUs = 0;
    let grab = null;
    let dragUs = 0;

    const show = shownUs => {
        fill.scale_x = lengthUs > 0 ? Math.min(1, Math.max(0, shownUs / lengthUs)) : 0;
        const shownSeconds = Math.floor(shownUs / US_PER_SECOND);
        const totalSeconds = Math.floor(lengthUs / US_PER_SECOND);
        setText(elapsed, formatClockDuration(shownSeconds * MS_PER_SECOND));
        setText(remaining, formatSignedRemaining((totalSeconds - shownSeconds) * MS_PER_SECOND));
    };

    const positionAt = event => {
        const [stageX] = event.get_coords();
        const [left] = area.get_transformed_position();
        const [width] = area.get_transformed_size();
        const fraction = width > 0 ? Math.min(1, Math.max(0, (stageX - left) / width)) : 0;
        return Math.round(fraction * lengthUs);
    };

    const endDrag = () => {
        grab?.dismiss();
        grab = null;
    };

    const begin = event => {
        endDrag();
        grab = global.stage.grab(area);
        dragUs = positionAt(event);
        show(dragUs);
        return Clutter.EVENT_STOP;
    };

    const move = event => {
        if (!grab)
            return Clutter.EVENT_PROPAGATE;
        dragUs = positionAt(event);
        show(dragUs);
        return Clutter.EVENT_STOP;
    };

    const finish = () => {
        if (!grab)
            return Clutter.EVENT_PROPAGATE;
        endDrag();
        positionUs = dragUs;
        emitGesture({ tag: 'seek', positionUs: dragUs });
        return Clutter.EVENT_STOP;
    };

    area.connect('button-press-event', (_actor, event) =>
        event.get_button() === Clutter.BUTTON_PRIMARY ? begin(event) : Clutter.EVENT_PROPAGATE);
    area.connect('motion-event', (_actor, event) => move(event));
    area.connect('button-release-event', () => finish());
    area.connect('touch-event', (_actor, event) => {
        const type = event.type();
        if (type === Clutter.EventType.TOUCH_BEGIN)
            return begin(event);
        if (type === Clutter.EventType.TOUCH_UPDATE)
            return move(event);
        if (type === Clutter.EventType.TOUCH_END)
            return finish();
        endDrag();
        return Clutter.EVENT_PROPAGATE;
    });
    area.connect('key-press-event', (_actor, event) => {
        const symbol = event.get_key_symbol();
        if (symbol !== Clutter.KEY_Left && symbol !== Clutter.KEY_Right)
            return Clutter.EVENT_PROPAGATE;
        const step = symbol === Clutter.KEY_Right ? KEY_SEEK_US : -KEY_SEEK_US;
        emitGesture({ tag: 'seek', positionUs: Math.min(lengthUs, Math.max(0, positionUs + step)) });
        return Clutter.EVENT_STOP;
    });
    area.connect('destroy', endDrag);

    const update = (nextPositionUs, nextLengthUs) => {
        positionUs = nextPositionUs;
        lengthUs = nextLengthUs;
        if (!grab)
            show(positionUs);
    };

    return { actor: row, update, cancel: endDrag };
}

function createMediaCard(emitGesture) {
    const view = createColumn('di-view di-card');
    const header = createHeader(emitGesture);

    const art = createArt('di-art-card');
    const title = createLabel('di-card-title');
    const artist = createLabel('di-card-artist');
    const names = createColumn('di-card-names', {
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
    });
    names.add_child(title);
    names.add_child(artist);
    const content = createRow('di-card-content');
    content.add_child(art.actor);
    content.add_child(names);

    const scrub = createScrub(emitGesture);

    const media = action => () => emitGesture({ tag: 'media', action });
    const previous = createIconButton('media-skip-backward-symbolic', 'Previous', media('previous'));
    const play = createIconButton('media-playback-start-symbolic', 'Play', media('toggle'),
        'di-icon-button di-icon-button-primary');
    const next = createIconButton('media-skip-forward-symbolic', 'Next', media('next'));
    const transport = createRow('di-transport', {
        x_align: Clutter.ActorAlign.CENTER,
        x_expand: true,
    });
    transport.add_child(previous.button);
    transport.add_child(play.button);
    transport.add_child(next.button);

    const timerIcon = new St.Icon({ icon_name: 'alarm-symbolic', style_class: 'di-icon' });
    const timerLabel = createLabel('di-figure');
    const timerBox = createRow('di-wing-content-tight');
    timerBox.add_child(timerIcon);
    timerBox.add_child(timerLabel);
    const timer = new St.Button({
        style_class: 'di-link-button',
        child: timerBox,
        can_focus: true,
        track_hover: true,
        x_align: Clutter.ActorAlign.END,
        y_align: Clutter.ActorAlign.CENTER,
        x_expand: true,
        accessible_name: 'Open focus timer',
    });
    timer.connect('clicked', () => emitGesture({ tag: 'open', kind: 'countdown' }));

    const controls = new St.Widget({
        style_class: 'di-controls',
        layout_manager: new Clutter.BinLayout(),
    });
    controls.add_child(transport);
    controls.add_child(timer);

    view.add_child(header);
    view.add_child(content);
    view.add_child(scrub.actor);
    view.add_child(new St.Widget({ y_expand: true }));
    view.add_child(controls);

    const update = (face, { layout, headerHeight }) => {
        view.set_size(layout.width, layout.height);
        header.height = headerHeight;
        const item = face.media ?? {};
        art.update(item.artUrl);
        setText(title, clampText(item.title || 'Unknown track', MAX_TEXT));
        const performer = clampText(item.artist, MAX_TEXT);
        setText(artist, performer);
        artist.visible = performer.length > 0;

        const seekable = Boolean(item.canSeek) && face.lengthUs > 0;
        scrub.actor.visible = seekable;
        if (seekable)
            scrub.update(face.positionUs, face.lengthUs);
        else
            scrub.cancel();

        play.icon.icon_name = item.playing
            ? 'media-playback-pause-symbolic'
            : 'media-playback-start-symbolic';
        play.button.accessible_name = item.playing ? 'Pause' : 'Play';
        previous.button.reactive = previous.button.can_focus = Boolean(item.canPrev);
        next.button.reactive = next.button.can_focus = Boolean(item.canNext);
        previous.button.opacity = item.canPrev ? 255 : 96;
        next.button.opacity = item.canNext ? 255 : 96;

        const remaining = face.countdown ? formatClockDuration(face.countdown.remainingMs) : '';
        setText(timerLabel, remaining);
        timerLabel.visible = Boolean(face.countdown);
        timer.accessible_name = face.countdown
            ? `Show focus timer, ${remaining} left`
            : 'Open focus timer';
    };

    return { actor: view, update, cancel: scrub.cancel };
}

function createCountdownCard(emitGesture) {
    const view = createColumn('di-view di-card');
    const header = createHeader(emitGesture);
    const figure = createLabel('di-hero', {
        x_align: Clutter.ActorAlign.CENTER,
        y_expand: true,
    });

    const timer = (action, minutes = 0) => () => emitGesture({ tag: 'timer', action, minutes });

    let running = false;
    const primary = createTextButton('Pause', 'di-button di-button-primary', () => {
        timer(running ? 'pause' : 'resume')();
    });
    const add = createTextButton(`+${ADD_MINUTES}m`, 'di-button', timer('add', ADD_MINUTES),
        `Add ${ADD_MINUTES} minutes`);
    const stop = createTextButton('Stop', 'di-button', timer('stop'), 'Stop focus timer');
    const active = createRow('di-button-row', { x_align: Clutter.ActorAlign.CENTER });
    active.add_child(primary);
    active.add_child(add);
    active.add_child(stop);

    const presets = createRow('di-button-row', { x_align: Clutter.ActorAlign.CENTER });
    for (const minutes of PRESET_MINUTES) {
        const styleClass = minutes === PRIMARY_PRESET ? 'di-button di-button-primary' : 'di-button';
        presets.add_child(createTextButton(`${minutes} min`, styleClass, timer('start', minutes),
            `Start ${minutes} minute focus timer`));
    }

    view.add_child(header);
    view.add_child(figure);
    view.add_child(active);
    view.add_child(presets);

    const update = (face, { layout, headerHeight }) => {
        view.set_size(layout.width, layout.height);
        header.height = headerHeight;
        const idle = !(face.remainingMs > 0);
        running = Boolean(face.running);
        setText(figure, idle ? '00:00' : formatClockDuration(face.remainingMs));
        primary.label = running ? 'Pause' : 'Resume';
        primary.accessible_name = running ? 'Pause' : 'Resume';
        active.visible = !idle;
        presets.visible = idle;
    };

    return { actor: view, update };
}

export function createCardViews({ emitGesture }) {
    return {
        media: createMediaCard(emitGesture),
        countdown: createCountdownCard(emitGesture),
    };
}
