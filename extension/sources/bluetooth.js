let GnomeBluetooth = null;
try {
    GnomeBluetooth = (await import('gi://GnomeBluetooth')).default;
}
catch (_error) {
    GnomeBluetooth = null;
}

export function attachBluetooth({ scope, settings, emitSignal }) {
    const releases = [];
    const releaseAll = () => {
        while (releases.length > 0) {
            const release = releases.pop();
            try {
                release();
            }
            catch (_error) {
            }
        }
    };

    try {
        if (!GnomeBluetooth)
            return { detach: releaseAll };
        const client = new GnomeBluetooth.Client();
        const devices = new Map();
        let ready = false;

        const enabled = () => {
            try {
                return Boolean(settings.get_boolean('enable-bluetooth'));
            }
            catch (_error) {
                return false;
            }
        };

        const keyOf = (device) => {
            if (!device)
                return null;
            if (typeof device === 'string')
                return device;
            try {
                if (typeof device.get_object_path === 'function') {
                    const path = device.get_object_path();
                    if (path)
                        return path;
                }
                if (device.address)
                    return String(device.address);
                if (device.name)
                    return String(device.name);
            }
            catch (_error) {
            }
            return null;
        };

        const nameOf = (device) => {
            try {
                return device.alias || device.name || 'Bluetooth device';
            }
            catch (_error) {
                return 'Bluetooth device';
            }
        };

        const batteryOf = (device) => {
            try {
                const percentage = Number(device.battery_percentage);
                if (Number.isFinite(percentage) && percentage > 0)
                    return Math.round(percentage);
            }
            catch (_error) {
            }
            return 0;
        };

        const emitConnected = (device) => {
            if (!enabled())
                return;
            const percentage = batteryOf(device);
            emitSignal({
                tag: 'status',
                id: 'bluetooth',
                icon: 'bluetooth-active-symbolic',
                label: nameOf(device),
                figure: percentage > 0 ? `${percentage}%` : 'Connected',
                tone: 'positive',
            });
        };

        const emitDisconnected = (device, fallbackName) => {
            if (!enabled())
                return;
            emitSignal({
                tag: 'status',
                id: 'bluetooth',
                icon: 'bluetooth-disconnected-symbolic',
                label: fallbackName || nameOf(device),
                figure: 'Disconnected',
                tone: 'neutral',
            });
        };

        const listDevices = () => {
            try {
                const model = client.get_devices();
                return Array.from({ length: model.get_n_items() }, (_item, index) => model.get_item(index));
            }
            catch (_error) {
            }
            return [];
        };

        const resolveDevice = (value) => {
            if (!value)
                return null;
            if (typeof value !== 'string')
                return value;
            for (const candidate of listDevices()) {
                if (keyOf(candidate) === value)
                    return candidate;
            }
            return null;
        };

        const watch = (device, snapshot) => {
            const key = keyOf(device);
            if (!key || devices.has(key))
                return;
            let connected = false;
            try {
                connected = Boolean(device.connected);
            }
            catch (_error) {
                connected = false;
            }
            const entry = { device, connected, name: nameOf(device), releases: [] };
            devices.set(key, entry);
            entry.releases.push(scope.connect(device, 'notify::connected', () => {
                let now = false;
                try {
                    now = Boolean(device.connected);
                }
                catch (_error) {
                    now = false;
                }
                if (now === entry.connected)
                    return;
                entry.connected = now;
                if (now)
                    emitConnected(device);
                else
                    emitDisconnected(device, entry.name);
            }));
            entry.releases.push(scope.connect(device, 'notify::alias', () => {
                entry.name = nameOf(device);
            }));
            entry.releases.push(scope.connect(device, 'notify::name', () => {
                entry.name = nameOf(device);
            }));
            if (!snapshot && connected)
                emitConnected(device);
        };

        const unwatch = (key) => {
            const entry = devices.get(key);
            devices.delete(key);
            entry?.releases.forEach(release => release());
            return entry;
        };

        const syncSnapshot = () => {
            [...devices.keys()].forEach(unwatch);
            for (const device of listDevices())
                watch(device, true);
        };

        releases.push(scope.connect(client, 'device-added', (_client, value) => {
            const device = resolveDevice(value);
            if (device)
                watch(device, !ready);
        }));
        releases.push(scope.connect(client, 'device-removed', (_client, value) => {
            const key = keyOf(value);
            if (!key)
                return;
            const entry = unwatch(key);
            if (entry?.connected)
                emitDisconnected(entry.device, entry.name);
        }));
        releases.push(scope.connect(client, 'notify::default-adapter', () => {
            syncSnapshot();
            ready = Boolean(client.default_adapter);
        }));
        releases.push(() => [...devices.keys()].forEach(unwatch));

        syncSnapshot();
    }
    catch (_error) {
    }

    return { detach: releaseAll };
}
