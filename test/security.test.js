// Biztonsági regressziós tesztek (a 2026-12-es biztonsági audit megállapításai): API-fejlécek, információszivárgás,
// beküldött adatok szűrése, hitelesítés, tartalombiztonsági irányelv (CSP) és az azt lehetővé tévő kódszerkezet.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pub = path.join(root, 'public');
const read = (f) => fs.readFileSync(path.join(pub, f), 'utf8');
let worker;
test.before(async () => { worker = (await import('../src/index.js')).default; });

const kv = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), put: async (k, v) => { m.set(k, v); } }; };
const mk = (o) => Object.assign({ ASSETS: { fetch: async (r) => (new URL(r.url).pathname.startsWith('/data/') ? new Response('[]') : new Response('asset')) }, REDDIT_CACHE: kv(), DEVVIT_SECRET: 'titok-titok-titok-titok-1', STATS_TOKEN: 'stat-token-123456' }, o || {});
const call = (p, init, env) => worker.fetch(new Request('https://femboy.hu' + p, init), env || mk());

test('minden /api/* válasz kap védőfejléceket (nosniff, üres CSP, nincs keretezés), a statikus fájlok válasza változatlan', async () => {
    for (const p of ['/api/reddit', '/api/reddit/featured', '/api/form/config', '/api/stats/health', '/api/nincs-ilyen']) {
        const r = await call(p);
        assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff', p);
        assert.match(r.headers.get('Content-Security-Policy'), /default-src 'none'.*frame-ancestors 'none'/, p);
        assert.equal(r.headers.get('X-Frame-Options'), 'DENY', p);
        assert.equal(r.headers.get('Referrer-Policy'), 'no-referrer', p);
    }
    const asset = await call('/index.html');
    assert.equal(asset.headers.get('Content-Security-Policy'), null, 'a statikus fájlok fejlécét a _headers adja');
    assert.equal(await asset.text(), 'asset');
    // a hibaválaszok és a nem GET kérések is megkapják
    const bad = await call('/api/reddit/ingest', { method: 'POST', body: '{}' });
    assert.equal(bad.status, 401);
    assert.equal(bad.headers.get('X-Content-Type-Options'), 'nosniff');
});

test('a belső hibaüzenet sehol nem kerül a válaszba (statisztika-háttér, állapotjelző)', async () => {
    const secret = 'BELSO-RESZLET-do-id-12345 /var/lib/x';
    const env = mk({ STATS: { idFromName: () => 'g', get: () => ({ fetch: async () => { throw new Error(secret); } }) } });
    for (const [p, init] of [['/api/stats/test'], ['/api/stats/health'], ['/api/stats/usage', { headers: { Authorization: 'Bearer stat-token-123456' } }]]) {
        const r = await call(p, init, env);
        assert.ok(!(await r.text()).includes('BELSO-RESZLET'), p + ' kiszivárogtatta a belső hibát');
    }
});

test('a statisztika-token ellenőrzése: rossz, rövid, hosszú és üres tokent is elutasít; a query-ben megadott tokent nem fogadja el', async () => {
    const ok = { STATS: { idFromName: () => 'g', get: () => ({ fetch: async () => new Response('{"ok":true}') }) } };
    const env = mk(ok);
    assert.equal((await call('/api/stats/usage', { headers: { Authorization: 'Bearer stat-token-123456' } }, env)).status, 200);
    for (const h of ['Bearer nope', 'Bearer stat-token-1234567', 'Bearer ', 'stat-token-123456', 'bearer stat-token-123456', '']) {
        assert.equal((await call('/api/stats/usage', { headers: h ? { Authorization: h } : {} }, env)).status, 401, JSON.stringify(h));
    }
    assert.equal((await call('/api/stats/usage?token=stat-token-123456', {}, env)).status, 401);
    // nincs beállított token: nem lehet "üres tokennel" belépni
    const none = mk(Object.assign({ STATS_TOKEN: '' }, ok));
    assert.notEqual((await call('/api/stats/usage', { headers: { Authorization: 'Bearer ' } }, none)).status, 200);
});

test('a Devvit-beküldés hitelesítése: titok nélkül, rossz vagy üres titokkal nem lehet írni', async () => {
    const post = (headers, env) => call('/api/reddit/ingest', { method: 'POST', headers, body: JSON.stringify({ posts: [] }) }, env);
    assert.equal((await post({})).status, 401);
    assert.equal((await post({ Authorization: 'Bearer rossz' })).status, 401);
    assert.equal((await post({ Authorization: 'titok-titok-titok-titok-1' })).status, 401);
    assert.notEqual((await post({ Authorization: 'Bearer ' }, mk({ DEVVIT_SECRET: '' }))).status, 200);
    assert.notEqual((await post({ Authorization: 'Bearer undefined' }, mk({ DEVVIT_SECRET: undefined }))).status, 200);
    assert.equal((await post({ Authorization: 'Bearer titok-titok-titok-titok-1' })).status, 200);
});

test('a beküldött bejegyzésekből a veszélyes képcímek, hivatkozások és szerzőnevek kiszűrődnek', async () => {
    const H = { Authorization: 'Bearer titok-titok-titok-titok-1' };
    const env = mk();
    const good = { thumb: 'https://i.redd.it/ok.jpg', full: 'https://i.redd.it/ok.jpg' };
    const post = (id, extra) => Object.assign({ id, title: 'Cím', author: 'cica', permalink: '/r/x/comments/' + id, created: 1700000000, over_18: false, images: [good] }, extra);
    const evil = [
        ['i.redd.it.evil.com', { images: [{ thumb: 'https://i.redd.it.evil.com/x.jpg', full: 'https://i.redd.it.evil.com/x.jpg' }] }],
        ['felhasználónév-trükk', { images: [{ thumb: 'https://i.redd.it@evil.com/x.jpg', full: 'https://i.redd.it@evil.com/x.jpg' }] }],
        ['javascript:', { images: [{ thumb: 'javascript:alert(1)', full: 'javascript:alert(1)' }] }],
        ['http', { images: [{ thumb: 'http://i.redd.it/x.jpg', full: 'http://i.redd.it/x.jpg' }] }],
        ['data:', { images: [{ thumb: 'data:image/svg+xml;base64,AAAA', full: 'data:image/svg+xml;base64,AAAA' }] }],
    ];
    for (const [name, extra] of evil) {
        const res = await call('/api/reddit/ingest', { method: 'POST', headers: H, body: JSON.stringify({ posts: [post('abc123', extra)] }) }, env);
        const body = await res.json();
        assert.equal(body.upserted || 0, 0, name + ': veszélyes képcím átment');
    }
    const r = await call('/api/reddit/ingest', { method: 'POST', headers: H, body: JSON.stringify({ posts: [
        post('abd001', { author: '/u/<script>alert(1)</script>' }),
        post('abd002', { permalink: 'https://reddit.com.evil.com/x' }),
        post('abd003', { permalink: 'javascript:alert(1)' }),
        post('abd004', { author: 'u/Cuki_Cica-9' }),
    ] }) }, env);
    assert.equal(r.status, 200);
    const list = await (await call('/api/reddit', {}, env)).json();
    const byId = Object.fromEntries(list.filter((p) => /^abd/.test(p.id)).map((p) => [p.id, p]));
    assert.ok(byId.abd001 && byId.abd004, 'az érvényes bejegyzések bekerültek');
    assert.equal(byId.abd001.author, 'Ismeretlen', 'a HTML-töredék szerzőnév nem maradhat');
    for (const p of Object.values(byId)) assert.ok(/^https:\/\/(www\.)?reddit\.com\//.test(p.url), 'idegen vagy veszélyes bejegyzés-hivatkozás: ' + p.url);
    assert.equal(byId.abd004.author, 'Cuki_Cica-9');
});

// ---------------------------------------------------------------------------------------------------------------------
// Tartalombiztonsági irányelv (CSP) és az ahhoz szükséges kódszerkezet
// ---------------------------------------------------------------------------------------------------------------------

function parseHeaders(text) {
    const blocks = []; let cur = null;
    for (const line of text.split('\n')) {
        if (!line.trim() || line.startsWith('#')) continue;
        if (!/^\s/.test(line)) { cur = { pat: line.trim(), h: [] }; blocks.push(cur); } else cur.h.push(line.trim());
    }
    return blocks;
}
const headersFor = (blocks, p) => {
    const out = {};
    for (const b of blocks) {
        const re = new RegExp('^' + b.pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
        if (!re.test(p)) continue;
        for (const h of b.h) {
            if (h.startsWith('!')) delete out[h.slice(1).trim().toLowerCase()];
            else { const i = h.indexOf(':'); out[h.slice(0, i).toLowerCase()] = h.slice(i + 1).trim(); }
        }
    }
    return out;
};
const directive = (csp, name) => ((csp.split(';').map((x) => x.trim()).find((x) => x.startsWith(name + ' ')) || '').slice(name.length)).trim();

test('a public/_headers szigorú CSP-t és védőfejléceket ad minden oldalnak', () => {
    const blocks = parseHeaders(read('_headers'));
    const h = headersFor(blocks, '/index');
    assert.equal(h['x-content-type-options'], 'nosniff');
    assert.equal(h['x-frame-options'], 'DENY');
    assert.match(h['strict-transport-security'], /max-age=\d{7,}/);
    assert.equal(h['cross-origin-opener-policy'], 'same-origin');
    const csp = h['content-security-policy'];
    assert.ok(csp, 'nincs CSP');
    assert.ok(!/script-src[^;]*'unsafe-inline'/.test(csp) && !/script-src[^;]*'unsafe-eval'/.test(csp), 'a script-src nem lehet laza');
    assert.match(directive(csp, 'default-src'), /^'self'$/);
    assert.ok(!/jsdelivr|cdnjs|bunny|googleapis|gstatic/.test(csp), 'a főirányelvben nincs külső CDN: a könyvtárak saját tárolásúak');
    for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) assert.ok(csp.includes(d), 'hiányzik: ' + d);
    // a Turnstile (űrlapok) és a Discord-widget működéséhez
    assert.ok(directive(csp, 'script-src').includes('https://challenges.cloudflare.com'));
    assert.ok(directive(csp, 'frame-src').includes('https://challenges.cloudflare.com') && directive(csp, 'frame-src').includes('https://discord.com'));
    // csak a főváros-oldal (futás közben fordított Tailwind) kap lazább irányelvet, az is csak a szükséges forrásokkal
    const fovi = headersFor(blocks, '/fovi')['content-security-policy'];
    assert.ok(fovi && fovi.includes('cdn.tailwindcss.com') && /frame-ancestors 'none'/.test(fovi));
    assert.equal(headersFor(blocks, '/fovi.html')['content-security-policy'], fovi);
    assert.ok(!directive(fovi, 'script-src').includes("'unsafe-inline'"));
    assert.ok(!/tailwindcss/.test(headersFor(blocks, '/gallery')['content-security-policy']));
});

test('a CSP-t lehetővé tevő kódszerkezet: nincs beágyazott script és beágyazott eseménykezelő sehol', () => {
    for (const f of fs.readdirSync(pub).filter((x) => x.endsWith('.html'))) {
        const html = read(f);
        for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
            const attrs = m[1];
            if (/type="application\/ld\+json"/.test(attrs)) continue;   // adatblokk, nem fut le
            assert.ok(/\bsrc=/.test(attrs) && !m[2].trim(), f + ': beágyazott script van (a CSP tiltja): ' + m[0].slice(0, 80));
        }
        assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), f + ': beágyazott eseménykezelő (onclick stb.) van');
        assert.ok(!/href\s*=\s*["']\s*javascript:/i.test(html), f + ': javascript: hivatkozás');
    }
    for (const f of fs.readdirSync(pub).filter((x) => x.endsWith('.js') && !x.startsWith('eletut-'))) {
        const js = read(f);
        assert.ok(!/\bon(click|load|error|mouseover|submit)\s*=\s*\\?["']/.test(js.replace(/\/\/.*$/gm, '')), f + ': az innerHTML-ben beágyazott eseménykezelő van');
        assert.ok(!/\beval\s*\(|new Function\s*\(/.test(js), f + ': eval vagy new Function');
    }
});

test('külső szkriptek és stíluslapok: csak engedélyezett gazdagépről, rögzített verzióval; a target="_blank" linkek rel-lel', () => {
    // a könyvtárak saját tárolásúak (/vendor/); külső csak a Turnstile, és a főváros-oldal (Tailwind CDN + Google Fonts)
    const allowed = /^https:\/\/(fonts\.googleapis\.com\/|challenges\.cloudflare\.com\/|cdn\.tailwindcss\.com)/;
    for (const f of fs.readdirSync(pub).filter((x) => x.endsWith('.html'))) {
        const html = read(f);
        for (const m of html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="(https?:\/\/[^"]+)"/g)) {
            if (/rel="(?:preconnect|dns-prefetch|canonical|alternate|me)"/.test(m[0])) continue;
            assert.ok(allowed.test(m[1]), f + ': nem engedélyezett vagy nem rögzített verziójú külső erőforrás: ' + m[1]);
            assert.ok(!/@latest|\/latest\//.test(m[1]), f + ': "latest" verzió: ' + m[1]);
        }
        for (const m of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) assert.match(m[0], /rel="[^"]*noopener/, f + ': ' + m[0].slice(0, 80));
    }
});

test('forráskód: nincs titok a repóban (webhook-URL, privát kulcs, token)', () => {
    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (['node_modules', '.git', '.wrangler'].includes(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|mjs|ts|json|jsonc|html|md|toml|yml|yaml|txt)$/.test(e.name) && fs.statSync(p).size < 3e6) files.push(p); } };
    walk(root);
    const re = /(discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY|xox[baprs]-[0-9A-Za-z-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16})/;
    for (const f of files) {
        if (/test[\\/]security\.test\.js$/.test(f)) continue;
        assert.ok(!re.test(fs.readFileSync(f, 'utf8')), 'titokra emlékeztető minta: ' + path.relative(root, f));
    }
    const ign = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
    assert.match(ign, /\.dev\.vars/, 'a .dev.vars nincs a .gitignore-ban');
});

test('a /api/* kéréseket (böngészős navigációt is) a Worker kapja, nem a statikus 404-oldal', () => {
    const cfg = fs.readFileSync(path.join(__dirname, '..', 'wrangler.jsonc'), 'utf8');
    assert.match(cfg, /"run_worker_first"\s*:\s*\[[^\]]*"\/api\/\*"/);
});
