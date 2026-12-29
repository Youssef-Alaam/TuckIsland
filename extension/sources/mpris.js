import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import { Scope } from '../shell/scope.js';

const BUS_NAMESPACE = 'org.mpris.MediaPlayer2';
const BUS_PREFIX = `${BUS_NAMESPACE}.`;
const PROXY_BUS_NAME = `${BUS_PREFIX}playerctld`;
const OBJECT_PATH = '/org/mpris/MediaPlayer2';
const ROOT_INTERFACE = 'org.mpris.MediaPlayer2';
const PLAYER_INTERFACE = 'org.mpris.MediaPlayer2.Player';
const PROPERTIES_INTERFACE = 'org.freedesktop.DBus.Properties';
const CALL_TIMEOUT_MS = 5000;
const ENABLED_KEY = 'enable-media';
const US_PER_MS = 1000;
const TRACKED_PROPERTIES = new Set([
    'Metadata',
    'PlaybackStatus',
    'CanGoNext',
    'CanGoPrevious',
    'CanSeek',
    'Rate',
    'Position',
]);

const MAX_LENGTH_US = 604800 * 1_000_000;
const REMOTE_ART = /^https?:/i;
const ART_TIMEOUT_SECONDS = 15;
const ART_CHUNK_BYTES = 64 * 1024;
const MAX_ART_BYTES = 8 * 1024 * 1024;
const MAX_CACHED_ART = 32;
const ART_LISTING_BATCH = 64;
const MODIFIED_ATTRIBUTE = Gio.FILE_ATTRIBUTE_TIME_MODIFIED;
const MODIFIED_USEC_ATTRIBUTE = Gio.FILE_ATTRIBUTE_TIME_MODIFIED_USEC;
const ART_LISTING_ATTRIBUTES = [
    Gio.FILE_ATTRIBUTE_STANDARD_NAME,
    Gio.FILE_ATTRIBUTE_STANDARD_TYPE,
    MODIFIED_ATTRIBUTE,
    MODIFIED_USEC_ATTRIBUTE,
].join(',');

let Soup = null;
try {
    Soup = (await import('gi://Soup?version=3.0')).default;
} catch (_error) {
    Soup = null;
}

const isPlayerName = name => name.startsWith(BUS_PREFIX) && name !== PROXY_BUS_NAME;

const touchesTrack = ([, changedProperties, invalidatedProperties]) =>
    [...Object.keys(changedProperties), ...invalidatedProperties]
        .some(name => TRACKED_PROPERTIES.has(name));

const textOr = (value, fallback) =>
    typeof value === 'string' && value.trim() !== '' ? value : fallback;

const numberOr = (value, fallback) => {
    const number = Number(value ?? NaN);
    return Number.isFinite(number) ? number : fallback;
};

function artistText(value) {
    const artists = Array.isArray(value) ? value : [value];
    return artists.filter(artist => typeof artist === 'string' && artist !== '').join(', ');
}

function lengthOf(value) {
    const lengthUs = Math.max(0, numberOr(value, 0));
    return lengthUs > MAX_LENGTH_US ? 0 : lengthUs;
}

function finishAsync(start, finish) {
    return new Promise((resolve, reject) => {
        start((_source, result) => {
            try {
                resolve(finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
}

async function readLimited(stream, cancellable) {
    const buffer = Gio.MemoryOutputStream.new_resizable();
    for (;;) {
        const chunk = await finishAsync(
            done => stream.read_bytes_async(ART_CHUNK_BYTES, GLib.PRIORITY_DEFAULT, cancellable, done),
            result => stream.read_bytes_finish(result));
        if (chunk.get_size() === 0)
            break;
        buffer.write_bytes(chunk, null);
        if (buffer.get_data_size() > MAX_ART_BYTES)
            throw new Error('artwork is too large');
    }
    buffer.close(null);
    return buffer.steal_as_bytes();
}

async function downloadArt(session, url, file, cancellable) {
    const message = Soup.Message.new('GET', url);
    if (message === null)
        throw new Error('artwork address is invalid');
    const stream = await finishAsync(
        done => session.send_async(message, GLib.PRIORITY_DEFAULT, cancellable, done),
        result => session.send_finish(result));
    try {
        if (message.get_status() !== Soup.Status.OK)
            throw new Error(`artwork server answered ${message.get_status()}`);
        const bytes = await readLimited(stream, cancellable);
        if (bytes.get_size() === 0)
            throw new Error('artwork is empty');
        GLib.mkdir_with_parents(file.get_parent().get_path(), 0o700);
        await finishAsync(
            done => file.replace_contents_bytes_async(
                bytes, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, cancellable, done),
            result => file.replace_contents_finish(result));
    } finally {
        stream.close_async(GLib.PRIORITY_DEFAULT, null, null);
    }
}

async function listCachedArt(directory, cancellable) {
    const enumerator = await finishAsync(
        done => directory.enumerate_children_async(
            ART_LISTING_ATTRIBUTES, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
            GLib.PRIORITY_LOW, cancellable, done),
        result => directory.enumerate_children_finish(result));
    const entries = [];
    try {
        for (;;) {
            const batch = await finishAsync(
                done => enumerator.next_files_async(ART_LISTING_BATCH, GLib.PRIORITY_LOW, cancellable, done),
                result => enumerator.next_files_finish(result));
            if (batch.length === 0)
                return entries;
            for (const info of batch) {
                if (info.get_file_type() !== Gio.FileType.REGULAR)
                    continue;
                entries.push({
                    name: info.get_name(),
                    modifiedUs: info.get_attribute_uint64(MODIFIED_ATTRIBUTE) * 1_000_000 +
                        info.get_attribute_uint32(MODIFIED_USEC_ATTRIBUTE),
                });
            }
        }
    } finally {
        enumerator.close_async(GLib.PRIORITY_LOW, null, null);
    }
}

async function pruneCachedArt(newest, cancellable) {
    try {
        const directory = newest.get_parent();
        const older = (await listCachedArt(directory, cancellable))
            .filter(({ name }) => name !== newest.get_basename())
            .sort((left, right) => right.modifiedUs - left.modifiedUs);
        if (cancellable.is_cancelled())
            return;
        await Promise.allSettled(older.slice(MAX_CACHED_ART - 1).map(({ name }) => {
            const file = directory.get_child(name);
            return finishAsync(
                done => file.delete_async(GLib.PRIORITY_LOW, cancellable, done),
                result => file.delete_finish(result));
        }));
    } catch (error) {
        if (!cancellable.is_cancelled())
            console.debug(`Dynamic Island: could not prune artwork: ${error.message}`);
    }
}

function markArtUsed(file) {
    try {
        file.set_attribute_uint64(
            MODIFIED_ATTRIBUTE, Math.floor(GLib.get_real_time() / 1_000_000),
            Gio.FileQueryInfoFlags.NONE, null);
    } catch (error) {
        console.debug(`Dynamic Island: could not refresh cached artwork: ${error.message}`);
    }
}

function createArtCache(onCached, cancellable) {
    const directory = GLib.build_filenamev([GLib.get_user_cache_dir(), 'dynamic-island', 'art']);
    let session = null;
    let current = null;
    let activeDownloads = 0;

    const releaseSession = () => {
        session?.abort();
        session = null;
    };

    const cancel = () => {
        current?.cancellable.cancel();
        current = null;
        if (activeDownloads === 0)
            releaseSession();
    };

    const dispose = () => {
        cancel();
        releaseSession();
    };

    const load = async (request, file) => {
        activeDownloads++;
        try {
            session ??= new Soup.Session({ timeout: ART_TIMEOUT_SECONDS });
            await downloadArt(session, request.url, file, request.cancellable);
            if (request !== current || cancellable.is_cancelled())
                return;
            pruneCachedArt(file, cancellable);
            request.uri = file.get_uri();
            onCached();
        } catch (error) {
            if (request === current)
                console.debug(`Dynamic Island: could not cache artwork: ${error.message}`);
        } finally {
            activeDownloads--;
            if (activeDownloads === 0)
                releaseSession();
        }
    };

    const resolve = url => {
        if (current?.url === url)
            return current.uri;
        cancel();
        if (!REMOTE_ART.test(url))
            return url;
        const name = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, url, -1);
        const file = Gio.File.new_for_path(GLib.build_filenamev([directory, name]));
        const cached = GLib.file_test(file.get_path(), GLib.FileTest.IS_REGULAR);
        const request = {
            url,
            uri: cached ? file.get_uri() : url,
            cancellable: new Gio.Cancellable(),
        };
        current = request;
        if (cached)
            markArtUsed(file);
        else if (Soup !== null)
            load(request, file);
        return request.uri;
    };

    return { resolve, cancel, dispose };
}

function readPlayerProperties(properties, now) {
    const metadata = properties.Metadata ?? {};
    const trackId = textOr(metadata['mpris:trackid'], '');
    const title = textOr(metadata['xesam:title'], 'Unknown title');
    return {
        status: properties.PlaybackStatus,
        trackId,
        title,
        artist: artistText(metadata['xesam:artist']),
        artUrl: textOr(metadata['mpris:artUrl'], ''),
        lengthUs: lengthOf(metadata['mpris:length']),
        canNext: properties.CanGoNext === true,
        canPrev: properties.CanGoPrevious === true,
        canSeek: properties.CanSeek === true,
        rate: numberOr(properties.Rate, 1),
        positionUs: Math.max(0, numberOr(properties.Position, 0)),
        sampledAt: now,
    };
}

function currentPosition(track, now) {
    const elapsedUs = track.status === 'Playing'
        ? Math.max(0, now - track.sampledAt) * US_PER_MS * track.rate
        : 0;
    return track.positionUs + elapsedUs;
}

function toMedia(player, artUrl) {
    const { track } = player;
    return {
        id: `${player.busName}|${track.trackId}|${track.title}`,
        desktopId: player.desktopEntry ? `${player.desktopEntry}.desktop` : null,
        title: track.title,
        artist: track.artist,
        artUrl,
        playing: track.status === 'Playing',
        canNext: track.canNext,
        canPrev: track.canPrev,
        canSeek: track.canSeek,
        lengthUs: track.lengthUs,
        positionUs: track.positionUs,
        rate: track.rate,
        sampledAt: track.sampledAt,
    };
}

function watchPlayers({ emitMedia, now }) {
    const local = new Scope();
    const bus = Gio.DBus.session;
    const cancellable = new Gio.Cancellable();
    const players = new Map();
    let activitySequence = 0;

    const call = async (busName, path, interfaceName, method, parameters = null) => {
        const reply = await new Promise((resolve, reject) => {
            bus.call(
                busName, path, interfaceName, method, parameters, null,
                Gio.DBusCallFlags.NO_AUTO_START, CALL_TIMEOUT_MS, cancellable,
                (_connection, result) => {
                    try {
                        resolve(bus.call_finish(result));
                    } catch (error) {
                        reject(error);
                    }
                });
        });
        return reply.recursiveUnpack();
    };

    const getAll = async (busName, interfaceName) => {
        const [properties] = await call(
            busName, OBJECT_PATH, PROPERTIES_INTERFACE, 'GetAll',
            new GLib.Variant('(s)', [interfaceName]));
        return properties;
    };

    const reportFailure = (description, error) => {
        if (!cancellable.is_cancelled())
            console.warn(`Dynamic Island: ${description}: ${error.message}`);
    };

    const activePlayer = () => {
        const candidates = [...players.values()].filter(({ track }) =>
            track?.status === 'Playing' || track?.status === 'Paused');
        const playing = candidates.filter(({ track }) => track.status === 'Playing');
        const pool = playing.length > 0 ? playing : candidates;
        return pool.reduce((latest, player) =>
            latest === null || player.activity > latest.activity ? player : latest, null);
    };

    const publish = () => {
        if (cancellable.is_cancelled())
            return;
        const player = activePlayer();
        if (player === null)
            art.cancel();
        emitMedia(player === null ? null : toMedia(player, art.resolve(player.track.artUrl)));
    };
    const art = createArtCache(publish, cancellable);

    const refresh = async player => {
        const request = ++player.latestRequest;
        try {
            const properties = await getAll(player.busName, PLAYER_INTERFACE);
            if (request !== player.latestRequest || players.get(player.busName) !== player)
                return;
            const track = readPlayerProperties(properties, now());
            if (track.status !== player.track?.status)
                player.activity = ++activitySequence;
            player.track = track;
            publish();
        } catch (error) {
            reportFailure(`could not read ${player.busName}`, error);
        }
    };

    const readDesktopEntry = async player => {
        try {
            const { DesktopEntry } = await getAll(player.busName, ROOT_INTERFACE);
            player.desktopEntry = textOr(DesktopEntry, null);
            if (player.track && activePlayer() === player)
                publish();
        } catch (error) {
            reportFailure(`could not identify ${player.busName}`, error);
        }
    };

    const subscribe = (sender, interfaceName, member, path, argument, flags, handler) => {
        const id = bus.signal_subscribe(
            sender, interfaceName, member, path, argument, flags,
            (_connection, _sender, _path, _interface, _member, parameters) =>
                handler(parameters.recursiveUnpack()));
        return local.defer(() => bus.signal_unsubscribe(id));
    };

    const applySeek = (player, [positionUs]) => {
        if (!player.track)
            return;
        player.track = {
            ...player.track,
            positionUs: Math.max(0, numberOr(positionUs, 0)),
            sampledAt: now(),
        };
        publish();
    };

    const addPlayer = busName => {
        if (!isPlayerName(busName) || players.has(busName))
            return;
        const player = {
            busName,
            track: null,
            desktopEntry: null,
            activity: 0,
            latestRequest: 0,
            releases: [],
        };
        players.set(busName, player);
        player.releases.push(
            subscribe(
                busName, PROPERTIES_INTERFACE, 'PropertiesChanged', OBJECT_PATH,
                PLAYER_INTERFACE, Gio.DBusSignalFlags.NONE, parameters => {
                    if (touchesTrack(parameters))
                        refresh(player);
                }),
            subscribe(
                busName, PLAYER_INTERFACE, 'Seeked', OBJECT_PATH,
                null, Gio.DBusSignalFlags.NONE, parameters => applySeek(player, parameters)));
        refresh(player);
        readDesktopEntry(player);
    };

    const removePlayer = busName => {
        const player = players.get(busName);
        if (!player)
            return;
        players.delete(busName);
        player.releases.forEach(release => release());
        publish();
    };

    const discoverPlayers = async () => {
        try {
            const [names] = await call(
                'org.freedesktop.DBus', '/org/freedesktop/DBus',
                'org.freedesktop.DBus', 'ListNames');
            if (!cancellable.is_cancelled())
                names.forEach(addPlayer);
        } catch (error) {
            reportFailure('could not list media players', error);
        }
    };

    const command = async (player, interfaceName, method, parameters = null) => {
        try {
            await call(player.busName, OBJECT_PATH, interfaceName, method, parameters);
        } catch (error) {
            reportFailure(`${method} failed for ${player.busName}`, error);
        }
    };

    const moveTo = (player, positionUs, offsetUs) => {
        const { track } = player;
        if (positionUs !== null)
            player.track = { ...track, positionUs, sampledAt: now() };
        if (positionUs !== null && GLib.Variant.is_object_path(track.trackId)) {
            command(player, PLAYER_INTERFACE, 'SetPosition',
                new GLib.Variant('(ox)', [track.trackId, Math.round(positionUs)]));
            return;
        }
        command(player, PLAYER_INTERFACE, 'Seek', new GLib.Variant('(x)', [Math.round(offsetUs)]));
    };

    const raise = player => {
        const app = player.desktopEntry
            ? Shell.AppSystem.get_default().lookup_app(`${player.desktopEntry}.desktop`)
            : null;
        if (app)
            app.activate();
        else
            command(player, ROOT_INTERFACE, 'Raise');
    };

    const perform = ({ action, positionUs, offsetUs }) => {
        const player = activePlayer();
        if (player === null)
            return;
        switch (action) {
        case 'toggle':
            command(player, PLAYER_INTERFACE, 'PlayPause');
            break;
        case 'next':
            command(player, PLAYER_INTERFACE, 'Next');
            break;
        case 'previous':
            command(player, PLAYER_INTERFACE, 'Previous');
            break;
        case 'raise':
            raise(player);
            break;
        case 'seek':
            moveTo(player, positionUs, positionUs - currentPosition(player.track, now()));
            break;
        case 'skip':
            moveTo(player, positionUs, offsetUs);
            break;
        }
    };

    subscribe(
        'org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged',
        '/org/freedesktop/DBus', BUS_NAMESPACE, Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE,
        ([busName, , newOwner]) => {
            removePlayer(busName);
            if (newOwner !== '')
                addPlayer(busName);
        });
    local.defer(() => players.clear());
    local.defer(() => cancellable.cancel());
    local.defer(() => art.dispose());
    discoverPlayers();

    return { perform, dispose: () => local.dispose() };
}

export function attachMpris({ scope, settings, emitSignal, now }) {
    const local = new Scope();
    let watcher = null;
    let publishedMedia = false;

    const emitMedia = media => {
        if (media === null && !publishedMedia)
            return;
        publishedMedia = media !== null;
        emitSignal({ tag: 'media', media });
    };

    const close = () => {
        watcher?.dispose();
        watcher = null;
    };

    const sync = () => {
        if (settings.get_boolean(ENABLED_KEY)) {
            watcher ??= watchPlayers({ emitMedia, now });
            return;
        }
        close();
        emitMedia(null);
    };

    local.connect(settings, `changed::${ENABLED_KEY}`, sync);
    local.defer(close);
    sync();

    const detach = scope.defer(() => local.dispose());
    return { perform: command => watcher?.perform(command), detach };
}
