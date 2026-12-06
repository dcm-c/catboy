// =========================================================
// SZOLGÁLTATÁS-MUNKÁS (service worker): az Életút játék offline futtatásához (docs/PWA.md)
//
// - Telepítéskor letölti a játékhoz kellő statikus fájlokat (PRECACHE) a böngésző gyorsítótárába. Csak nyilvános, statikus
//   fájlok kerülnek bele, személyes adat nem: a játékmentés a localStorage-ben él, ehhez a munkás hozzá sem nyúl.
// - Az /api/* kérésekhez és minden nem-GET kéréshez (űrlapok, statisztika) nem nyúl: azok mindig a hálózaton mennek.
// - Oldalak és kód (html, js, css): előbb a hálózat (így a frissítés azonnal megjelenik), ha nincs hálózat vagy lassú, a tárolt másolat.
// - Könyvtárak, képek, ikonok (/vendor, /imgs, /icons): a tárolt másolat azonnal, a háttérben frissítve.
// - Ha offline vagy és olyan oldalt kérsz, ami nincs eltárolva: az /offline oldal jelenik meg.
// Új kiadásnál elég a VERSION-t növelni: a régi gyorsítótár törlődik.
// =========================================================
const VERSION = 'v9';
const CACHE = 'mfsz-' + VERSION;
const NETWORK_TIMEOUT_MS = 4000;

const PRECACHE = [
    '/eletut', '/offline', '/dino.js',
    '/style.css', '/themes.css', '/season.css', '/eletut.css',
    '/uwu.js', '/theme.js', '/season.js', '/season-theme.js', '/analytics.js', '/script.js',
    '/eletut-data.js', '/eletut-events.js', '/eletut-engine.js', '/eletut-assets.js', '/eletut-drawn.js', '/eletut-char.js',
    '/eletut-art.js', '/eletut-stage.js', '/eletut-props.js', '/eletut-sets-home.js', '/eletut-sets-places.js',
    '/eletut-sets-outdoor.js', '/eletut-shots.js', '/eletut-card.js', '/eletut.js', '/eletut-pwa.js',
    '/navbar.html', '/footer.html',
    '/vendor/bootstrap/bootstrap.min.css', '/vendor/bootstrap/bootstrap.bundle.min.js',
    '/vendor/fa/fa.min.css', '/vendor/fa/fa-solid-900.woff', '/vendor/fa/fa-regular-400.woff', '/vendor/fa/fa-brands-400.woff',
    '/vendor/quicksand/quicksand.css', '/vendor/quicksand/quicksand-latin.woff',
    '/season/snow-ground.svg', '/season/snowcap.svg', '/season/icicles.svg', '/season/icicles-short.svg', '/season/garland.svg', '/season/fir.svg', '/season/flake.svg', '/season/wreath-back.svg', '/season/wreath-front.svg',
    '/icons/icon-192.png', '/icons/apple-touch-icon.png', '/manifest.webmanifest', '/favicon.ico',
];

const STATIC_DIRS = /^\/(vendor|imgs|icons|season)\//;

// Csak a sikeres, ugyanarról a származásról érkező, nem tiltott (no-store) válasz tárolható.
// Átirányított válasz oldalnavigációhoz nem adható vissza (a böngésző elutasítja), ezért oldalaknál nem tároljuk;
// részkéréseknél (pl. a navbar.html kérése a Cloudflare-nél /navbar-ra irányít át) viszont rendben van.
function storable(res, navigation) {
    return !!res && res.status === 200 && res.type === 'basic' && !(navigation && res.redirected) && !/no-store/i.test(res.headers.get('Cache-Control') || '');
}
const PAGES = ['/eletut', '/offline'];

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        // Mindent vagy semmit: ha egy fájl nem tölthető le, a telepítés elbukik, és a böngésző később újrapróbálja
        await Promise.all(PRECACHE.map(async (url) => {
            const res = await fetch(new Request(url, { cache: 'reload' }));
            if (!storable(res, PAGES.includes(url))) throw new Error('Nem tárolható: ' + url + ' (' + res.status + ')');
            await cache.put(url, res);
        }));
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        for (const k of await caches.keys()) if (k.startsWith('mfsz-') && k !== CACHE) await caches.delete(k);
        await self.clients.claim();
    })());
});

async function put(req, res) {
    if (!storable(res, req.mode === 'navigate')) return;
    try { await (await caches.open(CACHE)).put(req, res); } catch { /* tele a tároló: nem baj */ }
}

const fromCache = (req) => caches.match(req, { ignoreSearch: true });

// Előbb a hálózat; ha hiba vagy túl lassú, a tárolt másolat (ha van)
function networkFirst(event, req, fallback) {
    return new Promise((resolve) => {
        let done = false;
        const finish = (r) => { if (!done && r) { done = true; resolve(r); } };
        const timer = setTimeout(() => { fromCache(req).then(finish); }, NETWORK_TIMEOUT_MS);
        const job = fetch(req).then((res) => {
            clearTimeout(timer);
            const copy = res.clone();
            finish(res);
            return put(req, copy);
        }, async () => {
            clearTimeout(timer);
            finish((await fromCache(req)) || (fallback ? await fallback() : Response.error()));
        });
        event.waitUntil(job);
    });
}

// A tárolt másolat azonnal, a háttérben frissítve
async function staleWhileRevalidate(event, req) {
    const cached = await fromCache(req);
    const update = fetch(req).then((res) => put(req, res.clone()).then(() => res)).catch(() => null);
    event.waitUntil(update);
    return cached || (await update) || Response.error();
}

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET' || req.headers.has('range')) return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

    if (req.mode === 'navigate') {
        event.respondWith(networkFirst(event, req, () => caches.match('/offline')));
    } else if (STATIC_DIRS.test(url.pathname)) {
        event.respondWith(staleWhileRevalidate(event, req));
    } else {
        event.respondWith(networkFirst(event, req, null));
    }
});
