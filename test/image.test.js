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
const kvMock = () => {
    const m = new Map();
    return { m, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
};
const env = (over) => Object.assign({
    ASSETS: { fetch: async () => new Response('nf', { status: 404 }) },
    DISCORD_WEBHOOK_IMAGE: HOOK, TURNSTILE_SECRET: 'titok', TURNSTILE_SITEKEY: 'kulcs', IMAGE_SUBMISSIONS: 'on',
    MOD_SECRET: 'egy-eleg-hosszu-moderatori-titok-1234', REDDIT_CACHE: kvMock(),
}, over || {});

function net() {
    const calls = [];
    const orig = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        const u = String(url);
        calls.push({ url: u, init });
        if (u.startsWith('https://challenges.cloudflare.com/')) return new Response(JSON.stringify({ success: new URLSearchParams(init.body).get('response') === 'jo-token-1234567890', hostname: 'femboy.hu', action: 'image' }), { status: 200 });
        if (u.startsWith('https://discord.com/')) return new Response(JSON.stringify({ id: '999000111222333444' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        throw new Error('váratlan hívás: ' + u);
    };
    return { calls, restore: () => { globalThis.fetch = orig; } };
}

const GOOD = { nick: 'Cica', caption: 'Egy szép kép', category: 'outfits', link: 'https://www.instagram.com/cica_valaki/?igsh=TRACKING', sfw: 'true', rights: 'true', consent: 'true' };

async function send(file, over, e, ip) {
    const fd = new FormData();
    const fields = Object.assign({}, GOOD, { privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: '9000' }, over || {});
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) fd.append(k, v);
    if (file) fd.append('image', new Blob([file], { type: 'image/jpeg' }), 'IMG_20241201_TITKOS_nev.jpg');
    const req0 = new Request('https://femboy.hu/api/form/image', { method: 'POST', body: fd });
    const buf = Buffer.from(await req0.arrayBuffer());
    const req = new Request(req0.url, { method: 'POST', headers: { 'Content-Type': req0.headers.get('Content-Type'), 'Content-Length': String(buf.length), 'CF-Connecting-IP': ip || '203.0.113.' + Math.floor(Math.random() * 200) }, body: buf });
    const res = await worker.fetch(req, e || env());
    return { status: res.status, body: await res.json() };
}
const discordCalls = (n) => n.calls.filter((c) => c.url.startsWith('https://discord.com/'));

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

test('moderátori titok (vagy KV) nélkül nem lesz "kész": a kép nem kerülhet olyan csatornára, ahol nincs mód jóváhagyni', async () => {
    for (const over of [{ MOD_SECRET: undefined }, { MOD_SECRET: 'rovid' }, { REDDIT_CACHE: undefined }]) {
        const cfg = await (await worker.fetch(new Request('https://femboy.hu/api/form/config'), env(over))).json();
        assert.equal(cfg.ready.image, false);
    }
});

test('bekapcsolva: spoileres, véletlen nevű, megtisztított kép megy a Discordra; az eredeti név, GPS és a követőparaméter nem', async () => {
    const n = net();
    const e = env();
    try {
        const r = await send(jpeg(100, 80, { app1: true, com: true, trailing: true }), {}, e);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.match(r.body.ref, /^KP-[2-9A-HJKMNP-TV-Z]{8}$/);
        const hook = discordCalls(n)[0];
        assert.ok(hook.url.endsWith('?wait=true'));
        assert.ok(hook.init.body instanceof FormData);
        const payload = JSON.parse(hook.init.body.get('payload_json'));
        const file = hook.init.body.get('files[0]');
        assert.match(file.name, /^SPOILER_kep-[0-9a-f]{12}\.jpg$/);
        assert.equal(payload.embeds[0].image, undefined, 'az embedben nincs kép: csak a spoileres melléklet');
        assert.deepEqual(payload.allowed_mentions, { parse: [] });
        const bytes = Buffer.from(await file.arrayBuffer());
        for (const t of ['GPS', 'TitkosTelefon', 'TITKOS']) assert.ok(!bytes.includes(Buffer.from(t)), t);
        const all = JSON.stringify(payload) + file.name;
        assert.ok(!all.includes('TITKOS_nev') && !all.includes('IMG_2024'), 'az eredeti fájlnév nem kerül tovább');
        assert.ok(all.includes('<https://www.instagram.com/cica_valaki>'), 'a link normalizált');
        assert.ok(!all.includes('TRACKING') && !all.includes('igsh'), 'a követőparaméter eldobva');
        assert.match(payload.content, /\/api\/mod\/approve\?ref=KP-/);
        assert.match(payload.content, /\/api\/mod\/reject\?ref=KP-/);
        assert.match(payload.content, /\/api\/mod\/ban\?ref=KP-/);
        // a függő beküldés a KV-ban, a Discord-üzenet azonosítójával
        const pend = JSON.parse(e.REDDIT_CACHE.m.get('gallery:pend:' + r.body.ref));
        assert.deepEqual([pend.mid, pend.cat, pend.nick, pend.link], ['999000111222333444', 'outfits', 'Cica', 'https://www.instagram.com/cica_valaki']);
    } finally { n.restore(); }
});

test('a végpont elutasítja: hiányzó kép, hamis kép, túl nagy fájl, hiányzó nyilatkozat (SFW is); a hibás beküldés nem megy a Discordra', async () => {
    const n = net();
    try {
        assert.equal((await send(null)).status, 422);
        assert.equal((await send(Buffer.from('<svg onload=alert(1)>'.padEnd(80)))).status, 422);
        const big = Buffer.concat([jpeg(100, 80).subarray(0, 100), Buffer.alloc(4 * 1024 * 1024 + 10)]);
        assert.ok([413, 422].includes((await send(big)).status));
        for (const k of ['sfw', 'rights', 'consent']) {
            const r = await send(jpeg(100, 80), { [k]: undefined });
            assert.equal(r.status, 422, k);
            assert.ok(r.body.fields[k], k + ' hibaüzenete');
        }
        assert.equal((await send(jpeg(100, 80), { sfw: 'false' })).status, 422);
        assert.equal((await send(jpeg(100, 80), { category: undefined })).status, 422, 'a kategória kötelező');
        assert.equal((await send(jpeg(100, 80), { category: 'nsfw' })).status, 422, 'csak a felsorolt kategóriák');
        assert.equal(discordCalls(n).length, 0);
    } finally { n.restore(); }
});

test('hivatkozás: csak egy reddit/instagram/x link, https, paraméterek nélkül; más gazda, két link, főoldal elutasítva', async () => {
    const n = net();
    try {
        for (const bad of ['https://evil.example/x', 'https://instagram.com.evil.example/a', 'javascript:alert(1)', 'https://reddit.com/r/a https://x.com/b', 'https://x.com/', 'https://user:pw@x.com/a', 'https://x.com:8443/a']) {
            const r = await send(jpeg(100, 80), { link: bad });
            assert.equal(r.status, 422, bad);
            assert.ok(r.body.fields.link, bad);
        }
        const ok = await send(jpeg(100, 80), { link: 'twitter.com/valaki/status/1?s=20#x' });
        assert.equal(ok.status, 200);
        const payload = JSON.parse(discordCalls(n)[0].init.body.get('payload_json'));
        assert.ok(JSON.stringify(payload).includes('<https://x.com/valaki/status/1>'));
        const none = await send(jpeg(100, 80), { link: '' });
        assert.equal(none.status, 200);
    } finally { n.restore(); }
});

test('szűrő: NSFW / gyermekvédelmi szöveg a becenévben, leírásban vagy linkben elutasítva, semmi nem megy a Discordra', async () => {
    const n = net();
    try {
        for (const over of [{ caption: 'ez egy nsfw kép' }, { nick: 'p.o.r.n' }, { caption: 'N5FW tartalom' }, { link: 'https://www.reddit.com/r/nsfw_gifs/comments/abc' }, { caption: 'meztelen' }]) {
            const r = await send(jpeg(100, 80), over);
            assert.equal(r.status, 422, JSON.stringify(over));
            assert.equal(r.body.code, 'content_rules');
        }
        assert.equal(discordCalls(n).length, 0);
        // ártalmatlan szövegek átmennek (nincs téves találat)
        for (const caption of ['Pasztell outfit a Pride-on', 'Essex-i kirándulás', 'Cosplay a hétvégén 😊']) {
            assert.equal((await send(jpeg(100, 80), { caption })).status, 200, caption);
        }
    } finally { n.restore(); }
});

test('letiltás: gyermekvédelmi találat után az IP 24 órára ki van zárva a képbeküldésből (az IP csak lenyomatként él)', async () => {
    const n = net();
    const e = env();
    try {
        const ip = '198.51.100.55';
        const hit = await send(jpeg(100, 80), { caption: 'preteen' }, e, ip);
        assert.equal(hit.status, 422);
        const after = await send(jpeg(100, 80), {}, e, ip);
        assert.equal(after.status, 429);
        assert.equal(after.body.code, 'blocked');
        assert.equal((await send(jpeg(100, 80), {}, e, '198.51.100.56')).status, 200, 'másik IP-t nem érinti');
        const keys = [...e.REDDIT_CACHE.m.keys()].join(' ');
        assert.ok(!keys.includes(ip), 'az IP nem szerepel a kulcsban');
        const val = [...e.REDDIT_CACHE.m.entries()].filter(([k]) => k.startsWith('strike:')).map(([, v]) => v).join(' ');
        assert.ok(!val.includes('preteen'), 'a tartalmat nem tároljuk');
    } finally { n.restore(); }
});

test('moderátori IP-tiltás: a beküldő hálózati lenyomata csak kulcsolt hash, a tiltás blokkolja a következő beküldést, a feloldás visszaadja', async () => {
    const n = net();
    const e = env();
    try {
        const ip = '198.51.100.77';
        const r = await send(jpeg(100, 80), {}, e, ip);
        assert.equal(r.status, 200);
        const ipRec = e.REDDIT_CACHE.m.get('gallery:ip:' + r.body.ref);
        assert.match(JSON.parse(ipRec).h, /^[0-9a-f]{32}$/);
        assert.ok(!ipRec.includes(ip) && ![...e.REDDIT_CACHE.m.keys()].join(' ').includes(ip), 'az IP nyersen nem kerül tárolásra');
        const modPost = async (action, extra) => {
            const gal = await import('../src/gallery.js');
            const sig = new URL(await gal.modLink(e, 'https://femboy.hu', action, r.body.ref)).searchParams.get('sig');
            const body = new URLSearchParams(Object.assign({ ref: r.body.ref, sig }, extra || {})).toString();
            return worker.fetch(new Request('https://femboy.hu/api/mod/' + action, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://femboy.hu', 'Content-Length': String(body.length) }, body }), e);
        };
        assert.equal((await modPost('ban', { days: '7' })).status, 200);
        const blocked = await send(jpeg(100, 80), {}, e, ip);
        assert.equal(blocked.status, 429);
        assert.equal(blocked.body.code, 'blocked');
        assert.equal((await send(jpeg(100, 80), {}, e, '198.51.100.78')).status, 200, 'másik IP-t nem érinti');
        assert.equal((await modPost('lift')).status, 200);
        assert.equal((await send(jpeg(100, 80), {}, e, ip)).status, 200, 'a feloldás után újra küldhet');
    } finally { n.restore(); }
});

test('rossz mezőnév (nem "image") nem fogadható el, akkor sem, ha mellette érvényes kép is van', async () => {
    const n = net();
    try {
        const fd = new FormData();
        for (const [k, v] of Object.entries(Object.assign({}, GOOD, { privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: '9000' }))) fd.append(k, v);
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
    try {
        const e = env();
        const ip = '198.51.100.77';
        assert.equal((await send(jpeg(100, 80), {}, e, ip)).status, 200);
        assert.equal((await send(jpeg(100, 80), {}, e, ip)).status, 200);
        assert.equal((await send(jpeg(100, 80), {}, e, ip)).status, 429);
    } finally { n.restore(); }
});

test('opcionális AI-előszűrés: "unsafe" elutasít és letilt, "safe" jelzi a moderátornak, hiba/hiányzó binding esetén a moderátor dönt', async () => {
    const n = net();
    try {
        const mk = (answer) => env({ IMAGE_AI_SCREEN: 'on', AI: { run: async () => { if (answer === 'ERR') throw new Error('x'); return { description: answer }; } } });
        const bad = await send(jpeg(100, 80), {}, mk('UNSAFE'), '198.51.100.90');
        assert.equal(bad.status, 422);
        assert.equal(bad.body.code, 'content_rules');
        assert.equal(discordCalls(n).length, 0);
        const ok = await send(jpeg(100, 80), {}, mk('SAFE'));
        assert.equal(ok.status, 200);
        assert.match(JSON.parse(discordCalls(n)[0].init.body.get('payload_json')).embeds[0].fields.map((f) => f.value).join(' '), /nem jelzett problémát/);
        assert.equal((await send(jpeg(100, 80), {}, mk('ERR'))).status, 200, 'AI-hiba nem akadályoz, az ember dönt');
        assert.equal((await send(jpeg(100, 80), {}, env({ IMAGE_AI_SCREEN: 'on' }))).status, 200, 'binding nélkül kihagyja');
    } finally { n.restore(); }
});

// ---------- Több képes poszt ----------
async function sendMany(files, over, e) {
    const fd = new FormData();
    const fields = Object.assign({}, GOOD, { privacy_read: READ(), captcha: 'jo-token-1234567890', website: '', fill_ms: '9000' }, over || {});
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) fd.append(k, v);
    files.forEach((f, i) => fd.append('image', new Blob([f]), `a${i}.jpg`));
    const req0 = new Request('https://femboy.hu/api/form/image', { method: 'POST', body: fd });
    const buf = Buffer.from(await req0.arrayBuffer());
    const res = await worker.fetch(new Request(req0.url, { method: 'POST', headers: { 'Content-Type': req0.headers.get('Content-Type'), 'Content-Length': String(buf.length), 'CF-Connecting-IP': '203.0.113.' + Math.floor(Math.random() * 200) }, body: buf }), e || env());
    return { status: res.status, body: await res.json() };
}

test('galériaposzt: legfeljebb 3 kép, mind megtisztítva és spoileresen, egyetlen Discord-üzenetben', async () => {
    const n = net();
    const e = env();
    try {
        const r = await sendMany([jpeg(100, 80, { app1: true }), png(90, 90, { before: [chunk('tEXt', Buffer.from('Author\0Valaki'))] }), webp(80, 80, { exif: true })], {}, e);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(discordCalls(n).length, 1, 'egy üzenet');
        const hook = discordCalls(n)[0];
        const payload = JSON.parse(hook.init.body.get('payload_json'));
        assert.equal(payload.attachments.length, 3);
        const names = [0, 1, 2].map((i) => hook.init.body.get('files[' + i + ']').name);
        assert.deepEqual(names.map((x) => x.split('.').pop()), ['jpg', 'png', 'webp']);
        assert.ok(names.every((x) => /^SPOILER_kep-[0-9a-f]{12}\./.test(x)));
        assert.equal(new Set(names).size, 3);
        for (let i = 0; i < 3; i++) {
            const bytes = Buffer.from(await hook.init.body.get('files[' + i + ']').arrayBuffer());
            for (const t of ['GPS', 'Valaki']) assert.ok(!bytes.includes(Buffer.from(t)), t);
        }
        assert.match(payload.embeds[0].fields.map((f) => f.name + f.value).join(' '), /Fájlok \(3 kép\)/);
        assert.equal(JSON.parse(e.REDDIT_CACHE.m.get('gallery:pend:' + r.body.ref)).n, 3);
    } finally { n.restore(); }
});

test('galériaposzt: 0 vagy 4 kép, túl nagy összméret, vagy egy hibás kép a többi között elutasítva; semmi nem megy ki', async () => {
    const n = net();
    try {
        assert.equal((await sendMany([])).status, 422);
        assert.equal((await sendMany([jpeg(100, 80), jpeg(100, 80), jpeg(100, 80), jpeg(100, 80)])).status, 422, '4 kép');
        const pad = (b, extra) => Buffer.concat([b, Buffer.alloc(extra)]);
        const big = pad(jpeg(100, 80), 3 * 1024 * 1024);
        assert.ok([413, 422].includes((await sendMany([big, big, big])).status), 'összesen 9 MB');
        assert.equal((await sendMany([jpeg(100, 80), Buffer.from('<svg onload=alert(1)>'.padEnd(80))])).status, 422, 'egy hamis kép a jók között');
        assert.equal(discordCalls(n).length, 0);
    } finally { n.restore(); }
});

test('galériaposzt: a képi előszűrés minden képre lefut, egyetlen "unsafe" az egész beküldést elutasítja', async () => {
    const n = net();
    try {
        let calls = 0;
        const e = env({ IMAGE_AI_SCREEN: 'on', AI: { run: async () => ({ description: ++calls === 2 ? 'UNSAFE' : 'SAFE' }) } });
        const r = await sendMany([jpeg(100, 80), jpeg(100, 80), jpeg(100, 80)], {}, e);
        assert.equal(r.status, 422);
        assert.equal(calls, 2, 'a második kép után megáll');
        assert.equal(discordCalls(n).length, 0);
    } finally { n.restore(); }
});
