// =========================================================
// STATISZTIKA - névtelen használati analitika + önkéntes értékteszt-statisztika
// =========================================================
// Adatvédelmi elvek (részletesen: docs/ANALYTICS.md és /privacy):
//  - nincs süti, nincs tartós azonosító, nem tárolunk IP-t, User-Agentet, pontos időbélyeget;
//  - csak összesített számlálók (nap + oldal + eszköztípus + forrás szerint) kerülnek az adatbázisba;
//  - a használati adat csak jelzésre indul (DNT / GPC esetén sehogy), a látogató bármikor kikapcsolhatja;
//  - a teszt-statisztika kizárólag kifejezett, bejelölt hozzájárulás után érkezik, és semmi személyeset nem tartalmaz;
//  - a nyilvános összesítőkben kis esetszám (k-anonimitás) mellett nem jelenítünk meg részleteket.
// Tárolás: egyetlen SQLite-alapú Durable Object ("Stats", az "global" példány).

import { verifyCaptcha, captchaReady } from './forms.js';
import { ipBucket, readCapped } from './netutil.js';

export const ROUTES = {
    beacon: '/api/an',
    submit: '/api/submit',
    test: '/api/stats/test',
    usage: '/api/stats/usage',
    health: '/api/stats/health',
};

// „Nem vagyok robot” (Cloudflare Turnstile) a teszt-eredmény beküldésénél és az üzemeltetői használati statisztika lekérésénél.
// A kliens a tokent az X-Captcha-Token fejlécben küldi; a token az oldalhoz és a művelethez (action) kötött, egyszer használható.
// A névtelen használati jelzésre (/api/an) nem vonatkozik (azt a böngésző magától küldi), a nyilvános közösségi összesítőre sem.
// A használati statisztika a captcha mellett továbbra is titokkal (STATS_TOKEN) védett.
// Ha a Turnstile nincs beállítva (TURNSTILE_SECRET / TURNSTILE_SITEKEY hiányzik), nincs captcha-védelem: a kliens sem kér tokent
// (a /api/form/config turnstileSiteKey-je ilyenkor null), így a helyi fejlesztés és a beállítatlan telepítés is működik.
export const CAPTCHA = {
    header: 'X-Captcha-Token',
    actions: { [ROUTES.submit]: 'stats-submit', [ROUTES.usage]: 'stats-usage' },
};

export const LIMITS = {
    bodyMax: 4096,
    beaconSecMax: 1800,       // egy jelzésben legfeljebb ennyi másodperc (30 perc)
    keysMax: 24,              // szakasz / esemény bejegyzések száma jelzésenként
    rowsPerDay: 3000,         // új szakasz/esemény-sor napi plafonja (a címkék burjánzása ellen)
    subsMax: 50000,           // tárolt teszt-beküldések maximuma
    retentionDays: 400,       // a használati sorok megőrzési ideje
    rateBeacon: { n: 30, ms: 60000 },   // egy rendes oldalmegtekintés 1–3 jelzést küld; a korlát az írási keretet (DO: napi 100 000 sor) védi
    writesPerDay: 30000,      // a használati táblák napi összes sor-írási plafonja (a többi beküldéstől is megmarad a keret); felette a jelzések eldobódnak
    rateSubmit: { n: 6, ms: 3600000 },
    kMin: 20,                 // ennyi beküldés alatt a közösségi összesítő nem látszik
    kType: 5,                 // ennyi alatt a típus-darabszám rejtett
};

export const PAGES = ['/', '/rules', '/events', '/gallery', '/eletut', '/eletut-galeria', '/ertektest', '/privacy', '/fogalom', '/stats', '/starterpack', '/fovi', '/faxom'];
export const DEVICES = ['m', 't', 'd'];
export const REFS = ['direct', 'internal', 'reddit', 'discord', 'search', 'social', 'other'];
export const MODES = ['short', 'long', 'xlong', 'hlong', 'fem'];
export const VALUE_AXES = ['e', 'l', 'd', 'n', 'm', 'g', 't', 'k', 'c', 's'];
export const FEM_AXES = ['stilus', 'latvany', 'energia', 'hobbi', 'bizalom', 'humor', 'rend', 'szolid'];
export const ARCHETYPES = ['vitorlazo', 'kavehaz', 'nagyapa', 'palinka', 'szakszi', 'hazmester', 'nomad', 'cinikus', 'bekes', 'hazafias', 'piacos', 'szabadelvu', 'merleg', 'technokrata', 'civil', 'zold', 'orszem', 'kocsma', 'jos', 'remete'];
export const FEM_TYPES = ['plussmacko', 'discordlovag', 'szoknyas', 'altmacska', 'hoodieremete', 'constar', 'titkar', 'eszteta', 'cserkesz', 'kaosz', 'kolto', 'rocksztar', 'atlag'];
export const HATED_IDS = ['rongalas', 'kornyezet', 'figyelem', 'tragar', 'szexizmus', 'anarchia', 'tolvaj', 'zaj', 'pletyka', 'potyazo', 'keses', 'sorban', 'okos', 'igeret', 'kutya', 'rendetlen', 'spoiler', 'henceg'];
export const PREJ_IDS = ['nem_up', 'nem_dn', 'kulf_up', 'kulf_dn', 'lgbt_up', 'lgbt_dn', 'vall_up', 'vall_dn'];

const DUR_EDGES = [5, 15, 60, 180]; // másodperc: <5, <15, <60, <180, ennél több

const ID_RE = /^[a-z0-9_-]{1,32}$/;
const LABEL_RE = /^[a-z0-9_.:-]{0,40}$/;

function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
function int(x, lo, hi) {
    if (typeof x !== 'number' || !isFinite(x)) return null;
    return Math.max(lo, Math.min(hi, Math.round(x)));
}
export function durBucket(sec) {
    for (let i = 0; i < DUR_EDGES.length; i++) if (sec < DUR_EDGES[i]) return i;
    return DUR_EDGES.length;
}
export function normPath(p) {
    if (typeof p !== 'string') return '/other';
    let s = p.split(/[?#]/)[0].replace(/\.html$/, '').replace(/\/index$/, '');
    if (s.length > 1) s = s.replace(/\/+$/, '');
    if (s === '') s = '/';
    return PAGES.includes(s) ? s : '/other';
}
export function today(now) { return new Date(now === undefined ? Date.now() : now).toISOString().slice(0, 10); }

// ---------- Használati jelzés ellenőrzése ----------
// Visszaad egy megtisztított jelzést, vagy null-t, ha nem értelmezhető. Soha nem bízunk a bemenetben.
export function cleanBeacon(raw) {
    if (!isObj(raw) || raw.v !== 1) return null;
    if (raw.t !== 'pv' && raw.t !== 'act') return null;
    const out = {
        t: raw.t,
        p: normPath(raw.p),
        d: DEVICES.includes(raw.d) ? raw.d : 'd',
        r: REFS.includes(raw.r) ? raw.r : 'other',
        a: int(raw.a, 0, LIMITS.beaconSecMax) || 0,
        s: {}, sn: [], e: [], fin: raw.fin === 1, tot: null,
    };
    if (out.fin) out.tot = int(raw.tot, 0, 86400);
    if (out.fin && out.tot === null) out.fin = false;
    if (isObj(raw.s)) {
        for (const k of Object.keys(raw.s).slice(0, LIMITS.keysMax)) {
            const v = int(raw.s[k], 0, LIMITS.beaconSecMax);
            if (ID_RE.test(k) && v !== null && v > 0) out.s[k] = v;
        }
    }
    if (Array.isArray(raw.sn)) {
        for (const k of raw.sn.slice(0, LIMITS.keysMax)) if (typeof k === 'string' && ID_RE.test(k) && !out.sn.includes(k)) out.sn.push(k);
    }
    if (Array.isArray(raw.e)) {
        for (const ev of raw.e.slice(0, LIMITS.keysMax)) {
            if (!Array.isArray(ev) || typeof ev[0] !== 'string' || !ID_RE.test(ev[0])) continue;
            const label = ev[1] === undefined || ev[1] === null ? '' : ev[1];
            if (typeof label !== 'string' || !LABEL_RE.test(label)) continue;
            const n = int(ev[2] === undefined ? 1 : ev[2], 1, 50);
            if (n === null) continue;
            out.e.push([ev[0], label, n]);
        }
    }
    return out;
}

// ---------- Teszt-beküldés ellenőrzése ----------
function cleanScores(obj, ids, lo, hi) {
    if (!isObj(obj)) return null;
    const out = {};
    for (const id of ids) {
        const v = int(obj[id], lo, hi);
        if (v === null) return null;
        out[id] = v;
    }
    return out;
}
function cleanSparse(obj, ids, lo, hi) {
    if (!isObj(obj)) return null;
    const out = {};
    for (const id of ids) {
        if (obj[id] === undefined) continue;
        const v = int(obj[id], lo, hi);
        if (v === null) return null;
        out[id] = v;
    }
    return Object.keys(out).length ? out : null;
}
function cleanFem(f) {
    if (!isObj(f)) return null;
    const scores = cleanScores(f.scores, FEM_AXES, -100, 100);
    if (!scores || !FEM_TYPES.includes(f.type)) return null;
    return { scores, type: f.type };
}

export function cleanSubmission(raw) {
    if (!isObj(raw) || raw.v !== 1) return null;
    if (!MODES.includes(raw.mode)) return null;
    const ver = int(raw.ver, 1, 99);
    if (ver === null) return null;
    const out = { ver, mode: raw.mode, dur: int(raw.dur, 0, 7200) || 0 };
    const rel = int(raw.rel, 0, 100);
    out.rel = rel === null ? null : rel;
    const hon = int(raw.hon, 0, 100);
    out.hon = hon === null ? null : hon;

    if (raw.mode === 'fem') {
        const f = cleanFem(raw.f);
        if (!f) return null;
        out.f = f;
        return out;
    }
    if (raw.mode === 'hlong') {
        const hs = cleanSparse(raw.hs, HATED_IDS, 0, 100);
        const pj = cleanSparse(raw.pj, PREJ_IDS, 0, 100);
        if (!hs) return null;
        out.hs = hs;
        if (pj) out.pj = pj;
        return out;
    }
    // short | long | xlong
    const s = cleanScores(raw.s, VALUE_AXES, -100, 100);
    if (!s || !ARCHETYPES.includes(raw.a)) return null;
    out.s = s;
    out.a = raw.a;
    if (raw.mode !== 'short') {
        const hs = cleanSparse(raw.hs, HATED_IDS, 0, 100);
        const pj = cleanSparse(raw.pj, PREJ_IDS, 0, 100);
        if (hs) out.hs = hs;
        if (pj) out.pj = pj;
    }
    if (raw.f !== undefined && raw.f !== null) {
        const f = cleanFem(raw.f);
        if (!f) return null;
        out.f = f;
    }
    return out;
}

// ---------- Összesítők (tiszta függvények, a Durable Object és a tesztek is ezt használják) ----------
export const HIST_BINS = 10; // -100..100 tíz egyenlő sávra
export function histBin(score) { return Math.max(0, Math.min(HIST_BINS - 1, Math.floor((score + 100) / (200 / HIST_BINS)))); }

function axisAgg(rows, ids, getter) {
    const out = {};
    for (const id of ids) {
        const vals = [];
        for (const r of rows) { const v = getter(r, id); if (typeof v === 'number') vals.push(v); }
        const hist = new Array(HIST_BINS).fill(0);
        let sum = 0;
        for (const v of vals) { sum += v; hist[histBin(v)]++; }
        out[id] = { n: vals.length, mean: vals.length ? Math.round(sum / vals.length * 10) / 10 : null, hist };
    }
    return out;
}
function countBy(rows, getter, kMin) {
    const c = {};
    for (const r of rows) { const k = getter(r); if (k) c[k] = (c[k] || 0) + 1; }
    const hidden = Object.keys(c).filter((k) => c[k] < kMin);
    let other = 0;
    for (const k of hidden) { other += c[k]; delete c[k]; }
    if (other) c._other = other;
    return c;
}
function meanOf(rows, getter) {
    let s = 0, n = 0;
    for (const r of rows) { const v = getter(r); if (typeof v === 'number') { s += v; n++; } }
    return n ? Math.round(s / n) : null;
}

// rows: [{ mode, ver, data(objektum), rel, hon, dur, day }]
export function aggregateTest(rows) {
    const n = rows.length;
    const out = { n, kMin: LIMITS.kMin, enough: n >= LIMITS.kMin, modes: {}, ready: false };
    const byMode = (m) => rows.filter((r) => r.mode === m);
    for (const m of MODES) out.modes[m] = byMode(m).length;
    if (n < LIMITS.kMin) return out; // kevés adat: semmi részlet
    out.ready = true;
    const values = rows.filter((r) => r.data.s);
    if (values.length >= LIMITS.kMin) {
        out.values = {
            n: values.length,
            axes: axisAgg(values, VALUE_AXES, (r, id) => r.data.s[id]),
            archetypes: countBy(values, (r) => r.data.a, LIMITS.kType),
            rel: meanOf(values, (r) => r.rel),
            hon: meanOf(values, (r) => r.hon),
            dur: meanOf(values, (r) => r.dur),
        };
    }
    const hated = rows.filter((r) => r.data.hs);
    if (hated.length >= LIMITS.kMin) {
        out.hated = {
            n: hated.length,
            items: axisAgg(hated, HATED_IDS, (r, id) => r.data.hs[id]),
        };
        const pj = hated.filter((r) => r.data.pj);
        if (pj.length >= LIMITS.kMin) out.prej = { n: pj.length, items: axisAgg(pj, PREJ_IDS, (r, id) => r.data.pj[id]) };
    }
    const fem = rows.filter((r) => r.data.f);
    if (fem.length >= LIMITS.kMin) {
        out.fem = {
            n: fem.length,
            axes: axisAgg(fem, FEM_AXES, (r, id) => r.data.f.scores[id]),
            types: countBy(fem, (r) => r.data.f.type, LIMITS.kType),
        };
    }
    return out;
}

// ---------- Durable Object ----------
function json(obj, status, headers) {
    return new Response(JSON.stringify(obj), {
        status: status || 200,
        headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, headers || {}),
    });
}

async function sha(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Időzítés-biztos összehasonlítás: előbb lehashelve, így a hossz sem derül ki a válaszidőből.
async function digestEqual(a, b) {
    const enc = new TextEncoder();
    const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(String(a))), crypto.subtle.digest('SHA-256', enc.encode(String(b)))]);
    const p = new Uint8Array(x), q = new Uint8Array(y);
    let d = 0;
    for (let i = 0; i < p.length; i++) d |= p[i] ^ q[i];
    return d === 0;
}

export class Stats {
    constructor(state, env) {
        this.state = state;
        this.env = env || {};
        this.sql = state.storage.sql;
        this.rate = new Map();       // memóriában, soha nem kerül lemezre
        this.lastPurge = 0;
        this.testCache = null;       // a nyilvános teszt-összesítő rövid ideig tartó gyorsítótára (memóriában)
        this.dayRows = { day: '', n: 0 };
        this.dayWrites = { day: '', n: 0 };
        if (state.blockConcurrencyWhile) state.blockConcurrencyWhile(async () => { this.init(); });
        else this.init();
    }

    q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }

    init() {
        this.q('CREATE TABLE IF NOT EXISTS usage_page (day TEXT, path TEXT, dev TEXT, ref TEXT, views INTEGER DEFAULT 0, secs INTEGER DEFAULT 0, d0 INTEGER DEFAULT 0, d1 INTEGER DEFAULT 0, d2 INTEGER DEFAULT 0, d3 INTEGER DEFAULT 0, d4 INTEGER DEFAULT 0, PRIMARY KEY (day, path, dev, ref))');
        this.q('CREATE TABLE IF NOT EXISTS usage_section (day TEXT, path TEXT, sec TEXT, seen INTEGER DEFAULT 0, secs INTEGER DEFAULT 0, PRIMARY KEY (day, path, sec))');
        this.q('CREATE TABLE IF NOT EXISTS usage_event (day TEXT, path TEXT, name TEXT, label TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (day, path, name, label))');
        this.q('CREATE TABLE IF NOT EXISTS submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, ver INTEGER, mode TEXT, rel INTEGER, hon INTEGER, dur INTEGER, data TEXT)');
    }

    limited(key, cfg, now) {
        const hits = (this.rate.get(key) || []).filter((t) => now - t < cfg.ms);
        if (hits.length >= cfg.n) { this.rate.set(key, hits); return true; }
        hits.push(now);
        this.rate.set(key, hits);
        if (this.rate.size > 5000) for (const [k, v] of this.rate) if (!v.length || now - v[v.length - 1] > 3600000) this.rate.delete(k);
        return false;
    }

    purge(now) {
        if (now - this.lastPurge < 3600000) return;
        this.lastPurge = now;
        const cutoff = today(now - LIMITS.retentionDays * 86400000);
        this.q('DELETE FROM usage_page WHERE day < ?', cutoff);
        this.q('DELETE FROM usage_section WHERE day < ?', cutoff);
        this.q('DELETE FROM usage_event WHERE day < ?', cutoff);
        this.q('DELETE FROM submissions WHERE id <= (SELECT COALESCE(MAX(id), 0) FROM submissions) - ?', LIMITS.subsMax);
    }

    // Új szakasz/esemény sor megengedett-e (napi plafon)
    rowBudget(day, existing) {
        if (this.dayRows.day !== day) {
            const c = this.q('SELECT (SELECT COUNT(*) FROM usage_section WHERE day = ?) + (SELECT COUNT(*) FROM usage_event WHERE day = ?) AS c', day, day)[0];
            this.dayRows = { day, n: c ? c.c : 0 };
        }
        if (existing) return true;
        if (this.dayRows.n >= LIMITS.rowsPerDay) return false;
        this.dayRows.n++;
        return true;
    }

    // Egy jelzés sor-írásainak becsült költsége (1 oldal + szakaszok és események, mindegyik legfeljebb INSERT + UPDATE)
    writeBudget(day, b) {
        if (this.dayWrites.day !== day) this.dayWrites = { day, n: 0 };
        const cost = 2 + 2 * (new Set([...b.sn, ...Object.keys(b.s)]).size + b.e.length);
        if (this.dayWrites.n + cost > LIMITS.writesPerDay) return false;
        this.dayWrites.n += cost;
        return true;
    }

    recordBeacon(b, now) {
        const day = today(now);
        if (!this.writeBudget(day, b)) return;
        const hasPage = this.q('SELECT 1 AS x FROM usage_page WHERE day = ? AND path = ? AND dev = ? AND ref = ?', day, b.p, b.d, b.r).length > 0;
        if (!hasPage) this.q('INSERT INTO usage_page (day, path, dev, ref) VALUES (?, ?, ?, ?)', day, b.p, b.d, b.r);
        const bucket = b.fin ? 'd' + durBucket(b.tot) : null;
        this.q('UPDATE usage_page SET views = views + ?, secs = secs + ?' + (bucket ? ', ' + bucket + ' = ' + bucket + ' + 1' : '') + ' WHERE day = ? AND path = ? AND dev = ? AND ref = ?',
            b.t === 'pv' ? 1 : 0, b.a, day, b.p, b.d, b.r);

        const secKeys = new Set([...b.sn, ...Object.keys(b.s)]);
        for (const k of secKeys) {
            const ex = this.q('SELECT 1 AS x FROM usage_section WHERE day = ? AND path = ? AND sec = ?', day, b.p, k).length > 0;
            if (!this.rowBudget(day, ex)) continue;
            if (!ex) this.q('INSERT INTO usage_section (day, path, sec) VALUES (?, ?, ?)', day, b.p, k);
            this.q('UPDATE usage_section SET seen = seen + ?, secs = secs + ? WHERE day = ? AND path = ? AND sec = ?', b.sn.includes(k) ? 1 : 0, Object.hasOwn(b.s, k) ? b.s[k] : 0, day, b.p, k);
        }
        for (const [name, label, n] of b.e) {
            const ex = this.q('SELECT 1 AS x FROM usage_event WHERE day = ? AND path = ? AND name = ? AND label = ?', day, b.p, name, label).length > 0;
            if (!this.rowBudget(day, ex)) continue;
            if (!ex) this.q('INSERT INTO usage_event (day, path, name, label) VALUES (?, ?, ?, ?)', day, b.p, name, label);
            this.q('UPDATE usage_event SET n = n + ? WHERE day = ? AND path = ? AND name = ? AND label = ?', n, day, b.p, name, label);
        }
        this.purge(now);
    }

    recordSubmission(c, now) {
        const data = {};
        for (const k of ['s', 'a', 'hs', 'pj', 'f']) if (c[k] !== undefined) data[k] = c[k];
        this.q('INSERT INTO submissions (day, ver, mode, rel, hon, dur, data) VALUES (?, ?, ?, ?, ?, ?, ?)', today(now), c.ver, c.mode, c.rel, c.hon, c.dur, JSON.stringify(data));
        this.purge(now);
    }

    testRows() {
        return this.q('SELECT mode, ver, rel, hon, dur, day, data FROM submissions ORDER BY id DESC LIMIT ?', LIMITS.subsMax)
            .map((r) => { let data = {}; try { data = JSON.parse(r.data); } catch (e) { /* hibás sor kihagyva */ } return { mode: r.mode, ver: r.ver, rel: r.rel, hon: r.hon, dur: r.dur, day: r.day, data }; });
    }

    usage(days) {
        const since = today(Date.now() - (days - 1) * 86400000);
        const pages = this.q('SELECT path, SUM(views) AS views, SUM(secs) AS secs, SUM(d0) AS d0, SUM(d1) AS d1, SUM(d2) AS d2, SUM(d3) AS d3, SUM(d4) AS d4 FROM usage_page WHERE day >= ? GROUP BY path ORDER BY views DESC', since);
        const devices = this.q('SELECT path, dev, SUM(views) AS views, SUM(secs) AS secs FROM usage_page WHERE day >= ? GROUP BY path, dev', since);
        const refs = this.q('SELECT ref, SUM(views) AS views FROM usage_page WHERE day >= ? GROUP BY ref ORDER BY views DESC', since);
        const daily = this.q('SELECT day, SUM(views) AS views, SUM(secs) AS secs FROM usage_page WHERE day >= ? GROUP BY day ORDER BY day', since);
        const sections = this.q('SELECT path, sec, SUM(seen) AS seen, SUM(secs) AS secs FROM usage_section WHERE day >= ? GROUP BY path, sec ORDER BY secs DESC LIMIT 300', since);
        const events = this.q('SELECT path, name, label, SUM(n) AS n FROM usage_event WHERE day >= ? GROUP BY path, name, label ORDER BY n DESC LIMIT 400', since);
        return { days, since, pages, devices, refs, daily, sections, events };
    }

    async fetch(request) {
        const url = new URL(request.url);
        const now = Date.now();
        const ip = ipBucket(request.headers.get('CF-Connecting-IP') || 'x');   // IPv6-nál a /64-es előtag (a cím szerinti korlát forgatással kijátszható lenne)
        const key = await sha(ip + '|' + today(now) + '|' + (this.env.STATS_SALT || 'mfsz'));
        try {
            if (url.pathname === ROUTES.beacon && request.method === 'POST') {
                if (this.limited('b' + key, LIMITS.rateBeacon, now)) return json({ error: 'Túl sok kérés.' }, 429);
                const b = cleanBeacon(await readJson(request));
                if (!b) return json({ error: 'Érvénytelen jelzés.' }, 400);
                this.recordBeacon(b, now);
                return new Response(null, { status: 204 });
            }
            if (url.pathname === ROUTES.submit && request.method === 'POST') {
                if (this.limited('s' + key, LIMITS.rateSubmit, now)) return json({ error: 'Túl sok beküldés, próbáld később.' }, 429);
                const c = cleanSubmission(await readJson(request));
                if (!c) return json({ error: 'Érvénytelen adat.' }, 400);
                this.recordSubmission(c, now);
                return json({ ok: true });
            }
            if (url.pathname === ROUTES.health && request.method === 'GET') {
                const c = this.q('SELECT COUNT(*) AS n FROM submissions')[0];
                return json({ ok: true, sqlite: true, submissions: c ? c.n : 0 });
            }
            if (url.pathname === ROUTES.test && request.method === 'GET') {
                // A nyilvános összesítő akár 50 000 sort olvas: 60 másodpercig memóriában tartjuk, hogy a kérések özöne ne terhelje az adatbázist
                if (!this.testCache || now - this.testCache.at > 60000) this.testCache = { at: now, body: aggregateTest(this.testRows()) };
                return json(this.testCache.body, 200, { 'Cache-Control': 'public, max-age=300' });
            }
            if (url.pathname === ROUTES.usage && request.method === 'GET') {
                const days = int(Number(url.searchParams.get('days') || 30), 1, LIMITS.retentionDays) || 30;
                return json(this.usage(days));
            }
        } catch (e) {
            if (e && e.status) return json({ error: e.message }, e.status);
            return json({ error: 'Szerverhiba.' }, 500);
        }
        return json({ error: 'Nincs ilyen végpont.' }, 404);
    }
}

async function readJson(request) {
    const bytes = await readCapped(request, LIMITS.bodyMax);   // számlált olvasás: chunked kérés sem tölthet be tetszőleges mennyiséget
    if (!bytes) { const e = new Error('Túl nagy kérés.'); e.status = 413; throw e; }
    const text = new TextDecoder().decode(bytes);
    try { return JSON.parse(text); } catch (e) { const er = new Error('Hibás JSON.'); er.status = 400; throw er; }
}

// ---------- Worker oldali útválasztás ----------
export function sameOrigin(request, url) {
    const origin = request.headers.get('Origin');
    if (origin) { try { return new URL(origin).host === url.host; } catch (e) { return false; } }
    const site = request.headers.get('Sec-Fetch-Site');
    return !site || site === 'same-origin' || site === 'none';
}

// null, ha a kérés átmehet; különben a kész hibaválasz (403: hiányzó/érvénytelen token, 503: a Cloudflare nem elérhető)
export async function captchaGate(request, env, url, path) {
    if (!captchaReady(env)) return null;
    const v = await verifyCaptcha(env, request, request.headers.get(CAPTCHA.header), CAPTCHA.actions[path], url.hostname);
    if (v.ok) return null;
    if (v.reason === 'unreachable') return json({ error: 'A „nem vagyok robot” ellenőrzés most nem érhető el, próbáld újra később.', code: 'captcha_unreachable' }, 503);
    return json({ error: v.reason === 'missing' ? 'Előbb igazold, hogy nem vagy robot.' : 'A „nem vagyok robot” ellenőrzés nem sikerült, próbáld újra.', code: 'captcha' }, 403);
}

// Visszaad egy Response-t, ha az útvonal a miénk; null-t, ha nem (akkor megy tovább az eszközökhöz).
export async function handleStats(request, env, url) {
    const path = url.pathname;
    if (!Object.values(ROUTES).includes(path)) return null;
    // Állapotjelzés hibakereséshez: a Worker él-e, megvan-e a kötés és a titok, válaszol-e a Durable Object (semmi érzékeny nem látszik)
    if (path === ROUTES.health) {
        const out = { worker: true, binding: !!env.STATS, token: !!env.STATS_TOKEN, durable: null };
        if (env.STATS) {
            try {
                const r = await env.STATS.get(env.STATS.idFromName('global')).fetch(request);
                out.durable = r.ok ? 'ok' : 'HTTP ' + r.status;
            } catch (e) { console.error('stats health hiba', e && e.message ? e.message : e); out.durable = 'hiba'; }   // a részlet csak a naplóban
        }
        return json(out);
    }
    if (!env.STATS) return json({ error: 'A statisztika nincs beállítva.' }, 503);
    const stub = () => env.STATS.get(env.STATS.idFromName('global'));

    if (path === ROUTES.beacon || path === ROUTES.submit) {
        if (request.method !== 'POST') return json({ error: 'Csak POST engedélyezett.' }, 405, { Allow: 'POST' });
        if (!sameOrigin(request, url)) return json({ error: 'Tiltott forrás.' }, 403);
        // A használati jelzést a böngésző "ne kövess" jelzése esetén sem tároljuk (a kifejezett beküldésre ez nem vonatkozik).
        if (path === ROUTES.beacon && (request.headers.get('DNT') === '1' || request.headers.get('Sec-GPC') === '1')) return new Response(null, { status: 204 });
        const len = Number(request.headers.get('Content-Length') || 0);
        if (len > LIMITS.bodyMax) return json({ error: 'Túl nagy kérés.' }, 413);
        if (path === ROUTES.submit) { const gate = await captchaGate(request, env, url, path); if (gate) return gate; }   // az olcsó ellenőrzések után
        return stub().fetch(request);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Csak GET engedélyezett.' }, 405, { Allow: 'GET, HEAD' });
    if (path === ROUTES.usage) {
        const token = env.STATS_TOKEN;
        if (!token) return json({ error: 'A használati statisztika nincs bekapcsolva (hiányzik a STATS_TOKEN).' }, 503);
        const auth = request.headers.get('Authorization') || '';
        // Előbb a „nem vagyok robot” ellenőrzés, csak utána a kulcs: a kulcs találgatásához minden próbálkozáshoz megoldott captcha kell
        const gate = await captchaGate(request, env, url, path);
        if (gate) return gate;
        if (!(await digestEqual(auth, 'Bearer ' + token))) return json({ error: 'Jogosulatlan.' }, 401, { 'WWW-Authenticate': 'Bearer' });
        const res = await stub().fetch(request);
        const out = new Response(res.body, res);
        out.headers.set('Cache-Control', 'private, no-store');
        return out;
    }
    return stub().fetch(request);
}
