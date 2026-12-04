// =========================================================
// „NEM VAGYOK ROBOT” (Cloudflare Turnstile) a statisztikához és az Értékteszt beküldéséhez
//
// A site key-t a /api/form/config adja (ha a Turnstile nincs beállítva, a kulcs null: ilyenkor nincs widget, és a szerver sem kér tokent).
// A widget csak akkor töltődik be, amikor valóban kell (a Cloudflare szkriptje ekkor kap először kérést a böngészőtől).
// A tokent a kérés X-Captcha-Token fejléce viszi; a szerver ellenőrzi, a token az oldalhoz és a művelethez (action) kötött, egyszer használható.
//
//   var h = MFSZCaptcha.mount(tárolóElem, 'művelet', { label: 'Igazold…' });   // h.ready: Promise<bool> (kell-e egyáltalán)
//   h.ready.then(function (kell) { ... h.token() ... h.reset() ... h.destroy() });
//   MFSZCaptcha.solve(tárolóElem, 'művelet', 'Szöveg').then(function (token) { /* '' ha nincs captcha */ });
// =========================================================
(function (root) {
    'use strict';

    var CONFIG_URL = '/api/form/config';
    var TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    var HEADER = 'X-Captcha-Token';
    var configPromise = null, scriptPromise = null;

    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }

    function loadConfig() {
        if (!configPromise) {
            configPromise = fetch(CONFIG_URL, { headers: { Accept: 'application/json' } })
                .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
                .catch(function () { return null; });
        }
        return configPromise;
    }

    function loadScript() {
        if (root.turnstile) return Promise.resolve(root.turnstile);
        if (!scriptPromise) {
            scriptPromise = new Promise(function (resolve, reject) {
                var s = document.createElement('script');
                s.src = TURNSTILE_SRC; s.async = true; s.defer = true;
                s.onload = function () { root.turnstile ? resolve(root.turnstile) : reject(new Error('nincs turnstile')); };
                s.onerror = function () { reject(new Error('nem töltődött be')); };
                document.head.appendChild(s);
            });
        }
        return scriptPromise;
    }

    function mount(container, action, opts) {
        opts = opts || {};
        var box = el('div', 'mfsz-captcha');
        box.setAttribute('data-no-uwu', '');
        var token = '', widgetId = null, waiters = [], gone = false;
        var h = {
            token: function () { return token; },
            reset: function () {
                token = '';
                if (widgetId !== null && root.turnstile) { try { root.turnstile.reset(widgetId); } catch (e) { /* nem baj */ } }
            },
            // Megvárja a megoldást; '' (azonnal), ha nincs captcha; hibával elbukik, ha a widget nem töltődött be
            wait: function () {
                return h.ready.then(function (need) {
                    if (!need) return '';
                    if (token) return token;
                    if (h.failed) throw new Error('captcha');
                    return new Promise(function (resolve, reject) { waiters.push({ resolve: resolve, reject: reject }); });
                });
            },
            destroy: function () {
                gone = true;
                if (widgetId !== null && root.turnstile) { try { root.turnstile.remove(widgetId); } catch (e) { /* nem baj */ } }
                if (box.parentNode) box.parentNode.removeChild(box);
            },
            failed: false
        };
        container.appendChild(box);
        h.ready = loadConfig().then(function (cfg) {
            if (gone) return false;
            if (!cfg || !cfg.turnstileSiteKey) { box.hidden = true; return false; }     // nincs beállítva: nincs captcha
            if (opts.label) box.appendChild(el('p', 'mfsz-captcha-label', opts.label));
            var mountPoint = el('div', 'mfsz-captcha-widget');
            box.appendChild(mountPoint);
            return loadScript().then(function (ts) {
                if (gone) return false;
                widgetId = ts.render(mountPoint, {
                    sitekey: cfg.turnstileSiteKey,
                    action: action,                   // a token csak ehhez a művelethez érvényes (a szerver ellenőrzi)
                    language: 'hu',
                    theme: 'auto',
                    appearance: 'always',
                    callback: function (t) { token = t; var w = waiters; waiters = []; w.forEach(function (x) { x.resolve(t); }); },
                    'expired-callback': function () { token = ''; },
                    'error-callback': function () {
                        token = '';
                        box.appendChild(el('p', 'mfsz-captcha-error', 'Az ellenőrzés nem sikerült. Frissítsd az oldalt, vagy próbáld később.'));
                    }
                });
                return true;
            }).catch(function () {
                h.failed = true;
                box.appendChild(el('p', 'mfsz-captcha-error', 'A „nem vagyok robot” ellenőrzés nem töltődött be (tiltja valamilyen böngészőbővítmény?). Engedélyezd a challenges.cloudflare.com-ot, majd frissíts.'));
                var w = waiters; waiters = []; w.forEach(function (x) { x.reject(new Error('captcha')); });
                return true;
            });
        });
        return h;
    }

    // Kirajzolja a widgetet a tárolóban, megvárja a megoldást, majd eltünteti: Promise<token> ('' ha nincs captcha)
    function solve(container, action, label) {
        var h = mount(container, action, { label: label });
        return h.wait().then(function (t) { h.destroy(); return t; }, function (e) { throw e; });
    }

    root.MFSZCaptcha = { mount: mount, solve: solve, HEADER: HEADER };
})(typeof window !== 'undefined' ? window : globalThis);
