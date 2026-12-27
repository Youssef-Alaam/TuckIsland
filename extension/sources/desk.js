import { attachBluetooth } from './bluetooth.js';
import { attachControl } from './control.js';
import { attachMpris } from './mpris.js';
import { attachOsd } from './osd.js';
import { attachPower } from './power.js';
import { attachTimer } from './timer.js';

function attachUnread({ scope, host, emitSignal }) {
    let published = false;
    const publish = () => {
        const unread = host.getClockUnread();
        if (unread === published)
            return;
        published = unread;
        emitSignal({ tag: 'unread', unread });
    };
    const detach = scope.defer(host.onClockChange(publish));
    publish();
    return { detach };
}

export function createDesk({
    extension,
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
        attach('unread indicator', () => attachUnread({ scope, host, emitSignal }));
        attach('on-screen display', () => attachOsd({
            scope,
            settings,
            host,
            emitSignal,
            isExpanded: () => getState().open !== null,
        }));
        attach('power', () => attachPower({ scope, settings, emitSignal }));
        attach('bluetooth', () => attachBluetooth({ scope, settings, emitSignal }));
        attach('control', () => attachControl({ scope, dispatch, getState, getFace, getLayout }));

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
