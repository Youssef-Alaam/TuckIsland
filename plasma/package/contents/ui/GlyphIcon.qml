import QtQuick
import org.kde.kirigami as Kirigami
import "../code/plasmaHelpers.mjs" as Helpers

Item {
    id: iconRoot

    property string glyph: "bell"
    property string fallbackGlyph: "bell"
    property string systemIconName: ""
    property color tint: "#F5F5F7"
    property int size: 18

    implicitWidth: size
    implicitHeight: size
    width: size
    height: size

    Kirigami.Icon {
        id: systemIcon
        anchors.fill: parent
        visible: iconRoot.systemIconName !== "" && valid
        isMask: false
        fallback: ""
        source: iconRoot.systemIconName
    }

    Kirigami.Icon {
        anchors.fill: parent
        visible: !systemIcon.visible
        isMask: true
        color: iconRoot.tint
        source: Qt.resolvedUrl(Helpers.glyphUrl(iconRoot.glyph, iconRoot.fallbackGlyph))
    }
}
