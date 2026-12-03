// A névtelen statisztika háttere: bemenet-ellenőrzés, tárolás (node:sqlite-tal szimulált Durable Object SQL), útválasztás, adatvédelmi korlátok.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const pub = path.join(__dirname, '..', 'public');
const evData = require(path.join(pub, 'ertektest-data.js'));
const femData = require(path.join(pub, 'femtest-data.js'));
const core = require(path.join(pub, 'ertektest-core.js'));

let S;
test.before(async () => { S = await import('../src/stats.js'); });

// A Cloudflare SQLite-os Durable Object SQL-jének minimális utánzata
function makeDO(env) {
    const db = new DatabaseSync(':memory:');
    const state = { storage: { sql: { exec(q, ...b) { const rows = db.prepare(q).all(...b).map(r => ({ ...r })); return { toArray: () => rows }; } } } };
    const obj = new S.Stats(state, env || {});
    obj.db = db;
    return obj;
}
const req = (p, method, body, headers) => new Request('https://femboy.hu' + p, {
    method, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
    headers: Object.assign({ Origin: 'https://femboy.hu', 'CF-Connecting-IP': '203.0.113.7' }, headers || {}),
});

const scores = () => Object.fromEntries(S.VALUE_AXES.map((a, i) => [a, (i * 37) % 201 - 100]));
const femScores = () => Object.fromEntries(S.FEM_AXES.map((a, i) => [a, i * 20 - 70]));
const goodSub = (extra) => Object.assign({ v: 1, ver: 5, mode: 'long', s: scores(), a: 'merleg', rel: 80, hon: 90, dur: 600 }, extra || {});

test('az azonosító-listák egyeznek a teszt adataival', () => {
    assert.deepEqual(S.VALUE_AXES, evData.AXES.map(a => a.id));
    assert.deepEqual(S.ARCHETYPES, evData.ARCHETYPES.map(a => a.id));
    assert.deepEqual(S.HATED_IDS, evData.HATED.map(h => h.id));
    assert.deepEqual(S.PREJ_IDS, evData.PREJ.map(p => p.id));
    assert.deepEqual(S.FEM_AXES, femData.AXES.map(a => a.id));
    assert.deepEqual(S.FEM_TYPES, femData.TYPES.map(t => t.id));
});

test('a tényleges eredményből készült beküldés érvényes', () => {
    const r = core.summarizeValues('long', {}, {});
    const sub = { v: 1, ver: r.ver, mode: 'long', s: r.s, a: r.a, rel: r.rel.index, hon: r.honesty.index, dur: 120 };
    assert.ok(S.cleanSubmission(sub));
    const f = femData.evaluate(femData.ITEMS.map(() => 1));
    assert.ok(S.cleanSubmission({ v: 1, ver: 1, mode: 'fem', f: { scores: f.scores, type: f.type } }));
});

test('jelzés: érvényes bemenet megtisztítva, hibás eldobva', () => {
    const b = S.cleanBeacon({ v: 1, t: 'act', p: '/ertektest.html?x=1#y', d: 'm', r: 'reddit', a: 20, s: { 'ertek-gyors': 12, 'Bad Key': 5 }, sn: ['hero', 'hero', '<x>'], e: [['start', 'short', 1], ['x', 'BAD LABEL', 1], ['ok', undefined, 99]], fin: 1, tot: 33 });
    assert.equal(b.p, '/ertektest');
    assert.equal(b.d, 'm');
    assert.equal(b.r, 'reddit');
    assert.deepEqual(b.s, { 'ertek-gyors': 12 });
    assert.deepEqual(b.sn, ['hero']);
    assert.deepEqual(b.e, [['start', 'short', 1], ['ok', '', 50]]);
    assert.equal(b.fin, true);
    assert.equal(b.tot, 33);
    for (const bad of [null, 'x', [], {}, { v: 2, t: 'pv' }, { v: 1, t: 'zzz' }]) assert.equal(S.cleanBeacon(bad), null);
    const clamp = S.cleanBeacon({ v: 1, t: 'pv', p: '/nem-letezo', d: 'q', r: 'valami', a: 99999999 });
    assert.equal(clamp.p, '/other'); assert.equal(clamp.d, 'd'); assert.equal(clamp.r, 'other'); assert.equal(clamp.a, S.LIMITS.beaconSecMax);
});

test('jelzés: a szabad szöveg nem jut át (csak azonosító-alakú kulcsok és címkék)', () => {
    const b = S.cleanBeacon({ v: 1, t: 'act', p: '/', e: [['start', 'kovacs.janos@example.com', 1], ['mail', 'a b', 1]], s: { 'http://x': 3 } });
    assert.deepEqual(b.e, []);
    assert.deepEqual(b.s, {});
});

test('beküldés: tengely- és típus-ellenőrzés, ismeretlen mezők eldobva', () => {
    const c = S.cleanSubmission(goodSub({ name: 'Pista', email: 'x@y.hu', extra: { z: 1 } }));
    assert.ok(c);
    assert.equal(c.name, undefined); assert.equal(c.email, undefined); assert.equal(c.extra, undefined);
    assert.equal(S.cleanSubmission(goodSub({ a: 'nincs-ilyen' })), null);
    assert.equal(S.cleanSubmission(goodSub({ mode: 'ismeretlen' })), null);
    const miss = scores(); delete miss.k;
    assert.equal(S.cleanSubmission(goodSub({ s: miss })), null);
    const huge = scores(); huge.e = 99999;
    assert.equal(S.cleanSubmission(goodSub({ s: huge })).s.e, 100);
    assert.equal(S.cleanSubmission(goodSub({ s: undefined })), null);
    assert.equal(S.cleanSubmission(goodSub({ f: { scores: femScores(), type: 'nemtipus' } })), null);
    assert.ok(S.cleanSubmission(goodSub({ f: { scores: femScores(), type: 'atlag' } })).f);
});

test('beküldés: utált értékek önálló módja, a rövid teszt nem visz skálákat', () => {
    const hs = { rongalas: 70, zaj: 40, nincs: 10 };
    const h = S.cleanSubmission({ v: 1, ver: 5, mode: 'hlong', hs, pj: { nem_up: 55 }, rel: 70 });
    assert.deepEqual(h.hs, { rongalas: 70, zaj: 40 });
    assert.deepEqual(h.pj, { nem_up: 55 });
    assert.equal(S.cleanSubmission({ v: 1, ver: 5, mode: 'hlong', hs: {}, rel: 70 }), null);
    assert.equal(S.cleanSubmission(goodSub({ mode: 'short', hs })).hs, undefined);
});

test('az időtartam-vödrök és az útvonal-normalizálás', () => {
    assert.deepEqual([0, 4, 5, 14, 15, 59, 60, 179, 180, 9999].map(S.durBucket), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
    assert.equal(S.normPath('/index.html'), '/');
    assert.equal(S.normPath('/rules/'), '/rules');
    assert.equal(S.normPath('/ertektest.html#x'), '/ertektest');
    assert.equal(S.normPath('/valami?id=kovacs'), '/other');
    assert.equal(S.histBin(-100), 0); assert.equal(S.histBin(100), 9); assert.equal(S.histBin(0), 5);
});

test('Durable Object: jelzések összesítése, nap/oldal/eszköz szerint', async () => {
    const d = makeDO();
    const post = (b, h) => d.fetch(req('/api/an', 'POST', b, h));
    assert.equal((await post({ v: 1, t: 'pv', p: '/', d: 'm', r: 'direct', sn: ['home'] })).status, 204);
    await post({ v: 1, t: 'act', p: '/', d: 'm', r: 'direct', a: 30, s: { home: 20, faq: 10 }, sn: ['faq'], e: [['faq-open', 'q3', 2]] });
    await post({ v: 1, t: 'act', p: '/', d: 'm', r: 'direct', a: 5, fin: 1, tot: 35 });
    await post({ v: 1, t: 'pv', p: '/rules', d: 'd', r: 'internal' });
    const u = d.usage(7);
    const home = u.pages.find(p => p.path === '/');
    assert.equal(home.views, 1); assert.equal(home.secs, 35); assert.equal(home.d2, 1);
    assert.equal(u.pages.length, 2);
    assert.deepEqual(u.sections.find(s => s.sec === 'faq'), { path: '/', sec: 'faq', seen: 1, secs: 10 });
    assert.deepEqual(u.events, [{ path: '/', name: 'faq-open', label: 'q3', n: 2 }]);
    assert.equal(u.refs.length, 2);
});

test('Durable Object: nem tárol IP-t, azonosítót vagy böngészőleírást', async () => {
    const d = makeDO();
    await d.fetch(req('/api/an', 'POST', { v: 1, t: 'pv', p: '/', d: 'd', r: 'direct' }, { 'User-Agent': 'SzuperTitkosBongeszo/9.9', 'CF-Connecting-IP': '198.51.100.23' }));
    await d.fetch(req('/api/submit', 'POST', goodSub(), { 'User-Agent': 'SzuperTitkosBongeszo/9.9', 'CF-Connecting-IP': '198.51.100.23' }));
    const dump = JSON.stringify(['usage_page', 'usage_section', 'usage_event', 'submissions'].map(t => d.db.prepare('SELECT * FROM ' + t).all()));
    assert.ok(!dump.includes('198.51.100.23'));
    assert.ok(!dump.includes('SzuperTitkos'));
    const cols = d.db.prepare("SELECT name FROM pragma_table_info('submissions')").all().map(c => c.name);
    assert.deepEqual(cols.sort(), ['dur', 'data', 'day', 'hon', 'id', 'mode', 'rel', 'ver'].sort());
    const day = d.db.prepare('SELECT day FROM submissions').get().day;
    assert.match(day, /^\d{4}-\d{2}-\d{2}$/); // csak nap, nem pontos időbélyeg
});

test('Durable Object: kérésszám-korlát és méretkorlát', async () => {
    const d = makeDO();
    let last;
    for (let i = 0; i < S.LIMITS.rateSubmit.n + 2; i++) last = await d.fetch(req('/api/submit', 'POST', goodSub()));
    assert.equal(last.status, 429);
    // másik IP nincs kizárva
    assert.equal((await d.fetch(req('/api/submit', 'POST', goodSub(), { 'CF-Connecting-IP': '203.0.113.99' }))).status, 200);
    const big = await d.fetch(req('/api/an', 'POST', 'x'.repeat(S.LIMITS.bodyMax + 1), { 'CF-Connecting-IP': '203.0.113.50' }));
    assert.equal(big.status, 413);
    const bad = await d.fetch(req('/api/an', 'POST', '{nem json', { 'CF-Connecting-IP': '203.0.113.51' }));
    assert.equal(bad.status, 400);
});

test('Durable Object: a címkék burjánzása napi plafonnal korlátozott', async () => {
    const d = makeDO();
    const day = S.today();
    const ins = d.db.prepare('INSERT INTO usage_event (day, path, name, label, n) VALUES (?, ?, ?, ?, 1)');
    for (let i = 0; i < S.LIMITS.rowsPerDay; i++) ins.run(day, '/', 'x', 'l' + i);
    await d.fetch(req('/api/an', 'POST', { v: 1, t: 'act', p: '/', e: [['uj', 'ujcimke', 1], ['x', 'l1', 4]] }));
    const rows = d.db.prepare("SELECT label, n FROM usage_event WHERE label IN ('ujcimke', 'l1')").all().map(r => ({ ...r }));
    assert.deepEqual(rows, [{ label: 'l1', n: 5 }]); // a meglévő sor nő, új már nem jön létre
});

test('megőrzési idő: a régi használati sorok törlődnek, a mai marad', async () => {
    const d = makeDO();
    d.db.prepare("INSERT INTO usage_page (day, path, dev, ref, views) VALUES ('2000-01-01', '/', 'd', 'direct', 9)").run();
    await d.fetch(req('/api/an', 'POST', { v: 1, t: 'pv', p: '/', d: 'd', r: 'direct' }));
    const days = d.db.prepare('SELECT day FROM usage_page').all().map(r => r.day);
    assert.deepEqual(days, [S.today()]);
});

test('közösségi összesítő: k-anonimitás, hisztogram, típus-küszöb', async () => {
    const d = makeDO();
    for (let i = 0; i < S.LIMITS.kMin - 1; i++) d.recordSubmission(S.cleanSubmission(goodSub()), Date.now());
    let agg = S.aggregateTest(d.testRows());
    assert.equal(agg.ready, false);
    assert.equal(agg.values, undefined); // kevés adatnál semmi részlet
    d.recordSubmission(S.cleanSubmission(goodSub({ a: 'remete' })), Date.now());
    agg = S.aggregateTest(d.testRows());
    assert.equal(agg.ready, true);
    assert.equal(agg.n, S.LIMITS.kMin);
    assert.equal(agg.values.axes.e.n, S.LIMITS.kMin);
    assert.equal(agg.values.axes.e.hist.reduce((a, b) => a + b), S.LIMITS.kMin);
    assert.equal(agg.values.archetypes.merleg, S.LIMITS.kMin - 1);
    assert.equal(agg.values.archetypes.remete, undefined); // 1 < kType, összevonva
    assert.equal(agg.values.archetypes._other, 1);
    assert.equal(agg.hated, undefined);
    assert.equal(agg.fem, undefined);
});

test('közösségi összesítő: utált értékek és femboy-rész külön küszöbbel', async () => {
    const d = makeDO();
    for (let i = 0; i < S.LIMITS.kMin; i++) {
        d.recordSubmission(S.cleanSubmission(goodSub({ f: { scores: femScores(), type: 'szoknyas' }, hs: { rongalas: 80 }, pj: { nem_dn: 30 } })), Date.now());
    }
    const agg = S.aggregateTest(d.testRows());
    assert.equal(agg.fem.n, S.LIMITS.kMin);
    assert.equal(agg.fem.types.szoknyas, S.LIMITS.kMin);
    assert.equal(agg.fem.axes.stilus.mean, femScores().stilus);
    assert.equal(agg.hated.items.rongalas.mean, 80);
    assert.equal(agg.prej.items.nem_dn.mean, 30);
});

test('útválasztás: Worker oldali védelem', async () => {
    const calls = [];
    const env = { STATS: { idFromName: () => 'g', get: () => ({ fetch: (r) => { calls.push(new URL(r.url).pathname); return new Response('{}'); } }) }, STATS_TOKEN: 'titok123' };
    const h = (r) => S.handleStats(r, env, new URL(r.url));
    assert.equal(await h(req('/valami', 'GET')), null); // nem a miénk
    assert.equal((await h(req('/api/an', 'GET'))).status, 405);
    assert.equal((await h(req('/api/an', 'POST', {}, { Origin: 'https://evil.example' }))).status, 403);
    assert.equal((await h(req('/api/an', 'POST', {}, { Origin: '' , 'Sec-Fetch-Site': 'cross-site' }))).status, 403);
    // "Ne kövess" jelzésre a használati jelzés eldobva, a DO-ig sem jut el
    assert.equal((await h(req('/api/an', 'POST', {}, { DNT: '1' }))).status, 204);
    assert.equal((await h(req('/api/an', 'POST', {}, { 'Sec-GPC': '1' }))).status, 204);
    assert.deepEqual(calls, []);
    assert.equal((await h(req('/api/an', 'POST', { a: 1 }))).status, 200);
    assert.equal((await h(req('/api/submit', 'POST', {}, { DNT: '1' }))).status, 200); // kifejezett beküldés más
    assert.equal((await h(req('/api/stats/test', 'GET'))).status, 200);
    // használati adat: csak titokkal
    assert.equal((await h(req('/api/stats/usage', 'GET'))).status, 401);
    assert.equal((await h(req('/api/stats/usage', 'GET', undefined, { Authorization: 'Bearer rossz' }))).status, 401);
    assert.equal((await h(req('/api/stats/usage', 'GET', undefined, { Authorization: 'Bearer titok123' }))).status, 200);
    env.STATS_TOKEN = '';
    assert.equal((await h(req('/api/stats/usage', 'GET', undefined, { Authorization: 'Bearer ' }))).status, 503);
    env.STATS = undefined;
    assert.equal((await h(req('/api/stats/test', 'GET'))).status, 503);
});

test('a Worker és a wrangler-konfiguráció bekötése', () => {
    const fs = require('node:fs');
    const idx = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
    assert.match(idx, /import \{ Stats, handleStats \} from '\.\/stats\.js'/);
    assert.match(idx, /export \{ Stats \}/);
    const w = fs.readFileSync(path.join(__dirname, '..', 'wrangler.jsonc'), 'utf8');
    assert.match(w, /"binding"|"name": "STATS"/);
    assert.match(w, /"class_name": "Stats"/);
    assert.match(w, /"new_sqlite_classes": \[\s*"Stats"\s*\]/);
    // az előnézetek (wrangler preview) nem öröklik a kötéseket: a KV-t és a Durable Objectet is meg kell ismételni
    const cfg = JSON.parse(w.replace(/^\s*\/\/.*$/gm, ''));
    assert.ok(cfg.previews, 'previews blokk');
    assert.deepEqual(cfg.previews.kv_namespaces.map(k => k.binding), cfg.kv_namespaces.map(k => k.binding));
    assert.deepEqual(cfg.previews.durable_objects.bindings, cfg.durable_objects.bindings);
});

// ---------- kliensoldal ----------
const fs = require('node:fs');
const An = require(path.join(pub, 'analytics.js'));
const ES = require(path.join(pub, 'ertektest-stats.js'));
const StatsPage = require(path.join(pub, 'stats.js'));

test('mérő mag: aktív idő, szakaszok, események, egyszeri lezárás', () => {
    const sent = [];
    const core = An.createCore({ path: '/rules', device: 'm', ref: 'reddit', send: (p) => sent.push(p) });
    const first = core.flush(false);
    assert.equal(first.t, 'pv'); assert.equal(first.p, '/rules'); assert.equal(first.r, 'reddit');
    assert.equal(core.flush(false), null); // üres: nem küldünk
    core.see('gyik'); core.see('gyik'); core.see('<script>');
    for (let i = 0; i < 5; i++) core.tick(['gyik']);
    core.setView('ertek-quiz');
    core.tick([]);
    core.event('click', 'link-rules'); core.event('click', 'link-rules'); core.event('Rossz Nev', 'x'); core.event('ok', 'rossz címke!');
    const act = core.flush(false);
    assert.equal(act.t, 'act'); assert.equal(act.a, 6);
    assert.deepEqual(act.s, { gyik: 5, 'ertek-quiz': 1 });
    assert.deepEqual(act.sn.sort(), ['ertek-quiz', 'gyik']);
    assert.deepEqual(act.e, [['click', 'link-rules', 2]]);
    const fin = core.flush(true);
    assert.equal(fin.fin, 1); assert.equal(fin.tot, 6);
    assert.equal(core.flush(true), null); // a lezárás csak egyszer megy el
    // a megtisztított jelzés a szerveren is érvényes
    assert.ok(S.cleanBeacon(act)); assert.ok(S.cleanBeacon(fin)); assert.ok(S.cleanBeacon(first));
});

test('mérő mag: jelzés-plafon oldalmegnyitásonként', () => {
    const sent = [];
    const core = An.createCore({ path: '/', device: 'd', ref: 'direct', send: (p) => sent.push(p) });
    for (let i = 0; i < 400; i++) { core.tick([]); core.flush(false); }
    assert.ok(sent.length <= 150);
});

test('"ne kövess" jelzések', () => {
    assert.equal(An.blockedBySignal({ doNotTrack: '1' }, {}), true);
    assert.equal(An.blockedBySignal({ globalPrivacyControl: true }, {}), true);
    assert.equal(An.blockedBySignal({ doNotTrack: '0' }, {}), false);
    assert.equal(An.blockedBySignal({}, { doNotTrack: '1' }), true);
    assert.equal(An.blockedBySignal(undefined, undefined), false);
});

test('eszköztípus és kattintás-címkék: nincs személyes tartalom', () => {
    assert.deepEqual([320, 767, 768, 1099, 1100, 1920].map(An.deviceOf), ['m', 'm', 't', 't', 'd', 'd']);
    assert.deepEqual(An.clickLabel({ href: 'https://discord.gg/abc?invite=titkos', tag: 'a' }, 'femboy.hu'), ['kulso', 'discord.gg']);
    assert.equal(An.clickLabel({ href: 'mailto:valaki@pelda.hu', tag: 'a' }, 'femboy.hu'), null);
    assert.equal(An.clickLabel({ tag: 'button' }, 'femboy.hu'), null); // azonosító nélküli gomb: nincs esemény
    assert.equal(An.clickLabel({ an: 'ertek:stat-kuldes' })[1], 'stat-kuldes');
    assert.equal(An.clickLabel({ an: 'x y z:Kovács János' })[1], 'kovacs-janos'); // biztonságosra alakítva
});

test('értékteszt-beküldés: csak összesített, névtelen adat készül, és a szerver elfogadja', () => {
    const r = core.summarizeValues('xlong', {}, {});
    r.hs = { rongalas: 70, zaj: 30 }; r.pj = { nem_up: 40 };
    const p = ES.buildPayload(r, { kind: 'values', dur: 500 });
    assert.equal(p.mode, 'xlong'); assert.equal(p.dur, 500);
    assert.deepEqual(Object.keys(p).sort(), ['a', 'dur', 'hon', 'hs', 'mode', 'pj', 'rel', 's', 'v', 'ver']);
    assert.deepEqual(S.cleanSubmission(p).hs, { rongalas: 70, zaj: 30 });
    // nincs benne válasz, csillag, megosztási kód
    const text = JSON.stringify(p);
    for (const bad of ['answers', 'starred', '#r=', 'ans']) assert.ok(!text.includes(bad), bad);
    // régi tesztverzió és hiányos eredmény: nincs beküldés
    assert.equal(ES.buildPayload(Object.assign({}, r, { ver: 3 }), { kind: 'values' }), null);
    assert.equal(ES.buildPayload(null, { kind: 'values' }), null);
    // csak utált értékek
    const h = core.summarizeHated({});
    const hp = ES.buildPayload(h, { kind: 'hated', dur: 1 });
    assert.equal(hp.mode, 'hlong'); assert.ok(S.cleanSubmission(hp));
    // femboy önálló
    const ev = femData.evaluate(femData.ITEMS.map(() => 1));
    const fp = ES.buildPayload(ev, { kind: 'fem', dur: 99999 });
    assert.equal(fp.dur, 7200); assert.ok(S.cleanSubmission(fp));
    // C résszel a hosszú tesztben
    const withF = core.summarizeValues('long', {}, { c: true });
    const wp = ES.buildPayload(withF, { kind: 'values' });
    assert.ok(wp.f && wp.f.type); assert.ok(S.cleanSubmission(wp).f);
});

test('percentilis és típus-gyakoriság', () => {
    const hist = [10, 0, 0, 0, 0, 0, 0, 0, 0, 10];
    assert.equal(ES.percentile(hist, -100), 25);
    assert.equal(ES.percentile(hist, 100), 75);
    assert.equal(ES.percentile([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 0), null);
    assert.deepEqual(ES.typeShare({ merleg: 15, _other: 5 }, 'merleg'), { share: 75, hidden: false });
    assert.deepEqual(ES.typeShare({ merleg: 15, _other: 5 }, 'remete'), { share: null, hidden: true });
    assert.deepEqual(ES.compareAxis(10, { n: 20, mean: 5, hist }), { own: 10, mean: 5, pct: ES.percentile(hist, 10), n: 20 });
});

test('statisztika oldal: nézetmodell és időformátum', () => {
    assert.equal(StatsPage.fmtTime(45), '45 mp');
    assert.equal(StatsPage.fmtTime(125), '2 p 5 mp');
    assert.equal(StatsPage.fmtTime(7260), '2 ó 1 p');
    const m = StatsPage.usageModel({ pages: [{ path: '/rules', views: 10, secs: 200, d0: 2, d1: 3, d2: 3, d3: 1, d4: 1 }], devices: [{ path: '/rules', dev: 'm', views: 7, secs: 100 }] });
    assert.equal(m.pages[0].avg, 20); assert.equal(m.pages[0].bounce, 20); assert.equal(m.pages[0].dev.m, 7); assert.equal(m.avg, 20);
});

test('az oldalak bekötése: mérő, tájékoztató, link, adatvédelmi szakasz', () => {
    const rd = (f) => fs.readFileSync(path.join(pub, f), 'utf8');
    for (const f of ['index', 'rules', 'events', 'gallery', 'eletut', 'ertektest', 'privacy', 'fogalom', 'stats']) {
        const t = rd(f + '.html');
        assert.match(t, /<script src="analytics\.js"><\/script>/, f);
        assert.ok(t.indexOf('analytics.js') < t.indexOf('script.js"') || f === 'stats', f);
    }
    assert.match(rd('footer.html'), /href="\/stats"/);
    const pr = rd('privacy.html');
    assert.match(pr, /id="statisztika"/);
    assert.match(pr, /data-an-toggle/);
    assert.match(pr, /névtelen/i);
    assert.match(rd('ertektest.html'), /ertektest-stats\.js/);
    assert.match(rd('stats.html'), /name="robots" content="noindex/);
    // a mérő nem használ sütit és nem küld szabad szöveget
    const a = rd('analytics.js');
    assert.ok(!/document\.cookie/.test(a));
    assert.ok(!/\.value\b/.test(a) && !/textContent\s*[;)]/.test(a.replace(/\.textContent = /g, '')), 'a mérő nem olvas be űrlap- vagy szövegtartalmat');
    const es = rd('ertektest-stats.js');
    assert.match(es, /cb\.type = 'checkbox'/);
    assert.ok(!/cb\.checked = true|\.checked = true/.test(es), 'a hozzájárulás alapból nem lehet bejelölve');
});

test('állapotjelzés és hibatűrés: a Durable Object hibája értelmes választ ad, nem nyers hálózati hibát', async () => {
    const idx = await import('../src/index.js');
    const dead = { STATS: { idFromName: () => 'g', get: () => ({ fetch: () => { throw new Error('DO nem elérhető'); } }) }, ASSETS: { fetch: () => new Response('asset') } };
    const r = await idx.default.fetch(req('/api/stats/test', 'GET'), dead);
    assert.equal(r.status, 503);
    const j = await r.json();
    assert.match(j.error, /nem érhető el/); assert.equal(j.detail, undefined, 'a belső hibaüzenet nem szivároghat ki');
    const h = await idx.default.fetch(req('/api/stats/health', 'GET'), dead);
    assert.equal(h.status, 200);
    const hj = await h.json();
    assert.equal(hj.worker, true); assert.equal(hj.binding, true); assert.equal(hj.durable, 'hiba');   // részletek nélkül
    // kötés nélkül is válaszol
    const nb = await (await idx.default.fetch(req('/api/stats/health', 'GET'), { ASSETS: dead.ASSETS })).json();
    assert.equal(nb.binding, false); assert.equal(nb.durable, null);
    // egy valódi (szimulált) Durable Object-tel
    const d = makeDO();
    const env = { STATS: { idFromName: () => 'g', get: () => d }, ASSETS: dead.ASSETS };
    const ok = await (await idx.default.fetch(req('/api/stats/health', 'GET'), env)).json();
    assert.equal(ok.durable, 'ok');
    // nem API útvonalak továbbra is az eszközökhöz mennek
    assert.equal(await (await idx.default.fetch(req('/valami', 'GET'), dead)).text(), 'asset');
});

test('forráskód-hivatkozás: lábléc, adatvédelmi oldal, statisztika oldal', () => {
    const rd = (f) => fs.readFileSync(path.join(pub, f), 'utf8');
    for (const f of ['footer.html', 'privacy.html', 'stats.html']) assert.match(rd(f), /href="https:\/\/github\.com\/dcm-c\/catboy"[^>]*rel="noopener"/, f);
});

test('a kliens nem tiltja le a sütik küldését (különben a Cloudflare Access mögötti előnézet hálózati hibát ad)', () => {
    for (const f of ['analytics.js', 'ertektest-stats.js', 'stats.js']) assert.ok(!/credentials:\s*'omit'/.test(fs.readFileSync(path.join(pub, f), 'utf8')), f);
});

test('a beküldés méretkorlátja bájtban számol (a kétbájtos karakterek sem csúsznak át)', async () => {
    const d = makeDO();
    const big = { v: 5, pad: 'ő'.repeat(Math.floor(S.LIMITS.bodyMax * 0.7)) };   // karakterben a korlát alatt, bájtban fölötte
    const body = JSON.stringify(big);
    assert.ok(body.length < S.LIMITS.bodyMax && new TextEncoder().encode(body).length > S.LIMITS.bodyMax);
    const r = await d.fetch(req('/api/submit', 'POST', body, { 'Content-Length': undefined }));
    assert.equal(r.status, 413);
});
