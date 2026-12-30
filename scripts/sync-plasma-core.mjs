#!/usr/bin/env node

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CORE_SRC = join(ROOT, 'extension', 'core');
const ICON_SRC = join(ROOT, 'extension', 'icons');
const CODE_DEST = join(ROOT, 'plasma', 'package', 'contents', 'code');
const ICON_DEST = join(ROOT, 'plasma', 'package', 'contents', 'icons');
const CHECK = process.argv.includes('--check');
const HANDWRITTEN_CODE = new Set(['tuckCanvas.mjs', 'plasmaHelpers.mjs']);

function transformCoreModule(source) {
    return source.replace(/(from\s+['"]\.\/[A-Za-z0-9_-]+)\.js(['"])/g, '$1.mjs$2');
}

function syncDirectory(expectedFiles, destDir, preserveSet) {
    mkdirSync(destDir, { recursive: true });
    const drift = [];
    const existing = readdirSync(destDir).sort();

    for (const name of existing) {
        if (preserveSet.has(name))
            continue;
        if (!expectedFiles.has(name)) {
            if (CHECK)
                drift.push(`extra file: ${join(destDir, name)}`);
            else
                rmSync(join(destDir, name));
        }
    }

    for (const [name, content] of expectedFiles.entries()) {
        const target = join(destDir, name);
        let current = null;
        try {
            current = readFileSync(target, 'utf8');
        } catch (_error) {
            current = null;
        }
        if (current !== content) {
            if (CHECK)
                drift.push(`out of sync: ${target}`);
            else
                writeFileSync(target, content, 'utf8');
        }
    }
    return drift;
}

const coreFiles = new Map();
for (const entry of readdirSync(CORE_SRC).sort()) {
    if (!entry.endsWith('.js'))
        continue;
    const content = transformCoreModule(readFileSync(join(CORE_SRC, entry), 'utf8'));
    coreFiles.set(entry.replace(/\.js$/, '.mjs'), content);
}

const iconFiles = new Map();
for (const entry of readdirSync(ICON_SRC).sort()) {
    if (!entry.endsWith('.svg'))
        continue;
    iconFiles.set(entry, readFileSync(join(ICON_SRC, entry), 'utf8'));
}

const drift = [
    ...syncDirectory(coreFiles, CODE_DEST, HANDWRITTEN_CODE),
    ...syncDirectory(iconFiles, ICON_DEST, new Set()),
];

if (CHECK) {
    if (drift.length > 0) {
        for (const item of drift)
            console.error(item);
        console.error(`sync-plasma-core: FAIL (${drift.length} mismatches)`);
        process.exit(1);
    }
    console.log(`sync-plasma-core: PASS (${coreFiles.size} core modules, ${iconFiles.size} icons)`);
} else {
    console.log(`sync-plasma-core: synced ${coreFiles.size} core modules and ${iconFiles.size} icons`);
}
