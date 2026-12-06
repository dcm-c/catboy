// =========================================================
// ŰRLAPOK (kliens) – kapcsolatfelvétel és unban-kérelem a saját végpontunkra (src/forms.js), Discord-webhookra
//
// Használat: <form data-mfsz-form="contact|unban" data-privacy-gate> … <div data-form-captcha></div> … </form>
// A script a Cloudflare Turnstile captchát jeleníti meg (a kulcsot a /api/form/config adja), JSON-ban küldi be az űrlapot,
// és visszajelzést ad: küldés közben, sikeres elküldés után (külön panel), illetve hiba esetén (mezőnként és összesítve).
// Képbeküldéshez ugyanez a minta használható majd: új data-mfsz-form típus + új bejegyzés a Worker KINDS táblájában.
// =========================================================
(function () {
    'use strict';

    var ENDPOINT = '/api/form/';
    var TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    var configPromise = null;
    var turnstilePromise = null;

    function el(tag, cls, html) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (html !== undefined) n.innerHTML = html;
        return n;
    }

    function loadConfig() {
        if (!configPromise) {
            configPromise = fetch(ENDPOINT + 'config', { headers: { Accept: 'application/json' } })
                .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
                .catch(function () { return null; });
        }
        return configPromise;
    }

    function loadTurnstile() {
        if (window.turnstile) return Promise.resolve(window.turnstile);
        if (!turnstilePromise) {
            turnstilePromise = new Promise(function (resolve, reject) {
                var s = document.createElement('script');
                s.src = TURNSTILE_SRC;
                s.async = true;
                s.defer = true;
                s.onload = function () { window.turnstile ? resolve(window.turnstile) : reject(new Error('nincs turnstile')); };
                s.onerror = function () { reject(new Error('nem töltődött be')); };
                document.head.appendChild(s);
            });
        }
        return turnstilePromise;
    }

    function setup(form) {
        var kind = form.getAttribute('data-mfsz-form');
        var submit = form.querySelector('[type="submit"]');
        if (!kind || !submit) return;

        var startedAt = Date.now();
        var token = '';
        var widgetId = null;
        var busy = false;
        var submitLabel = submit.innerHTML;

        // Csalimező: emberek nem látják és nem érik el, a botok kitöltik
        var hp = el('div', 'form-hp');
        hp.setAttribute('aria-hidden', 'true');
        hp.innerHTML = '<label>Ne töltsd ki: <input type="text" name="website" tabindex="-1" autocomplete="off"></label>';
        form.appendChild(hp);

        var box = form.querySelector('[data-form-captcha]');
        if (!box) {
            box = el('div');
            box.setAttribute('data-form-captcha', '');
            form.insertBefore(box, submit.closest('.text-center, .mb-3, .mb-4') || submit);
        }
        box.classList.add('form-captcha');
        var captchaMount = el('div', 'form-captcha-widget');
        box.appendChild(captchaMount);

        var status = el('div', 'form-status');
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        status.setAttribute('data-no-uwu', '');
        form.insertBefore(status, submit.closest('.text-center, .mb-3, .mb-4') || submit);

        var panel = el('div', 'form-success');
        panel.hidden = true;
        panel.tabIndex = -1;
        panel.setAttribute('data-no-uwu', '');
        form.parentNode.insertBefore(panel, form);

        function say(type, msg) {
            status.className = 'form-status' + (msg ? ' is-' + type : '');
            status.textContent = msg || '';
        }

        function clearFieldErrors() {
            Array.prototype.forEach.call(form.querySelectorAll('.is-invalid'), function (n) { n.classList.remove('is-invalid'); });
            Array.prototype.forEach.call(form.querySelectorAll('.form-field-error'), function (n) { n.remove(); });
        }

        function showFieldErrors(fields) {
            var first = null;
            Object.keys(fields || {}).forEach(function (name) {
                var input = form.elements[name];
                if (!input || input.type === 'hidden') return;
                input.classList.add('is-invalid');
                var msg = el('div', 'form-field-error');
                msg.textContent = fields[name];
                var anchor = input.closest('.mb-3, .mb-4') || input;
                anchor.appendChild(msg);
                if (!first) first = input;
            });
            if (first && first.focus) first.focus();
        }

        function refreshGate() {
            var gateCheck = form.querySelector('.privacy-gate input[type="checkbox"]');
            if (gateCheck && !submit.hasAttribute('data-gate-locked')) gateCheck.dispatchEvent(new Event('change'));
        }

        function resetCaptcha() {
            token = '';
            if (widgetId !== null && window.turnstile) { try { window.turnstile.reset(widgetId); } catch (e) { /* nem baj */ } }
        }

        function setBusy(on) {
            busy = on;
            submit.disabled = on || submit.hasAttribute('data-gate-locked');
            if (!on) refreshGate();   // az adatkezelési kapu dönti el, hogy a gomb aktív-e
            if (on) submit.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Küldés…';
            else submit.innerHTML = submitLabel;
            form.setAttribute('aria-busy', on ? 'true' : 'false');
        }

        function lock(msg) {
            // Nincs beállítva / nem elérhető: nem lehet küldeni, de az oldal használható marad
            submit.disabled = true;
            submit.setAttribute('data-gate-locked', '');
            say('warn', msg);
            captchaMount.textContent = '';
        }

        // Opcionális funkció (pl. képbeküldés): amíg a szerver nem jelzi késznek, az egész szakasz rejtve marad
        var feature = form.closest('[data-form-feature]');
        var fileInput = form.querySelector('input[type="file"]');
        var preview = form.querySelector('[data-img-preview]');
        var maxBytes = 4 * 1024 * 1024, maxFiles = 3, maxTotal = 8 * 1024 * 1024;
        var previewUrls = [];

        function clearPreview() {
            previewUrls.forEach(function (u) { URL.revokeObjectURL(u); });
            previewUrls = [];
            if (preview) { preview.hidden = true; preview.textContent = ''; }
        }
        if (fileInput) {
            fileInput.addEventListener('change', function () {
                clearPreview();
                var files = Array.prototype.slice.call(fileInput.files || []);
                if (!files.length) return;
                var total = 0, problem = '';
                if (files.length > maxFiles) problem = 'Legfeljebb ' + maxFiles + ' képet küldhetsz be egy posztban.';
                files.forEach(function (f) {
                    total += f.size;
                    if (!problem && !/^image\/(png|jpeg|webp)$/.test(f.type)) problem = 'Csak PNG, JPEG vagy WebP kép tölthető fel.';
                    if (!problem && f.size > maxBytes) problem = 'Egy kép legfeljebb ' + Math.round(maxBytes / 1048576) + ' MB lehet.';
                });
                if (!problem && total > maxTotal) problem = 'A képek együtt legfeljebb ' + Math.round(maxTotal / 1048576) + ' MB-ot tehetnek ki.';
                if (problem) { fileInput.value = ''; say('error', problem); return; }
                say('', '');
                if (preview) {
                    // Az előnézet csak a böngészőben él (blob:), nem megy sehova
                    files.forEach(function (f, i) {
                        var u = URL.createObjectURL(f);
                        previewUrls.push(u);
                        var im = document.createElement('img');
                        im.src = u; im.alt = 'A(z) ' + (i + 1) + '. kiválasztott kép előnézete'; im.className = 'img-fluid rounded me-2 mb-2';
                        im.style.maxHeight = '140px';
                        preview.appendChild(im);
                    });
                    preview.hidden = false;
                }
            });
            form.addEventListener('reset', clearPreview);
        }

        // Captcha és beállítás betöltése
        loadConfig().then(function (cfg) {
            if (feature) {
                if (!cfg || !cfg.ready || !cfg.ready[kind]) return null;   // kikapcsolva: marad rejtve, nincs hibaüzenet
                feature.hidden = false;
                if (cfg.imageMaxBytes) maxBytes = cfg.imageMaxBytes;
                if (cfg.imageMaxFiles) maxFiles = cfg.imageMaxFiles;
                if (cfg.imageMaxTotal) maxTotal = cfg.imageMaxTotal;
            }
            if (!cfg || !cfg.turnstileSiteKey || !(cfg.ready && cfg.ready[kind])) {
                lock('Az űrlap most nem érhető el. Kérjük, próbáld később, vagy keress minket a Discordon.');
                return null;
            }
            return loadTurnstile().then(function (ts) {
                widgetId = ts.render(captchaMount, {
                    sitekey: cfg.turnstileSiteKey,
                    action: kind,   // a token csak ehhez az űrlaphoz érvényes (a szerver ellenőrzi)
                    language: 'hu',
                    theme: 'auto',
                    callback: function (t) { token = t; if (status.classList.contains('is-error') && /captcha/i.test(status.textContent)) say('', ''); },
                    'expired-callback': function () { token = ''; },
                    'error-callback': function () { token = ''; say('error', 'A captcha nem töltődött be, frissítsd az oldalt, vagy próbáld később.'); }
                });
            }).catch(function () {
                say('error', 'A captcha nem töltődött be (tiltja valamilyen böngészőbővítmény?). Engedélyezd a challenges.cloudflare.com-ot, majd frissíts.');
            });
        });

        function collectMultipart() {
            var fd = new FormData();
            Array.prototype.forEach.call(form.elements, function (n) {
                if (!n.name || n.type === 'submit' || n.type === 'button' || n.disabled) return;
                if (n.type === 'file') { Array.prototype.forEach.call(n.files || [], function (f) { fd.append(n.name, f); }); return; }
                fd.append(n.name, n.type === 'checkbox' ? String(n.checked) : n.value);
            });
            fd.append('captcha', token);
            fd.append('fill_ms', String(Date.now() - startedAt));
            return fd;
        }

        function collect() {
            var data = {};
            Array.prototype.forEach.call(form.elements, function (n) {
                if (!n.name || n.type === 'submit' || n.type === 'button' || n.disabled) return;
                data[n.name] = n.type === 'checkbox' ? n.checked : n.value;
            });
            data.captcha = token;
            data.fill_ms = Date.now() - startedAt;
            return data;
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (busy || submit.hasAttribute('data-gate-locked')) return;
            clearFieldErrors();
            say('', '');
            if (!form.checkValidity()) { form.reportValidity(); return; }
            var pr = form.elements.privacy_read;
            if (!pr || !pr.value) return;                       // a kapu (privacy-gate.js) megnyitja a tájékoztatót
            if (!token) { say('error', 'Előbb pipáld be a captchát ("nem vagyok robot").'); return; }

            setBusy(true);
            say('info', 'Küldés folyamatban…');
            var req = fileInput
                ? { method: 'POST', headers: { Accept: 'application/json' }, body: collectMultipart() }   // a Content-Type-ot (boundary) a böngésző adja
                : { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(collect()) };
            fetch(ENDPOINT + kind, req).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
            }).then(function (res) {
                setBusy(false);
                var d = res.data || {};
                if (res.status === 200 && d.ok) { success(d.message, d.ref); return; }
                resetCaptcha();   // a captcha-token egyszer használható
                if (d.code === 'validation') { say('error', d.error || 'Néhány mező javításra szorul.'); showFieldErrors(d.fields); return; }
                if (d.code === 'rate_limited') {
                    var min = Math.max(1, Math.ceil((d.retryAfter || 60) / 60));
                    say('error', 'Túl sok küldés rövid idő alatt. Próbáld újra kb. ' + min + ' perc múlva.');
                    return;
                }
                say('error', d.error || 'Nem sikerült elküldeni, próbáld újra később.');
            }).catch(function () {
                setBusy(false);
                resetCaptcha();
                say('error', 'Nem sikerült elérni a szervert. Ellenőrizd a kapcsolatot, és próbáld újra, az írt szöveg megmaradt.');
            });
        });

        function success(message, ref) {
            say('', '');
            panel.innerHTML = '<div class="form-success-emoji" aria-hidden="true">💌</div>' +
                '<h3 class="h4 fw-bold mb-2">Sikeresen elküldve!</h3><p class="mb-3"></p>' +
                '<button type="button" class="btn btn-sm btn-outline-primary rounded-pill" data-form-again>Új ' + (kind === 'unban' ? 'kérelem' : kind === 'image' ? 'kép' : 'üzenet') + '</button>';
            panel.querySelector('p').textContent = message || 'Köszönjük, megkaptuk!';
            if (ref && /^[A-Z]{2}-[A-Z0-9]{8}$/.test(String(ref))) {
                // Követési azonosító: csak a Discord-üzenetben és itt él, a szerver nem tárolja
                var box = el('div', 'form-ref');
                box.innerHTML = '<div class="form-ref-label">' + (kind === 'image' ? 'Az azonosítód (ha vissza akarod vonni a képet, hivatkozz rá)' : 'Az azonosítód (hivatkozz rá, ha rákérdezel)') + '</div><code class="form-ref-code" data-no-uwu></code>' +
                    '<div class="form-ref-note">' + (kind === 'image' ? 'Jegyezd fel vagy másold ki: ez az oldal bezárása után már nem látszik, és a kép visszavonásához erre lesz szükség.' : 'Jegyezd fel vagy másold ki: ez az oldal bezárása után már nem látszik, és mi sem tároljuk a neveddel összekötve.') + '</div>';
                box.querySelector('code').textContent = ref;
                var copy = el('button', 'btn btn-sm btn-outline-secondary rounded-pill ms-2', 'Másolás');
                copy.type = 'button';
                copy.addEventListener('click', function () {
                    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ref).then(function () { copy.textContent = 'Másolva'; }, function () { copy.textContent = 'Jelöld ki'; });
                    else copy.textContent = 'Jelöld ki';
                });
                box.querySelector('code').after(copy);
                panel.querySelector('p').after(box);
            }
            if (kind === 'unban' && ref) {
                // Ha a szerver követi a kérelmeket, az azonosítóval a Szabályzat oldalon megnézhető a döntés és a megjegyzés
                loadConfig().then(function (cfg) {
                    if (!cfg || !cfg.ready || !cfg.ready.unbanStatus) return;
                    var note = panel.querySelector('.form-ref-note');
                    if (note) note.textContent = 'Jegyezd fel vagy másold ki: ez az oldal bezárása után már nem látszik. Az azonosítóval a Szabályzat oldalon bármikor megnézheted a kérelmed állapotát és a moderátorok megjegyzését.';
                    var a = el('a', 'btn btn-sm btn-primary rounded-pill mb-3');
                    a.href = '/rules#unbanStatusCollapse';
                    a.textContent = 'Állapot ellenőrzése';
                    var anchor = panel.querySelector('.form-ref');
                    if (anchor) anchor.after(a);
                });
            }
            panel.querySelector('[data-form-again]').addEventListener('click', function () {
                form.reset();
                refreshGate();
                startedAt = Date.now();
                resetCaptcha();
                panel.hidden = true;
                form.hidden = false;
            });
            form.hidden = true;
            panel.hidden = false;
            panel.focus();
            if (panel.scrollIntoView) panel.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
    }

    function init() {
        Array.prototype.forEach.call(document.querySelectorAll('form[data-mfsz-form]'), setup);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
