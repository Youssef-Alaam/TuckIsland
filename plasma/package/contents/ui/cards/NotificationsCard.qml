import QtQuick
import "../../code/feed.mjs" as Feed
import ".."

Item {
    id: notesCard

    property var items: []
    property double nowTimestamp: Date.now()
    property bool animationsEnabled: true

    signal activateRequested(string noticeId)
    signal dismissRequested(string noticeId)
    signal clearAllRequested()

    implicitWidth: 360
    implicitHeight: 212

    Column {
        anchors.fill: parent
        anchors.leftMargin: 16
        anchors.rightMargin: 16
        anchors.topMargin: 16
        anchors.bottomMargin: 16
        spacing: 8

        Item {
            width: parent.width
            height: 24

            Row {
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                spacing: 8

                Text {
                    text: "Notifications"
                    color: "#F5F5F7"
                    font.pixelSize: 15
                    font.weight: Font.DemiBold
                }

                Text {
                    visible: notesCard.items.length > 0
                    text: String(notesCard.items.length)
                    color: "#98989D"
                    font.pixelSize: 13
                    font.weight: Font.Medium
                    font.features: ({ "tnum": 1 })
                    anchors.verticalCenter: parent.verticalCenter
                }
            }

            IslandButton {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                text: "Clear all"
                compact: true
                visible: notesCard.items.length > 0
                animationsEnabled: notesCard.animationsEnabled
                onClicked: notesCard.clearAllRequested()
            }
        }

        Item {
            width: parent.width
            height: 144

            Text {
                anchors.centerIn: parent
                text: "No notifications"
                color: "#98989D"
                font.pixelSize: 13
                visible: notesCard.items.length === 0
            }

            ListView {
                anchors.fill: parent
                clip: true
                spacing: 8
                visible: notesCard.items.length > 0
                model: notesCard.items
                delegate: Rectangle {
                    required property var modelData
                    width: ListView.view.width
                    height: 68
                    radius: 12
                    color: noteMouse.pressed ? "#26292E" : (noteMouse.containsMouse ? "#1D1F23" : "#141517")

                    MouseArea {
                        id: noteMouse
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: notesCard.activateRequested(String(modelData.id))
                    }

                    Row {
                        anchors.fill: parent
                        anchors.leftMargin: 12
                        anchors.rightMargin: 8
                        spacing: 12

                        GlyphIcon {
                            anchors.verticalCenter: parent.verticalCenter
                            glyph: modelData.icon || "bell"
                            systemIconName: modelData.systemIcon || ""
                            size: 24
                        }

                        Column {
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 72
                            spacing: 2

                            Item {
                                width: parent.width
                                height: 16

                                Text {
                                    anchors.left: parent.left
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: parent.width - 48
                                    text: modelData.app || ""
                                    color: "#98989D"
                                    font.pixelSize: 12
                                    elide: Text.ElideRight
                                }

                                Text {
                                    anchors.right: parent.right
                                    anchors.verticalCenter: parent.verticalCenter
                                    text: Feed.relativeTime(modelData.at || notesCard.nowTimestamp, notesCard.nowTimestamp)
                                    color: "#98989D"
                                    font.pixelSize: 12
                                    font.features: ({ "tnum": 1 })
                                }
                            }

                            Text {
                                width: parent.width
                                text: modelData.title || ""
                                color: "#F5F5F7"
                                font.pixelSize: 13
                                font.weight: Font.DemiBold
                                elide: Text.ElideRight
                            }

                            Text {
                                width: parent.width
                                text: modelData.body || ""
                                color: "#98989D"
                                font.pixelSize: 13
                                elide: Text.ElideRight
                                visible: text.length > 0
                            }
                        }

                        IslandButton {
                            anchors.verticalCenter: parent.verticalCenter
                            glyph: "close"
                            iconOnly: true
                            compact: true
                            accessibleLabel: `Dismiss ${modelData.title || "notification"}`
                            animationsEnabled: notesCard.animationsEnabled
                            onClicked: notesCard.dismissRequested(String(modelData.id))
                        }
                    }
                }
            }
        }
    }
}
