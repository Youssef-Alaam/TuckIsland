import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { Scope } from './scope.js';

const SETTING = 'minimal-top-bar';
const PANEL_CLASS = 'di-panel-transparent';
const BLUR_ACTOR = /^bms-panel/;

function hold(scope, actor, apply) {
    const lease = new Scope();
    const release = scope.defer(() => lease.dispose());
    lease.connect(actor, 'destroy', release);
    lease.defer(apply());
}

function silence(scope, actor) {
    if (actor instanceof St.Widget && actor.can_focus) {
        hold(scope, actor, () => {
            actor.can_focus = false;
            return () => {
                actor.can_focus = true;
            };
        });
    }
    for (const child of actor.get_children())
        silence(scope, child);
}

function fade(scope, actor) {
    hold(scope, actor, () => {
        const { opacity } = actor;
        actor.opacity = 0;
        Shell.util_set_hidden_from_pick(actor, true);
        return () => {
            Shell.util_set_hidden_from_pick(actor, false);
            actor.opacity = opacity;
        };
    });
}

function unmap(scope, actor) {
    hold(scope, actor, () => {
        const { visible } = actor;
        actor.visible = false;
        return () => {
            actor.visible = visible;
        };
    });
}

function eachChild(scope, box, matches, cover) {
    const covered = new Map();
    const add = child => {
        if (covered.has(child) || !matches(child))
            return;
        const lease = new Scope();
        covered.set(child, scope.defer(() => lease.dispose()));
        cover(lease, child);
    };
    scope.connect(box, 'child-added', (_box, child) => add(child));
    scope.connect(box, 'child-removed', (_box, child) => {
        covered.get(child)?.();
        covered.delete(child);
    });
    box.get_children().forEach(add);
}

function minimize(scope) {
    const { panel } = Main;
    const kept = child => ['activities', 'dateMenu']
        .some(role => panel.statusArea[role]?.container === child);
    const cover = (lease, child) => {
        fade(lease, child);
        silence(lease, child);
    };

    panel.add_style_class_name(PANEL_CLASS);
    scope.defer(() => panel.remove_style_class_name(PANEL_CLASS));
    fade(scope, panel._rightBox);
    eachChild(scope, panel._rightBox, () => true, silence);
    for (const box of [panel._leftBox, panel._centerBox])
        eachChild(scope, box, child => !kept(child), cover);
    eachChild(scope, Main.layoutManager.panelBox, child => BLUR_ACTOR.test(child.name), unmap);
}

export function attachTopBar(settings, scope) {
    let minimal = null;
    const restore = () => {
        minimal?.dispose();
        minimal = null;
    };
    const sync = () => {
        restore();
        if (!settings.get_boolean(SETTING))
            return;
        minimal = new Scope();
        minimize(minimal);
    };
    scope.defer(restore);
    scope.connect(settings, `changed::${SETTING}`, sync);
    sync();
}
