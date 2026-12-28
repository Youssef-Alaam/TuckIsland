import Clutter from 'gi://Clutter';
import St from 'gi://St';

import { addPressFeedback, createColumn, createLabel, createRow, createTextButton } from './pill.js';

const center = { x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER, y_expand: true };

function appIcon(app, size) {
    return app?.create_icon_texture(size) ??
        new St.Icon({ icon_name: 'application-x-executable-symbolic', style_class: 'di-missing' });
}

export function createShelf(apps, emit, preferences) {
    const actor = createColumn('di-card');
    const row = createRow('di-apps', center);
    const empty = createRow('di-apps', center);
    empty.add_child(createLabel('di-secondary', { text: 'Drag apps from the Dash' }));
    empty.add_child(createTextButton('Add apps', 'di-button di-button-primary', () => {
        emit({ tag: 'close' });
        preferences();
    }));
    const menu = createRow('di-apps', { ...center, visible: false });
    const label = createLabel('di-title');
    let selected = null;
    const cancel = () => {
        selected = null;
        menu.hide();
        row.visible = !empty.visible;
    };
    const remove = createTextButton('Remove', 'di-button di-remove', () => {
        const id = selected;
        cancel();
        apps.edit('remove', id);
    });
    menu.add_child(label);
    menu.add_child(remove);
    actor.add_child(empty);
    actor.add_child(row);
    actor.add_child(menu);
    const showMenu = (id, name) => {
        emit({ tag: 'open', kind: 'apps' });
        selected = id;
        label.text = name;
        row.hide();
        menu.show();
        remove.grab_key_focus();
        return Clutter.EVENT_STOP;
    };
    let previous = null;
    const update = ({ ids }) => {
        if (previous === ids)
            return;
        previous = ids;
        cancel();
        row.destroy_all_children();
        empty.visible = ids.length === 0;
        row.visible = !empty.visible;
        for (const id of ids) {
            const app = apps.resolve(id);
            const name = app?.get_name() ?? id;
            const tile = createColumn('di-app-tile');
            const icon = appIcon(app, 40);
            icon.x_align = Clutter.ActorAlign.CENTER;
            tile.add_child(icon);
            tile.add_child(createLabel('di-app-name', { text: name, x_align: Clutter.ActorAlign.CENTER }));
            const button = new St.Button({
                style_class: 'di-app', child: tile, accessible_name: name,
                can_focus: true, track_hover: true, opacity: app ? 255 : 120,
            });
            button.connect('button-press-event', (_actor, event) =>
                event.get_button() === Clutter.BUTTON_SECONDARY ? showMenu(id, name) : Clutter.EVENT_PROPAGATE);
            button.connect('key-press-event', (_actor, event) =>
                [Clutter.KEY_Menu, Clutter.KEY_Delete].includes(event.get_key_symbol())
                    ? showMenu(id, name) : Clutter.EVENT_PROPAGATE);
            button.connect('clicked', () => {
                if (!app)
                    return showMenu(id, name);
                emit({ tag: 'close' });
                apps.activate(id);
            });
            row.add_child(addPressFeedback(button));
        }
    };
    return { actor, update, cancel, removing: () => Boolean(selected) };
}

export function createDrop(apps) {
    const actor = createRow('di-drop');
    const icon = new St.Bin({ y_align: Clutter.ActorAlign.CENTER });
    const label = createLabel('di-title', { x_expand: true });
    actor.add_child(icon);
    actor.add_child(label);
    const update = ({ id, action }) => {
        const app = apps.resolve(id);
        icon.child = appIcon(app, 32);
        label.text = action === 'duplicate' ? 'Already pinned' :
            action === 'full' ? 'Shelf full' : `Pin ${app?.get_name() ?? id}`;
    };
    return { actor, update };
}
