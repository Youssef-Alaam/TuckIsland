import QtQuick
import ".."

Item {
    id: settingsCard

    property string selectedWidget: "timer"
    property bool animationsEnabled: true

    signal widgetSelected(string widget)
    signal openAllSettingsRequested()

    readonly property var segments: [
        { id: "timer", label: "Timer" },
        { id: "todo", label: "To-Do" },
        { id: "clipboard", label: "Clipboard" },
    ]

    implicitWidth: 360
    implicitHeight: 212

    Column {
        anchors.centerIn: parent
        width: parent.width - 32
        spacing: 12

        Text {
            text: "Utility slot"
            color: "#98989D"
            font.pixelSize: 13
        }

        Rectangle {
            width: parent.width
            height: 40
            radius: 12
            color: "#141517"

            Row {
                anchors.fill: parent
                anchors.margins: 4
                spacing: 4

                Repeater {
                    model: settingsCard.segments
                    delegate: Rectangle {
                        required property var modelData
                        width: Math.floor((parent.width - 8) / 3)
                        height: 32
                        radius: 8
                        color: {
                            if (settingsCard.selectedWidget === modelData.id)
                                return "#26292E";
                            return segMouse.containsMouse ? "#1D1F23" : "transparent";
                        }

                        Text {
                            anchors.centerIn: parent
                            text: modelData.label
                            color: settingsCard.selectedWidget === modelData.id ? "#F5F5F7" : "#98989D"
                            font.pixelSize: 14
                            font.weight: Font.Medium
                        }

                        MouseArea {
                            id: segMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: settingsCard.widgetSelected(modelData.id)
                        }
                    }
                }
            }
        }

        IslandButton {
            anchors.horizontalCenter: parent.horizontalCenter
            text: "All settings"
            animationsEnabled: settingsCard.animationsEnabled
            onClicked: settingsCard.openAllSettingsRequested()
        }
    }
}
