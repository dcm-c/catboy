# Névtelen statisztika

Két, egymástól független rész: **(1) használati analitika** (mit használnak az oldalon és mennyi ideig) és **(2) az Értékteszt önkéntes, névtelen eredmény-beküldése** (később összehasonlítható közösségi statisztika). Süti és tartós azonosító nincs. A látogatóknak szóló tájékoztató: `/privacy#statisztika`; a számok: `/stats`.

## Üzembe helyezés

1. `npx wrangler deploy`. A `wrangler.jsonc` migrációja (`new_sqlite_classes: ["Stats"]`) magától létrehozza az SQLite-alapú Durable Objectet, külön adatbázist nem kell létrehozni.
2. A használati statisztika megtekintéséhez titok kell: `npx wrangler secret put STATS_TOKEN` (hosszú, véletlen szöveg). Nélküle a `/api/stats/usage` 503-at ad, a mérés és a közösségi összesítő így is működik.
3. Opcionális: `npx wrangler secret put STATS_SALT` (a kérésszám-korlát napi kivonatának sója; nincs rá szükség).
4. Megnézni: `/stats` oldal (a „Használati statisztika” blokkba a `STATS_TOKEN` értékét kell beírni).

**Előnézetek:** a `wrangler preview` / nem éles ágak buildje nem örökli az éles kötéseket, ezért a `wrangler.jsonc` `previews` blokkja megismétli a KV-t és a `STATS` Durable Objectet. A Durable Object előnézetenként külön tárhelyet kap (az éles adatot nem látja); a KV az élessel azonos névtér, mert a build hibaüzenete is ezt kérte (külön névtér: `wrangler kv namespace create`). Új kötés felvételekor a `previews` blokkba is be kell írni.

Helyi próbához a `wrangler dev` elég (a Durable Object helyben szimulált).

## Használati analitika (`public/analytics.js`)

- **Mit mér:** oldalmegnyitás, eszköztípus (`m`/`t`/`d` a képernyőszélességből), forrás-kategória (`direct`, `internal`, `reddit`, `discord`, `search`, `social`, `other`), **aktív idő** (csak ha az oldal előtérben van, és 30 mp mozdulatlanság után megáll), a **fókuszban lévő szakaszok** ideje (a nézet középső 40%-ában lévő szakasz), kattintások (név:címke), az oldalon töltött összes aktív idő sávja (<5 mp, <15, <60, <180, ennél több).
- **Szakaszok:** `data-an-section="azonosító"` vagy `id`-s `<section>`; emellett a `h2`/`h3`/`h4.card-title` címsorok alapján automatikusan (a szakasz/kártya azonosítója a címből készül). Programból: `MFSZAn.setView('azonosító')` (az értékteszt így jelzi, melyik fázisban van a látogató).
- **Események:** `data-an="név:címke"`, vagy automatikusan: belső hivatkozás (`link:<útvonal>`), külső hivatkozás (`kulso:<domain>`), `id`-s gomb (`gomb:<id>`); programból `MFSZAn.event(név, címke)`. A név és a címke csak `a-z0-9_.:-` lehet, a szerver mindent eldob, ami nem ilyen, így szabad szöveg nem kerülhet be.
- **Küldés:** `navigator.sendBeacon('/api/an')` JSON-nal (`text/plain`), az oldal indulásakor, 15 mpercenként (ha van új adat) és elhagyáskor. Oldalmegnyitásonként legfeljebb 150 jelzés.
- **Adatvédelem:** nincs süti és azonosító; a szerver nem tárol IP-t, User-Agentet, pontos időbélyeget. A kérésszám-korláthoz (jelzés: 90/perc, beküldés: 6/óra IP-nként) az IP-ből naponta változó, rövidített SHA-256 kivonat készül, ez **csak a Durable Object memóriájában** él. A „ne kövess” (DNT) és a Global Privacy Control jelzésre sem a kliens, sem a szerver nem mér. Kikapcsolás: `/privacy#statisztika` kapcsoló vagy a tájékoztató sáv „Kikapcsolom” gombja (`localStorage['mfsz-an'] = 'off'`).
- **Tájékoztató sáv:** első látogatáskor jelenik meg (a /privacy oldalon nem), „Rendben” / „Kikapcsolom” / „Részletek”.

## Tárolás (`src/stats.js`)

Durable Object `Stats`, egyetlen példány (`idFromName('global')`), SQLite táblák:

| Tábla | Tartalom |
|---|---|
| `usage_page` | nap + oldal + eszköz + forrás: megnyitás, aktív másodperc, időtartam-sávok |
| `usage_section` | nap + oldal + szakasz: látások, fókuszban töltött másodperc |
| `usage_event` | nap + oldal + esemény + címke: darabszám |
| `submissions` | az önkéntes teszt-beküldések: nap, tesztverzió, mód, megbízhatóság, őszinteség, kitöltési idő, pontszámok (JSON) |

Korlátok: a törzs legfeljebb 4 KB; napi legfeljebb 3000 új szakasz/esemény sor (a címkék burjánzása ellen); a használati sorok 400 nap után törlődnek; legfeljebb 50 000 beküldést őrzünk. A szerver minden mezőt ellenőriz és csak az ismert azonosítókat fogadja el (`cleanBeacon`, `cleanSubmission`); a tengely-, típus- és utált-érték-listák egyezését a `test/stats.test.js` ellenőrzi a teszt adataival, ezért **ha a tengelyek, típusok vagy utált értékek változnak (teszt-verzió növelése), a `src/stats.js` listáit is frissíteni kell**.

## Értékteszt-beküldés (`public/ertektest-stats.js`)

- Az eredményoldal alján megjelenő kártya: üres jelölőnégyzet (hozzájárulás), „Pontosan mit küldünk be?” előnézet, „Beküldés névtelenül” gomb (csak jelölés után aktív). Ugyanez a femboy-típus teszt eredményén is. Más megosztott eredményét nem lehet beküldeni, régebbi tesztverzióét sem.
- **Tartalom:** tengelypontszámok (−100…100), típus, megbízhatóság és őszinteség (0–100), tesztverzió és mód (`short` / `long` / `xlong` / `hlong` / `fem`), teljes kitöltési idő, ha van: utált értékek, előítélet-barométer, femboy-rész. **Nincs benne:** név, e-mail, kérdésenkénti válasz, csillagozott kérdések, megosztási kód, azonosító.
- **Törlés:** névtelen, ezért egyenként nem törölhető (ezt a hozzájárulási szöveg és a /privacy is kimondja).
- **Összehasonlítás:** `GET /api/stats/test` összesítőt ad (átlag + 10 sávos hisztogram tengelyenként, típus-eloszlás). A százalékot a böngésző számolja ki, ezért összehasonlítani beküldés nélkül is lehet. **K-anonimitás:** 20 beküldés alatt nem jelenik meg részlet; a 5 alatti típus-darabszámok „ritka típusok” közé olvadnak.

## Végpontok

| Végpont | Mi | Védelem |
|---|---|---|
| `POST /api/an` | használati jelzés | azonos eredet (Origin / Sec-Fetch-Site), DNT/GPC esetén 204 és eldobás, méret- és kérésszám-korlát |
| `POST /api/submit` | teszt-beküldés | azonos eredet, méret- és kérésszám-korlát |
| `GET /api/stats/test` | közösségi összesítő (nyilvános, 5 percig gyorsítótárazható) | k-anonimitás |
| `GET /api/stats/usage?days=N` | használati összesítő | `Authorization: Bearer <STATS_TOKEN>` |

## Teendők, ha bővül az oldal

- Új oldal: `analytics.js` betöltése, az útvonal felvétele a `PAGES` listába (`src/stats.js`) és a `PAGE_NAMES`-be (`public/stats.js`).
- Új mérendő elem: `data-an` / `data-an-section`, vagy `MFSZAn.event`.
- Az adatvédelmi tájékoztatót (`public/privacy.html`, 2. pont) akkor is frissíteni kell, ha új adatot kezdünk mérni.
- Ez a leírás nem jogi tanács: éles használat előtt érdemes jogilag is átnézetni a tájékoztatót és a hozzájárulási szövegeket.

## Hibakeresés

- `/stats` → „Állapot és hibakeresés”, vagy közvetlenül `GET /api/stats/health`: megmutatja, él-e a Worker, megvan-e a `STATS` kötés és a `STATS_TOKEN`, válaszol-e a Durable Object. A Worker a Durable Object hibáját is értelmes JSON-válaszként (503) adja vissza.
- A kliens szándékosan **nem** használ `credentials: 'omit'`-ot: a `workers.dev` előnézeti címek Cloudflare Access mögött lehetnek, ahol a süti nélküli kérés átirányítást kap, amit a böngésző „Failed to fetch”-ként jelez. Az oldal saját sütit nem állít be, így éles címen semmilyen süti nem megy el.
- Tartalomblokkolók és VPN-ek elvileg blokkolhatják a `/api/an`, `/api/stats/*` címeket; ilyenkor a beküldő kártya hálózati hibát jelez.
