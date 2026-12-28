import Gio from 'gi://Gio';

const BUS_NAME = 'org.dynamicisland.Control';
const OBJECT_PATH = '/org/dynamicisland/Control';
const INTERFACE_XML = `
<node>
  <interface name="org.dynamicisland.Control">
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
    <method name="Reset">
      <arg type="b" direction="out" name="accepted"/>
    </method>
  </interface>
</node>
`;

const OWNED_SIGNALS = new Set(['pins', 'utility', 'todos', 'clips']);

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

export function attachControl({ scope, apps, dispatch, getState, getFace, getLayout }) {
    const implementation = {
        GetState() {
            return JSON.stringify({
                state: getState(),
                face: getFace(),
                layout: getLayout(),
            });
        },
        EmitSignal(payload) {
            const signal = parseObject(payload);
            if (!signal || OWNED_SIGNALS.has(signal.tag))
                return false;
            dispatch({ type: 'sense', at: Date.now(), signal });
            return true;
        },
        SendGesture(payload) {
            const gesture = parseObject(payload);
            if (!gesture)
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
        Reset() {
            const at = Date.now();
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
