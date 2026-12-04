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
    function clearFx() { if (fx && fx.parentNode) fx.parentNode.removeChild(fx); fx = null; }

    function buildFx() {
        clearFx();
        if (!active() || !document.body || !info.fx.length || !info.motion || info.solemn || reducedMotion() || saveData()) return;
        fx = document.createElement('div');
        fx.id = 'season-fx';
        fx.setAttribute('aria-hidden', 'true');
        fx.setAttribute('data-motion', info.motion);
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
        } else {
            root.removeAttribute('data-season');
            root.removeAttribute('data-season-kind');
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
        var was = !!fx || !!chip;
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
