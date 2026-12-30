import QtQuick
import org.kde.kirigami as Kirigami
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasmoid

import "../code/calendar.mjs" as Calendar
import "../code/clips.mjs" as Clips
import "../code/conductor.mjs" as Conductor
import "../code/island.mjs" as Island
import "../code/pins.mjs" as Pins
import "../code/plasmaHelpers.mjs" as Helpers
import "../code/scrollAxis.mjs" as ScrollAxis
import "../code/todos.mjs" as Todos
import "../code/tokens.mjs" as Tokens

PlasmoidItem {
    id: root

    property var conductor: null
    property var currentFace: ({ tag: "idle" })
    property var currentState: Island.createInitialState()
    property double nowTimestamp: Date.now()
    property var dropPreview: null
    property var pinnedAppItems: []
    property var todoItems: []
    property var clipItems: []
    property double wakeTargetMs: 0
    property var wakeCallback: null
    property var scrollAxis: ScrollAxis.createScrollAxis()

    readonly property bool animationsEnabled: Kirigami.Units.longDuration > 0
    readonly property string activePageName: {
        if (currentFace && Tokens.PAGES.includes(currentFace.tag))
            return currentFace.tag;
        return "home";
    }
    readonly property int activeHomeFloor: currentFace && currentFace.tag === "home" ? (currentFace.floor || 0) : 0

    Plasmoid.backgroundHints: PlasmaCore.Types.NoBackground
    switchWidth: 0
    switchHeight: 0
    preferredRepresentation: compactRepresentation

    function dispatchEvent(event) {
        if (conductor)
            conductor.dispatch(event);
    }

    function sendGesture(gesture) {
        dispatchEvent({ type: "touch", at: Date.now(), gesture: gesture });
    }

    function sendSignal(signal) {
        dispatchEvent({ type: "sense", at: Date.now(), signal: signal });
    }

    function syncPinnedApps() {
        const raw = Plasmoid.configuration.pinnedApps || [];
        const normalized = Pins.normalizePins(raw);
        pinnedAppItems = normalized.map(id => ({
            id: id,
            name: Helpers.appDisplayName(id),
            icon: "application-x-executable",
        }));
        sendSignal({ tag: "pins", ids: normalized });
    }

    function syncTodos() {
        const items = Todos.parseTodos(Plasmoid.configuration.todosJson || "[]");
        todoItems = items;
        sendSignal({ tag: "todos", items: items });
    }

    function syncClips() {
        const raw = Helpers.parseJsonArray(Plasmoid.configuration.clipsJson);
        const items = raw.map((item, idx) => ({
            id: String(item.id ?? idx + 1),
            text: String(item.text ?? ""),
            preview: Clips.previewClip(item.text ?? ""),
        })).filter(item => item.text.length > 0).slice(0, Tokens.MAX_CLIPS);
        clipItems = items;
        sendSignal({ tag: "clips", ids: items.map(item => item.id) });
    }

    function editPinnedApps(action, id) {
        const next = Pins.editPins(Plasmoid.configuration.pinnedApps || [], action, id);
        Plasmoid.configuration.pinnedApps = next;
        syncPinnedApps();
    }

    function editTodo(action, payload) {
        const next = Todos.editTodos(todoItems, action, payload);
        Plasmoid.configuration.todosJson = JSON.stringify(next);
        syncTodos();
    }

    function handleWheel(deltaX, deltaY) {
        const at = Date.now();
        if (Math.abs(deltaX) > Math.abs(deltaY) && deltaX !== 0) {
            const step = scrollAxis.tick("x", deltaX > 0 ? -1 : 1, at);
            if (step !== 0)
                sendGesture({ tag: "swipe", step: step });
            return;
        }
        if (deltaY !== 0) {
            const step = scrollAxis.tick("y", deltaY > 0 ? -1 : 1, at);
            if (step !== 0 && activePageName === "home")
                sendGesture({ tag: "floor", floor: Math.max(0, Math.min(1, activeHomeFloor + step)) });
        }
    }

    function handleDrop(urls, text) {
        const classified = Helpers.classifyDrop(urls, text);
        if (!classified)
            return;
        if (classified.kind === "app") {
            editPinnedApps("add", classified.id);
            sendGesture({ tag: "open", kind: "apps" });
            root.expanded = true;
            return;
        }
        if (classified.kind === "web" && classified.uri)
            sources.openUri(classified.uri);
    }

    function describeDropPreview(parsed) {
        if (!parsed)
            return null;
        if (parsed.kind === "app") {
            const current = Pins.normalizePins(Plasmoid.configuration.pinnedApps || []);
            const status = Pins.inspectPin(current, parsed.id);
            const title = status === "duplicate"
                ? "Already pinned"
                : (status === "full" ? "Shelf full" : `Pin ${Helpers.appDisplayName(parsed.id)}`);
            return { kind: "app", title: title, detail: "" };
        }
        return {
            kind: "web",
            action: parsed.action,
            title: parsed.label,
            detail: parsed.action === "open" ? "Open link" : "Search Google",
        };
    }

    Timer {
        id: wakeTimer
        repeat: false
        onTriggered: {
            const fn = root.wakeCallback;
            root.wakeCallback = null;
            root.wakeTargetMs = 0;
            if (typeof fn === "function")
                fn();
        }
    }

    PlasmaSources {
        id: sources
        enableMedia: Plasmoid.configuration.enableMedia
        enableNotifications: Plasmoid.configuration.enableNotifications
        enableOsd: Plasmoid.configuration.enableOsd
        enablePower: Plasmoid.configuration.enablePower
        enableBluetooth: Plasmoid.configuration.enableBluetooth
        onMediaUpdated: media => root.sendSignal({ tag: "media", media: media })
        onLevelObserved: (icon, label, value, percent) => {
            root.sendSignal({ tag: "level", icon: icon, label: label, value: value, percent: percent });
        }
        onStatusObserved: (icon, label, detail, tone) => {
            root.sendSignal({ tag: "status", icon: icon, label: label, detail: detail, tone: tone });
        }
        onNotificationArrived: item => {
            root.sendSignal({
                tag: "notice",
                id: item.id,
                app: item.app,
                title: item.title,
                body: item.body,
                icon: item.icon,
                systemIcon: item.systemIcon,
            });
        }
    }

    Component.onCompleted: {
        const clock = {
            now: () => Date.now(),
            wakeAt: (at, fn) => {
                wakeTimer.stop();
                root.wakeTargetMs = at;
                root.wakeCallback = fn;
                wakeTimer.interval = Math.max(16, Math.min(30000, Math.ceil(at - Date.now())));
                wakeTimer.start();
                return () => {
                    wakeTimer.stop();
                    root.wakeCallback = null;
                };
            },
        };
        const desk = emit => {
            return {
                perform: command => {
                    if (!command)
                        return;
                    if (command.to === "media") {
                        if (command.action === "skip")
                            sources.performSkip(command.seconds);
                        else if (command.action === "seek")
                            sources.performSeek(command.positionUs);
                        else
                            sources.performMediaAction(command.action);
                    } else if (command.to === "timer" && command.action === "persist") {
                        const cd = command.countdown;
                        Plasmoid.configuration.timerEndsAt = cd && cd.tag === "running" ? cd.endsAt : 0;
                        Plasmoid.configuration.timerPausedMs = cd && cd.tag === "paused" ? cd.remainingMs : 0;
                    }
                },
                detach: () => {},
            };
        };
        const surface = {
            render: (face, state) => {
                root.currentFace = face;
                root.currentState = state;
                root.nowTimestamp = Date.now();
                const isCard = Tokens.PAGES.includes(face.tag);
                if (root.expanded !== isCard)
                    root.expanded = isCard;
            },
            unmount: () => {},
        };

        conductor = Conductor.createConductor({
            desk: desk,
            surface: surface,
            clock: clock,
            initialState: Island.createInitialState(),
        });

        sendSignal({ tag: "utility", widget: Plasmoid.configuration.utilityWidget || "timer" });
        const savedEnds = Number(Plasmoid.configuration.timerEndsAt || 0);
        const savedPaused = Number(Plasmoid.configuration.timerPausedMs || 0);
        if (savedEnds > Date.now())
            sendSignal({ tag: "countdown", countdown: { tag: "running", endsAt: savedEnds } });
        else if (savedPaused > 0)
            sendSignal({ tag: "countdown", countdown: { tag: "paused", remainingMs: savedPaused } });
        syncPinnedApps();
        syncTodos();
        syncClips();
    }

    Component.onDestruction: {
        if (conductor) {
            conductor.stop();
            conductor = null;
        }
    }

    onExpandedChanged: {
        const isCard = currentFace && Tokens.PAGES.includes(currentFace.tag);
        if (expanded && !isCard)
            sendGesture({ tag: "toggle" });
        else if (!expanded && isCard)
            sendGesture({ tag: "close" });
    }

    compactRepresentation: CompactPill {
        face: root.currentFace
        animationsEnabled: root.animationsEnabled
        enableTuck: Plasmoid.configuration.enableTuck
        tuckOverride: Plasmoid.configuration.tuckAnimation || "auto"
        dropHighlight: root.dropPreview !== null
        dropPreview: root.dropPreview
        onClicked: {
            root.sendGesture({ tag: "toggle" });
        }
        onHoveredChanged: hovering => {
            root.sendGesture({ tag: hovering ? "enter" : "leave" });
        }
        onDismissRequested: root.sendGesture({ tag: "dismiss" })
        onNoticeClicked: id => {
            sources.activateNotification(id);
            root.sendGesture({ tag: "activate-notice", id: id });
        }
        onDragPreviewChanged: parsed => {
            root.dropPreview = root.describeDropPreview(parsed);
        }
        onDroppedData: (urls, text) => root.handleDrop(urls, text)
        onScrollStep: (dx, dy) => root.handleWheel(dx, dy)
    }

    fullRepresentation: ExpandedCard {
        activePage: root.activePageName
        homeFloor: root.activeHomeFloor
        nowTimestamp: root.nowTimestamp
        todayTimestamp: Calendar.startOfDay(root.nowTimestamp)
        clock24h: Plasmoid.configuration.clock24h
        weekStartsMonday: Plasmoid.configuration.weekStartsMonday
        animationsEnabled: root.animationsEnabled
        utilityWidget: Plasmoid.configuration.utilityWidget || "timer"
        batteryInfo: sources.batteryInfo
        layoutInfo: sources.layoutInfo
        sessionInfo: sources.sessionInfo
        volumeValue: sources.volumeValue
        volumeMuted: sources.volumeMuted
        brightnessValue: sources.brightnessValue
        brightnessAvailable: sources.brightnessAvailable
        toggleTiles: sources.toggleTiles
        media: sources.mediaState
        mediaPositionUs: sources.mediaPositionUs
        mediaLengthUs: sources.mediaLengthUs
        pinnedApps: root.pinnedAppItems
        notifications: sources.notificationsList
        timerRunning: Boolean(root.currentFace && root.currentFace.running)
        timerRemainingMs: Number((root.currentFace && root.currentFace.remainingMs) || 0)
        todos: root.todoItems
        clips: root.clipItems
        onPageSelected: pageName => root.sendGesture({ tag: "go", page: pageName })
        onFloorSelected: floor => root.sendGesture({ tag: "floor", floor: floor })
        onNextLayoutRequested: sources.nextKeyboardLayout()
        onSessionActionRequested: action => {
            root.sendGesture({ tag: "close" });
            root.expanded = false;
            sources.performSessionAction(action);
        }
        onVolumeChanged: value => sources.setVolume(value)
        onVolumeMuteToggled: sources.toggleMute()
        onBrightnessChanged: value => sources.setBrightness(value)
        onTogglePressed: tileId => sources.pressToggle(tileId)
        onMediaAction: action => root.sendGesture({ tag: "media", action: action })
        onSkipRequested: seconds => root.sendGesture({ tag: "skip", seconds: seconds })
        onSeekRequested: pos => root.sendGesture({ tag: "seek", positionUs: pos })
        onLaunchAppRequested: desktopId => {
            root.sendGesture({ tag: "close" });
            root.expanded = false;
            sources.launchApp(desktopId);
        }
        onRemoveAppRequested: desktopId => root.editPinnedApps("remove", desktopId)
        onActivateNotificationRequested: id => {
            root.sendGesture({ tag: "close" });
            root.expanded = false;
            sources.activateNotification(id);
        }
        onDismissNotificationRequested: id => sources.dismissNotification(id)
        onClearNotificationsRequested: sources.clearNotifications()
        onTimerAction: (action, minutes) => root.sendGesture({ tag: "timer", action: action, minutes: minutes })
        onTodoAdded: text => root.editTodo("add", text)
        onTodoToggled: id => root.editTodo("toggle", id)
        onTodoCleared: root.editTodo("clear", "")
        onClipCopied: id => {
            const clip = root.clipItems.find(item => String(item.id) === String(id));
            if (clip)
                sources.copyToClipboard(clip.text);
        }
        onClipsCleared: {
            Plasmoid.configuration.clipsJson = "[]";
            root.syncClips();
        }
        onUtilityWidgetSelected: widget => {
            Plasmoid.configuration.utilityWidget = widget;
            root.sendSignal({ tag: "utility", widget: widget });
        }
        onOpenAllSettingsRequested: {
            root.sendGesture({ tag: "close" });
            root.expanded = false;
            const cfg = Plasmoid.internalAction("configure");
            if (cfg)
                cfg.trigger();
        }
        onWheelNavigated: (dx, dy) => root.handleWheel(dx, dy)
        onHoveredChanged: hovering => root.sendGesture({ tag: hovering ? "enter" : "leave" })
    }
}
