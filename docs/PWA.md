# Telepíthető, offline Életút (PWA) és saját tárolású könyvtárak

## Mit tud
- Az **Életút** (`/eletut`) mobilon vagy gépen **kezdőképernyőre telepíthető**, és **kapcsolat nélkül is játszható**.
  A játék csupa statikus fájl, a mentés a böngésző `localStorage`-ében él (a szolgáltatás-munkás ehhez nem nyúl).
- Telepítés: Chrome/Edge/Android: az oldalon megjelenő „📲 Telepítés a kezdőképernyőre” gomb (vagy a böngésző menüje).
  iPhone/iPad: Safariban Megosztás → „Főképernyőhöz adás” (iOS nem ad telepítési kérést, az oldal ezt írja ki).
- Offline az oldalak közül csak az Életút és a hozzá tartozó közös fájlok (navbar, lábléc, stílusok, könyvtárak) érhetők el. Amit
  korábban megnyitottál, az is megvan a gyorsítótárban; ami nincs, azt az `/offline` oldal pótolja.

## Fájlok
| Fájl | Szerep |
|---|---|
| `public/manifest.webmanifest` | Név, ikonok, `start_url: /eletut`, `display: standalone`, `scope: /` |
| `public/sw.js` | A szolgáltatás-munkás (előgyorsítótár, hálózat-először / frissítés-közben stratégiák) |
| `public/eletut-pwa.js` | Regisztráció, Telepítés gomb, offline jelzés (csak az Életút oldalon fut) |
| `public/offline.html` | A nem eltárolt oldalak helyett megjelenő oldal (noindex) |
| `public/icons/` | 192/512 px ikon, maszkolható ikon, iOS ikon (`node tools/build-pwa-icons.js`) |
| `public/_headers` | `/sw.js`: no-cache; CSP: `worker-src 'self'; manifest-src 'self'` |

## Hogyan működik a gyorsítótár
- Telepítéskor a `PRECACHE` lista fájljait letölti (mindent vagy semmit). Csak sikeres (200), azonos származású, nem `no-store`
  válasz kerül a tárolóba; oldalnavigációnál az átirányított válasz sem.
- `/api/*` és minden nem-GET kérés (űrlapok, statisztika) **mindig a hálózaton** megy.
- Oldalak, js, css: előbb a hálózat (4 mp-es időkorláttal), különben a tárolt másolat. A frissítés tehát azonnal megjelenik.
- `/vendor`, `/imgs`, `/icons`: a tárolt másolat azonnal, háttérben frissítve.
- **Új fájl az Életútba?** Vedd fel a `public/sw.js` `PRECACHE` listájába (a teszt jelez, ha egy az `eletut.html`-ben hivatkozott
  fájl hiányzik). Nagyobb változtatásnál növeld a `VERSION`-t: a régi gyorsítótár törlődik.
- **Kényszerített leállítás**, ha valami félremegy: a `sw.js` tartalmát cseréld egy olyanra, ami `self.registration.unregister()`-t
  hív és törli a `caches`-t; a böngészők a következő látogatáskor frissítik.

## Saját tárolású könyvtárak (`public/vendor/`)
A Bootstrap 5.3.3, a Font Awesome 6.5.2, a Chart.js 3.9.1 és a Quicksand betű az oldalról töltődik (nincs külső CDN). Ezért:
gyorsabb, offline is megy, nincs külső kérés a látogatók IP-jével, és a CSP-ben nincs CDN. A Font Awesome csak a használt ikonokra van
szűkítve (~80 ikon, pár tíz KB a ~1,5 MB helyett). **Új ikon** használatához futtasd újra a `tools/build-vendor.py`-t (a docstringje
leírja, honnan kell letölteni a hivatalos kiadásokat); a teszt jelez, ha egy ikon hiányzik. A `/fovi` oldal a Tailwind CDN-t és a Google Fontsot
továbbra is külsőből tölti (ott nincs offline támogatás).

## Képek
A galéria nagy képei, a zászló és a mod-kép WebP-ben vannak. Az `og-mfsz.jpg` szándékosan JPG marad (a közösségi oldalak előnézete).
