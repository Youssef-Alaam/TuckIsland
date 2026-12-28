import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import { clampText, formatClockDuration, formatSignedRemaining } from '../core/format.js';
import { SKIP_SECONDS } from '../core/tokens.js';
import {
    addPressFeedback,
    createArt,
    createColumn,
    createIconButton,
    createLabel,
    createRow,
    createTextButton,
    setIcon,
    setText,
} from './pill.js';
import { createSlider, createVolumeRow } from './slider.js';

const US_PER_SECOND = 1000000;
const MS_PER_SECOND = 1000;
const KEY_SEEK_US = 5 * US_PER_SECOND;
const PRESET_MINUTES = [5, 25, 50];
const PRIMARY_PRESET = 25;
const ADD_MINUTES = 5;
const MAX_TEXT = 160;
const SEGMENTS = [['timer', 'Timer'], ['todo', 'To-Do'], ['clipboard', 'Clipboard']];

function createScrub(emit) {
    const elapsed = createLabel('di-time');
    const remaining = createLabel('di-time di-time-end');
    let lengthUs = 0;

    const show = positionUs => {
        const shownSeconds = Math.floor(positionUs / US_PER_SECOND);
        const totalSeconds = Math.floor(lengthUs / US_PER_SECOND);
        setText(elapsed, formatClockDuration(shownSeconds * MS_PER_SECOND));
        setText(remaining, formatSignedRemaining((totalSeconds - shownSeconds) * MS_PER_SECOND));
    };
    const slider = createSlider({
        name: 'Seek',
        keyStep: () => lengthUs > 0 ? KEY_SEEK_US / lengthUs : 0,
        emit,
        preview: fraction => show(fraction * lengthUs),
        commit: fraction => emit({ tag: 'seek', positionUs: Math.round(fraction * lengthUs) }),
    });
    const actor = createRow('di-scrub-row');
    for (const child of [elapsed, slider.actor, remaining])
        actor.add_child(child);

    const update = (positionUs, nextLengthUs) => {
        lengthUs = nextLengthUs;
        slider.update(lengthUs > 0 ? positionUs / lengthUs : 0);
        if (!slider.dragging())
            show(positionUs);
    };
    return { actor, update, cancel: slider.cancel };
}

export function createMediaCard(emitGesture, volume) {
    const actor = createColumn('di-card di-media');
    const empty = createLabel('di-secondary', {
        text: 'Nothing playing',
        x_align: Clutter.ActorAlign.CENTER,
        y_expand: true,
    });
    const view = createColumn('di-media', { y_expand: true, y_align: Clutter.ActorAlign.CENTER });
    const mixer = createVolumeRow(volume, emitGesture, true);
    for (const child of [empty, view, mixer.actor])
        actor.add_child(child);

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
    const previous = createIconButton('media-prev', 'Previous', media('previous'));
    const play = createIconButton('media-play', 'Play', media('toggle'),
        'di-icon-button di-icon-button-primary');
    const next = createIconButton('media-next', 'Next', media('next'));
    const skip = (label, seconds, name) => createTextButton(label, 'di-icon-button di-text-button',
        () => emitGesture({ tag: 'skip', seconds }), name);
    const rewind = skip(`\u2212${SKIP_SECONDS}`, -SKIP_SECONDS, `Back ${SKIP_SECONDS} seconds`);
    const forward = skip(`+${SKIP_SECONDS}`, SKIP_SECONDS, `Forward ${SKIP_SECONDS} seconds`);
    const transport = createRow('di-transport', {
        x_align: Clutter.ActorAlign.CENTER,
        x_expand: true,
    });
    for (const button of [previous.button, rewind, play.button, forward, next.button])
        transport.add_child(button);
    for (const child of [content, scrub.actor, transport])
        view.add_child(child);

    const update = face => {
        const item = face.media ?? {};
        view.visible = Boolean(face.media);
        empty.visible = !face.media;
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

        setIcon(play.icon, item.playing ? 'media-pause' : 'media-play');
        play.button.accessible_name = item.playing ? 'Pause' : 'Play';
        previous.button.visible = Boolean(item.canPrev);
        next.button.visible = Boolean(item.canNext);
        rewind.visible = forward.visible = Boolean(item.canSeek);
    };

    return { actor, update, cancel: scrub.cancel, wake: mixer.wake, sleep: mixer.sleep };
}

export function createTimerCard(emitGesture) {
    const view = createColumn('di-card');
    const figure = createLabel('di-hero', {
        x_align: Clutter.ActorAlign.CENTER,
        y_expand: true,
    });

    const timer = (action, minutes = 0) => () => emitGesture({ tag: 'timer', action, minutes });

    let running = false;
    const primary = createTextButton('Pause', 'di-button di-button-primary', () => {
        timer(running ? 'pause' : 'resume')();
    });
    const add = createTextButton(`+${ADD_MINUTES} min`, 'di-button', timer('add', ADD_MINUTES),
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

    view.add_child(figure);
    view.add_child(active);
    view.add_child(presets);

    const update = face => {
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

export function createSettingsCard(emitGesture, utility, preferences) {
    const actor = createColumn('di-card');
    const heading = createLabel('di-secondary', { text: 'Utility slot' });
    const segments = createRow('di-segments', { accessible_role: Atk.Role.PANEL, accessible_name: 'Utility slot' });
    segments.layout_manager.homogeneous = true;
    const buttons = SEGMENTS.map(([widget, label]) => {
        const button = new St.Button({
            style_class: 'di-segment',
            label,
            accessible_name: label,
            accessible_role: Atk.Role.RADIO_BUTTON,
            can_focus: true,
            track_hover: true,
            x_expand: true,
        });
        button.connect('clicked', () => utility.choose(widget));
        segments.add_child(addPressFeedback(button));
        return [widget, button];
    });
    const all = createTextButton('All settings', 'di-button', () => {
        emitGesture({ tag: 'close' });
        preferences();
    });
    all.x_align = Clutter.ActorAlign.CENTER;
    const center = createColumn('di-settings', { y_expand: true, y_align: Clutter.ActorAlign.CENTER });
    center.add_child(heading);
    center.add_child(segments);
    center.add_child(all);
    actor.add_child(center);
    const update = ({ widget: selected }) => {
        for (const [widget, button] of buttons)
            button.checked = widget === selected;
    };
    return { actor, update };
}
