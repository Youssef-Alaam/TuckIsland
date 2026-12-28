imports.gi.versions.Gtk = '4.0';
const { Gdk, Gio, GLib, GObject, Gtk } = imports.gi;

const [mode, asset, freeze = '0'] = ARGV;
const LINK = 'https://example.com/private/path?token=abc#part';

const encode = text => new TextEncoder().encode(text);
const encodeWide = text => new Uint8Array([...text].flatMap(letter =>
    [letter.charCodeAt(0) & 255, letter.charCodeAt(0) >> 8]));
const offers = {
    url: () => ({
        'text/x-moz-url': encodeWide(`${LINK}\nExample`),
        'text/uri-list': encode(`${LINK}\r\n`),
        'text/plain;charset=utf-8': encode(LINK),
    }),
    moz: () => ({
        'text/x-moz-url': encodeWide(`${LINK}\nExample`),
        'text/plain; charset=utf-8': encode(LINK),
    }),
    text: () => ({ 'text/plain;charset=utf-8': encode('tide times\nHarwich & Dover') }),
    script: () => ({ 'text/uri-list': encode('javascript:alert(1)\r\n'), 'text/plain': encode('javascript:alert(1)') }),
    password: () => ({ 'x-kde-passwordManagerHint': encode('secret'), 'text/plain;charset=utf-8': encode('hunter2') }),
    image: () => ({ 'image/png': GLib.file_get_contents(asset)[1] }),
    huge: () => ({ 'text/plain;charset=utf-8': new Uint8Array(50 * 1024 * 1024).fill(97) }),
};

function createContent() {
    if (mode === 'file') {
        const value = new GObject.Value();
        value.init(Gio.File);
        value.set_object(Gio.File.new_for_path(asset));
        return Gdk.ContentProvider.new_for_value(value);
    }
    return Gdk.ContentProvider.new_union(Object.entries(offers[mode]()).map(([mime, data]) =>
        Gdk.ContentProvider.new_for_bytes(mime, new GLib.Bytes(data))));
}

const app = new Gtk.Application({ flags: Gio.ApplicationFlags.NON_UNIQUE });
app.connect('activate', () => {
    const window = new Gtk.ApplicationWindow({
        application: app, title: 'dragclient', default_width: 600, default_height: 400,
    });
    const area = new Gtk.Label({ label: mode, hexpand: true, vexpand: true });
    const content = createContent();
    const source = new Gtk.DragSource({ actions: Gdk.DragAction.COPY });
    source.connect('prepare', () => content);
    source.connect('drag-begin', () => {
        if (freeze === '0')
            return;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
            GLib.usleep(Number(freeze) * 1000);
            return GLib.SOURCE_REMOVE;
        });
    });
    area.add_controller(source);
    window.set_child(area);
    window.present();
});
app.run([]);
