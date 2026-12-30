#!/usr/bin/env node

import { readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEST_SUMMARY = /(\d+)\/(\d+)\s+passed/;

function walk(dir, files) {
    let entries;
    try {
        entries = readdirSync(dir);
    }
    catch (_error) {
        return;
    }
    entries.sort();
    for (const entry of entries) {
        if (entry === '.git' || entry === 'node_modules')
            continue;
        const full = join(dir, entry);
        let stats;
        try {
            stats = statSync(full);
        }
        catch (_error) {
            continue;
        }
        if (stats.isDirectory())
            walk(full, files);
        else if (stats.isFile()) {
            const extension = extname(entry);
            if (extension === '.js' || extension === '.mjs')
                files.push(full);
        }
    }
}

function listFiles(dir, predicate) {
    let entries;
    try {
        entries = readdirSync(dir);
    }
    catch (_error) {
        return [];
    }
    const files = [];
    for (const entry of entries.sort()) {
        if (!predicate(entry))
            continue;
        const full = join(dir, entry);
        let stats;
        try {
            stats = statSync(full);
        }
        catch (_error) {
            continue;
        }
        if (stats.isFile())
            files.push(full);
    }
    return files;
}

function run(command, args) {
    const result = spawnSync(command, args, {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 120000,
    });
    return {
        ok: !result.error && result.status === 0,
        stdout: result.stdout || '',
        stderr: result.stderr || '',
        error: result.error,
        status: result.status,
    };
}

const failures = [];
const rows = [];

function record(label, result) {
    if (result.ok) {
        rows.push(`PASS  ${label}`);
        return;
    }
    rows.push(`FAIL  ${label}`);
    failures.push({ label, result });
}

function recordTest(label, result) {
    const match = `${result.stdout}\n${result.stderr}`.match(TEST_SUMMARY);
    const passedCount = match ? Number(match[1]) : 0;
    const totalCount = match ? Number(match[2]) : 0;
    const summary = match ? ` (${passedCount}/${totalCount} passed)` : ' (no test summary)';
    if (result.ok && passedCount > 0) {
        rows.push(`PASS  ${label}${summary}`);
        return;
    }
    const failure = { ...result };
    if (result.ok) {
        failure.stderr = `${result.stderr}${result.stderr && !result.stderr.endsWith('\n') ? '\n' : ''}parsed passed count is ${passedCount}`;
    }
    rows.push(`FAIL  ${label}${summary}`);
    failures.push({ label, result: failure });
}

const files = [];
walk(join(ROOT, 'extension'), files);
walk(join(ROOT, 'plasma', 'package', 'contents', 'code'), files);
walk(join(ROOT, 'scripts'), files);
files.sort();

record('sync plasma core', run(process.execPath, [join(ROOT, 'scripts', 'sync-plasma-core.mjs'), '--check']));

for (const file of files) {
    const rel = relative(ROOT, file);
    record(`syntax ${rel}`, run(process.execPath, ['--check', file]));
}

for (const file of listFiles(join(ROOT, 'scripts'), entry => entry.endsWith('.sh'))) {
    const rel = relative(ROOT, file);
    record(`bash -n ${rel}`, run('bash', ['-n', file]));
}

const testFiles = listFiles(join(ROOT, 'tests'), entry => entry.endsWith('.test.js'));

if (testFiles.length === 0) {
    recordTest('tests/*.test.js', {
        ok: false,
        stdout: '',
        stderr: 'tests/*.test.js not found\n',
        error: null,
        status: 1,
    });
}
else {
    for (const testFile of testFiles) {
        const rel = relative(ROOT, testFile);
        recordTest(`node ${rel}`, run(process.execPath, [testFile]));
        recordTest(`gjs -m ${rel}`, run('gjs', ['-m', testFile]));
    }
}

for (const row of rows)
    console.log(row);

for (const failure of failures) {
    console.log(`--- ${failure.label} ---`);
    if (failure.result.stdout)
        process.stdout.write(failure.result.stdout.endsWith('\n') ? failure.result.stdout : `${failure.result.stdout}\n`);
    if (failure.result.stderr)
        process.stderr.write(failure.result.stderr.endsWith('\n') ? failure.result.stderr : `${failure.result.stderr}\n`);
    if (failure.result.error)
        console.error(`${failure.result.error.message}`);
}

const passed = rows.length - failures.length;
console.log(`run-tests: ${failures.length === 0 ? 'PASS' : 'FAIL'} (${passed}/${rows.length} checks)`);

if (failures.length > 0)
    process.exit(1);
