import QtQuick
import "../../code/plasmaHelpers.mjs" as Helpers
import ".."

Item {
    id: appsCard

    property var apps: []
    property bool animationsEnabled: true
    property string removingId: ""
    property string removingName: ""

    signal launchRequested(string desktopId)
    signal removeRequested(string desktopId)
    signal openSettingsRequested()

    implicitWidth: 360
    implicitHeight: 212

    Row {
        anchors.centerIn: parent
        spacing: 8
        visible: appsCard.apps.length === 0 && appsCard.removingId === ""

        Text {
            anchors.verticalCenter: parent.verticalCenter
            text: "Drag apps here"
            color: "#98989D"
            font.pixelSize: 13
        }

        IslandButton {
            text: "Add apps"
            primary: true
            animationsEnabled: appsCard.animationsEnabled
            onClicked: appsCard.openSettingsRequested()
        }
    }

    Row {
        anchors.centerIn: parent
        spacing: 8
        visible: appsCard.removingId !== ""

        Text {
            anchors.verticalCenter: parent.verticalCenter
            text: appsCard.removingName
            color: "#F5F5F7"
            font.pixelSize: 15
            font.weight: Font.DemiBold
        }

        IslandButton {
            text: "Remove"
            danger: true
            animationsEnabled: appsCard.animationsEnabled
            onClicked: {
                const target = appsCard.removingId;
                appsCard.removingId = "";
                appsCard.removingName = "";
                appsCard.removeRequested(target);
            }
        }

        IslandButton {
            text: "Cancel"
            animationsEnabled: appsCard.animationsEnabled
            onClicked: {
                appsCard.removingId = "";
                appsCard.removingName = "";
            }
        }
    }

    Row {
        anchors.centerIn: parent
        spacing: 8
        visible: appsCard.apps.length > 0 && appsCard.removingId === ""

        Repeater {
            model: appsCard.apps
            delegate: Rectangle {
                required property var modelData
                width: 76
                height: 88
                radius: 12
                color: appMouse.pressed ? "#26292E" : (appMouse.containsMouse ? "#1D1F23" : "transparent")
                scale: appMouse.pressed ? 0.97 : 1.0

                Behavior on scale {
                    enabled: appsCard.animationsEnabled
                    NumberAnimation {
                        duration: 100
                        easing.type: Easing.OutQuad
                    }
                }

                Column {
                    anchors.centerIn: parent
                    width: parent.width - 8
                    spacing: 8

                    Rectangle {
                        anchors.horizontalCenter: parent.horizontalCenter
                        width: 40
                        height: 40
                        radius: 10
                        color: "#141517"

                        GlyphIcon {
                            anchors.centerIn: parent
                            systemIconName: modelData.icon || ""
                            glyph: "globe"
                            fallbackGlyph: "globe"
                            tint: "#98989D"
                            size: 24
                        }
                    }

                    Text {
                        width: parent.width
                        horizontalAlignment: Text.AlignHCenter
                        text: modelData.name || Helpers.appDisplayName(modelData.id)
                        color: "#98989D"
                        font.pixelSize: 12
                        elide: Text.ElideRight
                    }
                }

                MouseArea {
                    id: appMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    acceptedButtons: Qt.LeftButton | Qt.RightButton
                    cursorShape: Qt.PointingHandCursor
                    onClicked: mouse => {
                        if (mouse.button === Qt.RightButton) {
                            appsCard.removingId = modelData.id;
                            appsCard.removingName = modelData.name || Helpers.appDisplayName(modelData.id);
                            return;
                        }
                        appsCard.launchRequested(modelData.id);
                    }
                }
            }
        }
    }
}
