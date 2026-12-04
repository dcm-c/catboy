// =========================================================
// STATISZTIKA OLDAL
//  - Közösségi összesítő (nyilvános): az Értékteszt önkéntes, névtelen beküldéseiből (/api/stats/test)
//  - Használati statisztika (üzemeltetői kulccsal): oldalak, szakaszok, kattintások, aktív idő (/api/stats/usage)
// Minden szöveg textContent-tel kerül az oldalra, a szerver adatai sosem HTML-ként.
// =========================================================
(function (root) {
    'use strict';

    var isNode = typeof module !== 'undefined' && module.exports;

    // ---------- tiszta segédfüggvények ----------
    function fmtTime(sec) {
        sec = Math.round(sec || 0);
        if (sec < 60) return sec + ' mp';
        if (sec < 3600) return Math.floor(sec / 60) + ' p ' + (sec % 60) + ' mp';
        return Math.floor(sec / 3600) + ' ó ' + Math.floor(sec % 3600 / 60) + ' p';
    }
    function avgTime(secs, views) { return views ? secs / views : 0; }
    function pct(a, b) { return b ? Math.round(a / b * 1000) / 10 : 0; }

    var PAGE_NAMES = { '/': 'Kezdőlap', '/rules': 'Szabályzat', '/events': 'Programok', '/gallery': 'Galéria', '/eletut': 'Életút', '/ertektest': 'Értékteszt', '/privacy': 'Adatkezelés', '/fogalom': 'Mi az a femboy?', '/stats': 'Statisztika', '/other': 'Egyéb' };
    var DEV_NAMES = { m: 'Telefon', t: 'Tablet', d: 'Gép' };
    var REF_NAMES = { direct: 'Közvetlen', internal: 'Belső', reddit: 'Reddit', discord: 'Discord', search: 'Kereső', social: 'Közösségi oldal', other: 'Egyéb' };
    var DUR_NAMES = ['< 5 mp', '5–15 mp', '15–60 mp', '1–3 perc', '3+ perc'];

    // A szerver /api/stats/usage válaszából nézetmodell (a bontásokkal együtt)
    function usageModel(u) {
        var devByPath = {};
        (u.devices || []).forEach(function (d) { (devByPath[d.path] = devByPath[d.path] || {})[d.dev] = d.views; });
        var pages = (u.pages || []).map(function (p) {
            var fin = p.d0 + p.d1 + p.d2 + p.d3 + p.d4;
            return {
                path: p.path, name: PAGE_NAMES[p.path] || p.path, views: p.views, secs: p.secs, avg: avgTime(p.secs, p.views),
                dur: [p.d0, p.d1, p.d2, p.d3, p.d4], bounce: pct(p.d0, fin), dev: devByPath[p.path] || {}
            };
        });
        var totalViews = 0, totalSecs = 0;
        pages.forEach(function (p) { totalViews += p.views; totalSecs += p.secs; });
        return { pages: pages, totalViews: totalViews, totalSecs: totalSecs, avg: avgTime(totalSecs, totalViews) };
    }

    var api = { fmtTime: fmtTime, usageModel: usageModel, pct: pct };
    if (isNode) { module.exports = api; return; }

    // =====================================================
    // Felület
    // =====================================================
    var doc = document;
    var D = root.MFSZErtek && root.MFSZErtek.data, F = root.MFSZErtek && root.MFSZErtek.femdata;

    function el(tag, cls, text) {
        var n = doc.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined && text !== null) n.textContent = text;
        return n;
    }
    function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
    function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
    function sgn(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n); }

    function barRow(parent, label, value, max, valText) {
        var r = el('div', 'st-bar');
        r.appendChild(el('span', '', label));
        var t = el('div', 'st-bar-track'), i = el('i');
        i.style.width = (max ? Math.max(2, value / max * 100) : 0) + '%';
        t.appendChild(i); r.appendChild(t);
        r.appendChild(el('span', 'st-bar-val', valText));
        parent.appendChild(r);
    }

    function histRow(parent, name, agg, signed, left, right) {
        if (!agg || !agg.n) return;
        var row = el('div', 'st-row');
        var head = el('div', 'st-row-head');
        head.appendChild(el('b', '', name));
        head.appendChild(el('span', '', 'átlag: ' + (signed ? sgn(Math.round(agg.mean)) : Math.round(agg.mean)) + ' · ' + agg.n + ' beküldő'));
        row.appendChild(head);
        var h = el('div', 'st-hist'), mx = Math.max.apply(null, agg.hist) || 1;
        agg.hist.forEach(function (c) { var b = el('i'); b.style.height = Math.max(4, c / mx * 100) + '%'; b.title = c + ' fő'; h.appendChild(b); });
        row.appendChild(h);
        var ends = el('div', 'st-hist-ends');
        ends.appendChild(el('span', '', left)); ends.appendChild(el('span', '', right));
        row.appendChild(ends);
        parent.appendChild(row);
    }

    function typeBars(parent, counts, defs) {
        var keys = Object.keys(counts || {}), total = 0, max = 0;
        keys.forEach(function (k) { total += counts[k]; max = Math.max(max, counts[k]); });
        keys.sort(function (a, b) { return counts[b] - counts[a]; }).forEach(function (k) {
            var d = k === '_other' ? null : find(defs, k);
            barRow(parent, k === '_other' ? 'Ritka típusok (összevonva)' : (d ? d.emoji + ' ' + d.title : k), counts[k], max, pct(counts[k], total) + '%');
        });
    }

    function renderCommunity(box, a) {
        clear(box);
        if (!a || !a.ready) {
            var n = a ? a.n : 0, k = a && a.kMin || 20;
            box.appendChild(el('p', 'mb-1', 'Még gyűlik az adat: ' + n + ' / ' + k + ' beküldés.'));
            var t = el('div', 'st-bar-track'), i = el('i'); i.style.width = Math.min(100, n / k * 100) + '%'; t.appendChild(i); box.appendChild(t);
            box.appendChild(el('p', 'st-note mt-2', 'A védelmed érdekében csak legalább ' + k + ' beküldés után mutatunk részleteket. Töltsd ki az Értékteszt valamelyik változatát, és ha szeretnéd, küldd be névtelenül az eredményed!'));
            var go = el('a', 'btn btn-primary-custom btn-sm', 'Irány az Értékteszt'); go.href = '/ertektest'; go.setAttribute('data-an', 'stats:ertektest');
            box.appendChild(go);
            return;
        }
        var kp = el('div', 'st-kpis');
        function kpi(v, l) { var c = el('div', 'st-kpi'); c.appendChild(el('b', '', String(v))); c.appendChild(el('span', '', l)); kp.appendChild(c); }
        kpi(a.n, 'beküldés összesen');
        if (a.values) { kpi(a.values.n, 'értékrend-eredmény'); if (a.values.rel !== null) kpi(a.values.rel + '/100', 'átlagos megbízhatóság'); if (a.values.dur) kpi(fmtTime(a.values.dur), 'átlagos kitöltési idő'); }
        box.appendChild(kp);
        var modes = el('p', 'st-note', 'Változatok: ' + ['short', 'long', 'xlong', 'hlong', 'fem'].map(function (m) { return ({ short: 'gyors', long: 'részletes', xlong: 'extra hosszú', hlong: 'utált értékek', fem: 'femboy-típus' })[m] + ' ' + (a.modes[m] || 0); }).join(' · '));
        box.appendChild(modes);

        if (a.values && D) {
            box.appendChild(el('h3', 'st-h', 'Értékrend-tengelyek eloszlása'));
            D.AXES.forEach(function (ax) { histRow(box, ax.icon + ' ' + ax.name, a.values.axes[ax.id], true, ax.neg, ax.pos); });
            box.appendChild(el('h3', 'st-h', 'Tréfás típusok'));
            typeBars(box, a.values.archetypes, D.ARCHETYPES);
        }
        if (a.hated && D) {
            box.appendChild(el('h3', 'st-h', 'Mi zavar a legjobban? (átlagos érték, 0–100)'));
            var items = D.HATED.map(function (h) { var x = a.hated.items[h.id]; return { name: h.name, mean: x && x.n ? x.mean : 0 }; }).sort(function (p, q) { return q.mean - p.mean; });
            items.forEach(function (x) { barRow(box, x.name, x.mean, 100, String(Math.round(x.mean))); });
        }
        if (a.prej && D) {
            box.appendChild(el('h3', 'st-h', 'Előítélet-barométer (átlag, 0–100)'));
            D.PREJ.forEach(function (x) { var v = a.prej.items[x.id]; barRow(box, x.name, v && v.n ? v.mean : 0, 100, v && v.n ? String(Math.round(v.mean)) : '–'); });
        }
        if (a.fem && F) {
            box.appendChild(el('h3', 'st-h', 'Femboy-típus teszt · ' + a.fem.n + ' beküldő'));
            F.AXES.forEach(function (ax) { histRow(box, ax.icon + ' ' + ax.name, a.fem.axes[ax.id], true, ax.neg, ax.pos); });
            typeBars(box, a.fem.types, F.TYPES);
        }
    }

    function table(headers, rows) {
        var wrap = el('div', 'st-scroll'), t = el('table', 'st-table');
        var tr = el('tr');
        headers.forEach(function (h) { tr.appendChild(el('th', '', h)); });
        var th = el('thead'); th.appendChild(tr); t.appendChild(th);
        var tb = el('tbody');
        rows.forEach(function (r) { var x = el('tr'); r.forEach(function (c) { x.appendChild(el('td', '', String(c))); }); tb.appendChild(x); });
        t.appendChild(tb); wrap.appendChild(t);
        return wrap;
    }

    function renderUsage(box, u) {
        clear(box);
        var m = usageModel(u);
        if (!m.totalViews) { box.appendChild(el('p', 'text-muted', 'Ebben az időszakban még nincs mért adat.')); return; }
        var kp = el('div', 'st-kpis');
        function kpi(v, l) { var c = el('div', 'st-kpi'); c.appendChild(el('b', '', String(v))); c.appendChild(el('span', '', l)); kp.appendChild(c); }
        kpi(m.totalViews, 'oldalmegnyitás'); kpi(fmtTime(m.avg), 'átlagos aktív idő / megnyitás'); kpi(fmtTime(m.totalSecs), 'összes aktív idő');
        box.appendChild(kp);

        if (u.daily && u.daily.length) {
            var sp = el('div', 'st-spark'), mx = Math.max.apply(null, u.daily.map(function (d) { return d.views; })) || 1;
            u.daily.forEach(function (d) { var b = el('i'); b.style.height = Math.max(4, d.views / mx * 100) + '%'; b.title = d.day + ': ' + d.views + ' megnyitás'; sp.appendChild(b); });
            box.appendChild(el('h3', 'st-h', 'Napi megnyitások'));
            box.appendChild(sp);
        }

        box.appendChild(el('h3', 'st-h', 'Oldalak'));
        box.appendChild(table(['Oldal', 'Megnyitás', 'Átl. aktív idő', 'Összes idő', '< 5 mp', 'Telefon', 'Tablet', 'Gép'],
            m.pages.map(function (p) { return [p.name, p.views, fmtTime(p.avg), fmtTime(p.secs), p.bounce + '%', p.dev.m || 0, p.dev.t || 0, p.dev.d || 0]; })));
        box.appendChild(el('p', 'st-note', 'A „< 5 mp” azoknak a megnyitásoknak az aránya, ahol az aktív idő 5 másodperc alatt maradt (csak a lezárt megnyitásokból).'));

        box.appendChild(el('h3', 'st-h', 'Mennyi ideig maradnak? (megnyitások eloszlása)'));
        box.appendChild(table(['Oldal'].concat(DUR_NAMES), m.pages.map(function (p) { return [p.name].concat(p.dur); })));

        if (u.refs && u.refs.length) {
            box.appendChild(el('h3', 'st-h', 'Honnan érkeznek?'));
            var rm = Math.max.apply(null, u.refs.map(function (r) { return r.views; })) || 1;
            u.refs.forEach(function (r) { barRow(box, REF_NAMES[r.ref] || r.ref, r.views, rm, String(r.views)); });
        }

        if (u.sections && u.sections.length) {
            box.appendChild(el('h3', 'st-h', 'Szakaszok (fókuszban töltött idő)'));
            box.appendChild(table(['Oldal', 'Szakasz', 'Láttak', 'Összes idő', 'Átl. idő / látás'],
                u.sections.map(function (s) { return [PAGE_NAMES[s.path] || s.path, s.sec, s.seen, fmtTime(s.secs), fmtTime(avgTime(s.secs, s.seen))]; })));
        }
        if (u.events && u.events.length) {
            box.appendChild(el('h3', 'st-h', 'Kattintások és események'));
            box.appendChild(table(['Oldal', 'Esemény', 'Címke', 'Darab'], u.events.map(function (e) { return [PAGE_NAMES[e.path] || e.path, e.name, e.label, e.n]; })));
        }
    }

    // ---------- betöltés ----------
    var community = doc.getElementById('st-community');
    // A közösségi összesítő megtekintése „nem vagyok robot” ellenőrzéssel védett (captcha.js, a szerver az X-Captcha-Token fejlécet várja)
    function loadCommunity() {
        clear(community);
        var gate = window.MFSZCaptcha
            ? window.MFSZCaptcha.solve(community, 'stats-view', 'Igazold, hogy nem vagy robot, és megmutatjuk a közösségi összesítőt.')
            : Promise.resolve('');
        gate.then(function (tok) {
            clear(community); community.appendChild(el('p', 'text-muted', 'Betöltés…'));
            return fetch('/api/stats/test', { headers: tok ? { 'X-Captcha-Token': tok } : {} });
        })
            .then(function (r) {
                if (r.status === 403) { var e = new Error('captcha'); e.captcha = true; throw e; }
                if (!r.ok) throw new Error('status ' + r.status);
                return r.json();
            })
            .then(function (a) { renderCommunity(community, a); })
            .catch(function (e) {
                clear(community);
                community.appendChild(el('p', 'text-muted', e && e.captcha
                    ? 'A „nem vagyok robot” ellenőrzés nem sikerült vagy lejárt.'
                    : e && e.message === 'captcha' ? 'A „nem vagyok robot” ellenőrzés nem töltődött be (tiltja valamilyen böngészőbővítmény?).'
                    : 'A közösségi összesítő most nem érhető el.'));
                if (e && (e.captcha || e.message === 'captcha')) {
                    var retry = el('button', 'btn btn-outline-primary btn-sm', 'Újrapróbálom'); retry.type = 'button';
                    retry.addEventListener('click', loadCommunity);
                    community.appendChild(retry);
                }
            });
    }
    if (community) loadCommunity();

    var health = doc.getElementById('st-health');
    if (health) {
        fetch('/api/stats/health')
            .then(function (r) { return r.text().then(function (t) { return 'HTTP ' + r.status + '\n' + t; }); })
            .catch(function (e) { return 'Hálózati hiba: ' + (e && e.message ? e.message : e); })
            .then(function (t) { health.textContent = t; });
    }

    var login = doc.getElementById('st-login'), usage = doc.getElementById('st-usage'), tokenInput = doc.getElementById('st-token'), daysSel = doc.getElementById('st-days');
    function loadUsage() {
        var token = tokenInput.value || '';
        if (!token) return;
        clear(usage); usage.appendChild(el('p', 'text-muted', 'Betöltés…'));
        fetch('/api/stats/usage?days=' + encodeURIComponent(daysSel.value), { headers: { Authorization: 'Bearer ' + token } })
            .then(function (r) {
                if (r.status === 401) throw new Error('Hibás kulcs.');
                if (r.status === 503) throw new Error('A használati statisztika nincs bekapcsolva (hiányzik a STATS_TOKEN titok).');
                if (!r.ok) throw new Error('Hiba: ' + r.status);
                return r.json();
            })
            .then(function (u) { try { sessionStorage.setItem('mfsz-stats-token', token); } catch (e) { /* nem baj */ } renderUsage(usage, u); })
            .catch(function (e) { clear(usage); usage.appendChild(el('p', 'text-danger', e.message || 'Nem sikerült betölteni.')); });
    }
    if (login) {
        login.addEventListener('submit', function (e) { e.preventDefault(); loadUsage(); });
        try { var saved = sessionStorage.getItem('mfsz-stats-token'); if (saved) { tokenInput.value = saved; loadUsage(); } } catch (e) { /* nem baj */ }
    }
})(typeof window !== 'undefined' ? window : globalThis);
