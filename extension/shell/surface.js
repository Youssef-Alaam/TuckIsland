import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { computeLayout } from '../core/geometry.js';
import { PAGES, TIMINGS } from '../core/tokens.js';
import { createMediaCard, createSettingsCard, createTimeCard, createTimerCard } from './cards.js';
import { attachDropTarget } from './dropTarget.js';
import { createHost } from './host.js';
import { createClipboardCard, createTodoCard } from './lists.js';
import { createMotion } from './motion.js';
import { createCompact, createDots, createFeedback } from './pill.js';
import { Scope } from './scope.js';
import { createScroll } from './scroll.js';
import { createDrop, createShelf } from './shelf.js';

const BUTTONS = Clutter.ModifierType.BUTTON1_MASK | Clutter.ModifierType.BUTTON2_MASK |
    Clutter.ModifierType.BUTTON3_MASK | Clutter.ModifierType.BUTTON4_MASK | Clutter.ModifierType.BUTTON5_MASK;

export function createSurface({ scope, apps, utility, clipboard, now, emitGesture, preferences }) {
    const own = new Scope();
    scope.defer(() => own.dispose());
    let mounted = true;
    let layout = null;
    let scale = 1;
    let view = null;
    let shownPage = -1;
    let face = null;
    let state = null;
    let pressed = false;
    let grab = null;
    let escape = null;
    const emit = gesture => {
        if (mounted)
            emitGesture(gesture);
    };
    const host = createHost({
        scope: own,
        focus: () => emit({ tag: 'press' }),
        refresh: () => {
            if (mounted && face)
                apply(false);
        },
        environment: () => syncEnvironment(),
    });
    const root = host.getRoot();
    own.connect(root, 'destroy', () => {
        mounted = false;
    });
    const housing = host.getStageContainer();
    const background = new St.Widget({ style_class: 'di-background' });
    housing.add_child(background);
    const dots = createDots(PAGES);
    housing.add_child(dots.actor);
    const inside = () => {
        const [x, y] = global.get_pointer();
        return x >= root.x && x < root.x + root.width && y >= root.y && y < root.y + root.height;
    };
    const side = () => global.get_pointer()[0] < root.x + root.width / 2 ? 'left' : 'right';
    function syncEnvironment() {
        pressed = false;
        emit({
            tag: 'environment', overview: Main.overview.visible,
            fullscreen: host.isHidden(),
            menuOpen: host.isMenuOpen(), inside: inside(),
        });
    }
    const motion = createMotion(housing, frame => {
        const width = Math.max(1, Math.min(layout.maxWidth, Math.round(frame.width)));
        const height = Math.max(1, Math.round(frame.height));
        const radius = Math.round(Math.min(width / 2, height / 2, Math.max(0, frame.radius)) / scale);
        housing.set_position(Math.round((layout.width - width) / 2), 2 * scale);
        housing.set_size(width, height);
        background.set_size(width, height);
        const style = `border-radius: ${radius}px;`;
        if (background.style !== style)
            background.style = style;
        const x = Math.round((width - layout.width) / 2);
        const y = Math.round((height - layout.height) / 2);
        view?.actor.set_position(x, y);
        dots.actor.set_position(x, y + layout.height - dots.actor.height);
    }, own);

    const views = new Map();
    const factories = {
        apps: () => createShelf(apps, emit, preferences),
        clock: () => createTimeCard(own),
        media: () => createMediaCard(emit),
        timer: () => createTimerCard(emit),
        todo: () => createTodoCard(emit, utility),
        clipboard: () => createClipboardCard(clipboard),
        settings: () => createSettingsCard(emit, utility, preferences),
        compact: () => createCompact(apps),
        feedback: () => createFeedback(emit),
        drop: () => createDrop(apps),
    };
    const conceal = (actor, direction) => {
        actor.remove_all_transitions();
        if (!direction) {
            actor.hide();
            return;
        }
        actor.ease({
            translation_x: -direction * layout.width,
            opacity: 0,
            duration: TIMINGS.pageSlideMs,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            onComplete: () => actor.hide(),
        });
    };
    const reveal = (actor, direction, animate) => {
        actor.remove_all_transitions();
        actor.translation_x = direction * layout.width;
        actor.opacity = animate ? 0 : 255;
        actor.show();
        if (!animate)
            return;
        actor.ease({
            translation_x: 0,
            opacity: 255,
            delay: !direction && layout.height > housing.height + 32 * scale ? TIMINGS.revealDelayMs : 0,
            duration: direction ? TIMINGS.pageSlideMs : 110,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
        });
    };
    const show = (key, page) => {
        if (key && !views.has(key)) {
            const created = factories[key]();
            views.set(key, created);
            housing.add_child(created.actor);
        }
        const next = views.get(key);
        if (next !== view) {
            const previous = view;
            const animate = St.Settings.get().enable_animations && root.mapped;
            const direction = animate && page >= 0 && shownPage >= 0 ? Math.sign(page - shownPage) : 0;
            previous?.cancel?.();
            view = next;
            for (const { actor } of views.values()) {
                if (actor.visible && actor !== view?.actor)
                    conceal(actor, actor === previous?.actor ? direction : 0);
            }
            if (view)
                reveal(view.actor, direction, animate);
            if (page >= 0 && shownPage < 0)
                reveal(dots.actor, 0, animate);
            else if (page < 0)
                conceal(dots.actor, 0);
        }
        shownPage = page;
        if (view) {
            view.actor.set_size(layout.width, layout.height);
            view.update(face);
        }
        dots.actor.width = layout.width;
        dots.update(page);
    };
    const release = () => {
        if (grab) {
            const held = grab;
            grab = null;
            Main.popModal(held);
        }
    };
    own.defer(release);
    const dismiss = () => {
        if (view?.removing?.())
            view.cancel();
        else
            emit({ tag: 'close' });
    };
    const syncGrab = expanded => {
        if (!expanded || !state.pinned)
            release();
        else if (!grab) {
            grab = Main.pushModal(root, { actionMode: Shell.ActionMode.POPUP });
            if (grab.get_seat_state() !== Clutter.GrabState.ALL) {
                release();
                emit({ tag: 'demote' });
            }
        }
        if (expanded && !escape) {
            escape = own.connect(global.stage, 'captured-event', (_actor, event) => {
                if (event.type() !== Clutter.EventType.KEY_PRESS ||
                    event.get_key_symbol() !== Clutter.KEY_Escape)
                    return Clutter.EVENT_PROPAGATE;
                dismiss();
                return Clutter.EVENT_STOP;
            });
        } else if (!expanded && escape) {
            escape();
            escape = null;
        }
    };
    function apply(animate) {
        const metrics = host.getMetrics();
        scale = metrics.scaleFactor;
        layout = computeLayout(face, metrics);
        root.set_position(layout.x, metrics.monitorY);
        root.set_size(layout.width, layout.height + 2 * scale);
        const page = PAGES.indexOf(face.tag);
        const expanded = page >= 0;
        const compact = ['idle', 'compact-media', 'compact-timer', 'split', 'peek'].includes(face.tag);
        const empty = face.tag === 'idle' || face.base === 'idle';
        const key = expanded ? face.tag === 'utility' ? face.widget : face.tag :
            compact ? 'compact' : face.tag === 'drop' ? 'drop' : 'feedback';
        show(empty ? null : key, page);
        motion.move(layout, pressed && !expanded, animate && !state.fullscreen && root.mapped);
        syncGrab(expanded);
        host.setCardExpanded(expanded);
        keepFocus();
    }

    const keepFocus = () => {
        if (!grab || global.stage.get_grab_actor() !== root)
            return;
        const focus = global.stage.get_key_focus();
        if (focus !== root && !(focus?.mapped && view?.actor.contains(focus)))
            root.grab_key_focus();
    };
    own.connect(global.stage, 'notify::key-focus', keepFocus);
    own.connect(global.stage, 'notify::is-grabbed', () => {
        if (!global.stage.is_grabbed && state?.hovered && !inside())
            emit({ tag: 'leave' });
    });
    own.connect(root, 'notify::hover', () => {
        if (!layout)
            return;
        if (root.hover)
            emit({ tag: 'enter', side: side(), buttons: Boolean(global.get_pointer()[2] & BUTTONS) });
        else if (!inside())
            emit({ tag: 'leave' });
    });
    own.connect(root, 'captured-event', (_actor, event) => {
        const type = event.type();
        if (type === Clutter.EventType.KEY_PRESS && event.get_key_symbol() === Clutter.KEY_Escape && grab) {
            dismiss();
            return Clutter.EVENT_STOP;
        }
        if (type === Clutter.EventType.KEY_PRESS && grab && global.stage.get_key_focus() === root) {
            const key = event.get_key_symbol();
            if ([Clutter.KEY_Tab, Clutter.KEY_ISO_Left_Tab].includes(key)) {
                root.navigate_focus(null, key === Clutter.KEY_Tab ?
                    St.DirectionType.TAB_FORWARD : St.DirectionType.TAB_BACKWARD, false);
                return Clutter.EVENT_STOP;
            }
        }
        if (type === Clutter.EventType.BUTTON_RELEASE && event.get_button() === Clutter.BUTTON_PRIMARY && pressed) {
            pressed = false;
            motion.move(layout, false, true);
            return Clutter.EVENT_STOP;
        }
        if (![Clutter.EventType.BUTTON_PRESS, Clutter.EventType.TOUCH_BEGIN].includes(type))
            return Clutter.EVENT_PROPAGATE;
        const target = global.stage.get_event_actor(event);
        if (grab && (!target || !root.contains(target) || (type === Clutter.EventType.BUTTON_PRESS && !inside()))) {
            dismiss();
            return Clutter.EVENT_STOP;
        }
        const primary = type === Clutter.EventType.TOUCH_BEGIN || event.get_button() === Clutter.BUTTON_PRIMARY;
        if (primary && state.guardUntil > now()) {
            emit({ tag: 'press' });
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    });
    own.connect(root, 'button-press-event', (_actor, event) => {
        if (event.get_button() === Clutter.BUTTON_SECONDARY) {
            emit({ tag: 'press', target: 'calendar' });
        } else if (event.get_button() === Clutter.BUTTON_MIDDLE) {
            emit({ tag: 'media', action: 'toggle' });
        } else if (event.get_button() === Clutter.BUTTON_PRIMARY) {
            if (global.stage.get_event_actor(event) !== root)
                return Clutter.EVENT_PROPAGATE;
            if (view?.removing?.())
                dismiss();
            else if (['notice', 'elapsed'].includes(face.tag))
                emit({ tag: 'dismiss' });
            else {
                pressed = true;
                emit({ tag: 'press', side: side() });
            }
        } else {
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    });
    own.connect(root, 'key-press-event', (_actor, event) => {
        const step = { [Clutter.KEY_Left]: -1, [Clutter.KEY_Right]: 1 }[event.get_key_symbol()];
        if (!step || !grab || global.stage.get_key_focus() instanceof Clutter.Text)
            return Clutter.EVENT_PROPAGATE;
        emit({ tag: 'swipe', step });
        return Clutter.EVENT_STOP;
    });
    const scroll = createScroll({
        turn: step => emit({ tag: 'swipe', step }),
        wind: minutes => {
            if (face.countdown || face.widget === 'timer' && face.tag === 'utility')
                emit({ tag: 'wind', minutes });
        },
    });
    own.connect(root, 'scroll-event', (_actor, event) => scroll(event));
    attachDropTarget({ root, background, apps, emit, scope: own, inside });
    own.defer(() => {
        mounted = false;
        view?.cancel?.();
    });
    return {
        render(nextFace, nextState) {
            if (!mounted)
                return;
            face = nextFace;
            state = nextState;
            apply(true);
        },
        syncEnvironment,
        running: motion.running,
        getMetrics: host.getMetrics,
        getLayout: () => layout,
        getHost: () => host,
        unmount: () => own.dispose(),
    };
}
