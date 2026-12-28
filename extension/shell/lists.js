import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import { MAX_CLIPS, MAX_TODOS } from '../core/tokens.js';
import {
    addPressFeedback,
    createColumn,
    createIcon,
    createLabel,
    createRow,
    createTextButton,
    setText,
} from './pill.js';

function createListRow(onClick, params = {}) {
    const content = createRow('di-list-content', { x_expand: true });
    const label = createLabel('di-list-text', { x_expand: true });
    content.add_child(label);
    const button = new St.Button({
        style_class: 'di-list-row',
        child: content,
        can_focus: true,
        track_hover: true,
        x_expand: true,
        ...params,
    });
    button.connect('clicked', onClick);
    return { button: addPressFeedback(button), content, label };
}

function createEmpty(text) {
    return createLabel('di-secondary', { text, x_align: Clutter.ActorAlign.CENTER, y_expand: true });
}

export function createTodoCard(emitGesture, { editTodo }) {
    const actor = createColumn('di-card');
    const empty = createEmpty('No tasks yet');
    const list = createColumn('di-list');
    const scroll = new St.ScrollView({
        hscrollbar_policy: St.PolicyType.NEVER,
        vscrollbar_policy: St.PolicyType.AUTOMATIC,
        overlay_scrollbars: true,
        enable_mouse_scrolling: false,
        y_expand: true,
        child: list,
    });
    actor.add_child(empty);
    actor.add_child(scroll);

    const rows = Array.from({ length: MAX_TODOS }, () => {
        let id = null;
        const { button, content, label } = createListRow(() => editTodo('toggle', id),
            { accessible_role: Atk.Role.CHECK_BOX });
        const tick = createIcon('check', 'di-tick');
        const mark = new St.Bin({ style_class: 'di-mark', child: tick, y_align: Clutter.ActorAlign.CENTER });
        content.insert_child_below(mark, label);
        list.add_child(button);
        return item => {
            button.visible = Boolean(item);
            if (!item)
                return;
            id = item.id;
            setText(label, item.text);
            tick.opacity = item.done ? 255 : 0;
            button.accessible_name = item.text;
            button.checked = item.done;
        };
    });

    const entry = new St.Entry({
        style_class: 'di-entry',
        hint_text: 'Add task',
        accessible_name: 'Add task',
        can_focus: true,
        track_hover: true,
        x_expand: true,
    });
    entry.connect('captured-event', (_actor, event) => {
        if ([Clutter.EventType.BUTTON_PRESS, Clutter.EventType.TOUCH_BEGIN].includes(event.type())) {
            emitGesture({ tag: 'press' });
            entry.grab_key_focus();
        }
        return Clutter.EVENT_PROPAGATE;
    });
    entry.clutter_text.connect('activate', () => {
        if (editTodo('add', entry.text))
            entry.text = '';
    });
    const clear = createTextButton('Clear done', 'di-button', () => editTodo('clear'));
    const footer = createRow('di-button-row');
    footer.add_child(entry);
    footer.add_child(clear);
    actor.add_child(footer);

    let previousCount = 0;
    const update = ({ items }) => {
        rows.forEach((show, index) => show(items[index]));
        empty.visible = items.length === 0;
        scroll.visible = !empty.visible;
        entry.hint_text = items.length < MAX_TODOS ? 'Add task' : 'List is full';
        clear.visible = items.some(({ done }) => done);
        if (items.length > previousCount) {
            const adjustment = scroll.vadjustment;
            if (adjustment)
                adjustment.value = Math.max(0, adjustment.upper - adjustment.page_size);
        }
        previousCount = items.length;
    };
    return { actor, update, scrollBy: delta => scroll.vadjustment.adjust_for_scroll_event(delta) };
}

export function createClipboardCard(clipboard) {
    const actor = createColumn('di-card');
    const empty = createEmpty('Clipboard is empty');
    const list = createColumn('di-list', { y_expand: true });
    const clear = createTextButton('Clear', 'di-button di-button-small', () => clipboard.clear());
    clear.x_align = Clutter.ActorAlign.END;
    actor.add_child(empty);
    actor.add_child(list);
    actor.add_child(clear);

    const rows = Array.from({ length: MAX_CLIPS }, () => {
        let id = null;
        const { button, label } = createListRow(() => clipboard.copy(id));
        list.add_child(button);
        return clip => {
            button.visible = clip !== undefined;
            if (clip === undefined)
                return;
            id = clip;
            setText(label, clipboard.preview(clip));
            button.accessible_name = `Copy ${label.text}`;
        };
    });
    const update = ({ ids }) => {
        rows.forEach((show, index) => show(ids[index]));
        empty.visible = ids.length === 0;
        list.visible = clear.visible = !empty.visible;
    };
    return { actor, update };
}
