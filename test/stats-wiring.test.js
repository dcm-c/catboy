// A névtelen statisztika bekötése az értékteszt felületébe: ha az ertektest.js/.css/.html újraíródik,
// ezek a tesztek jelzik, ha a beküldés kiesett (hookok, stílusok, szkriptsorrend, adatséma).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const D = require('../public/ertektest-data.js');
const C = require('../public/ertektest-core.js');
const St = require('../public/ertektest-stats.js');
const S = require('../src/stats.js');

test('ertektest.js: a statisztika-modul által várt kit-horgok és mérési pontok megvannak', () => {
    const js = pub('ertektest.js');
    assert.match(js, /var HOOKS = \{ phase: \[\], result: \[\], track: \[\] \}/);
    assert.match(js, /hook: function \(name, fn\)/, 'kit.hook');
    assert.match(js, /track: function \(name, label\)/, 'kit.track (femtest.js is ezt hívja)');
    assert.match(js, /hook\('phase', st\.phase, st\)/, 'fázisváltás');
    assert.match(js, /hook\('result', \{ kind:/, 'eredményoldal → beküldő kártya');
    for (const ev of ["'start-' + mode", "'kesz-' + st.mode", "'megosztas'", "'kep-letoltes'"]) assert.ok(js.includes("hook('track', 'ertek', " + ev + ")"), 'mérés: ' + ev);
});

test('ertektest.css: a beküldő kártya és az összehasonlítás stílusai megvannak', () => {
    const css = pub('ertektest.css');
    for (const c of ['.et-stat-consent', '.et-stat-json', '.et-stat-ok', '.et-cmp-track', '.et-cmp-me', '.et-cmp-avg', '.et-cmp-pct']) assert.ok(css.includes(c), c);
});

test('ertektest.html: az ertektest-stats.js az ertektest.js után töltődik be, az analytics.js előtte', () => {
    const h = pub('ertektest.html');
    const idx = n => h.indexOf('<script src="' + n + '">');
    assert.ok(idx('analytics.js') > 0 && idx('ertektest.js') > idx('analytics.js'));
    assert.ok(idx('ertektest-stats.js') > idx('ertektest.js'));
    assert.ok(idx('femtest.js') < idx('ertektest.js'), 'a femtest a kit előtt regisztrálja magát');
});

test('minden mód valós eredményéből készült beküldés átmegy a Worker ellenőrzésén (adatséma-kompatibilitás)', () => {
    const cyc = [2, -1, 1, 0, -2];
    const ansOf = (list, f) => { const a = {}; list.forEach((s, i) => { a[s.id] = f(s, i); }); return a; };
    const rs = {};
    for (const m of ['short', 'long', 'xlong']) {
        const a = ansOf(D.A_LISTS[m], (s, i) => cyc[(i * 3) % 5]);
        const hasB = !!(D.B_LISTS[m] && D.B_LISTS[m].length);
        if (hasB) Object.assign(a, ansOf(D.B_LISTS[m], (s, i) => cyc[i % 5]));
        rs[m] = C.summarizeValues(m, a, { b: hasB, c: false, picks: [], mirror: [], stars: {} });
    }
    rs.hlong = C.summarizeHated(ansOf(D.B_LISTS.hlong, (s, i) => cyc[(i * 2) % 5]));
    for (const [k, r] of Object.entries(rs)) {
        const p = St.buildPayload(r, { kind: r.s ? 'values' : 'hated', dur: 300 });
        assert.ok(p, k + ': a buildPayload nem adhat null-t a jelenlegi tesztverzióra');
        assert.ok(S.cleanSubmission(p), k + ': a Worker visszautasítaná a beküldést (ellenőrizd a whitelisteket a src/stats.js-ben)');
    }
});
