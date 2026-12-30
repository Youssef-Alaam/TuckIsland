import Gio from 'gi://Gio';

import { acceptsGesture, acceptsSignal, publicState } from '../core/remote.js';

const BUS_NAME = 'org.tuckisland.Control';
const OBJECT_PATH = '/org/tuckisland/Control';
const INTERFACE_XML = `
<node>
  <interface name="org.tuckisland.Control">
    <method name="GetState">
      <arg type="s" direction="out" name="state"/>
    </method>
    <method name="EmitSignal">
      <arg type="s" direction="in" name="payload"/>
      <arg type="b" direction="out" name="accepted"/>
    </method>
    <method name="SendGesture">
      <arg type="s" direction="in" name="payload"/>
      <arg type="b" direction="out" name="accepted"/>
    </method>
    <method name="Pin">
      <arg type="s" direction="in" name="action"/>
      <arg type="s" direction="in" name="id"/>
      <arg type="i" direction="in" name="index"/>
      <arg type="b" direction="out" name="changed"/>
    </method>
    <method name="StartTimer">
      <arg type="i" direction="in" name="minutes"/>
      <arg type="b" direction="out" name="accepted"/>
    </method>
    <method name="StopTimer">
      <arg type="b" direction="out" name="accepted"/>
    </method>
    <method name="SetTuck">
      <arg type="s" direction="in" name="animation"/>
      <arg type="b" direction="out" name="accepted"/>
    </method>
    <method name="Reset">
      <arg type="b" direction="out" name="accepted"/>
    </method>
  </interface>
</node>
`;

function parseObject(payload) {
    try {
        const parsed = JSON.parse(payload);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
            return null;
        return parsed;
    }
    catch (_error) {
        return null;
    }
}

export function attachControl({ scope, apps, dispatch, getState, getFace, setTuck, now }) {
    const implementation = {
        GetState() {
            return JSON.stringify(publicState(getState(), getFace(), now()));
        },
        EmitSignal(payload) {
            const signal = parseObject(payload);
            if (!acceptsSignal(signal))
                return false;
            dispatch({ type: 'sense', at: Date.now(), signal });
            return true;
        },
        SendGesture(payload) {
            const gesture = parseObject(payload);
            if (!acceptsGesture(gesture))
                return false;
            dispatch({ type: 'touch', at: Date.now(), gesture });
            return true;
        },
        Pin(action, id, index) {
            if (action === 'preview') {
                const item = id ? { id, action: apps.inspect(id) } : null;
                if (item && !apps.resolve(id))
                    return false;
                dispatch({ type: 'touch', at: Date.now(), gesture: { tag: 'drag', item } });
                return true;
            }
            if (action === 'add' && !apps.resolve(id))
                return false;
            return apps.edit(action, id, index);
        },
        StartTimer(minutes) {
            if (minutes <= 0)
                return false;
            dispatch({
                type: 'touch',
                at: Date.now(),
                gesture: { tag: 'timer', action: 'start', minutes },
            });
            return true;
        },
        StopTimer() {
            dispatch({
                type: 'touch',
                at: Date.now(),
                gesture: { tag: 'timer', action: 'stop', minutes: 0 },
            });
            return true;
        },
        SetTuck(animation) {
            return setTuck(animation);
        },
        Reset() {
            const at = Date.now();
            setTuck('auto');
            dispatch({ type: 'touch', at, gesture: { tag: 'drag', item: null, inside: false } });
            dispatch({ type: 'sense', at, signal: { tag: 'media', media: null } });
            dispatch({ type: 'touch', at, gesture: { tag: 'timer', action: 'stop', minutes: 0 } });
            dispatch({ type: 'touch', at, gesture: { tag: 'close' } });
            dispatch({ type: 'touch', at, gesture: { tag: 'dismiss' } });
            return true;
        },
    };

    const exported = Gio.DBusExportedObject.wrapJSObject(INTERFACE_XML, implementation);
    let ownerId = 0;
    let exportedOnBus = false;

    const unexport = () => {
        if (!exportedOnBus)
            return;
        exportedOnBus = false;
        try {
            exported.unexport();
        }
        catch (_error) {
        }
    };

    ownerId = Gio.bus_own_name(
        Gio.BusType.SESSION,
        BUS_NAME,
        Gio.BusNameOwnerFlags.NONE,
        (connection) => {
            try {
                exported.export(connection, OBJECT_PATH);
                exportedOnBus = true;
            }
            catch (_error) {
                exportedOnBus = false;
            }
        },
        null,
        null,
    );

    const detach = () => {
        if (ownerId !== 0) {
            try {
                Gio.bus_unown_name(ownerId);
            }
            catch (_error) {
            }
            ownerId = 0;
        }
        unexport();
    };

    scope.defer(detach);
    return { detach };
}
