import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { Scope } from './scope.js';

function panelDateMenu() {
    return Main.panel.statusArea.dateMenu ?? null;
}

function transformedBox(actor) {
    if (!actor?.get_stage())
        return null;
    const [x, y] = actor.get_transformed_position();
    const [width, height] = actor.get_transformed_size();
    if (!Number.isFinite(x) || !Number.isFinite(y) || width <= 0 || height <= 0)
        return null;
    return { x, y, width, height };
}

function readClockStyle(label) {
    if (!label?.get_stage())
        return null;
    const node = label.get_theme_node();
    const font = node.get_font();
    const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const rawSize = font.get_size() / 1024;
    const sizePx = font.get_size_is_absolute() ? rawSize / scale : rawSize * 96 / 72;
    const color = node.get_foreground_color();
    return {
        family: font.get_family(),
        sizePx: Math.round(sizePx * 100) / 100,
        weight: Number(font.get_weight()),
        color: { red: color.red, green: color.green, blue: color.blue, alpha: color.alpha },
    };
}

export function createHost({ scope }) {
    const layoutManager = Main.layoutManager;
    const root = new St.Widget({
        name: 'dynamicIslandRoot',
        style_class: 'dynamic-island-root bms-popup-blur-skip',
        reactive: false,
        width: 1,
        height: 1,
    });
    const stageContainer = new St.Widget({
        name: 'dynamicIslandStage',
        style_class: 'dynamic-island-stage',
        visible: false,
    });
    root.add_child(stageContainer);

    layoutManager.addChrome(root, { trackFullscreen: true, affectsStruts: false });
    layoutManager.uiGroup.set_child_above_sibling(root, layoutManager.panelBox);
    scope.defer(() => {
        layoutManager.removeChrome(root);
        root.destroy();
    });

    const metricsListeners = new Set();
    const clockListeners = new Set();
    const openListeners = new Set();
    let islandActive = false;
    let cardExpanded = false;
    let metricsIdle = 0;

    const calendarOpen = () => Boolean(panelDateMenu()?.menu?.isOpen);

    const applyClockVisibility = () => {
        const container = panelDateMenu()?.container;
        if (container)
            container.opacity = islandActive && !calendarOpen() ? 0 : 255;
    };

    const setIslandActive = active => {
        islandActive = Boolean(active);
        applyClockVisibility();
    };

    const setCardExpanded = expanded => {
        const next = Boolean(expanded);
        if (next === cardExpanded)
            return;
        cardExpanded = next;
        Main.messageTray.bannerBlocked = next || calendarOpen();
    };

    scope.defer(() => {
        setIslandActive(false);
        setCardExpanded(false);
    });

    const getPanelHeight = () => layoutManager.panelBox.height;

    const getMetrics = () => {
        const monitor = layoutManager.primaryMonitor;
        const monitorX = monitor?.x ?? 0;
        const monitorY = monitor?.y ?? 0;
        const monitorWidth = monitor?.width ?? global.stage.width;
        const clock = transformedBox(panelDateMenu()?._clockDisplay);
        const left = transformedBox(Main.panel._leftBox);
        const right = transformedBox(Main.panel._rightBox);
        const clockWidth = clock?.width ?? 0;
        return {
            monitorX,
            monitorY,
            monitorWidth,
            panelHeight: getPanelHeight(),
            clockX: clock?.x ?? monitorX + Math.round((monitorWidth - clockWidth) / 2),
            clockWidth,
            leftEdge: left ? left.x + left.width : monitorX,
            rightEdge: right ? right.x : monitorX + monitorWidth,
            scaleFactor: St.ThemeContext.get_for_stage(global.stage).scale_factor,
        };
    };

    const notify = (listeners, argument) => {
        for (const listener of listeners)
            listener(argument);
    };

    let lastMetricsKey = '';
    const flushMetrics = () => {
        metricsIdle = 0;
        const key = JSON.stringify([
            getMetrics(),
            readClockStyle(panelDateMenu()?._clockDisplay),
            transformedBox(panelDateMenu()?._indicator),
        ]);
        if (key !== lastMetricsKey) {
            lastMetricsKey = key;
            notify(metricsListeners);
        }
        return GLib.SOURCE_REMOVE;
    };

    let observation = null;
    const queueMetrics = () => {
        if (observation && metricsIdle === 0)
            metricsIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, flushMetrics);
    };

    const dateMenu = panelDateMenu();

    const startObserving = () => {
        observation = new Scope();
        lastMetricsKey = '';
        const themeContext = St.ThemeContext.get_for_stage(global.stage);
        observation.connect(layoutManager, 'monitors-changed', queueMetrics);
        observation.connect(layoutManager.panelBox, 'notify::allocation', queueMetrics);
        observation.connect(themeContext, 'changed', queueMetrics);
        observation.connect(themeContext, 'notify::scale-factor', queueMetrics);
        for (const box of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
            if (box)
                observation.connect(box, 'notify::allocation', queueMetrics);
        }
        if (dateMenu) {
            observation.connect(dateMenu._clockDisplay, 'notify::allocation', queueMetrics);
            observation.connect(dateMenu._indicator, 'notify::allocation', queueMetrics);
            observation.connect(dateMenu._clockDisplay, 'notify::text', () => {
                notify(clockListeners);
                queueMetrics();
            });
        }
    };

    const stopObserving = () => {
        observation?.dispose();
        observation = null;
        if (metricsIdle !== 0)
            GLib.source_remove(metricsIdle);
        metricsIdle = 0;
    };

    const setObserving = observing => {
        if (Boolean(observing) === Boolean(observation))
            return;
        if (observing)
            startObserving();
        else
            stopObserving();
    };

    scope.defer(() => {
        stopObserving();
        metricsListeners.clear();
        clockListeners.clear();
        openListeners.clear();
    });

    if (dateMenu) {
        scope.connect(dateMenu._indicator, 'notify::visible', () => {
            notify(clockListeners);
            queueMetrics();
        });
        scope.connect(dateMenu.menu, 'open-state-changed', (_menu, open) => {
            applyClockVisibility();
            if (cardExpanded)
                Main.messageTray.bannerBlocked = true;
            notify(openListeners, { kind: 'calendar', open });
        });
    }

    for (const [name, button] of Object.entries(Main.panel.statusArea)) {
        if (name === 'dateMenu' || !button?.menu?.connect)
            continue;
        scope.connect(button.menu, 'open-state-changed', (_menu, open) => {
            notify(openListeners, { kind: 'menu', open });
        });
    }

    scope.connect(Main.overview, 'showing', () => notify(openListeners, { kind: 'overview', open: true }));
    scope.connect(Main.overview, 'hidden', () => notify(openListeners, { kind: 'overview', open: false }));

    const subscribe = (listeners, fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
    };

    return {
        getRoot: () => root,
        getStageContainer: () => stageContainer,
        getMetrics,
        getClockText: () => panelDateMenu()?._clockDisplay?.text ?? '',
        getClockUnread: () => Boolean(panelDateMenu()?._indicator?.visible),
        getUnreadBox: () => transformedBox(panelDateMenu()?._indicator),
        getClockStyle: () => readClockStyle(panelDateMenu()?._clockDisplay),
        isCalendarOpen: calendarOpen,
        setIslandActive,
        setCardExpanded,
        setObserving,
        isPrimaryFullscreen: () => Boolean(layoutManager.primaryMonitor?.inFullscreen),
        getPanelHeight,
        toggleCalendar: () => panelDateMenu()?.menu?.toggle(),
        onMetricsChange: fn => subscribe(metricsListeners, fn),
        onClockChange: fn => subscribe(clockListeners, fn),
        onOverviewOrMenuOpen: fn => subscribe(openListeners, fn),
    };
}
