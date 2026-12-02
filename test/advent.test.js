// Adventi–karácsonyi igék: az időszak-számítás és az igék adatai.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../public/season.js');
const pub = f => path.join(__dirname, '..', 'public', f);
const day = s => new Date(s + 'T12:00:00');
const iso = ms => new Date(ms).toISOString().slice(0, 10);

test('az első adventi vasárnap a karácsony előtti negyedik vasárnap', () => {
    const known = { 2022: '2022-11-27', 2023: '2023-12-03', 2024: '2024-12-01', 2025: '2025-11-30', 2026: '2026-11-29', 2027: '2027-11-28' };
    for (const [y, d] of Object.entries(known)) assert.equal(iso(S.adventStart(+y)), d, 'advent ' + y);
    for (let y = 2020; y < 2060; y++) assert.equal(new Date(S.adventStart(y)).getUTCDay(), 0, y + ': vasárnap');
});

test('az időszak az első adventtől Vízkeresztig (jan. 6.) tart, azon kívül a rendes igék jönnek', () => {
    const yes = ['2026-11-29', '2026-12-06', '2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01', '2027-01-06'];
    const no = ['2026-11-28', '2026-10-14', '2027-01-07', '2027-06-15', '2027-11-27'];
    for (const d of yes) assert.equal(S.isChristmasSeason(day(d)), true, d);
    for (const d of no) assert.equal(S.isChristmasSeason(day(d)), false, d);
    assert.equal(S.versesFile(day('2026-12-01')), 'data/verses-advent.json');
    assert.equal(S.versesFile(day('2027-03-01')), 'data/verses.json');
});

test('az ?ige= felülbírálás működik, érvénytelen érték esetén a dátum dönt', () => {
    assert.equal(S.versesFile(day('2027-03-01'), 'advent'), 'data/verses-advent.json');
    assert.equal(S.versesFile(day('2026-12-01'), 'normal'), 'data/verses.json');
    assert.equal(S.versesFile(day('2026-12-01'), 'valami'), 'data/verses-advent.json');
    assert.equal(S.versesFile(day('2027-03-01'), null), 'data/verses.json');
});

for (const f of ['verses.json', 'verses-advent.json']) {
    test('data/' + f + ': érvényes szerkezet, magyar idézőjelek, nincs lábjegyzet-jel vagy ismétlődés', () => {
        const d = JSON.parse(fs.readFileSync(pub('data/' + f), 'utf8'));
        assert.ok(Array.isArray(d) && d.length >= 10);
        const seen = new Set();
        for (const v of d) {
            assert.deepEqual(Object.keys(v).sort(), ['ref', 'text']);
            assert.match(v.text, /^„[^„”"]+”$/, 'idézőjel: ' + v.ref);
            assert.match(v.ref, /^[1-5]? ?[A-ZÁÉÍÓÖŐÚÜŰ][a-záéíóöőúüű]+ \d+:\d+(–\d+)?$/, 'hivatkozás: ' + v.ref);
            assert.doesNotMatch(v.text, /\+|\s{2,}|\s[,;:.!?]/, 'szövegzaj: ' + v.ref);
            assert.ok(!seen.has(v.ref + v.text), 'ismétlődik: ' + v.ref);
            seen.add(v.ref + v.text);
        }
    });
}

test('az adventi igék karácsonyi/adventi tartalmúak (kulcsversek megvannak)', () => {
    const refs = JSON.parse(fs.readFileSync(pub('data/verses-advent.json'), 'utf8')).map(v => v.ref);
    for (const r of ['Ésaiás 9:6', 'Lukács 2:10', 'Lukács 2:11', 'Lukács 2:14', 'János 1:14', 'Máté 1:23', 'Zakariás 9:9', 'Máté 24:42']) assert.ok(refs.includes(r), r);
});

test('az events.html betölti a season.js-t az igét kezelő szkript előtt (a szkript külön fájlban van, a CSP miatt)', () => {
    const h = fs.readFileSync(pub('events.html'), 'utf8');
    const a = h.indexOf('<script src="season.js">'), b = h.indexOf('<script src="events-verse.js">');
    assert.ok(a > 0 && b > a, 'a season.js az events-verse.js előtt töltődjön');
    const js = fs.readFileSync(pub('events-verse.js'), 'utf8');
    assert.match(js, /MFSZSeason\.versesFile/);
    assert.match(js, /data\/verses\.json/, 'tartalék: rendes igék, ha a season.js nem tölt be');
});
