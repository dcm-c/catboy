// „Nem vagyok robot” (Turnstile) a teszt-beküldésen (/api/submit) és a közösségi összesítő megtekintésén (/api/stats/test).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../src/stats.js');
const pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

function verifyMock(opt) {
    const orig = globalThis.fetch, calls = [];
    globalThis.fetch = async (url, init) => {
        const u = String(url);
        if (!u.startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) throw new Error('váratlan hívás: ' + u);
        const p = new URLSearchParams(String(init.body));
        calls.push(Object.fromEntries(p));
        if (opt.network) throw new TypeError('hálózati hiba');
        const ok = p.get('response') === 'jo-token-1234567890';
        return new Response(JSON.stringify({ success: ok, hostname: opt.hostname === undefined ? 'femboy.hu' : opt.hostname, action: opt.action }), { status: 200 });
    };
    return { calls, restore: () => { globalThis.fetch = orig; } };
}
const doCalls = [];
const env = (over) => Object.assign({
    STATS: { idFromName: () => 'g', get: () => ({ fetch: (r) => { doCalls.push(new URL(r.url).pathname); return new Response('{"ready":false}', { headers: { 'Cache-Control': 'public, max-age=300' } }); } }) },
    TURNSTILE_SECRET: 'titok', TURNSTILE_SITEKEY: 'kulcs',
}, over || {});
const req = (p, method, token, body) => new Request('https://femboy.hu' + p, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: Object.assign({ Origin: 'https://femboy.hu', 'CF-Connecting-IP': '203.0.113.9' }, token ? { 'X-Captcha-Token': token } : {}),
});
const h = (r, e) => S.handleStats(r, e, new URL(r.url));

test('közösségi összesítő: token nélkül 403, hibás tokennel 403, jó tokennel 200 és nincs gyorsítótárazás', async () => {
    const m = verifyMock({ action: 'stats-view' });
    try {
        doCalls.length = 0;
        const e = env();
        let r = await h(req('/api/stats/test', 'GET'), e);
        assert.equal(r.status, 403); assert.equal((await r.json()).code, 'captcha');
        r = await h(req('/api/stats/test', 'GET', 'rossz-token-123456'), e);
        assert.equal(r.status, 403);
        assert.deepEqual(doCalls, [], 'a Durable Objectig nem jut el');
        r = await h(req('/api/stats/test', 'GET', 'jo-token-1234567890'), e);
        assert.equal(r.status, 200);
        assert.equal(r.headers.get('Cache-Control'), 'private, no-store');
        assert.deepEqual(doCalls, ['/api/stats/test']);
        assert.equal(m.calls[m.calls.length - 1].secret, 'titok');
        assert.equal(m.calls[m.calls.length - 1].remoteip, '203.0.113.9');
    } finally { m.restore(); }
});

test('teszt-beküldés: token nélkül nem jut a Durable Objectig; jó tokennel igen; az olcsó ellenőrzések (eredet, méret) előbb futnak', async () => {
    const m = verifyMock({ action: 'stats-submit' });
    try {
        doCalls.length = 0; m.calls.length = 0;
        const e = env();
        assert.equal((await h(req('/api/submit', 'POST', '', { v: 1 }), e)).status, 403);
        assert.equal((await h(req('/api/submit', 'POST', 'rossz-token-123456', { v: 1 }), e)).status, 403);
        assert.deepEqual(doCalls, []);
        assert.equal((await h(req('/api/submit', 'POST', 'jo-token-1234567890', { v: 1 }), e)).status, 200);
        assert.deepEqual(doCalls, ['/api/submit']);
        // idegen eredet: a captcha-ellenőrzés (Cloudflare-hívás) sem fut le
        m.calls.length = 0;
        const evil = new Request('https://femboy.hu/api/submit', { method: 'POST', body: '{}', headers: { Origin: 'https://evil.example', 'X-Captcha-Token': 'jo-token-1234567890' } });
        assert.equal((await h(evil, e)).status, 403);
        assert.equal(m.calls.length, 0);
    } finally { m.restore(); }
});

test('a token ehhez az oldalhoz és művelethez kötött (más űrlap / más hoszt tokenje nem jó)', async () => {
    let m = verifyMock({ action: 'unban' });          // az unban-űrlap tokenje
    try {
        assert.equal((await h(req('/api/stats/test', 'GET', 'jo-token-1234567890'), env())).status, 403);
        assert.equal((await h(req('/api/submit', 'POST', 'jo-token-1234567890', {}), env())).status, 403);
    } finally { m.restore(); }
    m = verifyMock({ action: 'stats-view', hostname: 'evil.example' });
    try { assert.equal((await h(req('/api/stats/test', 'GET', 'jo-token-1234567890'), env())).status, 403); } finally { m.restore(); }
    m = verifyMock({ action: 'stats-view' });         // a beküldés tokenje az összesítőhöz sem jó, és fordítva
    try { assert.equal((await h(req('/api/submit', 'POST', 'jo-token-1234567890', {}), env())).status, 403); } finally { m.restore(); }
});

test('ha a Cloudflare nem érhető el, a kérés elutasítva (zárt hibakezelés, 503)', async () => {
    const m = verifyMock({ network: true });
    try {
        doCalls.length = 0;
        const r = await h(req('/api/stats/test', 'GET', 'jo-token-1234567890'), env());
        assert.equal(r.status, 503); assert.equal((await r.json()).code, 'captcha_unreachable');
        assert.deepEqual(doCalls, []);
    } finally { m.restore(); }
});

test('beállított Turnstile nélkül nincs captcha-védelem (a kliens sem kér tokent): a helyi fejlesztés és a beállítatlan telepítés működik', async () => {
    const m = verifyMock({});
    try {
        const e = env({ TURNSTILE_SECRET: undefined });
        assert.equal((await h(req('/api/stats/test', 'GET'), e)).status, 200);
        assert.equal((await h(req('/api/submit', 'POST', '', {}), e)).status, 200);
        assert.equal(m.calls.length, 0);
        assert.equal((await h(req('/api/stats/test', 'GET'), e)).headers.get('Cache-Control'), 'public, max-age=300', 'védelem nélkül marad a gyorsítótár');
    } finally { m.restore(); }
});

test('a névtelen használati jelzés (/api/an) és az állapotjelzés nem kér captchát', async () => {
    const m = verifyMock({});
    try {
        assert.equal((await h(req('/api/an', 'POST', '', { a: 1 }), env())).status, 200);
        assert.equal((await h(req('/api/stats/health', 'GET'), env())).status, 200);
        assert.equal(m.calls.length, 0);
    } finally { m.restore(); }
});

test('kliens: a captcha.js be van kötve az Értékteszt és a Statisztika oldalra, és a végpontok hívásai viszik a tokent', () => {
    for (const [html, js] of [['stats.html', 'stats.js'], ['ertektest.html', 'ertektest-stats.js']]) {
        const t = pub(html);
        assert.ok(t.indexOf('<script src="captcha.js"></script>') > 0, html + ': captcha.js');
        assert.ok(t.indexOf('captcha.js') < t.indexOf(js), html + ': a captcha.js a ' + js + ' előtt');
    }
    const st = pub('stats.js'), et = pub('ertektest-stats.js');
    assert.match(st, /solve\(community, 'stats-view'/);
    assert.match(st, /'X-Captcha-Token'/);
    assert.match(et, /mount\(capSlot, 'stats-submit'/);
    assert.match(et, /solve\(out, 'stats-view'/);
    assert.match(et, /headers\['X-Captcha-Token'\]/);
    // a művelet-nevek egyeznek a szerverrel
    assert.deepEqual(Object.values(S.CAPTCHA.actions).sort(), ['stats-submit', 'stats-view']);
    assert.equal(S.CAPTCHA.header, 'X-Captcha-Token');
    assert.match(pub('captcha.js'), /var HEADER = 'X-Captcha-Token'/);
});

test('kliens: a Turnstile-widget az Értékteszt beküldésénél csak a hozzájárulás bejelölése után töltődik be', () => {
    const et = pub('ertektest-stats.js');
    const i = et.indexOf("cb.addEventListener('change'");
    assert.ok(i > 0);
    assert.ok(et.indexOf("MFSZCaptcha.mount(capSlot", i) > i && et.indexOf("MFSZCaptcha.mount(capSlot", i) < et.indexOf("go.addEventListener('click'", i));
    assert.doesNotMatch(et.slice(0, i), /MFSZCaptcha\.mount/);
});

test('a CSP engedi a Turnstile-t (script + keret) az oldalakon', () => {
    const hdr = pub('_headers');
    const main = hdr.split('\n').find(l => /Content-Security-Policy:/.test(l) && /script-src 'self' https:\/\/challenges\.cloudflare\.com/.test(l));
    assert.ok(main, 'script-src challenges.cloudflare.com');
    assert.match(main, /frame-src[^;]*https:\/\/challenges\.cloudflare\.com/);
});
