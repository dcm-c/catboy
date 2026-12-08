// =========================================================
// KÖZÖSSÉGI GALÉRIA: moderátori jóváhagyás és nyilvános lista (Cloudflare Worker - src/gallery.js)
//
//   GET  /api/gallery                     -> nyilvános lista a jóváhagyott képekről (Discord CDN-URL-ekkel)
//   GET  /api/mod/{approve|reject|remove|republish|delete|ban|lift}?ref=KP-…&sig=…   -> megerősítő oldal (nem változtat semmit)
//   GET  /api/mod/verdict?ref=UB-…&sig=…                   -> unban-döntés rögzítése (állapot + megjegyzés a kérelmezőnek)
//   POST /api/mod/{…}                                      -> végrehajtás (ref + sig + azonos eredet)
//
// Folyamat: a beküldés a privát moderációs csatornára kerül (src/forms.js), az üzenet aláírt gombokat (linkeket) tartalmaz. A
// moderátor a linkre kattint, megerősíti, és a kép kikerül a galériára (vagy törlődik). Semmi nem jelenik meg automatikusan.
//
// Tárolás (ingyenes keretben marad): a kép a Discordon van (nem nálunk), a metaadatok a meglévő KV-ban (REDDIT_CACHE):
//   gallery:pend:<ref>   függő beküldés (30 nap után magától törlődik), vagy levett kép (st = "held", 90 nap)
//   gallery:ip:<ref>     a beküldő kulcsolt hálózati lenyomata (90 nap), csak az IP-tiltáshoz
//   ban:img:<hash>       aktív IP-tiltás (a tiltás hosszáig él)
//   unban:<ref>          unban-követés: állapot + moderátori megjegyzés (180 nap, döntés után 90)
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
import { ipBucket, keyedHash, readCapped } from './netutil.js';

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
const UB_RE = /^UB-[2-9A-HJKMNP-TV-Z]{8}$/;
const ACTIONS = ['approve', 'reject', 'remove', 'republish', 'delete', 'ban', 'lift', 'verdict'];
const BAN_DAYS = [7, 30, 90];
const HELD_TTL = 90 * 24 * 3600;   // a levett kép nyilvántartása
const IP_TTL = 90 * 24 * 3600;     // a beküldő kulcsolt hálózati lenyomata (csak a tiltás lehetőségéhez)
const UB_TTL = 180 * 24 * 3600;    // unban-követés: függő állapotban
const UB_DONE_TTL = 90 * 24 * 3600; // döntés után
const NOTE_MAX = 500;
const UB_STATUS = { pending: 'Folyamatban', info: 'Kiegészítést kérünk', accepted: 'Elfogadva', rejected: 'Elutasítva' };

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

// Az unban-kérelmek webhookja (ugyanaz a feloldás, mint a src/forms.js-ben: DISCORD_WEBHOOK_UNBAN, tartalékként DISCORD_WEBHOOK_URL)
const unbanWebhook = (env) => {
    for (const name of ['DISCORD_WEBHOOK_UNBAN', 'DISCORD_WEBHOOK_URL']) {
        const v = env[name];
        if (typeof v === 'string' && WEBHOOK_RE.test(v.trim())) return v.trim();
    }
    return '';
};
const imageWebhook = (env) => (typeof env.DISCORD_WEBHOOK_IMAGE === 'string' && WEBHOOK_RE.test(env.DISCORD_WEBHOOK_IMAGE.trim()) ? env.DISCORD_WEBHOOK_IMAGE.trim() : '');

const escapeHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function jsonReply(body, status = 200, headers = {}) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
}

// A moderátori oldal egyetlen, kis, beágyazott stílust kap (a /api/ általános CSP-je ezt felülírja, ezért itt külön, szigorú CSP van)
function page(title, bodyHtml, status = 200) {
    const html = `<!doctype html><html lang="hu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:560px;margin:3rem auto;padding:0 1rem;color:#3b2d4f;background:#fff7fb}h1{font-size:1.3rem}dl{background:#fff;border:1px solid #efd3e4;border-radius:12px;padding:1rem}dt{font-weight:700;margin-top:.6rem}dd{margin:0;overflow-wrap:anywhere}button{font:inherit;font-weight:700;padding:.6rem 1.2rem;border:0;border-radius:999px;background:#f5a9b8;color:#3b2d4f;cursor:pointer}button.danger{background:#e0566e;color:#fff}textarea,select{font:inherit;width:100%;box-sizing:border-box;padding:.4rem;border:1px solid #efd3e4;border-radius:8px;margin-top:.3rem}.small{font-size:.85rem;opacity:.8}.ok{color:#1c7a4a}.err{color:#b3261e}</style></head><body>${bodyHtml}</body></html>`;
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

export async function savePending(env, ref, rec, ipHashValue) {
    await env.REDDIT_CACHE.put(`gallery:pend:${ref}`, JSON.stringify(rec), { expirationTtl: PEND_TTL });
    // A beküldő hálózati címének kulcsolt lenyomata (nem visszafejthető): kizárólag a moderátori IP-tiltáshoz, 90 napig
    if (ipHashValue) await env.REDDIT_CACHE.put(`gallery:ip:${ref}`, JSON.stringify({ h: ipHashValue }), { expirationTtl: IP_TTL });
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
//
// Egy kép állapotai: függő (gallery:pend, st nélkül) -> kint (gallery:index) <-> levéve (gallery:pend, st = "held"). A levett kép a privát
// moderációs csatornán marad (legfeljebb 90 napig tartjuk nyilván), onnan újra kihelyezhető vagy véglegesen törölhető. A tiltás (IP) a beküldő
// hálózati címének kulcsolt lenyomatára szól, 7–90 napra, és a kép levételével jár.

const LABEL = {
    approve: 'Jóváhagyás',
    reject: 'Elutasítás (a kép törlése a Discordról)',
    remove: 'Levétel a galériáról (a kép a moderációs csatornán marad, később újra kihelyezhető)',
    republish: 'Újrakihelyezés a galérián',
    delete: 'Végleges törlés (a kép a Discordról is törlődik)',
    ban: 'IP-tiltás (a kép le is kerül a galériáról)',
    lift: 'IP-tiltás feloldása',
    verdict: 'Döntés rögzítése az unban-kérelemhez',
};
const DANGER = new Set(['reject', 'remove', 'delete', 'ban']);

const nowSec = () => Math.floor(Date.now() / 1000);

// A moderátori üzenet a kép állapotához illő linkeket kapja (a régi linkek az üzenet átírásával érvénytelenség nélkül is eltűnnek a nézetből)
export async function modContent(env, origin, state, ref, banned = false) {
    const L = (a) => modLink(env, origin, a, ref);
    if (state === 'pending') {
        const [ok, no, ban] = await Promise.all([L('approve'), L('reject'), L('ban')]);
        return `**Moderáció:** [✅ Jóváhagyás](${ok}) · [🗑️ Elutasítás](${no}) · [🚫 IP-tiltás](${ban})\nNézd meg a képet (spoiler), és csak akkor hagyd jóvá, ha SFW, nincs rajta meztelenség, szexuális tartalom vagy sérthető helyzetben lévő kiskorú.`;
    }
    if (state === 'published') {
        const [rm, ban] = await Promise.all([L('remove'), L('ban')]);
        return `✅ **Jóváhagyva**, kint van a galérián (legfeljebb 10 percen belül látszik). [↩️ Levétel](${rm}) · [🚫 IP-tiltás](${ban})`;
    }
    const [re, del, ban, lift] = await Promise.all([L('republish'), L('delete'), L('ban'), banned ? L('lift') : '']);
    return `⏸️ **Levéve a galériáról**${banned ? ' (a beküldő IP-je tiltva)' : ''}, nem látható. [♻️ Újrakihelyezés](${re}) · [🗑️ Törlés](${del}) · ${banned ? `[✅ Tiltás feloldása](${lift})` : `[🚫 IP-tiltás](${ban})`}`;
}

// A beküldő hálózatának kulcsolt lenyomata. IPv6-nál a /64-es előtagra képezzük (egy előfizető egy teljes /64-et kap, a cím szerinti tiltás kijátszható lenne).
export async function ipHash(env, request) {
    return keyedHash(env, 'mfsz-ban', ipBucket(request.headers.get('CF-Connecting-IP')));
}

// A moderátori linkek alapja: ha be van állítva a SITE_ORIGIN, mindig az; különben a kérés származási helye (a Cloudflare a zóna gazdagépét adja)
export function siteOrigin(env, url) {
    const v = typeof env.SITE_ORIGIN === 'string' ? env.SITE_ORIGIN.trim() : '';
    return /^https:\/\/[a-z0-9.-]+$/i.test(v) ? v : url.origin;
}

// A galéria nyilvános azonosítója: kulcsolt (nem a ref puszta lenyomata), így a titkos ref-et nem lehet belőle offline visszafejteni
const publicId = async (env, ref) => (modReady(env) ? (await keyedHash(env, 'mfsz-gal-id', ref)).slice(0, 12) : (await sha256Hex('mfsz-gal|' + ref)).slice(0, 12));

// Tiltott-e a beküldő (a képbeküldés előtt hívja a src/forms.js). Hiba esetén nem tiltunk (a KV hibája ne zárja ki a jó szándékú beküldőket).
export async function imageBanned(env, request) {
    if (!modReady(env)) return false;
    try {
        const rec = await env.REDDIT_CACHE.get(`ban:img:${await ipHash(env, request)}`, 'json');
        return !!(rec && rec.until > nowSec());
    } catch { return false; }
}

// Unban-kérelem követési rekordja: csak az állapot és a moderátor megjegyzése, semmilyen személyes adat
export async function saveUnban(env, ref, msg = {}) {
    const rec = { s: 'pending', ts: nowSec() };
    // A Discord-üzenet azonosítója (és fórumszál esetén a szálé), hogy a döntés a webhookon is látsszon (az üzenet átírható, a szálba naplózható)
    if (MID_RE.test(String(msg.mid))) rec.mid = String(msg.mid);
    if (rec.mid && MID_RE.test(String(msg.tid))) rec.tid = String(msg.tid);
    await env.REDDIT_CACHE.put(`unban:${ref}`, JSON.stringify(rec), { expirationTtl: UB_TTL });
}

// Az unban-kérelem Discord-üzenetének szövege: a jelenlegi állapot + a döntés rögzítésének aláírt linkje. Ugyanezt látja a kérelmező
// az oldalon, ezért a moderátori megjegyzés itt is csak szövegként (idézetblokkban) jelenik meg.
export async function unbanContent(env, origin, ref, rec = { s: 'pending' }) {
    const label = UB_STATUS[rec.s] || UB_STATUS.pending;
    const icon = { pending: '🕓', info: '❓', accepted: '✅', rejected: '⛔' }[rec.s] || '🕓';
    const when = rec.up ? ` · ${new Date(rec.up * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC` : '';
    const note = rec.note ? '\n' + rec.note.split('\n').map((l) => '> ' + l).join('\n') : '';
    const link = await modLink(env, origin, 'verdict', ref);
    return `${icon} **Állapot: ${label}**${when}${note}\n**Döntés rögzítése:** [📝 Állapot és megjegyzés a kérelmezőnek](${link})\nA kérelmező az azonosítóval (\`${ref}\`) a weboldalon ellenőrizheti.`;
}

const UB_COLOR = { pending: 0xa98be8, info: 0xf5c542, accepted: 0x4cc38a, rejected: 0xe0566e };
const UB_ICON = { pending: '🕓', info: '❓', accepted: '✅', rejected: '⛔' };

// Az unban-kártya (embed) átírása az állapothoz: szín, a címben az állapot, és „Állapot” / „Moderátor megjegyzése” mező. Csak ismert mezőket
// másolunk át (a Discord által hozzáadott csak olvasható mezők nélkül), így a PATCH nem ütközik; a kérelem szövege és a többi mező változatlan.
export function statusEmbed(old, rec) {
    const label = UB_STATUS[rec.s] || UB_STATUS.pending;
    const e = {};
    for (const k of ['description', 'timestamp']) if (typeof old[k] === 'string') e[k] = old[k];
    const base = String(old.title || '📜 Unban-kérelem').replace(/^(?:🕓|❓|✅|⛔) [^·]+ · /, '');
    e.title = `${UB_ICON[rec.s] || UB_ICON.pending} ${label} · ${base}`.slice(0, 256);
    e.color = UB_COLOR[rec.s] ?? UB_COLOR.pending;
    if (old.footer && typeof old.footer.text === 'string') e.footer = { text: old.footer.text };
    const when = rec.up ? ` (${new Date(rec.up * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC)` : '';
    const fields = (Array.isArray(old.fields) ? old.fields : [])
        .filter((f) => f && f.name !== 'Állapot' && f.name !== 'Moderátor megjegyzése')
        .map((f) => ({ name: String(f.name), value: String(f.value), ...(f.inline ? { inline: true } : {}) }));
    fields.unshift({ name: 'Állapot', value: label + when, inline: true });
    if (rec.note) fields.push({ name: 'Moderátor megjegyzése', value: rec.note.slice(0, 1000) });
    e.fields = fields.slice(0, 25);
    return e;
}

// A döntés megjelenítése a webhookon: az eredeti üzenet átírása (állapot egy pillantásra) + rövid naplóüzenet a szálba / csatornába (előzmény).
// Mindkettő „best effort”: ha a Discord nem elérhető, a döntés a KV-ban így is rögzítve van.
async function unbanAnnounce(env, origin, ref, rec) {
    const hook = unbanWebhook(env);
    if (!hook) return false;
    const q = rec.tid ? `?thread_id=${rec.tid}` : '';
    let ok = false;
    if (rec.mid) {
        try {
            const msgUrl = `${hook}/messages/${rec.mid}${q}`;
            const body = { content: await unbanContent(env, origin, ref, rec), allowed_mentions: { parse: [] } };
            // A kártya (embed) is frissül: szín, cím és „Állapot” mező. Ehhez előbb lekérjük a jelenlegit; ha ez nem megy, csak a szöveg íródik át.
            try {
                const cur = await fetch(msgUrl, { headers: { Accept: 'application/json' } });
                const old = cur.ok ? (await cur.json()).embeds : null;
                if (Array.isArray(old) && old[0]) body.embeds = [statusEmbed(old[0], rec)];
            } catch { /* marad a szöveges frissítés */ }
            const res = await fetch(msgUrl, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            ok = res.ok;
        } catch { /* nem baj */ }
    }
    try {
        const line = `📝 **${ref}**: ${UB_STATUS[rec.s]}${rec.note ? ' – ' + rec.note.replace(/\s+/g, ' ').slice(0, 300) : ''}`;
        const res = await fetch(hook + q, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'MFSZ döntésnapló', content: line, allowed_mentions: { parse: [] } }) });
        ok = ok || res.ok;
    } catch { /* nem baj */ }
    return ok;
}
export async function unbanStatus(env, ref) {
    if (!UB_RE.test(ref) || !env.REDDIT_CACHE) return null;
    const rec = await env.REDDIT_CACHE.get(`unban:${ref}`, 'json');
    if (!rec || !UB_STATUS[rec.s]) return null;
    return { status: rec.s, label: UB_STATUS[rec.s], note: typeof rec.note === 'string' ? rec.note : '', updated: rec.up || rec.ts || 0 };
}

async function readModForm(request, url) {
    // Azonos eredet: az Origin fejléc, vagy ha a böngésző nem küldi / „null” (ez a Referrer-Policy: no-referrer miatt előfordul űrlap-POST-nál),
    // akkor a böngésző által hamisíthatatlanul beállított Sec-Fetch-Site: same-origin. Az aláírt link egyébként is titok, ez a második védvonal.
    const origin = request.headers.get('Origin');
    let same = false;
    if (origin && origin !== 'null') {
        try { same = new URL(origin).host === url.host; } catch { /* érvénytelen */ }
    } else {
        same = request.headers.get('Sec-Fetch-Site') === 'same-origin';
    }
    if (!same) return { res: page('Tiltva', '<h1>A kérés nem erről az oldalról érkezett.</h1>', 403) };
    // Számlált olvasás: a chunked kérés sem tölthet be tetszőleges mennyiséget (az aláírás-ellenőrzés csak a törzs feldolgozása után jön)
    const bytes = await readCapped(request, 4096);
    if (!bytes) return { res: page('Hiba', '<h1>Túl hosszú kérés.</h1>', 413) };
    try { return { form: await new Response(bytes, { headers: { 'Content-Type': request.headers.get('Content-Type') || '' } }).formData() }; } catch { return { res: page('Hiba', '<h1>Érvénytelen kérés.</h1>', 400) }; }
}

const cleanNote = (v) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, NOTE_MAX);

async function handleMod(request, env, url, action) {
    if (!ACTIONS.includes(action)) return page('Nem található', '<h1>Nem található</h1>', 404);
    if (!modReady(env)) return page('Nincs beállítva', '<h1>A moderáció nincs beállítva</h1>', 503);

    const isPost = request.method === 'POST';
    if (!isPost && request.method !== 'GET' && request.method !== 'HEAD') return page('Nem engedélyezett', '<h1>Nem engedélyezett</h1>', 405);

    let ref, sig, form = null;
    if (isPost) {
        const r = await readModForm(request, url);
        if (r.res) return r.res;
        form = r.form;
        ref = String(form.get('ref') || '');
        sig = String(form.get('sig') || '');
    } else {
        ref = url.searchParams.get('ref') || '';
        sig = url.searchParams.get('sig') || '';
    }
    // Az aláírást a KV-olvasás ELŐTT ellenőrizzük: hamis kérésekre nem fogyasztunk tárhely-műveletet
    const refRe = action === 'verdict' ? UB_RE : REF_RE;
    if (!refRe.test(ref) || !/^[0-9a-f]{32}$/.test(sig) || !(await safeEqual(sig, await modSig(env, action, ref)))) {
        return page('Érvénytelen link', '<h1>Érvénytelen vagy módosított link</h1>', 403);
    }
    if (action === 'verdict') return handleVerdict(env, isPost, form, ref, sig, siteOrigin(env, url));
    if (action === 'lift') return handleLift(env, url, isPost, ref, sig);

    const index = await getIndex(env);
    const published = index.find((x) => x.ref === ref);
    const pending = published ? null : await getPending(env, ref);
    const rec = published || pending;
    const state = published ? 'published' : pending ? (pending.st === 'held' ? 'held' : 'pending') : null;

    if (!rec) console.error('gallery: nincs függő beküldés ehhez az azonosítóhoz (lejárt, feldolgozva, vagy a KV-mentés nem sikerült)');
    if (!rec) return page('Már feldolgozva', '<h1>Ez a beküldés már feldolgozva vagy lejárt</h1><p>Nincs további teendő. (Ha most küldték be, és mégsem találjuk, nézd meg a Worker naplóját: a függő beküldés KV-mentése nem sikerült.)</p>', 404);
    if (action === 'remove' && state !== 'published') return page('Nincs kint', '<h1>Ez a kép nincs kint a galérián</h1>', 409);
    if (action === 'approve' && state === 'published') return page('Már kint van', '<h1>Ez a kép már kint van a galérián</h1><p>Levételhez használd a Discord-üzenet „Levétel” linkjét.</p>', 409);
    if (action === 'approve' && state === 'held') return page('Le van véve', '<h1>Ez a kép le van véve a galériáról</h1><p>Visszatételhez használd a Discord-üzenet „Újrakihelyezés” linkjét.</p>', 409);
    if (action === 'reject' && state !== 'pending') return page('Már feldolgozva', '<h1>Ez a beküldés már nem függő</h1><p>Törléshez használd a Discord-üzenet „Törlés” vagy „Levétel” linkjét.</p>', 409);
    if (action === 'republish' && state !== 'held') return page('Nincs levéve', `<h1>${state === 'published' ? 'Ez a kép már kint van a galérián' : 'Ez a kép nincs levéve'}</h1>`, 409);

    if (!isPost) {
        const rows = [['Azonosító', ref], ['Állapot', { pending: 'jóváhagyásra vár', published: 'kint van a galérián', held: 'levéve (újra kihelyezhető)' }[state]], ['Kategória', CATEGORY_LABELS[rec.cat] || rec.cat], ['Becenév', rec.nick || '(névtelen)'], ['Leírás', rec.caption || '(nincs)'], ['Hivatkozás', rec.link || '(nincs)']];
        const dl = rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('');
        const extra = action === 'ban'
            ? `<p><label>Tiltás hossza <select name="days">${BAN_DAYS.map((d) => `<option value="${d}"${d === 30 ? ' selected' : ''}>${d} nap</option>`).join('')}</select></label></p><p class="small">A tiltás a beküldő hálózati címének titkosított lenyomatára szól: ebből a hálózatból nem lehet képet beküldeni. A kép is lekerül a galériáról.</p>`
            : '';
        return page(LABEL[action], `<h1>${escapeHtml(LABEL[action])}</h1><dl>${dl}</dl>
<form method="post" action="/api/mod/${action}"><input type="hidden" name="ref" value="${escapeHtml(ref)}"><input type="hidden" name="sig" value="${escapeHtml(sig)}">${extra}
<p><button type="submit" class="${DANGER.has(action) ? 'danger' : ''}">Megerősítem</button></p></form>
<p>Ellenőrizd a képet a Discord-üzenetben (a mellékletet spoiler takarja). Csak SFW kép kerülhet ki.</p>`);
    }

    const origin = siteOrigin(env, url);
    const patch = async (st, banned) => { await discordPatch(env, rec.mid, await modContent(env, origin, st, ref, banned)).catch(() => false); };

    if (action === 'approve' || action === 'republish') {
        if (!MID_RE.test(String(rec.mid))) return page('Hiba', '<h1>A beküldéshez nem tartozik Discord-üzenet</h1>', 409);
        const entry = { id: await publicId(env, ref), ref, mid: rec.mid, cat: rec.cat, nick: rec.nick || '', caption: rec.caption || '', link: rec.link || '', n: Math.min(3, Math.max(1, Number(rec.n) || 1)), ts: nowSec() };
        // Párhuzamos jóváhagyások felülírhatják egymás indexét (olvasás–módosítás–írás): ellenőrizzük, hogy a bejegyzés tényleg bent van-e, és ha nem, újraírjuk.
        // Csak ezután töröljük a függő rekordot, hogy egy elvesztett írás ne ejtsen el képet.
        let cur = [entry, ...index.filter((x) => x.ref !== ref)];
        for (let tries = 0; tries < 3; tries++) {
            await putIndex(env, cur);
            const check = await getIndex(env);
            if (check.some((x) => x.ref === ref)) break;
            cur = [entry, ...check.filter((x) => x.ref !== ref)];
        }
        await env.REDDIT_CACHE.delete(`gallery:pend:${ref}`);
        await patch('published');
        return page('Kész', `<h1 class="ok">${action === 'approve' ? 'Jóváhagyva' : 'Újra kihelyezve'} ✔</h1><p>A kép megjelenik a galérián (a gyorsítótár miatt legfeljebb 10 perc).</p>`);
    }

    // Levétel és tiltás: a kép lekerül a galériáról, de a moderációs csatornán marad (újrakihelyezhető)
    const hold = async (banned) => {
        const held = { st: 'held', mid: rec.mid, cat: rec.cat, nick: rec.nick || '', caption: rec.caption || '', link: rec.link || '', n: rec.n, ts: rec.ts };
        if (published) await putIndex(env, index.filter((x) => x.ref !== ref));
        await env.REDDIT_CACHE.put(`gallery:pend:${ref}`, JSON.stringify(held), { expirationTtl: HELD_TTL });
        await dropUrl(env, ref);
        await patch('held', banned);
    };

    if (action === 'remove') {
        await hold(false);
        return page('Kész', '<h1 class="ok">Levéve ✔</h1><p>A kép lekerült a galériáról (legfeljebb 10 perc a gyorsítótár miatt). A moderációs csatornán megmaradt: a Discord-üzenetben újra kihelyezheted, vagy véglegesen törölheted.</p>');
    }

    if (action === 'ban') {
        const ipRec = await env.REDDIT_CACHE.get(`gallery:ip:${ref}`, 'json');
        if (!ipRec || !/^[0-9a-f]{32}$/.test(String(ipRec.h))) return page('Nem lehetséges', '<h1>A beküldő lenyomata már nem áll rendelkezésre</h1><p>A hálózati lenyomatot 90 nap után törlöm, ezért ehhez a képhez már nem adható tiltás.</p>', 409);
        const d = Number(form.get('days'));
        const days = BAN_DAYS.includes(d) ? d : 30;
        const ttl = days * 86400;
        await env.REDDIT_CACHE.put(`ban:img:${ipRec.h}`, JSON.stringify({ ref, until: nowSec() + ttl, ts: nowSec() }), { expirationTtl: ttl });
        await env.REDDIT_CACHE.put(`gallery:ip:${ref}`, JSON.stringify({ h: ipRec.h, until: nowSec() + ttl }), { expirationTtl: ttl });
        await hold(true);
        const lift = await modLink(env, origin, 'lift', ref);
        return page('Kész', `<h1 class="ok">Tiltva ${days} napra ✔</h1><p>A kép lekerült a galériáról. Ha tévedtél: <a href="${escapeHtml(lift)}">a tiltás feloldása</a> (a Discord-üzenetben is ott a link).</p>`);
    }

    // reject / delete: a kép a Discordról is törlődik (a visszavonás joga és az adattakarékosság miatt)
    const gone = await discordDelete(env, rec.mid).catch(() => false);
    if (published) await putIndex(env, index.filter((x) => x.ref !== ref));
    await env.REDDIT_CACHE.delete(`gallery:pend:${ref}`);
    await dropUrl(env, ref);
    // A hálózati lenyomatot nem őrizzük tovább a szükségesnél: csak aktív tiltás esetén marad meg (annak lejártáig, a feloldhatóságért)
    try {
        const ipRec = await env.REDDIT_CACHE.get(`gallery:ip:${ref}`, 'json');
        if (ipRec && !(ipRec.until > nowSec())) await env.REDDIT_CACHE.delete(`gallery:ip:${ref}`);
    } catch { /* lejár magától */ }
    return page('Kész', `<h1 class="ok">${action === 'reject' ? 'Elutasítva' : 'Törölve'} ✔</h1><p>${gone ? 'A Discord-üzenet törölve.' : 'A Discord-üzenetet kézzel is töröld, ha még látszik.'}</p>`);
}

async function handleLift(env, url, isPost, ref, sig) {
    const ipRec = await env.REDDIT_CACHE.get(`gallery:ip:${ref}`, 'json');
    const h = ipRec && /^[0-9a-f]{32}$/.test(String(ipRec.h)) ? ipRec.h : '';
    const ban = h ? await env.REDDIT_CACHE.get(`ban:img:${h}`, 'json') : null;
    if (!ban || !(ban.until > nowSec())) return page('Nincs tiltás', '<h1>Ehhez a képhez nincs aktív tiltás</h1><p>Lejárt, már fel lett oldva, vagy nem is volt.</p>', 404);
    if (!isPost) {
        return page(LABEL.lift, `<h1>${escapeHtml(LABEL.lift)}</h1><dl><dt>Azonosító</dt><dd>${escapeHtml(ref)}</dd><dt>A tiltás lejár</dt><dd>${escapeHtml(new Date(ban.until * 1000).toISOString().slice(0, 16).replace('T', ' '))} UTC</dd></dl>
<form method="post" action="/api/mod/lift"><input type="hidden" name="ref" value="${escapeHtml(ref)}"><input type="hidden" name="sig" value="${escapeHtml(sig)}"><p><button type="submit">Megerősítem</button></p></form>`);
    }
    await env.REDDIT_CACHE.delete(`ban:img:${h}`);
    await env.REDDIT_CACHE.delete(`gallery:ip:${ref}`);
    // Ha a kép levéve van, az üzenetről eltűnik a „feloldás” link
    try {
        const held = await getPending(env, ref);
        if (held && held.st === 'held') await discordPatch(env, held.mid, await modContent(env, siteOrigin(env, url), 'held', ref, false));
    } catch { /* nem baj */ }
    return page('Kész', '<h1 class="ok">Tiltás feloldva ✔</h1><p>A beküldő újra küldhet képet.</p>');
}

async function handleVerdict(env, isPost, form, ref, sig, origin) {
    const rec = await env.REDDIT_CACHE.get(`unban:${ref}`, 'json');
    if (!rec || !UB_STATUS[rec.s]) return page('Nincs rekord', '<h1>Ehhez a kérelemhez nincs követési rekord</h1><p>Lejárt (6 hónap), vagy a mentése nem sikerült.</p>', 404);
    if (!isPost) {
        const opts = Object.entries(UB_STATUS).map(([k, v]) => `<option value="${k}"${k === rec.s ? ' selected' : ''}>${escapeHtml(v)}</option>`).join('');
        return page(LABEL.verdict, `<h1>${escapeHtml(LABEL.verdict)}</h1><dl><dt>Azonosító</dt><dd>${escapeHtml(ref)}</dd><dt>Jelenlegi állapot</dt><dd>${escapeHtml(UB_STATUS[rec.s])}</dd><dt>Jelenlegi megjegyzés</dt><dd>${escapeHtml(rec.note || '(nincs)')}</dd></dl>
<form method="post" action="/api/mod/verdict"><input type="hidden" name="ref" value="${escapeHtml(ref)}"><input type="hidden" name="sig" value="${escapeHtml(sig)}">
<p><label>Döntés <select name="s">${opts}</select></label></p>
<p><label>Megjegyzés a kérelmezőnek (nem kötelező, legfeljebb ${NOTE_MAX} karakter) <textarea name="note" rows="5" maxlength="${NOTE_MAX}">${escapeHtml(rec.note || '')}</textarea></label></p>
<p class="small">A kérelmező az azonosítóval, a weboldalon láthatja ezt. Ne írj bele személyes adatot (se a sajátodat, se másét).</p>
<p><button type="submit">Mentés</button></p></form>`);
    }
    const s = String(form.get('s') || '');
    if (!UB_STATUS[s]) return page('Hiba', '<h1>Ismeretlen döntés.</h1>', 400);
    const done = s === 'accepted' || s === 'rejected';
    const next = { s, note: cleanNote(form.get('note')), ts: rec.ts || nowSec(), up: nowSec() };
    if (rec.mid) next.mid = rec.mid;
    if (rec.tid) next.tid = rec.tid;
    await env.REDDIT_CACHE.put(`unban:${ref}`, JSON.stringify(next), { expirationTtl: done ? UB_DONE_TTL : UB_TTL });
    const posted = await unbanAnnounce(env, origin, ref, next);
    return page('Kész', `<h1 class="ok">Rögzítve ✔</h1><p>Állapot: <strong>${escapeHtml(UB_STATUS[s])}</strong>. A kérelmező az azonosítóval megnézheti.${posted ? ' A Discord-üzenet is frissült.' : ' (A Discord-üzenetet nem sikerült frissíteni.)'}${done ? ' A rekord 90 nap után magától törlődik.' : ''}</p>`);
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
        items.push({ id: await publicId(env, e.ref), urls, cat: e.cat, nick: e.nick || '', caption: e.caption || '', link: link.value ? { url: link.value, platform: link.platform } : null, ts: e.ts });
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
