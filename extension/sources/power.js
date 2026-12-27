let UPowerGlib = null;
try {
    UPowerGlib = (await import('gi://UPowerGlib')).default;
}
catch (_error) {
    UPowerGlib = null;
}

const STATE_UNKNOWN = 0;
const STATE_CHARGING = 1;
const STATE_FULLY_CHARGED = 4;
const STATE_PENDING_CHARGE = 5;

function isCharging(state) {
    return state === STATE_CHARGING || state === STATE_FULLY_CHARGED || state === STATE_PENDING_CHARGE;
}

function chargerSignal(state, percentage, charging) {
    const figure = `${Math.round(percentage)}%`;
    if (charging) {
        const full = state === STATE_FULLY_CHARGED || percentage >= 100;
        return {
            tag: 'status',
            id: 'power',
            icon: full ? 'battery-level-100-charged-symbolic' : 'ac-adapter-symbolic',
            label: 'Charging',
            figure,
            tone: 'positive',
        };
    }
    return {
        tag: 'status',
        id: 'power',
        icon: 'battery-good-symbolic',
        label: 'On battery',
        figure,
        tone: 'neutral',
    };
}

export function attachPower({ scope, settings, emitSignal }) {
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
        if (!UPowerGlib)
            return { detach: releaseAll };
        const client = UPowerGlib.Client.new();
        const device = client.get_display_device ? client.get_display_device() : null;
        if (!device)
            return { detach: releaseAll };

        let previousState = Number(device.state);
        let previousPercentage = Number(device.percentage);
        if (!Number.isFinite(previousState))
            previousState = 0;
        if (!Number.isFinite(previousPercentage))
            previousPercentage = 0;
        let previousCharging = isCharging(previousState);
        let warnedLow = previousPercentage < 20;
        let warnedCritical = previousPercentage < 10;

        const enabled = () => {
            try {
                return Boolean(settings.get_boolean('enable-power'));
            }
            catch (_error) {
                return false;
            }
        };

        const emit = (signal) => {
            if (!enabled())
                return;
            emitSignal(signal);
        };

        const readState = () => {
            const value = Number(device.state);
            return Number.isFinite(value) ? value : previousState;
        };

        const readPercentage = () => {
            const value = Number(device.percentage);
            return Number.isFinite(value) ? value : previousPercentage;
        };

        const onStateChanged = () => {
            const state = readState();
            if (state === STATE_UNKNOWN)
                return;
            const percentage = readPercentage();
            const charging = isCharging(state);
            if (charging === previousCharging) {
                previousState = state;
                return;
            }
            previousState = state;
            previousPercentage = percentage;
            previousCharging = charging;
            if (charging) {
                warnedLow = false;
                warnedCritical = false;
            }
            emit(chargerSignal(state, percentage, charging));
        };

        const onPercentageChanged = () => {
            const state = readState();
            if (state === STATE_UNKNOWN)
                return;
            const percentage = readPercentage();
            const charging = isCharging(state);
            if (percentage === previousPercentage)
                return;
            previousPercentage = percentage;
            previousState = state;
            if (charging) {
                warnedLow = false;
                warnedCritical = false;
                return;
            }
            if (percentage >= 20) {
                warnedLow = false;
                warnedCritical = false;
                return;
            }
            const figure = `${Math.round(percentage)}%`;
            if (percentage < 10) {
                if (warnedCritical)
                    return;
                warnedCritical = true;
                warnedLow = true;
                emit({
                    tag: 'status',
                    id: 'power',
                    icon: 'battery-caution-symbolic',
                    label: 'Battery critical',
                    figure,
                    tone: 'critical',
                });
                return;
            }
            if (warnedLow)
                return;
            warnedLow = true;
            emit({
                tag: 'status',
                id: 'power',
                icon: 'battery-low-symbolic',
                label: 'Low battery',
                figure,
                tone: 'warning',
            });
        };

        releases.push(scope.connect(device, 'notify::state', onStateChanged));
        releases.push(scope.connect(device, 'notify::percentage', onPercentageChanged));
    }
    catch (_error) {
    }

    return { detach: releaseAll };
}
