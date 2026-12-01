// Biztonsági / hozzáférhetőségi regressziós ellenőrzések a statikus oldalakra.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const pub = path.join(__dirname, '..', 'public');
const pages = fs.readdirSync(pub).filter(f => f.endsWith('.html'));
const read = f => fs.readFileSync(path.join(pub, f), 'utf8');

test('minden target="_blank" hivatkozás kap rel="noopener"-t', () => {
    const bad = [];
    for (const f of pages) {
        for (const m of read(f).matchAll(/<a\b[^>]*>/gi)) {
            const tag = m[0];
            if (/target\s*=\s*["']?_blank/i.test(tag) && !/rel\s*=\s*["'][^"']*noopener/i.test(tag)) bad.push(f + ': ' + tag.slice(0, 90));
        }
    }
    assert.deepEqual(bad, []);
});

test('az űrlapok honeypot mezőt kapnak, a mezők címkéi létező azonosítóra mutatnak', () => {
    for (const f of ['index.html', 'rules.html']) {
        const html = read(f);
        for (const form of html.matchAll(/<form\b[\s\S]*?<\/form>/gi)) {
            if (!/formspree/i.test(form[0])) continue;
            assert.match(form[0], /name="_gotcha"/, f + ': hiányzik a honeypot');
            for (const l of form[0].matchAll(/<label\b[^>]*\bfor="([^"]+)"/gi)) assert.ok(new RegExp('\\bid="' + l[1] + '"').test(form[0]), f + ': label for → ' + l[1]);
            for (const t of form[0].matchAll(/<(input|textarea)\b[^>]*>/gi)) {
                if (/type="(hidden|submit|checkbox)"|name="_gotcha"/.test(t[0])) continue;
                assert.match(t[0], /maxlength=/, f + ': hiányzó maxlength: ' + t[0].slice(0, 70));
            }
        }
    }
});

test('a _headers fájl védelmi fejléceket állít (keretezés, HSTS, nosniff, form-action)', () => {
    const h = fs.readFileSync(path.join(pub, '_headers'), 'utf8');
    for (const re of [/X-Content-Type-Options:\s*nosniff/, /X-Frame-Options:\s*DENY/, /Strict-Transport-Security:/, /frame-ancestors 'none'/, /object-src 'none'/, /base-uri 'self'/, /form-action 'self' https:\/\/formspree\.io/])
        assert.match(h, re);
});

test('az ikon-gomboknak van hozzáférhető nevük (navbar-toggler, galéria léptető/bezáró gombok)', () => {
    assert.match(read('navbar.html'), /navbar-toggler[^>]*aria-label="[^"]+"/);
    const g = read('gallery.html');
    for (const id of ['prevImageBtn', 'nextImageBtn']) assert.match(g, new RegExp('id="' + id + '"[^>]*aria-label="[^"]+"'));
    assert.doesNotMatch(g, /aria-label="Close"/);
});

test('a vicces vélemények kártyáit DOM-mal, textContent-tel építi a script (nincs innerHTML a külső adatból)', () => {
    const src = read('script.js');
    const m = src.match(/function initFunnyReviews[\s\S]*?\n}\n/);
    assert.ok(m, 'initFunnyReviews megvan');
    assert.doesNotMatch(m[0], /innerHTML\s*=\s*`[^`]*\$\{/, 'innerHTML + sablon-interpoláció külső adattal');
    assert.match(m[0], /textContent/);
});

test('szövegjavítások: vessző a „mind…, mind” és „ki a sus” szerkezetekben, nagykötőjel a számtartományban', () => {
    assert.match(read('events.html'), /mind online, mind IRL/);
    assert.match(read('events.html'), /derítsd ki, ki a sus!/);
    assert.match(read('rules.html'), /1–2 mondat/);
});

test('javított helyesírási hibák nem térnek vissza (értékteszt, femboy-teszt, események)', () => {
    const files = ['ertektest-data.js', 'ertektest-items.js', 'ertektest-legacy.js', 'ertektest.js', 'femtest-data.js', 'events.html', 'eletut-data.js', 'eletut-events.js'];
    const bad = [
        [/szókincs-hiány/, 'szókincshiány'], [/idős kori/, 'időskori'], [/plüss állat/, 'plüssállat'], [/hit-erősítő/, 'hiterősítő'],
        [/nem mond közbe/, 'nem vág/szól közbe'], [/sorbaállás/i, 'sorbanállás'], [/sorban állás, mert/, 'sorbanállás'],
        [/\b3x hivatalos/, 'háromszor'], [/nem csak a (hosszú|magánügy)/, 'nemcsak'], [/és az „mindenre/, 'a „mindenre'],
        [/A „ezt én is tudom”/, 'Az „ezt én is tudom”'], [/a #általános/, 'az #általános'], [/derítsd ki ki a sus/, 'derítsd ki, ki a sus'],
        [/mind online mind IRL/, 'mind online, mind IRL'], [/ — /, 'nagykötőjel (–) a gondolatjelhez'],
    ];
    const found = [];
    for (const f of files) {
        const src = read(f);
        for (const [re, hint] of bad) if (re.test(src)) found.push(f + ': ' + re + ' → ' + hint);
    }
    assert.deepEqual(found, []);
});
