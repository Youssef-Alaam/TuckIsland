import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';

import { glyphFor } from '../core/glyphs.js';

let folder = null;
const loaded = new Map();

export function clearIconCache() {
    loaded.clear();
    folder = null;
}

export function islandIcon(source) {
    const themed = source instanceof Gio.ThemedIcon;
    const name = themed ? source.get_names()[0] : source;
    if (typeof name !== 'string' || themed && !name.endsWith('-symbolic'))
        return source;
    const glyph = glyphFor(name, Clutter.get_default_text_direction() === Clutter.TextDirection.RTL);
    if (!glyph)
        return source;
    if (!loaded.has(glyph)) {
        folder ??= Gio.File.new_for_uri(import.meta.url).resolve_relative_path('../../icons');
        loaded.set(glyph, new Gio.FileIcon({ file: folder.get_child(`di-${glyph}-symbolic.svg`) }));
    }
    return loaded.get(glyph);
}
