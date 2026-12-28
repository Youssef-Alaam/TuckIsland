import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { computeLayout } from '../core/geometry.js';
import { COLORS, MOTION, SIZES, SPACING } from '../core/tokens.js';
import { createCardViews } from './cards.js';
import { createHost } from './host.js';
import { easeProps, easeValue } from './motion.js';
import { createClock, createPillViews, createScrollWinder } from './pill.js';
import { Scope } from './scope.js';

const CARD_FACES = new Set(['media', 'countdown']);

function clockStyle(style) {
    if (!style) {
        const fallback = `color: ${COLORS.text};`;
        return { label: fallback, dot: fallback };
    }
    const { red, green, blue, alpha } = style.color;
    const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
    const color = luminance > 0.6
        ? `rgba(${red}, ${green}, ${blue}, ${(alpha / 255).toFixed(3)})`
        : COLORS.text;
    const dot = `color: ${color};`;
    const label = `font-family: "${style.family}"; font-size: ${style.sizePx}px; ` +
        `font-weight: ${style.weight}; ${dot}`;
    return { label, dot };
}

export function createSurface({ scope, emitGesture }) {
    const own = new Scope();
    scope.defer(() => own.dispose());

    let mounted = true;
    let destroyed = false;
    let cardOpen = false;

    const emit = gesture => {
        if (mounted)
            emitGesture(gesture);
    };

    const host = createHost({ scope: own });
    const root = host.getRoot();
    const stage = host.getStageContainer();
    own.connect(root, 'destroy', () => {
        mounted = false;
        destroyed = true;
    });

    const bindSize = (actor, source) => actor.add_constraint(new Clutter.BindConstraint({
        source,
        coordinate: Clutter.BindCoordinate.SIZE,
    }));

    bindSize(stage, root);

    let parts = null;
    let face = { tag: 'rest' };
    let layout = null;
    let metrics = null;
    let scaleFactor = 1;
    let currentView = null;
    let shown = false;
    let geometryKey = '';
    let clockAnchor = { x: 0, y: 0 };
    let dotAnchor = { x: 0, y: 0 };
    let grab = null;
    const anchors = new Map();

    const place = (actor, anchor) => {
        actor.translation_x = anchor.x - root.x;
        actor.translation_y = anchor.y - root.y;
    };

    const follow = () => {
        for (const [view, anchor] of anchors)
            place(view.actor, anchor);
        place(parts.clock.button, clockAnchor);
        place(parts.clock.dot, dotAnchor);
    };

    own.defer(() => parts?.views.media.cancel());

    const releaseModal = () => {
        if (!grab)
            return;
        const held = grab;
        grab = null;
        if (!destroyed)
            root.reactive = false;
        try {
            Main.popModal(held);
        } catch (error) {
            console.error(error);
        }
    };
    own.defer(releaseModal);

    const setModal = wanted => {
        if (!wanted) {
            releaseModal();
            return;
        }
        if (grab)
            return;
        root.reactive = true;
        grab = Main.pushModal(root, { actionMode: Shell.ActionMode.POPUP });
    };

    const onCapturedEvent = (housing, event) => {
        if (!grab)
            return Clutter.EVENT_PROPAGATE;
        const type = event.type();
        if (type === Clutter.EventType.KEY_PRESS) {
            const symbol = event.get_key_symbol();
            if (symbol === Clutter.KEY_Escape) {
                emit({ tag: 'close' });
                return Clutter.EVENT_STOP;
            }
            const backward = symbol === Clutter.KEY_ISO_Left_Tab;
            if ((backward || symbol === Clutter.KEY_Tab) && global.stage.get_key_focus() === root) {
                root.navigate_focus(null,
                    backward ? St.DirectionType.TAB_BACKWARD : St.DirectionType.TAB_FORWARD,
                    false);
                return Clutter.EVENT_STOP;
            }
        }
        if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN) {
            const target = global.stage.get_event_actor(event);
            if (!target || !housing.contains(target)) {
                emit({ tag: 'press', target: 'backdrop' });
                return Clutter.EVENT_STOP;
            }
        }
        return Clutter.EVENT_PROPAGATE;
    };

    own.defer(() => {
        if (parts)
            global.focus_manager.remove_group(root);
    });

    const createViews = () => {
        const housing = new St.Widget({
            style_class: 'di-housing bms-popup-blur-skip',
            reactive: true,
            track_hover: true,
            clip_to_allocation: true,
        });
        bindSize(housing, stage);
        stage.add_child(housing);

        const views = { ...createPillViews({ emitGesture: emit }), ...createCardViews({ emitGesture: emit }) };
        for (const view of Object.values(views)) {
            view.actor.visible = false;
            housing.add_child(view.actor);
        }

        const clock = createClock({ emitGesture: emit });
        housing.add_child(clock.button);
        housing.add_child(clock.dot);

        const radius = new St.Adjustment({ actor: housing, lower: 0, upper: 1024, value: 0 });
        own.connect(radius, 'notify::value', () => {
            housing.set_style(`border-radius: ${Math.round(radius.value / scaleFactor)}px;`);
        });

        own.connect(root, 'notify::x', follow);
        own.connect(root, 'notify::y', follow);
        own.connect(root, 'captured-event', (_actor, event) => onCapturedEvent(housing, event));
        global.focus_manager.add_group(root);

        const wind = createScrollWinder(emit);
        own.connect(housing, 'scroll-event', (_actor, event) => wind(event));
        own.connect(housing, 'button-release-event', (_actor, event) => {
            if (event.get_button() !== Clutter.BUTTON_MIDDLE)
                return Clutter.EVENT_PROPAGATE;
            emit({ tag: 'media', action: 'toggle' });
            return Clutter.EVENT_STOP;
        });
        own.connect(housing, 'notify::hover', () => emit({ tag: housing.hover ? 'enter' : 'leave' }));

        return { housing, views, clock, radius };
    };

    const ensureViews = () => {
        parts ??= createViews();
        return parts;
    };

    const showView = (view, animate) => {
        const duration = animate ? MOTION.contentMs : 0;
        const previous = currentView;
        currentView = view;
        if (previous === view)
            return;
        if (previous)
            easeProps(previous.actor, { opacity: 0 }, duration, () => previous.actor.hide());
        view.actor.remove_all_transitions();
        view.actor.opacity = previous ? 0 : 255;
        view.actor.show();
        const { housing, clock } = parts;
        housing.set_child_above_sibling(view.actor, null);
        housing.set_child_above_sibling(clock.button, null);
        housing.set_child_above_sibling(clock.dot, null);
        easeProps(view.actor, { opacity: 255 }, duration);
    };

    const updateClock = () => {
        const { clock } = parts;
        clock.update(host.getClockText(), clockStyle(host.getClockStyle()));
        const scale = metrics.scaleFactor || 1;
        const height = SIZES.pillHeight * scale;
        const centerY = metrics.monitorY + metrics.panelHeight / 2;
        clock.button.set_size(metrics.clockWidth, height);
        clockAnchor = { x: metrics.clockX, y: Math.round(centerY - height / 2) };
        const box = host.getUnreadBox();
        const unread = Boolean(box) && (host.getClockUnread() || Boolean(face.unread));
        clock.dot.visible = unread;
        if (unread) {
            clock.dot.set_size(box.width, box.height);
            dotAnchor = { x: box.x, y: box.y };
        }
        if (!unread)
            return 0;
        const overhang = Math.max(0, box.x + box.width - (metrics.clockX + metrics.clockWidth));
        return Math.ceil(overhang / scale / SPACING.xs) * SPACING.xs;
    };

    const headerHeight = () => {
        const scale = metrics.scaleFactor || 1;
        const center = metrics.monitorY + metrics.panelHeight / 2 - layout.y;
        return Math.round(2 * Math.min(Math.max(center, SPACING.md * scale), SPACING.xl * scale));
    };

    const hideStage = () => {
        stage.hide();
        for (const view of Object.values(parts.views))
            view.actor.hide();
        anchors.clear();
        currentView = null;
        shown = false;
        geometryKey = '';
        root.set_position(layout.x, layout.y);
        root.set_size(1, 1);
        host.setObserving(false);
    };

    const collapse = animate => {
        if (!shown)
            return;
        const key = `rest ${layout.x} ${layout.y} ${layout.width} ${layout.height}`;
        if (animate && key === geometryKey)
            return;
        geometryKey = key;
        if (!animate) {
            stage.remove_all_transitions();
            root.remove_all_transitions();
            hideStage();
            return;
        }
        easeProps(root, {
            x: layout.x,
            y: layout.y,
            width: layout.width,
            height: layout.height,
        }, MOTION.collapseMs);
        easeValue(parts.radius, layout.radius, MOTION.collapseMs);
        easeProps(stage, { opacity: 0 }, MOTION.collapseMs, hideStage);
    };

    const expand = animate => {
        const { views, clock, radius } = parts;
        const view = views[face.tag];
        host.setObserving(true);
        const unreadWidth = updateClock();
        view.update(face, {
            layout,
            metrics,
            headerHeight: headerHeight(),
            indicatorWidth: unreadWidth,
        });
        anchors.set(view, { x: layout.x, y: layout.y });

        if (!shown) {
            const origin = computeLayout({ tag: 'rest' }, metrics);
            const start = animate ? { ...origin, width: metrics.clockWidth } : layout;
            root.remove_all_transitions();
            root.set_position(start.x, start.y);
            root.set_size(start.width, start.height);
            radius.value = animate ? origin.radius : layout.radius;
            stage.show();
            shown = true;
        }
        stage.remove_all_transitions();
        stage.opacity = 255;

        const key = `${layout.x} ${layout.y} ${layout.width} ${layout.height} ${layout.radius}`;
        if (key !== geometryKey) {
            const growing = layout.width * layout.height >= root.width * root.height;
            const duration = animate
                ? growing ? MOTION.expandMs : MOTION.collapseMs
                : 0;
            geometryKey = key;
            easeProps(root, {
                x: layout.x,
                y: layout.y,
                width: layout.width,
                height: layout.height,
            }, duration);
            easeValue(radius, layout.radius, duration);
        }
        showView(view, animate);
        follow();
    };

    const wantsCard = () => cardOpen || CARD_FACES.has(face.tag);

    const apply = animate => {
        if (!mounted)
            return;
        if (!CARD_FACES.has(face.tag))
            parts?.views.media.cancel();
        if (!shown && face.tag === 'rest')
            return;
        metrics = host.getMetrics();
        scaleFactor = metrics.scaleFactor || 1;
        layout = computeLayout(face, metrics);
        const covered = host.isCalendarOpen();
        const fullscreen = host.isPrimaryFullscreen();
        const active = layout.visible && !covered && Boolean(ensureViews().views[face.tag]);
        const modal = active && wantsCard() && !fullscreen;

        setModal(modal);
        host.setCardExpanded(modal);
        host.setIslandActive(active);

        if (active)
            expand(animate);
        else
            collapse(animate && !covered);

        if (wantsCard() && (covered || fullscreen))
            emit({ tag: 'close' });
    };

    const refresh = () => apply(false);

    own.defer(host.onMetricsChange(refresh));
    own.defer(host.onClockChange(refresh));
    own.defer(host.onOverviewOrMenuOpen(({ kind, open }) => {
        if (!mounted)
            return;
        if (open && wantsCard())
            emit({ tag: 'close' });
        if (kind === 'calendar')
            apply(false);
    }));
    own.connect(global.display, 'in-fullscreen-changed', () => {
        if (host.isPrimaryFullscreen() && wantsCard())
            emit({ tag: 'close' });
    });

    own.defer(() => {
        mounted = false;
        if (!destroyed) {
            parts?.radius.remove_transition('value');
            root.remove_all_transitions();
            stage.remove_all_transitions();
        }
        anchors.clear();
    });

    return {
        render(nextFace, state) {
            if (!mounted)
                return;
            face = nextFace ?? { tag: 'rest' };
            cardOpen = Boolean(state?.open);
            apply(true);
        },
        getMetrics: () => host.getMetrics(),
        getLayout: () => !shown && face.tag === 'rest'
            ? computeLayout(face, host.getMetrics())
            : layout,
        getHost: () => host,
        unmount: () => own.dispose(),
    };
}
