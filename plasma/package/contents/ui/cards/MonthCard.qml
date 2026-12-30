import QtQuick
import "../../code/calendar.mjs" as Calendar
import "../../code/plasmaHelpers.mjs" as Helpers
import ".."

Item {
    id: monthCard

    property double todayTimestamp: Calendar.startOfDay(Date.now())
    property bool weekStartsMonday: false
    property bool animationsEnabled: true
    property var shownMonth: Calendar.monthOf(todayTimestamp)

    readonly property int weekStart: weekStartsMonday ? 1 : 0
    readonly property var cells: Calendar.monthGrid(shownMonth, weekStart, todayTimestamp)
    readonly property var weekdays: Helpers.weekdayHeaders(weekStart)
    readonly property bool onCurrentMonth: Calendar.sameMonth(shownMonth, Calendar.monthOf(todayTimestamp))

    implicitWidth: 360
    implicitHeight: 212

    onTodayTimestampChanged: {
        shownMonth = Calendar.monthOf(todayTimestamp);
    }

    Column {
        anchors.fill: parent
        anchors.leftMargin: 16
        anchors.rightMargin: 16
        anchors.topMargin: 16
        anchors.bottomMargin: 16
        spacing: 4

        Item {
            width: parent.width
            height: 24

            Row {
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                spacing: 4

                IslandButton {
                    glyph: "chevron-left"
                    iconOnly: true
                    compact: true
                    accessibleLabel: "Previous month"
                    animationsEnabled: monthCard.animationsEnabled
                    onClicked: monthCard.shownMonth = Calendar.shiftMonth(monthCard.shownMonth, -1)
                }

                Text {
                    width: 144
                    horizontalAlignment: Text.AlignHCenter
                    anchors.verticalCenter: parent.verticalCenter
                    text: Helpers.formatMonthHeading(monthCard.shownMonth.year, monthCard.shownMonth.month)
                    color: "#F5F5F7"
                    font.pixelSize: 14
                    font.weight: Font.DemiBold
                    font.features: ({ "tnum": 1 })
                }

                IslandButton {
                    glyph: "chevron-right"
                    iconOnly: true
                    compact: true
                    accessibleLabel: "Next month"
                    animationsEnabled: monthCard.animationsEnabled
                    onClicked: monthCard.shownMonth = Calendar.shiftMonth(monthCard.shownMonth, 1)
                }
            }

            IslandButton {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                text: "Today"
                compact: true
                visible: !monthCard.onCurrentMonth
                accessibleLabel: "Show current month"
                animationsEnabled: monthCard.animationsEnabled
                onClicked: monthCard.shownMonth = Calendar.monthOf(monthCard.todayTimestamp)
            }
        }

        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            width: 322
            height: 20

            Repeater {
                model: monthCard.weekdays
                delegate: Text {
                    required property string modelData
                    width: 46
                    height: 20
                    horizontalAlignment: Text.AlignHCenter
                    verticalAlignment: Text.AlignVCenter
                    text: modelData
                    color: "#98989D"
                    font.pixelSize: 12
                }
            }
        }

        Grid {
            anchors.horizontalCenter: parent.horizontalCenter
            width: 322
            columns: 7
            rowSpacing: 2

            Repeater {
                model: monthCard.cells
                delegate: Item {
                    required property var modelData
                    width: 46
                    height: 20

                    Rectangle {
                        anchors.centerIn: parent
                        width: 28
                        height: 20
                        radius: 10
                        color: modelData.today ? "#51A2DA" : "transparent"

                        Text {
                            anchors.centerIn: parent
                            text: String(modelData.day)
                            color: modelData.today ? "#0B0C0D" : (modelData.outside ? "#3A3D42" : "#F5F5F7")
                            font.pixelSize: 13
                            font.weight: modelData.today ? Font.DemiBold : Font.Normal
                            font.features: ({ "tnum": 1 })
                        }
                    }
                }
            }
        }
    }
}
