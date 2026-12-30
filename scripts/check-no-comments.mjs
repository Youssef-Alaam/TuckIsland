#!/usr/bin/env node

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGETS = ['extension', 'plasma', 'windows', 'tests', 'scripts'];
const EXTENSIONS = new Set(['.js', '.mjs', '.qml', '.rs', '.css', '.xml', '.svg', '.sh']);

function lineAt(text, index) {
    let line = 1;
    for (let i = 0; i < index && i < text.length; i++) {
        if (text[i] === '\n')
            line++;
    }
    return line;
}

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
        if (entry === '.git' || entry === 'node_modules' || entry === 'target')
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
        else if (stats.isFile() && EXTENSIONS.has(extname(entry)))
            files.push(full);
    }
}

function scanJs(text, file, violations) {
    const state = { i: 0, line: 1 };
    const len = text.length;
    if (text.startsWith('#!')) {
        while (state.i < len && text[state.i] !== '\n')
            state.i++;
    }

    const advance = (count = 1) => {
        for (let k = 0; k < count && state.i < len; k++) {
            if (text[state.i] === '\n')
                state.line++;
            state.i++;
        }
    };

    const skipString = (quote) => {
        advance();
        while (state.i < len) {
            const ch = text[state.i];
            if (ch === '\\') {
                advance(2);
                continue;
            }
            advance();
            if (ch === quote)
                return;
        }
    };

    const skipRegex = () => {
        advance();
        let inClass = false;
        while (state.i < len) {
            const ch = text[state.i];
            if (ch === '\\') {
                advance(2);
                continue;
            }
            if (ch === '\n') {
                state.line++;
                state.i++;
                return;
            }
            advance();
            if (ch === '[')
                inClass = true;
            else if (ch === ']')
                inClass = false;
            else if (ch === '/' && !inClass) {
                while (state.i < len && /[a-zA-Z]/.test(text[state.i]))
                    advance();
                return;
            }
        }
    };

    const skipBlockComment = () => {
        advance(2);
        while (state.i < len) {
            if (text[state.i] === '*' && text[state.i + 1] === '/') {
                advance(2);
                return;
            }
            advance();
        }
    };

    const skipLineComment = () => {
        while (state.i < len && text[state.i] !== '\n')
            advance();
    };

    const regexKeywords = new Set([
        'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
        'case', 'do', 'else', 'yield', 'await', 'throw',
    ]);
    const blockKeywords = new Set(['else', 'do', 'try', 'finally', 'class', 'switch', 'catch']);
    const expressionKeywords = new Set([
        'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
        'case', 'yield', 'await', 'throw', 'true', 'false', 'null', 'undefined', 'this', 'super',
    ]);
    const identifierStart = /[A-Za-z_$]/;
    const identifierPart = /[A-Za-z0-9_$]/;

    const scanTemplate = () => {
        advance();
        while (state.i < len) {
            const ch = text[state.i];
            if (ch === '\\') {
                advance(2);
                continue;
            }
            if (ch === '`') {
                advance();
                return;
            }
            if (ch === '$' && text[state.i + 1] === '{') {
                advance(2);
                scanCode(true, true);
                continue;
            }
            advance();
        }
    };

    const scanCode = (stopAtTemplateBrace, startAsExpression = false) => {
        let depth = 0;
        let canRegex = true;
        let lastToken = startAsExpression ? '(' : null;
        const braceKinds = [];
        while (state.i < len) {
            const ch = text[state.i];
            if (ch === '\n' || ch === '\r') {
                advance();
                continue;
            }
            if (ch === ' ' || ch === '\t') {
                advance();
                continue;
            }
            if (ch === '/' && text[state.i + 1] === '/') {
                violations.push(`${file}:${state.line}: forbidden JS line comment`);
                skipLineComment();
                continue;
            }
            if (ch === '/' && text[state.i + 1] === '*') {
                violations.push(`${file}:${state.line}: forbidden JS block comment`);
                skipBlockComment();
                continue;
            }
            if (ch === '/' && canRegex) {
                skipRegex();
                canRegex = false;
                lastToken = 'value';
                continue;
            }
            if (ch === "'" || ch === '"') {
                skipString(ch);
                canRegex = false;
                lastToken = 'value';
                continue;
            }
            if (ch === '`') {
                scanTemplate();
                canRegex = false;
                lastToken = 'value';
                continue;
            }
            if (ch === '{') {
                const blockLike = lastToken === null
                    || lastToken === ')'
                    || lastToken === ';'
                    || lastToken === '=>'
                    || lastToken === '{block'
                    || lastToken === '}block'
                    || blockKeywords.has(lastToken)
                    || (identifierStart.test(lastToken[0]) && !expressionKeywords.has(lastToken));
                braceKinds.push(blockLike ? 'block' : 'expr');
                depth++;
                canRegex = true;
                advance();
                lastToken = blockLike ? '{block' : '{expr';
                continue;
            }
            if (ch === '}') {
                if (stopAtTemplateBrace && depth === 0) {
                    advance();
                    return;
                }
                if (depth > 0)
                    depth--;
                const kind = braceKinds.length > 0 ? braceKinds.pop() : 'block';
                canRegex = kind === 'block';
                advance();
                lastToken = kind === 'block' ? '}block' : '}expr';
                continue;
            }
            if (ch === ')' || ch === ']') {
                canRegex = false;
                advance();
                lastToken = ch;
                continue;
            }
            if (ch === '(' || ch === '[') {
                canRegex = true;
                advance();
                lastToken = ch;
                continue;
            }
            if (identifierStart.test(ch)) {
                let word = '';
                while (state.i < len && identifierPart.test(text[state.i])) {
                    word += text[state.i];
                    advance();
                }
                canRegex = regexKeywords.has(word);
                lastToken = word;
                continue;
            }
            if (ch >= '0' && ch <= '9') {
                while (state.i < len && /[0-9a-zA-Z_.]/.test(text[state.i]))
                    advance();
                canRegex = false;
                lastToken = 'value';
                continue;
            }
            if ((ch === '+' && text[state.i + 1] === '+') || (ch === '-' && text[state.i + 1] === '-')) {
                advance(2);
                canRegex = false;
                lastToken = 'value';
                continue;
            }
            if (ch === '.' && text[state.i + 1] === '.' && text[state.i + 2] === '.') {
                advance(3);
                canRegex = true;
                lastToken = '...';
                continue;
            }
            if (ch === '.') {
                canRegex = false;
                advance();
                lastToken = '.';
                continue;
            }
            canRegex = !(ch === '#' || ch === '?');
            if (ch === '?' && text[state.i + 1] === '?') {
                canRegex = true;
                advance(2);
                lastToken = '??';
                continue;
            }
            lastToken = ch;
            advance();
        }
    };

    scanCode(false);
}

function scanCss(text, file, violations) {
    let i = 0;
    let line = 1;
    const len = text.length;
    const advance = (count = 1) => {
        for (let k = 0; k < count && i < len; k++) {
            if (text[i] === '\n')
                line++;
            i++;
        }
    };
    const skipString = (quote) => {
        advance();
        while (i < len) {
            const ch = text[i];
            if (ch === '\\') {
                advance(2);
                continue;
            }
            advance();
            if (ch === quote)
                return;
        }
    };
    const skipUrl = () => {
        advance(4);
        let depth = 1;
        while (i < len) {
            const ch = text[i];
            if (ch === "'" || ch === '"') {
                skipString(ch);
                continue;
            }
            if (ch === '\\') {
                advance(2);
                continue;
            }
            if (ch === '(')
                depth++;
            else if (ch === ')') {
                depth--;
                if (depth === 0) {
                    advance();
                    return;
                }
            }
            advance();
        }
    };
    while (i < len) {
        const ch = text[i];
        if (ch === '\n') {
            line++;
            i++;
            continue;
        }
        if (ch === "'" || ch === '"') {
            skipString(ch);
            continue;
        }
        if (ch === '/' && text[i + 1] === '*') {
            violations.push(`${file}:${line}: forbidden CSS comment`);
            advance(2);
            while (i < len) {
                if (text[i] === '*' && text[i + 1] === '/') {
                    advance(2);
                    break;
                }
                advance();
            }
            continue;
        }
        const urlMatch = (ch === 'u' || ch === 'U') && (i === 0 || !/[A-Za-z0-9_-]/.test(text[i - 1]))
            && text.slice(i, i + 4).toLowerCase() === 'url(';
        if (urlMatch) {
            skipUrl();
            continue;
        }
        advance();
    }
}

function scanXml(text, file, violations) {
    let index = text.indexOf('<!--');
    while (index !== -1) {
        violations.push(`${file}:${lineAt(text, index)}: forbidden XML comment`);
        index = text.indexOf('<!--', index + 4);
    }
}

function scanSh(text, file, violations) {
    const len = text.length;
    let i = 0;
    let line = 1;
    if (text.startsWith('#!')) {
        while (i < len && text[i] !== '\n')
            i++;
    }
    let quote = null;
    let wordBoundary = true;
    while (i < len) {
        const ch = text[i];
        if (ch === '\n') {
            line++;
            wordBoundary = true;
            i++;
            continue;
        }
        if (quote === "'") {
            if (ch === "'")
                quote = null;
            i++;
            continue;
        }
        if (quote === '"') {
            if (ch === '\\') {
                if (text[i + 1] === '\n')
                    line++;
                i += 2;
                continue;
            }
            if (ch === '"')
                quote = null;
            i++;
            continue;
        }
        if (ch === '\\') {
            if (text[i + 1] === '\n')
                line++;
            i += 2;
            wordBoundary = false;
            continue;
        }
        if (ch === "'" || ch === '"') {
            quote = ch;
            wordBoundary = false;
            i++;
            continue;
        }
        if (ch === ' ' || ch === '\t' || ch === '\r') {
            wordBoundary = true;
            i++;
            continue;
        }
        if (ch === ';' || ch === '|' || ch === '&' || ch === '(' || ch === ')' || ch === '<' || ch === '>') {
            wordBoundary = true;
            i++;
            continue;
        }
        if (ch === '#') {
            const previous = i > 0 ? text[i - 1] : '';
            const previous2 = i > 1 ? text[i - 2] : '';
            const special = previous === '$' || (previous === '{' && previous2 === '$');
            if (special) {
                wordBoundary = false;
                i++;
                continue;
            }
            if (wordBoundary) {
                violations.push(`${file}:${line}: forbidden shell comment`);
                while (i < len && text[i] !== '\n')
                    i++;
                continue;
            }
            wordBoundary = false;
            i++;
            continue;
        }
        wordBoundary = false;
        i++;
    }
}

function scanRs(text, file, violations) {
    let i = 0;
    let line = 1;
    const len = text.length;
    const advance = (count = 1) => {
        for (let k = 0; k < count && i < len; k++) {
            if (text[i] === '\n')
                line++;
            i++;
        }
    };
    while (i < len) {
        const ch = text[i];
        if (ch === '\n') {
            line++;
            i++;
            continue;
        }
        if (ch === '/' && text[i + 1] === '/') {
            violations.push(`${file}:${line}: forbidden Rust line comment`);
            while (i < len && text[i] !== '\n')
                advance();
            continue;
        }
        if (ch === '/' && text[i + 1] === '*') {
            violations.push(`${file}:${line}: forbidden Rust block comment`);
            advance(2);
            let depth = 1;
            while (i < len && depth > 0) {
                if (text[i] === '/' && text[i + 1] === '*') {
                    depth++;
                    advance(2);
                } else if (text[i] === '*' && text[i + 1] === '/') {
                    depth--;
                    advance(2);
                } else {
                    advance();
                }
            }
            continue;
        }
        if (ch === '"') {
            advance();
            while (i < len) {
                if (text[i] === '\\') {
                    advance(2);
                    continue;
                }
                const cur = text[i];
                advance();
                if (cur === '"')
                    break;
            }
            continue;
        }
        if (ch === '\'') {
            if (text[i + 1] === '\\') {
                advance(2);
                while (i < len && text[i] !== '\'' && text[i] !== '\n')
                    advance();
                if (text[i] === '\'')
                    advance();
                continue;
            }
            if (text[i + 2] === '\'') {
                advance(3);
                continue;
            }
            advance();
            continue;
        }
        advance();
    }
}

const files = [];
for (const target of TARGETS)
    walk(join(ROOT, target), files);
files.sort();

const violations = [];
for (const file of files) {
    let text;
    try {
        text = readFileSync(file, 'utf8');
    }
    catch (_error) {
        continue;
    }
    const rel = relative(ROOT, file);
    const extension = extname(file);
    if (extension === '.js' || extension === '.mjs' || extension === '.qml')
        scanJs(text, rel, violations);
    else if (extension === '.rs')
        scanRs(text, rel, violations);
    else if (extension === '.css')
        scanCss(text, rel, violations);
    else if (extension === '.xml' || extension === '.svg')
        scanXml(text, rel, violations);
    else if (extension === '.sh')
        scanSh(text, rel, violations);
}

if (violations.length > 0) {
    for (const violation of violations)
        console.error(violation);
    console.error(`check-no-comments: FAIL (${violations.length} violations across ${files.length} files)`);
    process.exit(1);
}

console.log(`check-no-comments: PASS (${files.length} files)`);
