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


---

# 2. kör – teljes audit (2026. december, a Reddit-bot kivételével)

Hatókör: a Worker (`src/*`), az űrlapok, az unban-követés és a képmoderáció, a közösségi galéria, a statisztika, az összes kliensoldali szkript és a konfiguráció. A `devvit/` mappa nem része. Módszer: kézi forráselemzés, egy független, a munkámat nem látó átvizsgálás (a megállapításokat egyenként ellenőriztem, nem mindet fogadtam el), és minden javításhoz regressziós teszt (`test/audit2.test.js`, 18 teszt; a teljes csomag 353 teszt, mind zöld).

Nem kipróbálható volt: az éles Cloudflare-környezet (WAF, valódi Turnstile, Workers AI), az `npm audit` (nincs zárfájl, ezért nincs mit auditálni; a Worker futásidejű npm-függősége nincs).

## Javított megállapítások

| # | Súlyosság | Megállapítás | Állapot |
|---|---|---|---|
| R1 | Közepes | A képbeküldésnél az AI-előszűrés, a KV-olvasás és a képfeldolgozás a captcha **előtt** futott: captcha nélkül is lehetett költséget (AI-kvóta, KV) és CPU-t termelni | **Javítva**: sorrend: tiltás-ellenőrzés → olcsó ellenőrzések → sebességkorlát → captcha → szövegszűrés → kép/AI → Discord |
| R2 | Közepes | A sebességkorlát és a tiltás IPv6-nál megkerülhető volt (a támadó a saját /64-ében címet vált) | **Javítva**: IPv6 → /64 kosár (`src/netutil.js`), IPv4-leképzett cím → IPv4 |
| R3 | Közepes | A méretkorlát a `Content-Length`-re támaszkodott; darabolt (chunked) kéréssel megkerülhető | **Javítva**: folyamatos olvasás határral (`readCapped`) minden űrlap-, moderátor- és statisztika-végponton |
| R4 | Közepes | A Discordra menő szövegben a Markdown és a hivatkozás nem volt semlegesítve (moderátor-félrevezetés, hamis gombok, rejtett linkek), a kétirányú (bidi) vezérlőkarakterek átjutottak | **Javítva**: `mdSafe`, az e-mail kódrészletként, bidi-karakterek törlése, szigorúbb e-mail-karakterkészlet |
| R5 | Közepes | A galéria nyilvános azonosítója visszafejthető volt a belső hivatkozásból | **Javítva**: véletlen, nem levezethető azonosító (`publicId`) |
| R6 | Közepes | A Turnstile-ellenőrzés a hiányzó `hostname`/`action` mezőt is elfogadta | **Javítva**: szigorú egyezés (hiány = elutasítás). **Figyelem:** a Cloudflare próbakulcsai (`1x000…`) próbatokenje ezt az ellenőrzést nem feltétlenül teljesíti, ezért élesben/stagingben valódi widget kell |
| R7 | Közepes | Képfeldolgozás: óriási felbontású/kamu fejlécű (dekompressziós bomba), sok chunkos PNG, több SOF-os JPEG, rejtett APP-adatok | **Javítva** (`src/image.js`): 16 megapixel, 4096 chunk, több SOF elutasítva, csak JFIF/Adobe APP0/APP14 |
| R8 | Közepes | A statisztika Durable Object-je korlátlanul írhatott (ingyenes sor-írási keret kimerítése) | **Javítva**: napi írási keret (`writesPerDay`), 30/perc beacon-korlát, `Object.hasOwn` (`__proto__` kulcs nem lehet) |
| R9 | Alacsony | A Discordra menő linkek a `Host` fejlécből épültek | **Javítva**: rögzített `SITE_ORIGIN` (`wrangler.jsonc`) |
| R10 | Alacsony | A szűrő nem normalizálta a Unicode-ot (teljes szélességű, kombinált karakterekkel megkerülhető) | **Javítva**: NFKC |
| R11 | Alacsony | A Reddit-lista végpontok minden kérésnél KV-t olvastak (ingyenes olvasási keret) | **Javítva**: Cache API (`cachedGet`), nincs hitelesítés nélküli KV-írás |
| R12 | Alacsony | A galéria-index írása versenyhelyzetben elveszthetett bejegyzést | **Javítva**: ellenőrzött újraírás ciklus |
| R13 | Alacsony | Az Életút-mentés betöltése (`E.deserialize`) a színek/minták/változatok értékeit szűretlenül átvette, amik SVG-attribútumba kerülnek: egy átírt mentésfájl (vagy megosztott fájl) tetszőleges szöveget vihetett az SVG-be | **Javítva**: csak rövid azonosító-szerű szöveg, szám, logikai érték és (legfeljebb 3 szint mély) objektum/tömb marad. Közben kiderült, hogy az első változat a `vars` tömbjeit is eldobta volna (a mentett ruhaváltozatokat): ezt a teszt kapta el, javítva |

## Nyitott / ajánlott teendők (neked)

| # | Súlyosság | Teendő |
|---|---|---|
| T1 | Közepes | **Cloudflare WAF rate limiting** szabályok: `/api/form/*` és `/api/gallery/*` (pl. 20 kérés/perc/IP), `/api/stats/*`, `/api/reddit/ingest`. A Worker saját KV-korlátja nem atomi és csak sikeres küldésre számol, a WAF a hálózat szélén állít meg, ingyen |
| T2 | Közepes | Állítsd be a **`MOD_SECRET`** titkot (`npx wrangler secret put MOD_SECRET`, `openssl rand -base64 32`). Nélküle a kódban lévő nyilvános tartalék kulcs védi az IP-lenyomatokat és a moderátori linkeket |
| T3 | Alacsony | `workers_dev: false` és `preview_urls: false` a `wrangler.jsonc`-ban, ha a `*.workers.dev` cím nem kell (a Turnstile hostname-ellenőrzés amúgy is blokkolja az űrlapokat ott) |
| T4 | Alacsony | A preview/staging környezet kapjon **külön KV namespace-t** és külön titkokat, hogy a tesztelés ne érintse az éles adatot |
| T5 | Info | A moderátori linkek (HMAC) nem járnak le, a Discord-csatornában maradnak. A csatorna legyen privát; kompromittálódáskor a `MOD_SECRET` cseréje az összes linket érvényteleníti |
| T6 | Info | A KV-s sebességkorlát nem atomi (olvasás-módosítás-írás): párhuzamos kérések 1–2 többletet átcsúsztathatnak. Elfogadott, a WAF-szabály (T1) lefedi |
| T7 | Info | Nagy (>2 MB) képnél érdemes kihagyni az AI-előszűrést (költség); jelenleg a 16 MP- és bájtkorlát védi |
| T8 | Info | `fovi.html`: a Tailwind futás közbeni CDN-fordítója továbbra is `unsafe-eval`-t és SRI nélküli szkriptet jelent (lásd 2. pont az 1. körben); tartós megoldás a statikus CSS-fordítás |

## Ami rendben volt (2. kör, ellenőrizve)

- **Titkok:** a git-előzményben és a fájlokban nincs valódi webhook-URL, kulcs vagy token (a tesztekben lévő URL-ek kitaláltak). Nincs `.github/workflows`, így CI-titok sincs.
- **Kliens:** az `innerHTML` helyei csak statikus vagy saját SVG-szövegeket kapnak; a megosztási link (`#r=`) szigorúan ellenőrzött; minden `target="_blank"` link `noopener`-es; a szolgáltatás-munkás (`sw.js`) csak azonos eredetű, 200-as, nem `no-store` választ tárol, az `/api/*`-hoz és a nem-GET kérésekhez nem nyúl.
- **Adatvédelem:** az IP-cím nyersen sehol nem tárolódik (csak kulcsolt lenyomat, IPv6-nál /64); a rekordok TTL-lel lejárnak; az azonosítók véletlenek.
- **Költség:** nincs hitelesítés nélküli KV-írás; a nyilvános listák Cache API-ból szolgálódnak; a Durable Object írásai korlátozottak. A projekt továbbra is az ingyenes kereten belül működik.
- **Fejlécek / CSP:** változatlanul rendben (1. kör); az `/fovi` kivételén kívül nincs `unsafe-eval`.
