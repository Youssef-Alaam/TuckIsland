import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import { VOLUME_STEP } from '../core/tokens.js';
import { createIcon, createIconButton, createRow, setIcon } from './pill.js';

const DIMMED = 110;
const LEVEL_BUTTON = 'di-icon-button di-level-button';

const clampUnit = value => Math.min(1, Math.max(0, value));

export function createSlider({ name, keyStep, emit, preview, commit }) {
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

    const actor = new St.Widget({
        style_class: 'di-scrub',
        layout_manager: new Clutter.BinLayout(),
        reactive: true,
        can_focus: true,
        track_hover: true,
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
        accessible_name: name,
        accessible_role: Atk.Role.SLIDER,
    });
    actor.add_child(track);

    let value = 0;
    let dragged = 0;
    let grab = null;

    const paint = shown => {
        fill.scale_x = shown;
    };

    const valueAt = event => {
        const [stageX] = event.get_coords();
        const [left] = actor.get_transformed_position();
        const [width] = actor.get_transformed_size();
        return width > 0 ? clampUnit((stageX - left) / width) : 0;
    };

    const endDrag = () => {
        if (!grab)
            return;
        grab.dismiss();
        grab = null;
        emit({ tag: 'hold', active: false });
        paint(value);
    };

    const drag = event => {
        dragged = valueAt(event);
        paint(dragged);
        preview(dragged);
        return Clutter.EVENT_STOP;
    };

    const begin = event => {
        endDrag();
        grab = global.stage.grab(actor);
        emit({ tag: 'hold', active: true });
        return drag(event);
    };

    const move = event => grab ? drag(event) : Clutter.EVENT_PROPAGATE;

    const finish = () => {
        if (!grab)
            return Clutter.EVENT_PROPAGATE;
        value = dragged;
        endDrag();
        commit(dragged);
        return Clutter.EVENT_STOP;
    };

    actor.connect('button-press-event', (_actor, event) =>
        event.get_button() === Clutter.BUTTON_PRIMARY ? begin(event) : Clutter.EVENT_PROPAGATE);
    actor.connect('motion-event', (_actor, event) => move(event));
    actor.connect('button-release-event', () => finish());
    actor.connect('touch-event', (_actor, event) => {
        switch (event.type()) {
        case Clutter.EventType.TOUCH_BEGIN:
            return begin(event);
        case Clutter.EventType.TOUCH_UPDATE:
            return move(event);
        case Clutter.EventType.TOUCH_END:
            return finish();
        default:
            endDrag();
            return Clutter.EVENT_PROPAGATE;
        }
    });
    actor.connect('key-press-event', (_actor, event) => {
        const direction = { [Clutter.KEY_Left]: -1, [Clutter.KEY_Right]: 1 }[event.get_key_symbol()];
        if (!direction)
            return Clutter.EVENT_PROPAGATE;
        commit(clampUnit(value + direction * keyStep()));
        return Clutter.EVENT_STOP;
    });
    actor.connect('destroy', endDrag);
    actor.connect('notify::mapped', () => {
        if (!actor.mapped)
            endDrag();
    });

    const update = next => {
        value = clampUnit(next);
        if (!grab)
            paint(value);
    };

    return { actor, update, cancel: endDrag, dragging: () => grab !== null };
}

function createLevel(source, { slider, draw, changed = draw }) {
    let release = null;
    const wake = () => {
        release ??= source.subscribe(changed);
        draw();
    };
    const sleep = () => {
        slider.cancel();
        release?.();
        release = null;
    };
    return { wake, sleep };
}

export function createVolumeRow(volume, emit, stepped) {
    const actor = createRow('di-level');
    const mute = createIconButton('volume-muted', 'Mute', () => volume.toggleMute(), LEVEL_BUTTON);
    const down = createIconButton('minus', 'Volume down', () => volume.step(-1), LEVEL_BUTTON);
    const up = createIconButton('plus', 'Volume up', () => volume.step(1), LEVEL_BUTTON);
    const slider = createSlider({
        name: 'Volume',
        keyStep: () => VOLUME_STEP,
        emit,
        preview: volume.set,
        commit: volume.set,
    });
    const controls = stepped
        ? [mute.button, down.button, slider.actor, up.button]
        : [mute.button, slider.actor];
    for (const control of controls)
        actor.add_child(control);

    const draw = () => {
        const { available, value, muted, icon } = volume.read();
        actor.opacity = available ? 255 : DIMMED;
        for (const control of controls)
            control.reactive = control.can_focus = available;
        setIcon(mute.icon, icon);
        mute.button.accessible_name = muted ? 'Unmute' : 'Mute';
        slider.update(muted ? 0 : value);
    };
    return { actor, ...createLevel(volume, { slider, draw }) };
}

export function createBrightnessRow(brightness, emit, resized) {
    const actor = createRow('di-level');
    const icon = createIcon('brightness');
    const slider = createSlider({
        name: 'Brightness',
        keyStep: () => VOLUME_STEP,
        emit,
        preview: brightness.set,
        commit: brightness.set,
    });
    actor.add_child(new St.Bin({ style_class: 'di-level-icon', child: icon }));
    actor.add_child(slider.actor);

    const draw = () => {
        const { available, value } = brightness.read();
        actor.visible = available;
        slider.update(value);
    };
    const changed = () => {
        const shown = actor.visible;
        draw();
        if (shown !== actor.visible)
            resized();
    };
    return { actor, ...createLevel(brightness, { slider, draw, changed }) };
}
