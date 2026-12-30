# Keresőoptimalizálás (SEO) – 2026. december

Kiinduló helyzet: a Google első oldalán szinte csak a pontos webcímre keresve jelent meg az oldal, a DuckDuckGo-n gyakran az első találat. A tartalmi alapok (title, description, canonical, Open Graph, JSON-LD, sitemap, gyors betöltés) már rendben voltak, ezért a javítás a technikai hibákra és a tartalom érthetőségére összpontosít. **A Google rangsorolását innen nem tudom megmérni**, ezért az alábbiak a valószínű okok és a javítások, nem igazolt ok-okozati kapcsolatok.

## Amit ellenőriztem, és rendben van
- Minden indexelhető oldalon van egyedi `title`, `description`, önmagára mutató `canonical`, `robots: index, follow, max-image-preview:large`, Open Graph és JSON-LD; a `<html lang="hu">` helyes.
- A főoldal nyers HTML-je tartalmazza a szöveget és a navigációt (a `<noscript>` menü is); nem csak JavaScripttel jelenik meg.
- Teljesítmény (mobil, tizedmásodperces nagyságrend): LCP ~0,2 s, CLS 0, 1,6 MB / 38 kérés a főoldalon. A lassúság **nem** ok.
- A galéria képei kapnak `alt` szöveget, a kép `loading="lazy"`.

## Javított hibák

| # | Hatás | Megállapítás | Javítás |
|---|---|---|---|
| 1 | Közepes | A `robots.txt` letiltotta a `/data/` mappát, pedig az oldalak innen töltik a véleményeket („Rólunk mondták"), a kiemelt posztokat és az igéket. A Googlebot csonka oldalt látott | A tiltás kikerült; a JSON-ok `X-Robots-Tag: noindex` fejlécet kapnak (`_headers`), így letölthetők, de nem indexelhetők |
| 2 | Közepes | A `faxom.html` („ULTIMATE WAREZ EDITION") és a `fovi.html` indexelhető volt. Egy „warez" feliratú oldal rontja a domain minőségi jeleit. A `fovi` csak robots-tiltást kapott, az nem akadályozza meg az indexelést | `noindex, nofollow` meta és fejléc mindkettőn; a `fovi` robots-tiltása kikerült, hogy a noindex olvasható legyen |
| 3 | Közepes | A `*.workers.dev` cím az oldal teljes másolata, noindex nélkül (duplikált tartalom) | `X-Robots-Tag: noindex` a `catboy.dcm-709.workers.dev` és az előnézeti címeken (`_headers`, host-alapú szabály). A tesztelés ott továbbra is működik |
| 4 | Alacsony | Az `/api/*` JSON-válaszok (Reddit-lista, galéria) indexelhetők voltak: haszontalan „oldalak" a rangsorban | `X-Robots-Tag: noindex` a Worker API-válaszain (a robot elérheti őket, a galéria ezekből tölt) |
| 5 | Alacsony | A főoldal H1-e („Szia Cukorfalat! Üdv a Szakszervezetben!") és bevezetője nem mondta ki, hogy ez a magyar femboy közösség oldala | A H1 tartalmazza a „Magyar Femboy Szakszervezet" nevet, a bevezető a „magyar femboy közösség Discordon és Redditen" kifejezést |
| 6 | Alacsony | A `sitemap.xml` minden `lastmod`-ja 2026-11-02 volt (elavult), a `changefreq`/`priority` pedig figyelmen kívül marad | Valós dátumok az oldal utolsó git-módosításából: `node tools/update-sitemap.mjs` (oldal módosítása után futtasd) |
| 7 | Alacsony | Az `Organization` logója az 1200×630-as OG-kép volt; a Google négyzetes logót vár | `icons/icon-512.png` |

Regressziós tesztek: `test/seo.test.js` (a `_headers` Cloudflare-korlátainak ellenőrzésével együtt).

## Neked kell elvégezned (kódból nem megy)

1. **Google Search Console** (ingyenes): `femboy.hu` domain-tulajdon igazolása (DNS TXT rekord a Cloudflare-ben), majd
   - *Sitemaps* → `https://femboy.hu/sitemap.xml` beküldése;
   - *Page indexing* jelentés: ez mondja meg a **valódi okot** (pl. „Crawled – currently not indexed", „Duplicate, Google chose different canonical", „Blocked by robots.txt");
   - *URL inspection* → a főoldal és a `/fogalom` „Request indexing" (a javítások után);
   - *Security & Manual actions*: nincs-e kézi intézkedés vagy biztonsági jelzés;
   - *Core Web Vitals* és *Mobile usability*.
   A Search Console nélkül a Google miatti gyenge szereplés okát nem lehet pontosan megállapítani.
2. **`www.femboy.hu` átirányítása** a gyökérdomainre (Cloudflare → Rules → Redirect Rules → „Redirect from WWW to root", 301, *Preserve query string*). A statikus `_redirects` nem tud host alapján átirányítani. Jelenleg a `www` is ugyanazt a tartalmat adja (a canonical a gyökérre mutat, ezért kis a kockázat, de az átirányítás tisztább). A `www` DNS-rekordnak „Proxied" (narancs felhő) állapotban kell lennie.
3. **Külső hivatkozások (backlink)**: a Google rangsorában ez a legerősebb tényező, kódból nem javítható. Tedd ki a `femboy.hu` címet a Discord-szerver leírásába/üdvözlő üzenetébe, a subreddit oldalsávjába és wiki-jébe, a közösségi profilokra, magyar közösségi katalógusokba. Minél több, a témához illő magyar oldalról mutat link, annál jobb.
4. **Tartalom**: az oldal kevés szöveget ad (főoldal ~480, `/fogalom` ~590 szó). A Google a témára kiterjedő, hasznos, eredeti szöveget jutalmazza. Új, saját szövegű oldalak (pl. „Mi az a femboy?" bővítése, GYIK, programbeszámolók, útmutató kezdőknek) segítenek; ne kerüljön be ismétlődő vagy kulcsszóhalmozó szöveg.
5. **Türelem**: az újraindexelés és az átrendeződés napokat-heteket vesz igénybe.

## Miért más a DuckDuckGo és a Google?
A DuckDuckGo főleg a Bing találataira épül, ami jobban jutalmazza a pontos névegyezést és a domainnevet; a Google erősen súlyozza a külső hivatkozásokat (tekintély), a témakör versenyét és a SafeSearch-szűrést. A „femboy" kifejezés versenyzett, és a Google egyes keresésekben szűrheti a SafeSearch alapján; ezt az oldal tartalmán kívül befolyásolni nem lehet, a Search Console jelenti, ha ez áll fenn. Ez valószínű magyarázat, nem igazolt.

## Karbantartás
- Új indexelhető oldal: kerüljön a `sitemap.xml`-be, kapjon `title`/`description`/`canonical`-t, majd futtasd a `node tools/update-sitemap.mjs`-t.
- Új külső erőforrás vagy `_headers`-szabály: a `test/seo.test.js` őrzi a Cloudflare-korlátokat (≤100 szabály, 2000 karakteres sorok).
