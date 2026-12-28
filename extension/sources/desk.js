import { attachBluetooth } from './bluetooth.js';
import { attachControl } from './control.js';
import { attachMpris } from './mpris.js';
import { attachOsd } from './osd.js';
import { attachPower } from './power.js';
import { attachTimer } from './timer.js';

export function createDesk({
    extension,
    apps,
    utility,
    clipboard,
    settings,
    host,
    scope,
    dispatch,
    getState,
    getFace,
    getLayout,
    now,
}) {
    return emitSignal => {
        const adapters = [];
        const attach = (name, start) => {
            try {
                const adapter = start();
                adapters.push(adapter);
                return adapter;
            } catch (error) {
                console.error(`Dynamic Island: ${name} is unavailable`, error);
                return null;
            }
        };
        const dispatchFromTimer = event => event.type === 'sense'
            ? emitSignal(event.signal)
            : dispatch(event);

        const timer = attach('timer', () =>
            attachTimer({ scope, settings, extension, dispatch: dispatchFromTimer, now }));
        const media = attach('media', () => attachMpris({ scope, settings, emitSignal, now }));
        for (const source of [apps, utility, clipboard])
            source.attach(emitSignal);
        attach('on-screen display', () => attachOsd({
            scope,
            settings,
            host,
            emitSignal,
            getFace,
            isExpanded: () => Boolean(getState().open || getState().drag || getState().menuOpen),
        }));
        attach('power', () => attachPower({ scope, settings, emitSignal }));
        attach('bluetooth', () => attachBluetooth({ scope, settings, emitSignal }));
        attach('control', () => attachControl({ scope, apps, dispatch, getState, getFace, getLayout }));

        const calendar = { perform: () => host.toggleCalendar() };
        const receivers = { timer, media, calendar };

        return {
            perform: command => receivers[command.to]?.perform(command),
            detach: () => {
                while (adapters.length > 0)
                    adapters.pop().detach();
            },
        };
    };
}
