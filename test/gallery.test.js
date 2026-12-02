// Moderátori jóváhagyás (aláírt linkek) és a nyilvános közösségi galéria-lista (src/gallery.js, src/moderation.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

let worker, mod, gal;
test.before(async () => {
    worker = (await import('../src/index.js')).default;
    mod = await import('../src/moderation.js');
    gal = await import('../src/gallery.js');
});

const HOOK = 'https://discord.com/api/webhooks/323456789012345678/abcDEF_ghi-JKL';
const SECRET = 'egy-eleg-hosszu-moderatori-titok-1234';
const kvMock = () => {
    const m = new Map(); const writes = [];
    return { m, writes, get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { writes.push(k); m.set(k, v); }, delete: async (k) => { m.delete(k); } };
};
const env = (over) => Object.assign({ ASSETS: { fetch: async () => new Response('nf', { status: 404 }) }, DISCORD_WEBHOOK_IMAGE: HOOK, MOD_SECRET: SECRET, REDDIT_CACHE: kvMock() }, over || {});
const REF = 'KP-7K3M9QXD';
const MID = '999000111222333444';
const seed = (e, rec) => e.REDDIT_CACHE.m.set('gallery:pend:' + REF, JSON.stringify(Object.assign({ mid: MID, cat: 'art', nick: 'Cica', caption: 'Szép <b>kép</b>', link: 'https://x.com/cica/status/1', ts: 1 }, rec || {})));

function discord(handler) {
    const calls = [];
    const orig = globalThis.fetch;
    globalThis.fetch = async (url, init) => { calls.push({ url: String(url), method: (init && init.method) || 'GET', body: init && init.body }); return handler(String(url), init || {}); };
    return { calls, restore: () => { globalThis.fetch = orig; } };
}
const ok = () => new Response(null, { status: 204 });
const link = async (e, action, ref = REF) => new URL(await gal.modLink(e, 'https://femboy.hu', action, ref));
const get = (e, u) => worker.fetch(new Request(u), e);
const post = (e, action, ref, sig, headers) => {
    const body = new URLSearchParams({ ref, sig }).toString();
    return worker.fetch(new Request('https://femboy.hu/api/mod/' + action, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://femboy.hu', 'Content-Length': String(body.length) }, headers || {}), body }), e);
};

// ---------- Szűrők és hivatkozás ----------
test('screenText: a nyilvánvaló NSFW / gyermekvédelmi minták fennakadnak, az ártalmatlan szövegek nem', () => {
    const hit = (s) => mod.screenText([s]);
    assert.equal(hit('NSFW').severity, 'nsfw');
    assert.equal(hit('n s f w').severity, 'nsfw');
    assert.equal(hit('Hentai fanart').severity, 'nsfw');
    assert.equal(hit('P0rn').severity, 'nsfw', 'leet');
    assert.equal(hit('MEZTELEN').severity, 'nsfw', 'ékezetmentes, nagybetű');
    assert.equal(hit('csak 18+').severity, 'nsfw');
    assert.equal(hit('loli').severity, 'child');
    assert.equal(hit('kiskorú meztelen').severity, 'child', 'kiskorú + szexuális szó együtt');
    assert.equal(hit('child nude').severity, 'child');
    assert.equal(hit('o.n.l.y.f.a.n.s').severity, 'nsfw');
    for (const fine of ['Pasztell outfit', 'Essex és Sussex', 'unisex póló', 'cosplay', 'A gyerekek játszanak a parkban', 'Pride menet Budapesten', 'kispolgár', 'Szörnyeteg macska 😺', 'csip-csup']) {
        assert.equal(mod.screenText([fine]).ok, true, fine);
    }
});

test('normalizeLink: csak reddit / instagram / x, https, főoldal és paraméterek nélkül', () => {
    const n = (s) => mod.normalizeLink(s);
    assert.deepEqual(n('https://old.reddit.com/r/femboy/comments/abc/cim/?utm_source=x'), { value: 'https://www.reddit.com/r/femboy/comments/abc/cim', platform: 'reddit' });
    assert.deepEqual(n('instagram.com/valaki/'), { value: 'https://www.instagram.com/valaki', platform: 'instagram' });
    assert.deepEqual(n('http://twitter.com/valaki/status/5?s=20'), { value: 'https://x.com/valaki/status/5', platform: 'x' });
    assert.deepEqual(n('https://redd.it/abc123'), { value: 'https://redd.it/abc123', platform: 'reddit' });
    assert.deepEqual(n(''), { value: '', platform: '' });
    for (const bad of ['https://reddit.com.evil.com/a', 'https://evilreddit.com/a', 'ftp://x.com/a', 'https://x.com', 'https://x.com/a https://x.com/b', 'https://a@x.com/b', 'https://x.com:444/a', 'https://tiktok.com/@a', 'https://instagram.com/a"onmouseover=1']) {
        assert.ok(n(bad).error, bad);
    }
});

// ---------- Moderátori linkek ----------
test('aláírás: az akcióhoz és az azonosítóhoz kötött, hamisítva vagy átvíve érvénytelen; semmi nem fut le a KV-olvasás előtt', async () => {
    const e = env(); seed(e);
    const a = await link(e, 'approve');
    const r1 = await get(e, a.href);
    assert.equal(r1.status, 200);
    // más akció aláírása nem jó
    const reject = await link(e, 'reject');
    const wrong = new URL(a.href); wrong.pathname = '/api/mod/reject';
    assert.equal((await get(e, wrong.href)).status, 403);
    // módosított azonosító / aláírás
    const t = new URL(a.href); t.searchParams.set('ref', 'KP-AAAAAAAA');
    assert.equal((await get(e, t.href)).status, 403);
    const t2 = new URL(a.href); t2.searchParams.set('sig', '0'.repeat(32));
    assert.equal((await get(e, t2.href)).status, 403);
    assert.notEqual(reject.searchParams.get('sig'), a.searchParams.get('sig'));
    // másik titokkal készült aláírás
    const other = await gal.modLink(env({ MOD_SECRET: 'masik-eleg-hosszu-titok-0123456789' }), 'https://femboy.hu', 'approve', REF);
    assert.equal((await get(e, other)).status, 403);
    // nincs beállított titok: a moderáció nem működik
    assert.equal((await get(env({ MOD_SECRET: undefined }), a.href)).status, 503);
});

test('GET csak megerősítő oldalt ad (nem módosít), a tartalom HTML-escape-elt, a válasz no-store + noindex, saját CSP-vel', async () => {
    const e = env(); seed(e);
    const d = discord(() => ok());
    try {
        const r = await get(e, (await link(e, 'approve')).href);
        const html = await r.text();
        assert.ok(html.includes('Szép &lt;b&gt;kép&lt;/b&gt;') && !html.includes('<b>kép</b>'));
        assert.equal(r.headers.get('Cache-Control'), 'no-store');
        assert.equal(r.headers.get('Referrer-Policy'), 'same-origin', 'különben az űrlap-POST Origin-je „null” lenne');
        assert.match(r.headers.get('X-Robots-Tag'), /noindex/);
        assert.match(r.headers.get('Content-Security-Policy'), /default-src 'none'/);
        assert.equal(d.calls.length, 0, 'a GET nem hív Discordot');
        assert.equal(e.REDDIT_CACHE.writes.length, 0, 'és nem ír KV-t');
        assert.ok(e.REDDIT_CACHE.m.has('gallery:pend:' + REF));
    } finally { d.restore(); }
});

test('POST: azonos eredet kell; jóváhagyáskor bekerül a listába, a Discord-üzenet átíródik "Levétel" linkkel', async () => {
    const e = env(); seed(e);
    const d = discord(() => ok());
    try {
        const sig = (await link(e, 'approve')).searchParams.get('sig');
        assert.equal((await post(e, 'approve', REF, sig, { Origin: 'https://evil.example' })).status, 403);
        const noOrigin = new Request('https://femboy.hu/api/mod/approve', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ref: REF, sig }).toString() });
        assert.equal((await worker.fetch(noOrigin, e)).status, 403);
        // Origin: null (no-referrer mellett a böngésző ezt küldi): csak Sec-Fetch-Site: same-origin esetén fogadjuk el
        assert.equal((await post(e, 'approve', REF, sig, { Origin: 'null', 'Sec-Fetch-Site': 'cross-site' })).status, 403);
        assert.equal((await post(e, 'approve', REF, sig, { Origin: 'null' })).status, 403);
        assert.equal(e.REDDIT_CACHE.m.has('gallery:index'), false, 'a tiltott kérés nem módosított semmit');
        const viaFetchMeta = await post(e, 'approve', REF, sig, { Origin: 'null', 'Sec-Fetch-Site': 'same-origin' });
        assert.equal(viaFetchMeta.status, 200);
        seed(e); await post(e, 'remove', REF, (await link(e, 'remove')).searchParams.get('sig'), { Origin: 'https://femboy.hu' });
        seed(e);
        const r = await post(e, 'approve', REF, sig);
        assert.equal(r.status, 200);
        const idx = JSON.parse(e.REDDIT_CACHE.m.get('gallery:index'));
        assert.equal(idx.length, 1);
        assert.deepEqual([idx[0].ref, idx[0].mid, idx[0].cat], [REF, MID, 'art']);
        assert.match(idx[0].id, /^[0-9a-f]{12}$/);
        assert.ok(!idx[0].id.includes(REF.slice(3)), 'a nyilvános azonosító nem a beküldői azonosító');
        assert.equal(e.REDDIT_CACHE.m.has('gallery:pend:' + REF), false);
        const patch = d.calls.find((c) => c.method === 'PATCH');
        assert.ok(patch.url.endsWith('/messages/' + MID));
        assert.match(JSON.parse(patch.body).content, /\/api\/mod\/remove\?ref=KP-7K3M9QXD&sig=[0-9a-f]{32}/);
        assert.deepEqual(JSON.parse(patch.body).allowed_mentions, { parse: [] });
        // kétszer már nem hajtható végre (kint van)
        assert.equal((await post(e, 'approve', REF, sig)).status, 409);
    } finally { d.restore(); }
});

test('elutasítás: a Discord-üzenet és a függő adat is törlődik; levétel: kikerül a listából, a kép törlődik a Discordról', async () => {
    const e = env(); seed(e);
    const d = discord(() => ok());
    try {
        const rj = (await link(e, 'reject')).searchParams.get('sig');
        assert.equal((await post(e, 'reject', REF, rj)).status, 200);
        assert.ok(d.calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/messages/' + MID)));
        assert.equal(e.REDDIT_CACHE.m.has('gallery:pend:' + REF), false);
        assert.equal((await post(e, 'reject', REF, rj)).status, 404, 'már feldolgozva');

        seed(e);
        await post(e, 'approve', REF, (await link(e, 'approve')).searchParams.get('sig'));
        d.calls.length = 0;
        const rm = (await link(e, 'remove')).searchParams.get('sig');
        assert.equal((await post(e, 'remove', REF, rm)).status, 200);
        assert.deepEqual(JSON.parse(e.REDDIT_CACHE.m.get('gallery:index')), []);
        assert.ok(d.calls.some((c) => c.method === 'DELETE'));
        // jóváhagyatlan képre a "levétel" nem alkalmazható
        seed(e);
        assert.equal((await post(e, 'remove', REF, rm)).status, 409);
    } finally { d.restore(); }
});

// ---------- Nyilvános lista ----------
const cdn = (ex) => `https://cdn.discordapp.com/attachments/1/2/SPOILER_kep-abc.jpg?ex=${ex.toString(16)}&is=aa&hm=bb`;
const nowSec = () => Math.floor(Date.now() / 1000);
async function approved(e, extra) {
    seed(e, extra);
    await post(e, 'approve', REF, (await link(e, 'approve')).searchParams.get('sig'));
}

test('/api/gallery: friss Discord-URL-ekkel, csak a szükséges mezőkkel; a beküldői azonosító, az üzenetazonosító nem szivárog', async () => {
    const e = env();
    const d0 = discord(() => ok());
    await approved(e); d0.restore();
    const d = discord((u) => (u.includes('/messages/') ? new Response(JSON.stringify({ attachments: [{ url: cdn(nowSec() + 86400) }] }), { status: 200 }) : ok()));
    try {
        const r = await get(e, 'https://femboy.hu/api/gallery');
        assert.equal(r.status, 200);
        assert.match(r.headers.get('Cache-Control'), /max-age=300/);
        const j = await r.json();
        assert.equal(j.items.length, 1);
        const it = j.items[0];
        assert.deepEqual(Object.keys(it).sort(), ['caption', 'cat', 'id', 'link', 'nick', 'ts', 'urls']);
        assert.equal(it.link.platform, 'x');
        assert.ok(it.urls.length === 1 && it.urls[0].startsWith('https://cdn.discordapp.com/'));
        const raw = JSON.stringify(j);
        assert.ok(!raw.includes('KP-7K3M9QXD') && !raw.includes(MID));
        // a feloldott URL a KV-ban egyetlen kulcson él (kevés írás)
        assert.ok(e.REDDIT_CACHE.m.has('gallery:urls'));
    } finally { d.restore(); }
});

test('/api/gallery: lejárt vagy idegen gazdájú URL-t nem ad ki; hiba esetén üres lista, nem hiba', async () => {
    for (const att of [{ url: cdn(nowSec() - 100) }, { url: 'https://evil.example/a.jpg' }, { url: 'http://cdn.discordapp.com/a.jpg' }, null]) {
        const e = env();
        const d0 = discord(() => ok()); await approved(e); d0.restore();
        const d = discord((u) => (u.includes('/messages/') ? new Response(JSON.stringify({ attachments: att ? [att] : [] }), { status: 200 }) : ok()));
        try {
            const j = await (await get(e, 'https://femboy.hu/api/gallery')).json();
            assert.deepEqual(j.items, [], JSON.stringify(att));
        } finally { d.restore(); }
    }
    const e = env();
    const j = await (await get(e, 'https://femboy.hu/api/gallery')).json();
    assert.deepEqual(j.items, []);
    assert.equal((await get(env({ REDDIT_CACHE: undefined }), 'https://femboy.hu/api/gallery')).status, 200);
    assert.equal((await worker.fetch(new Request('https://femboy.hu/api/gallery', { method: 'POST' }), e)).status, 405);
});

test('ingyenes keret: egy kérés legfeljebb 20 Discord-lekérdezést indít, és a feloldott URL-eket újra használja', async () => {
    const e = env();
    const list = [];
    for (let i = 0; i < 30; i++) list.push({ id: 'id' + String(i).padStart(10, '0'), ref: 'KP-AAAAAAA' + 'ABCDEFGHJKMNPQRSTVWXYZ'[i % 22], mid: String(100000 + i), cat: 'art', nick: '', caption: '', link: '', ts: i });
    e.REDDIT_CACHE.m.set('gallery:index', JSON.stringify(list));
    const d = discord((u) => (u.includes('/messages/') ? new Response(JSON.stringify({ attachments: [{ url: cdn(nowSec() + 86400) }] }), { status: 200 }) : ok()));
    try {
        await get(e, 'https://femboy.hu/api/gallery');
        assert.ok(d.calls.length <= 20, 'alkérések: ' + d.calls.length);
        assert.equal(e.REDDIT_CACHE.writes.filter((k) => k === 'gallery:urls').length, 1, 'egyetlen KV-írás');
    } finally { d.restore(); }
});

test('expiryOf: a Discord-URL ex paraméterét hexadecimálisként értelmezi', () => {
    assert.equal(gal._internals.expiryOf('https://cdn.discordapp.com/a.jpg?ex=65f2a3b0&is=1'), 0x65f2a3b0);
    assert.equal(gal._internals.expiryOf('https://cdn.discordapp.com/a.jpg'), 0);
});

test('többképes poszt (legfeljebb 3): minden kép friss URL-lel jön, egy hibás URL az egész posztot kihagyja', async () => {
    const mk = (n, urls) => {
        const e = env();
        const d0 = discord(() => ok());
        return { e, d0, n, urls };
    };
    // 3 képes poszt
    {
        const e = env();
        const d0 = discord(() => ok()); await approved(e, { n: 3 }); d0.restore();
        const idx = JSON.parse(e.REDDIT_CACHE.m.get('gallery:index'));
        assert.equal(idx[0].n, 3);
        const atts = [1, 2, 3].map((i) => ({ url: cdn(nowSec() + 86400).replace('/2/', '/' + (i + 10) + '/') }));
        const d = discord((u) => (u.includes('/messages/') ? new Response(JSON.stringify({ attachments: atts }), { status: 200 }) : ok()));
        try {
            const j = await (await get(e, 'https://femboy.hu/api/gallery')).json();
            assert.equal(j.items.length, 1);
            assert.equal(j.items[0].urls.length, 3);
            assert.equal(d.calls.length, 1, 'egy üzenet-lekérdezés elég az összes képhez');
        } finally { d.restore(); }
    }
    // a 4. melléklet (ha valaki kézzel hozzátenne) nem jelenik meg, a beküldött darabszám a mérvadó
    {
        const e = env();
        const d0 = discord(() => ok()); await approved(e, { n: 2 }); d0.restore();
        const atts = [1, 2, 3, 4].map(() => ({ url: cdn(nowSec() + 86400) }));
        const d = discord((u) => (u.includes('/messages/') ? new Response(JSON.stringify({ attachments: atts }), { status: 200 }) : ok()));
        try {
            const j = await (await get(e, 'https://femboy.hu/api/gallery')).json();
            assert.equal(j.items[0].urls.length, 2);
        } finally { d.restore(); }
    }
    // egy lejárt URL az egész posztot kihagyja
    {
        const e = env();
        const d0 = discord(() => ok()); await approved(e, { n: 2 }); d0.restore();
        const atts = [{ url: cdn(nowSec() + 86400) }, { url: cdn(nowSec() - 5) }];
        const d = discord((u) => (u.includes('/messages/') ? new Response(JSON.stringify({ attachments: atts }), { status: 200 }) : ok()));
        try {
            assert.deepEqual((await (await get(e, 'https://femboy.hu/api/gallery')).json()).items, []);
        } finally { d.restore(); }
    }
    // a régi, egyképes gyorsítótár-formátum is érvényes marad
    {
        const e = env();
        const d0 = discord(() => ok()); await approved(e); d0.restore();
        e.REDDIT_CACHE.m.set('gallery:urls', JSON.stringify({ [REF]: { url: cdn(nowSec() + 86400), exp: nowSec() + 3600 } }));
        const d = discord(() => { throw new Error('nem kellene hívni'); });
        try {
            const j = await (await get(e, 'https://femboy.hu/api/gallery')).json();
            assert.equal(j.items.length, 1, 'a régi formátum is megjelenik, amíg a frissítés nem sikerül');
            assert.equal(j.items[0].urls.length, 1);
        } finally { d.restore(); }
    }
});
