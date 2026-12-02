// =========================================================
// ŰRLAPOK (Cloudflare Worker - src/forms.js)
//
// Saját űrlapfogadó a Formspree helyett: a kapcsolatfelvételi üzenet és az unban-kérelem Discord-webhookra érkezik.
//
//   GET  /api/form/config   -> { turnstileSiteKey, ready: { contact, unban } }   (a kliens ebből tudja, mit jelenítsen meg)
//   POST /api/form/contact  -> kapcsolatfelvétel
//   POST /api/form/unban    -> unban-kérelem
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

const MAX_BODY_BYTES = 24 * 1024;
const MIN_FILL_MS = 1500;                 // ennél gyorsabban kitöltött űrlap bot
const RATE_LIMIT = { max: 3, windowSec: 900 };
const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const WEBHOOK_RE = /^https:\/\/(?:(?:ptb|canary)\.)?(?:discord|discordapp)\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[\w-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ---------------------------------------------------------
// Mezőellenőrző segédek
// ---------------------------------------------------------

const clean = (v, { multiline = false } = {}) => {
    let s = String(v == null ? '' : v).replace(/\r\n?/g, '\n');
    s = s.replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ');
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
            description: defang(clip(f.message, 3900)),
            fields: [
                { name: 'Becenév', value: defang(clip(f.name, 100)), inline: true },
                { name: 'E-mail', value: clip(f.email, 130), inline: true },   // validált cím: a másolhatóság miatt nem módosítjuk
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
        track: true,   // követési azonosítót kap (véletlen, a kérelmező adatából nem képezhető vissza)
        threadName: (f, ref) => `${ref} · ${f.platform === 'reddit' ? 'Reddit' : 'Discord'} · ${f.username}`,
        embed: (f) => ({
            title: '📜 Új unban-kérelem',
            color: 0xe0566e,
            description: defang(clip(f.appeal_essay, 3900)),
            fields: [
                { name: 'Platform', value: f.platform === 'reddit' ? 'Reddit' : 'Discord', inline: true },
                { name: 'Felhasználónév', value: defang(clip(f.username, 100)), inline: true },
                { name: 'A kitiltás oka', value: defang(clip(f.short_reason, 1000)) },
            ],
        }),
    },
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
const isReady = (env, kind) => captchaReady(env) && !!webhookFor(env, kind);

// ---------------------------------------------------------
// Body-olvasás (JSON, urlencoded, multipart)
// ---------------------------------------------------------

async function readBody(request) {
    const declared = Number(request.headers.get('Content-Length'));
    if (declared > MAX_BODY_BYTES) return { tooLarge: true };
    const type = (request.headers.get('Content-Type') || '').toLowerCase();
    let fields = {};
    const files = [];
    if (type.includes('application/json')) {
        const raw = await request.text();
        if (raw.length > MAX_BODY_BYTES) return { tooLarge: true };
        let data;
        try { data = JSON.parse(raw); } catch { return { bad: true }; }
        if (!data || typeof data !== 'object' || Array.isArray(data)) return { bad: true };
        fields = data;
    } else if (type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')) {
        let form;
        try { form = await request.formData(); } catch { return { bad: true }; }
        for (const [k, v] of form.entries()) {
            if (typeof v === 'string') fields[k] = v;
            else files.push({ field: k, file: v });
        }
    } else {
        return { bad: true };
    }
    return { fields, files };
}

// ---------------------------------------------------------
// Védelmek
// ---------------------------------------------------------

async function sha256Hex(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// IP-nkénti korlát (KV, a kulcsban csak az IP lenyomata): { ok, retryAfter }
async function rateCheck(env, request, kind) {
    if (!env.REDDIT_CACHE) return { ok: true };
    const ip = request.headers.get('CF-Connecting-IP') || 'ismeretlen';
    const key = `rl:form:${kind}:${(await sha256Hex('mfsz-form|' + ip)).slice(0, 24)}`;
    try {
        const cur = await env.REDDIT_CACHE.get(key, 'json');
        const now = Math.floor(Date.now() / 1000);
        if (cur && cur.n >= RATE_LIMIT.max && cur.exp > now) return { ok: false, retryAfter: cur.exp - now, key, cur };
        return { ok: true, key, cur: cur && cur.exp > now ? cur : null };
    } catch (e) {
        console.error('forms: a sebességkorlát olvasása nem sikerült');
        return { ok: true };
    }
}
async function rateCount(env, rc) {
    if (!rc || !rc.key) return;
    const now = Math.floor(Date.now() / 1000);
    const next = rc.cur ? { n: rc.cur.n + 1, exp: rc.cur.exp } : { n: 1, exp: now + RATE_LIMIT.windowSec };
    try { await env.REDDIT_CACHE.put(rc.key, JSON.stringify(next), { expirationTtl: Math.max(60, next.exp - now) }); } catch { /* a korlát hibája ne akadályozza a küldést */ }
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
    // egyik űrlapról a másikra átvihető lenne). Ha a Cloudflare nem ad ilyen mezőt (pl. a tesztkulcsok), nem kötünk bele.
    if (data.hostname && data.hostname !== hostname) return { ok: false, reason: 'rejected' };
    if (data.action && data.action !== kind) return { ok: false, reason: 'rejected' };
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

async function sendToDiscord(env, webhook, kind, f, readAt, ref) {
    const def = KINDS[kind];
    const embed = def.embed(f);
    const foot = 'femboy.hu űrlap · adatkezelési tájékoztató elolvasva: ' + readAt.slice(0, 16).replace('T', ' ') + ' UTC';
    embed.footer = { text: ref ? `Azonosító: ${ref} · ${foot}` : foot };
    embed.timestamp = new Date().toISOString();
    if (ref) embed.fields = [...(embed.fields || []), { name: 'Azonosító', value: '`' + ref + '`', inline: true }];
    const payload = { username: 'MFSZ űrlap', allowed_mentions: { parse: [] }, embeds: [embed] };
    const post = (extra) => fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, ...extra }),
    });
    // Fórumcsatorna esetén minden kérelem külön szálat kap (UNBAN_THREADS=on). Hibás beállításnál (a csatorna nem fórum)
    // a Discord 400-zal válaszol: ilyenkor szál nélkül újrapróbáljuk, hogy a kérelem el ne vesszen.
    if (ref && def.threadName && env.UNBAN_THREADS === 'on' && kind === 'unban') {
        const name = defang(clip(def.threadName(f, ref), 100));
        const res = await post({ thread_name: name });
        if (res.status !== 400) return res;
        console.error('forms: a webhook nem fórumcsatornára mutat, szál nélkül küldjük');
    }
    return post({});
}

// ---------------------------------------------------------
// Belépési pont: Response vagy null (ha nem űrlap-útvonal)
// ---------------------------------------------------------

export async function handleForms(request, env, url) {
    const m = /^\/api\/form\/([a-z]+)\/?$/.exec(url.pathname);
    if (!m) return null;
    const kind = m[1];

    if (kind === 'config') {
        if (request.method !== 'GET' && request.method !== 'HEAD') return fail('method', 'Csak GET engedélyezett.', 405, {}, { Allow: 'GET, HEAD' });
        return reply({ turnstileSiteKey: captchaReady(env) ? String(env.TURNSTILE_SITEKEY) : null, ready: { contact: isReady(env, 'contact'), unban: isReady(env, 'unban') } });
    }
    if (!Object.prototype.hasOwnProperty.call(KINDS, kind)) return fail('unknown', 'Ismeretlen űrlap.', 404);
    if (request.method !== 'POST') return fail('method', 'Csak POST engedélyezett.', 405, {}, { Allow: 'POST' });

    // Azonos eredet (a hamisított, más oldalról indított kéréseket eldobjuk)
    const origin = request.headers.get('Origin');
    if (origin) {
        let same = false;
        try { same = new URL(origin).host === url.host; } catch { /* érvénytelen */ }
        if (!same) return fail('origin', 'A kérés nem erről az oldalról érkezett.', 403);
    }

    if (!isReady(env, kind)) return fail('not_configured', 'Az űrlap még nincs beállítva, kérjük, próbáld később, vagy írj a Discordon.', 503);

    const body = await readBody(request);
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

    // Sebességkorlát, majd captcha (a captcha-token egyszer használható, ezért a korlát előbb jön)
    const rc = await rateCheck(env, request, kind);
    if (!rc.ok) return fail('rate_limited', 'Túl sok küldés rövid idő alatt, próbáld újra később.', 429, { retryAfter: rc.retryAfter }, { 'Retry-After': String(rc.retryAfter) });

    const cap = await verifyCaptcha(env, request, raw.captcha, kind, url.hostname);
    if (!cap.ok) {
        if (cap.reason === 'unreachable') return fail('captcha_unavailable', 'A captcha-ellenőrzés most nem érhető el, próbáld újra egy perc múlva.', 503);
        return fail('captcha', 'A captcha ellenőrzése nem sikerült, oldd meg újra.', 403);
    }

    const ref = KINDS[kind].track ? makeRef('UB') : '';
    let res;
    try {
        res = await sendToDiscord(env, webhookFor(env, kind), kind, values, new Date(readAtMs).toISOString(), ref);
    } catch {
        console.error('forms: a Discord nem érhető el');
        return fail('upstream', 'Most nem sikerült továbbítani, próbáld újra később.', 502);
    }
    if (!res.ok) {
        console.error('forms: a Discord-webhook hibakódot adott: ' + res.status);   // az URL-t soha nem naplózzuk
        return fail('upstream', 'Most nem sikerült továbbítani, próbáld újra később.', 502);
    }

    await rateCount(env, rc);
    return reply(ref ? { ok: true, message: KINDS[kind].success, ref } : { ok: true, message: KINDS[kind].success });
}

export const _internals = { makeRef, clean, defang, KINDS, WEBHOOK_RE, RATE_LIMIT, MIN_FILL_MS };
