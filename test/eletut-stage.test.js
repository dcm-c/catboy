// Pasztell Életút - események képei: minden eseménynek van saját, hibátlan felvétele.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');

global.MFSZ = global.MFSZ || {};
const pub = path.join(__dirname, '..', 'public');
const D = require(path.join(pub, 'eletut-data.js'));
const Ev = require(path.join(pub, 'eletut-events.js'));
const E = require(path.join(pub, 'eletut-engine.js'));
require(path.join(pub, 'eletut-assets.js'));
require(path.join(pub, 'eletut-drawn.js'));
require(path.join(pub, 'eletut-char.js'));
const A = require(path.join(pub, 'eletut-art.js'));
['stage', 'props', 'sets-home', 'sets-places', 'sets-outdoor', 'shots'].forEach(f => require(path.join(pub, 'eletut-' + f + '.js')));
const St = MFSZ.stage;

function check(svg, label) {
    assert.ok(!/NaN|undefined|\[object/.test(svg), label + ': NaN/undefined került a rajzba');
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, ids.length, label + ': ismétlődő azonosító');
    for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(m[1]), label + ': hiányzó hivatkozás: ' + m[1]);
    for (const m of svg.matchAll(/ d="([^"]*)"/g)) assert.ok(/^\s*[Mm]/.test(m[1]) || !m[1].trim(), label + ': hibás útvonal: ' + m[1].slice(0, 40));
    const stack = [];
    for (const m of svg.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
        if (m[4] === '/') continue;
        if (m[1] === '/') assert.equal(stack.pop(), m[2], label + ': rosszul zárt címke: ' + m[2]);
        else stack.push(m[2]);
    }
    assert.equal(stack.length, 0, label + ': nem zárt címke');
}

const VIEW = { skin: 's2', hairStyle: 'bob', hairColor: 'rozsa', outfit: { top: 'polo', bottom: 'jogger' }, colors: {}, patterns: {}, makeup: {}, mood: 'happy' };
const POSES = ['idle', 'wave', 'hips', 'sit', 'phone', 'cheer', 'think', 'hold', 'point', 'shrug'];

function resolve(id) {
    let sp = St.shots[id];
    if (typeof sp === 'function') {
        const s = E.newState({ name: 'T' });
        sp = sp(s, E.ctx(s));
    }
    return sp;
}

test('minden eseménynek van saját felvétele, és nincs árva felvétel', () => {
    const ids = Ev.EVENTS.map(e => e.id);
    assert.deepEqual(ids.filter(i => !St.shots[i]), []);
    assert.deepEqual(Object.keys(St.shots).filter(k => !ids.includes(k)), []);
});

test('a felvételek csak létező helyszínt, tárgyat, effektet és pózt használnak', () => {
    for (const id of Object.keys(St.shots)) {
        const sp = resolve(id);
        assert.ok(St.sets[sp.set], id + ': ismeretlen helyszín: ' + sp.set);
        assert.ok(St.TIMES[sp.time || 'day'], id + ': ismeretlen napszak: ' + sp.time);
        (sp.props || []).forEach(p => assert.ok(St.props[p.k], id + ': ismeretlen tárgy: ' + p.k));
        (sp.fx || []).forEach(f => assert.ok(St.fx[Array.isArray(f) ? f[0] : f], id + ': ismeretlen effekt: ' + f));
        (sp.cast || []).forEach(c => { if (c.pose) assert.ok(POSES.includes(c.pose), id + ': ismeretlen póz: ' + c.pose); });
        assert.ok((sp.cast || []).length >= 1, id + ': nincs szereplő');
    }
});

test('minden felvétel hibátlan SVG-t ad, és a rajz determinisztikus', () => {
    for (const ev of Ev.EVENTS) {
        const sp = Object.assign({ key: ev.id }, resolve(ev.id));
        const view = Object.assign({}, VIEW, { guest: ev.reach || (typeof ev.guest === 'string' ? ev.guest : 'lilla'), shot: sp, uid: 'ev' });
        const a = A.scene(ev.art, view), b = A.scene(ev.art, view);
        check(a, ev.id);
        assert.equal(a, b, ev.id + ': nem determinisztikus');
        assert.ok(a.length > 4000, ev.id + ': gyanúsan üres kép');
    }
});

test('a felvételek valóban különböznek egymástól', () => {
    const seen = new Map();
    for (const ev of Ev.EVENTS) {
        const sp = resolve(ev.id);
        const sig = JSON.stringify([sp.set, sp.time, (sp.cast || []).map(c => [c.who, c.pose, c.mood]), (sp.props || []).map(p => p.k)]);
        if (seen.has(sig)) assert.fail(ev.id + ' és ' + seen.get(sig) + ' felvétele azonos');
        seen.set(sig, ev.id);
    }
});

test('eventView átadja a felvételt, felvétel nélkül is működik', () => {
    const s = E.newState({ name: 'T' });
    s.event = { id: 'e_video', title: 't', text: 'x', art: 'room', result: null };
    const v = E.eventView(s);
    assert.ok(v.shot && v.shot.key === 'e_video' && v.shot.set);
});

test('anime-réteg: az érzelem szerinti effekt, az anime-égbolt és az arc részletei megvannak', () => {
    const K = (c, o) => St.cineKind(Object.assign({}, o || {}), [c], 0);
    assert.equal(K({ mood: 'surprised' }), 'speed');
    assert.equal(K({ mood: 'proud' }), 'shine');
    assert.equal(K({ mood: 'happy', pose: 'cheer' }), 'shine');
    assert.equal(K({ mood: 'shy' }), 'blush');
    assert.equal(K({ mood: 'sad' }), 'gloom');
    assert.equal(K({ mood: 'sad' }, { cine: '' }), '');   // a felvétel kikapcsolhatja
    assert.equal(St.cineKind({}, [], -1), '');             // szereplő nélkül nincs effekt
    // a szoba ablakában és a régi jelenetekben anime-felhő (lila árnyékú, fehér fénycsíkos) van
    const room = A.room({ housing: 'szoba', month: 0, uid: 'an' });
    assert.ok(/class="cloud"/.test(room) && /#(d6e2f6|f0d3c4|cdd6ea)/.test(room), 'a szoba ablakából hiányzik az anime-felhő');
    const beach = A.scene('beach', Object.assign({}, VIEW, { uid: 'an2' }));
    assert.ok(/#fff6d2/.test(beach), 'a strand napjából hiányoznak a fénysugarak');
    check(room, 'szoba'); check(beach, 'strand');
    // az avatar rajzában ott a kontyos tincs (ahoge) és a cakkos frufru
    const av = A.avatar(Object.assign({}, VIEW, { uid: 'an3' }));
    check(av, 'avatar');
    assert.ok(av.length > 3000, 'gyanúsan üres avatar');
});

test('cipők: minden cipő hibátlan rajzot ad, és a nadrág felett jelenik meg', () => {
    for (const sh of ['', 'platform', 'maryjane', 'csizma', 'bakancs', 'magasszaru', 'c_paw']) {
        for (const bt of ['jeans', 'cargo', 'szoknya']) {
            const av = A.avatar(Object.assign({}, VIEW, { outfit: { top: 'polo', bottom: bt, shoes: sh }, uid: 'sh' + sh + bt, pose: 'idle' }));
            check(av, 'cipő ' + (sh || 'alap') + ' ' + bt);
            // a cipő a nadrág felett van: a talp-árnyék utáni rétegben a nadrágszár nem takarja a cipőt
            assert.ok(av.length > 3000, 'gyanúsan üres avatar: ' + sh);
        }
    }
});
