// =========================================================
// SZERVER OLDAL (Cloudflare Worker - src/index.js)
//
// A /api/reddit végpont a galéria Reddit-képeit szolgálja ki.
// A /api/reddit/featured a főoldal kézzel kiválasztott posztjait adja (public/data/featured_posts.json), a teljes lista helyett.
//
// Adatforrások (ebben a sorrendben egyesítve, azonos id esetén az előbbi nyer):
//   1. Devvit által betolt posztok (KV)  -> POST /api/reddit/ingest   (lásd: docs/DEVVIT.md)
//   2. Helyi archívum: public/data/reddit_backup.json
//
// Amíg a Devvit-app nem készült el, a végpont egyszerűen a backup JSON-t adja.
// Az NSFW / spoileres / eltávolított posztok MINDEN forrásnál kiszűrődnek, a
// kézi tiltólista (public/data/hidden_posts.json) pedig bármit elrejthet.
//
// Az /api/form/* végpontok (kapcsolat, unban-kérelem -> Discord-webhook, Turnstile-captcha): src/forms.js, docs/FORMS.md
//
// A Worker semmit nem kér le a Redditről: a Reddit 2026-ban a nyilvános lekéréseket
// blokkolja, ezért az adatot a Reddit saját platformján (Devvit) futó app küldi be.
// =========================================================

import { Stats, handleStats } from './stats.js';
import { handleForms } from './forms.js';
import { handleGallery } from './gallery.js';

const ARCHIVE_KEY = 'devvit_archive_v1';
const ARCHIVE_LIMIT = 300;            // legfeljebb ennyi Devvit-poszt marad a KV-ben
const MAX_BODY_BYTES = 256 * 1024;
const MAX_POSTS_PER_INGEST = 100;
const MAX_IMAGES_PER_POST = 20;
const IMAGE_HOSTS = new Set(['preview.redd.it', 'i.redd.it', 'external-preview.redd.it', 'i.redditmedia.com']);

// ---------------------------------------------------------
// Segédfüggvények
// ---------------------------------------------------------

// Egy menetben dekódolja az HTML-entitásokat (az &amp;lt; így helyesen &lt;, nem <).
function decodeEntities(str) {
    if (!str) return '';
    return String(str).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, ent) => {
        if (ent[0] === '#') {
            const isHex = ent[1] === 'x' || ent[1] === 'X';
            const code = isHex ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
            return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
        }
        switch (ent.toLowerCase()) {
            case 'amp': return '&';
            case 'lt': return '<';
            case 'gt': return '>';
            case 'quot': return '"';
            case 'apos': return "'";
            case 'nbsp': return ' ';
            default: return match;
        }
    });
}

// A backup (nyers Reddit-JSON) címei HTML-entitásokkal kódoltak (decode = true), a Devvit viszont
// sima szöveget küld, azt nem szabad még egyszer dekódolni.
function cleanTitle(title, decode = false) {
    return (decode ? decodeEntities(title) : String(title == null ? '' : title)).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) || 'Reddit Poszt';
}

// A Reddit-felhasználónév csak betű, szám, kötőjel és aláhúzás lehet: minden más (pl. HTML-töredék) "Ismeretlen" lesz.
function cleanAuthor(author, decode = false) {
    const name = (decode ? decodeEntities(author) : String(author == null ? '' : author)).replace(/^\/?u\//i, '').trim();
    return /^[A-Za-z0-9_-]{1,50}$/.test(name) ? name : 'Ismeretlen';
}

function normalizeId(raw) {
    const id = String(raw || '').replace(/^t3_/i, '').trim().toLowerCase();
    return /^[a-z0-9]{3,12}$/.test(id) ? id : '';
}

// Csak https-es, Reddit-képhosztos URL fogadható el.
function safeImageUrl(raw) {
    try {
        const url = new URL(decodeEntities(raw));
        return url.protocol === 'https:' && IMAGE_HOSTS.has(url.hostname) ? url.href : null;
    } catch {
        return null;
    }
}

function safeRedditUrl(raw, id) {
    try {
        const url = new URL(raw, 'https://www.reddit.com');
        if (url.protocol === 'https:' && /(^|\.)reddit\.com$/.test(url.hostname)) return url.href;
    } catch { /* az alapértelmezett link lesz */ }
    return `https://www.reddit.com/comments/${id}`;
}

function toImageList(images) {
    const list = [];
    for (const img of Array.isArray(images) ? images.slice(0, MAX_IMAGES_PER_POST) : []) {
        const thumb = safeImageUrl(typeof img === 'string' ? img : img && img.thumb);
        const full = safeImageUrl(typeof img === 'string' ? img : img && img.full);
        if (thumb || full) list.push({ thumb: thumb || full, full: full || thumb });
    }
    return list;
}

// ---------------------------------------------------------
// Backup (data/reddit_backup.json) feldolgozása
// ---------------------------------------------------------

// Minden jel, ami arra utal, hogy a posztot nem szabad a nyilvános galériában mutatni.
// Szándékosan szigorú: elég egyetlen jelzés (NSFW, spoiler, karantén, eltávolított, vagy
// NSFW-s keresztposzt, illetve a Reddit "nsfw" előnézeti változata / bélyegképe).
function isSensitiveListingPost(post) {
    if (post.removed_by_category || post.is_deleted || post.hidden) return true;
    if (post.over_18 || post.spoiler || post.quarantine || post.thumbnail === 'nsfw') return true;
    if (Array.isArray(post.crosspost_parent_list) && post.crosspost_parent_list.some((p) => p && p.over_18)) return true;
    const images = post.preview && Array.isArray(post.preview.images) ? post.preview.images : [];
    return images.some((img) => img && img.variants && img.variants.nsfw);
}

// A nyers Reddit-listázás ("kind": "Listing") alakítása egységes posztokká.
// Visszaadja a megjeleníthető posztokat és a TILTOTT (NSFW, spoileres, eltávolított) id-ket.
function parseListing(raw) {
    const posts = [];
    const hiddenIds = [];

    let children = [];
    if (raw && raw.kind === 'Listing' && raw.data && Array.isArray(raw.data.children)) {
        children = raw.data.children.map((child) => child.data);
    } else if (Array.isArray(raw)) {
        children = raw;
    }

    for (const post of children) {
        if (!post || typeof post !== 'object') continue;
        const id = normalizeId(post.id || post.name);
        if (!id) continue;

        if (isSensitiveListingPost(post)) {
            hiddenIds.push(id);
            continue;
        }

        const images = [];
        if (post.is_gallery && post.media_metadata) {
            for (const item of (post.gallery_data && post.gallery_data.items) || []) {
                const media = post.media_metadata[item.media_id];
                if (media && media.status === 'valid' && media.s && media.s.u) {
                    const full = media.s.u;
                    let thumb = full;
                    if (Array.isArray(media.p) && media.p.length) {
                        const mid = media.p[Math.min(3, media.p.length - 1)];
                        if (mid && mid.u) thumb = mid.u; // kb. 640 px
                    }
                    images.push({ thumb, full });
                }
            }
        } else if (post.preview && post.preview.images && post.preview.images.length) {
            const img = post.preview.images[0];
            const full = img.source && img.source.url;
            let thumb = full;
            if (Array.isArray(img.resolutions) && img.resolutions.length) {
                const mid = img.resolutions[Math.min(3, img.resolutions.length - 1)];
                if (mid && mid.url) thumb = mid.url;
            }
            if (full) images.push({ thumb, full });
        } else if (post.url && /\.(jpe?g|png|gif)$/i.test(post.url)) {
            images.push({ thumb: post.url, full: post.url });
        }

        const clean = toImageList(images);
        if (clean.length === 0) continue;
        posts.push({
            id,
            title: cleanTitle(post.title, true),
            author: cleanAuthor(post.author, true),
            url: safeRedditUrl(post.permalink || post.url, id),
            created: Math.floor(post.created_utc || 0),
            images: clean,
        });
    }
    return { posts, hiddenIds };
}

async function loadAssetJson(env, path) {
    try {
        const res = await env.ASSETS.fetch(new Request(`http://localhost${path}`));
        if (res.ok) return await res.json();
        console.error(`❌ [Asset hiba] ${path}: HTTP ${res.status}`);
    } catch (e) {
        // a hiba szövege is kell a naplóba (a puszta Error-objektum a Workers-naplóban csak a hívási láncot mutatja)
        console.error(`❌ [Asset hiba] ${path}: ${e && e.name}: ${e && e.message}`);
    }
    return null;
}

async function loadBlocklist(env) {
    const list = await loadAssetJson(env, '/data/hidden_posts.json');
    return new Set(Array.isArray(list) ? list.map(normalizeId).filter(Boolean) : []);
}

// ---------------------------------------------------------
// Devvit-archívum (KV)
// ---------------------------------------------------------

async function readArchive(env) {
    const empty = { v: 1, updatedAt: 0, posts: [], hidden: [] };
    if (!env.REDDIT_CACHE) return empty;
    try {
        const archive = await env.REDDIT_CACHE.get(ARCHIVE_KEY, 'json');
        if (archive && Array.isArray(archive.posts)) return { ...empty, ...archive };
    } catch (e) {
        console.error('❌ [KV olvasási hiba]', e);
    }
    return empty;
}

// Egy beérkező poszt ellenőrzése. Visszatérés: {post} (megjeleníthető) vagy {hide: id} (rejtendő).
function validateIncoming(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = normalizeId(raw.id || raw.name);
    if (!id) return null;

    // Fail-closed: a posztnak KIFEJEZETTEN "over_18: false"-t (vagy "nsfw: false"-t) kell hoznia.
    // Ha a jelölés hiányzik, nem tudhatjuk, hogy biztonságos-e, ezért nem fogadjuk el.
    const nsfw = raw.over_18 !== undefined ? raw.over_18 : raw.nsfw;
    if ((nsfw !== undefined && nsfw !== null && nsfw !== false) || raw.spoiler || raw.removed || raw.deleted) {
        return { hide: id };
    }
    if (nsfw !== false) return null;

    const images = toImageList(raw.images);
    if (images.length === 0) return null;

    const created = Number(raw.created ?? raw.created_utc) || 0;
    return {
        post: {
            id,
            title: cleanTitle(raw.title),
            author: cleanAuthor(raw.author),
            url: safeRedditUrl(raw.permalink || raw.url, id),
            // Devvit ms-ban is küldhet időt: az 1e11 feletti érték ezredmásodperc.
            created: Math.floor(created > 1e11 ? created / 1000 : created),
            images,
        },
    };
}

// ---------------------------------------------------------
// Kiszolgálás
// ---------------------------------------------------------

function json(body, status = 200, headers = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...headers },
    });
}

// A backup és a Devvit-archívum egyesítve, a tiltottak nélkül, legfrissebb elöl.
async function loadMergedPosts(env) {
    const [backupRaw, blocked, archive] = await Promise.all([
        loadAssetJson(env, '/data/reddit_backup.json'),
        loadBlocklist(env),
        readArchive(env),
    ]);
    const backup = parseListing(backupRaw);

    // Az NSFW-jelölést kapott posztok mindenhonnan kiesnek, akkor is, ha a backupban még nem jelölt.
    const hidden = new Set([...blocked, ...backup.hiddenIds, ...archive.hidden]);
    const merged = new Map();
    for (const post of backup.posts) merged.set(post.id, post);
    for (const post of archive.posts) merged.set(post.id, post); // a Devvit friss adata felülír

    const posts = [...merged.values()]
        .filter((post) => !hidden.has(post.id) && post.images.length > 0)
        .sort((a, b) => b.created - a.created);
    return { posts, archivePosts: archive.posts.length };
}

// A nyilvános listák a Cloudflare gyorsítótárából (Cache API) szolgálódnak ki, így a kérések nagy része nem olvas KV-t és nem kér le statikus fájlokat
// (ingyenes keret: napi 100 000 KV-olvasás). A válasz Cache-Control fejléce adja a lejáratot.
async function cachedGet(request, produce) {
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    if (!cache || request.method !== 'GET') return produce();
    const key = new Request(new URL(request.url).origin + new URL(request.url).pathname, { method: 'GET' });
    try { const hit = await cache.match(key); if (hit) return hit; } catch { /* nem baj */ }
    const res = await produce();
    if (res.status === 200) { try { await cache.put(key, res.clone()); } catch { /* nem baj */ } }
    return res;
}

async function handleGet(env) {
    const { posts, archivePosts } = await loadMergedPosts(env);
    return json(posts, 200, {
        'Cache-Control': 'public, max-age=120, stale-while-revalidate=300',
        'X-Reddit-Source': archivePosts ? 'devvit+backup' : 'backup',
    });
}

// ---------------------------------------------------------
// Főoldali kiemelés: GET /api/reddit/featured
// ---------------------------------------------------------
// A public/data/featured_posts.json mondja meg, mely posztok kiemeltek. Formátuma:
//   { "show": 1, "ids": ["1xwvejr", "https://www.reddit.com/r/MagyarFemboyCommunity/comments/1xcoksb/…"] }
// (vagy egyszerűen egy id-lista). Az "ids" elemei poszt-azonosítók vagy teljes Reddit-linkek lehetnek;
// a "show" azt adja meg, hány (véletlenszerűen választott) posztot mutasson a főoldal. A végpont csak a
// kiválasztottakat adja vissza, a képekből is csak az elsőt (a többi darabszáma az imageCount mezőben van),
// így a főoldalnak nem kell a teljes listát letöltenie. A kiválasztott posztokra is érvényes a tiltólista és
// az NSFW-szűrés. Ha nincs (érvényes) kiemelés, a legfrissebb képes poszt a tartalék.
const FEATURED_MAX_IDS = 100;
const FEATURED_MAX_SHOW = 6;

function extractPostId(entry) {
    const text = String(entry == null ? '' : entry).trim();
    const m = text.match(/\/comments\/([a-z0-9]{3,12})/i);
    return normalizeId(m ? m[1] : text);
}

function parseFeaturedConfig(raw) {
    const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.ids) ? raw.ids : []);
    const ids = [...new Set(list.map(extractPostId).filter(Boolean))].slice(0, FEATURED_MAX_IDS);
    const wanted = raw && !Array.isArray(raw) ? Math.round(Number(raw.show)) : 1;
    const show = Number.isFinite(wanted) ? Math.min(FEATURED_MAX_SHOW, Math.max(1, wanted)) : 1;
    return { ids, show };
}

async function handleFeatured(env) {
    const [config, { posts }] = await Promise.all([loadAssetJson(env, '/data/featured_posts.json'), loadMergedPosts(env)]);
    const { ids, show } = parseFeaturedConfig(config);
    const byId = new Map(posts.map((post) => [post.id, post]));
    let picked = ids.map((id) => byId.get(id)).filter(Boolean);
    const curated = picked.length > 0;
    if (!curated) picked = posts.slice(0, 1);
    const slim = picked.map((post) => ({
        id: post.id,
        title: post.title,
        author: post.author,
        url: post.url,
        created: post.created,
        imageCount: post.images.length,
        images: post.images.slice(0, 1),
    }));
    return json({ show, curated, posts: slim }, 200, {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
    });
}

async function sha256(text) {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

// Időzítés-biztos titokösszehasonlítás (mindkét oldalt lehashelve, így azonos hosszú).
async function secretsMatch(provided, expected) {
    const [a, b] = await Promise.all([sha256(provided), sha256(expected)]);
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
}

// POST /api/reddit/ingest  (Devvit -> Worker)
// Fejléc: Authorization: Bearer <DEVVIT_SECRET>
// Törzs:  { "posts": [ {id, title, author, permalink, created, over_18, images:[{thumb, full}]} ],
//           "remove": ["abc123", ...] }
async function handleIngest(request, env) {
    if (!env.DEVVIT_SECRET || !env.REDDIT_CACHE) {
        return json({ ok: false, error: 'A Devvit-fogadás nincs beállítva (DEVVIT_SECRET / REDDIT_CACHE hiányzik).' }, 503);
    }

    const auth = request.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token || !(await secretsMatch(token, env.DEVVIT_SECRET))) {
        return json({ ok: false, error: 'Jogosulatlan.' }, 401);
    }

    const declared = Number(request.headers.get('Content-Length'));
    if (declared > MAX_BODY_BYTES) return json({ ok: false, error: 'Túl nagy kérés.' }, 413);
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json({ ok: false, error: 'Túl nagy kérés.' }, 413);

    let body;
    try {
        body = JSON.parse(text);
    } catch {
        return json({ ok: false, error: 'Érvénytelen JSON.' }, 400);
    }
    const incoming = Array.isArray(body && body.posts) ? body.posts : [];
    const removals = Array.isArray(body && body.remove) ? body.remove : [];
    if (incoming.length > MAX_POSTS_PER_INGEST) return json({ ok: false, error: `Legfeljebb ${MAX_POSTS_PER_INGEST} poszt küldhető egyszerre.` }, 413);

    const archive = await readArchive(env);
    const map = new Map(archive.posts.map((post) => [post.id, post]));
    const hidden = new Set(archive.hidden);
    const result = { upserted: 0, hidden: 0, removed: 0, rejected: 0 };

    for (const raw of incoming) {
        const checked = validateIncoming(raw);
        if (!checked) { result.rejected++; continue; }
        if (checked.hide) {
            hidden.add(checked.hide);
            map.delete(checked.hide);
            result.hidden++;
        } else {
            hidden.delete(checked.post.id); // ha a jelölést levették, újra megjelenhet
            map.set(checked.post.id, checked.post);
            result.upserted++;
        }
    }
    for (const raw of removals) {
        const id = normalizeId(raw);
        if (!id) { result.rejected++; continue; }
        hidden.add(id); // a törölt poszt a backupból sem jöhet vissza
        map.delete(id);
        result.removed++;
    }

    const next = {
        v: 1,
        updatedAt: Date.now(),
        hidden: [...hidden].slice(-2000),
        posts: [...map.values()].sort((a, b) => b.created - a.created).slice(0, ARCHIVE_LIMIT),
    };
    await env.REDDIT_CACHE.put(ARCHIVE_KEY, JSON.stringify(next));
    return json({ ok: true, ...result, total: next.posts.length });
}

// Az /api/* válaszokra szigorú védőfejlécek kerülnek (a statikus fájlokéit a public/_headers adja):
// nem értelmezhetők oldalként (nosniff, üres CSP), nem keretezhetők, a hivatkozó nem szivárog.
function hardenApi(response) {
    const headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");   // a moderátori oldal saját, szigorú CSP-t ad
    headers.set('X-Frame-Options', 'DENY');
    headers.set('X-Robots-Tag', 'noindex');   // a JSON-végpontok a keresőnek elérhetők (a galéria ezekből tölt), de nem oldalak: ne kerüljenek az indexbe
    if (!headers.has('Referrer-Policy')) headers.set('Referrer-Policy', 'no-referrer');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
    async fetch(request, env) {
        const response = await route(request, env);
        return new URL(request.url).pathname.startsWith('/api/') ? hardenApi(response) : response;
    },
};

async function route(request, env) {
        const url = new URL(request.url);

        if (url.pathname === '/api/reddit') {
            if (request.method !== 'GET' && request.method !== 'HEAD') {
                return json({ error: 'Csak GET engedélyezett.' }, 405, { Allow: 'GET, HEAD' });
            }
            return cachedGet(request, () => handleGet(env));
        }
        if (url.pathname === '/api/reddit/featured') {
            if (request.method !== 'GET' && request.method !== 'HEAD') {
                return json({ error: 'Csak GET engedélyezett.' }, 405, { Allow: 'GET, HEAD' });
            }
            return cachedGet(request, () => handleFeatured(env));
        }
        if (url.pathname === '/api/reddit/ingest') {
            if (request.method !== 'POST') return json({ error: 'Csak POST engedélyezett.' }, 405, { Allow: 'POST' });
            return handleIngest(request, env);
        }

        try {
            const gallery = await handleGallery(request, env, url);   // közösségi galéria: nyilvános lista és moderátori jóváhagyás (src/gallery.js)
            if (gallery) return gallery;
            const forms = await handleForms(request, env, url);   // kapcsolat, unban-kérelem, képbeküldés -> Discord (src/forms.js)
            if (forms) return forms;
        } catch (e) {
            console.error('forms hiba', e && e.stack ? e.stack : e);
            return json({ ok: false, code: 'server', error: 'Váratlan hiba történt, próbáld újra később.' }, 500);
        }

        try {
            const stats = await handleStats(request, env, url);
            if (stats) return stats;
        } catch (e) {
            // A statisztika hibája (pl. a Durable Object nem érhető el) ne dobjon el nyers hálózati hibát: a kliens értelmes választ kap
            console.error('stats hiba', e && e.stack ? e.stack : e);
            if (url.pathname.startsWith('/api/')) {
                return json({ error: 'A statisztika háttere most nem érhető el.' }, 503);   // a részlet csak a naplóba kerül, a válaszba nem
            }
        }

        return env.ASSETS.fetch(request);
}

// A Durable Object osztályt a Worker belépési pontjából kell exportálni (lásd wrangler.jsonc: durable_objects, migrations)
export { Stats };
