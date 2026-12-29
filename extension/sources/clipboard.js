import Meta from 'gi://Meta';
import St from 'gi://St';

import { previewClip, rememberClip } from '../core/clips.js';

const WIDGET_KEY = 'utility-widget';
const TYPE = St.ClipboardType.CLIPBOARD;
const SECRET_HINT = 'x-kde-passwordManagerHint';

export function createClipboard(settings, scope) {
    const clipboard = St.Clipboard.get_default();
    let clips = [];
    let emit = () => {};
    let stopListening = null;

    const publish = next => {
        if (next === clips)
            return;
        clips = next;
        emit({ tag: 'clips', ids: clips.map(({ id }) => id) });
    };
    const capture = () => {
        if (clipboard.get_mimetypes(TYPE).includes(SECRET_HINT))
            return;
        const listener = stopListening;
        clipboard.get_text(TYPE, (_clipboard, text) => {
            if (stopListening === listener)
                publish(rememberClip(clips, text));
        });
    };
    const listen = () => {
        const wanted = settings.get_string(WIDGET_KEY) === 'clipboard';
        if (wanted === Boolean(stopListening))
            return;
        if (wanted) {
            stopListening = scope.connect(global.display.get_selection(), 'owner-changed',
                (_selection, type) => {
                    if (type === Meta.SelectionType.SELECTION_CLIPBOARD)
                        capture();
                });
        } else {
            stopListening();
            stopListening = null;
        }
    };
    const textOf = id => clips.find(clip => clip.id === id)?.text ?? '';

    return {
        preview: id => previewClip(textOf(id)),
        copy: id => clipboard.set_text(TYPE, textOf(id)),
        clear: () => publish([]),
        attach: emitSignal => {
            emit = emitSignal;
            scope.connect(settings, `changed::${WIDGET_KEY}`, listen);
            scope.defer(() => {
                stopListening = null;
                clips = [];
            });
            listen();
        },
    };
}
