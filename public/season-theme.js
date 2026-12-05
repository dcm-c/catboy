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
        if (info.winter || info.scene) buildScenery();   // a díszlet álló kép: csökkentett mozgásnál is látszik
        if (info.emblem) buildEmblem();
        if (!info.motion || info.solemn || reducedMotion() || saveData()) return;
        if (info.winter) buildSnow();
        else if (info.scene) buildSprites();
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

    // Rajzolt hulló/emelkedő elemek (húsvéti tojás, szirom, láng, levél, szív stb.): a public/season/<név>-sprites.svg négy mezős lapjából
    // (a season.css a --v alapján választ mezőt), így nincs emoji, és minden eszközön ugyanúgy néz ki
    function buildSprites() {
        newFx();
        var narrow = window.innerWidth < 576;
        var n = Math.round((info.count || 14) * 1.3 * (narrow ? 0.6 : 1));
        for (var i = 0; i < n; i++) {
            var s = document.createElement('span');
            s.className = 'sp';
            s.style.setProperty('--v', String(i % 4));
            s.style.setProperty('--x', (Math.random() * 96).toFixed(1) + '%');
            s.style.setProperty('--y', (Math.random() * 90).toFixed(1) + '%');
            s.style.setProperty('--sz', (16 + Math.random() * 16).toFixed(0) + 'px');
            s.style.setProperty('--d', (info.motion === 'twinkle' ? 2.5 + Math.random() * 3 : 11 + Math.random() * 12).toFixed(1) + 's');
            s.style.setProperty('--delay', (-Math.random() * 20).toFixed(1) + 's');
            s.style.setProperty('--sway', ((Math.random() - 0.5) * 120).toFixed(0) + 'px');
            s.style.setProperty('--rot', ((Math.random() - 0.5) * 360).toFixed(0) + 'deg');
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
    // Adventi koszorú: hátsó fél (kép) + gyertyák és lángok (SVG, az adventi héthez igazodnak) + elülső fél (kép: lombozat, bogyók, masni)
    // A koszorú alapját a tools/build-season-art.py rajzolja (WR: ugyanazok a méretek).
    function buildWreath(lit) {
        var box = document.createElement('div');
        box.id = 'season-wreath';
        box.setAttribute('role', 'img');
        box.setAttribute('aria-label', 'Adventi koszorú, ' + lit + ' gyertya ég');
        function img(src) {
            var i = document.createElement('img');
            i.src = src; i.alt = ''; i.decoding = 'async'; i.draggable = false;
            return i;
        }
        box.appendChild(img('season/wreath-back.svg'));
        var svg = el(box, 'svg', { viewBox: '0 0 140 140', focusable: 'false', 'class': 'wreath-candles' });
        var defs = el(svg, 'defs', {});
        var gl = el(defs, 'radialGradient', { id: 'wg' });
        el(gl, 'stop', { offset: 0, 'stop-color': '#ffe9a8', 'stop-opacity': 0.9 });
        el(gl, 'stop', { offset: 0.45, 'stop-color': '#ffc95a', 'stop-opacity': 0.35 });
        el(gl, 'stop', { offset: 1, 'stop-color': '#ffc95a', 'stop-opacity': 0 });
        var fl = el(defs, 'linearGradient', { id: 'wf', x1: 0, y1: 1, x2: 0, y2: 0 });
        el(fl, 'stop', { offset: 0, 'stop-color': '#ff8a1c' });
        el(fl, 'stop', { offset: 0.6, 'stop-color': '#ffb62e' });
        el(fl, 'stop', { offset: 1, 'stop-color': '#ffe27a' });
        var cols = [['#5b3a9e', '#7f5bc4', '#9b7ee0'], ['#5b3a9e', '#7f5bc4', '#9b7ee0'], ['#d0558a', '#ee7fae', '#f9a8c9'], ['#5b3a9e', '#7f5bc4', '#9b7ee0']];
        for (var c = 0; c < 4; c++) {
            var g = el(defs, 'linearGradient', { id: 'wc' + c, x1: 0, y1: 0, x2: 1, y2: 0 });
            el(g, 'stop', { offset: 0, 'stop-color': cols[c][0] });
            el(g, 'stop', { offset: 0.4, 'stop-color': cols[c][2] });
            el(g, 'stop', { offset: 0.6, 'stop-color': cols[c][1] });
            el(g, 'stop', { offset: 1, 'stop-color': cols[c][0] });
        }
        // gyertyák balról jobbra 1–4.; a 3. rózsaszín (Gaudete), a többi lila
        var xs = [25, 55, 85, 115], cx = 70, cy = 96, rx = 50, ry = 19, hgt = 40, w = 9.6;
        for (var k = 0; k < 4; k++) {
            var x = xs[k], u = (x - cx) / rx, by = cy - ry * Math.sqrt(Math.max(0, 1 - u * u)) + 3, top = by - hgt;
            var on = k < lit;
            if (on) el(svg, 'circle', { cx: x, cy: top - 8, r: 21, fill: 'url(#wg)', 'class': 'wglow' });
            // test + fényes csík + a viasz teteje és egy csorgás
            el(svg, 'rect', { x: x - w / 2, y: top, width: w, height: hgt, rx: 1.4, fill: 'url(#wc' + k + ')' });
            el(svg, 'ellipse', { cx: x, cy: top, rx: w / 2, ry: 2, fill: cols[k][2] });
            el(svg, 'ellipse', { cx: x, cy: top + 0.2, rx: w / 2 - 1.4, ry: 1.2, fill: on ? '#fff0c4' : cols[k][1] });
            el(svg, 'path', { d: 'M' + (x - 2.6) + ' ' + (top + 1) + 'v' + (4 + (k % 2) * 3) + 'q1.1 1.6 2.2 0v-4.2z', fill: cols[k][2], opacity: 0.8 });
            el(svg, 'path', { d: 'M' + x + ' ' + (top - 0.5) + 'q0.5 -2.2 0.2 -3.6', stroke: '#2c2323', 'stroke-width': 1.1, 'stroke-linecap': 'round', fill: 'none' });
            if (on) {
                var f = el(svg, 'g', { 'class': 'wflame' });
                var wx = x + 0.2, wy = top - 3;
                el(f, 'path', { d: 'M' + wx + ' ' + (wy - 17) + 'C' + (wx + 2) + ' ' + (wy - 12) + ' ' + (wx + 5.6) + ' ' + (wy - 8) + ' ' + (wx + 4.8) + ' ' + (wy - 3.6) + 'C' + (wx + 4.2) + ' ' + (wy - 0.4) + ' ' + (wx + 1.8) + ' ' + wy + ' ' + wx + ' ' + wy + 'C' + (wx - 1.8) + ' ' + wy + ' ' + (wx - 4.2) + ' ' + (wy - 0.4) + ' ' + (wx - 4.8) + ' ' + (wy - 3.6) + 'C' + (wx - 5.6) + ' ' + (wy - 8) + ' ' + (wx - 2) + ' ' + (wy - 12) + ' ' + wx + ' ' + (wy - 17) + 'Z', fill: 'url(#wf)' });
                el(f, 'path', { d: 'M' + wx + ' ' + (wy - 10) + 'C' + (wx + 1.4) + ' ' + (wy - 7) + ' ' + (wx + 2.6) + ' ' + (wy - 4.6) + ' ' + (wx + 2) + ' ' + (wy - 2.4) + 'C' + (wx + 1.6) + ' ' + (wy - 0.8) + ' ' + (wx + 0.6) + ' ' + wy + ' ' + wx + ' ' + wy + 'C' + (wx - 0.6) + ' ' + wy + ' ' + (wx - 1.6) + ' ' + (wy - 0.8) + ' ' + (wx - 2) + ' ' + (wy - 2.4) + 'C' + (wx - 2.6) + ' ' + (wy - 4.6) + ' ' + (wx - 1.4) + ' ' + (wy - 7) + ' ' + wx + ' ' + (wy - 10) + 'Z', fill: '#fff6c8' });
                el(f, 'ellipse', { cx: wx, cy: wy - 1.6, rx: 1.5, ry: 1.9, fill: '#7fb4ff', opacity: 0.55 });
            }
        }
        box.appendChild(img('season/wreath-front.svg'));
        document.body.appendChild(box);
        scenery.push(box);
    }

    function buildScenery() {
        var ground = document.createElement('div');
        ground.id = 'season-ground';
        ground.setAttribute('aria-hidden', 'true');
        document.body.appendChild(ground);
        scenery.push(ground);
        if (info.winter && info.wreath > 0) buildWreath(info.wreath);
    }

    // Sarokdísz (kosár, kokárda, galamb, zászló stb.): egy önálló, a fájlban animált SVG, jobbra lent, ahol advent idején a koszorú áll
    function buildEmblem() {
        var box = document.createElement('div');
        box.id = 'season-emblem';
        box.setAttribute('aria-hidden', 'true');
        var i = document.createElement('img');
        i.src = 'season/' + info.preset + '-emblem.svg';
        i.alt = ''; i.decoding = 'async'; i.draggable = false;
        box.appendChild(i);
        document.body.appendChild(box);
        scenery.push(box);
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
            if (info.scene) root.setAttribute('data-season-scene', ''); else root.removeAttribute('data-season-scene');
        } else {
            root.removeAttribute('data-season');
            root.removeAttribute('data-season-kind');
            root.removeAttribute('data-season-winter');
            root.removeAttribute('data-season-scene');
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
