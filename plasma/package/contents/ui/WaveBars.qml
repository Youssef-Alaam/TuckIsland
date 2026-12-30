import QtQuick
import "../code/tokens.mjs" as Tokens

Row {
    id: wave

    property bool active: false
    property bool animationsEnabled: true
    property var levels: Tokens.WAVE.rest
    property real phase: 0

    spacing: 2
    height: 16

    function barHeight(index) {
        if (!active)
            return Math.max(4, Math.round(16 * Tokens.WAVE.rest[index]));
        if (levels && levels.length > index && levels[index] > 0) {
            const sample = levels[index];
            if (animationsEnabled) {
                const ripple = 0.5 + 0.5 * Math.sin(phase * 2.4 + index * 1.9);
                const blended = Math.max(Tokens.WAVE.low, Math.min(Tokens.WAVE.high, sample * 0.72 + ripple * 0.28));
                return Math.max(4, Math.round(16 * blended));
            }
            return Math.max(4, Math.round(16 * sample));
        }
        return Math.max(4, Math.round(16 * Tokens.WAVE.rest[index]));
    }

    Timer {
        interval: 60
        running: wave.active && wave.visible && wave.animationsEnabled
        repeat: true
        onTriggered: wave.phase = (wave.phase + 0.22) % 62.8318
    }

    Repeater {
        model: 3
        delegate: Rectangle {
            required property int index
            width: 2
            height: wave.barHeight(index)
            anchors.verticalCenter: parent.verticalCenter
            radius: 1
            color: "#F5F5F7"
        }
    }
}
