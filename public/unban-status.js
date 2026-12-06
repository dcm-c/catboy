// =========================================================
// UNBAN-KÉRELEM ÁLLAPOTA (kliens) – a beküldéskor kapott azonosítóval lekérdezhető a döntés és a moderátor megjegyzése
//
// A végpont (POST /api/form/unban-status, src/forms.js) captchával védett, ezért itt a Turnstile (captcha.js) fut. A szakasz addig rejtve marad,
// amíg a szerver nem jelzi késznek (ready.unbanStatus). A moderátor megjegyzését csak szövegként jelenítjük meg (textContent).
// =========================================================
(function () {
    'use strict';

    var form = document.getElementById('unbanStatusForm');
    if (!form || !window.MFSZCaptcha) return;
    var trigger = document.getElementById('unbanStatusTrigger');
    var collapse = document.getElementById('unbanStatusCollapse');
    var input = document.getElementById('unbanStatusRef');
    var out = document.getElementById('unbanStatusResult');
    var submit = form.querySelector('[type="submit"]');
    var captcha = null;
    var busy = false;

    var TONE = { pending: 'secondary', info: 'warning', accepted: 'success', rejected: 'danger' };

    function show(kind, title, body, note) {
        out.textContent = '';
        var box = document.createElement('div');
        box.className = 'alert alert-' + kind + ' mb-0';
        var h = document.createElement('div');
        h.className = 'fw-bold';
        h.textContent = title;
        box.appendChild(h);
        if (body) { var p = document.createElement('div'); p.className = 'small mt-1'; p.textContent = body; box.appendChild(p); }
        if (note) {
            var q = document.createElement('blockquote');
            q.className = 'mt-2 mb-0 small border-start border-3 ps-2';
            q.style.whiteSpace = 'pre-line';
            q.textContent = note;
            var lab = document.createElement('div');
            lab.className = 'small mt-2 fw-bold';
            lab.textContent = 'A moderátor megjegyzése:';
            box.appendChild(lab);
            box.appendChild(q);
        }
        out.appendChild(box);
    }

    function mountCaptcha() {
        if (captcha) return;
        captcha = window.MFSZCaptcha.mount(document.getElementById('unbanStatusCaptcha'), 'unban-status', { label: 'Igazold, hogy nem vagy robot:' });
    }

    fetch('/api/form/config', { headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (cfg) {
            if (!cfg || !cfg.turnstileSiteKey || !cfg.ready || !cfg.ready.unbanStatus) return;
            trigger.hidden = false;
            // A captcha csak a szakasz megnyitásakor töltődik be (előtte a Cloudflare nem kap kérést)
            collapse.addEventListener('shown.bs.collapse', mountCaptcha);
            if (collapse.classList.contains('show')) mountCaptcha();
        })
        .catch(function () { /* nincs szerver: marad rejtve */ });

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (busy) return;
        var ref = input.value.trim();
        if (!ref) { show('danger', 'Írd be az azonosítót.'); input.focus(); return; }
        if (!captcha) mountCaptcha();
        var token = captcha.token();
        if (!token) { show('danger', 'Előbb pipáld be a captchát ("nem vagyok robot").'); return; }
        busy = true;
        submit.disabled = true;
        show('info', 'Lekérdezés…');
        fetch('/api/form/unban-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ ref: ref, captcha: token })
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { status: r.status, data: d }; });
        }).then(function (res) {
            var d = res.data || {};
            if (res.status === 200 && d.ok) {
                var when = d.updated ? new Date(d.updated * 1000).toLocaleDateString('hu-HU') : '';
                show(TONE[d.status] || 'secondary', d.ref + ' · ' + d.label, when ? 'Utolsó frissítés: ' + when : '', d.note);
            } else if (d.code === 'not_found') {
                show('warning', 'Nem találjuk', d.error);
            } else if (d.code === 'validation') {
                show('danger', d.error || 'Érvénytelen azonosító.');
            } else {
                show('danger', d.error || 'Most nem sikerült lekérdezni, próbáld újra később.');
            }
        }).catch(function () {
            show('danger', 'Nem sikerült elérni a szervert. Ellenőrizd a kapcsolatot, és próbáld újra.');
        }).then(function () {
            busy = false;
            submit.disabled = false;
            captcha.reset();   // a token egyszer használható
        });
    });
})();
