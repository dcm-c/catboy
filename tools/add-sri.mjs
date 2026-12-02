#!/usr/bin/env node
// Erőforrás-integritás (SRI) hozzáadása a külső CDN-szkriptekhez és -stíluslapokhoz.
//
//   node tools/add-sri.mjs            # kiírja, mit változtatna
//   node tools/add-sri.mjs --write    # beírja az integrity és crossorigin attribútumokat a public/*.html fájlokba
//
// Hálózat kell hozzá (a CDN-ről letölti a fájlokat, és sha384 lenyomatot számol). Ellenőrizd a változásokat (git diff), és próbáld ki az oldalt:
// rossz lenyomat esetén a böngésző nem tölti be az erőforrást. A CDN-fájlok verziója a URL-ben rögzített, ezért a lenyomat stabil.
// A cdn.tailwindcss.com (fovi.html) dinamikus, nem lehet rá SRI-t adni.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = new URL('../public/', import.meta.url).pathname;
const write = process.argv.includes('--write');
const cache = new Map();
async function sri(url) {
    if (!cache.has(url)) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(url + ' -> HTTP ' + res.status);
        cache.set(url, 'sha384-' + crypto.createHash('sha384').update(Buffer.from(await res.arrayBuffer())).digest('base64'));
    }
    return cache.get(url);
}
const TAG = /<(script|link)\b([^>]*?)\b(src|href)="(https:\/\/(?:cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)\/[^"]+)"([^>]*)>/g;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
    const p = path.join(dir, f);
    let html = fs.readFileSync(p, 'utf8');
    const found = [...html.matchAll(TAG)];
    for (const m of found) {
        if (/\bintegrity=/.test(m[0])) continue;
        if (m[1] === 'link' && !/rel="stylesheet"/.test(m[0])) continue;
        const hash = await sri(m[4]);
        const tag = m[0].replace(/\s*\/?>$/, '') + ` integrity="${hash}" crossorigin="anonymous"` + (m[0].endsWith('/>') ? ' />' : '>');
        console.log((write ? 'ÍR  ' : 'LENNE') + ' ' + f + ' ' + m[4] + '  ' + hash.slice(0, 22) + '…');
        if (write) html = html.replace(m[0], tag);
    }
    if (write) fs.writeFileSync(p, html);
}
