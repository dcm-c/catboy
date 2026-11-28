// A főoldali kiemelt Reddit-poszt: a Worker /api/reddit/featured végpontja és a kliens véletlenszerű választása.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pub = path.join(__dirname, '..', 'public');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(pub, rel), 'utf8'));

let worker;
test.before(async () => { worker = (await import('../src/index.js')).default; });

// Eszköz-szolgáltató utánzat: a valódi adatfájlokat adja, felülírható
function envWith(over) {
    const files = Object.assign({
        '/data/reddit_backup.json': readJson('data/reddit_backup.json'),
        '/data/hidden_posts.json': readJson('data/hidden_posts.json'),
        '/data/featured_posts.json': readJson('data/featured_posts.json'),
    }, over || {});
    return {
        ASSETS: { fetch: async (req) => {
            const p = new URL(req.url).pathname;
            return p in files ? new Response(JSON.stringify(files[p]), { headers: { 'Content-Type': 'application/json' } }) : new Response('nf', { status: 404 });
        } },
    };
}
const get = (p, env, method) => worker.fetch(new Request('https://femboy.hu' + p, { method: method || 'GET' }), env);

// Kis nyers Reddit-lista a pontos viselkedés vizsgálatához
function listing(posts) { return { kind: 'Listing', data: { children: posts.map((p) => ({ data: p })) } }; }
function post(id, extra) {
    return Object.assign({ id, title: 'Poszt ' + id, author: 'valaki', permalink: `/r/MagyarFemboyCommunity/comments/${id}/x/`, created_utc: 1000 + parseInt(id.replace(/\D/g, '') || '0', 10), over_18: false,
        preview: { images: [{ source: { url: `https://preview.redd.it/${id}.jpg` }, resolutions: [{ url: `https://preview.redd.it/${id}-s.jpg` }] }] } }, extra || {});
}

test('csak a kiválasztott posztokat adja, kicsi válaszban, a teljes lista nélkül', async () => {
    const env = envWith();
    const cfg = readJson('data/featured_posts.json');
    const res = await get('/api/reddit/featured', env);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /json/);
    assert.match(res.headers.get('cache-control'), /max-age/);
    const data = await res.json();
    assert.equal(data.curated, true);
    assert.deepEqual(data.posts.map((p) => p.id).sort(), [...cfg.ids].sort());
    const full = await (await get('/api/reddit', env)).text();
    const small = JSON.stringify(data);
    assert.ok(small.length * 5 < full.length, `a kiemelt válasz (${small.length}) sokkal kisebb a teljesnél (${full.length})`);
    for (const p of data.posts) {
        assert.equal(p.images.length, 1);               // csak az első kép
        assert.ok(p.imageCount >= 1);
        assert.match(p.images[0].thumb, /^https:\/\/(preview|i|external-preview)\.redd/);
        assert.match(p.url, /^https:\/\/(www\.)?reddit\.com\//);
    }
});

test('a beállított kiemelt posztok mind léteznek, és nem tiltottak (nincs elavult azonosító)', async () => {
    const cfg = readJson('data/featured_posts.json');
    assert.ok(cfg.ids.length >= 1);
    const data = await (await get('/api/reddit/featured', envWith())).json();
    assert.equal(data.posts.length, new Set(cfg.ids).size, 'minden azonosítóhoz tartozik megjeleníthető poszt');
});

test('azonosító, t3_ előtag és teljes Reddit-link is megadható; ismétlődés és ismeretlen kiszűrve', async () => {
    const env = envWith({
        '/data/reddit_backup.json': listing([post('aaa111'), post('bbb222'), post('ccc333'), post('ddd444')]),
        '/data/featured_posts.json': { show: 2, ids: ['aaa111', 't3_BBB222', 'https://www.reddit.com/r/MagyarFemboyCommunity/comments/ccc333/valami/', 'aaa111', 'nincsilyen', '', 42, null] },
    });
    const data = await (await get('/api/reddit/featured', env)).json();
    assert.deepEqual(data.posts.map((p) => p.id).sort(), ['aaa111', 'bbb222', 'ccc333']);
    assert.equal(data.show, 2);
    assert.equal(data.curated, true);
});

test('egyszerű azonosító-lista is jó; a "show" korlátozott', async () => {
    const base = listing([post('aaa111'), post('bbb222')]);
    let data = await (await get('/api/reddit/featured', envWith({ '/data/reddit_backup.json': base, '/data/featured_posts.json': ['aaa111'] }))).json();
    assert.deepEqual(data.posts.map((p) => p.id), ['aaa111']); assert.equal(data.show, 1);
    for (const [show, want] of [[0, 1], [-3, 1], [3, 3], [99, 6], ['x', 1], [2.6, 3]]) {
        data = await (await get('/api/reddit/featured', envWith({ '/data/reddit_backup.json': base, '/data/featured_posts.json': { show, ids: ['aaa111'] } }))).json();
        assert.equal(data.show, want, String(show));
    }
});

test('NSFW, spoileres, tiltólistás kiemelt poszt nem jelenhet meg', async () => {
    const env = envWith({
        '/data/reddit_backup.json': listing([post('aaa111'), post('nsfw11', { over_18: true }), post('spoil1', { spoiler: true }), post('blk111'), post('gone11', { removed_by_category: 'moderator' })]),
        '/data/hidden_posts.json': ['blk111'],
        '/data/featured_posts.json': { ids: ['nsfw11', 'spoil1', 'blk111', 'gone11', 'aaa111'] },
    });
    const data = await (await get('/api/reddit/featured', env)).json();
    assert.deepEqual(data.posts.map((p) => p.id), ['aaa111']);
});

test('ha nincs érvényes kiemelés, a legfrissebb képes poszt a tartalék', async () => {
    const posts = listing([post('aaa111'), post('bbb999')]); // a második a frissebb (created_utc nagyobb)
    for (const cfg of [undefined, [], { ids: [] }, { ids: ['nincsilyen'] }, { ids: ['nsfw11'] }]) {
        const files = { '/data/reddit_backup.json': listing([post('aaa111'), post('bbb999'), post('nsfw11', { over_18: true })]) };
        if (cfg !== undefined) files['/data/featured_posts.json'] = cfg; else files['/data/featured_posts.json'] = null;
        const env = envWith(files);
        if (cfg === undefined) env.ASSETS.fetch = (orig => async (req) => new URL(req.url).pathname === '/data/featured_posts.json' ? new Response('nf', { status: 404 }) : orig(req))(env.ASSETS.fetch);
        const data = await (await get('/api/reddit/featured', env)).json();
        assert.equal(data.curated, false, JSON.stringify(cfg));
        assert.equal(data.posts.length, 1);
        assert.equal(data.posts[0].id, 'bbb999');
    }
    void posts;
});

test('a Devvit-archívum posztja is kiemelhető', async () => {
    const env = envWith({ '/data/reddit_backup.json': listing([post('aaa111')]), '/data/featured_posts.json': { ids: ['dvt123'] } });
    env.REDDIT_CACHE = { get: async () => ({ v: 1, hidden: [], posts: [{ id: 'dvt123', title: 'Devvit poszt', author: 'u', url: 'https://www.reddit.com/r/MagyarFemboyCommunity/comments/dvt123/x/', created: 5000, images: [{ thumb: 'https://preview.redd.it/d.jpg', full: 'https://preview.redd.it/d.jpg' }] }] }) };
    const data = await (await get('/api/reddit/featured', env)).json();
    assert.deepEqual(data.posts.map((p) => p.id), ['dvt123']);
});

test('módszer-korlát és a meglévő végpontok épsége', async () => {
    const env = envWith();
    assert.equal((await get('/api/reddit/featured', env, 'POST')).status, 405);
    assert.equal((await get('/api/reddit/featured', env, 'HEAD')).status, 200);
    const all = await (await get('/api/reddit', env)).json();
    assert.ok(Array.isArray(all) && all.length > 20, 'a galéria továbbra is a teljes listát kapja');
});

// ---------- kliens ----------
function loadClient() {
    const src = fs.readFileSync(path.join(pub, 'script.js'), 'utf8');
    const ctx = { document: { addEventListener() { }, getElementById() { return null; }, querySelectorAll() { return []; }, createElement() { return {}; } }, window: { location: { href: 'https://femboy.hu/' }, addEventListener() { } }, console, fetch: async () => { throw new Error('nincs hálózat'); }, setTimeout, clearTimeout, localStorage: {}, URL };
    vm.createContext(ctx);
    vm.runInContext(src, ctx, { filename: 'script.js' });
    return ctx;
}

test('kliens: véletlenszerű választás és azonosító-kinyerés', () => {
    const c = loadClient();
    const list = ['a', 'b', 'c', 'd', 'e'];
    const rng = (seq) => { let i = 0; return () => seq[i++ % seq.length]; };
    assert.deepEqual(Array.from(c.pickRandom(list, 1, rng([0]))), ['a']);
    assert.deepEqual(Array.from(c.pickRandom(list, 1, rng([0.99]))), ['e']);
    assert.deepEqual(Array.from(c.pickRandom(list, 3, rng([0, 0, 0]))), ['a', 'b', 'c']);
    assert.equal(c.pickRandom(list, 99).length, 5);
    assert.equal(c.pickRandom([], 2).length, 0);
    assert.equal(c.pickRandom(list, 0).length, 0);
    assert.deepEqual(list, ['a', 'b', 'c', 'd', 'e'], 'az eredeti lista változatlan');
    // elég véletlenszerű: sok futásnál mindegyik elem sorra kerül
    const seen = new Set();
    for (let i = 0; i < 200; i++) seen.add(c.pickRandom(list, 1)[0]);
    assert.equal(seen.size, 5);
    // ismétlődés nélkül
    for (let i = 0; i < 50; i++) { const p = Array.from(c.pickRandom(list, 4)); assert.equal(new Set(p).size, 4); }
    assert.equal(c.extractPostId('https://www.reddit.com/r/MagyarFemboyCommunity/comments/1xwvejr/hercegnos/'), '1xwvejr');
    assert.equal(c.extractPostId('t3_1XWVEJR'), '1xwvejr');
    assert.equal(c.extractPostId('<script>'), '');
    assert.equal(c.clampShow(0), 1); assert.equal(c.clampShow(50), 6); assert.equal(c.clampShow('2'), 2);
});

test('kliens: a főoldal a /featured végpontot használja, a teljes listát csak tartaléknak', () => {
    const src = fs.readFileSync(path.join(pub, 'script.js'), 'utf8');
    const home = src.slice(src.indexOf('async function initHomePage'), src.indexOf('// --- 7. MODÁL'));
    assert.match(home, /loadFeaturedPosts\(\)/);
    assert.ok(!/getParsedRedditData\(\)/.test(home), 'a főoldal nem tölti le közvetlenül a teljes listát');
    const loader = src.slice(src.indexOf('async function loadFeaturedPosts'), src.indexOf('function featuredNote'));
    assert.match(loader, /REDDIT_FEATURED_URL/);
    // a tartalék (statikus kiszolgálás) a helyi beállításból dolgozik
    assert.match(loader, /REDDIT_FEATURED_CONFIG_URL/);
});

test('kliens: a főoldali kártya a kiemelt posztot rajzolja ki, véletlenszerűen (DOM-utánzattal)', async () => {
    const posts = [1, 2, 3].map((n) => ({ id: 'p' + n, title: 'Cím ' + n, author: 'a' + n, url: 'https://www.reddit.com/r/x/comments/p' + n + '/', created: n, imageCount: n + 1, images: [{ thumb: `https://preview.redd.it/${n}.jpg`, full: `https://preview.redd.it/${n}.jpg` }] }));
    const mkEl = (tag) => { const e = { tag, children: [], style: {}, classList: { add() { }, contains() { return false; } }, attrs: {}, listeners: {}, className: '', textContent: '', appendChild(c) { this.children.push(c); return c; }, append(...c) { this.children.push(...c); }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.listeners[t] = f; } }; return e; };
    const titles = new Set();
    for (let i = 0; i < 40; i++) {
        const c = loadClient();
        c.document.createElement = mkEl;
        c.fetch = async (url) => {
            assert.equal(url, '/api/reddit/featured', 'csak a kiemelt végpont hívódik');
            return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ show: 1, curated: true, posts }) };
        };
        const box = mkEl('div');
        await c.initHomePage(box);
        assert.equal(box.children.length, 1);
        const card = box.children[0];
        const h5 = card.children[1];
        titles.add(h5.children[0].textContent);
    }
    assert.ok(titles.size >= 2, 'több kiemelt poszt közül véletlenszerűen választ');
});
