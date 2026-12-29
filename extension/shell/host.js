import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { Scope } from './scope.js';

export function createHost({ scope, focus, refresh, environment }) {
    const manager = Main.layoutManager;
    const context = St.ThemeContext.get_for_stage(global.stage);
    const root = new St.Widget({
        name: 'dynamicIslandRoot',
        style_class: 'dynamic-island-root bms-popup-blur-skip',
        accessible_name: 'Dynamic Island',
        reactive: true,
        track_hover: true,
    });
    const housing = new St.Widget({
        name: 'dynamicIslandStage',
        style_class: 'di-housing bms-popup-blur-skip',
        clip_to_allocation: true,
    });
    root.add_child(housing);
    const refreshVisibility = () => {
        root.show();
        root.get_allocation_box();
        manager._updateVisibility?.();
    };
    const primary = manager.primaryMonitor;
    if (primary)
        root.set_position(primary.x + Math.floor(primary.width / 2), primary.y);
    root.set_size(1, 1);
    manager.addChrome(root, { trackFullscreen: true, affectsStruts: false });
    scope.defer(() => {
        manager.removeChrome(root);
        root.destroy();
    });
    refreshVisibility();
    manager.uiGroup.set_child_above_sibling(root, manager.panelBox);
    Main.ctrlAltTabManager.addGroup(root, 'Dynamic Island', 'view-app-grid-symbolic', {
        focusCallback: focus,
    });

    let expanded = false;
    let date = null;
    let binding = null;
    const calendarOpen = () => Boolean(date?.menu.isOpen);
    const setCardExpanded = active => {
        expanded = active;
        Main.messageTray.bannerBlocked = expanded || calendarOpen();
    };
    const bindDate = () => {
        const menu = Main.panel.statusArea.dateMenu;
        if (date === menu)
            return;
        binding?.dispose();
        binding = new Scope();
        date = menu;
        if (!menu)
            return;
        const { container, can_focus: focusable } = menu;
        const { opacity } = container;
        container.opacity = 0;
        menu.can_focus = false;
        Shell.util_set_hidden_from_pick(container, true);
        const restore = binding.defer(() => {
            Shell.util_set_hidden_from_pick(container, false);
            menu.can_focus = focusable;
            container.opacity = opacity;
        });
        binding.connect(container, 'destroy', () => {
            restore();
            binding.dispose();
            date = null;
        });
        binding.connect(menu.menu, 'open-state-changed', () => {
            environment();
            setCardExpanded(expanded);
        });
    };
    scope.defer(() => {
        setCardExpanded(false);
        binding?.dispose();
    });
    bindDate();
    const getMetrics = () => {
        const monitor = manager.primaryMonitor;
        const monitorX = monitor?.x ?? 0;
        const monitorWidth = monitor?.width ?? global.stage.width;
        const edges = [Main.panel._leftBox, Main.panel._rightBox]
            .filter(box => box?.mapped && box.width > 0)
            .map(box => ({ x: box.get_transformed_position()[0], width: box.width }))
            .sort((a, b) => a.x - b.x);
        const center = monitorX + monitorWidth / 2;
        return {
            monitorX, monitorWidth, monitorY: monitor?.y ?? 0,
            leftEdge: edges[0]?.x < center ? edges[0].x + edges[0].width : monitorX,
            rightEdge: edges.at(-1)?.x > center ? edges.at(-1).x : monitorX + monitorWidth,
            scaleFactor: context.scale_factor,
        };
    };
    if (Main.panel._centerBox)
        scope.connect(Main.panel._centerBox, 'child-added', bindDate);
    for (const box of [Main.panel._leftBox, Main.panel._rightBox].filter(Boolean))
        scope.connect(box, 'notify::allocation', refresh);
    scope.connect(context, 'notify::scale-factor', refresh);
    scope.connect(manager, 'monitors-changed', () => {
        refresh();
        refreshVisibility();
        environment();
    });
    for (const button of Object.values(Main.panel.statusArea)) {
        if (button !== date && button?.menu?.connect)
            scope.connect(button.menu, 'open-state-changed', environment);
    }
    scope.connect(Main.overview, 'showing', environment);
    scope.connect(Main.overview, 'hidden', environment);
    scope.connect(global.display, 'in-fullscreen-changed', environment);
    scope.connect(root, 'notify::mapped', environment);

    return {
        getRoot: () => root,
        getStageContainer: () => housing,
        getMetrics,
        setCardExpanded,
        isCalendarOpen: calendarOpen,
        isMenuOpen: () => Object.values(Main.panel.statusArea).some(button => button?.menu?.isOpen),
        isHidden: () => !root.mapped,
        toggleCalendar: () => Main.panel.toggleCalendar(),
    };
}
