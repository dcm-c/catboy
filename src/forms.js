// =========================================================
// ŰRLAPOK (Cloudflare Worker - src/forms.js)
//
// Saját űrlapfogadó a Formspree helyett: a kapcsolatfelvételi üzenet és az unban-kérelem Discord-webhookra érkezik.
//
//   GET  /api/form/config   -> { turnstileSiteKey, ready: { contact, unban } }   (a kliens ebből tudja, mit jelenítsen meg)
//   POST /api/form/contact  -> kapcsolatfelvétel
//   POST /api/form/unban    -> unban-kérelem (követési azonosítót kap)
//   POST /api/form/unban-status -> a kérelem állapota és a moderátor megjegyzése az azonosító alapján (captcha védi)
//
// Védelem: Cloudflare Turnstile captcha (szerveroldali ellenőrzés), honeypot mező, minimális kitöltési idő, IP-nkénti
// sebességkorlát (KV), azonos eredetű kérés, méretkorlát, szigorú mezőellenőrzés. A Discord-üzenetben a @említések
// semlegesítve vannak, az IP-cím nem kerül a Discordra, a webhook-URL nem jelenik meg semmilyen válaszban vagy naplóban.
//
// Titkok és beállítások (lásd: docs/FORMS.md):
//   DISCORD_WEBHOOK_CONTACT, DISCORD_WEBHOOK_UNBAN   (wrangler secret put ...)  – vagy közös: DISCORD_WEBHOOK_URL
//   TURNSTILE_SECRET                                  (wrangler secret put TURNSTILE_SECRET)
//   TURNSTILE_SITEKEY                                 (nyilvános, a wrangler.jsonc "vars" részében)
//
// Új űrlaptípus (pl. képbeküldés) felvétele: egy új bejegyzés a KINDS táblába (mezők + Discord-megjelenítés).
// A body-olvasó már a multipart/form-data-t is érti, a fájlok a `files` listába kerülnek.
// =========================================================

import { inspectImage } from './image.js';
import { screenText, normalizeLink, aiScreen } from './moderation.js';
import { modReady, modContent, unbanContent, siteOrigin, savePending, saveUnban, unbanStatus, imageBanned, ipHash, CATEGORY_LABELS } from './gallery.js';
import { ipBucket, keyedHash, readCapped } from './netutil.js';

const MAX_BODY_BYTES = 24 * 1024;
const IMAGE_MAX_FILE = 4 * 1024 * 1024;          // egy kép legfeljebb 4 MB
const IMAGE_MAX_FILES = 3;                       // egy galériaposzt legfeljebb 3 képből állhat
const IMAGE_MAX_TOTAL = 8 * 1024 * 1024;         // a képek együtt legfeljebb 8 MB (a Discord-üzenet feltöltési korlátja miatt, és a CPU-idő miatt is)
const IMAGE_MAX_BODY = IMAGE_MAX_TOTAL + 64 * 1024; // + a szöveges mezők és a multipart keret
const MIN_FILL_MS = 1500;                 // ennél gyorsabban kitöltött űrlap bot
const RATE_LIMIT = { max: 3, windowSec: 900 };
const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const WEBHOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[\w-]+$/;
// Szándékosan szűk karakterkészlet: nincs benne Discord-markdown vagy hivatkozás-képző karakter ([ ] ( ) < > ` * ~ |), így a mező nem hordozhat megtévesztő linket
const EMAIL_RE = /^[A-Za-z0-9._%+'=-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

// ---------------------------------------------------------
// Mezőellenőrző segédek
// ---------------------------------------------------------

const clean = (v, { multiline = false } = {}) => {
    let s = String(v == null ? '' : v).replace(/\r\n?/g, '\n');
    s = s.replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ');
    // Irányvezérlő és láthatatlan karakterek (pl. U+202E): a moderátorok félrevezetésére (megfordított szöveg) használhatók
    s = s.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '');
    if (multiline) s = s.replace(/\n{3,}/g, '\n\n');
    else s = s.replace(/\s+/g, ' ');
    return s.trim();
};

// text: hossz-korlátos szöveg; a hibát magyarul adja vissza
const text = (label, min, max, opts = {}) => (raw) => {
    const v = clean(raw, opts);
    if (v.length < min) return { error: min <= 1 ? `A(z) ${label} kitöltése kötelező.` : `A(z) ${label} legalább ${min} karakter legyen.` };
    if (v.length > max) return { error: `A(z) ${label} legfeljebb ${max} karakter lehet.` };
    return { value: v };
};
const email = (raw) => {
    const v = clean(raw);
    return v.length <= 120 && EMAIL_RE.test(v) ? { value: v } : { error: 'Érvénytelen e-mail-cím.' };
};
const oneOf = (label, list) => (raw) => {
    const v = clean(raw).toLowerCase();
    return list.includes(v) ? { value: v } : { error: `Válassz egy érvényes lehetőséget (${label}).` };
};
const checked = (label) => (raw) => (raw === true || raw === 'true' || raw === 'on' || raw === '1' ? { value: true } : { error: `${label} elfogadása kötelező.` });

// A megjelenített szövegben a @említések (everyone, here, <@id>) ne pingeljenek senkit
const defang = (s) => String(s).replace(/@/g, '@​');
// A Discord-markdown elleni védelem a moderátori csatornán: a felhasználó szövegében ne lehessen kattintható, megtévesztő "[szöveg](https://…)"
// hivatkozást vagy <autolinket>, idézetet, kódblokkot kialakítani. A visszaper-jel is escape-elődik (különben a "\[" feloldaná a védelmet).
// Az embed-mezőkben használjuk; a szál nevében a nyers szöveg marad (ott nincs markdown).
const mdSafe = (s) => defang(s).replace(/[\\\[\]<>`*_~|]/g, '\\$&').replace(/^(\s*)([#>-])/gm, '$1\\$2');
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// ---------------------------------------------------------
// Űrlaptípusok
// ---------------------------------------------------------

const KINDS = {
    contact: {
        webhookEnv: ['DISCORD_WEBHOOK_CONTACT', 'DISCORD_WEBHOOK_URL'],
        fields: {
            name: text('becenév', 2, 40),
            email,
            message: text('üzenet', 10, 2000, { multiline: true }),
        },
        success: 'Megkaptuk az üzenetedet, köszönjük! Ha választ várnál, a megadott e-mail-címen jelentkezünk.',
        embed: (f) => ({
            title: '💌 Új üzenet a weboldalról',
            color: 0xf5a9b8,
            description: mdSafe(clip(f.message, 3900)),
            fields: [
                { name: 'Becenév', value: mdSafe(clip(f.name, 100)), inline: true },
                { name: 'E-mail', value: '`' + clip(f.email, 130) + '`', inline: true },   // validált, markdown-mentes cím, kódként: másolható
            ],
        }),
    },
    unban: {
        webhookEnv: ['DISCORD_WEBHOOK_UNBAN', 'DISCORD_WEBHOOK_URL'],
        fields: {
            platform: oneOf('platform', ['discord', 'reddit']),
            username: text('felhasználónév', 2, 60),
            short_reason: text('kitiltás oka', 3, 300),
            appeal_essay: text('kifejtés', 20, 3000, { multiline: true }),
            pledge1: checked('A szabályzat elolvasásának'),
            pledge2: checked('A végleges tiltás'),
        },
        success: 'A kérelmedet elküldtük a moderátoroknak. Türelmedet kérjük, a döntésről a Discordon vagy a Redditen értesítünk.',
        track: 'UB',   // követési azonosítót kap (véletlen, a kérelmező adatából nem képezhető vissza)
        threadName: (f, ref) => `${ref} · ${f.platform === 'reddit' ? 'Reddit' : 'Discord'} · ${f.username}`,
        embed: (f) => ({
            title: '📜 Új unban-kérelem',
            color: 0xe0566e,
            description: mdSafe(clip(f.appeal_essay, 3900)),
            fields: [
                { name: 'Platform', value: f.platform === 'reddit' ? 'Reddit' : 'Discord', inline: true },
                { name: 'Felhasználónév', value: mdSafe(clip(f.username, 100)), inline: true },
                { name: 'A kitiltás oka', value: mdSafe(clip(f.short_reason, 1000)) },
            ],
        }),
    },
};

// Képbeküldés: alapból KI van kapcsolva (IMAGE_SUBMISSIONS = "on" kell hozzá), külön, privát moderációs csatornára megy
// (DISCORD_WEBHOOK_IMAGE; szándékosan nincs közös tartalék-webhook). A fájl a Workerben ellenőrzésre és metaadat-tisztításra kerül,
// a szövegek és a hivatkozás tartalmi szűrőn mennek át (src/moderation.js), és semmi nem kerül ki az oldalra moderátori jóváhagyás nélkül
// (src/gallery.js). Bekapcsoláshoz kell még: MOD_SECRET (>= 24 karakter) és a KV (REDDIT_CACHE).
const optText = (label, max) => (raw) => {
    const v = clean(raw);
    return v.length > max ? { error: `A(z) ${label} legfeljebb ${max} karakter lehet.` } : { value: v };
};
const IMAGE_CATEGORIES = Object.keys(CATEGORY_LABELS);
const link = (raw) => {
    const r = normalizeLink(raw);
    return r.error ? { error: r.error } : { value: r.value };
};
KINDS.image = {
    webhookEnv: ['DISCORD_WEBHOOK_IMAGE'],
    enabledVar: 'IMAGE_SUBMISSIONS',
    extraReady: modReady,
    track: 'KP',
    maxBody: IMAGE_MAX_BODY,
    rate: { max: 2, windowSec: 1800 },
    fields: {
        nick: optText('becenév', 30),
        caption: optText('leírás', 140),
        category: oneOf('kategória', IMAGE_CATEGORIES),
        link,
        sfw: checked('Az SFW-nyilatkozat'),
        rights: checked('A jogosultsági nyilatkozat'),
        consent: checked('A közzétételi hozzájárulás'),
    },
    success: 'Megkaptuk a képedet! A moderátorok átnézik, és ha rendben van, kikerül a galériára. Ha vissza szeretnéd vonni, hivatkozz az azonosítóra.',
    embed: (f, extra) => ({
        title: '🖼️ Új képbeküldés (a kép spoiler mögött van)',
        color: 0xa98be8,
        description: f.caption ? mdSafe(clip(f.caption, 300)) : '(nincs leírás)',
        fields: [
            { name: 'Kategória', value: CATEGORY_LABELS[f.category] || f.category, inline: true },
            { name: 'Becenév', value: f.nick ? mdSafe(clip(f.nick, 100)) : '(névtelen)', inline: true },
            { name: 'Hivatkozás', value: f.link ? '<' + f.link + '>' : '(nincs)' },
            { name: extra.items.length > 1 ? `Fájlok (${extra.items.length} kép)` : 'Fájl', value: extra.items.map((x) => `${x.type.toUpperCase()} · ${x.width}×${x.height} · ${Math.ceil(x.size / 1024)} KB`).join('\n'), inline: true },
            { name: 'Automatikus előszűrés', value: extra.ai === 'safe' ? '🤖 a képi előszűrő nem jelzett problémát' : extra.ai === 'unsafe' ? '🚩 a képi előszűrő jelzett' : 'a képi előszűrő nem fut (a moderátor dönt)', inline: true },
            { name: 'Nyilatkozatok', value: '✔ SFW (nincs meztelenség, szexuális tartalom, kiskorú sérthető helyzetben) · ✔ saját alkotás / engedéllyel, a képen látható mindenki beleegyezett · ✔ galériában való közzététel' },
        ],
    }),
};

// ---------------------------------------------------------
// Válaszok
// ---------------------------------------------------------

function reply(body, status = 200, headers = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
    });
}
const fail = (code, error, status, extra = {}, headers = {}) => reply({ ok: false, code, error, ...extra }, status, headers);

// ---------------------------------------------------------
// Beállítások
// ---------------------------------------------------------

function webhookFor(env, kind) {
    for (const name of KINDS[kind].webhookEnv) {
        const v = env[name];
        if (typeof v === 'string' && WEBHOOK_RE.test(v.trim())) return v.trim();
    }
    return '';
}
const captchaReady = (env) => !!(env.TURNSTILE_SECRET && env.TURNSTILE_SITEKEY);
const kindEnabled = (env, kind) => !KINDS[kind].enabledVar || env[KINDS[kind].enabledVar] === 'on';
const isReady = (env, kind) => kindEnabled(env, kind) && captchaReady(env) && !!webhookFor(env, kind) && (!KINDS[kind].extraReady || KINDS[kind].extraReady(env));

// ---------------------------------------------------------
// Body-olvasás (JSON, urlencoded, multipart)
// ---------------------------------------------------------

async function readBody(request, maxBytes = MAX_BODY_BYTES) {
    const type = (request.headers.get('Content-Type') || '').toLowerCase();
    const isJson = type.includes('application/json');
    const isForm = type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data');
    if (!isJson && !isForm) return { bad: true };
    // A törzset számlálva olvassuk, és a korlátnál megállunk: a Content-Length nélküli (chunked) kérés sem tölthet be tetszőleges mennyiséget a memóriába
    const bytes = await readCapped(request, maxBytes);
    if (!bytes) return { tooLarge: true };
    let fields = {};
    const files = [];
    if (isJson) {
        let data;
        try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { return { bad: true }; }
        if (!data || typeof data !== 'object' || Array.isArray(data)) return { bad: true };
        fields = data;
    } else {
        let form;
        try { form = await new Response(bytes, { headers: { 'Content-Type': request.headers.get('Content-Type') } }).formData(); } catch { return { bad: true }; }
        for (const [k, v] of form.entries()) {
            if (typeof v === 'string') fields[k] = v;
            else files.push({ field: k, file: v });
        }
    }
    return { fields, files };
}

// ---------------------------------------------------------
// Védelmek
// ---------------------------------------------------------

// IP-nkénti korlát (KV, a kulcsban csak az IP lenyomata): { ok, retryAfter }
async function rateCheck(env, request, kind) {
    if (!env.REDDIT_CACHE) return { ok: true };
    const key = `rl:form:${kind}:${await keyedHash(env, 'mfsz-form', ipBucket(request.headers.get('CF-Connecting-IP')))}`;
    try {
        const cur = await env.REDDIT_CACHE.get(key, 'json');
        const now = Math.floor(Date.now() / 1000);
        const lim = KINDS[kind].rate || RATE_LIMIT;
        if (cur && cur.n >= lim.max && cur.exp > now) return { ok: false, retryAfter: cur.exp - now, key, cur };
        return { ok: true, key, kind, cur: cur && cur.exp > now ? cur : null };
    } catch (e) {
        console.error('forms: a sebességkorlát olvasása nem sikerült');
        return { ok: true };
    }
}
async function rateCount(env, rc) {
    if (!rc || !rc.key) return;
    const now = Math.floor(Date.now() / 1000);
    const next = rc.cur ? { n: rc.cur.n + 1, exp: rc.cur.exp } : { n: 1, exp: now + (KINDS[rc.kind].rate || RATE_LIMIT).windowSec };
    try { await env.REDDIT_CACHE.put(rc.key, JSON.stringify(next), { expirationTtl: Math.max(60, next.exp - now) }); } catch { /* a korlát hibája ne akadályozza a küldést */ }
}

// Szűrő-találatok (NSFW / gyermekvédelmi) utáni letiltás: IP-lenyomatonként 24 óra alatt 2 pont után a képbeküldés 24 órára zárolva.
// Gyermekvédelmi találat 2 pont (azonnali zárolás), NSFW 1 pont. A tartalmat nem tároljuk, csak a pontszámot (KV, 24 órás lejárattal).
const STRIKE = { limit: 2, ttl: 24 * 3600 };
async function strikeKey(env, request) {
    return `strike:img:${await keyedHash(env, 'mfsz-strike', ipBucket(request.headers.get('CF-Connecting-IP')))}`;
}
async function strikeBlocked(env, request) {
    if (!env.REDDIT_CACHE) return false;
    try {
        const cur = await env.REDDIT_CACHE.get(await strikeKey(env, request), 'json');
        return !!(cur && cur.n >= STRIKE.limit);
    } catch { return false; }
}
async function strikeAdd(env, request, weight) {
    if (!env.REDDIT_CACHE) return;
    try {
        const key = await strikeKey(env, request);
        const cur = await env.REDDIT_CACHE.get(key, 'json');
        await env.REDDIT_CACHE.put(key, JSON.stringify({ n: (cur ? cur.n : 0) + weight }), { expirationTtl: STRIKE.ttl });
    } catch { /* nem baj */ }
}

// Turnstile: szerveroldali ellenőrzés. Hálózati hiba esetén NEM engedünk át (zárt hibakezelés).
async function verifyCaptcha(env, request, token, kind, hostname) {
    if (typeof token !== 'string' || token.length < 10 || token.length > 4096) return { ok: false, reason: 'missing' };
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) body.set('remoteip', ip);
    let res;
    try {
        res = await fetch(TURNSTILE_URL, { method: 'POST', body });
    } catch {
        return { ok: false, reason: 'unreachable' };
    }
    if (!res.ok) return { ok: false, reason: 'unreachable' };
    let data = null;
    try { data = await res.json(); } catch { /* üres */ }
    if (!data || data.success !== true) return { ok: false, reason: 'rejected' };
    // A token ehhez az oldalhoz és ehhez az űrlaphoz készült-e (a nyilvános site key más oldalon is megjeleníthető, a token pedig
    // egyik űrlapról a másikra átvihető lenne).
    // Szigorú: a mezők hiánya is hiba (a Cloudflare valódi kulccsal mindig megadja őket; a hiányuk azt jelentené, hogy bármely oldal / űrlap tokenje jó lenne). A Cloudflare tesztkulcsai ezeket nem adják vissza, ezért azokkal az éles ellenőrzés elbukik: fejlesztéshez a tesztkulcsot lecserélő, valódi (localhost-ra is engedélyezett) kulcs kell.
    if (data.hostname !== hostname) return { ok: false, reason: 'rejected' };
    if (data.action !== kind) return { ok: false, reason: 'rejected' };
    return { ok: true };
}

// ---------------------------------------------------------
// Követési azonosító
// ---------------------------------------------------------

// Véletlen, 8 karakteres azonosító (Crockford-féle ábécé: nincs benne 0/O/1/I/L), pl. „UB-7K3M9QXD”.
// Szándékosan semmilyen kérelmezői adatból nem származtatjuk (se IP, se név, se időbélyeg), és a Worker nem tárolja:
// kizárólag a Discord-üzenetben és a kérelmezőnek visszaadott válaszban szerepel.
const REF_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
function makeRef(prefix) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    let out = '';
    for (const b of bytes) out += REF_ALPHABET[b % REF_ALPHABET.length];
    return `${prefix}-${out}`;
}

// ---------------------------------------------------------
// Discord
// ---------------------------------------------------------

async function sendToDiscord(env, webhook, kind, f, readAt, ref, image, content, wait) {
    const def = KINDS[kind];
    const embed = def.embed(f, image);
    const foot = 'femboy.hu űrlap · adatkezelési tájékoztató elolvasva: ' + readAt.slice(0, 16).replace('T', ' ') + ' UTC';
    embed.footer = { text: ref ? `Azonosító: ${ref} · ${foot}` : foot };
    embed.timestamp = new Date().toISOString();
    if (ref) embed.fields = [...(embed.fields || []), { name: 'Azonosító', value: '`' + ref + '`', inline: true }];
    const payload = { username: 'MFSZ űrlap', allowed_mentions: { parse: [] }, embeds: [embed] };
    if (content) payload.content = content;
    const post = (extra) => {
        if (image) {
            // Képes üzenet: multipart, a kép a megtisztított bájtokból áll, a fájlnév véletlen (az eredeti név nem kerül tovább)
            const fd = new FormData();
            fd.append('payload_json', JSON.stringify({ ...payload, ...extra, attachments: image.items.map((x, i) => ({ id: i, filename: x.filename })) }));
            image.items.forEach((x, i) => fd.append(`files[${i}]`, new Blob([x.bytes], { type: x.mime }), x.filename));
            return fetch(webhook + '?wait=true', { method: 'POST', body: fd });   // wait=true: visszakapjuk az üzenet azonosítóját (a galériához kell)
        }
        return fetch(wait ? webhook + '?wait=true' : webhook, {   // wait=true: az unban-üzenet azonosítója kell a döntés kiírásához
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...payload, ...extra }),
        });
    };
    // Fórumcsatorna esetén minden kérelem külön szálat kap (UNBAN_THREADS=on). Hibás beállításnál (a csatorna nem fórum)
    // a Discord 400-zal válaszol: ilyenkor szál nélkül újrapróbáljuk, hogy a kérelem el ne vesszen.
    if (ref && def.threadName && env.UNBAN_THREADS === 'on' && kind === 'unban') {
        const name = defang(clip(def.threadName(f, ref), 100));
        const res = await post({ thread_name: name });
        if (res.status !== 400) return { res, threaded: true };
        console.error('forms: a webhook nem fórumcsatornára mutat, szál nélkül küldjük');
    }
    return { res: await post({}), threaded: false };
}

// ---------------------------------------------------------
// Belépési pont: Response vagy null (ha nem űrlap-útvonal)
// ---------------------------------------------------------

export async function handleForms(request, env, url) {
    const m = /^\/api\/form\/([a-z-]+)\/?$/.exec(url.pathname);
    if (!m) return null;
    const kind = m[1];

    if (kind === 'config') {
        if (request.method !== 'GET' && request.method !== 'HEAD') return fail('method', 'Csak GET engedélyezett.', 405, {}, { Allow: 'GET, HEAD' });
        return reply({ turnstileSiteKey: captchaReady(env) ? String(env.TURNSTILE_SITEKEY) : null, ready: { contact: isReady(env, 'contact'), unban: isReady(env, 'unban'), unbanStatus: statusReady(env), image: isReady(env, 'image') }, imageMaxBytes: IMAGE_MAX_FILE, imageMaxFiles: IMAGE_MAX_FILES, imageMaxTotal: IMAGE_MAX_TOTAL });
    }
    if (kind !== 'unban-status' && !Object.prototype.hasOwnProperty.call(KINDS, kind)) return fail('unknown', 'Ismeretlen űrlap.', 404);
    if (request.method !== 'POST') return fail('method', 'Csak POST engedélyezett.', 405, {}, { Allow: 'POST' });

    // Azonos eredet (a hamisított, más oldalról indított kéréseket eldobjuk)
    const origin = request.headers.get('Origin');
    if (origin) {
        let same = false;
        try { same = new URL(origin).host === url.host; } catch { /* érvénytelen */ }
        if (!same) return fail('origin', 'A kérés nem erről az oldalról érkezett.', 403);
    }

    if (kind === 'unban-status') return handleUnbanStatus(request, env, url);

    if (!kindEnabled(env, kind)) return fail('disabled', 'Ez a funkció jelenleg ki van kapcsolva.', 404);
    if (!isReady(env, kind)) return fail('not_configured', 'Az űrlap még nincs beállítva, kérjük, próbáld később, vagy írj a Discordon.', 503);

    if (kind === 'image' && (await strikeBlocked(env, request) || await imageBanned(env, request))) {
        return fail('blocked', 'Ebből a hálózatból most nem fogadunk képbeküldést. Próbáld újra később, vagy keress minket a Discordon.', 429);
    }

    const body = await readBody(request, KINDS[kind].maxBody || MAX_BODY_BYTES);
    if (body.tooLarge) return fail('too_large', 'Túl hosszú kérés.', 413);
    if (body.bad) return fail('bad_body', 'Érvénytelen kérés.', 400);
    const raw = body.fields;

    // Bot-jelek: kitöltött csalimező, vagy emberileg lehetetlenül gyors kitöltés. Nem jelezzük, mi buktatta le.
    const fill = Number(raw.fill_ms);
    if (clean(raw.website) !== '' || (Number.isFinite(fill) && fill < MIN_FILL_MS)) return fail('rejected', 'A kérést nem tudtuk elfogadni. Ha nem vagy robot, várj egy pillanatot, és próbáld újra.', 400);

    // Mezők
    const values = {};
    const errors = {};
    for (const [name, check] of Object.entries(KINDS[kind].fields)) {
        const r = check(raw[name]);
        if (r.error) errors[name] = r.error; else values[name] = r.value;
    }
    const readAtMs = Date.parse(raw.privacy_read);
    if (!Number.isFinite(readAtMs) || readAtMs > Date.now() + 5 * 60 * 1000 || readAtMs < Date.now() - 30 * 24 * 3600 * 1000) {
        errors.privacy_read = 'Előbb olvasd el az adatkezelési tájékoztatót.';
    }
    if (Object.keys(errors).length) return fail('validation', 'Néhány mező javításra szorul.', 422, { fields: errors });

    // Képek: 1–3 fájl; itt csak az olcsó (méret, darabszám) ellenőrzés fut. A tartalmi szűrők, a képfeldolgozás és az AI a captcha UTÁN jönnek:
    // hitelesítetlen kérés ne okozhasson KV-írást, CPU-igényes képbejárást vagy Workers AI-hívást (ingyenes keret!)
    let uploads = [];
    if (kind === 'image') {
        const bad = (msg) => fail('validation', msg, 422, { fields: { image: msg } });
        uploads = body.files.filter((x) => x.field === 'image');
        if (uploads.length < 1 || uploads.length > IMAGE_MAX_FILES || body.files.length !== uploads.length) return bad(`Válassz ki 1–${IMAGE_MAX_FILES} képet.`);
        if (uploads.some((u) => !(u.file.size > 0) || u.file.size > IMAGE_MAX_FILE)) return bad('Egy kép legfeljebb 4 MB lehet.');
        if (uploads.reduce((n, u) => n + u.file.size, 0) > IMAGE_MAX_TOTAL) return bad('A képek együtt legfeljebb 8 MB-ot tehetnek ki.');
    }

    // Sebességkorlát, majd captcha (a captcha-token egyszer használható, ezért a korlát előbb jön)
    const rc = await rateCheck(env, request, kind);
    if (!rc.ok) return fail('rate_limited', 'Túl sok küldés rövid idő alatt, próbáld újra később.', 429, { retryAfter: rc.retryAfter }, { 'Retry-After': String(rc.retryAfter) });

    const cap = await verifyCaptcha(env, request, raw.captcha, kind, url.hostname);
    if (!cap.ok) {
        if (cap.reason === 'unreachable') return fail('captcha_unavailable', 'A captcha-ellenőrzés most nem érhető el, próbáld újra egy perc múlva.', 503);
        return fail('captcha', 'A captcha ellenőrzése nem sikerült, oldd meg újra.', 403);
    }

    let image = null;
    if (kind === 'image') {
        // Tartalmi szűrő (NSFW / gyermekvédelmi). Nem áruljuk el, melyik kifejezés akadt fenn; a tartalmat nem tároljuk és nem továbbítjuk.
        const hit = screenText([values.nick, values.caption, values.link]);
        if (!hit.ok) {
            await strikeAdd(env, request, hit.severity === 'child' ? STRIKE.limit : 1);
            const msg = 'Ez a szöveg vagy hivatkozás nem felel meg a tartalmi szabályoknak. Csak SFW tartalmat fogadunk el.';
            return fail('content_rules', msg, 422, { fields: { caption: msg } });
        }
        // Képek: tartalom alapján ellenőrizve, metaadatoktól megtisztítva
        const bad = (msg) => fail('validation', msg, 422, { fields: { image: msg } });
        image = { items: [], ai: 'safe' };
        for (const u of uploads) {
            const info = inspectImage(new Uint8Array(await u.file.arrayBuffer()));
            if (!info.ok) return bad(info.error);
            const rnd = [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join('');
            // A SPOILER_ előtag miatt a Discord a mellékletet elhomályosítva mutatja: a moderátor csak szándékosan nyitja meg
            image.items.push({ bytes: info.bytes, mime: info.mime, type: info.type, width: info.width, height: info.height, size: info.bytes.length, filename: `SPOILER_kep-${rnd}.${info.ext}` });
            const ai = await aiScreen(env, info.bytes);
            if (ai === 'unsafe') {
                await strikeAdd(env, request, STRIKE.limit);
                return fail('content_rules', 'A kép nem felel meg a tartalmi szabályoknak. Csak SFW tartalmat fogadunk el.', 422, { fields: { image: 'A kép nem felel meg a tartalmi szabályoknak.' } });
            }
            if (ai === 'skipped') image.ai = 'skipped';   // ha bármelyik kép előszűrése kimaradt, az egész beküldésnél jelezzük
        }
        if (image.ai === 'safe' && env.IMAGE_AI_SCREEN !== 'on') image.ai = 'skipped';
    }

    const ref = KINDS[kind].track ? makeRef(KINDS[kind].track) : '';
    // A moderátori gombok (aláírt linkek) az üzenet szövegében vannak; a végrehajtás megerősítő oldalon, POST-tal történik (src/gallery.js)
    let content = '';
    if (kind === 'image') {
        content = await modContent(env, siteOrigin(env, url), 'pending', ref);
    } else if (kind === 'unban' && modReady(env)) {
        // A döntés rögzítése (állapot + megjegyzés) aláírt linken át; a kérelmező az azonosítóval nézheti meg
        content = await unbanContent(env, siteOrigin(env, url), ref);
    }
    let res, threaded = false;
    try {
        ({ res, threaded } = await sendToDiscord(env, webhookFor(env, kind), kind, values, new Date(readAtMs).toISOString(), ref, image, content, kind === 'unban' && modReady(env)));
    } catch {
        console.error('forms: a Discord nem érhető el');
        return fail('upstream', 'Most nem sikerült továbbítani, próbáld újra később.', 502);
    }
    if (!res.ok) {
        console.error('forms: a Discord-webhook hibakódot adott: ' + res.status);   // az URL-t soha nem naplózzuk
        return fail('upstream', 'Most nem sikerült továbbítani, próbáld újra később.', 502);
    }

    if (kind === 'image') {
        // A beküldés adatai (a közzétételhez hozzájárult szövegek) 30 napra a KV-ba kerülnek, a jóváhagyásig; a kép a Discordon marad
        try {
            const msg = await res.json();
            if (msg && /^\d{5,25}$/.test(String(msg.id))) {
                await savePending(env, ref, { mid: String(msg.id), cat: values.category, nick: values.nick, caption: values.caption, link: values.link, n: image.items.length, ts: Math.floor(Date.now() / 1000) }, await ipHash(env, request));
            } else console.error('forms: a Discord nem adott üzenetazonosítót');
        } catch { console.error('forms: a függő beküldés mentése nem sikerült'); }
    }

    if (kind === 'unban' && modReady(env)) {
        try {
            let msg = null;
            try { msg = await res.json(); } catch { /* nincs üzenetazonosító: a döntés a webhookon nem frissül, de a követés működik */ }
            // Szál esetén a Discord az üzenet channel_id-jaként a szál azonosítóját adja: ez kell a későbbi szerkesztéshez
            await saveUnban(env, ref, { mid: msg && msg.id, tid: threaded && msg ? msg.channel_id : '' });
        } catch { console.error('forms: az unban-követési rekord mentése nem sikerült'); }
    }

    await rateCount(env, rc);
    return reply(ref ? { ok: true, message: KINDS[kind].success, ref } : { ok: true, message: KINDS[kind].success });
}

// Az unban-kérelem állapotának lekérdezése az azonosítóval. Nyilvános végpont, ezért captcha védi (a KV-t nem terheli sebességkorláttal), az
// azonosító 30^8 lehetőségből véletlen, és a válasz csak az állapotot és a moderátor megjegyzését adja (személyes adat nincs benne).
const statusReady = (env) => captchaReady(env) && modReady(env);
const UB_REF_BODY = /^[2-9A-HJKMNP-TV-Z]{8}$/;
async function handleUnbanStatus(request, env, url) {
    if (!statusReady(env)) return fail('not_configured', 'A követés most nem érhető el.', 503);
    const body = await readBody(request, 2048);
    if (body.tooLarge) return fail('too_large', 'Túl hosszú kérés.', 413);
    if (body.bad) return fail('bad_body', 'Érvénytelen kérés.', 400);
    let ref = clean(body.fields.ref).toUpperCase().replace(/[\s-]/g, '');
    if (ref.startsWith('UB')) ref = ref.slice(2);
    const msg = 'Az azonosító 8 karakter, például UB-7K3M9QXD.';
    if (!UB_REF_BODY.test(ref)) return fail('validation', msg, 422, { fields: { ref: msg } });
    const cap = await verifyCaptcha(env, request, body.fields.captcha, 'unban-status', url.hostname);
    if (!cap.ok) {
        if (cap.reason === 'unreachable') return fail('captcha_unavailable', 'A captcha-ellenőrzés most nem érhető el, próbáld újra egy perc múlva.', 503);
        return fail('captcha', 'A captcha ellenőrzése nem sikerült, oldd meg újra.', 403);
    }
    let st = null;
    try { st = await unbanStatus(env, 'UB-' + ref); } catch { return fail('upstream', 'Most nem sikerült lekérdezni, próbáld újra később.', 502); }
    if (!st) return fail('not_found', 'Ehhez az azonosítóhoz nem találunk kérelmet. Ellenőrizd az azonosítót; a követés csak a követés bevezetése utáni kérelmekhez van, és a rekordok idővel törlődnek.', 404);
    return reply({ ok: true, ref: 'UB-' + ref, status: st.status, label: st.label, note: st.note, updated: st.updated });
}

// A statisztika-végpontok (src/stats.js) ugyanezt az ellenőrzést használják a teszt-beküldésnél és a közösségi összesítő megtekintésénél
export { verifyCaptcha, captchaReady };

export const _internals = { screenText, normalizeLink, inspectImage, makeRef, clean, defang, KINDS, WEBHOOK_RE, RATE_LIMIT, MIN_FILL_MS };
