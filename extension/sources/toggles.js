import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { nextProfile } from '../core/controls.js';
import { createLive } from './live.js';

const MIRRORED = ['checked', 'title', 'subtitle', 'icon-name', 'gicon', 'visible', 'reactive'];
const PRIMARY_BUTTON = 1;

const click = item => item.emit('clicked', PRIMARY_BUTTON);
const flip = item => {
    item.checked = !item.checked;
};
const cycleProfile = item => {
    const proxy = item._proxy;
    const profiles = proxy.Profiles.map(({ Profile }) => Profile.unpack());
    const next = nextProfile(profiles, proxy.ActiveProfile);
    if (next)
        proxy.ActiveProfile = next;
};

const TILES = Object.freeze([
    { id: 'wifi', title: 'Wi-Fi', icon: 'network-wireless-symbolic', press: click,
        find: menu => menu._network?._wirelessToggle },
    { id: 'bluetooth', title: 'Bluetooth', icon: 'bluetooth-active-symbolic', press: click,
        find: menu => menu._bluetooth?.quickSettingsItems?.[0] },
    { id: 'power', title: 'Power Mode', icon: 'power-profile-balanced-symbolic', press: cycleProfile,
        find: menu => menu._powerProfiles?.quickSettingsItems?.[0] },
    { id: 'night', title: 'Night Light', icon: 'night-light-symbolic', press: flip,
        find: menu => menu._nightLight?.quickSettingsItems?.[0] },
    { id: 'dark', title: 'Dark Style', icon: 'dark-mode-symbolic', press: click,
        find: menu => menu._darkMode?.quickSettingsItems?.[0] },
    { id: 'dnd', title: 'Do Not Disturb', icon: 'notifications-disabled-symbolic', press: flip,
        find: menu => menu._doNotDisturb?.quickSettingsItems?.[0] },
]);

const findBattery = menu => menu._system?._systemItem?.powerToggle;

export function createToggles() {
    const destroyed = new WeakSet();

    const attempt = (action, fallback) => {
        try {
            return action() ?? fallback;
        } catch (error) {
            console.debug(`Dynamic Island: quick setting is unavailable: ${error.message}`);
            return fallback;
        }
    };

    const resolve = find => attempt(() => {
        const item = find(Main.panel.statusArea.quickSettings);
        return item && !destroyed.has(item) ? item : null;
    }, null);

    const live = createLive((scope, notify) => {
        for (const find of [...TILES.map(tile => tile.find), findBattery]) {
            const item = resolve(find);
            if (!item)
                continue;
            attempt(() => {
                const releases = MIRRORED.map(name => scope.connect(item, `notify::${name}`, notify));
                releases.push(scope.connect(item, 'destroy', () => {
                    destroyed.add(item);
                    releases.forEach(release => release());
                    notify();
                }));
            });
        }
    });

    const read = ({ id, title, icon, find }) => {
        const absent = { id, title, icon, detail: 'Unavailable', active: false, available: false };
        const item = resolve(find);
        if (!item)
            return absent;
        return attempt(() => {
            if (!item.visible || !item.reactive)
                return absent;
            const active = Boolean(item.checked);
            return {
                id,
                title,
                icon: item.icon_name || icon,
                detail: item.subtitle || (active ? 'On' : 'Off'),
                active,
                available: true,
            };
        }, absent);
    };

    const press = id => {
        const tile = TILES.find(candidate => candidate.id === id);
        const item = tile && read(tile).available ? resolve(tile.find) : null;
        if (item)
            attempt(() => tile.press(item));
    };

    const battery = () => {
        const item = resolve(findBattery);
        return attempt(() => item?.visible && item.title
            ? { text: item.title, icon: item.gicon, fallback: item.fallback_icon_name }
            : null, null);
    };

    return { ...live, read: () => TILES.map(read), press, battery };
}
