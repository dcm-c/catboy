// =========================================================
// SZEZONÁLIS TÉMA: ünnepi színvilág, finom díszek és rövid köszöntő (docs/SEASONS.md)
//
// Az ünnepnaptár a season.js-ben van (tiszta, tesztelt függvények); ez a fájl a megjelenítést köti be:
//  - <html data-season="..."> : a season.css ettől váltja az accent-színeket és a háttérátmenetet (a világos és a sötét témához is)
//  - hulló / emelkedő / villogó emoji-díszek (kikapcsolva: csökkentett mozgás, adattakarékos mód, emlékező napok, Buzi mód)
//  - egy kis köszöntő-kártya (munkamenetenként egyszer), a láblécben ki/be kapcsoló gomb
// A választás (kikapcsolás) a böngészőben marad (localStorage: mfsz-season), semmi nem megy ki a gépről.
// Előnézet: ?unnep=husvet-hetfo | ?unnep=pride | ?unnep=ki | ?unnep=auto (a munkamenet végéig marad)
// A <head>-ben, a theme.js és a season.js után, szinkron kell betölteni, hogy ne villanjon a régi szín.
// =========================================================
(function () {
    'use strict';
    var S = window.MFSZSeason;
    if (!S || !S.seasonFor) return;

    var root = document.documentElement;
    var KEY = 'mfsz-season';            // 'off', ha a látogató kikapcsolta
    var PREVIEW = 'mfsz-season-preview';
    var SEEN = 'mfsz-season-seen';
    var info = null;                    // a mai nap ünnepe (vagy az előnézeté)
    var enabled = true;
    var fx = null, chip = null, chipTimer = null;

    function get(store, k) { try { return window[store].getItem(k); } catch (e) { return null; } }
    function set(store, k, v) { try { if (v === null) window[store].removeItem(k); else window[store].setItem(k, v); } catch (e) { /* privát mód: nem baj */ } }

    function resolve() {
        var p = null;
        try {
            var q = new URLSearchParams(location.search).get('unnep');
            if (q !== null) set('sessionStorage', PREVIEW, (q === '' || q === 'auto') ? null : q);
        } catch (e) { /* régi böngésző */ }
        p = get('sessionStorage', PREVIEW);
        if (p === 'ki' || p === 'off') return { info: null, preview: true };
        if (p) { var r = S.byId(p); if (r) return { info: r, preview: true }; }
        return { info: S.seasonFor(new Date()), preview: false };
    }

    var resolved = resolve();
    info = resolved.info;
    enabled = resolved.preview ? true : get('localStorage', KEY) !== 'off';

    function theme() { return root.getAttribute('data-theme'); }
    // A Buzi mód a saját szivárványos világát hozza: ott az ünnepi téma szünetel
    function active() { return !!info && enabled && theme() !== 'buzi'; }

    function reducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    function saveData() { return !!(navigator.connection && navigator.connection.saveData); }

    // --- Díszek ---
    var scenery = [];                   // a téli díszlet elemei (hótakaró, adventi koszorú), kikapcsoláskor mind törlődik
    function clearFx() {
        if (fx && fx.parentNode) fx.parentNode.removeChild(fx);
        fx = null;
        while (scenery.length) { var n = scenery.pop(); if (n.parentNode) n.parentNode.removeChild(n); }
    }

    function buildFx() {
        clearFx();
        if (!active() || !document.body) return;
        if (info.winter) buildScenery();                 // a díszlet álló kép: csökkentett mozgásnál is látszik
        if (!info.motion || info.solemn || reducedMotion() || saveData()) return;
        if (info.winter) buildSnow();
        else if (info.fx.length) buildEmojis();
    }

    function newFx() {
        fx = document.createElement('div');
        fx.id = 'season-fx';
        fx.setAttribute('aria-hidden', 'true');
        fx.setAttribute('data-motion', info.motion);
        return fx;
    }

    // Emoji-díszek (húsvét, pünkösd, Pride stb.)
    function buildEmojis() {
        newFx();
        var narrow = window.innerWidth < 576;
        var n = Math.round((info.count || 14) * (narrow ? 0.6 : 1));
        for (var i = 0; i < n; i++) {
            var s = document.createElement('span');
            s.textContent = info.fx[i % info.fx.length];
            s.style.setProperty('--x', (Math.random() * 96).toFixed(1) + '%');
            s.style.setProperty('--y', (Math.random() * 90).toFixed(1) + '%');
            s.style.setProperty('--sz', (14 + Math.random() * 14).toFixed(0) + 'px');
            s.style.setProperty('--d', (info.motion === 'twinkle' ? 2.5 + Math.random() * 3 : 11 + Math.random() * 12).toFixed(1) + 's');
            s.style.setProperty('--delay', (-Math.random() * 20).toFixed(1) + 's');
            s.style.setProperty('--sway', ((Math.random() - 0.5) * 120).toFixed(0) + 'px');
            s.style.setProperty('--rot', ((Math.random() - 0.5) * 540).toFixed(0) + 'deg');
            fx.appendChild(s);
        }
        document.body.appendChild(fx);
    }

    // Igazi hó: puha fehér pelyhek és néhány hatágú kristály; a nagyobb pehely közelebb van: gyorsabb és élesebb (mélységhatás)
    function buildSnow() {
        newFx();
        var narrow = window.innerWidth < 576;
        var n = narrow ? 26 : 48;
        for (var i = 0; i < n; i++) {
            var crystal = i % 5 === 0;
            var size = crystal ? 12 + Math.random() * 11 : 3 + Math.random() * 8;
            var s = document.createElement('span');
            s.className = crystal ? 'flake flake-crystal' : 'flake';
            s.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
            s.style.setProperty('--sz', size.toFixed(1) + 'px');
            s.style.setProperty('--o', Math.min(0.95, 0.5 + size / 26).toFixed(2));
            s.style.setProperty('--d', Math.max(7, 19 - size * 0.55 + Math.random() * 6).toFixed(1) + 's');
            s.style.setProperty('--delay', (-Math.random() * 24).toFixed(1) + 's');
            s.style.setProperty('--sway', ((Math.random() - 0.5) * 140).toFixed(0) + 'px');
            s.style.setProperty('--rot', ((Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 300)).toFixed(0) + 'deg');
            fx.appendChild(s);
        }
        document.body.appendChild(fx);
    }

    // --- Téli díszlet: hótakaró a képernyő alján + adventi koszorú (a jégcsapok, a fenyőfüzér és a fák tisztán CSS-ből jönnek) ---
    var SVGNS = 'http://www.w3.org/2000/svg';
    function el(parent, name, attrs) {
        var e = document.createElementNS(SVGNS, name);
        for (var k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }
    // Rögzített magvú véletlen: a koszorú minden betöltéskor ugyanúgy néz ki (nem „ugrál”)
    function rng(seed) {
        return function () {
            seed |= 0; seed = seed + 0x6D2B79F5 | 0;
            var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
    }

    function buildWreath(lit) {
        var box = document.createElement('div');
        box.id = 'season-wreath';
        box.setAttribute('role', 'img');
        box.setAttribute('aria-label', 'Adventi koszorú, ' + lit + ' gyertya ég');
        var svg = el(box, 'svg', { viewBox: '0 0 120 112', width: '100%', height: '100%', focusable: 'false' });
        var rand = rng(2026);
        var cx = 60, cy = 82, rx = 48, ry = 20;
        // koszorú: sötét alap + sok rövid tűlevél + bogyók
        el(svg, 'ellipse', { cx: cx, cy: cy, rx: rx, ry: ry, fill: 'none', stroke: '#1f5237', 'stroke-width': 15 });
        var greens = ['#2f7a4d', '#245f3d', '#3d9460', '#2a6f46'];
        for (var i = 0; i < 150; i++) {
            var t = rand() * Math.PI * 2;
            var x = cx + Math.cos(t) * (rx + (rand() - 0.5) * 12), y = cy + Math.sin(t) * (ry + (rand() - 0.5) * 12);
            var ang = t + Math.PI / 2 + (rand() - 0.5) * 1.6, len = 5 + rand() * 6;
            el(svg, 'path', { d: 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'l' + (Math.cos(ang) * len).toFixed(1) + ' ' + (Math.sin(ang) * len).toFixed(1),
                stroke: greens[i % 4], 'stroke-width': 2.2, 'stroke-linecap': 'round', fill: 'none' });
        }
        // gyertyák (balról jobbra 1–4.; a 3. rózsaszín, a többi lila), a koszorún állnak
        var xs = [19, 45, 75, 101], colors = ['#7e57c2', '#7e57c2', '#ec7fb0', '#7e57c2'];
        for (var c = 0; c < 4; c++) {
            var u = (xs[c] - cx) / rx, by = cy - ry * Math.sqrt(Math.max(0, 1 - u * u)) + 4, top = by - 36;
            var on = c < lit;
            if (on) el(svg, 'circle', { cx: xs[c], cy: top - 6, r: 14, fill: 'rgba(255,205,90,.38)', 'class': 'wglow' });
            el(svg, 'rect', { x: xs[c] - 4.2, y: top, width: 8.4, height: by - top, rx: 1.6, fill: colors[c] });
            el(svg, 'rect', { x: xs[c] - 2.6, y: top + 2, width: 1.8, height: by - top - 8, rx: 0.9, fill: '#fff', opacity: 0.35 });
            el(svg, 'path', { d: 'M' + xs[c] + ' ' + top + 'v-3', stroke: '#3b2f2f', 'stroke-width': 1.2, 'stroke-linecap': 'round' });
            if (on) {
                var f = el(svg, 'g', { 'class': 'wflame' });
                el(f, 'path', { d: 'M' + xs[c] + ' ' + (top - 15) + 'C' + (xs[c] + 6) + ' ' + (top - 8) + ' ' + (xs[c] + 4.5) + ' ' + (top - 2) + ' ' + xs[c] + ' ' + (top - 2) + 'C' + (xs[c] - 4.5) + ' ' + (top - 2) + ' ' + (xs[c] - 6) + ' ' + (top - 8) + ' ' + xs[c] + ' ' + (top - 15) + 'Z', fill: '#ffb21e' });
                el(f, 'path', { d: 'M' + xs[c] + ' ' + (top - 10) + 'C' + (xs[c] + 3) + ' ' + (top - 6) + ' ' + (xs[c] + 2.2) + ' ' + (top - 2.6) + ' ' + xs[c] + ' ' + (top - 2.6) + 'C' + (xs[c] - 2.2) + ' ' + (top - 2.6) + ' ' + (xs[c] - 3) + ' ' + (top - 6) + ' ' + xs[c] + ' ' + (top - 10) + 'Z', fill: '#fff6bf' });
            }
        }
        // előtér: néhány tűlevél a gyertyatalpak előtt, piros bogyók és masni
        for (var j = 0; j < 40; j++) {
            var tt = Math.PI * (0.05 + rand() * 0.9);
            var px = cx + Math.cos(tt) * (rx + (rand() - 0.5) * 10), py = cy + Math.sin(tt) * (ry + (rand() - 0.5) * 8);
            var aa = tt + Math.PI / 2 + (rand() - 0.5) * 1.4, ll = 5 + rand() * 5;
            el(svg, 'path', { d: 'M' + px.toFixed(1) + ' ' + py.toFixed(1) + 'l' + (Math.cos(aa) * ll).toFixed(1) + ' ' + (Math.sin(aa) * ll).toFixed(1),
                stroke: greens[j % 4], 'stroke-width': 2.2, 'stroke-linecap': 'round', fill: 'none' });
        }
        for (var k = 0; k < 9; k++) {
            var bt = Math.PI * (0.08 + k * 0.105);
            el(svg, 'circle', { cx: (cx + Math.cos(bt) * rx).toFixed(1), cy: (cy + Math.sin(bt) * ry + (k % 2 ? 2 : -2)).toFixed(1), r: 2.6, fill: '#d63a3a' });
        }
        el(svg, 'path', { d: 'M60 100C48 92 42 104 46 108C52 110 58 106 60 100Z', fill: '#d63a3a' });
        el(svg, 'path', { d: 'M60 100C72 92 78 104 74 108C68 110 62 106 60 100Z', fill: '#bf2d2d' });
        el(svg, 'circle', { cx: 60, cy: 101, r: 3.4, fill: '#e24c4c' });
        document.body.appendChild(box);
        scenery.push(box);
    }

    function buildScenery() {
        var ground = document.createElement('div');
        ground.id = 'season-ground';
        ground.setAttribute('aria-hidden', 'true');
        document.body.appendChild(ground);
        scenery.push(ground);
        if (info.wreath > 0) buildWreath(info.wreath);
    }

    // --- Köszöntő-kártya ---
    function clearChip() {
        if (chipTimer) { clearTimeout(chipTimer); chipTimer = null; }
        if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
        chip = null;
    }

    function showChip() {
        clearChip();
        if (!active() || !document.body || info.quiet || !info.greeting) return;
        if (!resolved.preview && get('sessionStorage', SEEN) === info.id) return;   // munkamenetenként egyszer
        set('sessionStorage', SEEN, info.id);
        chip = document.createElement('div');
        chip.className = 'season-chip' + (info.solemn ? ' season-chip-solemn' : '');
        chip.setAttribute('role', 'status');
        chip.setAttribute('data-no-uwu', '');
        var text = document.createElement('span');
        text.className = 'season-chip-text';
        text.textContent = info.greeting;
        var small = document.createElement('span');
        small.className = 'season-chip-kind';
        var kindLabel = S.KIND_LABELS[info.kind];
        small.textContent = info.name + (kindLabel && kindLabel !== info.name ? ' · ' + kindLabel : '');
        var wrap = document.createElement('span');
        wrap.className = 'season-chip-body';
        wrap.appendChild(text); wrap.appendChild(small);
        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'season-chip-close';
        close.setAttribute('aria-label', 'Köszöntő bezárása');
        close.textContent = '×';
        close.addEventListener('click', clearChip);
        chip.appendChild(wrap); chip.appendChild(close);
        document.body.appendChild(chip);
        chipTimer = setTimeout(clearChip, 15000);
    }

    // --- Lábléc gomb (a lábléc később töltődik be: sync() hívja a script.js) ---
    function icon() {
        if (!info) return '🎀';
        if (info.solemn) return '🕯️';
        if (info.fx && info.fx.length) return info.fx[0];
        try { var m = info.greeting.match(/\p{Extended_Pictographic}/u); if (m) return m[0]; } catch (e) { /* régi böngésző */ }
        return '🎀';
    }

    function syncButton() {
        var btn = document.getElementById('btn-season');
        if (!btn) return;
        var visible = !!info && theme() !== 'buzi';
        btn.hidden = !visible;
        if (!visible) return;
        btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        btn.textContent = icon() + ' Ünnepi téma: ' + (enabled ? 'be' : 'ki');
        btn.setAttribute('title', info.name + ': az ünnepi színek és díszek ' + (enabled ? 'kikapcsolása' : 'bekapcsolása'));
    }

    // --- Alkalmazás ---
    function apply() {
        if (active()) {
            root.setAttribute('data-season', info.preset);
            root.setAttribute('data-season-kind', info.kind);
            if (info.winter) root.setAttribute('data-season-winter', ''); else root.removeAttribute('data-season-winter');
        } else {
            root.removeAttribute('data-season');
            root.removeAttribute('data-season-kind');
            root.removeAttribute('data-season-winter');
        }
        if (document.body) { buildFx(); }
        syncButton();
    }

    apply();                                      // a <head>-ben fut: a szín az első kirajzolás előtt beáll

    // Rejtett köszöntés a böngésző konzoljában (F12): csak ünnepnapon, helyben, semmi nem megy ki a gépről
    function consoleGreeting() {
        if (!active() || !info.greeting || !window.console || !console.info) return;
        try { console.info('%c' + info.greeting + ' – ' + info.name + ' · femboy.hu', 'font-weight:bold'); } catch (e) { /* nem baj */ }
    }

    document.addEventListener('DOMContentLoaded', function () {
        buildFx();
        showChip();
        syncButton();
        consoleGreeting();
    });
    document.addEventListener('themechange', function () {
        var was = !!fx || !!chip || scenery.length > 0;
        apply();
        if (active() && !was) showChip(); else if (!active()) clearChip();
    });

    document.addEventListener('click', function (e) {
        if (!e.target.closest || !e.target.closest('#btn-season')) return;
        enabled = !enabled;
        if (!resolved.preview) set('localStorage', KEY, enabled ? null : 'off');   // előnézetben nem mentünk semmit
        clearChip();
        apply();
        if (enabled) showChip();
    });

    window.MFSZSeasonUI = { sync: syncButton, current: function () { return info; }, enabled: function () { return enabled; } };
})();
