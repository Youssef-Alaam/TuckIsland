export const MAX_DROP_BYTES = 65536;

const MAX_URL_LENGTH = 2048;
const MAX_QUERY_POINTS = 256;
const SEARCH = 'https://www.google.com/search?q=';
const PASSWORD_HINT = 'x-kde-passwordmanagerhint';

const KINDS = [
    ['uris', ['text/uri-list']],
    ['moz', ['text/x-moz-url']],
    ['text', ['text/plain;charset=utf-8']],
    ['text', ['utf8_string', 'text/plain']],
];

const HIDDEN = new RegExp([
    '[\\0-\\x08\\x0e-\\x1f\\x7f-\\x9f\\u00ad\\u061c\\u180e\\u200b-\\u200f\\u202a-\\u202e',
    '\\u2060-\\u206f\\ufeff\\ufff9-\\ufffb\\u{e0000}-\\u{e007f}]',
].join(''), 'gu');
const LINK = /^https?:\/\/([^/?#]+)/i;
const AUTHORITY = /^(\[[0-9a-f:.]+\]|[\p{L}\p{M}\p{N}_.-]+)(?::(\d{1,5}))?$/iu;
const BARE = /^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+)([a-z]{2,63}|xn--[a-z0-9-]{1,59})((?::\d{1,5})?(?:[/?#]\S*)?)$/i;
const TOP_LEVEL = new RegExp(`^(?:[a-z]{2}|xn--.+|${[
    'academy', 'agency', 'app', 'art', 'biz', 'blog', 'chat', 'cloud', 'club', 'com', 'community', 'dev', 'digital',
    'edu', 'email', 'events', 'games', 'gov', 'info', 'int', 'jobs', 'live', 'mil', 'mobi', 'museum', 'net', 'network',
    'news', 'online', 'org', 'page', 'pro', 'shop', 'site', 'social', 'software', 'solutions', 'space', 'store',
    'studio', 'systems', 'team', 'tech', 'today', 'tools', 'travel', 'website', 'wiki', 'world', 'xyz', 'zone',
].join('|')})$`, 'i');
const FILE_SUFFIX = new RegExp(`^(?:${[
    'cc', 'cr', 'cs', 'gz', 'hs', 'js', 'kt', 'md', 'mk', 'ml', 'mm', 'pm', 'ps', 'py', 'rb', 'rs', 'sh', 'ts',
    'vb', 'xz',
].join('|')})$`, 'i');
const UNSAFE_SCHEME = new RegExp(`^(?:${[
    'about', 'blob', 'chrome', 'chrome-extension', 'data', 'file', 'filesystem', 'ftp', 'https?', 'javascript',
    'mailto', 'moz-extension', 'resource', 'sftp', 'smb', 'ssh', 'tel', 'vbscript', 'view-source',
].join('|')}):`, 'i');
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:(?!:)\S*$/i;
const LOCAL_PATH = /^(?:\/|\.{1,2}\/|~|\\|[a-z]:\\)/i;
const ADDRESS = /^[^\s/@]+@[^\s/@]+$/;
const MARKUP = /<!doctype|<!--|<\/[a-z][^>]*>|^<[a-z][\w-]*(?:\s[^>]*)?\/?>/i;

export function pickDropType(mimes) {
    const offered = mimes.map(mime => ({ mime, name: mime.toLowerCase().replace(/\s+/g, '') }));
    if (offered.some(({ name }) => name === PASSWORD_HINT))
        return null;
    for (const [kind, names] of KINDS) {
        const match = offered.find(({ name }) => names.includes(name));
        if (match)
            return { kind, mime: match.mime };
    }
    return null;
}

function decode(bytes, encoding) {
    try {
        return new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/\0+$/, '');
    } catch (_error) {
        return '';
    }
}

function decodeBrowserLink(bytes) {
    const wide = bytes[1] === 0 || bytes[0] === 0xff && bytes[1] === 0xfe;
    if (wide && bytes.length % 2 !== 0)
        return '';
    return decode(bytes, wide ? 'utf-16le' : 'utf-8');
}

function openLink(uri) {
    if (uri.length > MAX_URL_LENGTH || /[\s\\]/.test(uri) || uri.search(HIDDEN) >= 0)
        return null;
    const [, host, port] = uri.match(LINK)?.[1].match(AUTHORITY) ?? [];
    if (!host || port && Number(port) > 65535)
        return null;
    return { action: 'open', uri, label: host.toLowerCase() };
}

function isBareDomain(text) {
    const [, name, suffix, rest] = text.match(BARE) ?? [];
    if (!name)
        return false;
    return /^www\./i.test(name) || rest !== '' || TOP_LEVEL.test(suffix) && !FILE_SUFFIX.test(suffix);
}

function wellFormed(text) {
    if (typeof text.toWellFormed === 'function')
        return text.toWellFormed();
    let out = '';
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code >= 0xD800 && code <= 0xDBFF) {
            const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
            if (next >= 0xDC00 && next <= 0xDFFF) {
                out += text[i] + text[i + 1];
                i++;
            } else {
                out += '\uFFFD';
            }
        } else if (code >= 0xDC00 && code <= 0xDFFF) {
            out += '\uFFFD';
        } else {
            out += text[i];
        }
    }
    return out;
}

function readText(raw) {
    const text = raw.replace(HIDDEN, '').replace(/\s+/g, ' ').trim();
    if (/^https?:/i.test(text))
        return openLink(raw.trim());
    if (isBareDomain(text))
        return openLink(`https://${raw.trim()}`);
    if (text === '' || UNSAFE_SCHEME.test(text) || ANY_SCHEME.test(text) || LOCAL_PATH.test(text)
        || ADDRESS.test(text) || MARKUP.test(text))
        return null;
    const query = wellFormed([...text].slice(0, MAX_QUERY_POINTS).join('').trim());
    return { action: 'search', uri: SEARCH + encodeURIComponent(query), label: query };
}

export function readDrop(kind, bytes) {
    if (bytes.length > MAX_DROP_BYTES)
        return null;
    if (kind === 'text')
        return readText(decode(bytes, 'utf-8'));
    const lines = (kind === 'moz' ? decodeBrowserLink(bytes) : decode(bytes, 'utf-8')).split(/\r\n|\r|\n/);
    const line = kind === 'moz' ? lines[0] : lines.find(entry => entry.trim() !== '' && !entry.startsWith('#'));
    return line ? openLink(line.trim()) : null;
}
