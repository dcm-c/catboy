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
- **Token-kötés:** a Turnstile-token az oldal hosztnevéhez és az űrlaphoz (`action`) van kötve: más oldalról vagy másik űrlapról nem használható fel.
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

## Unban-kérelem követése

- A sikeres `POST /api/form/unban` válasza tartalmaz egy `ref` mezőt (`UB-` + 8 karakter, pl. `UB-7K3M9QXD`). A kliens a sikerpanelen megmutatja, másolható. A moderátorok ugyanezt látják az üzenet „Azonosító” mezőjében és láblécében, így a kérelmező hivatkozhat rá.
- **Adatvédelem:** az azonosító tisztán véletlen (`crypto.getRandomValues`), nem származik IP-ből, névből vagy időből, és a Worker nem tárolja sehol. Nincs állapotlekérdezés (ahhoz tárolni kellene a kérelmezőhöz kötve); a döntésről a moderátorok értesítenek.
- **Szál fórumcsatornán:** ha az unban-webhook Discord-**fórum**csatornára mutat, állítsd be a `UNBAN_THREADS` változót `"on"`-ra (`wrangler.jsonc` `vars`), így minden kérelem külön szálat kap (`UB-… · Platform · felhasználónév`). Ha a webhook mégsem fórumra mutat, a Discord 400-zal válaszol, ilyenkor a Worker szál nélkül újraküldi, a kérelem nem vész el.
