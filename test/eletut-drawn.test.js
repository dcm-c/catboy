'use strict';
// A kézzel rajzolt (pasztell) kellékek: érvényes SVG-részletek, és minden használt kulcsnak van rajza.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pub = path.join(__dirname, '..', 'public');
global.MFSZ = global.MFSZ || {};
require(path.join(pub, 'eletut-assets.js'));
const emoji = Object.assign({}, global.MFSZ.assets);
require(path.join(pub, 'eletut-drawn.js'));
const M = global.MFSZ;

function wellFormed(svg) {
    const stack = [];
    const re = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g;
    let m, rest = svg.replace(re, '');
    while ((m = re.exec(svg))) {
        if (m[4]) continue;
        if (m[1]) { if (stack.pop() !== m[2]) return false; } else stack.push(m[2]);
    }
    return stack.length === 0 && !/[<>]/.test(rest);
}

test('a kézzel rajzolt kellékek felülírják az emojit, és érvényes SVG-részletek', () => {
    assert.ok(M.drawnKeys.length >= 50, 'legalább 50 saját rajz');
    for (const k of M.drawnKeys) {
        const a = M.assets[k];
        assert.equal(typeof a, 'string', k);
        assert.ok(a.startsWith('<'), k);
        assert.ok(wellFormed(a), k + ': nem jól formált');
        assert.ok(!/NaN|undefined|null/.test(a), k + ': érvénytelen szám');
    }
});

test('a legcsúnyább emoji-tárgyak mind le vannak cserélve', () => {
    ['bed', 'couch', 'mirror', 'picture', 'plant', 'package', 'cat', 'shark', 'hedgehog', 'transflag', 'rainbowflag', 'books', 'keyboard', 'gamepad',
        'cupstraw', 'tree', 'pine', 'house', 'store', 'dept', 'office', 'truck', 'icecream', 'laptop', 'pc', 'phone', 'cake', 'teddy', 'slot', 'tshirt', 'dress'].forEach(k => {
        assert.ok(M.drawnKeys.includes(k), k);
        assert.notEqual(M.assets[k], emoji[k], k);
    });
});

test('minden kellék-kulcs, amit a kód használ, létezik', () => {
    const files = ['eletut-art.js', 'eletut-props.js', 'eletut-sets-home.js', 'eletut-sets-outdoor.js', 'eletut-sets-places.js', 'eletut-shots.js'];
    const used = new Set();
    for (const f of files) {
        const src = fs.readFileSync(path.join(pub, f), 'utf8');
        for (const m of src.matchAll(/\bprop\('([a-z0-9]+)'/g)) used.add(m[1]);
        for (const m of src.matchAll(/iconProp\('([a-z0-9]+)'/g)) used.add(m[1]);
    }
    for (const k of used) assert.ok(M.assets[k], 'hiányzó kellék: ' + k);
});
