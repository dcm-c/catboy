// A saját űrlapfogadó (src/forms.js): kapcsolatfelvétel és unban-kérelem Discord-webhookra, Turnstile-captchával.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const HOOK = 'https://discord.com/api/webhooks/123456789012345678/abcDEF_ghi-JKL';
const READ = () => new Date(Date.now() - 60000).toISOString();
let worker, forms;
test.before(async () => {
    worker = (await import('../src/index.js')).default;
    forms = await import('../src/forms.js');
});

// Hálózat-utánzat: Turnstile és Discord. A hívásokat naplózza.
let curKind = '';   // a Turnstile-mock ezt adja vissza „action”-ként (valódi kulccsal a Cloudflare a widget data-action értékét adja)
function net(opt) {
    opt = opt || {};
    const calls = [];
    const orig = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        const u = String(url);
        calls.push({ url: u, init });
        if (u.startsWith('https://challenges.cloudflare.com/')) {
            if (opt.turnstileDown) throw new Error('hálózati hiba');
            const ok = new URLSearchParams(init.body).get('response') === 'jo-token-1234567890';
            return new Response(JSON.stringify({ success: ok, 'error-codes': ok ? [] : ['invalid-input-response'], hostname: opt.hostname === undefined ? 'femboy.hu' : opt.hostname, action: opt.action === undefined ? curKind : opt.action }), { status: 200 });
        }
        if (u.startsWith('https://discord.com/')) return opt.discordJson ? new Response(JSON.stringify(opt.discordJson), { status: 200, headers: { 'Content-Type': 'application/json' } }) : new Response(null, { status: opt.discordStatus || 204 });
        throw new Error('váratlan hívás: ' + u);
    };
    return { calls, restore: () => { globalThis.fetch = orig; } };
}

function kvMock() {
    const m = new Map();
    return { m, get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
}
const env = (over) => Object.assign({
    ASSETS: { fetch: async () => new Response('nf', { status: 404 }) },
    DISCORD_WEBHOOK_CONTACT: HOOK, DISCORD_WEBHOOK_UNBAN: HOOK.replace('123456789012345678', '223456789012345678'),
    TURNSTILE_SECRET: 'titok', TURNSTILE_SITEKEY: 'kulcs',
}, over || {});

const contact = (over) => Object.assign({ name: 'Cuki Cica', email: 'cica@pelda.hu', message: 'Szia, ez egy elég hosszú üzenet.', privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: 9000 }, over || {});
const unban = (over) => Object.assign({ platform: 'discord', username: 'catboy#1234', short_reason: 'Spam', appeal_essay: 'Megbántam, és többet nem teszem. Ígérem!', pledge1: true, pledge2: true, privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: 9000 }, over || {});

async function post(kind, body, e, headers) {
    curKind = kind;
    const req = new Request('https://femboy.hu/api/form/' + kind, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7' }, headers || {}), body: JSON.stringify(body) });
    const res = await worker.fetch(req, e || env());
    return { status: res.status, body: await res.json(), headers: res.headers };
}

test('a config csak akkor "kész", ha a captcha és a webhook is be van állítva; titkot nem ad ki', async () => {
    const get = async (e) => (await worker.fetch(new Request('https://femboy.hu/api/form/config'), e)).json();
    const ok = await get(env());
    assert.deepEqual(ok, { turnstileSiteKey: 'kulcs', ready: { contact: true, unban: true, unbanStatus: false, image: false }, imageMaxBytes: 4194304, imageMaxFiles: 3, imageMaxTotal: 8388608 });
    const noHook = await get(env({ DISCORD_WEBHOOK_UNBAN: undefined }));
    assert.deepEqual(noHook.ready, { contact: true, unban: false, unbanStatus: false, image: false });
    const noCaptcha = await get(env({ TURNSTILE_SECRET: undefined }));
    assert.equal(noCaptcha.turnstileSiteKey, null);
    assert.deepEqual(noCaptcha.ready, { contact: false, unban: false, unbanStatus: false, image: false });
    assert.ok(!JSON.stringify(ok).includes('titok') && !JSON.stringify(ok).includes('discord.com'));
    // a közös webhook mindkettőre elég
    const shared = await get(env({ DISCORD_WEBHOOK_CONTACT: undefined, DISCORD_WEBHOOK_UNBAN: undefined, DISCORD_WEBHOOK_URL: HOOK }));
    assert.deepEqual(shared.ready, { contact: true, unban: true, unbanStatus: false, image: false });
    // elgépelt (nem Discord) webhook nem számít érvényesnek
    const bad = await get(env({ DISCORD_WEBHOOK_CONTACT: 'https://evil.example/api/webhooks/1/x' }));
    assert.equal(bad.ready.contact, false);
});

test('sikeres kapcsolatfelvétel: a Discordra megy, említés nélkül, IP nélkül, és a válasz visszajelzést ad', async () => {
    const n = net();
    try {
        const r = await post('contact', contact({ message: '@everyone nézzétek <@123456> meg ezt a levelet' }));
        assert.equal(r.status, 200);
        assert.equal(r.body.ok, true);
        assert.ok(/Megkaptuk/.test(r.body.message));
        const dc = n.calls.filter((c) => c.url.startsWith('https://discord.com/'));
        assert.equal(dc.length, 1);
        assert.equal(dc[0].url, HOOK);
        const sent = JSON.parse(dc[0].init.body);
        assert.deepEqual(sent.allowed_mentions, { parse: [] });
        const emb = sent.embeds[0];
        assert.ok(!/@everyone/.test(emb.description) && /@\u200beveryone/.test(emb.description), 'a @everyone nincs semlegesítve');
        assert.ok(!/<@1/.test(emb.description));
        assert.equal(emb.fields[0].value, 'Cuki Cica');
        assert.equal(emb.fields[1].value, '`cica@pelda.hu`');
        assert.ok(!JSON.stringify(sent).includes('203.0.113.7'), 'az IP nem mehet a Discordra');
        // a captchát a szerver ellenőrizte, a titokkal
        const ts = n.calls.find((c) => c.url.includes('turnstile'));
        const form = new URLSearchParams(ts.init.body);
        assert.equal(form.get('secret'), 'titok');
        assert.equal(form.get('response'), 'jo-token-1234567890');
        assert.equal(form.get('remoteip'), '203.0.113.7');
    } finally { n.restore(); }
});

test('sikeres unban-kérelem: a másik webhookra megy, platformmal és a kitiltás okával', async () => {
    const n = net();
    try {
        const e = env();
        const r = await post('unban', unban({ platform: 'reddit', username: 'u/catboy' }), e);
        assert.equal(r.status, 200);
        const dc = n.calls.find((c) => c.url.startsWith('https://discord.com/'));
        assert.equal(dc.url, e.DISCORD_WEBHOOK_UNBAN);
        const emb = JSON.parse(dc.init.body).embeds[0];
        assert.equal(emb.fields[0].value, 'Reddit');
        assert.equal(emb.fields[1].value, 'u/catboy');
        assert.equal(emb.fields[2].value, 'Spam');
        assert.ok(/unban/i.test(emb.title));
    } finally { n.restore(); }
});

test('hibás mezők: mezőnkénti magyar hibaüzenet, a Discordhoz és a captchához nem nyúl', async () => {
    const n = net();
    try {
        const r = await post('contact', contact({ name: 'x', email: 'nem-email', message: 'rövid' }));
        assert.equal(r.status, 422);
        assert.equal(r.body.code, 'validation');
        assert.deepEqual(Object.keys(r.body.fields).sort(), ['email', 'message', 'name']);
        const u = await post('unban', unban({ platform: 'tiktok', pledge2: false }));
        assert.deepEqual(Object.keys(u.body.fields).sort(), ['platform', 'pledge2']);
        const p = await post('contact', contact({ privacy_read: '' }));
        assert.ok(p.body.fields.privacy_read);
        const future = await post('contact', contact({ privacy_read: new Date(Date.now() + 3600e3).toISOString() }));
        assert.ok(future.body.fields.privacy_read, 'jövőbeli olvasási időt nem fogadunk el');
        assert.equal(n.calls.length, 0);
    } finally { n.restore(); }
});

test('captcha: hiányzó vagy hamis token nem megy át, a hálózati hiba sem (zárt hibakezelés)', async () => {
    let n = net();
    try {
        const none = await post('contact', contact({ captcha: '' }));
        assert.equal(none.status, 403); assert.equal(none.body.code, 'captcha');
        const fake = await post('contact', contact({ captcha: 'hamis-token-1234567' }));
        assert.equal(fake.status, 403); assert.equal(fake.body.code, 'captcha');
        assert.ok(!n.calls.some((c) => c.url.startsWith('https://discord.com/')), 'captcha nélkül nem mehet a Discordra');
    } finally { n.restore(); }
    n = net({ turnstileDown: true });
    try {
        const down = await post('contact', contact());
        assert.equal(down.status, 503); assert.equal(down.body.code, 'captcha_unavailable');
        assert.ok(!n.calls.some((c) => c.url.startsWith('https://discord.com/')));
    } finally { n.restore(); }
});

test('bot-jelek: kitöltött csalimező vagy túl gyors kitöltés, anélkül hogy bármi külső hívás történne', async () => {
    const n = net();
    try {
        const a = await post('contact', contact({ website: 'http://spam.example' }));
        assert.equal(a.status, 400); assert.equal(a.body.code, 'rejected');
        const b = await post('contact', contact({ fill_ms: 300 }));
        assert.equal(b.status, 400);
        assert.equal(n.calls.length, 0);
    } finally { n.restore(); }
});

test('sebességkorlát: IP-nként 3 sikeres küldés után 429, Retry-After fejléccel; másik IP-nek szabad', async () => {
    const n = net();
    try {
        const e = env({ REDDIT_CACHE: kvMock() });
        for (let i = 0; i < 3; i++) assert.equal((await post('contact', contact(), e)).status, 200);
        const r = await post('contact', contact(), e);
        assert.equal(r.status, 429);
        assert.equal(r.body.code, 'rate_limited');
        assert.ok(Number(r.headers.get('Retry-After')) > 0 && r.body.retryAfter > 0);
        assert.equal((await post('contact', contact(), e, { 'CF-Connecting-IP': '203.0.113.99' })).status, 200);
        assert.equal((await post('unban', unban(), e)).status, 200, 'az unban külön számláló');
        // a korlát a captcha-tokent sem égeti el: a 4. kérésnél nem volt Turnstile-hívás
        assert.equal(n.calls.filter((c) => c.url.includes('turnstile')).length, 3 + 1 + 1);
        // a KV-kulcsban nincs nyers IP
        assert.ok([...e.REDDIT_CACHE.m.keys()].every((k) => !k.includes('203.0.113')));
    } finally { n.restore(); }
});

test('Discord-hiba: 502 általános üzenettel, a webhook-URL nem szivárog', async () => {
    const n = net({ discordStatus: 500 });
    const origErr = console.error; const logged = [];
    console.error = (...a) => logged.push(a.join(' '));
    try {
        const e = env({ REDDIT_CACHE: kvMock() });
        const r = await post('contact', contact(), e);
        assert.equal(r.status, 502);
        assert.equal(r.body.code, 'upstream');
        assert.ok(!JSON.stringify(r.body).includes('webhooks') && !logged.join('\n').includes('abcDEF'));
        assert.equal(e.REDDIT_CACHE.m.size, 0, 'sikertelen küldés nem számít bele a korlátba');
    } finally { n.restore(); console.error = origErr; }
});

test('beállítatlan űrlap: 503, ismeretlen típus: 404, rossz metódus: 405, idegen eredet: 403, túl nagy: 413, nem JSON: 400', async () => {
    const n = net();
    try {
        assert.equal((await post('contact', contact(), env({ TURNSTILE_SECRET: undefined }))).body.code, 'not_configured');
        assert.equal((await post('contact', contact(), env({ DISCORD_WEBHOOK_CONTACT: undefined }))).status, 503);
        assert.equal((await post('image', {})).status, 404);
        const get = await worker.fetch(new Request('https://femboy.hu/api/form/contact'), env());
        assert.equal(get.status, 405);
        assert.equal((await post('contact', contact(), env(), { Origin: 'https://evil.example' })).status, 403);
        assert.equal((await post('contact', contact(), env(), { Origin: 'https://femboy.hu' })).status, 200);
        const big = await worker.fetch(new Request('https://femboy.hu/api/form/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(contact({ message: 'a'.repeat(40000) })) }), env());
        assert.equal(big.status, 413);
        const txt = await worker.fetch(new Request('https://femboy.hu/api/form/contact', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'szia' }), env());
        assert.equal(txt.status, 400);
        const badJson = await worker.fetch(new Request('https://femboy.hu/api/form/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{nem json' }), env());
        assert.equal(badJson.status, 400);
    } finally { n.restore(); }
});

test('űrlap-kódolással (urlencoded) is működik, és a hosszú szöveget a Discord-korlát alá vágja', async () => {
    const n = net();
    try {
        const f = new URLSearchParams(Object.assign({}, contact(), { message: 'Ö'.repeat(2000), fill_ms: '9000' }));
        const res = await worker.fetch(new Request('https://femboy.hu/api/form/contact', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '198.51.100.4' }, body: f }), env());
        assert.equal(res.status, 200);
        const emb = JSON.parse(n.calls.find((c) => c.url.startsWith('https://discord.com/')).init.body).embeds[0];
        assert.ok(emb.description.length <= 4096);
    } finally { n.restore(); }
});

test('a végső szöveg tisztítása: vezérlőkarakterek ki, @ semlegesítve', () => {
    const { clean, defang } = forms._internals;
    assert.equal(clean('  a\u0000b\tc  '), 'a b c');
    assert.equal(clean('a\r\n\r\n\r\n\r\nb', { multiline: true }), 'a\n\nb');
    assert.equal(defang('@here <@1>'), '@\u200bhere <@\u200b1>');
});

test('a captcha-token csak ehhez az oldalhoz és ehhez az űrlaphoz érvényes (hostname és action ellenőrzés)', async () => {
    let n = net({ hostname: 'masik-oldal.example', action: 'contact' });
    try {
        const r = await post('contact', contact());
        assert.equal(r.status, 403); assert.equal(r.body.code, 'captcha');
        assert.ok(!n.calls.some((c) => c.url.startsWith('https://discord.com/')));
    } finally { n.restore(); }
    n = net({ hostname: 'femboy.hu', action: 'unban' });
    try {
        const r = await post('contact', contact());           // az unban-űrlaphoz kiadott token nem jó a kapcsolatfelvételhez
        assert.equal(r.status, 403);
    } finally { n.restore(); }
    n = net({ hostname: 'femboy.hu', action: 'contact' });
    try { assert.equal((await post('contact', contact())).status, 200); } finally { n.restore(); }
});

// ---------- Unban-kérelem követése ----------
test('az unban-kérelem véletlen követési azonosítót kap: a válaszban és a Discord-üzenetben is ugyanaz', async () => {
    const n = net();
    try {
        const r = await post('unban', unban());
        assert.equal(r.status, 200);
        assert.match(r.body.ref, /^UB-[2-9A-HJKMNP-TV-Z]{8}$/);
        const sent = JSON.parse(n.calls.find((c) => c.url.startsWith('https://discord.com/')).init.body);
        assert.ok(sent.embeds[0].footer.text.includes(r.body.ref));
        assert.ok(sent.embeds[0].fields.some((f) => f.value.includes(r.body.ref)));
        assert.equal(sent.thread_name, undefined, 'szál csak UNBAN_THREADS=on esetén');
    } finally { n.restore(); }
});

test('a követési azonosító nem származtatható a kérelmező adatából, és a kapcsolatfelvételnek nincs', async () => {
    const n = net();
    try {
        const a = await post('unban', unban({ username: 'ugyanaz' }), env(), { 'CF-Connecting-IP': '198.51.100.9' });
        const b = await post('unban', unban({ username: 'ugyanaz' }), env(), { 'CF-Connecting-IP': '198.51.100.10' });
        assert.notEqual(a.body.ref, b.body.ref);
        const c = await post('contact', contact());
        assert.equal(c.body.ref, undefined);
        const sent = JSON.parse(n.calls.filter((x) => x.url.startsWith('https://discord.com/')).pop().init.body);
        assert.ok(!JSON.stringify(sent).includes('Azonosító'));
        // az azonosító eloszlása: 200 generálás után legalább 190 egyedi
        const set = new Set();
        for (let i = 0; i < 200; i++) set.add(forms._internals.makeRef('UB'));
        assert.ok(set.size >= 190);
    } finally { n.restore(); }
});

test('UNBAN_THREADS=on: fórumcsatornán külön szál, a neve semlegesített és legfeljebb 100 karakter', async () => {
    const n = net();
    try {
        const r = await post('unban', unban({ username: '@everyone ' + 'x'.repeat(50) }), env({ UNBAN_THREADS: 'on' }));
        assert.equal(r.status, 200);
        const sent = JSON.parse(n.calls.find((c) => c.url.startsWith('https://discord.com/')).init.body);
        assert.ok(sent.thread_name.startsWith(r.body.ref + ' · Discord · '));
        assert.ok(sent.thread_name.length <= 100);
        assert.ok(!sent.thread_name.includes('@everyone'));
        assert.deepEqual(sent.allowed_mentions, { parse: [] });
    } finally { n.restore(); }
});

test('UNBAN_THREADS=on, de a webhook nem fórumra mutat (400): szál nélkül újrapróbáljuk, a kérelem nem vész el', async () => {
    const calls = [];
    const orig = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        const u = String(url);
        if (u.startsWith('https://challenges.cloudflare.com/')) return new Response(JSON.stringify({ success: true, hostname: 'femboy.hu', action: 'unban' }), { status: 200 });
        calls.push(JSON.parse(init.body));
        return new Response(null, { status: calls.length === 1 ? 400 : 204 });
    };
    try {
        const r = await post('unban', unban(), env({ UNBAN_THREADS: 'on' }));
        assert.equal(r.status, 200);
        assert.equal(calls.length, 2);
        assert.ok(calls[0].thread_name);
        assert.equal(calls[1].thread_name, undefined);
    } finally { globalThis.fetch = orig; }
});

// ---------- Unban-döntés követése azonosítóval ----------
const MODENV = (over) => env(Object.assign({ MOD_SECRET: 'egy-eleg-hosszu-moderatori-titok-1234', REDDIT_CACHE: kvMock() }, over || {}));
const statusPost = (body, e, headers) => post('unban-status', body, e, headers);

test('moderációs titokkal az unban-kérelemhez követési rekord és „döntés rögzítése” link készül; a config jelzi a követést', async () => {
    const n = net();
    try {
        const e = MODENV();
        assert.equal((await (await worker.fetch(new Request('https://femboy.hu/api/form/config'), e)).json()).ready.unbanStatus, true);
        const r = await post('unban', unban(), e);
        assert.equal(r.status, 200);
        const rec = JSON.parse(e.REDDIT_CACHE.m.get('unban:' + r.body.ref));
        assert.equal(rec.s, 'pending');
        assert.deepEqual(Object.keys(rec).sort(), ['s', 'ts'], 'a rekord nem tartalmaz személyes adatot');
        const sent = JSON.parse(n.calls.find((c) => c.url.startsWith('https://discord.com/')).init.body);
        assert.match(sent.content, new RegExp('/api/mod/verdict\\?ref=' + r.body.ref + '&sig=[0-9a-f]{32}'));
    } finally { n.restore(); }
});

test('moderációs titok nélkül az unban továbbra is működik (nincs rekord, nincs követés)', async () => {
    const n = net();
    try {
        const e = env({ REDDIT_CACHE: kvMock() });
        const r = await post('unban', unban(), e);
        assert.equal(r.status, 200);
        assert.equal([...e.REDDIT_CACHE.m.keys()].some((k) => k.startsWith('unban:')), false);
        const sent = JSON.parse(n.calls.find((c) => c.url.startsWith('https://discord.com/')).init.body);
        assert.equal(sent.content, undefined);
        assert.equal((await statusPost({ ref: 'UB-7K3M9QXD', captcha: 'jo-token-1234567890' }, e)).status, 503);
    } finally { n.restore(); }
});

test('unban-status: captcha kell, az azonosító formátuma ellenőrzött, a válasz csak állapot + megjegyzés', async () => {
    const n = net({ hostname: 'femboy.hu', action: 'unban-status' });
    try {
        const e = MODENV();
        e.REDDIT_CACHE.m.set('unban:UB-7K3M9QXD', JSON.stringify({ s: 'rejected', note: 'Kérjük, várj 3 hónapot.', ts: 5, up: 9 }));
        const ok = await statusPost({ ref: 'ub-7k3m 9qxd', captcha: 'jo-token-1234567890' }, e);
        assert.equal(ok.status, 200, 'kis/nagybetű és szóköz toleráns');
        assert.deepEqual(ok.body, { ok: true, ref: 'UB-7K3M9QXD', status: 'rejected', label: 'Elutasítva', note: 'Kérjük, várj 3 hónapot.', updated: 9 });
        assert.equal((await statusPost({ ref: '7K3M9QXD', captcha: 'jo-token-1234567890' }, e)).status, 200, 'előtag nélkül is');
        assert.equal((await statusPost({ ref: 'UB-7K3M9QXD', captcha: 'rossz' }, e)).status, 403);
        assert.equal((await statusPost({ ref: 'UB-7K3M9QXD' }, e)).status, 403);
        assert.equal((await statusPost({ ref: 'xx', captcha: 'jo-token-1234567890' }, e)).status, 422);
        assert.equal((await statusPost({ ref: 'UB-0000OOOO', captcha: 'jo-token-1234567890' }, e)).status, 422, 'a tiltott karakterek nem azonosítók');
        const miss = await statusPost({ ref: 'UB-ZZZZZZZZ', captcha: 'jo-token-1234567890' }, e);
        assert.equal(miss.status, 404);
        assert.equal(miss.body.code, 'not_found');
        assert.equal((await statusPost({ ref: 'UB-7K3M9QXD', captcha: 'jo-token-1234567890' }, e, { Origin: 'https://evil.example' })).status, 403);
        const other = net({ hostname: 'femboy.hu', action: 'unban' });
        try { assert.equal((await statusPost({ ref: 'UB-7K3M9QXD', captcha: 'jo-token-1234567890' }, e)).status, 403, 'más űrlap tokenje nem jó'); } finally { other.restore(); }
    } finally { n.restore(); }
});

test('az unban-üzenet azonosítója (és fórumszál esetén a szálé) a követési rekordba kerül, az üzenet az aktuális állapotot mutatja', async () => {
    const n = net({ discordJson: { id: '1234567890123456', channel_id: '55555555555555' } });
    try {
        const e = MODENV();
        const r = await post('unban', unban(), e);
        assert.equal(r.status, 200);
        const call = n.calls.find((c) => c.url.startsWith('https://discord.com/'));
        assert.match(call.url, /\?wait=true$/, 'az üzenetazonosítóhoz wait=true kell');
        assert.match(JSON.parse(call.init.body).content, /Állapot: Folyamatban/);
        const rec = JSON.parse(e.REDDIT_CACHE.m.get('unban:' + r.body.ref));
        assert.deepEqual([rec.mid, rec.tid], ['1234567890123456', undefined], 'szál nélkül nincs thread_id');

        const t = MODENV({ UNBAN_THREADS: 'on' });
        const r2 = await post('unban', unban(), t);
        const rec2 = JSON.parse(t.REDDIT_CACHE.m.get('unban:' + r2.body.ref));
        assert.deepEqual([rec2.mid, rec2.tid], ['1234567890123456', '55555555555555'], 'fórumszálnál a szál azonosítója is kell a szerkesztéshez');
    } finally { n.restore(); }
});
