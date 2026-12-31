import QtQuick
import QtQuick.Window
import "../plasma/package/contents/ui" as IslandUI

Window {
    id: win
    width: 440
    height: 360
    visible: true
    color: "#1B2230"

    property string outDir: "/workspace/artifacts/screenshots-plasma"
    property int shotIndex: 0
    property var shots: [
        { name: "01-idle-tuck-smile", mode: "pill", face: { tag: "idle" }, tuck: "smile", advance: 0.7 },
        { name: "02-tuck-read", mode: "pill", face: { tag: "idle" }, tuck: "read", advance: 5.8 },
        { name: "03-tuck-sneak", mode: "pill", face: { tag: "idle" }, tuck: "sneak", advance: 1.9 },
        { name: "04-compact-media-listen", mode: "pill", face: { tag: "compact-media", media: { playing: true, title: "Midnight City", artist: "M83", identity: "Spotify" } }, tuck: "listen", advance: 1.8 },
        { name: "05-live-notice", mode: "pill", face: { tag: "notice", id: "n1", app: "Messages", title: "Tuck Island on Plasma 6", body: "Live notification popup with no dismiss button", icon: "bell" }, tuck: "auto", advance: 0 },
        { name: "06-home-clock", mode: "card", page: "home", floor: 0 },
        { name: "07-home-control-center", mode: "card", page: "home", floor: 1 },
        { name: "08-media-card", mode: "card", page: "media", floor: 0 },
        { name: "09-calendar-card", mode: "card", page: "calendar", floor: 0 },
        { name: "10-notifications-card", mode: "card", page: "notifications", floor: 0 },
        { name: "11-utility-timer", mode: "card", page: "utility", floor: 0 },
        { name: "12-apps-shelf", mode: "card", page: "apps", floor: 0 },
        { name: "13-tuck-popper", mode: "pill", face: { tag: "idle" }, tuck: "popper", advance: 2.42 },
        { name: "14-tuck-sparkler", mode: "pill", face: { tag: "idle" }, tuck: "sparkler", advance: 2.5 },
        { name: "15-tuck-firework", mode: "pill", face: { tag: "idle" }, tuck: "firework", advance: 4.72 },
    ]

    Rectangle {
        id: backdrop
        anchors.fill: parent
        color: "#1B2230"

        IslandUI.CompactPill {
            id: pillView
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: parent.top
            anchors.topMargin: 28
            visible: false
            animationsEnabled: false
            enableTuck: true
            tuckOverride: "auto"
            audioLevels: [0.65, 0.92, 0.54]
        }

        IslandUI.ExpandedCard {
            id: cardView
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: parent.top
            anchors.topMargin: 20
            visible: false
            animationsEnabled: false
            nowTimestamp: Date.UTC(2026, 11, 30, 14, 35, 0)
            todayTimestamp: Date.UTC(2026, 11, 30, 0, 0, 0)
            clock24h: false
            weekStartsMonday: false
            utilityWidget: "timer"
            batteryInfo: ({ icon: "battery-75", text: "84%" })
            layoutInfo: ({ available: true, label: "EN", name: "English" })
            sessionInfo: ({ lock: true, suspend: true, logout: true, restart: true, powerOff: true })
            volumeValue: 0.68
            volumeMuted: false
            brightnessValue: 0.78
            brightnessAvailable: true
            toggleTiles: [
                { id: "wifi", icon: "wifi", title: "Wi-Fi", detail: "Studio 5G", active: true, available: true },
                { id: "bluetooth", icon: "bluetooth", title: "Bluetooth", detail: "AirPods", active: true, available: true },
                { id: "dnd", icon: "dnd", title: "Do Not Disturb", detail: "Off", active: false, available: true },
                { id: "night", icon: "night", title: "Night Light", detail: "On", active: true, available: true },
                { id: "power", icon: "power-balanced", title: "Power Mode", detail: "Balanced", active: false, available: true },
                { id: "dark", icon: "dark", title: "Dark Style", detail: "Dark", active: true, available: true },
            ]
            media: ({
                title: "Midnight City",
                artist: "M83",
                artUrl: "",
                playing: true,
                canPrev: true,
                canNext: true,
                canSeek: true,
            })
            mediaPositionUs: 94000000
            mediaLengthUs: 243000000
            pinnedApps: [
                { id: "org.kde.dolphin.desktop", name: "Dolphin", icon: "system-file-manager" },
                { id: "org.kde.konsole.desktop", name: "Konsole", icon: "utilities-terminal" },
                { id: "org.mozilla.firefox.desktop", name: "Firefox", icon: "internet-web-browser" },
                { id: "org.kde.kate.desktop", name: "Kate", icon: "accessories-text-editor" },
            ]
            notifications: [
                { id: "1", app: "KDE Connect", title: "Build complete", body: "Plasma 6 Plasmoid checks passed", icon: "bell", at: Date.UTC(2026, 11, 30, 14, 33, 0) },
                { id: "2", app: "Calendar", title: "Design review", body: "Starts in 10 minutes", icon: "bell", at: Date.UTC(2026, 11, 30, 14, 20, 0) },
            ]
            timerRunning: true
            timerRemainingMs: 1485000
            todos: [
                { id: "t1", text: "Test Plasma 6 Plasmoid", done: true },
                { id: "t2", text: "Upload to KDE Store", done: false },
            ]
            clips: [
                { id: "c1", text: "kpackagetool6 -t Plasma/Applet -i plasma/package", preview: "kpackagetool6 -t Plasma/Applet -i plasma/package" },
            ]
        }
    }

    function prepareShot() {
        if (shotIndex >= shots.length) {
            console.log(`plasma-screenshots: captured ${shots.length} images`);
            Qt.exit(0);
            return;
        }
        const shot = shots[shotIndex];
        if (shot.mode === "pill") {
            cardView.visible = false;
            pillView.visible = true;
            pillView.face = shot.face;
            pillView.tuckOverride = shot.tuck;
            if (shot.tuck !== "auto")
                pillView.snapTuck(shot.tuck, shot.advance);
        } else {
            pillView.visible = false;
            cardView.visible = true;
            cardView.activePage = shot.page;
            cardView.homeFloor = shot.floor;
        }
        grabTimer.start();
    }

    Timer {
        id: grabTimer
        interval: 120
        repeat: false
        onTriggered: {
            const shot = win.shots[win.shotIndex];
            const path = `${win.outDir}/${shot.name}.png`;
            backdrop.grabToImage(result => {
                const ok = result.saveToFile(path);
                if (!ok) {
                    console.error(`Failed to save ${path}`);
                    Qt.exit(1);
                    return;
                }
                console.log(`SAVED ${shot.name}.png`);
                win.shotIndex += 1;
                win.prepareShot();
            });
        }
    }

    Component.onCompleted: prepareShot()
}
