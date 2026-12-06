// Szezonális téma: ünnepnaptár, prioritás, ünnepi igék, CSS-lefedettség.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../public/season.js');
const pub = f => path.join(__dirname, '..', 'public', f);
const day = s => new Date(s + 'T12:00:00');
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const id = s => { const r = S.seasonFor(day(s)); return r && r.id; };

test('a nyugati húsvét ismert dátumai (2020–2035)', () => {
    const known = {
        2020: '04-12', 2021: '04-04', 2022: '04-17', 2023: '04-09', 2024: '03-31', 2025: '04-20', 2026: '04-05', 2027: '03-28',
        2028: '04-16', 2029: '04-01', 2030: '04-21', 2031: '04-13', 2032: '03-28', 2033: '04-17', 2034: '04-09', 2035: '03-25'
    };
    for (const [y, d] of Object.entries(known)) assert.equal(iso(S.easter(+y)), y + '-' + d, 'húsvét ' + y);
});

test('az ortodox húsvét ismert dátumai', () => {
    const known = { 2020: '04-19', 2021: '05-02', 2022: '04-24', 2023: '04-16', 2024: '05-05', 2025: '04-20', 2026: '04-12', 2027: '05-02', 2028: '04-16', 2029: '04-08', 2030: '04-28' };
    for (const [y, d] of Object.entries(known)) assert.equal(iso(S.orthodoxEaster(+y)), y + '-' + d, 'ortodox húsvét ' + y);
});

test('2026 magyar állami ünnepei és a mozgó keresztény ünnepek megvannak', () => {
    assert.equal(id('2026-01-01'), 'ujev');
    assert.equal(id('2026-03-15'), 'marcius-15');
    assert.equal(id('2026-04-03'), 'nagypentek');
    assert.equal(id('2026-04-05'), 'husvet-vasarnap');
    assert.equal(id('2026-04-06'), 'husvet-hetfo');
    assert.equal(id('2026-05-01'), 'majus-1');
    assert.equal(id('2026-05-24'), 'punkosd-vasarnap');
    assert.equal(id('2026-05-25'), 'punkosd-hetfo');
    assert.equal(id('2026-06-04'), 'urnapja');
    assert.ok(/augusztus|allamalap|aug/i.test(id('2026-08-20') || ''), 'augusztus 20.: ' + id('2026-08-20'));
    assert.ok(id('2026-10-23'), 'október 23.');
    assert.ok(id('2026-11-01'), 'mindenszentek');
    assert.ok(id('2026-12-24'), 'szenteste (2026-tól munkaszüneti)');
    assert.ok(id('2026-12-25'), 'karácsony');
    assert.ok(id('2026-12-26'), 'karácsony másnapja');
});

test('a Pride hónap júniusban él, a nagyobb ünnep (Úrnapja) elöl áll, az év többi részében nincs Pride', () => {
    assert.equal(id('2026-06-01'), 'pride');
    assert.equal(id('2026-06-15'), 'pride');
    assert.equal(id('2026-06-30'), 'pride');
    assert.notEqual(id('2026-07-01'), 'pride');
    assert.equal(id('2026-06-04'), 'urnapja', 'Úrnapja Pride-hónap alatt is az ünnep');
    assert.equal(S.seasonFor(day('2026-06-15')).kind, 'pride');
});

test('az évhatárokon átnyúló időszakok (advent → Vízkereszt) mindkét oldalon működnek', () => {
    for (const d of ['2026-12-10', '2026-12-31', '2027-01-02']) assert.ok(S.seasonFor(day(d)), d);
    assert.equal(id('2027-01-06'), 'vizkereszt');
});

test('minden ünnep adata teljes: létező előbeállítás, nem üres köszöntés (kivéve csendes), érvényes időtartam', () => {
    for (let y = 2024; y <= 2036; y++) {
        for (const e of S.entries(y)) {
            assert.ok(S.PRESETS[e.preset], e.id + ' előbeállítása: ' + e.preset);
            assert.ok(e.end >= e.start, e.id + ' időtartama ' + y);
            assert.ok(e.name, e.id + ' neve');
            if (!e.quiet && e.id !== 'advent') assert.ok(e.greeting, e.id + ' köszöntése');
        }
    }
});

test('minden használt előbeállításhoz van CSS-szabály a season.css-ben', () => {
    const css = fs.readFileSync(pub('season.css'), 'utf8');
    const used = new Set();
    for (let y = 2024; y <= 2036; y++) for (const e of S.entries(y)) used.add(e.preset);
    for (const p of used) assert.ok(css.includes('html[data-season="' + p + '"]'), p + ' színszabálya hiányzik');
});

test('a byId előnézet ismert azonosítóra és előbeállításra is működik, ismeretlenre null', () => {
    assert.equal(S.byId('pride').preset, 'pride');
    assert.ok(S.byId('husvet-hetfo'));
    assert.ok(S.byId('punkosd'));
    assert.equal(S.byId('nincs-ilyen'), null);
});

// --- Ünnepi igék ---
const seasonal = JSON.parse(fs.readFileSync(pub('data/verses-seasonal.json'), 'utf8'));

test('az ünnepi igék fájlja: minden kulcshoz van készlet, érvényes szerkezet', () => {
    assert.deepEqual(Object.keys(seasonal).sort(), S.VERSE_KEYS.slice().sort());
    for (const [k, list] of Object.entries(seasonal)) {
        assert.ok(Array.isArray(list) && list.length >= 1, k);
        for (const v of list) {
            assert.deepEqual(Object.keys(v).sort(), ['ref', 'text']);
            assert.match(v.text, /^„[^„”"]+”$/, k + ': idézőjel ' + v.ref);
            assert.match(v.ref, /^[1-5]? ?[A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]+ \d+:\d+(–\d+)?$/, k + ': hivatkozás ' + v.ref);
            assert.doesNotMatch(v.text, /\+|\s{2,}|\s[,;:.!?]/, 'szövegzaj: ' + v.ref);
        }
    }
});

test('verseSet: az egyházi év szakaszai és az ünnepek a megfelelő készletet adják (2026)', () => {
    const key = (d, o) => S.verseSet(day(d), o).key;
    assert.equal(key('2026-02-17'), null, 'farsang végéig rendes');
    assert.equal(key('2026-02-18'), 'nagyboj');
    assert.equal(key('2026-04-04'), 'nagyboj');
    assert.equal(key('2026-04-05'), 'husvet');
    assert.equal(key('2026-05-23'), 'husvet');
    assert.equal(key('2026-05-24'), 'punkosd');
    assert.equal(key('2026-05-31'), 'punkosd');
    assert.equal(key('2026-06-01'), null);
    assert.equal(key('2026-08-15'), 'nagyboldogasszony');
    assert.equal(key('2026-08-20'), 'allamalapitas');
    assert.equal(key('2026-03-15'), 'nemzeti');
    assert.equal(key('2026-10-23'), 'nemzeti');
    assert.equal(key('2026-11-01'), 'mindenszentek');
    assert.equal(key('2026-11-22'), 'krisztus-kiraly');
    assert.equal(key('2026-07-01'), null);
});

test('verseSet: a karácsonyi időszak a régi adventi fájlt adja, felülbírálás és ismeretlen érték kezelve', () => {
    assert.equal(S.verseSet(day('2026-12-03')).file, 'data/verses-advent.json');
    assert.equal(S.verseSet(day('2027-01-06')).file, 'data/verses-advent.json');
    assert.equal(S.verseSet(day('2027-07-01')).file, 'data/verses.json');
    assert.equal(S.verseSet(day('2027-07-01'), 'advent').file, 'data/verses-advent.json');
    assert.equal(S.verseSet(day('2026-12-01'), 'normal').file, 'data/verses.json');
    assert.deepEqual([S.verseSet(day('2027-07-01'), 'punkosd').file, S.verseSet(day('2027-07-01'), 'punkosd').key], ['data/verses-seasonal.json', 'punkosd']);
    assert.equal(S.verseSet(day('2026-12-01'), 'valami').file, 'data/verses-advent.json');
});

test('verseSet: minden év minden napjára érvényes készletet ad (nincs hiányzó kulcs a fájlban)', () => {
    for (let y = 2024; y <= 2036; y++) {
        for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += 86400000) {
            const d = new Date(t + 12 * 3600000), r = S.verseSet(d);
            if (r.key) assert.ok(seasonal[r.key], iso(t) + ': ' + r.key);
            else assert.ok(/^data\/verses(-advent)?\.json$/.test(r.file), iso(t));
        }
    }
});

test('az events-verse.js a verseSet-et használja, tartalék a rendes ige', () => {
    const js = fs.readFileSync(pub('events-verse.js'), 'utf8');
    assert.match(js, /MFSZSeason\.verseSet/);
    assert.match(js, /data\/verses\.json/);
});

// --- Téli díszlet ---
test('adventWeek: az első adventtől december 24-ig 1–4 gyertya, máskor 0', () => {
    const w = d => S.adventWeek(day(d));
    assert.deepEqual(['2026-11-28', '2026-11-29', '2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13', '2026-12-19', '2026-12-20', '2026-12-24', '2026-12-25', '2027-01-06'].map(w),
        [0, 1, 1, 2, 2, 3, 3, 4, 4, 0, 0]);
    assert.equal(w('2023-12-24'), 4, 'ha szenteste vasárnap, mind a négy ég');
    assert.equal(w('2023-12-17'), 3);
});

test('a koszorú az advent minden napján látszik (Mikulás és Luca-nap alatt is), télen kívül nincs', () => {
    for (let t = S.adventStart(2026); t <= Date.UTC(2026, 11, 24); t += 86400000) {
        const r = S.seasonFor(new Date(t + 12 * 3600000));
        assert.ok(r && r.winter && r.wreath >= 1 && r.wreath <= 4, iso(t));
    }
    assert.equal(S.seasonFor(day('2026-12-25')).wreath, 0);
    assert.equal(S.seasonFor(day('2026-04-06')).winter, false);
    assert.equal(S.seasonFor(day('2026-06-10')).winter, false);
});

test('a téli előbeállításoknak nincs emoji-hópelyhük (igazi pelyhek jönnek), és a rajzfájlok léteznek', () => {
    for (const p of ['advent', 'mikulas', 'karacsony']) assert.deepEqual(S.PRESETS[p].fx, [], p);
    const css = fs.readFileSync(pub('season.css'), 'utf8');
    const files = [...css.matchAll(/url\("(season\/[^"]+)"\)/g)].map(m => m[1]);
    assert.ok(files.length >= 5);
    for (const f of new Set(files)) assert.ok(fs.existsSync(pub(f)), f);
});

test('a téli rajzok az Életút offline listájában vannak (sw.js)', () => {
    const sw = fs.readFileSync(pub('sw.js'), 'utf8');
    // csak a téli rajzok előre töltöttek; az ünnepenkénti rajzokat (a season.css generált blokkjai) a sw.js a használatkor menti (STATIC_DIRS)
    const css = fs.readFileSync(pub('season.css'), 'utf8').split('/* --- Ünnepenkénti díszlet')[0];
    const winterFiles = [...css.matchAll(/url\("season\/([^"]+)"\)/g)];
    assert.ok(winterFiles.length >= 5);
    for (const m of winterFiles) assert.ok(sw.includes("'/season/" + m[1] + "'"), m[1]);
    assert.match(sw, /STATIC_DIRS = [^\n]*season/);
    // a season-theme.js által betöltött rajzok (koszorú) is
    const js = fs.readFileSync(pub('season-theme.js'), 'utf8');
    const files = [...js.matchAll(/'season\/([a-z-]+\.svg)'/g)].map(m => m[1]);
    assert.ok(files.length >= 2);
    for (const f of files) { assert.ok(fs.existsSync(pub('season/' + f)), f); assert.ok(sw.includes("'/season/" + f + "'"), f); }
});

test('a rajzok SVG-k, külső hivatkozás és script nélkül', () => {
    for (const f of fs.readdirSync(pub('season'))) {
        const t = fs.readFileSync(pub('season/' + f), 'utf8');
        assert.match(t, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, f);
        assert.doesNotMatch(t, /<script|href=|xlink|<image|javascript:|onload/i, f);
    }
});


test('minden rajzolt ünnepnek megvan a hat rajza és a CSS-blokkja, a sarokdíszes ünnepeknek a sarokdísz', () => {
    const css = fs.readFileSync(pub('season.css'), 'utf8');
    const names = Object.keys(S.PRESETS);
    let scenes = 0, emblems = 0;
    for (const n of names) {
        const p = S.PRESETS[n];
        assert.ok(!(p.scene && p.winter), n + ': a téli és a rajzolt díszlet kizárja egymást');
        if (p.scene) {
            scenes++;
            for (const k of ['sprites', 'garland', 'cap', 'hang', 'ground']) {
                assert.ok(fs.existsSync(pub('season/' + n + '-' + k + '.svg')), n + '-' + k);
                assert.ok(css.includes('season/' + n + '-' + k + '.svg'), n + '-' + k + ' a CSS-ben');
            }
            assert.ok(css.includes('html[data-season="' + n + '"] {\n    --sc-sprites'), n + ' változóblokk');
            assert.ok(p.fx.length && p.motion, n + ': hulló elemek kellenek');
        }
        if (p.emblem) { emblems++; assert.ok(fs.existsSync(pub('season/' + n + '-emblem.svg')), n + '-emblem'); }
    }
    assert.ok(scenes >= 13 && emblems >= 17, scenes + ' / ' + emblems);
    // a sprite-lap négy 32x32-es mező
    for (const n of names.filter(x => S.PRESETS[x].scene)) assert.match(fs.readFileSync(pub('season/' + n + '-sprites.svg'), 'utf8'), /viewBox="0 0 128 32"/, n);
    // a csempék nyújthatók (a CSS `round` ismétlése miatt), különben hézag marad közöttük
    for (const f of fs.readdirSync(pub('season')).filter(x => /-(cap|hang|garland|ground)\.svg$/.test(x) && !/^(snow|icicles|garland)/.test(x)))
        assert.match(fs.readFileSync(pub('season/' + f), 'utf8'), /preserveAspectRatio="none"/, f);
    // a sapka rajza fejteret kap (viewBox y=-4, 36 egység), és a CSS ugyanekkora sávot rajzol: így a virágok és a zászlók csúcsa nem vágódik le
    for (const n of names.filter(x => S.PRESETS[x].scene)) {
        assert.match(fs.readFileSync(pub('season/' + n + '-cap.svg'), 'utf8'), /viewBox="0 -4 96 36" width="96" height="36"/, n);
        assert.ok(css.includes('season/' + n + '-cap.svg") round no-repeat left top / 96px 36px'), n + ' sapka mérete a CSS-ben');
    }
    assert.match(css, /html\[data-season-scene\] \{[^}]*--sc-cap-up: 12px;[^}]*--sc-cap-h: 36px;/);
});

test('csendes napokon csak az álló sarokdísz marad (nincs hulló elem, nincs rajzolt díszlet)', () => {
    for (const d of ['2026-04-03', '2026-10-23', '2026-10-31', '2026-11-01']) {
        const r = S.seasonFor(day(d));
        assert.ok(r && r.solemn && r.emblem && !r.scene && r.fx.length === 0, d + ' ' + (r && r.preset));
    }
    // augusztus 20. önálló téma tűzijátékkal, március 15. a kokárdás
    assert.equal(S.seasonFor(day('2026-08-20')).preset, 'allamalapitas');
    assert.equal(S.seasonFor(day('2026-03-15')).preset, 'nemzeti');
    assert.equal(S.seasonFor(day('2026-10-23')).preset, 'forradalom');
    assert.ok(S.seasonFor(day('2026-08-20')).scene && S.seasonFor(day('2026-08-20')).motion === 'twinkle');
});

test('az ünnepi oldal-kód: rajzolt sprite és sarokdísz, emoji csak tartalékként', () => {
    const js = fs.readFileSync(pub('season-theme.js'), 'utf8');
    assert.match(js, /function buildSprites\(\)/);
    assert.match(js, /function buildEmblem\(\)/);
    assert.match(js, /'season\/' \+ info\.preset \+ '-emblem\.svg'/);
    assert.match(js, /data-season-scene/);
    const css = fs.readFileSync(pub('season.css'), 'utf8');
    assert.match(css, /#season-fx span\.sp \{/);
    assert.match(css, /#season-emblem \{/);
    assert.match(css, /#season-emblem/); // nyomtatáskor elrejtve
    assert.match(css, /\[data-season-scene\]/);
});

test('az ünnepi kiemelő szín (--s-a) világos és sötét háttéren is olvasható', () => {
    const css = fs.readFileSync(pub('season.css'), 'utf8');
    const lum = h => {
        const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    let n = 0;
    for (const m of css.matchAll(/html\[data-season="([a-z0-9-]+)"\]\s*\{([^}]*)\}/g)) {
        const a = /--s-a:\s*(#[0-9a-f]{6})/i.exec(m[2]);
        if (!a) continue;
        n++;
        const dark = /--s-a-dark:\s*(#[0-9a-f]{6})/i.exec(m[2]);
        assert.ok(ratio(a[1], '#ffffff') >= 3.8, m[1] + ': a világos témán halvány (' + ratio(a[1], '#ffffff').toFixed(2) + ')');
        assert.ok(ratio(dark ? dark[1] : a[1], '#15111f') >= 3, m[1] + ': a sötét témán halvány');
    }
    assert.ok(n >= 20, 'minden előbeállítás ellenőrizve');
});

