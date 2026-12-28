import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import { ensureActorVisibleInScrollView } from 'resource:///org/gnome/shell/misc/animationUtils.js';

import { relativeTime } from '../core/feed.js';
import { TIMINGS } from '../core/tokens.js';
import {
    addPressFeedback,
    createColumn,
    createIconButton,
    createLabel,
    createRow,
    createTextButton,
    setIcon,
    setText,
} from './pill.js';
import { Scope } from './scope.js';

function createNote({ open, dismiss, reveal }) {
    let id = null;
    const icon = new St.Icon({ style_class: 'di-note-icon', y_align: Clutter.ActorAlign.CENTER });
    const app = createLabel('di-note-app', { x_expand: true });
    const time = createLabel('di-note-app');
    const heading = createRow('di-note-heading');
    heading.add_child(app);
    heading.add_child(time);
    const title = createLabel('di-note-title');
    const body = createLabel('di-secondary');
    const text = createColumn('di-note-text', { x_expand: true, y_align: Clutter.ActorAlign.CENTER });
    for (const child of [heading, title, body])
        text.add_child(child);
    const close = createIconButton('close', 'Dismiss', () => dismiss(id),
        'di-icon-button di-small-button').button;
    const content = createRow('di-note-content', { x_expand: true });
    for (const child of [icon, text, close])
        content.add_child(child);
    const actor = addPressFeedback(new St.Button({
        style_class: 'di-note',
        child: content,
        can_focus: true,
        track_hover: true,
        x_expand: true,
    }));
    actor.connect('clicked', () => open(id));
    for (const target of [actor, close])
        target.connect('key-focus-in', () => reveal(actor));

    const update = (item, now) => {
        actor.visible = Boolean(item);
        id = item?.id ?? null;
        setText(app, item?.app);
        setText(title, item?.title);
        setText(body, item?.body);
        if (!item)
            return;
        setIcon(icon, item.icon, 'bell');
        setText(time, relativeTime(item.at, now));
        body.visible = item.body.length > 0;
        actor.accessible_name = [item.app, item.title, item.body].filter(Boolean).join(', ');
        close.accessible_name = `Dismiss ${item.title}`;
    };
    return { actor, update };
}

export function createNotificationsCard(notifications, emit, now) {
    const actor = createColumn('di-card di-notes');
    const heading = createLabel('di-title', { text: 'Notifications' });
    const count = createLabel('di-secondary di-figure', { x_expand: true });
    const clear = createTextButton('Clear all', 'di-button di-button-small', () => {
        notifications.clear();
        draw();
    });
    const header = createRow('di-header');
    for (const child of [heading, count, clear])
        header.add_child(child);

    const empty = createLabel('di-secondary', {
        text: 'No notifications',
        x_align: Clutter.ActorAlign.CENTER,
        y_expand: true,
    });
    const list = createColumn('di-grid');
    const scroll = new St.ScrollView({
        style_class: 'di-notes-list',
        hscrollbar_policy: St.PolicyType.NEVER,
        vscrollbar_policy: St.PolicyType.EXTERNAL,
        enable_mouse_scrolling: false,
        child: list,
    });
    for (const child of [header, empty, scroll])
        actor.add_child(child);

    const handlers = {
        open: id => {
            emit({ tag: 'close' });
            notifications.activate(id);
        },
        dismiss: id => notifications.dismiss(id),
        reveal: card => ensureActorVisibleInScrollView(scroll, card),
    };
    const notes = [];
    let lease = null;
    let settled = false;
    let minute = null;

    const show = ({ items, count: total }) => {
        while (notes.length < items.length) {
            const note = createNote(handlers);
            notes.push(note);
            list.add_child(note.actor);
        }
        const at = now();
        notes.forEach((note, index) => note.update(items[index], at));
        setText(count, total > 0 ? total : '');
        clear.visible = scroll.visible = total > 0;
        empty.visible = total === 0;
        if (settled)
            notifications.acknowledge(new Set(items.map(({ id }) => id)));
    };
    const draw = () => {
        if (lease)
            show(notifications.read());
    };

    const sleep = () => {
        const held = lease;
        lease = null;
        settled = false;
        minute = null;
        held?.dispose();
    };
    const wake = () => {
        if (lease)
            return;
        lease = new Scope();
        lease.defer(notifications.subscribe(draw));
        lease.timeout(GLib, GLib.PRIORITY_DEFAULT, TIMINGS.readSettleMs, () => {
            settled = true;
            draw();
            return GLib.SOURCE_REMOVE;
        });
        scroll.vadjustment.value = 0;
    };
    const update = face => {
        if (minute === face.minute)
            return;
        ({ minute } = face);
        draw();
    };
    const scrollBy = delta => scroll.vadjustment.adjust_for_scroll_event(delta);
    return { actor, update, wake, sleep, scrollBy };
}
