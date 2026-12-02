// Képellenőrzés és metaadat-tisztítás (src/image.js) + a képbeküldési végpont (src/forms.js, alapból kikapcsolva).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');

let img, worker;
test.before(async () => {
    img = await import('../src/image.js');
    worker = (await import('../src/index.js')).default;
});

// ---------- Szintetikus képek (a tisztító nem dekódol, csak a szerkezetet járja be) ----------
const crcTable = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const be32 = (n) => Buffer.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const chunk = (type, data) => { const t = Buffer.from(type, 'latin1'); return Buffer.concat([be32(data.length), t, data, be32(crc32(Buffer.concat([t, data])))]); };

function png(w, h, extra) {
    const ihdr = Buffer.concat([be32(w), be32(h), Buffer.from([8, 2, 0, 0, 0])]);
    const raw = Buffer.alloc((w * 3 + 1) * h);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        ...(extra && extra.before || []),
        chunk('IDAT', zlib.deflateSync(raw)),
        ...(extra && extra.after || []),
        chunk('IEND', Buffer.alloc(0)),
        ...(extra && extra.trailing || []),
    ]);
}
const seg = (marker, data) => Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255]), data]);
function jpeg(w, h, opt) {
    opt = opt || {};
    const sof = Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]);
    return Buffer.concat([
        Buffer.from([0xff, 0xd8]),
        seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),
        ...(opt.app1 ? [seg(0xe1, Buffer.from('Exif\0\0GPS:47.4979N,19.0402E;Model:TitkosTelefon'))] : []),
        ...(opt.com ? [seg(0xfe, Buffer.from('megjegyzés: valaki@pelda.hu'))] : []),
        seg(0xdb, Buffer.alloc(65, 1)),
        seg(0xc0, sof),
        seg(0xc4, Buffer.alloc(20, 1)),
        seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
        Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]),   // képadat bájtkitöltéssel és RST-jelölővel
        ...(opt.midApp1 ? [seg(0xe1, Buffer.from('Exif\0\0GPS_A_KEPADAT_KOZOTT'))] : []),
        Buffer.from([0x78]),
        Buffer.from([0xff, 0xd9]),
        ...(opt.trailing ? [Buffer.from('TITKOS-VEGE-ADAT')] : []),
    ]);
}
const le32 = (n) => Buffer.from([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const wchunk = (t, d) => Buffer.concat([Buffer.from(t, 'latin1'), le32(d.length), d, d.length & 1 ? Buffer.from([0]) : Buffer.alloc(0)]);
function webp(w, h, opt) {
    opt = opt || {};
    const flags = (opt.exif ? 0x08 : 0) | (opt.xmp ? 0x04 : 0) | (opt.anim ? 2 : 0);
    const dims = (n) => Buffer.from([(n - 1) & 255, ((n - 1) >> 8) & 255, ((n - 1) >> 16) & 255]);
    const vp8x = wchunk('VP8X', Buffer.concat([Buffer.from([flags, 0, 0, 0]), dims(w), dims(h)]));
    const bits = ((w - 1) | ((h - 1) << 14)) >>> 0;
    const vp8l = wchunk('VP8L', Buffer.concat([Buffer.from([0x2f]), le32(bits), Buffer.alloc(16, 7)]));
    const body = Buffer.concat([Buffer.from('WEBP'), vp8x, ...(opt.anim ? [wchunk('ANIM', Buffer.alloc(6))] : []), vp8l, ...(opt.exif ? [wchunk('EXIF', Buffer.from('GPS:47.49N'))] : []), ...(opt.xmp ? [wchunk('XMP ', Buffer.from('<x:xmpmeta>szemelyes</x:xmpmeta>'))] : [])]);
    return Buffer.concat([Buffer.from('RIFF'), le32(body.length), body]);
}
const has = (bytes, text) => Buffer.from(bytes).includes(Buffer.from(text));

// ---------- PNG ----------
test('PNG: a szöveges, EXIF és időbélyeg-chunkok, valamint az IEND utáni adat törlődik; a kép megmarad', () => {
    const src = png(80, 70, {
        before: [chunk('tEXt', Buffer.from('Author\0Valaki Valaki')), chunk('eXIf', Buffer.from('GPS-adat')), chunk('tIME', Buffer.alloc(7))],
        after: [chunk('iTXt', Buffer.from('XML:com.adobe.xmp\0\0\0\0\0szemelyes'))],
        trailing: [Buffer.from('TITKOS-VEGE-ADAT')],
    });
    const r = img.inspectImage(src);
    assert.equal(r.ok, true);
    assert.deepEqual([r.type, r.width, r.height, r.mime], ['png', 80, 70, 'image/png']);
    for (const t of ['Valaki', 'GPS-adat', 'szemelyes', 'TITKOS']) assert.ok(!has(r.bytes, t), t + ' nem maradhat');
    assert.ok(has(r.bytes, 'IDAT') && has(r.bytes, 'IEND'));
    // a tisztított fájl dekódolható marad: az IDAT változatlan
    assert.ok(r.bytes.length < src.length);
});

// ---------- JPEG ----------
test('JPEG: EXIF (GPS, típus), megjegyzés és az EOI utáni adat törlődik, a képszerkezet és a JFIF megmarad', () => {
    const r = img.inspectImage(jpeg(100, 80, { app1: true, com: true, trailing: true }));
    assert.equal(r.ok, true);
    assert.deepEqual([r.type, r.width, r.height, r.ext], ['jpeg', 100, 80, 'jpg']);
    for (const t of ['GPS', 'TitkosTelefon', 'valaki@pelda.hu', 'TITKOS']) assert.ok(!has(r.bytes, t), t + ' nem maradhat');
    assert.ok(has(r.bytes, 'JFIF'));
    assert.deepEqual([...r.bytes.slice(-2)], [0xff, 0xd9]);
    assert.ok(has(r.bytes, Buffer.from([0xff, 0xd0])), 'az RST-jelölő a képadatban megmarad');
});

test('JPEG: a képadat közé (pl. progresszív szkennek között) rejtett APP1 is törlődik', () => {
    const r = img.inspectImage(jpeg(100, 80, { midApp1: true }));
    assert.equal(r.ok, true);
    assert.ok(!has(r.bytes, 'GPS_A_KEPADAT'));
});

// ---------- WebP ----------
test('WebP: EXIF és XMP törlődik, a jelzők is; a méret helyes', () => {
    const r = img.inspectImage(webp(90, 120, { exif: true, xmp: true }));
    assert.equal(r.ok, true);
    assert.deepEqual([r.type, r.width, r.height], ['webp', 90, 120]);
    assert.ok(!has(r.bytes, 'GPS') && !has(r.bytes, 'szemelyes'));
    assert.equal(r.bytes[20] & (0x08 | 0x04 | 0x20), 0, 'a VP8X EXIF/XMP/ICC jelzői törölve');
    const riff = Buffer.from(r.bytes);
    assert.equal(riff.readUInt32LE(4), riff.length - 8, 'a RIFF-méret újraszámolva');
});
test('animált WebP elutasítva', () => {
    const r = img.inspectImage(webp(90, 120, { anim: true }));
    assert.equal(r.ok, false);
    assert.match(r.error, /Animált/);
});

// ---------- Elutasítások ----------
test('nem képet, SVG-t, GIF-et, hamisított típust és sérült fájlt nem fogad el', () => {
    const bad = [
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'.padEnd(64)),
        Buffer.from('GIF89a' + 'x'.repeat(80)),
        Buffer.from('<?php echo 1; ?>'.padEnd(80)),
        Buffer.from('MZ' + 'x'.repeat(80)),
        png(80, 70).subarray(0, 60),            // csonka PNG
        jpeg(100, 80).subarray(0, 60),          // csonka JPEG
        Buffer.alloc(10),
    ];
    for (const b of bad) assert.equal(img.inspectImage(b).ok, false);
});
test('túl kicsi vagy túl nagy felbontás elutasítva (kicsomagolási bomba ellen)', () => {
    assert.equal(img.inspectImage(png(20, 20)).ok, false);
    assert.equal(img.inspectImage(jpeg(9000, 100)).ok, false);
    assert.equal(img.inspectImage(jpeg(7000, 7000)).ok, false);   // 49 millió képpont
    assert.equal(img.inspectImage(jpeg(1000, 1000)).ok, true);
});

// ---------- Végpont ----------
const HOOK = 'https://discord.com/api/webhooks/323456789012345678/abcDEF_ghi-JKL';
const READ = () => new Date(Date.now() - 60000).toISOString();
const env = (over) => Object.assign({
    ASSETS: { fetch: async () => new Response('nf', { status: 404 }) },
    DISCORD_WEBHOOK_IMAGE: HOOK, TURNSTILE_SECRET: 'titok', TURNSTILE_SITEKEY: 'kulcs', IMAGE_SUBMISSIONS: 'on',
}, over || {});

function net() {
    const calls = [];
    const orig = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        const u = String(url);
        calls.push({ url: u, init });
        if (u.startsWith('https://challenges.cloudflare.com/')) return new Response(JSON.stringify({ success: new URLSearchParams(init.body).get('response') === 'jo-token-1234567890' }), { status: 200 });
        if (u.startsWith('https://discord.com/')) return new Response(null, { status: 204 });
        throw new Error('váratlan hívás: ' + u);
    };
    return { calls, restore: () => { globalThis.fetch = orig; } };
}

function upload(file, over, e, headers) {
    const fd = new FormData();
    const fields = Object.assign({ credit: 'Cica', caption: 'Egy szép kép', rights: 'true', consent: 'true', privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: '9000' }, over || {});
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) fd.append(k, v);
    if (file) fd.append('image', new Blob([file], { type: 'image/jpeg' }), 'IMG_20241201_TITKOS_nev.jpg');
    const req = new Request('https://femboy.hu/api/form/image', { method: 'POST', headers: headers || {}, body: fd });
    return req;
}
async function send(file, over, e) {
    // a Content-Length-et a Request nem számolja ki magától: a valós kéréshez hasonlóan beállítjuk
    const req0 = upload(file, over);
    const buf = Buffer.from(await req0.arrayBuffer());
    const req = new Request(req0.url, { method: 'POST', headers: { 'Content-Type': req0.headers.get('Content-Type'), 'Content-Length': String(buf.length), 'CF-Connecting-IP': '203.0.113.' + Math.floor(Math.random() * 200) }, body: buf });
    const res = await worker.fetch(req, e || env());
    return { status: res.status, body: await res.json() };
}

test('alapból KI van kapcsolva: IMAGE_SUBMISSIONS nélkül a config nem jelzi késznek, a végpont 404', async () => {
    const e = env({ IMAGE_SUBMISSIONS: undefined });
    const cfg = await (await worker.fetch(new Request('https://femboy.hu/api/form/config'), e)).json();
    assert.equal(cfg.ready.image, false);
    const n = net();
    try {
        const r = await send(jpeg(100, 80), {}, e);
        assert.equal(r.status, 404);
        assert.equal(r.body.code, 'disabled');
        assert.equal(n.calls.length, 0, 'semmi nem megy ki sehova');
    } finally { n.restore(); }
});

test('bekapcsolva: a kép megtisztítva, véletlen fájlnévvel megy a Discordra, az eredeti név és a GPS nem', async () => {
    const n = net();
    try {
        const r = await send(jpeg(100, 80, { app1: true, com: true, trailing: true }));
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.match(r.body.ref, /^KP-[2-9A-HJKMNP-TV-Z]{8}$/);
        const hook = n.calls.find((c) => c.url.startsWith('https://discord.com/'));
        assert.ok(hook.init.body instanceof FormData);
        const payload = JSON.parse(hook.init.body.get('payload_json'));
        const file = hook.init.body.get('files[0]');
        assert.match(file.name, /^kep-[0-9a-f]{12}\.jpg$/);
        assert.equal(payload.embeds[0].image.url, 'attachment://' + file.name);
        assert.deepEqual(payload.allowed_mentions, { parse: [] });
        const bytes = Buffer.from(await file.arrayBuffer());
        for (const t of ['GPS', 'TitkosTelefon', 'TITKOS']) assert.ok(!bytes.includes(Buffer.from(t)), t);
        const all = JSON.stringify(payload) + file.name;
        assert.ok(!all.includes('TITKOS_nev') && !all.includes('IMG_2024'), 'az eredeti fájlnév nem kerül tovább');
        assert.ok(payload.embeds[0].fields.some((f) => f.value.includes('`' + r.body.ref + '`')));
    } finally { n.restore(); }
});

test('a végpont elutasítja: hiányzó kép, hamis kép, túl nagy fájl, hiányzó nyilatkozat; a hibás beküldés nem megy a Discordra', async () => {
    const n = net();
    try {
        assert.equal((await send(null)).status, 422);
        assert.equal((await send(Buffer.from('<svg onload=alert(1)>'.padEnd(80)))).status, 422);
        const big = Buffer.concat([jpeg(100, 80).subarray(0, 100), Buffer.alloc(4 * 1024 * 1024 + 10)]);
        const rBig = await send(big);
        assert.ok([413, 422].includes(rBig.status));
        const noRights = await send(jpeg(100, 80), { rights: undefined });
        assert.equal(noRights.status, 422);
        assert.ok(noRights.body.fields.rights);
        const noConsent = await send(jpeg(100, 80), { consent: 'false' });
        assert.equal(noConsent.status, 422);
        assert.equal(n.calls.filter((c) => c.url.startsWith('https://discord.com/')).length, 0);
    } finally { n.restore(); }
});

test('két fájl vagy rossz mezőnév nem fogadható el', async () => {
    const n = net();
    try {
        const fd = new FormData();
        for (const [k, v] of Object.entries({ rights: 'true', consent: 'true', privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: '9000' })) fd.append(k, v);
        fd.append('image', new Blob([jpeg(100, 80)]), 'a.jpg');
        fd.append('masik', new Blob([jpeg(100, 80)]), 'b.jpg');
        const req0 = new Request('https://femboy.hu/api/form/image', { method: 'POST', body: fd });
        const buf = Buffer.from(await req0.arrayBuffer());
        const res = await worker.fetch(new Request(req0.url, { method: 'POST', headers: { 'Content-Type': req0.headers.get('Content-Type'), 'Content-Length': String(buf.length) }, body: buf }), env());
        assert.equal(res.status, 422);
    } finally { n.restore(); }
});

test('képbeküldés: szigorúbb sebességkorlát (2 / 30 perc), IP-nként', async () => {
    const n = net();
    const m = new Map();
    const kv = { get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), put: async (k, v) => { m.set(k, v); } };
    try {
        const e = env({ REDDIT_CACHE: kv });
        const go = async () => {
            const req0 = upload(jpeg(100, 80));
            const buf = Buffer.from(await req0.arrayBuffer());
            const res = await worker.fetch(new Request(req0.url, { method: 'POST', headers: { 'Content-Type': req0.headers.get('Content-Type'), 'Content-Length': String(buf.length), 'CF-Connecting-IP': '198.51.100.77' }, body: buf }), e);
            return res.status;
        };
        assert.equal(await go(), 200);
        assert.equal(await go(), 200);
        assert.equal(await go(), 429);
    } finally { n.restore(); }
});
