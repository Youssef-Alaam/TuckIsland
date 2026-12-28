import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { withinRect } from '../core/geometry.js';

const READ_TIMEOUT_MS = 3000;

function releasePoint() {
    const event = Clutter.get_current_event();
    const type = event?.type();
    const primary = type === Clutter.EventType.TOUCH_END
        || type === Clutter.EventType.BUTTON_RELEASE && event.get_button() === Clutter.BUTTON_PRIMARY;
    return primary ? event.get_coords() : null;
}

export function attachWebDrop({ root, web, busy, display, highlight, settle, inside, scope }) {
    let session = null;

    const withdraw = held => {
        held.over = false;
        display(null);
        web.show(null);
    };
    const detach = held => {
        held.stopMonitor?.();
        held.stopMonitor = null;
    };
    const cancel = () => {
        const held = session;
        if (!held)
            return;
        session = null;
        detach(held);
        held.stopTimeout?.();
        held.cancellable.cancel();
        withdraw(held);
    };
    const launch = held => {
        const { target } = held;
        cancel();
        if (target)
            web.open(target.uri);
    };
    const present = held => {
        if (!held.target) {
            highlight(false);
            return;
        }
        web.show(held.target);
        display({ kind: 'web', action: held.target.action });
    };
    const read = held => {
        held.stopTimeout = scope.timeout(GLib, GLib.PRIORITY_DEFAULT, READ_TIMEOUT_MS, () => {
            if (session === held)
                cancel();
            return GLib.SOURCE_REMOVE;
        });
        web.read(held.cancellable, target => {
            if (session !== held)
                return;
            held.stopTimeout();
            held.target = target;
            if (held.accepted)
                launch(held);
            else if (held.over)
                present(held);
        });
    };
    const over = () => {
        const held = session;
        if (!held || held.accepted)
            return DND.DragMotionResult.CONTINUE;
        const entered = !held.over;
        held.over = true;
        if (held.target === undefined && !held.stopTimeout)
            read(held);
        else if (entered && held.target)
            present(held);
        return held.target === null ? DND.DragMotionResult.NO_DROP : DND.DragMotionResult.COPY_DROP;
    };

    const begin = () => {
        cancel();
        if (busy() || Main.sessionMode.isLocked || !web.offered())
            return;
        const held = { over: false, accepted: false, target: undefined, cancellable: new Gio.Cancellable() };
        const monitor = {
            dragMotion(event) {
                if (held.over && !(event.targetActor && root.contains(event.targetActor)))
                    withdraw(held);
                return DND.DragMotionResult.CONTINUE;
            },
        };
        session = held;
        DND.addDragMonitor(monitor);
        highlight(true);
        held.stopMonitor = scope.defer(() => {
            DND.removeDragMonitor(monitor);
            highlight(false);
        });
    };
    const end = () => {
        const point = releasePoint();
        const within = point ? withinRect(root, ...point) : inside();
        const held = session;
        const dropped = Boolean(held?.over && point && within);
        settle(within);
        if (!dropped) {
            cancel();
            return;
        }
        detach(held);
        held.accepted = true;
        web.show(null);
        if (held.target !== undefined)
            launch(held);
    };

    scope.connect(Main.xdndHandler, 'drag-begin', begin);
    scope.connect(Main.xdndHandler, 'drag-end', end);
    scope.connect(Main.sessionMode, 'updated', () => {
        if (Main.sessionMode.isLocked)
            cancel();
    });
    scope.defer(cancel);
    return { over, active: () => session !== null };
}
