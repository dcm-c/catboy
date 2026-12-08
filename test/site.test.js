// Az oldal szerkezeti ellenőrzései: űrlapkapu, GYIK, vélemények, lábléc, témakapcsoló, egységes könyvtár-verziók.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pub = path.join(__dirname, '..', 'public');
const read = f => fs.readFileSync(path.join(pub, f), 'utf8');
const PAGES = ['index', 'events', 'fogalom', 'gallery', 'rules', 'privacy', 'eletut'];

test('minden saját űrlap az adatkezelési kapun megy át, captchával, és nincs külső űrlapszolgáltató', () => {
    for (const f of fs.readdirSync(pub).filter(x => x.endsWith('.html'))) {
        const html = read(f);
        assert.ok(!/formspree/i.test(html), f + ': Formspree-hivatkozás maradt');
        for (const m of html.matchAll(/<form\b[^>]*>/g)) {
            if (/id="unbanStatusForm"/.test(m[0])) {   // az unban-állapot lekérdezése: csak a (véletlen) azonosítót küldi, captchával, adatkezelési kapu nélkül
                assert.ok(!/\baction=/.test(m[0]), f + ': az állapot-űrlap ne küldjön külső címre');
                assert.ok(/captcha\.js/.test(html) && /unban-status\.js/.test(html), f + ': hiányzik a captcha vagy a kliens');
                continue;
            }
            if (/id="st-login"/.test(m[0])) continue;   // a statisztika-oldal belépője: nem küld sehova, csak a titkot kéri
            assert.ok(/data-mfsz-form="(contact|unban|image)"/.test(m[0]), f + ': ismeretlen űrlap: ' + m[0]);
            assert.ok(/data-privacy-gate/.test(m[0]), f + ': kapu nélküli űrlap: ' + m[0]);
            assert.ok(!/\baction=/.test(m[0]), f + ': az űrlap ne küldjön külső címre: ' + m[0]);
        }
    }
    for (const f of ['index.html', 'rules.html', 'gallery.html']) {
        const h = read(f);
        assert.ok(/data-privacy-gate/.test(h) && /privacy-gate\.js/.test(h), f);
        assert.ok(/data-form-captcha/.test(h) && /<script src="forms\.js"><\/script>/.test(h), f + ': hiányzik a captcha-hely vagy a forms.js');
        assert.ok(h.indexOf('privacy-gate.js') < h.indexOf('forms.js'), f + ': a forms.js a privacy-gate.js után töltődjön');
    }
    assert.ok(/data-mfsz-form="contact"/.test(read('index.html')) && /data-mfsz-form="unban"/.test(read('rules.html')));
    // a képbeküldés alapból rejtett, a szerver jelzésére nyílik meg
    assert.ok(/<section[^>]*data-form-feature[^>]*\bhidden\b/.test(read('gallery.html')), 'a képbeküldés szakasza alapból rejtett');
    assert.ok(/data-mfsz-form="image"/.test(read('gallery.html')));
    // az unban-ígéretek névvel mennek a szerverre
    assert.ok(/id="pledge1"\s+name="pledge1"/.test(read('rules.html')) && /id="pledge2"\s+name="pledge2"/.test(read('rules.html')));
    // az adatkezelési tájékoztató a valódi szolgáltatókat nevezi meg
    const pv = read('privacy.html');
    assert.ok(/Turnstile/.test(pv) && /Discord \(üzenetek és kérelmek\)/.test(pv));
});

test('az uwu.js a theme.js előtt töltődik, minden oldalon', () => {
    for (const p of PAGES) {
        const h = read(p + '.html');
        const a = h.indexOf('src="uwu.js"'), b = h.indexOf('src="theme.js"');
        assert.ok(a > 0 && b > a, p + ': uwu.js a theme.js előtt kell');
    }
});

test('a lábléc UwU gombja kerek és színes szegélyű, és ott az AI-slop felirat', () => {
    const f = read('footer.html');
    assert.ok(/id="btn-uwu-mode"[^>]*btn-uwu/.test(f.replace(/\s+/g, ' ')));
    assert.ok(!/border-image/.test(f), 'a border-image eltüntetné a lekerekítést');
    assert.ok(/AI slop és vibe kódolt/.test(f));
    const css = read('style.css');
    assert.ok(/#btn-uwu-mode\.btn-uwu\s*\{[^}]*border-radius:\s*999px/.test(css));
});

test('a buzi módot csak a lábléc kapcsolja be: a navigációs gomb csak világos és sötét között vált', () => {
    const t = read('theme.js');
    assert.ok(/function nextTheme\(\)/.test(t));
    assert.ok(/return current === 'light' \? 'dark' : 'light'/.test(t));
    assert.ok(!/THEMES\.length\)\]\.id, true\)/.test(t), 'a ciklus ne járja be a buzi módot');
    assert.ok(/#btn-uwu-mode/.test(t));
});

test('az Életút oldal tetején nagy AI-slop figyelmeztetés áll', () => {
    const h = read('eletut.html');
    const banner = h.indexOf('slop-banner');
    assert.ok(banner > 0 && banner < h.indexOf('<h1'), 'a banner a cím előtt legyen');
    assert.ok(/AI slop, vibe kódolt játék/.test(h));
});

test('GYIK: a látható kérdések és a JSON-LD egyezik, a kérdések UwU-mentesek', () => {
    const h = read('index.html');
    const items = [...h.matchAll(/class="accordion-item[^"]*faq-item"/g)].length;
    const ld = JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faq = ld['@graph'].find(x => x['@type'] === 'FAQPage').mainEntity;
    assert.equal(items, faq.length);
    assert.ok(items >= 6 && items <= 10, 'a GYIK legyen tömör: ' + items + ' kérdés');
    assert.ok(!/id="faq-search"/.test(h), 'nincs külön kereső a rövid listához');
    assert.equal([...h.matchAll(/class="accordion-button[^"]*faq-question"[^>]*data-no-uwu/g)].length, items);
    for (const q of faq) assert.ok(h.includes(q.name.replace(/&/g, '&amp;')) || h.includes(q.name), 'hiányzó kérdés: ' + q.name);
});

test('vélemények: 5 fájl, mind érvényes, mezőik rendben', () => {
    for (let i = 0; i < 5; i++) {
        const d = JSON.parse(read('data/reviews' + i + '.json'));
        assert.ok(d.length >= 9, 'reviews' + i);
        for (const r of d) {
            assert.ok(r.name && r.title && r.desc && /^\d{4}\.\d{2}\.\d{2}\.$/.test(r.date), JSON.stringify(r));
            assert.ok(r.stars >= 1 && r.stars <= 5);
        }
    }
    assert.ok(/Math\.random\(\) \* 5\)\}\.json/.test(read('script.js')));
});

test('a Programok oldalon van 444-es hivatkozás, és a discord gaming esték ki vannak húzva', () => {
    const h = read('events.html');
    assert.ok(/https:\/\/444\.hu\/2026\/03\/15\//.test(h));
    assert.ok(/class="lie-stamp">Ez aljas hazugság/.test(h));
    assert.ok(/class="struck"/.test(h));
});

test('a tüntetés híre csak a Programok oldalon van, a galériában nincs sajtó', () => {
    const h = read('gallery.html');
    assert.ok(!/data-filter="press"/.test(h) && !/gallery-col press/.test(h) && !/444\.hu/.test(h));
    assert.ok(/class="btn-444"/.test(read('events.html')));
});

test('a lábléc lapos sáv (nem kártya), benne az UwU gomb és az AI-slop felirat', () => {
    const f = read('footer.html');
    assert.ok(/class="site-footer/.test(f) && !/custom-card/.test(f));
    assert.ok(/class="slop-footer/.test(f));
});

test('a kártyák nem mind azonos kinézetűek: van színátmenetes, egyszínű, szaggatott és oldalsávos változat', () => {
    const css = read('style.css');
    assert.ok(/border: 3px solid #5bcefa/.test(css));
    assert.ok(/border: 3px dashed #f5a9b8/.test(css));
    assert.ok(/border-left: 10px solid #c9a7ff/.test(css));
    assert.ok(/var\(--card-edge\) border-box/.test(css));
});

test('a Bootstrap, a Font Awesome és a Quicksand saját tárolású, minden oldalon ugyanaz a fájl, a verzió a fájlban rögzített', () => {
    const exists = (f) => fs.existsSync(path.join(__dirname, '..', 'public', f));
    for (const f of ['vendor/bootstrap/bootstrap.min.css', 'vendor/bootstrap/bootstrap.bundle.min.js', 'vendor/fa/fa.min.css', 'vendor/fa/fa-solid-900.woff', 'vendor/fa/fa-regular-400.woff', 'vendor/fa/fa-brands-400.woff', 'vendor/quicksand/quicksand.css', 'vendor/quicksand/quicksand-latin.woff', 'vendor/chartjs/chart.min.js']) assert.ok(exists(f), 'hiányzik: ' + f);
    assert.match(read('vendor/bootstrap/bootstrap.min.css'), /Bootstrap\s+v5\.3\.3/);
    assert.match(read('vendor/fa/fa.min.css'), /Font Awesome Free 6\.5\.2/);
    for (const p of PAGES) {
        const h = read(p + '.html');
        assert.ok(!/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.bunny\.net/.test(h), p + ': külső CDN maradt');
        if (/bootstrap/.test(h)) assert.match(h, /\/vendor\/bootstrap\/bootstrap\.min\.css/, p);
        assert.match(h, /\/vendor\/fa\/fa\.min\.css/, p);
    }
});

test('minden használt Font Awesome ikon benne van a szűkített stíluslapban', () => {
    const css = read('vendor/fa/fa.min.css');
    const used = new Set();
    for (const f of fs.readdirSync(path.join(__dirname, '..', 'public'))) {
        if (!/\.(html|js)$/.test(f)) continue;
        for (const m of read(f).matchAll(/\bfa-([a-z0-9]+(?:-[a-z0-9]+)*)/g)) used.add(m[1]);
    }
    const helper = /^((?:solid|regular|brands)-\d+|solid|regular|brands|fw|lg|xs|sm|xl|2xl|2xs|\d+x|spin|pulse|beat|bounce|fade|flip|shake|ul|li|border|rotate-.*|flip-.*|pull-.*|inverse|stack.*|beat-fade|spin-pulse|spin-reverse)$/;
    const missing = [...used].filter((n) => !helper.test(n) && !css.includes('.fa-' + n + ':before') && !css.includes('.fa-' + n + ','));
    assert.deepEqual(missing, [], 'hiányzó ikon(ok): ' + missing + ' (futtasd: tools/build-vendor.py)');
});

test('az adatkezelési tájékoztató említi az unban-kérelmet és az olvasás igazolását', () => {
    const h = read('privacy.html');
    assert.ok(/Unban-kérelem/.test(h) && /sessionStorage/.test(h));
});

test('a femboy fogalom oldal befogadó szöveget tartalmaz és nem "NEM ..." címkékkel tagadja a közösségeket', () => {
    const h = read('fogalom.html');
    assert.ok(/Ki lehet femboy/.test(h));
    assert.ok(!/NEM Transzneműség|NEM Sissy|NEM Crossdresser/.test(h));
    assert.ok(/nem bináris/i.test(h));
});

test('Programok és Fogalom: minden kártya a tartalmához illő (data-tone) keretet kap, a tónusok definiáltak', () => {
    const css = read('style.css');
    for (const f of ['events.html', 'fogalom.html']) {
        const h = read(f);
        const cards = [...h.matchAll(/<div class="(?:card h-100|highlight-box)[^"]*"([^>]*)>/g)];
        assert.ok(cards.length >= 4, f);
        for (const c of cards) assert.match(c[1], /data-tone="(blue|red|green|cyan|slate|pink|purple|trans)"/, f + ': tónus nélküli kártya');
        for (const t of new Set([...h.matchAll(/data-tone="(\w+)"/g)].map(m => m[1]))) {
            assert.ok(css.includes('[data-tone="' + t + '"]'), 'nincs CSS a tónushoz: ' + t);
        }
    }
});

// ---------- SEO ----------
const SEO_PAGES = ['index', 'rules', 'events', 'gallery', 'eletut', 'ertektest', 'privacy', 'fogalom'];
const urlOf = p => 'https://femboy.hu' + (p === 'index' ? '/' : '/' + p);

test('seo: minden indexelhető oldalnak egyedi címe, leírása, canonical-ja és közösségi-megosztási adata van', () => {
    const titles = new Set(), descs = new Set();
    for (const p of SEO_PAGES) {
        const h = read(p + '.html');
        const title = (h.match(/<title>(.*?)<\/title>/s) || [])[1];
        const desc = (h.match(/<meta name="description"\s+content="(.*?)"/s) || [])[1];
        assert.ok(title && title.length >= 20 && title.length <= 80, p + ': a cím hossza');
        assert.ok(desc && desc.replace(/\s+/g, ' ').length >= 70 && desc.length <= 300, p + ': a leírás hossza');
        assert.ok(!titles.has(title) && !descs.has(desc), p + ': a cím/leírás nem egyedi');
        titles.add(title); descs.add(desc);
        assert.ok(h.includes('<link rel="canonical" href="' + urlOf(p) + '">'), p + ': canonical');
        assert.ok(h.includes('<meta property="og:url" content="' + urlOf(p) + '">'), p + ': og:url');
        assert.ok(/og:image" content="https:\/\/femboy\.hu\/imgs\/og-mfsz\.jpg"/.test(h), p + ': og:image');
        assert.ok(/name="twitter:card"/.test(h) && /rel="icon"/.test(h), p + ': twitter/favicon');
        assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, p + ': pontosan egy h1');
        assert.ok(!/noindex/.test(h), p + ': nem lehet noindex');
    }
});

test('seo: a sitemap az átirányítás nélküli címeket sorolja, és minden indexelhető oldal benne van', () => {
    const sm = read('sitemap.xml');
    const locs = [...sm.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
    assert.deepEqual(new Set(locs), new Set(SEO_PAGES.map(urlOf)));
    assert.ok(!locs.some(l => /\.html$/.test(l)), 'a .html-es cím átirányít');
    const robots = read('robots.txt');
    assert.ok(/Sitemap: https:\/\/femboy\.hu\/sitemap\.xml/.test(robots));
    assert.ok(!/Disallow: \/api\/?\s*$/m.test(robots) && !/Disallow: \/api\/(gallery|reddit)/.test(robots), 'a galéria az /api/gallery-ből és /api/reddit-ből tölt, a keresőnek is elérhetőnek kell lennie');
    for (const p of ['/api/mod/', '/api/form/', '/api/stats/']) assert.ok(new RegExp('^Disallow: ' + p + '$', 'm').test(robots), p + ' tiltva legyen (moderátori / űrlap / statisztika végpont)');
});

test('seo: a strukturált adatok a valódi domainre mutatnak, és érvényes JSON-ok', () => {
    for (const p of SEO_PAGES) {
        const h = read(p + '.html');
        const blocks = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
        assert.ok(blocks.length >= 1, p + ': nincs strukturált adat');
        for (const b of blocks) JSON.parse(b[1]);
        assert.ok(!/magyarfemboy\.hu/.test(h), p + ': rossz domain');
    }
});

test('seo: a menü JS nélkül is bejárható (noscript), a belső linkek nem .html-re mutatnak', () => {
    for (const p of SEO_PAGES) {
        const h = read(p + '.html');
        assert.ok(/<noscript>\s*<nav aria-label="Főmenü"[\s\S]*?href="\/fogalom"[\s\S]*?<\/noscript>/.test(h), p + ': noscript menü');
        assert.ok(!/href="[a-z0-9-]+\.html[#"]/.test(h), p + ': .html-s belső link');
    }
    assert.ok(!/href="[a-z0-9-]+\.html/.test(read('navbar.html') + read('footer.html')));
});

test('seo: a 404-oldal noindex, a statikus fejlécek és az OG-kép megvannak', () => {
    assert.ok(/noindex/.test(read('404.html')));
    assert.ok(/"not_found_handling":\s*"404-page"/.test(fs.readFileSync(path.join(pub, '..', 'wrangler.jsonc'), 'utf8')));
    // a Worker az env.ASSETS-en át olvassa a /data/*.json fájlokat: kötés nélkül az undefined ("Cannot read properties of undefined (reading 'fetch')")
    assert.ok(/"assets":\s*\{[^}]*"binding":\s*"ASSETS"/.test(fs.readFileSync(path.join(pub, '..', 'wrangler.jsonc'), 'utf8')));
    assert.ok(/Cache-Control/.test(read('_headers')));
    assert.ok(fs.statSync(path.join(pub, 'imgs', 'og-mfsz.jpg')).size > 10000);
});

test('a galéria lapozott: korlátozott képszám oldalanként, lapozó fent és lent, nincs végtelen görgetés', () => {
    const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'script.js'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
    assert.match(js, /function galleryPageSize\(/);
    assert.match(js, /function paginateGallery\(/);
    assert.match(js, /gallery-pager-/);
    assert.match(js, /'top'[\s\S]{0,40}'bottom'|'bottom'[\s\S]{0,40}'top'/);
    assert.doesNotMatch(js, /IntersectionObserver/, 'a galéria nem tölt be görgetésre');
    assert.match(css, /\.gallery-col\.pg-hide\s*\{\s*display:\s*none\s*!important/);
    // a betöltési hibán eltávolított kártya után a lapozó újraszámolódik
    assert.ok((js.match(/paginateGallery\(grid\)/g) || []).length >= 2);
});

test('a képek WebP-ben vannak (kivéve a közösségi előnézeti og-kép), és minden hivatkozott kép létezik', () => {
    const pub = path.join(__dirname, '..', 'public');
    for (const f of fs.readdirSync(pub).filter((x) => /\.(html|js|css)$/.test(x))) {
        const s = fs.readFileSync(path.join(pub, f), 'utf8');
        for (const m of s.matchAll(/imgs\/[A-Za-z0-9_./-]+\.(?:jpe?g|png|webp)/g)) {
            assert.ok(fs.existsSync(path.join(pub, m[0])), f + ': hiányzó kép: ' + m[0]);
            if (!/og-mfsz\.jpg$/.test(m[0])) assert.match(m[0], /\.webp$/, f + ': nem WebP: ' + m[0]);
        }
    }
    // a WebP-fájlok valóban WebP-k (RIFF....WEBP), nem átnevezett más formátumok
    for (const f of fs.readdirSync(path.join(pub, 'imgs')).filter((x) => x.endsWith('.webp'))) {
        const b = fs.readFileSync(path.join(pub, 'imgs', f));
        assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP', f);
    }
});

test('PWA: a manifest érvényes, az Életút hivatkozza, a szolgáltatás-munkás előgyorsítótára teljes, a CSP engedi', () => {
    const pub = path.join(__dirname, '..', 'public');
    const man = JSON.parse(read('manifest.webmanifest'));
    assert.equal(man.start_url, '/eletut');
    assert.equal(man.display, 'standalone');
    assert.ok(man.name && man.short_name && man.theme_color && man.background_color);
    assert.ok(man.icons.some((i) => i.sizes === '192x192') && man.icons.some((i) => i.sizes === '512x512'));
    assert.ok(man.icons.some((i) => i.purpose === 'maskable'), 'maszkolható ikon kell');
    for (const i of man.icons) assert.ok(fs.existsSync(path.join(pub, i.src)), 'hiányzó ikon: ' + i.src);
    const el = read('eletut.html');
    assert.match(el, /<link rel="manifest" href="\/manifest\.webmanifest">/);
    assert.match(el, /apple-touch-icon/);
    assert.match(el, /eletut-pwa\.js/);

    const sw = read('sw.js');
    const list = [...sw.slice(sw.indexOf('const PRECACHE'), sw.indexOf('];', sw.indexOf('const PRECACHE'))).matchAll(/'(\/[^']*)'/g)].map((m) => m[1]);
    const fileOf = (u) => u === '/eletut' || u === '/offline' ? u + '.html' : u;
    for (const u of list) assert.ok(fs.existsSync(path.join(pub, fileOf(u))), 'a PRECACHE hivatkozott fájlja hiányzik: ' + u);
    // minden, az Életút oldalon betöltött helyi szkript/stílus benne van az előgyorsítótárban (különben offline nem indulna)
    for (const m of el.matchAll(/<(?:script[^>]+src|link[^>]+href)="([^"#?]+\.(?:js|css))"/g)) {
        const u = m[1].startsWith('/') ? m[1] : '/' + m[1];
        assert.ok(list.includes(u), 'az Életút oldalon használt fájl nincs a PRECACHE-ben: ' + u);
    }
    for (const u of ['/navbar.html', '/footer.html', '/offline']) assert.ok(list.includes(u), u);
    // az API-t és az írást a munkás nem fogja meg
    assert.match(sw, /req\.method !== 'GET'/);
    assert.match(sw, /startsWith\('\/api\/'\)/);
    assert.match(read('offline.html'), /noindex/);
    const headers = read('_headers');
    assert.match(headers, /worker-src 'self'/);
    assert.match(headers, /\/sw\.js\s+Cache-Control: no-cache/);
});

test('a 404 és az offline oldalon a dinós minijáték fut (külső fájlból, a CSP miatt), és kapcsolat nélkül is elérhető', () => {
    for (const f of ['404.html', 'offline.html']) {
        const html = read(f);
        assert.match(html, /<canvas id="dino"/, f);
        assert.match(html, /<script src="\/dino\.js" defer><\/script>/, f);
        assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(html), f + ': nincs beágyazott szkript');
    }
    const game = read('dino.js');
    assert.doesNotThrow(() => new Function(game));            // szintaktikailag érvényes
    assert.ok(!/fetch\(|XMLHttpRequest|localStorage|sessionStorage|document\.cookie/.test(game), 'nincs hálózat, nincs mentés');
    assert.match(read('sw.js'), /'\/offline', '\/dino\.js'/);
    // az ugrás csúcsa a vászon magasságából számolódik, így a fiú feje nem lóghat ki a keretből
    assert.match(game, /JUMP_V = Math\.sqrt\(2 \* GRAVITY \* \(GROUND - ROWS \* PX - \d+\)\)/);
});

test('galéria: minden kártyatípuson ott van a forráscímke (Reddit, közösségi beküldés, Instagram / saját), és a stílusa megvan', () => {
    const js = read('script.js'), css = read('style.css');
    assert.ok(/addSourceBadge\(wrapper, 'reddit'/.test(js) && /addSourceBadge\(wrapper, 'community'/.test(js), 'a dinamikus kártyák kapnak címkét');
    assert.ok(/addSourceBadge\(w, 'instagram'/.test(js) && /addSourceBadge\(w, 'own'/.test(js), 'a statikus kártyák is');
    assert.ok(/\.source-badge\s*\{/.test(css));
    assert.ok(!/innerHTML[^\n]*source/i.test(js), 'a forrás szövege nem kerülhet innerHTML-be');
});
