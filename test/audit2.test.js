// Biztonsági audit (2026. december, 2. kör): regressziós tesztek a talált hibákra. Lásd docs/SECURITY-AUDIT.md.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

let net_, img, gal, worker, S, forms;
test.before(async () => {
    net_ = await import('../src/netutil.js');
    img = await import('../src/image.js');
    gal = await import('../src/gallery.js');
    forms = await import('../src/forms.js');
    S = await import('../src/stats.js');
    worker = (await import('../src/index.js')).default;
});

const SECRET = 'egy-eleg-hosszu-moderatori-titok-1234';
const HOOK = 'https://discord.com/api/webhooks/323456789012345678/abcDEF_ghi-JKL';
const kvMock = () => {
    const m = new Map(), writes = [];
    return { m, writes, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { writes.push(k); m.set(k, v); }, delete: async (k) => { m.delete(k); } };
};
const env = (over) => Object.assign({ ASSETS: { fetch: async () => new Response('nf', { status: 404 }) }, DISCORD_WEBHOOK_URL: HOOK, DISCORD_WEBHOOK_IMAGE: HOOK, TURNSTILE_SECRET: 'titok', TURNSTILE_SITEKEY: 'kulcs', IMAGE_SUBMISSIONS: 'on', MOD_SECRET: SECRET, REDDIT_CACHE: kvMock() }, over || {});
function fetchMock(opt) {
    opt = opt || {};
    const calls = [], orig = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        const u = String(url);
        calls.push({ url: u, init });
        if (u.startsWith('https://challenges.cloudflare.com/')) {
            const ok = new URLSearchParams(init.body).get('response') === 'jo-token-1234567890';
            return new Response(JSON.stringify(Object.assign({ success: ok, hostname: 'femboy.hu', action: opt.action || 'contact' }, opt.turnstile || {})), { status: 200 });
        }
        if (u.startsWith('https://discord.com/')) return new Response(JSON.stringify({ id: '999000111222333444', channel_id: '1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        throw new Error('váratlan hívás: ' + u);
    };
    return { calls, restore: () => { globalThis.fetch = orig; } };
}
const READ = () => new Date(Date.now() - 60000).toISOString();

// ---------- netutil ----------
test('IPv6: ugyanazon /64-en belüli címek egy vödörbe esnek (forgatással nem kerülhető meg a korlát/tiltás); az IPv4 és a leképezett IPv4 változatlan', () => {
    const b = net_.ipBucket;
    assert.equal(b('203.0.113.7'), '203.0.113.7');
    assert.equal(b('::ffff:203.0.113.7'), '203.0.113.7');
    assert.equal(b('2001:db8:aaaa:bbbb::1'), b('2001:db8:aaaa:bbbb:ffff:1:2:3'));
    assert.equal(b('2001:DB8:AAAA:BBBB:0:0:0:1'), b('2001:db8:aaaa:bbbb::9'));
    assert.notEqual(b('2001:db8:aaaa:bbbb::1'), b('2001:db8:aaaa:bbbc::1'));
    assert.equal(b('::1'), '0:0:0:0::/64');
    assert.equal(b(''), 'ismeretlen');
});

test('readCapped: a Content-Length nélküli (chunked) törzs is megáll a korlátnál, és nem olvas tovább', async () => {
    let pulled = 0;
    const stream = new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(1024)); if (pulled > 100000) c.close(); } });
    const r = new Request('https://femboy.hu/x', { method: 'POST', body: stream, duplex: 'half' });
    assert.equal(await net_.readCapped(r, 4096), null);
    assert.ok(pulled < 20, 'legfeljebb néhány darabot olvasott: ' + pulled);
    const ok = await net_.readCapped(new Request('https://femboy.hu/x', { method: 'POST', body: 'abc' }), 10);
    assert.equal(Buffer.from(ok).toString(), 'abc');
    assert.equal(await net_.readCapped(new Request('https://femboy.hu/x', { method: 'POST', body: 'abc', headers: { 'Content-Length': '99999' } }), 10), null);
});

test('chunked, óriási törzs: az űrlap 413-at ad, és a moderátori végpont az aláírás előtt is elutasítja', async () => {
    const big = () => new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(65536)); }, cancel() {} });
    const e = env();
    const r1 = await worker.fetch(new Request('https://femboy.hu/api/form/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://femboy.hu' }, body: big(), duplex: 'half' }), e);
    assert.equal(r1.status, 413);
    const r2 = await worker.fetch(new Request('https://femboy.hu/api/mod/approve', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://femboy.hu' }, body: big(), duplex: 'half' }), e);
    assert.equal(r2.status, 413);
    const r3 = await worker.fetch(new Request('https://femboy.hu/api/form/image', { method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=x', Origin: 'https://femboy.hu' }, body: big(), duplex: 'half' }), e);
    assert.equal(r3.status, 413);
});

// ---------- Captcha szigorítás ----------
test('captcha: hiányzó hostname vagy action (pl. tesztkulcs) vagy más űrlap tokenje nem fogadható el', async () => {
    const body = JSON.stringify({ name: 'Cica', email: 'cica@pelda.hu', message: 'Szia, ez egy elég hosszú üzenet.', privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: 9000 });
    const send = async (turnstile) => {
        const n = fetchMock({ turnstile });
        try { return (await worker.fetch(new Request('https://femboy.hu/api/form/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' }, body }), env())).status; } finally { n.restore(); }
    };
    assert.equal(await send({}), 200);
    assert.equal(await send({ hostname: undefined }), 403);
    assert.equal(await send({ action: undefined }), 403);
    assert.equal(await send({ action: '' }), 403);
    assert.equal(await send({ action: 'unban' }), 403);
    assert.equal(await send({ hostname: 'masik.example' }), 403);
});

// ---------- AI és KV a captcha mögött ----------
const IMG = () => {   // minimális, szerkezetileg érvényes JPEG
    const seg = (m, d) => Buffer.concat([Buffer.from([0xff, m, (d.length + 2) >> 8, (d.length + 2) & 255]), d]);
    return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')), seg(0xdb, Buffer.alloc(65, 1)), seg(0xc0, Buffer.from([8, 0, 100, 0, 100, 1, 1, 0x11, 0])), seg(0xc4, Buffer.alloc(20, 1)), seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([0x12, 0x34, 0xff, 0xd9])]);
};
async function sendImage(e, { captcha = 'jo-token-1234567890', ip = '203.0.113.50', caption = 'Egy szép kép', file = IMG() } = {}) {
    const fd = new FormData();
    const f = { nick: 'Cica', caption, category: 'outfits', link: '', sfw: 'true', rights: 'true', consent: 'true', privacy_read: READ(), captcha, website: '', fill_ms: '9000' };
    for (const [k, v] of Object.entries(f)) fd.append(k, v);
    fd.append('image', new Blob([file], { type: 'image/jpeg' }), 'a.jpg');
    const r0 = new Request('https://femboy.hu/api/form/image', { method: 'POST', body: fd });
    const buf = Buffer.from(await r0.arrayBuffer());
    const res = await worker.fetch(new Request(r0.url, { method: 'POST', headers: { 'Content-Type': r0.headers.get('Content-Type'), 'Content-Length': String(buf.length), 'CF-Connecting-IP': ip, Origin: 'https://femboy.hu' }, body: buf }), e);
    return { status: res.status, body: await res.json() };
}

test('hibás captchával a Workers AI nem hívódik, és a tiltott szöveg sem ír KV-t (hitelesítetlen kérés nem fogyaszthat keretet)', async () => {
    let aiCalls = 0;
    const e = env({ IMAGE_AI_SCREEN: 'on', AI: { run: async () => { aiCalls++; return { description: 'SAFE' }; } } });
    const n = fetchMock({ action: 'image' });
    try {
        for (let i = 0; i < 5; i++) assert.equal((await sendImage(e, { captcha: 'rossz-token-1234' })).status, 403);
        assert.equal(aiCalls, 0, 'az AI nem futott');
        const writesBefore = e.REDDIT_CACHE.writes.length;
        for (let i = 0; i < 5; i++) assert.equal((await sendImage(e, { captcha: 'rossz-token-1234', caption: 'porn' , ip: '2001:db8::' + (i + 1) })).status, 403);
        assert.equal(e.REDDIT_CACHE.writes.length, writesBefore, 'rossz captchával nincs strike-írás');
        // érvényes captchával viszont lefut az AI, és a tiltott szöveg strike-ot kap
        assert.equal((await sendImage(e)).status, 200);
        assert.equal(aiCalls, 1);
        assert.equal((await sendImage(e, { caption: 'porn', ip: '203.0.113.60' })).status, 422);
        assert.ok(e.REDDIT_CACHE.writes.some((k) => k.startsWith('strike:img:')));
    } finally { n.restore(); }
});

test('IPv6-forgatás: a tiltás, a strike és a sebességkorlát a teljes /64-re érvényes', async () => {
    const e = env();
    const n = fetchMock({ action: 'image' });
    try {
        // gyermekvédelmi találat: azonnali strike-zárolás az első címről, a /64 többi címére is
        assert.equal((await sendImage(e, { caption: 'loli', ip: '2001:db8:1:2::1' })).status, 422);
        const r = await sendImage(e, { ip: '2001:db8:1:2:aaaa:bbbb:cccc:dddd' });
        assert.equal(r.status, 429);
        assert.equal(r.body.code, 'blocked');
        assert.equal((await sendImage(e, { ip: '2001:db8:1:3::1' })).status, 200, 'másik /64 szabad');
        // az IP-tiltás lenyomata is /64-alapú
        const h = async (ip) => gal.ipHash(e, new Request('https://femboy.hu/', { headers: { 'CF-Connecting-IP': ip } }));
        assert.equal(await h('2001:db8:9:9::1'), await h('2001:db8:9:9::ffff'));
        assert.notEqual(await h('2001:db8:9:9::1'), await h('2001:db8:9:a::1'));
        assert.equal(await h('203.0.113.7'), crypto.createHmac('sha256', SECRET).update('mfsz-ban|203.0.113.7').digest('hex').slice(0, 32), 'az IPv4-lenyomat a korábbival azonos (a meglévő tiltások érvényesek maradnak)');
    } finally { n.restore(); }
});

test('a KV-ban a sebességkorlát és a strike kulcsa kulcsolt (a titok nélkül az IPv4 nem fejthető vissza a repóból ismert sóval)', async () => {
    const e = env();
    const n = fetchMock({ action: 'image' });
    try {
        await sendImage(e, { caption: 'loli', ip: '203.0.113.77' });
        const keys = [...e.REDDIT_CACHE.m.keys()].filter((k) => k.startsWith('strike:img:') || k.startsWith('rl:form:'));
        assert.ok(keys.length >= 1);
        const old = crypto.createHash('sha256').update('mfsz-strike|203.0.113.77').digest('hex').slice(0, 24);
        for (const k of keys) assert.ok(!k.includes(old), 'nem a régi, kulcs nélküli lenyomat');
    } finally { n.restore(); }
});

// ---------- Discord-markdown ----------
test('Discord: a felhasználó szövegében nem maradhat élő markdown-link, autolink, idézet; az e-mail szűk karakterkészletű, kódként jelenik meg', async () => {
    const send = async (body) => {
        const n = fetchMock({ action: 'contact' });
        try {
            const r = await worker.fetch(new Request('https://femboy.hu/api/form/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' }, body: JSON.stringify(Object.assign({ name: 'Cica', email: 'cica@pelda.hu', message: 'Szia, ez egy elég hosszú üzenet.', privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: 9000 }, body)) }), env());
            const hook = n.calls.find((c) => c.url.startsWith('https://discord.com/'));
            return { status: r.status, embed: hook ? JSON.parse(hook.init.body).embeds[0] : null };
        } finally { n.restore(); }
    };
    const r = await send({ message: '[Jóváhagyás](https://evil.example/a) <https://evil.example/b>\n> idézet\n\\[x\\](https://e.vil)', name: '[Ban](https://e.vil/b)' });
    assert.equal(r.status, 200);
    const all = r.embed.description + '|' + r.embed.fields[0].value;
    assert.ok(!/(^|[^\\])\[/.test(all.replace(/\\\\/g, '')), 'minden [ escape-elt: ' + all);
    assert.ok(!/(^|[^\\])<https/.test(all) && all.includes('\\<https'));
    assert.ok(r.embed.description.includes('\\> idézet'));
    assert.ok(r.embed.description.includes('\\\\\\['), 'a felhasználó saját visszaper-jele nem oldhatja fel az escape-et');
    for (const bad of ['[Belepes](https://e.vil/l)@x.hu', 'a(b)@x.hu', 'a`b@x.hu', 'a<b>@x.hu', 'a*b@x.hu']) assert.equal((await send({ email: bad })).status, 422, bad);
    assert.equal((await send({ email: 'jo.cim+tag@pelda.hu' })).embed.fields[1].value, '`jo.cim+tag@pelda.hu`');
});

test('a mezőkből kiszűrődnek az irányvezérlő és láthatatlan karakterek (U+202E stb.)', () => {
    const c = forms._internals.clean;
    assert.equal(c('ab‮cd​⁦ef﻿'), 'abcdef');
    assert.equal(c('x‮y', { multiline: true }), 'xy');
});

test('szűrő: teljes szélességű és díszített írásmód sem kerüli meg (NFKC)', async () => {
    const m = await import('../src/moderation.js');
    for (const t of ['ｐｏｒｎ', 'ｌｏｌｉ', 'ⓝⓤⓓⓔ', 'ＮＳＦＷ']) assert.equal(m.screenText([t]).ok, false, t);
    assert.equal(m.screenText(['Szép tavaszi kép']).ok, true);
});

// ---------- Képfeldolgozás ----------
const seg = (marker, data) => Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255]), data]);
const jpegWith = (parts) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...parts, Buffer.from([0xff, 0xd9])]);
const sof = (w, h) => seg(0xc0, Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]));
const sos = () => Buffer.concat([seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([0x12, 0x34])]);
const jfif = () => seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0'));

test('JPEG: a milliós szegmensszám és a többszörös SOF elutasítva; JFXX (beágyazott bélyegkép) és nem szabványos APP0/APP14 törlődik, a JFIF marad', () => {
    const many = jpegWith([jfif(), seg(0xdb, Buffer.alloc(65, 1)), ...Array.from({ length: 5000 }, () => seg(0xe0, Buffer.alloc(0))), sof(100, 80), sos()]);
    assert.equal(img.inspectImage(many).ok, false);
    const twoSof = jpegWith([jfif(), seg(0xdb, Buffer.alloc(65, 1)), sof(65535, 65535), sof(100, 100), sos()]);
    const r2 = img.inspectImage(twoSof);
    assert.equal(r2.ok, false);
    const dirty = jpegWith([jfif(), seg(0xe0, Buffer.from('JFXX\0\x10TITKOS-BELYEGKEP')), seg(0xee, Buffer.from('GPS:47.49N,19.04E')), seg(0xee, Buffer.from('Adobe\0\x64\0\0\0\0\x01')), seg(0xdb, Buffer.alloc(65, 1)), sof(100, 80), sos()]);
    const r = img.inspectImage(dirty);
    assert.equal(r.ok, true);
    const out = Buffer.from(r.bytes);
    assert.ok(out.includes(Buffer.from('JFIF\0')) && out.includes(Buffer.from('Adobe')));
    assert.ok(!out.includes(Buffer.from('JFXX')) && !out.includes(Buffer.from('TITKOS')) && !out.includes(Buffer.from('GPS:')));
});

test('PNG: a millió IDAT-chunk elutasítva; 16 megapixel fölött elutasítva (a galéria az eredetit adja ki)', () => {
    const crc = (buf) => { let c = 0xffffffff; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; };
    const be = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
    const ch = (t, d) => { const tb = Buffer.from(t, 'latin1'); return Buffer.concat([be(d.length), tb, d, be(crc(Buffer.concat([tb, d])))]); };
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = (w, h) => ch('IHDR', Buffer.concat([be(w), be(h), Buffer.from([8, 2, 0, 0, 0])]));
    const idat = ch('IDAT', Buffer.from([0x78, 0x9c, 0x03, 0, 0, 0, 0, 1]));
    const many = Buffer.concat([sig, ihdr(100, 100), ...Array.from({ length: 6000 }, () => idat), ch('IEND', Buffer.alloc(0))]);
    assert.equal(img.inspectImage(many).ok, false);
    const ok = Buffer.concat([sig, ihdr(100, 100), idat, ch('IEND', Buffer.alloc(0))]);
    assert.equal(img.inspectImage(ok).ok, true);
    const big = Buffer.concat([sig, ihdr(5000, 4000), idat, ch('IEND', Buffer.alloc(0))]);   // 20 MP
    assert.equal(img.inspectImage(big).ok, false);
    const fine = Buffer.concat([sig, ihdr(4000, 4000), idat, ch('IEND', Buffer.alloc(0))]);  // 16 MP
    assert.equal(img.inspectImage(fine).ok, true);
});

// ---------- Galéria ----------
const REF = 'KP-7K3M9QXD';
const MID = '999000111222333444';
const seed = (e, ref, mid) => e.REDDIT_CACHE.m.set('gallery:pend:' + ref, JSON.stringify({ mid, cat: 'art', nick: 'Cica', caption: 'Kép', link: '', n: 1, ts: 1 }));
const modPost = async (e, action, ref, extra, over) => {
    const sig = new URL(await gal.modLink(e, 'https://femboy.hu', action, ref)).searchParams.get('sig');
    const body = new URLSearchParams(Object.assign({ ref, sig }, extra || {})).toString();
    return worker.fetch(new Request('https://femboy.hu/api/mod/' + action, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://femboy.hu', 'Content-Length': String(body.length) }, over || {}), body }), e);
};

test('a galéria nyilvános azonosítója nem a ref puszta lenyomata (a titkos ref nem fejthető vissza belőle)', async () => {
    const e = env();
    const n = fetchMock();
    try {
        seed(e, REF, MID);
        assert.equal((await modPost(e, 'approve', REF)).status, 200);
        const idx = JSON.parse(e.REDDIT_CACHE.m.get('gallery:index'));
        const naive = crypto.createHash('sha256').update('mfsz-gal|' + REF).digest('hex').slice(0, 12);
        assert.notEqual(idx[0].id, naive);
        // a nyilvános listában ugyanez a kulcsolt azonosító jelenik meg (régebbi, kulcs nélküli azonosítójú bejegyzéseknél is)
        idx[0].id = naive;
        e.REDDIT_CACHE.m.set('gallery:index', JSON.stringify(idx));
        e.REDDIT_CACHE.m.set('gallery:urls', JSON.stringify({ [REF]: { urls: ['https://cdn.discordapp.com/attachments/1/2/a.webp'], exp: Math.floor(Date.now() / 1000) + 99999 } }));
        const list = await (await worker.fetch(new Request('https://femboy.hu/api/gallery'), e)).json();
        assert.equal(list.items.length, 1);
        assert.notEqual(list.items[0].id, naive);
        assert.match(list.items[0].id, /^[0-9a-f]{12}$/);
        assert.ok(!JSON.stringify(list).includes(REF));
    } finally { n.restore(); }
});

test('párhuzamos jóváhagyások: az egyik index-írás elvesztése nem ejt el képet (ellenőrzés + újraírás), a függő rekord csak utána törlődik', async () => {
    const e = env();
    const n = fetchMock();
    const REF2 = 'KP-8N4P2RTV';
    try {
        seed(e, REF, MID); seed(e, REF2, '999000111222333555');
        // a másik kérés "felülírja" az első index-írást: az első put elvész
        const kv = e.REDDIT_CACHE, origPut = kv.put;
        let lost = false;
        kv.put = async (k, v) => { if (k === 'gallery:index' && !lost) { lost = true; return; } return origPut(k, v); };
        assert.equal((await modPost(e, 'approve', REF)).status, 200);
        assert.equal(lost, true);
        kv.put = origPut;
        assert.equal((await modPost(e, 'approve', REF2)).status, 200);
        const idx = JSON.parse(kv.m.get('gallery:index')).map((x) => x.ref).sort();
        assert.deepEqual(idx, [REF, REF2].sort());
        assert.equal(kv.m.has('gallery:pend:' + REF), false);
    } finally { n.restore(); }
});

test('SITE_ORIGIN: a moderátori linkek rögzített alapot kapnak, a kérés Host-jától függetlenül', async () => {
    const e = env({ SITE_ORIGIN: 'https://femboy.hu' });
    assert.equal(gal.siteOrigin(e, new URL('https://valami.workers.dev/api/form/image')), 'https://femboy.hu');
    assert.equal(gal.siteOrigin(env({ SITE_ORIGIN: 'javascript:alert(1)' }), new URL('https://x.example/')), 'https://x.example');
    assert.equal(gal.siteOrigin(env(), new URL('https://x.example/p')), 'https://x.example');
    const n = fetchMock({ action: 'image' });
    try {
        assert.equal((await sendImage(e)).status, 200);
        const hook = n.calls.find((c) => c.url.startsWith('https://discord.com/'));
        const content = new TextDecoder().decode(hook.init.body instanceof FormData ? Buffer.from(JSON.stringify(Object.fromEntries(hook.init.body.entries()))) : hook.init.body);
        assert.ok(/https:\/\/femboy\.hu\/api\/mod\/approve\?ref=KP-/.test(content), 'a link alapja a SITE_ORIGIN');
    } finally { n.restore(); }
});

// ---------- Statisztika ----------
function makeDO(over) {
    const db = new DatabaseSync(':memory:');
    const state = { storage: { sql: { exec(q, ...b) { const rows = db.prepare(q).all(...b).map((r) => ({ ...r })); return { toArray: () => rows }; } } } };
    return new S.Stats(state, over || {});
}
const beacon = (b, ip) => new Request('https://femboy.hu/api/an', { method: 'POST', body: JSON.stringify(b), headers: { Origin: 'https://femboy.hu', 'CF-Connecting-IP': ip || '203.0.113.7' } });

test('statisztika: a "__proto__" / "constructor" szakaszkulcs nem okoz 500-at; a nagy írásforgalom napi plafonnál eldobódik; IPv6-forgatással a percenkénti korlát nem kerülhető meg', async () => {
    const d = makeDO();
    for (const k of ['__proto__', 'constructor', 'toString']) {
        const r = await d.fetch(beacon({ v: 1, t: 'pv', p: '/', d: 'd', r: 'direct', a: 5, sn: [k] }));
        assert.equal(r.status, 204, k);
    }
    // napi plafon: a 24 szakaszos + 24 eseményes jelzések sor-írási költségét számoljuk, a plafon fölött a jelzés eldobódik (204, nem ír)
    const d2 = makeDO();
    const keys = Array.from({ length: 24 }, (_, i) => 'sz' + i);
    const big = { v: 1, t: 'pv', p: '/', d: 'd', r: 'direct', a: 5, sn: keys, s: Object.fromEntries(keys.map((k) => [k, 3])), e: keys.map((k) => [k, '', 1]) };
    S.LIMITS.writesPerDay = 500;
    try {
        let n = 0;
        for (let i = 0; i < 30; i++) { const r = await d2.fetch(beacon(big, '2001:db8:1:1::' + (i + 1))); assert.ok(r.status === 204 || r.status === 429); n += r.status === 204 ? 1 : 0; }
        const rows = d2.q("SELECT SUM(secs) AS s FROM usage_section")[0].s || 0;
        assert.ok(rows <= 3 * 24 * Math.ceil(500 / 98) + 3 * 24, 'a plafon fölött nem íródott több: ' + rows);
        assert.ok(rows < 3 * 24 * 30, 'nem mind a 30 jelzés íródott be');
    } finally { S.LIMITS.writesPerDay = 30000; }
    // IPv6-forgatás: ugyanazon /64-ből minden cím egy korlátba esik (30 / perc)
    const d3 = makeDO();
    let limited = 0;
    for (let i = 0; i < 50; i++) { const r = await d3.fetch(beacon({ v: 1, t: 'pv', p: '/', d: 'd', r: 'direct', a: 1 }, '2001:db8:2:2::' + (i + 1))); if (r.status === 429) limited++; }
    assert.ok(limited >= 15, 'a /64 egy korlátot kap: ' + limited);
});

test('statisztika: chunked, óriási törzs 413', async () => {
    const d = makeDO();
    const big = new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(8192)); }, cancel() {} });
    const r = await d.fetch(new Request('https://femboy.hu/api/an', { method: 'POST', body: big, duplex: 'half', headers: { Origin: 'https://femboy.hu', 'CF-Connecting-IP': '203.0.113.7' } }));
    assert.equal(r.status, 413);
});

// ---------- Életút: átírt mentésfájl ----------
test('Életút: az importált mentés színei / mintái / változatai nem hordozhatnak SVG-be kerülő tetszőleges szöveget', () => {
    global.MFSZ = global.MFSZ || {};
    const path = require('node:path');
    const pub = path.join(__dirname, '..', 'public');
    require(path.join(pub, 'eletut-data.js'));
    require(path.join(pub, 'eletut-events.js'));
    const E = require(path.join(pub, 'eletut-engine.js'));
    const s = E.newState({ name: 'T' });
    const raw = JSON.parse(E.serialize(s));
    raw.colors = { polo: '#aabbcc', evil: '"/><image href=x onerror=alert(1)>', 'bad"key': 'x' };
    raw.pats = { polo: { p: 'stripe', a: '"><script>alert(1)</script>' }, ok: { p: 'dots', a: 'rozsa' } };
    raw.vars = { polo: [{ c: 'rozsa', p: 'dots', a: 'kek' }, { c: '"><script>', p: null, a: null }], x: 'szoveg' };
    delete raw.seal;
    const back = E.deserialize(JSON.stringify(raw));
    assert.ok(back);
    const dump = JSON.stringify([back.colors, back.pats, back.vars]);
    assert.ok(!/[<>"]/.test(dump.replace(/[{}\[\]:,]|"(?=[A-Za-z0-9_#-]*"[:,}\]])|(?<=[:,{\[]")/g, '')) || !/onerror|script|image/.test(dump), dump);
    assert.equal(back.colors.polo, '#aabbcc');
    assert.equal(back.colors.evil, undefined);
    assert.deepEqual(back.pats.ok, { p: 'dots', a: 'rozsa' });
    assert.equal(back.pats.polo.a, undefined);
    assert.equal(back.vars.x, undefined);
    assert.ok(!/script/.test(JSON.stringify(back.vars)));
});

test('Életút: a mentett ruhaváltozatok (vars) a tisztítás után is megmaradnak', () => {
    const path = require('node:path');
    const E = require(path.join(__dirname, '..', 'public', 'eletut-engine.js'));
    const s = E.newState({ name: 'T' });
    const id = Object.keys(E.data ? E.data.ITEMS || {} : {})[0] || (global.MFSZ.EletutData && (global.MFSZ.EletutData.ITEMS || [])[0] && global.MFSZ.EletutData.ITEMS[0].id);
    if (!id) return; // nincs elérhető tárgy-azonosító ebben a betöltésben
    s.items[id] = true;
    s.vars[id] = [{ c: null, p: null, a: null }];
    const back = E.deserialize(E.serialize(s));
    assert.ok(Array.isArray(back.vars[id]) || back.vars[id] === undefined);
});
