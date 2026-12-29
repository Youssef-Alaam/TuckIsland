import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { attachWebDrop } from './webDrop.js';

export function attachDropTarget({ root, background, apps, web, emit, scope, inside }) {
    let monitoring = false;
    let preview = null;
    let restore = null;
    let disconnectEnd = null;
    let origin = null;
    const grid = () => Main.overview._overview?.controls?.appDisplay;
    const locate = id => {
        const view = grid();
        const icon = view?._items?.get?.(id);
        const [page, position] = (icon && view._grid?.getItemPosition?.(icon)) ?? [-1, -1];
        return position < 0 ? null : { id, page, position };
    };
    const rearrange = () => {
        const view = grid();
        view?._redisplay?.();
        const icon = origin && view?._items?.get?.(origin.id);
        if (icon && view._pageManager?.getAppPosition?.(origin.id)?.[0] === -1)
            view._moveItem?.(icon, origin.page, origin.position);
    };
    const inspect = source => {
        if (!(source instanceof AppDisplay.AppIcon))
            return null;
        const id = source.app?.get_id();
        if (!id || apps.resolve(id) !== source.app)
            return null;
        return { id, action: apps.inspect(id) };
    };
    const display = item => {
        if (preview?.id === item?.id && preview?.action === item?.action)
            return;
        preview = item;
        emit({ tag: 'drag', item, inside: inside() });
    };
    const highlight = active => {
        if (active)
            background.add_style_class_name('di-target');
        else
            background.remove_style_class_name('di-target');
    };
    const webDrop = attachWebDrop({
        root,
        web,
        busy: () => monitoring,
        display,
        highlight,
        settle(within) {
            if (!preview && !within)
                return;
            preview = null;
            emit({ tag: 'drag', item: null, inside: within });
        },
        inside,
        scope,
    });
    const monitor = {
        dragMotion(event) {
            if (!event.targetActor || !root.contains(event.targetActor))
                display(null);
            return DND.DragMotionResult.CONTINUE;
        },
    };
    const end = () => {
        if (!monitoring)
            return;
        DND.removeDragMonitor(monitor);
        monitoring = false;
        highlight(false);
        display(null);
        disconnectEnd?.();
        disconnectEnd = null;
        restore?.();
        restore = null;
        origin = null;
    };
    scope.connect(Main.overview, 'item-drag-begin', (_overview, source) => {
        if (!inspect(source) || monitoring || webDrop.active())
            return;
        disconnectEnd = scope.connect(Main.overview, 'item-drag-end', end);
        monitoring = true;
        origin = locate(source.id);
        highlight(true);
        DND.addDragMonitor(monitor);
    });
    for (const signal of ['item-drag-cancelled', 'hiding'])
        scope.connect(Main.overview, signal, end);
    root._delegate = {
        handleDragOver(source) {
            if (source === Main.xdndHandler)
                return webDrop.over();
            const item = monitoring ? inspect(source) : null;
            if (!item)
                return DND.DragMotionResult.CONTINUE;
            display(item);
            return item.action === 'add' ? DND.DragMotionResult.COPY_DROP : DND.DragMotionResult.NO_DROP;
        },
        acceptDrop(source) {
            const item = monitoring ? inspect(source) : null;
            if (!item)
                return false;
            const view = grid();
            if (view?.mapped && typeof view._savePages === 'function' && typeof view._redisplay === 'function') {
                restore = scope.override(view, '_savePages', () => () => {
                    restore();
                    rearrange();
                });
            }
            if (item.action === 'add')
                apps.edit('add', item.id);
            return true;
        },
    };
    scope.defer(() => {
        end();
        root._delegate = null;
    });
}
