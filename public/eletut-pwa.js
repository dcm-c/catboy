// =========================================================
// PWA: a szolgáltatás-munkás regisztrálása és a "Telepítés" gomb az Életút oldalon (docs/PWA.md)
// Nem küld semmit sehova: a munkás csak a böngésző gyorsítótárába tölti le az oldal statikus fájljait.
// =========================================================
(function () {
    'use strict';
    var box = document.getElementById('el-pwa');
    var btn = document.getElementById('el-pwa-install');
    var note = document.getElementById('el-pwa-note');
    var deferred = null;

    function standalone() {
        return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    }
    function say(text) { if (note) { note.textContent = text; } if (box) { box.hidden = !text && !(btn && !btn.hidden); } }
    function show(el, on) { if (el) el.hidden = !on; if (box && on) box.hidden = false; }

    // Szolgáltatás-munkás: csak biztonságos környezetben (https vagy localhost) és csak ha a böngésző tudja
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('/sw.js').then(function () {
                return navigator.serviceWorker.ready;
            }).then(function () {
                if (!navigator.onLine) return;
                if (standalone()) say('Telepítve: kapcsolat nélkül is játszhatsz. A mentés a készülékeden van.');
                else say('Ez a játék offline is fut, miután egyszer betöltődött.');
            }).catch(function () { /* nem baj: a játék enélkül is működik */ });
        });
    }

    // Telepítés gomb (Chrome/Edge/Android): a böngésző jelzi, ha telepíthető
    window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferred = e;
        if (!standalone()) show(btn, true);
    });
    if (btn) {
        btn.addEventListener('click', function () {
            if (!deferred) return;
            var p = deferred; deferred = null; show(btn, false);
            p.prompt();
            if (p.userChoice) p.userChoice.then(function (c) { if (c && c.outcome === 'accepted') say('Telepítve! Keresd a kezdőképernyődön az Életút ikont. 🎀'); });
        });
    }
    window.addEventListener('appinstalled', function () { deferred = null; show(btn, false); say('Telepítve! Keresd a kezdőképernyődön az Életút ikont. 🎀'); });

    // iOS Safari: nincs telepítési kérés, kézzel kell a Megosztás menüből
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !standalone()) say('Telepítés iPhone-on vagy iPaden: Safariban a Megosztás gomb → „Főképernyőhöz adás”.');

    // Kapcsolat nélkül is jelezzük, hogy a játék fut
    window.addEventListener('offline', function () { say('Nincs hálózat, de a játék így is fut, a mentés a készüléken marad.'); });
    window.addEventListener('online', function () { say(standalone() ? '' : 'Újra van hálózat.'); });
})();
