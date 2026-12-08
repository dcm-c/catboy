# Űrlapok (kapcsolat és unban-kérelem)

A Formspree helyett saját fogadó fut a Workerben (`src/forms.js`). A kapcsolatfelvételi üzenet és az unban-kérelem Discord-webhookra érkezik, Cloudflare Turnstile captcha védi.

| Rész | Fájl |
|---|---|
| Fogadó, ellenőrzések, Discord-küldés | `src/forms.js` (a `src/index.js` hívja) |
| Kliens: beküldés, captcha, visszajelzés | `public/forms.js` |
| Űrlapok | `public/index.html` (`data-mfsz-form="contact"`), `public/rules.html` (`data-mfsz-form="unban"`) |
| Adatkezelési kapu (elolvasás megerősítése) | `public/privacy-gate.js` (változatlan) |

## Üzembe helyezés (egyszeri)

1. **Discord-webhook(ok).** Szerver beállításai → Integrációk → Webhookok → Új webhook, a kívánt privát csatornára (a moderátorok lássák). Két csatornát érdemes: egyet a kapcsolatnak, egyet az unbannak.
   ```
   npx wrangler secret put DISCORD_WEBHOOK_CONTACT
   npx wrangler secret put DISCORD_WEBHOOK_UNBAN
   ```
   Ha egy csatorna elég, elég egyetlen közös: `npx wrangler secret put DISCORD_WEBHOOK_URL`. A webhook-URL titok, soha ne kerüljön a repóba.
2. **Turnstile.** Cloudflare irányítópult → Turnstile → Add widget, a domain `femboy.hu` (próbához `localhost` is), mód: *Managed*.
   ```
   npx wrangler secret put TURNSTILE_SECRET        # a "Secret key"
   ```
   A **Site key** nyilvános: a `wrangler.jsonc` `vars` részébe kerül (`"TURNSTILE_SITEKEY": "0x4AAA…"`), vagy az irányítópulton a Worker változói között.
3. `npx wrangler deploy`.
4. Próba: nyisd meg a főoldalt, küldj egy üzenetet; a Discord-csatornán meg kell jelennie.

Amíg valami hiányzik, az űrlap magától letiltja a küldést, és „most nem érhető el” üzenetet mutat (a `/api/form/config` mondja meg, mi van kész). Ellenőrzés: `curl https://femboy.hu/api/form/config` → `ready.contact` és `ready.unban` legyen `true`.

**Helyi próba:** a Cloudflare nyilvános tesztkulcsai: site key `1x00000000000000000000AA` (mindig átmegy), secret `1x0000000000000000000000000000000AA`. Ezeket csak `.dev.vars` fájlba tedd (a `wrangler dev` olvassa, ne kerüljön a repóba), élesben ne használd.

## Védelmek

- **Captcha:** a Turnstile-token szerveroldali ellenőrzése a Cloudflare `siteverify` végpontján. Ha az ellenőrzés nem elérhető, a küldés elbukik (nem enged át).
- **Token-kötés:** a Turnstile-token az oldal hosztnevéhez és az űrlaphoz (`action`) van kötve: más oldalról vagy másik űrlapról nem használható fel.  A hiányzó vagy eltérő `hostname`/`action` is elutasítás. A Cloudflare nyilvános próbakulcsai (`1x000…`) próbatokent adnak, ami ezt az ellenőrzést nem feltétlenül teljesíti, ezért helyi próbához ellenőrizd (a `wrangler dev` naplójában látszik az elutasítás), élesben/stagingben pedig valódi widgetet használj.
- **Sorrend (költségvédelem):** tiltás-ellenőrzés → méret- és mezőellenőrzés → sebességkorlát → **captcha** → szövegszűrés → képfeldolgozás és AI-előszűrés → Discord. Captcha nélkül nem fut AI, nem olvasunk KV-t képadatra.
- **Méretkorlát folyamatosan:** a kérés törzse olvasás közben is korlátozott (nem csak a `Content-Length`), darabolt kéréssel sem csúszik át.
- **IP-kezelés:** csak kulcsolt lenyomat (`MOD_SECRET`) tárolódik; IPv6-nál a /64 előtag számít egy kliensnek, hogy a címváltás ne kerülje meg a korlátot/tiltást.
- **Képek:** legfeljebb 16 megapixel, PNG/JPEG-szerkezeti korlátok (chunkok száma, egyetlen képkeret, csak ismert fejléc-szegmensek).
- **Discord-szöveg:** a Markdown és a hivatkozások semlegesítve (`mdSafe`), kétirányú vezérlőkarakterek törölve, az e-mail kódrészletként jelenik meg; a hivatkozások a rögzített `SITE_ORIGIN`-ből épülnek (nem a `Host` fejlécből).
- **Csalimező és idő:** a láthatatlan `website` mező kitöltése vagy 1,5 mp-nél gyorsabb kitöltés elutasítva. A válasz nem árulja el pontosan az okot.
- **Sebességkorlát:** IP-nként és űrlaptípusonként 3 sikeres küldés / 15 perc (KV, `REDDIT_CACHE`; a kulcsban az IP egyirányú lenyomata van). Sikertelen küldés nem számít bele.
- **Azonos eredet, méretkorlát (24 KB), szigorú mezőellenőrzés** (hossz, e-mail, platform, kötelező ígéretek, az adatkezelési tájékoztató elolvasásának ideje).
- **Discord-oldal:** `allowed_mentions: {parse: []}` és semlegesített `@` – az üzenet nem pingelhet senkit. Az IP-cím nem kerül a Discordra. A webhook-URL nem szerepel válaszban és naplóban.

## Válaszok

`POST /api/form/contact` és `/api/form/unban` JSON-t vár, JSON-t ad: siker esetén `{ ok: true, message }`, hiba esetén `{ ok: false, code, error }`.

| `code` | HTTP | Jelentés |
|---|---|---|
| `validation` | 422 | mezőhibák: `fields: { mezőnév: "üzenet" }` |
| `captcha` / `captcha_unavailable` | 403 / 503 | hiányzó, hamis vagy nem ellenőrizhető captcha |
| `rate_limited` | 429 | túl sok küldés (`retryAfter` másodperc, `Retry-After` fejléc) |
| `not_configured` | 503 | hiányzó webhook vagy captcha-beállítás |
| `upstream` | 502 | a Discord nem fogadta el |
| `rejected` / `bad_body` / `too_large` / `origin` | 400 / 400 / 413 / 403 | bot-jel, hibás vagy túl nagy kérés, idegen eredet |

A kliens a siker után külön visszajelző panelt mutat („Sikeresen elküldve!” + a szerver üzenete + „Új üzenet / kérelem” gomb), hibánál mezőnként és összesítve jelzi a bajt, az írt szöveg megmarad.

## Új űrlap (pl. képbeküldés)

1. Worker: új bejegyzés a `KINDS` táblában (`src/forms.js`): `webhookEnv`, `fields` (ellenőrzők), `success`, `embed`. A body-olvasó már érti a `multipart/form-data`-t is, a fájlok a `files` listába kerülnek; a Discord-webhook multipart kérésben csatolmányt is tud fogadni (`files[0]`), ezt a `sendToDiscord` bővítésével lehet bekötni (típus-, méret- és képtartalom-ellenőrzéssel, a méretkorlát emeléssel az új típusra).
2. Oldal: `<form data-mfsz-form="az-uj-tipus" data-privacy-gate>` + `<div data-form-captcha></div>` + `forms.js` – a captcha, a visszajelzés és az adatkezelési kapu ugyanúgy működik.
3. Teszt: `test/forms.test.js` mintájára.

## Unban-kérelem követése és döntés

- A sikeres `POST /api/form/unban` válasza tartalmaz egy `ref` mezőt (`UB-` + 8 karakter, pl. `UB-7K3M9QXD`). A kliens a sikerpanelen megmutatja, másolható. A moderátorok ugyanezt látják az üzenet „Azonosító” mezőjében és láblécében.
- **Állapot a kérelmezőnek.** Ha be van állítva a `MOD_SECRET` (és a KV), a kérelemmel együtt egy követési rekord készül (`unban:<ref>` = `{ s: "pending", ts }`), és a Discord-üzenet szövegében megjelenik egy **📝 Állapot és megjegyzés a kérelmezőnek** (aláírt `verdict`) link. A moderátor a linken (GET: megerősítő űrlap, POST: mentés, azonos eredet kell) kiválasztja az állapotot (*Folyamatban / Kiegészítést kérünk / Elfogadva / Elutasítva*), és legfeljebb 500 karakternyi megjegyzést ír. Ezt a link bármikor újra megnyitható és módosítható.
- **Látszik a webhookon is.** Az unban-üzenet szövege mindig az aktuális állapotot mutatja (`🕓 Állapot: Folyamatban`, a döntés után pl. `⛔ Állapot: Elutasítva` + a megjegyzés idézetblokkban, a döntés időpontjával), mellette a döntés rögzítésének linkje. A beküldéskor a Worker `?wait=true`-val küldi az üzenetet, és a Discord által adott üzenetazonosítót (fórumszálnál a szál azonosítóját is, `thread_id`) a követési rekordba menti (`mid`, `tid`; ezek nem személyes adatok). A moderátor döntésekor a Worker (1) átírja az eredeti üzenetet (PATCH): a szöveget és a kártyát (embed) is: előbb lekéri az aktuális kártyát, majd a színét (folyamatban lila, kiegészítés sárga, elfogadva zöld, elutasítva piros), a címét (`⛔ Elutasítva · 📜 Új unban-kérelem`) és egy „Állapot” / „Moderátor megjegyzése” mezőt írja át, a kérelem szövege és a többi mező változatlan (ha a lekérés nem sikerül, csak a szöveg frissül; a fórumszál neve webhookkal nem módosítható), (2) rövid naplóüzenetet küld a szálba / csatornába (`📝 UB-…: Elutasítva – megjegyzés`), így az előzmény is megmarad. Mindkettő „best effort”: Discord-hiba esetén a döntés a KV-ban így is rögzül, és a moderátori oldal jelzi, hogy az üzenet nem frissült. Az `@` említések nem pingelnek (`allowed_mentions: { parse: [] }`). Régi rekordnál (üzenetazonosító nélkül) csak a naplóüzenet készül.
- **Lekérdezés.** A kérelmező a Szabályzat oldalon (`#unbanStatusCollapse`, a szakasz csak akkor jelenik meg, ha `ready.unbanStatus` igaz) beírja az azonosítót és megoldja a captchát: `POST /api/form/unban-status` `{ ref, captcha }` → `{ ok, ref, status, label, note, updated }` (a captcha `action`-je `unban-status`). A hibák: 422 érvénytelen azonosító, 403 captcha, 404 `not_found` (nincs rekord / lejárt), 503 ha nincs beállítva. Sebességkorlát helyett a captcha véd (nincs extra KV-írás); az azonosító véletlen, 30^8 lehetőségből.
- **Megjegyzés:** a moderátor megjegyzése a kérelmezőnek látszik, ezért ne tartalmazzon személyes adatot. A kliens csak szövegként jeleníti meg.
- **Adatvédelem:** az azonosító tisztán véletlen (`crypto.getRandomValues`), nem származik IP-ből, névből vagy időből. A rekord csak azonosítót, állapotot, megjegyzést és időbélyegeket tartalmaz (sem név, sem IP, sem a kérelem szövege nem kerül bele). TTL: függő állapotban 180 nap, döntés (elfogadva / elutasítva) után 90 nap. `MOD_SECRET` nélkül nincs követés: az unban-űrlap változatlanul működik, a lekérdezés 503-at ad, a config `ready.unbanStatus` hamis.
- **Szál fórumcsatornán:** ha az unban-webhook Discord-**fórum**csatornára mutat, állítsd be a `UNBAN_THREADS` változót `"on"`-ra (`wrangler.jsonc` `vars`), így minden kérelem külön szálat kap (`UB-… · Platform · felhasználónév`). Ha a webhook mégsem fórumra mutat, a Discord 400-zal válaszol, ilyenkor a Worker szál nélkül újraküldi, a kérelem nem vész el.

## Képbeküldés és közösségi galéria (alapból KI van kapcsolva)

Végpontok: `POST /api/form/image` (beküldés), `GET /api/gallery` (nyilvános lista), `GET|POST /api/mod/{approve|reject|remove|republish|delete|ban|lift|verdict}` (moderátori linkek). A galéria oldalon (`gallery.html`, `#kepbekuldes`) az űrlap **rejtett**, és csak akkor jelenik meg, ha a `/api/form/config` `ready.image` értéke igaz.

### Mit ad meg a beküldő?
`image` (**1–3 fájl**, PNG/JPEG/WebP, egyenként ≤ 4 MB, együtt ≤ 8 MB; többes `image` mező egy multipart kérésben), `category` (**kötelező**: outfits / events / politics / art, ezek a galéria szűrői), `nick` (becenév, ≤ 30), `caption` (leírás, ≤ 140), `link` (legfeljebb **egy** Reddit / Instagram / X hivatkozás), és három kötelező nyilatkozat: `sfw` (a kép és a link SFW), `rights` (saját/engedéllyel, mindenki beleegyezett), `consent` (közzététel). Plusz a szokásos: `privacy_read`, `captcha`, `fill_ms`, `website` (csalimező).

### Bekapcsolás (mind ingyenes)
1. Privát Discord-csatorna a moderátoroknak + webhook: `wrangler secret put DISCORD_WEBHOOK_IMAGE` (nincs közös tartalék-webhook).
2. Moderátori titok: `wrangler secret put MOD_SECRET` (**legalább 24 véletlen karakter**, pl. `openssl rand -hex 24`). Nélküle vagy rövid titokkal a funkció nem kapcsol be.
3. `wrangler.jsonc` → `vars`: `"IMAGE_SUBMISSIONS": "on"`. Kikapcsolás: töröld / `"off"`: a végpont 404, az űrlap eltűnik.
4. Kell a Turnstile (`TURNSTILE_SECRET`, `TURNSTILE_SITEKEY`) és a KV (`REDDIT_CACHE`, már megvan).

### Út a weboldalra
1. A beküldés a moderációs csatornára kerül: a kép **`SPOILER_`** melléklet (elhomályosítva, a moderátort nem éri váratlanul), mellette az adatok, az automatikus előszűrés eredménye és három aláírt link: **✅ Jóváhagyás**, **🗑️ Elutasítás**, **🚫 IP-tiltás**.
2. A link megerősítő oldalt nyit (GET semmit nem módosít), a „Megerősítem” gomb (POST, azonos eredet) hajtja végre.
3. **Jóváhagyás**: a beküldés bekerül a `gallery:index` listába, a Discord-üzenet átíródik (**↩️ Levétel**, **🚫 IP-tiltás**). **Elutasítás** (csak függő képre): a Discord-üzenet és a kép törlődik.
   - **Levétel**: a kép kikerül a listából, de a moderációs csatornán marad „levett” állapotban (`gallery:pend:<ref>`, `st: "held"`, 90 nap), az üzenet új linkjei: **♻️ Újrakihelyezés** (`republish`: visszakerül a listára), **🗑️ Törlés** (`delete`: végleges, a Discord-üzenet is törlődik; bármely állapotból használható), **🚫 IP-tiltás**.
   - **IP-tiltás** (`ban`): a moderátor 7 / 30 / 90 napot választ. A beküldő hálózati címének kulcsolt lenyomata (`HMAC-SHA256(MOD_SECRET, "mfsz-ban|" + IP)`, 32 hex) beküldéskor a `gallery:ip:<ref>` kulcsba kerül (90 nap), a tiltás a `ban:img:<hash>` kulcsban él (a TTL a tiltás hossza). A képbeküldés ezt ellenőrzi (`429 blocked`), a tiltott kép lekerül a galériáról (levett állapot), az üzenet **✅ Tiltás feloldása** (`lift`) linket kap. A nyers IP sehol nem tárolódik; ha a lenyomat már lejárt (90 nap), a képre nem adható tiltás. Törléskor a lenyomat is törlődik, kivéve aktív tiltásnál (hogy a feloldás menjen). A `MOD_SECRET` cseréje az összes meglévő tiltást és lenyomatot haszontalanná teszi.
4. A galéria `GET /api/gallery` listát olvas (elemenként `urls`: 1–3 Discord-CDN-URL) (10 percig gyorsítótárban; jóváhagyás után legfeljebb ennyi a késés), és a képeket a **Discord CDN-URL-jükkel** jeleníti meg. Új kártyák a statikus képek után, a Reddit-feed előtt jelennek meg, a kategória szerint szűrhetők; a hivatkozás a modál megfelelő gombjára kerül (Reddit / Instagram / X).
5. A Discord CDN-linkek lejárnak (`ex` paraméter, kb. 24 óra). A Worker ezért a webhook-üzenetet kérdezi le (`GET /webhooks/{id}/{token}/messages/{mid}`, bot nélkül), és az onnan kapott friss, aláírt URL-t adja ki; legfeljebb 12 óráig tárolja (`gallery:urls`, egyetlen KV-kulcs). **Ezt a Discord viselkedését nem tudtam éles környezetben kipróbálni**, ezért a kód csak akkor ad ki URL-t, ha az `ex` szerint még legalább 10 percig érvényes, és csak a Discord saját CDN-gazdáit fogadja el. Ha a képek egy nap után eltűnnének a galériából, itt kell keresni (naplózás: a Worker `gallery:urls` kulcsa üres marad).

### Szűrők (cp / NSFW ellen), rétegesen
Nincs tévedhetetlen automatikus szűrő, ezért a végső védelem mindig az **emberi jóváhagyás**: semmi nem kerül ki automatikusan.
1. **Nyilatkozatok**: kötelező SFW-, jogosultsági és hozzájárulási nyilatkozat (rögzítve az üzenetben).
2. **Szövegszűrő** (`src/moderation.js`): a becenév, a leírás és a link NSFW / gyermekvédelmi szempontból aggályos kifejezésekre (ékezet-, kis/nagybetű-, leet- és szétírás-kerülés ellen is) vizsgálva. Találatkor a beküldés nem megy tovább, nem tárolunk semmit a tartalomról.
3. **Letiltás**: gyermekvédelmi találat vagy képi „unsafe” azonnal, NSFW-találat 2 ismétlődésre 24 órára zárolja az IP-lenyomatot (`strike:img:<hash>`, a tartalmat nem tároljuk).
4. **Link-engedélyező lista**: csak reddit.com / redd.it / instagram.com / x.com (twitter.com), https, főoldal és követőparaméterek nélkül; egyetlen link.
5. **Tartalom alapú képellenőrzés + metaadat-törlés** (lásd `src/image.js`), szigorú méret- és felbontáskorlát, 2 beküldés / 30 perc / IP, captcha, adatkezelési kapu.
6. **Opcionális képi előszűrés** (alapból ki): `IMAGE_AI_SCREEN="on"` + a `wrangler.jsonc`-ban egy Workers AI binding (`"ai": { "binding": "AI" }`). Egy kis látásmodell (`@cf/llava-hf/llava-1.5-7b-hf`) ad SAFE/UNSAFE jelzést; „unsafe” esetén a beküldés elutasítva, különben csak tájékoztató jelzés a moderátornak. **Nem megbízható detektor**, és a Workers AI ingyenes napi keretét fogyasztja, ezért csak akkor kapcsold be, ha kell. Hibánál kihagyja.
7. **Discord és Cloudflare saját védelme**: a Discord a feltöltéseket szűri. Érdemes a Cloudflare irányítópultján bekapcsolni a **CSAM Scanning Tool**-t (Caching → Configuration), de az csak a saját zónán átmenő képeket látja, a Discord CDN-en lévőket nem. Valós gyermekvédelmi bejelentés esetén ne töröld azonnal bizonyíték nélkül, hanem jelentsd az illetékes hotline-nak (pl. a magyar Internet Hotline, az INHOPE tagja), és az eseményt a Discordnak is.

### Ingyenes keret
- A képek a Discordon vannak (nincs R2/Images), a Worker csak továbbít.
- KV-írás beküldésenként 1–2 (függő rekord, sebességkorlát), jóváhagyásonként 1–2, a lista frissítésenként legfeljebb 1. A gyorsítótár (`caches.default`, 10 perc) miatt a nyilvános lista kérései nagyrészt nem érik el a Workert. Egy kérés legfeljebb 20 Discord-lekérdezést indít (az ingyenes csomagban 50 alkérés/kérés a határ).
- CPU: a JPEG-képadat átvizsgálása natív `indexOf`-fal történik, hogy a 4 MB-os kép is beleférjen az ingyenes csomag rövid CPU-idejébe. Ha a Workers naplóban „exceeded CPU” hibát látsz képbeküldésnél, csökkentsd az `IMAGE_MAX_FILE`-t (`src/forms.js`).

### Moderáció
A webhook nem tud gombokat adni, ezért a linkek az üzenet szövegében vannak. Ne oszd meg a csatornát nem moderátorokkal: a linkeket bárki végrehajthatja, aki látja az üzenetet. A `MOD_SECRET` cseréje az összes nyitott linket érvényteleníti.

### Galériaposzt több képpel
- Egy poszt legfeljebb 3 képet tartalmazhat. A 3 kép egy Discord-üzenetben érkezik, így egy jóváhagyás/elutasítás/levétel az egész poszt sorsát dönti el.
- Mindegyik kép végigmegy a tartalom-ellenőrzésen és a metaadat-törlésen, és (ha be van kapcsolva) a képi előszűrésen: egyetlen „unsafe” az egész beküldést elutasítja.
- A galérián a poszt több képes kártyaként jelenik meg (mint a Reddit-posztok), a modálban lapozható. Ha a képek egyike sem tölthető be, a kártya eltűnik; ha a feloldott URL-ek bármelyike hibás vagy lejáró, a Worker az egész posztot kihagyja (félkész poszt nem jelenik meg).
- Ingyenes keret / CPU: a 8 MB-os összméretkorlát a Discord feltöltési korlátja és az ingyenes csomag CPU-ideje miatt van; ha a naplóban „exceeded CPU” hibát látsz, csökkentsd az `IMAGE_MAX_TOTAL` (`src/forms.js`) értékét.

## A Turnstile más végpontokon

Ugyanez a kulcspár védi a teszt-beküldést (`POST /api/submit`) és az üzemeltetői használati statisztika lekérését (`GET /api/stats/usage`, a `STATS_TOKEN` mellett) is: `public/captcha.js` (kliens) és `captchaGate` a `src/stats.js`-ben. Részletek: `docs/ANALYTICS.md`, „Nem vagyok robot”.
