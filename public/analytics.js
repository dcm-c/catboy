// =========================================================
// NÉVTELEN HASZNÁLATI STATISZTIKA (sütik és azonosítók nélkül)
//
// Mit mér: melyik oldalt/szakaszt nézik, mennyi aktív időt töltenek rajta, és mire kattintanak.
// Mit NEM: nincs süti, nincs tartós vagy egyedi azonosító, nem küldünk szöveget, űrlap-tartalmot, válaszokat.
// Egy látogatás csak összesített számlálókhoz adódik hozzá a szerveren (nap + oldal + eszköztípus + forrás szerint).
// A "ne kövess" (DNT) és a Global Privacy Control jelzést tiszteletben tartjuk; kikapcsolható: /privacy#statisztika
//
// Használat az oldalakon:
//   <section data-an-section="gyik">   → szakasz-megtekintés és -idő (ha a szakasznak van id-ja, az is jó)
//   <button data-an="tema:valto">      → kattintás-esemény (név:címke); id-val vagy belső hivatkozással is működik
//   MFSZAn.event('ertek', 'start-long'); MFSZAn.setView('ertek-kerdesek');   → programból (pl. az értékteszt)
// =========================================================
(function (root) {
    'use strict';

    var PREF_KEY = 'mfsz-an';          // 'off' | 'on' (a "Rendben" után); hiányzik: alapértelmezett bekapcsolva + tájékoztató sáv
    var ENDPOINT = '/api/an';
    var IDLE_MS = 30000;               // ennyi mozdulatlanság után nem számolunk aktív időt
    var FLUSH_MS = 15000;
    var MAX_BEACONS = 150;             // egy oldalmegnyitás ennél több jelzést nem küld
    var ID_RE = /^[a-z0-9_-]{1,32}$/;
    var LABEL_RE = /^[a-z0-9_.:-]{0,40}$/;

    function slug(text, max) {
        var s = String(text == null ? '' : text).toLowerCase()
            .replace(/[áàâä]/g, 'a').replace(/[éèêë]/g, 'e').replace(/[íìîï]/g, 'i').replace(/[óòôöő]/g, 'o').replace(/[úùûüű]/g, 'u')
            .replace(/[^a-z0-9_.:-]+/g, '-').replace(/^-+|-+$/g, '');
        return s.slice(0, max || 40);
    }

    // ---------- tiszta segédfüggvények (Node-ban tesztelhetők) ----------
    function deviceOf(width) { return width < 768 ? 'm' : width < 1100 ? 't' : 'd'; }

    var SEARCH = /(^|\.)(google|bing|duckduckgo|yahoo|ecosia|brave|startpage|yandex|qwant|kagi|baidu|naver)\./;
    var SOCIAL = /(^|\.)(t\.co|twitter\.com|x\.com|facebook\.com|fb\.com|instagram\.com|tiktok\.com|bsky\.app|tumblr\.com|youtube\.com|youtu\.be|linkedin\.com|pinterest\.com|threads\.net|mastodon\.[a-z]+|telegram\.org|t\.me)$/;
    function classifyRef(referrer, host) {
        if (!referrer) return 'direct';
        var h;
        try { h = new URL(referrer).hostname.toLowerCase(); } catch (e) { return 'other'; }
        if (host && h === String(host).toLowerCase()) return 'internal';
        if (/(^|\.)(reddit\.com|redd\.it)$/.test(h)) return 'reddit';
        if (/(^|\.)(discord\.com|discord\.gg|discordapp\.com)$/.test(h)) return 'discord';
        if (SEARCH.test(h + '.')) return 'search';
        if (SOCIAL.test(h)) return 'social';
        return 'other';
    }

    // A böngésző "ne kövess" / GPC jelzése: ha bármelyik kéri, nem mérünk semmit
    function blockedBySignal(nav, win) {
        nav = nav || {}; win = win || {};
        return nav.doNotTrack === '1' || nav.doNotTrack === 'yes' || win.doNotTrack === '1' || nav.msDoNotTrack === '1' || nav.globalPrivacyControl === true;
    }

    // Egy kattintás címkéje: data-an="név:címke" > id > belső hivatkozás (útvonal#horgony) > külső hivatkozás (csak a domain)
    function clickLabel(info, host, base) {
        if (info.an) {
            var parts = String(info.an).split(':');
            var name = slug(parts[0], 32);
            var label = slug(parts.slice(1).join(':'), 40);
            if (ID_RE.test(name) && LABEL_RE.test(label)) return [name, label];
            return null;
        }
        var kind = info.tag === 'a' ? 'link' : 'gomb';
        if (info.href) {
            try {
                var u = new URL(info.href, base || 'https://' + (host || 'femboy.hu') + '/');
                if (u.protocol === 'mailto:' || u.protocol === 'tel:') return null;
                if (u.hostname !== host && /^https?:$/.test(u.protocol)) return ['kulso', slug(u.hostname.replace(/^www\./, ''), 40)];
                var p = u.pathname.replace(/\.html$/, '').replace(/^\/+|\/+$/g, '') || 'fooldal';
                var l = slug(p + (u.hash ? '-' + u.hash.slice(1) : ''), 40);
                return l ? ['link', l] : null;
            } catch (e) { return null; }
        }
        if (info.id) { var s = slug(info.id, 40); return s ? [kind, s] : null; }
        return null;
    }

    // ---------- a mérő mag: összegyűjti az aktív időt, szakaszokat, eseményeket; a küldés külön ----------
    function createCore(cfg) {
        var st = { tot: 0, seen: {}, sent: 0, pvSent: false, finSent: false, view: null };
        var pend;
        function reset() { pend = { a: 0, s: {}, sn: [], e: {} }; }
        reset();
        function payload(type, fin) {
            var out = { v: 1, t: type, p: cfg.path, d: cfg.device, r: cfg.ref };
            if (pend.a) out.a = pend.a;
            var sk = Object.keys(pend.s); if (sk.length) out.s = pend.s;
            if (pend.sn.length) out.sn = pend.sn;
            var ek = Object.keys(pend.e);
            if (ek.length) out.e = ek.map(function (k) { var x = k.split('|'); return [x[0], x[1], pend.e[k]]; });
            if (fin) { out.fin = 1; out.tot = st.tot; }
            return out;
        }
        function send(p) {
            if (st.sent >= MAX_BEACONS) return null;
            st.sent++;
            cfg.send(p);
            return p;
        }
        return {
            state: st,
            see: function (id) {
                if (!ID_RE.test(id) || st.seen[id]) return;
                st.seen[id] = true; pend.sn.push(id);
            },
            setView: function (id) {
                st.view = id && ID_RE.test(id) ? id : null;
                if (st.view) this.see(st.view);
            },
            // egy másodperc aktív idő; active: a fókuszban lévő szakaszok azonosítói
            tick: function (active) {
                st.tot++; pend.a++;
                var ids = (active || []).slice();
                if (st.view && ids.indexOf(st.view) < 0) ids.push(st.view);
                ids.forEach(function (id) { if (ID_RE.test(id)) { pend.s[id] = (pend.s[id] || 0) + 1; } });
            },
            event: function (name, label, n) {
                if (!ID_RE.test(name)) return;
                label = label == null ? '' : String(label);
                if (!LABEL_RE.test(label)) return;
                var k = name + '|' + label;
                pend.e[k] = Math.min(50, (pend.e[k] || 0) + (n || 1));
            },
            hasPending: function () { return !!(pend.a || pend.sn.length || Object.keys(pend.e).length); },
            // type: az első küldés 'pv', a többi 'act'; fin: az oldal elhagyása (csak egyszer)
            flush: function (fin) {
                if (!st.pvSent) { st.pvSent = true; var pv = payload('pv', false); reset(); if (fin && !st.finSent) { st.finSent = true; pv.fin = 1; pv.tot = st.tot; } return send(pv); }
                var f = !!fin && !st.finSent;
                if (!f && !this.hasPending()) return null;
                if (f) st.finSent = true;
                var p = payload('act', f); reset();
                return send(p);
            },
        };
    }

    var api = { slug: slug, deviceOf: deviceOf, classifyRef: classifyRef, blockedBySignal: blockedBySignal, clickLabel: clickLabel, createCore: createCore, PREF_KEY: PREF_KEY };

    if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

    // =====================================================
    // Böngészőoldal
    // =====================================================
    var doc = document, win = window;

    function readPref() { try { return win.localStorage.getItem(PREF_KEY); } catch (e) { return null; } }
    function writePref(v) { try { win.localStorage.setItem(PREF_KEY, v); } catch (e) { /* privát mód */ } }

    var signal = blockedBySignal(win.navigator, win);
    function enabled() { return !signal && readPref() !== 'off'; }

    var core = null, timer = null, flushTimer = null, lastInput = Date.now(), bands = {}, io = null;
    var listeners = [];

    function path() { return location.pathname; }

    function send(p) {
        var body = JSON.stringify(p);
        try {
            if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain;charset=UTF-8' }))) return;
        } catch (e) { /* tovább a fetch-re */ }
        try { fetch(ENDPOINT, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, keepalive: true, credentials: 'omit' }).catch(function () { }); } catch (e) { /* nem baj */ }
    }

    function on(target, ev, fn, opts) { target.addEventListener(ev, fn, opts); listeners.push([target, ev, fn, opts]); }

    // Szakaszok: kifejezett (data-an-section / id) + automatikus a címsorok alapján (h2 → szakasz, h3/h4 → kártya),
    // hogy a hosszabb oldalakon (szabályzat, fogalom, programok) is látszódjon, melyik rész érdekli a látogatókat.
    function sectionEls() {
        var out = [], used = {}, taken = [];
        function add(el, id) {
            id = slug(id, 32);
            if (!ID_RE.test(id) || taken.indexOf(el) >= 0) return;
            var base = id, n = 2;
            while (used[id]) id = base.slice(0, 29) + '-' + (n++);
            used[id] = true; taken.push(el); out.push({ el: el, id: id });
        }
        var explicit = doc.querySelectorAll('[data-an-section], main section[id], body > section[id]');
        for (var i = 0; i < explicit.length; i++) add(explicit[i], explicit[i].getAttribute('data-an-section') || explicit[i].id);
        var heads = doc.querySelectorAll('main h2, main h3, main h4.card-title, body > section h2, body > section h3, body > section h4.card-title');
        for (var j = 0; j < heads.length; j++) {
            var h = heads[j];
            if (h.closest('#navbar-placeholder, #footer-placeholder, #an-notice')) continue;
            var box = h.tagName === 'H2' ? h.closest('section') : (h.closest('.card, .custom-card, .highlight-box') || h.closest('[class*="col-"]'));
            if (!box || box.tagName === 'MAIN' || box.tagName === 'BODY' || taken.indexOf(box) >= 0) continue;
            if (h.tagName === 'H2' && box.id) continue;
            var text = slug(h.textContent.replace(/[^\wáéíóöőúüű -]+/gi, ' ').trim().replace(/\s+/g, '-'), 30);
            if (text) add(box, 'h-' + text);
        }
        return out;
    }

    function observeSections() {
        if (!('IntersectionObserver' in win)) return;
        var map = new WeakMap();
        sectionEls().forEach(function (s) { map.set(s.el, s.id); });
        // A "fókuszsáv" a nézet közepének 40%-a: ami ebben van, azzal foglalkozik a látogató
        io = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                var id = map.get(en.target);
                if (!id) return;
                if (en.isIntersecting) { bands[id] = true; core && core.see(id); } else delete bands[id];
            });
        }, { rootMargin: '-30% 0px -30% 0px', threshold: 0 });
        sectionEls().forEach(function (s) { io.observe(s.el); });
    }

    function tick() {
        if (!core || doc.hidden || Date.now() - lastInput > IDLE_MS) return;
        core.tick(Object.keys(bands));
    }

    function flush(fin) { if (core) core.flush(fin); }

    function onClick(ev) {
        if (!core) return;
        var el = ev.target && ev.target.closest ? ev.target.closest('[data-an], a[href], button[id], summary[id], [role="button"][id]') : null;
        if (!el) return;
        var tag = el.tagName.toLowerCase();
        var lab = clickLabel({ an: el.getAttribute('data-an'), id: el.id, href: tag === 'a' ? el.getAttribute('href') : null, tag: tag }, location.hostname, location.href);
        if (lab) core.event(lab[0], lab[1], 1);
    }

    function start() {
        if (core || !enabled()) return;
        core = createCore({ path: path(), device: deviceOf(win.innerWidth || 1200), ref: classifyRef(doc.referrer, location.hostname), send: send });
        lastInput = Date.now();
        observeSections();
        ['pointerdown', 'keydown', 'scroll', 'touchstart', 'mousemove', 'wheel'].forEach(function (e) {
            on(win, e, function () { lastInput = Date.now(); }, { passive: true, capture: true });
        });
        on(doc, 'click', onClick, true);
        on(doc, 'visibilitychange', function () { if (doc.hidden) flush(true); else lastInput = Date.now(); });
        on(win, 'pagehide', function () { flush(true); });
        timer = setInterval(tick, 1000);
        flushTimer = setInterval(function () { flush(false); }, FLUSH_MS);
        flush(false); // az első jelzés (oldalmegnyitás)
    }

    function stop() {
        if (timer) clearInterval(timer);
        if (flushTimer) clearInterval(flushTimer);
        timer = flushTimer = null;
        if (io) { io.disconnect(); io = null; }
        listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
        listeners = []; bands = {};
        core = null;
    }

    function setEnabled(on_) {
        writePref(on_ ? 'on' : 'off');
        if (on_) start(); else stop();
        refreshControls();
        return enabled();
    }

    // ---------- tájékoztató sáv és a kapcsoló az adatvédelmi oldalon ----------
    function refreshControls() {
        var boxes = doc.querySelectorAll('[data-an-toggle]');
        for (var i = 0; i < boxes.length; i++) { boxes[i].checked = enabled(); boxes[i].disabled = signal; }
        var st = doc.querySelectorAll('[data-an-status]');
        var msg = signal ? 'A böngésződ „ne kövess” (DNT/GPC) jelzése be van kapcsolva, ezért semmit nem mérünk.'
            : enabled() ? 'A névtelen használati statisztika be van kapcsolva ezen a böngészőn.' : 'A névtelen használati statisztika ki van kapcsolva ezen a böngészőn.';
        for (var j = 0; j < st.length; j++) st[j].textContent = msg;
    }

    function removeBanner() { var b = doc.getElementById('an-notice'); if (b && b.parentNode) b.parentNode.removeChild(b); }

    function showBanner() {
        if (signal || readPref() !== null || doc.getElementById('an-notice') || path() === '/privacy') return;
        var b = doc.createElement('div');
        b.id = 'an-notice'; b.className = 'an-notice'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Névtelen statisztika');
        b.setAttribute('data-no-uwu', '');
        var p = doc.createElement('p');
        p.appendChild(doc.createTextNode('📊 Névtelen használati statisztikát készítünk (sütik és azonosítók nélkül): mely részeket nézik az oldalnak, és mennyi ideig. '));
        var a = doc.createElement('a'); a.href = '/privacy#statisztika'; a.textContent = 'Részletek és kikapcsolás'; p.appendChild(a);
        var row = doc.createElement('div'); row.className = 'an-notice-actions';
        var ok = doc.createElement('button'); ok.type = 'button'; ok.className = 'btn btn-sm btn-pink'; ok.textContent = 'Rendben';
        var off = doc.createElement('button'); off.type = 'button'; off.className = 'btn btn-sm btn-outline-secondary'; off.textContent = 'Kikapcsolom';
        ok.addEventListener('click', function () { writePref('on'); removeBanner(); refreshControls(); });
        off.addEventListener('click', function () { setEnabled(false); removeBanner(); });
        row.appendChild(ok); row.appendChild(off);
        b.appendChild(p); b.appendChild(row);
        doc.body.appendChild(b);
    }

    root.MFSZAn = {
        enabled: enabled,
        setEnabled: setEnabled,
        event: function (name, label, n) { if (core) core.event(name, label, n); },
        setView: function (id) { if (core) core.setView(slug(id, 32)); },
        // csak a tesztekhez és hibakereséshez
        _core: function () { return core; },
        _flush: function (fin) { flush(fin); },
        helpers: api,
    };

    function init() {
        start();
        refreshControls();
        showBanner();
        // a láblécben/adatvédelmi oldalon később is megjelenhet kapcsoló
        doc.addEventListener('change', function (ev) { // nem a start/stop kezeli: a kikapcsolás után is vissza lehessen kapcsolni
            var t = ev.target;
            if (t && t.matches && t.matches('[data-an-toggle]')) setEnabled(!!t.checked);
        });
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : this);
