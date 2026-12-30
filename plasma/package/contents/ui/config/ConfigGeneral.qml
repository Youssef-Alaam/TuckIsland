import QtQuick
import QtQuick.Controls as QQC2
import QtQuick.Layouts
import org.kde.kcmutils as KCM
import org.kde.kirigami as Kirigami
import "../../code/pins.mjs" as Pins
import "../../code/tokens.mjs" as Tokens
import "../../code/tuck.mjs" as TuckEngine

KCM.SimpleKCM {
    id: configPage

    property alias cfg_enableTuck: enableTuckCheck.checked
    property alias cfg_enableMedia: enableMediaCheck.checked
    property alias cfg_enableNotifications: enableNotificationsCheck.checked
    property alias cfg_enableOsd: enableOsdCheck.checked
    property alias cfg_enablePower: enablePowerCheck.checked
    property alias cfg_enableBluetooth: enableBluetoothCheck.checked
    property alias cfg_clock24h: clock24hCheck.checked
    property alias cfg_weekStartsMonday: weekMondayCheck.checked
    property string cfg_utilityWidget: "timer"
    property string cfg_tuckAnimation: "auto"
    property var cfg_pinnedApps: []
    property double cfg_timerEndsAt: 0
    property double cfg_timerPausedMs: 0

    readonly property var widgetValues: Tokens.WIDGETS
    readonly property var widgetLabels: ["Focus timer", "To-Do list", "Clipboard history"]
    readonly property var tuckValues: ["auto", ...TuckEngine.TUCK_ANIMS]

    Kirigami.FormLayout {
        QQC2.CheckBox {
            id: enableTuckCheck
            Kirigami.FormData.label: i18n("Activities:")
            text: i18n("Tuck companion")
        }

        QQC2.ComboBox {
            Kirigami.FormData.label: i18n("Tuck animation:")
            model: configPage.tuckValues
            currentIndex: Math.max(0, configPage.tuckValues.indexOf(configPage.cfg_tuckAnimation))
            onActivated: index => {
                configPage.cfg_tuckAnimation = configPage.tuckValues[index];
            }
        }

        QQC2.CheckBox {
            id: enableMediaCheck
            text: i18n("Media controls")
        }

        QQC2.CheckBox {
            id: enableNotificationsCheck
            text: i18n("Notification popups")
        }

        QQC2.CheckBox {
            id: enableOsdCheck
            text: i18n("Volume and brightness HUD")
        }

        QQC2.CheckBox {
            id: enablePowerCheck
            text: i18n("Power status")
        }

        QQC2.CheckBox {
            id: enableBluetoothCheck
            text: i18n("Bluetooth devices")
        }

        Kirigami.Separator {
            Kirigami.FormData.isSection: true
        }

        QQC2.ComboBox {
            Kirigami.FormData.label: i18n("Utility slot:")
            model: configPage.widgetLabels
            currentIndex: Math.max(0, configPage.widgetValues.indexOf(configPage.cfg_utilityWidget))
            onActivated: index => {
                configPage.cfg_utilityWidget = configPage.widgetValues[index];
            }
        }

        QQC2.CheckBox {
            id: clock24hCheck
            Kirigami.FormData.label: i18n("Clock and calendar:")
            text: i18n("Use 24-hour clock")
        }

        QQC2.CheckBox {
            id: weekMondayCheck
            text: i18n("Week starts on Monday")
        }

        Kirigami.Separator {
            Kirigami.FormData.isSection: true
        }

        ColumnLayout {
            Kirigami.FormData.label: i18n("Pinned apps:")
            spacing: 8

            RowLayout {
                spacing: 8

                QQC2.TextField {
                    id: appIdField
                    placeholderText: i18n("org.kde.dolphin.desktop")
                    Layout.preferredWidth: 220
                }

                QQC2.Button {
                    text: i18n("Add app")
                    enabled: appIdField.text.trim().length > 0 && configPage.cfg_pinnedApps.length < Tokens.MAX_PINNED_APPS
                    onClicked: {
                        const next = Pins.editPins(configPage.cfg_pinnedApps, "add", appIdField.text.trim());
                        configPage.cfg_pinnedApps = next;
                        appIdField.text = "";
                    }
                }
            }

            Repeater {
                model: configPage.cfg_pinnedApps
                delegate: RowLayout {
                    required property string modelData
                    required property int index
                    spacing: 8

                    QQC2.Label {
                        text: modelData
                        Layout.preferredWidth: 200
                        elide: Text.ElideRight
                    }

                    QQC2.Button {
                        text: i18n("Remove")
                        onClicked: {
                            configPage.cfg_pinnedApps = Pins.editPins(configPage.cfg_pinnedApps, "remove", modelData);
                        }
                    }
                }
            }
        }

        Kirigami.Separator {
            Kirigami.FormData.isSection: true
        }

        RowLayout {
            Kirigami.FormData.label: i18n("Focus timer:")
            spacing: 8

            QQC2.Label {
                text: configPage.cfg_timerEndsAt > 0 || configPage.cfg_timerPausedMs > 0
                    ? i18n("Timer active or paused")
                    : i18n("No timer saved")
            }

            QQC2.Button {
                text: i18n("Clear timer")
                enabled: configPage.cfg_timerEndsAt > 0 || configPage.cfg_timerPausedMs > 0
                onClicked: {
                    configPage.cfg_timerEndsAt = 0;
                    configPage.cfg_timerPausedMs = 0;
                }
            }
        }
    }
}
