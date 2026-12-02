// =========================================================
// KÖZÖSSÉGI GALÉRIA: moderátori jóváhagyás és nyilvános lista (Cloudflare Worker - src/gallery.js)
//
//   GET  /api/gallery                     -> nyilvános lista a jóváhagyott képekről (Discord CDN-URL-ekkel)
//   GET  /api/mod/{approve|reject|remove}?ref=KP-…&sig=…   -> megerősítő oldal (nem változtat semmit)
//   POST /api/mod/{approve|reject|remove}                  -> végrehajtás (ref + sig + azonos eredet)
//
// Folyamat: a beküldés a privát moderációs csatornára kerül (src/forms.js), az üzenet aláírt gombokat (linkeket) tartalmaz. A
// moderátor a linkre kattint, megerősíti, és a kép kikerül a galériára (vagy törlődik). Semmi nem jelenik meg automatikusan.
//
// Tárolás (ingyenes keretben marad): a kép a Discordon van (nem nálunk), a metaadatok a meglévő KV-ban (REDDIT_CACHE):
//   gallery:pend:<ref>   függő beküldés (30 nap után magától törlődik)
//   gallery:index        a jóváhagyottak listája (legfeljebb 300 elem)
//   gallery:urls         a Discord-képek friss URL-jei (egyetlen kulcs: kevés KV-írás)
//
// A Discord CDN-linkek lejárnak (az `ex` paraméter szerint), ezért a nyilvános lista a webhook-üzenet lekérdezésével kapott, frissen
// aláírt URL-t adja. A lista 10 percig a Cloudflare gyorsítótárában is él, így a Worker és a KV használata minimális marad.
//
// Biztonság: a moderátori linkek HMAC-SHA256-tal aláírtak (MOD_SECRET, legalább 24 karakter), az aláírás az akcióhoz és az azonosítóhoz
// kötött, az összehasonlítás állandó idejű; a megerősítő oldal GET-re semmit nem módosít (a Discord előnézete vagy egy vírusirtó
// sem hajthatja végre); a végrehajtás POST + azonos eredet; a válaszok no-store + noindex; minden megjelenített szöveg HTML-escape-elt.
// =========================================================

import { normalizeLink } from './moderation.js';

const WEBHOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[\w-]+$/;
const CDN_HOST_RE = /^(?:cdn|media)\.discordapp\.(?:com|net)$/;
const REF_RE = /^KP-[2-9A-HJKMNP-TV-Z]{8}$/;
const MID_RE = /^\d{5,25}$/;
const PEND_TTL = 30 * 24 * 3600;
const INDEX_KEY = 'gallery:index';
const URLS_KEY = 'gallery:urls';
const INDEX_MAX = 300;
const LIST_MAX = 60;           // ennyi kép kerül a nyilvános listára
const RESOLVE_MAX = 20;        // egy kérésben legfeljebb ennyi Discord-lekérdezés (ingyenes csomag: 50 alkérés/kérés)
const URL_TTL_MAX = 12 * 3600; // a feloldott URL-t legfeljebb ennyi ideig tartjuk meg
const CATEGORIES = ['outfits', 'events', 'politics', 'art'];
const ACTIONS = ['approve', 'reject', 'remove'];

export const CATEGORY_LABELS = { outfits: 'Outfitek', events: 'Események', politics: 'Politika', art: 'Art' };

// ---------------------------------------------------------
// Segédek
// ---------------------------------------------------------

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function sha256Hex(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }

// Állandó idejű összehasonlítás (mindkét oldal lenyomatát hasonlítjuk)
async function safeEqual(a, b) {
    const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(String(a))), crypto.subtle.digest('SHA-256', enc.encode(String(b)))]);
    const ax = new Uint8Array(x), ay = new Uint8Array(y);
    let d = 0;
    for (let i = 0; i < ax.length; i++) d |= ax[i] ^ ay[i];
    return d === 0;
}

export const modReady = (env) => typeof env.MOD_SECRET === 'string' && env.MOD_SECRET.length >= 24 && !!env.REDDIT_CACHE;

export async function modSig(env, action, ref) {
    const key = await crypto.subtle.importKey('raw', enc.encode(env.MOD_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', key, enc.encode(`mfsz-mod|${action}|${ref}`))).slice(0, 32);
}

export async function modLink(env, origin, action, ref) {
    return `${origin}/api/mod/${action}?ref=${encodeURIComponent(ref)}&sig=${await modSig(env, action, ref)}`;
}

const imageWebhook = (env) => (typeof env.DISCORD_WEBHOOK_IMAGE === 'string' && WEBHOOK_RE.test(env.DISCORD_WEBHOOK_IMAGE.trim()) ? env.DISCORD_WEBHOOK_IMAGE.trim() : '');

const escapeHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function jsonReply(body, status = 200, headers = {}) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
}

// A moderátori oldal egyetlen, kis, beágyazott stílust kap (a /api/ általános CSP-je ezt felülírja, ezért itt külön, szigorú CSP van)
function page(title, bodyHtml, status = 200) {
    const html = `<!doctype html><html lang="hu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:560px;margin:3rem auto;padding:0 1rem;color:#3b2d4f;background:#fff7fb}h1{font-size:1.3rem}dl{background:#fff;border:1px solid #efd3e4;border-radius:12px;padding:1rem}dt{font-weight:700;margin-top:.6rem}dd{margin:0;overflow-wrap:anywhere}button{font:inherit;font-weight:700;padding:.6rem 1.2rem;border:0;border-radius:999px;background:#f5a9b8;color:#3b2d4f;cursor:pointer}button.danger{background:#e0566e;color:#fff}.ok{color:#1c7a4a}.err{color:#b3261e}</style></head><body>${bodyHtml}</body></html>`;
    return new Response(html, {
        status,
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Robots-Tag': 'noindex, nofollow',
            'Referrer-Policy': 'same-origin',   // így az űrlap-POST-hoz a böngésző a valódi Origin-t küldi (no-referrer mellett „null” lenne)
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        },
    });
}

// ---------------------------------------------------------
// Függő beküldések és a jóváhagyott lista (KV)
// ---------------------------------------------------------

export async function savePending(env, ref, rec) {
    await env.REDDIT_CACHE.put(`gallery:pend:${ref}`, JSON.stringify(rec), { expirationTtl: PEND_TTL });
}
const getPending = (env, ref) => env.REDDIT_CACHE.get(`gallery:pend:${ref}`, 'json');
const getIndex = async (env) => {
    const v = await env.REDDIT_CACHE.get(INDEX_KEY, 'json');
    return Array.isArray(v) ? v : [];
};
const putIndex = (env, list) => env.REDDIT_CACHE.put(INDEX_KEY, JSON.stringify(list.slice(0, INDEX_MAX)));

// ---------------------------------------------------------
// Discord-üzenet műveletek (a webhook tokenjével, bot nélkül)
// ---------------------------------------------------------

const msgUrl = (hook, mid) => `${hook}/messages/${mid}`;

async function discordGet(env, mid) {
    const hook = imageWebhook(env);
    if (!hook || !MID_RE.test(mid)) return null;
    const res = await fetch(msgUrl(hook, mid), { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    try { return await res.json(); } catch { return null; }
}
async function discordPatch(env, mid, content) {
    const hook = imageWebhook(env);
    if (!hook || !MID_RE.test(mid)) return false;
    const res = await fetch(msgUrl(hook, mid), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }) });
    return res.ok;
}
async function discordDelete(env, mid) {
    const hook = imageWebhook(env);
    if (!hook || !MID_RE.test(mid)) return false;
    const res = await fetch(msgUrl(hook, mid), { method: 'DELETE' });
    return res.ok || res.status === 404;
}

// ---------------------------------------------------------
// Moderátori műveletek
// ---------------------------------------------------------

const LABEL = { approve: 'Jóváhagyás', reject: 'Elutasítás (a kép törlése a Discordról)', remove: 'Levétel a galériáról (a kép törlése a Discordról)' };

async function handleMod(request, env, url, action) {
    if (!ACTIONS.includes(action)) return page('Nem található', '<h1>Nem található</h1>', 404);
    if (!modReady(env)) return page('Nincs beállítva', '<h1>A moderáció nincs beállítva</h1>', 503);

    const isPost = request.method === 'POST';
    if (!isPost && request.method !== 'GET' && request.method !== 'HEAD') return page('Nem engedélyezett', '<h1>Nem engedélyezett</h1>', 405);

    let ref, sig;
    if (isPost) {
        // Azonos eredet: az Origin fejléc, vagy ha a böngésző nem küldi / „null” (ez a Referrer-Policy: no-referrer miatt előfordul űrlap-POST-nál),
        // akkor a böngésző által hamisíthatatlanul beállított Sec-Fetch-Site: same-origin. Az aláírt link egyébként is titok, ez a második védvonal.
        const origin = request.headers.get('Origin');
        let same = false;
        if (origin && origin !== 'null') {
            try { same = new URL(origin).host === url.host; } catch { /* érvénytelen */ }
        } else {
            same = request.headers.get('Sec-Fetch-Site') === 'same-origin';
        }
        if (!same) return page('Tiltva', '<h1>A kérés nem erről az oldalról érkezett.</h1>', 403);
        const len = Number(request.headers.get('Content-Length'));
        if (len > 2048) return page('Hiba', '<h1>Túl hosszú kérés.</h1>', 413);
        let form;
        try { form = await request.formData(); } catch { return page('Hiba', '<h1>Érvénytelen kérés.</h1>', 400); }
        ref = String(form.get('ref') || '');
        sig = String(form.get('sig') || '');
    } else {
        ref = url.searchParams.get('ref') || '';
        sig = url.searchParams.get('sig') || '';
    }
    // Az aláírást a KV-olvasás ELŐTT ellenőrizzük: hamis kérésekre nem fogyasztunk tárhely-műveletet
    if (!REF_RE.test(ref) || !/^[0-9a-f]{32}$/.test(sig) || !(await safeEqual(sig, await modSig(env, action, ref)))) {
        return page('Érvénytelen link', '<h1>Érvénytelen vagy módosított link</h1>', 403);
    }

    const index = await getIndex(env);
    const published = index.find((x) => x.ref === ref);
    const pending = published ? null : await getPending(env, ref);
    const rec = published || pending;

    if (!rec) console.error('gallery: nincs függő beküldés ehhez az azonosítóhoz (lejárt, feldolgozva, vagy a KV-mentés nem sikerült)');
    if (!rec) return page('Már feldolgozva', '<h1>Ez a beküldés már feldolgozva vagy lejárt</h1><p>Nincs további teendő. (Ha most küldték be, és mégsem találjuk, nézd meg a Worker naplóját: a függő beküldés KV-mentése nem sikerült.)</p>', 404);
    if (action === 'remove' && !published) return page('Nincs kint', '<h1>Ez a kép nincs kint a galérián</h1>', 409);
    if (action !== 'remove' && published) return page('Már kint van', '<h1>Ez a kép már kint van a galérián</h1><p>Levételhez használd a Discord-üzenet „Levétel” linkjét.</p>', 409);

    if (!isPost) {
        const rows = [['Azonosító', ref], ['Kategória', CATEGORY_LABELS[rec.cat] || rec.cat], ['Becenév', rec.nick || '(névtelen)'], ['Leírás', rec.caption || '(nincs)'], ['Hivatkozás', rec.link || '(nincs)']];
        const dl = rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('');
        return page(LABEL[action], `<h1>${escapeHtml(LABEL[action])}</h1><dl>${dl}</dl>
<form method="post" action="/api/mod/${action}"><input type="hidden" name="ref" value="${escapeHtml(ref)}"><input type="hidden" name="sig" value="${escapeHtml(sig)}">
<p><button type="submit" class="${action === 'approve' ? '' : 'danger'}">Megerősítem</button></p></form>
<p>Ellenőrizd a képet a Discord-üzenetben (a mellékletet spoiler takarja). Csak SFW kép kerülhet ki.</p>`);
    }

    const origin = url.origin;
    if (action === 'approve') {
        if (!MID_RE.test(String(rec.mid))) return page('Hiba', '<h1>A beküldéshez nem tartozik Discord-üzenet</h1>', 409);
        const entry = { id: (await sha256Hex('mfsz-gal|' + ref)).slice(0, 12), ref, mid: rec.mid, cat: rec.cat, nick: rec.nick || '', caption: rec.caption || '', link: rec.link || '', n: Math.min(3, Math.max(1, Number(rec.n) || 1)), ts: Math.floor(Date.now() / 1000) };
        await putIndex(env, [entry, ...index.filter((x) => x.ref !== ref)]);
        await env.REDDIT_CACHE.delete(`gallery:pend:${ref}`);
        const rm = await modLink(env, origin, 'remove', ref);
        await discordPatch(env, rec.mid, `✅ **Jóváhagyva**, kint van a galérián (legfeljebb 10 percen belül látszik). [↩️ Levétel](${rm})`).catch(() => false);
        return page('Kész', '<h1 class="ok">Jóváhagyva ✔</h1><p>A kép megjelenik a galérián (a gyorsítótár miatt legfeljebb 10 perc).</p>');
    }

    // reject / remove: a kép a Discordról is törlődik (a visszavonás joga és az adattakarékosság miatt)
    const gone = await discordDelete(env, rec.mid).catch(() => false);
    if (action === 'remove') await putIndex(env, index.filter((x) => x.ref !== ref));
    else await env.REDDIT_CACHE.delete(`gallery:pend:${ref}`);
    await dropUrl(env, ref);
    return page('Kész', `<h1 class="ok">${action === 'remove' ? 'Levéve' : 'Elutasítva'} ✔</h1><p>${gone ? 'A Discord-üzenet törölve.' : 'A Discord-üzenetet kézzel is töröld, ha még látszik.'}</p>`);
}

// ---------------------------------------------------------
// Nyilvános lista
// ---------------------------------------------------------

async function dropUrl(env, ref) {
    try {
        const map = (await env.REDDIT_CACHE.get(URLS_KEY, 'json')) || {};
        if (map[ref]) { delete map[ref]; await env.REDDIT_CACHE.put(URLS_KEY, JSON.stringify(map)); }
    } catch { /* nem baj */ }
}

// A Discord-URL `ex` paramétere (hexadecimális UNIX-idő) mondja meg, mikor jár le
function expiryOf(u) {
    const ex = new URL(u).searchParams.get('ex');
    return ex && /^[0-9a-f]{1,12}$/i.test(ex) ? parseInt(ex, 16) : 0;
}

// Friss, aláírt CDN-URL-ek a webhook-üzenetből (egy poszt legfeljebb 3 képe); csak a Discord saját CDN-gazdái fogadhatók el.
// Ha bármelyik kép URL-je érvénytelen vagy mindjárt lejár, az egész posztot kihagyjuk (félkész poszt nem jelenik meg).
async function resolveUrl(env, entry) {
    const msg = await discordGet(env, entry.mid);
    const atts = msg && Array.isArray(msg.attachments) ? msg.attachments.slice(0, Math.min(3, Number(entry.n) || 1)) : [];
    if (!atts.length) return null;
    const now = Math.floor(Date.now() / 1000);
    const urls = [];
    let ttl = URL_TTL_MAX;
    for (const att of atts) {
        if (!att || typeof att.url !== 'string') return null;
        let u;
        try { u = new URL(att.url); } catch { return null; }
        if (u.protocol !== 'https:' || !CDN_HOST_RE.test(u.hostname)) return null;
        const ex = expiryOf(att.url);
        if (ex && ex < now + 600) return null;   // lejárt vagy mindjárt lejár: nem adjuk ki
        if (ex) ttl = Math.min(ttl, ex - now - 1800);
        urls.push(att.url);
    }
    if (ttl < 60) return null;
    return { urls, exp: now + ttl };
}

async function handleList(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return jsonReply({ error: 'Csak GET engedélyezett.' }, 405, { Allow: 'GET, HEAD' });
    const empty = () => jsonReply({ items: [] }, 200, { 'Cache-Control': 'public, max-age=60' });
    if (!env.REDDIT_CACHE || !imageWebhook(env)) return empty();

    // Ingyenes keret: a kész választ a Cloudflare gyorsítótára 10 percig szolgálja ki, a Worker és a KV ilyenkor nem fut
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const cacheKey = new Request('https://femboy.hu/__cache/gallery-list');
    if (cache) {
        const hit = await cache.match(cacheKey);
        if (hit) return hit;
    }

    let index;
    try { index = (await getIndex(env)).slice(0, LIST_MAX); } catch { return empty(); }
    const now = Math.floor(Date.now() / 1000);
    let map = {};
    try { map = (await env.REDDIT_CACHE.get(URLS_KEY, 'json')) || {}; } catch { /* üres */ }

    const need = index.filter((e) => !(map[e.ref] && Array.isArray(map[e.ref].urls) && map[e.ref].exp > now + 300)).slice(0, RESOLVE_MAX);
    if (need.length) {
        const results = await Promise.all(need.map((e) => resolveUrl(env, e).catch(() => null)));
        let changed = false;
        need.forEach((e, i) => { if (results[i]) { map[e.ref] = results[i]; changed = true; } });
        if (changed) {
            const live = new Set(index.map((e) => e.ref));
            for (const k of Object.keys(map)) if (!live.has(k) || map[k].exp <= now) delete map[k];
            try { await env.REDDIT_CACHE.put(URLS_KEY, JSON.stringify(map)); } catch { /* a következő kérés újrapróbálja */ }
        }
    }

    const items = [];
    for (const e of index) {
        const r = map[e.ref];
        const urls = r && (Array.isArray(r.urls) ? r.urls : r.url ? [r.url] : []);
        if (!r || r.exp <= now || !urls.length || !CATEGORIES.includes(e.cat)) continue;
        const link = e.link ? normalizeLink(e.link) : { value: '' };
        items.push({ id: e.id, urls, cat: e.cat, nick: e.nick || '', caption: e.caption || '', link: link.value ? { url: link.value, platform: link.platform } : null, ts: e.ts });
    }
    const res = jsonReply({ items }, 200, { 'Cache-Control': 'public, max-age=300, s-maxage=600' });
    if (cache) { try { await cache.put(cacheKey, res.clone()); } catch { /* nem baj */ } }
    return res;
}

// ---------------------------------------------------------
// Belépési pont: Response vagy null (ha nem galéria-útvonal)
// ---------------------------------------------------------

export async function handleGallery(request, env, url) {
    if (url.pathname === '/api/gallery') return handleList(request, env);
    const m = /^\/api\/mod\/([a-z]+)\/?$/.exec(url.pathname);
    if (m) return handleMod(request, env, url, m[1]);
    return null;
}

export const _internals = { modSig, safeEqual, expiryOf, CATEGORIES };
