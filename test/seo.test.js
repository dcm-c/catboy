// Keresőoptimalizálás (2026. december): regressziós tesztek a Google-rangsorolást rontó hibákra. Lásd docs/SEO.md.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

test('robots.txt: a megjelenítéshez kellő /data/ nincs letiltva, a rejtett oldalak sem (a noindex-et olvasható címen látja a robot)', () => {
    const robots = pub('robots.txt');
    assert.ok(!/^Disallow:\s*\/data\/?\s*$/m.test(robots), 'a vélemények/posztok/igék a /data/-ból töltődnek, a Googlebotnak látnia kell őket');
    assert.ok(!/^Disallow:\s*\/fovi/m.test(robots), 'tiltott címre a noindex nem látszik, az mégis indexbe kerülhet');
    assert.ok(/^Sitemap: https:\/\/femboy\.hu\/sitemap\.xml$/m.test(robots));
});

test('_headers: noindex a /data/*, a rejtett oldalak és a workers.dev másolat fejlécében', () => {
    const h = pub('_headers');
    const block = sel => { const m = h.match(new RegExp('^' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\n((?:[ \\t]+.*\\n?)+)', 'm')); assert.ok(m, sel + ': nincs szabály'); return m[1]; };
    for (const sel of ['/data/*', '/faxom', '/faxom.html', '/fovi', '/fovi.html', 'https://catboy.dcm-709.workers.dev/*', 'https://:version.catboy.dcm-709.workers.dev/*'])
        assert.match(block(sel), /X-Robots-Tag: noindex/, sel);
});

test('_headers: megfelel a Cloudflare korlátainak (legfeljebb 100 szabály, 2000 karakteres sorok, https-es abszolút cím)', () => {
    const h = pub('_headers').split('\n');
    const rules = h.filter(l => /^\S/.test(l) && !l.startsWith('#'));
    assert.ok(rules.length <= 100, 'szabályok: ' + rules.length);
    assert.ok(h.every(l => l.length <= 2000));
    for (const r of rules) assert.ok(r.startsWith('/') || /^https:\/\/[^:\s]*(:[a-z_0-9]+)?[^:\s]*\//.test(r), 'érvénytelen szabálysor: ' + r);
});

test('rejtett oldalak: noindex meta is van (faxom, fovi)', () => {
    for (const f of ['faxom.html', 'fovi.html']) assert.match(pub(f), /<meta name="robots" content="noindex, nofollow">/, f);
});

test('Worker: az /api/* JSON-válaszok noindexet kapnak, de a robot elérheti őket', async () => {
    const worker = (await import('../src/index.js')).default;
    const env = { ASSETS: { fetch: async () => new Response('nf', { status: 404 }) } };
    const r = await worker.fetch(new Request('https://femboy.hu/api/form/config'), env);
    assert.equal(r.headers.get('X-Robots-Tag'), 'noindex');
    const robots = pub('robots.txt');
    assert.ok(!/^Disallow: \/api\/(gallery|reddit)/m.test(robots));
});

test('főoldal: a H1 és a bevezető kimondja, mi az oldal (márkanév + kulcsszavak)', () => {
    const h = pub('index.html');
    const h1 = h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.match(h1, /Magyar Femboy Szakszervezet/);
    assert.match(h.match(/<p class="lead[^>]*>([\s\S]*?)<\/p>/)[1].replace(/\s+/g, ' '), /magyar femboy közösség/i);
});

test('strukturált adat: az Organization logója négyzetes képfájl (nem az 1200x630-as OG-kép)', () => {
    const h = pub('index.html');
    const logo = h.match(/"logo":\s*"https:\/\/femboy\.hu\/([^"]+)"/)[1];
    const png = fs.readFileSync(path.join(__dirname, '..', 'public', logo));
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    const w = png.readUInt32BE(16), hgt = png.readUInt32BE(20);
    assert.equal(w, hgt, 'négyzetes logó kell');
    assert.ok(w >= 112);
});

test('sitemap: a lastmod valós, mai vagy korábbi dátum (nem rögzített régi érték), nincs haszontalan changefreq/priority', () => {
    const sm = pub('sitemap.xml');
    const dates = [...sm.matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map(m => m[1]);
    assert.equal(dates.length, [...sm.matchAll(/<loc>/g)].length);
    const today = new Date().toISOString().slice(0, 10);
    for (const d of dates) { assert.match(d, /^\d{4}-\d{2}-\d{2}$/); assert.ok(d <= today, d + ' jövőbeli'); }
    assert.ok(!/<changefreq>|<priority>/.test(sm), 'a Google figyelmen kívül hagyja');
});
