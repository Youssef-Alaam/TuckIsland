import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { computeLayout, withinRect } from '../core/geometry.js';
import { verticalOwner } from '../core/scrollAxis.js';
import { FACES, PAGES, TIMINGS } from '../core/tokens.js';
import { createMediaCard, createSettingsCard, createTimerCard } from './cards.js';
import { attachDropTarget } from './dropTarget.js';
import { createHome } from './home.js';
import { createHost } from './host.js';
import { createClipboardCard, createTodoCard } from './lists.js';
import { createMonthCard } from './month.js';
import { createMotion } from './motion.js';
import { createNotificationsCard } from './notifications.js';
import { createPager } from './pager.js';
import { createCompact, createFeedback } from './pill.js';
import { Scope } from './scope.js';
import { createScroll } from './scroll.js';
import { createDrop, createShelf } from './shelf.js';
import { createTuckView } from './tuck.js';

const BUTTONS = Clutter.ModifierType.BUTTON1_MASK | Clutter.ModifierType.BUTTON2_MASK |
    Clutter.ModifierType.BUTTON3_MASK | Clutter.ModifierType.BUTTON4_MASK | Clutter.ModifierType.BUTTON5_MASK;

const LIST_KEY_STEP = 4;
const FLOOR_HEIGHT = FACES.home[1];

export function createSurface({
    scope, settings, apps, web, audio, utility, clipboard, controls, notifications, now, emitGesture, preferences,
}) {
    const own = new Scope();
    scope.defer(() => own.dispose());
    let mounted = true;
    let layout = null;
    let scale = 1;
    let view = null;
    let shownPage = -1;
    let anchored = false;
    let vacated = null;
    let stalker = null;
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
        refresh: () => refresh(false),
        environment: () => syncEnvironment(),
    });
    const refresh = animate => {
        if (mounted && face)
            apply(animate);
    };
    const root = host.getRoot();
    const retire = () => {
        mounted = false;
        tuck.dispose();
        view?.cancel?.();
        view?.sleep?.();
    };
    own.connect(root, 'destroy', retire);
    const housing = host.getStageContainer();
    const background = new St.Widget({ style_class: 'di-background' });
    housing.add_child(background);
    const dots = createPager(PAGES, emit);
    housing.add_child(dots.actor);
    const tuck = createTuckView({ scope: own, settings, root });
    own.connect(settings, 'changed::enable-tuck', () => refresh(false));
    const inside = () => {
        const [x, y] = global.get_pointer();
        return withinRect(root, x, y);
    };
    const settleVacated = () => {
        vacated = null;
        stalker?.();
        stalker = null;
    };
    const linger = () => {
        stalker ??= own.connect(global.backend.get_cursor_tracker(), 'position-invalidated', () => {
            const [x, y] = global.get_pointer();
            if (withinRect(vacated, x, y))
                return;
            settleVacated();
            if (!inside())
                emit({ tag: 'leave' });
        });
    };
    const depart = () => {
        const [x, y] = global.get_pointer();
        const resting = withinRect(vacated, x, y);
        emit({ tag: 'leave', vacated: resting });
        if (resting && !state.pinned)
            linger();
        else
            settleVacated();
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
        tuck.place(x, 2 * scale);
        const y = anchored ? 0 : Math.round((height - layout.height) / 2);
        const cardHeight = anchored ? height : layout.height;
        view?.actor.set_position(x, y);
        view?.slide?.(frame.floor, cardHeight);
        dots.actor.set_position(x, y + cardHeight - dots.actor.height);
    }, own);

    const views = new Map();
    const factories = {
        calendar: () => createMonthCard(),
        apps: () => createShelf(apps, emit, preferences),
        home: () => createHome(controls, emit, { resized: () => refresh(true), finishMotion: motion.settle }),
        media: () => createMediaCard(emit, controls.sliders.volume),
        notifications: () => createNotificationsCard(notifications, emit, now),
        timer: () => createTimerCard(emit),
        todo: () => createTodoCard(emit, utility),
        clipboard: () => createClipboardCard(clipboard),
        settings: () => createSettingsCard(emit, utility, preferences),
        compact: () => createCompact(apps, audio),
        feedback: () => createFeedback(emit),
        drop: () => createDrop(apps, web),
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
            housing.insert_child_below(created.actor, dots.actor);
        }
        const next = views.get(key);
        if (next !== view) {
            const previous = view;
            const animate = St.Settings.get().enable_animations && root.mapped;
            const direction = animate && page >= 0 && shownPage >= 0 ? Math.sign(page - shownPage) : 0;
            previous?.cancel?.();
            previous?.sleep?.();
            view = next;
            view?.wake?.();
            if (key === 'home')
                motion.land(face.floor);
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
            view.arrange?.(layout.width, FLOOR_HEIGHT * scale);
            view.update(face, { besideTuck: tuck.besideMedia(face) });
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
        const metrics = { ...host.getMetrics(), backlight: controls.sliders.brightness.read().available };
        const before = { x: root.x, y: root.y, width: root.width, height: root.height };
        const wasInside = layout !== null && inside();
        scale = metrics.scaleFactor;
        layout = computeLayout(face, metrics);
        root.set_position(layout.x, metrics.monitorY);
        root.set_size(layout.width, layout.height + 2 * scale);
        const page = PAGES.indexOf(face.tag);
        const expanded = page >= 0;
        const turning = expanded && shownPage >= 0;
        if (!turning || root.height > before.height)
            settleVacated();
        else if (wasInside && !inside())
            vacated = before;
        anchored = turning && (anchored || root.height !== before.height);
        const compact = ['idle', 'compact-media', 'compact-timer', 'split', 'peek'].includes(face.tag);
        const empty = face.tag === 'idle' || face.base === 'idle';
        const key = expanded ? face.tag === 'utility' ? face.widget : face.tag :
            compact ? 'compact' : face.tag === 'drop' ? 'drop' : 'feedback';
        show(empty ? null : key, page);
        tuck.update({ face, state, layout, scale });
        motion.move(layout, {
            pressed: pressed && !expanded,
            turning,
            floor: face.floor,
            animate: animate && !state.fullscreen && root.mapped,
        });
        syncGrab(expanded);
        host.setCardExpanded(expanded);
        keepFocus();
    }

    const keepFocus = () => {
        if (!grab || global.stage.get_grab_actor() !== root)
            return;
        const focus = global.stage.get_key_focus();
        if (focus !== root && !(focus?.mapped && housing.contains(focus)))
            root.grab_key_focus();
    };
    own.connect(global.stage, 'notify::key-focus', keepFocus);
    own.connect(global.stage, 'notify::is-grabbed', () => {
        if (!global.stage.is_grabbed && state?.hovered && !inside())
            depart();
    });
    own.connect(root, 'notify::hover', () => {
        if (!layout)
            return;
        if (root.hover) {
            settleVacated();
            emit({ tag: 'enter', side: side(), buttons: Boolean(global.get_pointer()[2] & BUTTONS) });
        } else if (!inside()) {
            depart();
        }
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
            motion.move(layout);
            return Clutter.EVENT_STOP;
        }
        if (![Clutter.EventType.BUTTON_PRESS, Clutter.EventType.TOUCH_BEGIN].includes(type))
            return Clutter.EVENT_PROPAGATE;
        const target = global.stage.get_event_actor(event);
        if (grab && (!target || !root.contains(target) || (type === Clutter.EventType.BUTTON_PRESS && !inside()))) {
            dismiss();
            return Clutter.EVENT_STOP;
        }
        if (state.floorGuardUntil > now() && view?.guards?.(target))
            return Clutter.EVENT_STOP;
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
            else if (face.tag === 'notice')
                emit({ tag: 'activate-notice', id: face.id });
            else if (face.tag === 'elapsed')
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
    const turn = step => emit({ tag: 'swipe', step });
    const lift = step => emit({ tag: 'floor', floor: face.floor + step });
    const slideList = delta => view?.scrollBy?.(delta);
    own.connect(root, 'key-press-event', (_actor, event) => {
        if (!grab || global.stage.get_key_focus() instanceof Clutter.Text)
            return Clutter.EVENT_PROPAGATE;
        const key = event.get_key_symbol();
        const step = { [Clutter.KEY_Left]: -1, [Clutter.KEY_Right]: 1 }[key];
        const climb = { [Clutter.KEY_Up]: -1, [Clutter.KEY_Down]: 1 }[key];
        const owner = verticalOwner(face);
        if (step)
            turn(step);
        else if (climb && owner === 'floor')
            lift(climb);
        else if (climb && owner === 'list')
            slideList(climb * LIST_KEY_STEP);
        else
            return Clutter.EVENT_PROPAGATE;
        return Clutter.EVENT_STOP;
    });
    const scroll = createScroll({
        turn,
        owner: () => verticalOwner(face),
        list: slideList,
        floor: lift,
        wind: minutes => emit({ tag: 'wind', minutes }),
    });
    own.connect(root, 'scroll-event', (_actor, event) => scroll(event));
    attachDropTarget({ root, background, apps, web, emit, scope: own, inside });
    own.defer(retire);
    return {
        render(nextFace, nextState) {
            if (!mounted)
                return;
            face = nextFace;
            state = nextState;
            try {
                apply(true);
            } catch (error) {
                view?.sleep?.();
                view = null;
                throw error;
            }
        },
        syncEnvironment,
        running: motion.running,
        setTuck: tuck.setOverride,
        tuckMoving: tuck.isMoving,
        getMetrics: host.getMetrics,
        getLayout: () => layout,
        getHost: () => host,
        unmount: () => own.dispose(),
    };
}
