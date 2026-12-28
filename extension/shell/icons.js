import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';

import { glyphFor } from '../core/glyphs.js';

const FOLDER = Gio.File.new_for_uri(import.meta.url).resolve_relative_path('../../icons');
const loaded = new Map();

export function islandIcon(source) {
    const themed = source instanceof Gio.ThemedIcon;
    const name = themed ? source.get_names()[0] : source;
    if (typeof name !== 'string' || themed && !name.endsWith('-symbolic'))
        return source;
    const glyph = glyphFor(name, Clutter.get_default_text_direction() === Clutter.TextDirection.RTL);
    if (!glyph)
        return source;
    if (!loaded.has(glyph))
        loaded.set(glyph, new Gio.FileIcon({ file: FOLDER.get_child(`di-${glyph}-symbolic.svg`) }));
    return loaded.get(glyph);
}
