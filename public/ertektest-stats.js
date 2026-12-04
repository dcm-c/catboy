// =========================================================
// ÉRTÉKTEST - önkéntes, névtelen statisztika-beküldés és összehasonlítás a közösséggel
//
// - A beküldés csak kifejezett hozzájárulás (bejelölt négyzet) és gombnyomás után megy el; a jelölőnégyzet alapból üres.
// - A küldés előtt a pontos tartalom látható. Nincs név, e-mail, azonosító, kérdésenkénti válasz, megosztási kód.
// - Az összehasonlításhoz nem kell beküldeni semmit: a közösségi összesítőt letöltjük, és helyben vetjük össze.
// A tiszta függvények (buildPayload, percentile, ...) Node-ban tesztelhetők; a felület az ertektest.js horgain csatlakozik.
// =========================================================
(function (root) {
    'use strict';

    var isNode = typeof module !== 'undefined' && module.exports;
    var D = isNode ? require('./ertektest-data.js') : root.MFSZErtek.data;
    var F = isNode ? require('./femtest-data.js') : root.MFSZErtek.femdata;

    var SUBMIT_URL = '/api/submit', TEST_URL = '/api/stats/test';
    var BINS = 10;

    function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
    function num(x) { return typeof x === 'number' && isFinite(x); }
    function histBin(score) { return clamp(Math.floor((score + 100) / (200 / BINS)), 0, BINS - 1); }

    // Hány százalék van a megadott pontszám "alatt" (a saját sávnak a fele számít bele)
    function percentile(hist, score) {
        var n = 0, below = 0, b = histBin(score);
        for (var i = 0; i < hist.length; i++) { n += hist[i]; if (i < b) below += hist[i]; }
        if (!n) return null;
        return Math.round((below + hist[b] / 2) / n * 100);
    }

    function pickScores(obj, ids) {
        var out = {}, any = false;
        ids.forEach(function (id) { if (obj && num(obj[id])) { out[id] = Math.round(obj[id]); any = true; } });
        return any ? out : null;
    }

    // A beküldendő, névtelen összesítés. info: { kind: 'values'|'hated'|'fem', dur: másodperc }
    // Visszaad egy objektumot vagy null-t (régi tesztverzió, hiányos eredmény → nincs beküldés).
    function buildPayload(r, info) {
        if (!r) return null;
        var dur = clamp(Math.round(info && num(info.dur) ? info.dur : 0), 0, 7200);
        var kind = info && info.kind;
        if (kind === 'fem') {
            if (!r.scores || !r.type) return null;
            return { v: 1, ver: F.VERSION, mode: 'fem', dur: dur, f: { scores: pickScores(r.scores, F.AXES.map(function (a) { return a.id; })), type: r.type } };
        }
        if ((r.ver || D.VERSION) !== D.VERSION) return null; // régebbi tesztverzió: nem keverjük a statisztikába
        var p = { v: 1, ver: D.VERSION, dur: dur };
        if (r.rel && num(r.rel.index)) p.rel = r.rel.index;
        if (r.honesty && num(r.honesty.index)) p.hon = r.honesty.index;
        if (r.s) {
            if (['short', 'long', 'xlong'].indexOf(r.kind) < 0) return null;
            p.mode = r.kind;
            p.s = pickScores(r.s, D.AXES.map(function (a) { return a.id; }));
            p.a = r.a;
            if (!p.s || !p.a) return null;
        } else if (r.kind === 'hlong' && r.hs) {
            p.mode = 'hlong';
        } else return null;
        if (r.hs) {
            var hs = pickScores(r.hs, D.HATED.map(function (h) { return h.id; }));
            if (hs) p.hs = hs;
            var pj = pickScores(r.pj, D.PREJ.map(function (x) { return x.id; }));
            if (pj) p.pj = pj;
        }
        if (p.mode === 'hlong' && !p.hs) return null;
        if (r.s && r.f && r.f.scores && r.f.type) {
            var fs = pickScores(r.f.scores, F.AXES.map(function (a) { return a.id; }));
            if (fs) p.f = { scores: fs, type: r.f.type };
        }
        return p;
    }

    // Egy tengely összevetése a közösséggel: átlag, percentilis (agg: { n, mean, hist })
    function compareAxis(own, agg) {
        if (!agg || !agg.n || !num(agg.mean) || !num(own)) return null;
        return { own: own, mean: agg.mean, pct: percentile(agg.hist, own), n: agg.n };
    }

    // A típus gyakorisága a beküldők között: { share: %, hidden: bool }
    function typeShare(counts, id) {
        if (!counts) return null;
        var total = 0;
        Object.keys(counts).forEach(function (k) { total += counts[k]; });
        if (!total) return null;
        if (counts[id]) return { share: Math.round(counts[id] / total * 1000) / 10, hidden: false };
        return { share: null, hidden: true };
    }

    var api = { buildPayload: buildPayload, percentile: percentile, histBin: histBin, compareAxis: compareAxis, typeShare: typeShare, SUBMIT_URL: SUBMIT_URL, TEST_URL: TEST_URL };
    if (isNode) { module.exports = api; return; }
    root.MFSZErtek.stats = api;

    // =====================================================
    // Felület
    // =====================================================
    var K = root.MFSZErtek.kit;
    if (!K || !K.hook) return;
    var el = K.el;

    var t0 = null, durAtResult = 0, sent = {};

    // Értelmes hibaüzenet: a szerver JSON-hibája, a HTTP-állapot, vagy hálózati hiba (blokkoló, VPN, megszakadt kapcsolat)
    function netMessage(e) {
        if (e && e.apiMessage) return e.apiMessage;
        return 'Nem sikerült elérni a szervert (hálózati hiba). Ellenőrizd a kapcsolatot; ha tartalomblokkoló vagy VPN fut, kapcsold ki ehhez az oldalhoz, és próbáld újra.';
    }
    function apiFail(res, fallback) {
        return res.text().then(function (t) {
            var m = null;
            try { var j = JSON.parse(t); m = j && j.error ? j.error + (j.detail ? ' (' + j.detail + ')' : '') : null; } catch (e) { /* nem JSON */ }
            var err = new Error('http ' + res.status);
            err.apiMessage = (m || fallback) + ' [' + res.status + ']';
            throw err;
        }, function () { var err = new Error('http ' + res.status); err.apiMessage = fallback + ' [' + res.status + ']'; throw err; });
    }

    function track(name, label) { try { if (root.MFSZAn) root.MFSZAn.event(name, label); } catch (e) { /* nem baj */ } }

    K.hook('track', function (name, label) { track(name, label); });
    K.hook('phase', function (phase, st) {
        if (phase === 'intro') t0 = null;
        else if ((phase === 'quiz' || phase === 'fem') && !t0) t0 = Date.now();
        else if (phase === 'result' || phase === 'femres') durAtResult = t0 ? Math.round((Date.now() - t0) / 1000) : 0;
        try {
            if (root.MFSZAn) root.MFSZAn.setView(phase === 'intro' ? 'ertek-menu' : 'ertek-' + phase + (st && st.mode && (phase === 'quiz' || phase === 'between') ? '-' + st.mode : ''));
        } catch (e) { /* nem baj */ }
    });

    K.hook('result', function (info) {
        if (info.shared) return; // más megosztott eredményét nem küldjük be
        var kind = info.kind === 'fem' ? 'fem' : (info.r && info.r.s ? 'values' : 'hated');
        var payload = buildPayload(info.r, { kind: kind, dur: durAtResult });
        if (!payload) return;
        mountCard(kind, payload);
    });

    function mountCard(kind, payload) {
        var body = K.card('blue', true);
        body.setAttribute('data-an-section', 'ertek-statisztika');
        body.appendChild(el('h3', 'h5 fw-bold mb-1', '📊 Névtelen statisztika (önkéntes)'));
        body.appendChild(el('p', 'text-muted mb-3', 'Ha szeretnéd, névtelenül beküldheted az eredményed összesítését, hogy később össze lehessen hasonlítani, ki hol áll. Nincs benne se neved, se e-mail címed, se a kérdésenkénti válaszaid. Beküldés nélkül is megnézheted, hol állsz a közösséghez képest.'));

        var key = JSON.stringify(payload);
        var form = el('div', 'et-stat-form');
        body.appendChild(form);

        function renderForm() {
            while (form.firstChild) form.removeChild(form.firstChild);
            if (sent[key]) {
                form.appendChild(el('p', 'et-stat-ok fw-bold mb-2', '✅ Köszönjük, az eredményed összesítése névtelenül beküldve.'));
                return;
            }
            var lab = el('label', 'et-stat-consent d-flex gap-2 align-items-start mb-2');
            var cb = el('input'); cb.type = 'checkbox'; cb.id = 'et-stat-consent'; cb.className = 'form-check-input mt-1';
            lab.appendChild(cb);
            lab.appendChild(el('span', '', 'Hozzájárulok, hogy az alább látható adatokat névtelenül, statisztikai célból beküldjétek. Tudom, hogy a beküldés után egyenként már nem törölhető.'));
            form.appendChild(lab);

            var det = el('details', 'mb-3');
            det.appendChild(el('summary', 'et-hint', 'Pontosan mit küldünk be?'));
            var pre = el('pre', 'et-stat-json'); pre.textContent = JSON.stringify(payload, null, 1);
            det.appendChild(pre);
            form.appendChild(det);

            // „Nem vagyok robot”: csak akkor töltődik be, ha a hozzájárulást bejelölted (addig a Cloudflare-hez sem megy kérés)
            var capSlot = el('div', 'mb-2'), cap = null;
            form.appendChild(capSlot);

            var row = el('div', 'd-flex flex-wrap gap-2');
            var go = el('button', 'btn btn-primary-custom', 'Beküldés névtelenül'); go.type = 'button'; go.id = 'et-stat-send'; go.disabled = true;
            go.setAttribute('data-an', 'ertek:stat-kuldes');
            row.appendChild(go);
            form.appendChild(row);
            var msg = el('p', 'et-hint', ''); msg.setAttribute('aria-live', 'polite');
            form.appendChild(msg);
            cb.addEventListener('change', function () {
                go.disabled = !cb.checked;
                if (cb.checked && !cap && root.MFSZCaptcha) cap = root.MFSZCaptcha.mount(capSlot, 'stats-submit', 'Igazold, hogy nem vagy robot:');
            });
            go.addEventListener('click', function () {
                if (!cb.checked) return;
                go.disabled = true; msg.textContent = 'Ellenőrzés…';
                var ready = cap ? cap.ready : Promise.resolve(false);
                ready.then(function (need) {
                    if (need && !cap.token()) { var ce = new Error('captcha'); ce.apiMessage = cap.failed ? 'A „nem vagyok robot” ellenőrzés nem töltődött be.' : 'Előbb jelöld be a „nem vagyok robot” mezőt.'; throw ce; }
                    msg.textContent = 'Küldés…';
                    var headers = { 'Content-Type': 'text/plain;charset=UTF-8' };
                    if (need) headers['X-Captcha-Token'] = cap.token();
                    return fetch(SUBMIT_URL, { method: 'POST', body: key, headers: headers });
                })
                    .then(function (res) {
                        if (cap) cap.reset();   // a token egyszer használható
                        if (res.status === 429) { var er = new Error('429'); er.apiMessage = 'Túl sok beküldés érkezett erről a hálózatról, próbáld később.'; throw er; }
                        if (!res.ok) return apiFail(res, 'A beküldés most nem sikerült.');
                        sent[key] = true; renderForm(); loadCompare();
                    })
                    .catch(function (e) { go.disabled = !cb.checked; msg.textContent = netMessage(e); });
            });
        }
        renderForm();

        var cmpBtnRow = el('div', 'mt-3');
        var cmpBtn = el('button', 'btn btn-outline-primary', 'Összehasonlítás a közösséggel'); cmpBtn.type = 'button'; cmpBtn.id = 'et-stat-compare';
        cmpBtn.setAttribute('data-an', 'ertek:osszehasonlit');
        cmpBtnRow.appendChild(cmpBtn);
        cmpBtnRow.appendChild(document.createTextNode(' '));
        var link = el('a', 'btn btn-link', 'A teljes statisztika →'); link.href = '/stats';
        cmpBtnRow.appendChild(link);
        body.appendChild(cmpBtnRow);
        var out = el('div', 'et-cmp mt-3'); out.setAttribute('aria-live', 'polite');
        body.appendChild(out);

        // A közösségi összesítő megtekintése „nem vagyok robot” ellenőrzéssel védett: a widget a gombnyomás után jelenik meg
        function loadCompare() {
            while (out.firstChild) out.removeChild(out.firstChild);
            var gate = root.MFSZCaptcha ? root.MFSZCaptcha.solve(out, 'stats-view', 'Igazold, hogy nem vagy robot, és megmutatjuk az összehasonlítást:') : Promise.resolve('');
            gate.then(function (tok) {
                while (out.firstChild) out.removeChild(out.firstChild);
                out.appendChild(el('p', 'et-hint', 'Betöltés…'));
                return fetch(TEST_URL, { headers: tok ? { 'X-Captcha-Token': tok } : {} });
            })
                .then(function (res) { return res.ok ? res.json() : apiFail(res, 'A közösségi összesítő most nem érhető el.'); })
                .then(function (agg) { renderCompare(out, kind, payload, agg); })
                .catch(function (e) {
                    while (out.firstChild) out.removeChild(out.firstChild);
                    out.appendChild(el('p', 'et-hint', e && e.message === 'captcha' ? 'A „nem vagyok robot” ellenőrzés nem töltődött be (tiltja valamilyen böngészőbővítmény?).' : netMessage(e)));
                });
        }
        cmpBtn.addEventListener('click', loadCompare);
    }

    // ---------- az összehasonlítás kirajzolása ----------
    function pos(v, lo, hi) { return clamp((v - lo) / (hi - lo) * 100, 0, 100); }
    function sgn(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n); }

    function cmpRow(parent, name, cmp, lo, hi, left, right, signed) {
        var row = el('div', 'et-cmp-row');
        var head = el('div', 'et-cmp-head');
        head.appendChild(el('b', '', name));
        var fmt = signed ? sgn : String;
        var txt = 'te: ' + fmt(cmp.own) + ' · közösség: ' + fmt(Math.round(cmp.mean));
        head.appendChild(el('span', 'et-cmp-vals', txt));
        row.appendChild(head);
        var track = el('div', 'et-cmp-track');
        var mid = el('s', 'et-cmp-mid'); mid.style.left = pos(signed ? 0 : (lo + hi) / 2, lo, hi) + '%'; track.appendChild(mid);
        var avg = el('i', 'et-cmp-avg'); avg.style.left = pos(cmp.mean, lo, hi) + '%'; avg.title = 'A beküldők átlaga'; track.appendChild(avg);
        var me = el('u', 'et-cmp-me'); me.style.left = pos(cmp.own, lo, hi) + '%'; me.title = 'Te'; track.appendChild(me);
        row.appendChild(track);
        if (left || right) {
            var ends = el('div', 'et-cmp-ends');
            ends.appendChild(el('span', '', left || '')); ends.appendChild(el('span', '', right || ''));
            row.appendChild(ends);
        }
        if (cmp.pct !== null && cmp.pct !== undefined) row.appendChild(el('div', 'et-hint et-cmp-pct', 'A beküldők ' + cmp.pct + '%-ánál kisebb az érték, mint nálad.'));
        parent.appendChild(row);
    }

    function typeLine(parent, counts, id, title) {
        var ts = typeShare(counts, id);
        if (!ts) return;
        parent.appendChild(el('p', 'et-cmp-type', ts.hidden
            ? title + ': nagyon ritka, kevesebb mint ' + 5 + ' beküldőnek jött ki ugyanez. 🦄'
            : title + ': a beküldők ' + String(ts.share).replace('.', ',') + '%-ának jött ki ugyanez a típus.'));
    }

    function renderCompare(out, kind, p, agg) {
        while (out.firstChild) out.removeChild(out.firstChild);
        if (!agg || !agg.ready) {
            out.appendChild(el('p', 'et-hint', 'Még kevés a beküldött adat (' + (agg ? agg.n : 0) + ' / ' + (agg && agg.kMin || 20) + '), ezért az összehasonlítás egyelőre nem látszik: a védelmed érdekében csak elég nagy mintánál mutatunk részleteket. Nézz vissza később!'));
            return;
        }
        var shown = false;
        if (agg.values && p.s) {
            shown = true;
            out.appendChild(el('h4', 'h6 fw-bold', 'Értékrend-tengelyek · ' + agg.values.n + ' beküldő'));
            D.AXES.forEach(function (ax) {
                var c = compareAxis(p.s[ax.id], agg.values.axes[ax.id]);
                if (c) cmpRow(out, ax.icon + ' ' + ax.name, c, -100, 100, ax.neg, ax.pos, true);
            });
            var ar = D.ARCHETYPES.filter(function (a) { return a.id === p.a; })[0];
            if (ar) typeLine(out, agg.values.archetypes, p.a, ar.emoji + ' ' + ar.title);
        }
        if (agg.hated && p.hs) {
            shown = true;
            out.appendChild(el('h4', 'h6 fw-bold mt-3', 'Utált értékek · ' + agg.hated.n + ' beküldő'));
            D.HATED.forEach(function (h) {
                var c = compareAxis(p.hs[h.id], agg.hated.items[h.id]);
                if (c) cmpRow(out, h.name, c, 0, 100, 'nem zavar', 'nagyon zavar', false);
            });
        }
        if (agg.prej && p.pj) {
            shown = true;
            out.appendChild(el('h4', 'h6 fw-bold mt-3', 'Előítélet-barométer · ' + agg.prej.n + ' beküldő'));
            D.PREJ.forEach(function (x) {
                var c = compareAxis(p.pj[x.id], agg.prej.items[x.id]);
                if (c) cmpRow(out, x.name, c, 0, 100, 'kisebb', 'nagyobb', false);
            });
        }
        if (agg.fem && p.f) {
            shown = true;
            out.appendChild(el('h4', 'h6 fw-bold mt-3', 'Femboy-típus · ' + agg.fem.n + ' beküldő'));
            F.AXES.forEach(function (ax) {
                var c = compareAxis(p.f.scores[ax.id], agg.fem.axes[ax.id]);
                if (c) cmpRow(out, ax.icon + ' ' + ax.name, c, -100, 100, ax.neg, ax.pos, true);
            });
            var ft = F.TYPES.filter(function (t) { return t.id === p.f.type; })[0];
            if (ft) typeLine(out, agg.fem.types, p.f.type, ft.emoji + ' ' + ft.title);
        }
        if (!shown) out.appendChild(el('p', 'et-hint', 'Ehhez a teszthez még nincs elég beküldött adat az összehasonlításhoz.'));
        else out.appendChild(el('p', 'et-hint', 'A jelölők: ● te, ◆ a beküldők átlaga. Önkéntes, névtelen minta, ezért nem reprezentatív: csak szórakoztató összevetés.'));
    }
})(typeof window !== 'undefined' ? window : globalThis);
