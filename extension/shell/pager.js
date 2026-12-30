import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Config from 'resource:///org/gnome/shell/misc/config.js';

const SHELL_MAJOR = Number.parseInt(Config.PACKAGE_VERSION, 10) || 49;

const PAGE_NAMES = Object.freeze({
    calendar: 'Calendar page',
    apps: 'Apps page',
    home: 'Home page',
    media: 'Now Playing page',
    notifications: 'Notifications page',
    utility: 'Utility page',
    settings: 'Settings page',
});
const FLOOR_NAMES = Object.freeze({ time: 'Time and date', actions: 'Action panel' });

function createDots(names, styleClass, orientation, choose) {
    const vertical = orientation === Clutter.Orientation.VERTICAL;
    const actor = new St.BoxLayout({
        style_class: styleClass,
        ...(SHELL_MAJOR >= 48 ? { orientation } : { vertical }),
        accessible_role: Atk.Role.PAGE_TAB_LIST,
    });
    const buttons = names.map((name, index) => {
        const dot = new St.Widget({
            style_class: 'di-dot',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const button = new St.Button({
            style_class: 'di-dot-button',
            child: dot,
            can_focus: true,
            track_hover: true,
            accessible_name: name,
            accessible_role: Atk.Role.PAGE_TAB,
        });
        button.connect('clicked', () => choose(index));
        actor.add_child(button);
        return button;
    });
    const update = selected => {
        buttons.forEach((button, index) => {
            button.checked = index === selected;
        });
    };
    return { actor, update };
}

export function createPager(pages, emit) {
    const dots = createDots(pages.map(page => PAGE_NAMES[page]), 'di-dots', Clutter.Orientation.HORIZONTAL,
        index => emit({ tag: 'go', page: pages[index] }));
    dots.actor.x_expand = true;
    dots.actor.x_align = Clutter.ActorAlign.CENTER;
    return {
        actor: new St.Bin({ style_class: 'di-pager', child: dots.actor, visible: false }),
        update: dots.update,
    };
}

export function createRail(floors, emit) {
    return createDots(floors.map(floor => FLOOR_NAMES[floor]), 'di-rail', Clutter.Orientation.VERTICAL,
        floor => emit({ tag: 'floor', floor }));
}
