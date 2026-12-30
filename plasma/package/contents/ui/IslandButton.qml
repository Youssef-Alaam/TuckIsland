import QtQuick

Rectangle {
    id: control

    property string text: ""
    property string glyph: ""
    property string accessibleLabel: text
    property bool primary: false
    property bool checked: false
    property bool danger: false
    property bool compact: false
    property bool iconOnly: false
    property int iconSize: 18
    property bool animationsEnabled: true

    signal clicked()

    implicitWidth: iconOnly ? (compact ? 24 : 32) : Math.max(compact ? 48 : 64, labelRow.implicitWidth + 24)
    implicitHeight: compact ? 24 : 32
    radius: 8
    color: {
        if (primary || checked)
            return mouseArea.containsMouse ? "#71B6E4" : "#51A2DA";
        if (mouseArea.pressed)
            return "#26292E";
        if (mouseArea.containsMouse)
            return "#1D1F23";
        return iconOnly ? "transparent" : "#141517";
    }
    scale: mouseArea.pressed ? 0.97 : 1.0
    Accessible.role: Accessible.Button
    Accessible.name: accessibleLabel

    Behavior on scale {
        enabled: control.animationsEnabled
        NumberAnimation {
            duration: 100
            easing.type: Easing.OutQuad
        }
    }

    Row {
        id: labelRow
        anchors.centerIn: parent
        spacing: 4

        GlyphIcon {
            visible: control.glyph !== ""
            glyph: control.glyph
            size: control.iconSize
            anchors.verticalCenter: parent.verticalCenter
            tint: {
                if (control.primary || control.checked)
                    return "#0B0C0D";
                if (control.danger)
                    return "#E0645C";
                return "#F5F5F7";
            }
        }

        Text {
            visible: control.text !== ""
            text: control.text
            anchors.verticalCenter: parent.verticalCenter
            font.pixelSize: control.compact ? 13 : 14
            font.weight: Font.Medium
            elide: Text.ElideRight
            color: {
                if (control.primary || control.checked)
                    return "#0B0C0D";
                if (control.danger)
                    return "#E0645C";
                return "#F5F5F7";
            }
        }
    }

    MouseArea {
        id: mouseArea
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: control.clicked()
    }
}
