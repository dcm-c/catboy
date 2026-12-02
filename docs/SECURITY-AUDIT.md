# Biztonsági audit – 2026. december

Hatókör: a Cloudflare Worker (`src/index.js`, `src/stats.js`, `src/forms.js`), az összes oldal és kliensoldali szkript (`public/`), a statikus fejlécek, a Devvit-alkalmazás (`devvit/`), a repó és a teljes git-előzmény titokkeresése. Módszer: forráskód-átnézés, a Worker aktív tesztelése támadó bemenetekkel (hitelesítés-megkerülés, URL-trükkök, hibaszivárgás), böngészős ellenőrzés az új CSP-vel mind a 14 oldalon.

Nem kipróbálható volt: az éles Cloudflare-környezet (WAF-szabályok, valódi Turnstile, a tényleges fejlécek), mert a sandboxból nincs hozzáférés. A CDN-ek és az npm-regiszter sem elérhetők innen, ezért az SRI-lenyomatokat nem tudtam kiszámolni (lásd lent).

## Összefoglaló

Kritikus vagy súlyos (távolról kihasználható, adatot érintő) hibát nem találtam. Az SQL parametrizált, SSRF-felület nincs, a hitelesítés nem kerülhető meg, a titkok nincsenek a repóban és az előzményben sem. A fő hiányosság a védőfejlécek és a CSP hiánya volt, ez a többi hiba kihasználhatóságát is növelte. A hibák nagy része javítva van, kettő beállítást igényel tőled.

| # | Súlyosság | Megállapítás | Állapot |
|---|---|---|---|
| 1 | Közepes | Nem volt CSP, HSTS, X-Frame-Options, COOP; az oldalak beágyazott scripteket és `onclick`-eket használtak | **Javítva** |
| 2 | Közepes | Külső szkriptek/stíluslapok SRI nélkül; a `fovi.html` futás közben, nem rögzített verzióval tölt Tailwind-et a CDN-ről | **Részben**: a CSP szűkíti, az SRI-hez kell a hálózat (lásd lent) |
| 3 | Alacsony | A statisztika-háttér hibája nyers hibaüzenetet adott a válaszban (`detail`, `/api/stats/health`) | **Javítva** |
| 4 | Alacsony | Az `/api/*` válaszok nem kaptak védőfejléceket (`nosniff`, keretezés tiltása stb.) | **Javítva** |
| 5 | Alacsony | A statisztika-token összehasonlítása a hosszt kiszivárogtatta az időzítésből | **Javítva** (lenyomat-összehasonlítás) |
| 6 | Alacsony | A nyilvános `/api/stats/test` kérésenként akár 50 000 sort olvasott (erőforrás-kimerítés) | **Javítva** (60 mp-es gyorsítótár) |
| 7 | Alacsony | A Devvit-beküldésben a szerzőnév bármilyen szöveg lehetett (pl. HTML-töredék) | **Javítva** (csak Reddit-névkarakterek) |
| 8 | Alacsony | Az értékelés-kártyák az adatfájl szövegét escape nélkül írták `innerHTML`-be | **Javítva** |
| 9 | Alacsony | 4 `target="_blank"` link `rel` nélkül | **Javítva** |
| 10 | Alacsony | A Turnstile-token nem volt kötve az oldalhoz és az űrlaphoz (más oldalról, más űrlapra felhasználható) | **Javítva** (`hostname` + `action` ellenőrzés) |
| 11 | Info | `devvit/package.json`: minden függőség `"latest"`, nincs zárfájl | **Nyitott** (hálózat kell) |
| 12 | Info | Nincs kísérletszám-korlát a `DEVVIT_SECRET` és `STATS_TOKEN` találgatására | **Nyitott** (ajánlás) |
| 13 | Info | A KV-s sebességkorlát nem atomi (párhuzamos kérések átcsúszhatnak) | Elfogadott kockázat |
| 14 | Info | Az admin-token a statisztika oldalon `sessionStorage`-ban van (XSS esetén olvasható) | Elfogadott, a CSP csökkenti |
| 15 | Info | A `/data/hidden_posts.json` és a nyers `reddit_backup.json` közvetlenül letölthető | Elfogadott (publikus Reddit-adat) |
| 16 | Info | A névtelen beacon/teszt-beküldések torzíthatják a statisztikát (a névtelenség velejárója) | Elfogadott, IP-korlát van |

## Részletek és teendők

### 1. Fejlécek és CSP (javítva)
- `public/_headers`: `Content-Security-Policy` (`script-src 'self'` + a használt CDN-ek és a Turnstile; `object-src 'none'`, `base-uri`, `form-action`, `frame-ancestors 'none'`), `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Cross-Origin-Opener-Policy`, bővített `Permissions-Policy`.
- A script-src-ben nincs `'unsafe-inline'`: a beágyazott scriptek külső fájlba kerültek (`events-verse.js`, `rules-unban.js`, `fovi.js`), az `onclick`-ek eseményfigyelőkké váltak (`faxom.html`, `faxy.js`, `fovi.html`).
- Az összes oldalt böngészőben végigjártam az irányelvvel: nincs CSP-sértés. Pozitív kontroll: egy beillesztett inline script és egy idegen `fetch` valóban blokkolódik.
- **Figyelj rá:** a CSP csak a felsorolt gazdagépeket engedi. Új külső erőforrás (pl. új betűtípus-szolgáltató) hozzáadásakor a `_headers`-t is bővíteni kell, különben a böngésző blokkolja. A `test/security.test.js` őrzi a szerkezetet.
- Az HSTS `includeSubDomains` nélkül van (nem tudom, vannak-e aloldalak HTTP-n). Ha nincsenek, ráteheted.

### 2. SRI és a Tailwind CDN (teendő)
- Futtasd hálózattal: `node tools/add-sri.mjs` (előnézet), majd `node tools/add-sri.mjs --write`. Beírja az `integrity`/`crossorigin` attribútumokat a Bootstrap, a Font Awesome és a Chart.js tagekre. Utána nézd át (`git diff`) és próbáld ki az oldalt, mert rossz lenyomatot a böngésző elutasít.
- A `fovi.html` a Tailwind-et futás közben tölti a `cdn.tailwindcss.com`-ról (nincs rögzített verzió, SRI sem adható rá, `unsafe-eval` kell hozzá). Ezért csak erre az oldalra külön, lazább CSP van. Tartós megoldás: a Tailwind CLI-vel statikus CSS-t fordítani (`npx tailwindcss -i in.css -o public/fovi.css --minify --content public/fovi.html`), és kivenni a CDN-t. Ezután a `_headers` fovi-kivétele törölhető.

### 3–10. Javítások
Mindegyikhez regressziós teszt készült (`test/security.test.js`, `test/forms.test.js`, `test/stats.test.js`).

### 11. Devvit-függőségek (teendő)
A `devvit/package.json` minden függőségét `"latest"`-re állítja, zárfájl nélkül: egy kompromittált vagy törést okozó új verzió észrevétlenül bekerülhet a következő telepítéskor. Futtasd `devvit/`-ben: `npm install`, majd commitold a `package-lock.json`-t, és a `package.json`-ban rögzíts verziót (`^x.y.z`). (A sandboxban az npm-regiszter nem érhető el, ezért nem tudtam megcsinálni.)

### 12. Titok-találgatás (ajánlás)
A `DEVVIT_SECRET` és a `STATS_TOKEN` összehasonlítása időzítés-biztos, de a találgatásnak nincs korlátja. Hosszú, véletlen titkot használj (legalább 32 bájt: `openssl rand -base64 32`), és Cloudflare-ben állíts be rate limiting szabályt az `/api/reddit/ingest` és `/api/stats/usage` útvonalra (pl. 10 kérés / perc / IP).

## Ami rendben volt (ellenőrizve)
- **SQL:** minden lekérdezés paraméterezett; az egyetlen összefűzött rész rögzített listából jön.
- **Hitelesítés:** üres, hiányzó, rövid, hosszú, kisbetűs `bearer`, query-ben átadott és „undefined” tokennel sem lehet belépni; beállítatlan titok esetén az írás le van tiltva.
- **Beküldött képcímek:** `i.redd.it.evil.com`, `i.redd.it@evil.com`, `javascript:`, `http:`, `data:` mind elutasítva; a hivatkozásoknak a reddit.com-ra kell mutatniuk.
- **Űrlapok:** említések semlegesítve (`@everyone` nem pingel), az IP nem megy a Discordra, a webhook-URL nem szivárog, a Turnstile hibája esetén nem enged át.
- **Kliens:** a megosztott linkekből (`#r=`, `#f=`) érkező adat `textContent`-tel jelenik meg, a rajzolt SVG-ben nincs felhasználói szöveg; nincs `eval`/`new Function`; nincs `javascript:` hivatkozás; a külső linkek `noopener`-nel nyílnak.
- **Titkok:** a teljes git-előzményben nincs webhook-URL, privát kulcs, token vagy API-kulcs; a `.dev.vars` a `.gitignore`-ban van.
- **CORS:** a Worker sehol nem ad `Access-Control-Allow-Origin` fejlécet; az írási végpontok azonos eredetet kérnek.
