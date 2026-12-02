// Életút eredménykártya: tördelés, és az adatvédelmi garanciák (nincs hálózati hívás, a név csak kérésre kerül a képre).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const pub = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const Card = require('../public/eletut-card.js');
const cardJs = pub('eletut-card.js');
const ui = pub('eletut.js');
const html = pub('eletut.html');
const privacy = pub('privacy.html');

const measure = (s) => s.length * 10;

test('wrap: szóhatáron tördel, és a sorszám korlátját jelöli', () => {
    assert.deepStrictEqual(Card.wrap('aa bb cc dd', 50, measure), ['aa bb', 'cc dd']);
    const lines = Card.wrap('egy kettő három négy öt hat hét nyolc', 60, measure, 2);
    assert.strictEqual(lines.length, 2);
    assert.match(lines[1], /…$/);
    assert.ok(measure(lines[1]) <= 60);
    assert.deepStrictEqual(Card.wrap('', 100, measure), []);
});

test('a kártya modul nem kommunikál hálózattal és nem tárol semmit', () => {
    for (const bad of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'localStorage', 'sessionStorage', 'document.cookie', 'http://', 'https://']) {
        assert.ok(!cardJs.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, '').includes(bad), 'nem lehet benne: ' + bad);
    }
});

test('a képre nem kerül link, azonosító; csak a nyilvános oldalnév', () => {
    assert.ok(cardJs.includes("'femboy.hu/eletut'"));
    assert.ok(!/location\.(href|hash)/.test(cardJs));
});

test('a név alapból rejtett, és a hosszú befejezés-szöveg (ami a nevet tartalmazza) nem kerül a képre', () => {
    assert.match(ui, /\$\('el-card-name'\)\.checked = false/);
    assert.match(ui, /name: \$\('el-card-name'\)\.checked \? S\.name : ''/);
    const opts = ui.slice(ui.indexOf('function cardOpts'), ui.indexOf('function renderCard'));
    assert.ok(!/text:\s*v\.text/.test(opts), 'v.text nem mehet a képre');
});

test('a kép-megosztás nem csatol személyes linket (a #r= link a nevet tartalmazza)', () => {
    const share = ui.slice(ui.indexOf('function shareCard'), ui.indexOf('function shareCard') + 1200);
    assert.ok(!/shareUrl\(/.test(share));
});

test('a HTML tartalmazza a kártya elemeit és a szkriptet, a JS által kért azonosítókkal', () => {
    for (const id of ['el-card-cv', 'el-card-name', 'el-card-dl', 'el-card-share']) assert.ok(html.includes('id="' + id + '"'), id);
    assert.ok(html.includes('<script src="eletut-card.js"></script>'));
});

test('az adatkezelési tájékoztató említi az eredménykép helyi készítését', () => {
    assert.match(privacy, /eredménykép|eredménykártya/i);
});
