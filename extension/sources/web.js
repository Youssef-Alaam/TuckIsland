import Gio from 'gi://Gio';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { MAX_DROP_BYTES, pickDropType, readDrop } from '../core/urlDrop.js';

const DND = Meta.SelectionType.SELECTION_DND;
const CHROME = ['google-chrome.desktop', 'com.google.Chrome.desktop'];
const CHROMIUM = ['chromium-browser.desktop', 'org.chromium.Chromium.desktop'];

export function createWeb(system, scope) {
    let disposed = false;
    let preview = null;
    scope.defer(() => {
        disposed = true;
        preview = null;
    });

    const offered = () => pickDropType(global.display.get_selection().get_mimetypes(DND));

    const read = (cancellable, done) => {
        const type = offered();
        if (!type) {
            done(null);
            return;
        }
        const output = Gio.MemoryOutputStream.new_resizable();
        global.display.get_selection().transfer_async(DND, type.mime, MAX_DROP_BYTES + 1, output, cancellable,
            (selection, result) => {
                let target = null;
                try {
                    selection.transfer_finish(result);
                    output.close(null);
                    target = readDrop(type.kind, output.steal_as_bytes().toArray());
                } catch (_error) {
                    target = null;
                }
                done(target);
            });
    };

    const lookUp = ids => ids.map(id => system.lookup_app(id)?.get_app_info()).find(Boolean) ?? null;
    const reportFailure = detail => {
        if (!disposed)
            Main.notifyError('Could not open the browser', detail);
    };

    const open = uri => {
        if (disposed || Main.sessionMode.isLocked)
            return;
        const browser = lookUp([...CHROME, ...CHROMIUM]) ?? Gio.AppInfo.get_default_for_uri_scheme('https');
        if (!browser) {
            reportFailure('Install Google Chrome or choose a default browser in Settings.');
            return;
        }
        browser.launch_uris_async([uri], global.create_app_launch_context(0, -1), null, (_browser, result) => {
            try {
                browser.launch_uris_finish(result);
            } catch (_error) {
                reportFailure(`${browser.get_name()} did not start.`);
            }
        });
    };

    return {
        offered: () => offered() !== null,
        read,
        open,
        browserName: () => lookUp(CHROME) ? 'Chrome' : null,
        show(target) {
            preview = target && { action: target.action, label: target.label };
        },
        preview: () => preview,
    };
}
