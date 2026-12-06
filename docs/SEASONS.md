# Szezonális téma

Az oldal a magyar állami és a keresztény ünnepeken (valamint a Pride hónapban) finoman átszíneződik: ünnepi accent-színek, halvány
háttérátmenet, rajzolt díszlet (hulló elemek, díszsor, kártyaszegélyek, alsó sáv, sarokdísz) és egy rövid köszöntő. Nem minden ünnep kap teljes témát: néhányhoz csak az ige
(events.html) vagy a konzolban (F12) rejtett köszöntés tartozik. Nincs külső kérés, nincs követés, minden a böngészőben fut.

## Fájlok
| Fájl | Szerep |
|---|---|
| `public/season.js` | Ünnepnaptár (tiszta, tesztelt függvények, a böngészőben és Node-ban is fut): húsvét (nyugati és ortodox), mozgó ünnepek, állami ünnepek, Pride, prioritás, `seasonFor(date)`, `byId`, `verseSet(date)` |
| `public/season-theme.js` | Megjelenítés: `<html data-season>`, díszek, köszöntő-kártya, lábléc-kapcsoló, konzol-köszöntés. A `<head>`-ben, a `theme.js` után, szinkron töltődik (nincs színvillanás) |
| `public/season.css` | Az előbeállítások színei (`--pink`, `--blue`, `--bg-gradient`) világos és sötét témában, a díszek és a kártya stílusa |
| `public/data/verses-seasonal.json` | Ünnepi igék (Károli 1908), kulcsonként egy lista |
| `public/events-verse.js` | Az events.html igéje: a `verseSet` alapján választ fájlt és készletet |

## Mikor mi él (2026-os példa)
- **Teljes téma** (szín + dísz + köszöntő): újév, vízkereszt, farsang, virágvasárnap, húsvét (nyugati és ortodox), áldozócsütörtök,
  pünkösd, Úrnapja, március 15., május 1., **Pride hónap (június)**, Nagyboldogasszony, **augusztus 20.**, Márton-nap, advent,
  Mikulás, Luca-nap, karácsony, szilveszter.
- **Csendes** (`solemn`): hamvazószerda, nagycsütörtök–nagyszombat, október 23., reformáció, mindenszentek, halottak napja.
  Itt csak visszafogott szín, egy rövid mondat és egy **álló** sarokdísz van (lila lepelbe vont kereszt, lyukas zászló, Luther-rózsa, mécsesek és krizantém); mozgó dísz, hulló elem és szegélydísz nincs.
- **Csak szín, köszöntő nélkül** (`quiet`): a nagyböjt és a karácsonyi időszak napjai.
- Ha több ünnep esik egy napra, a magasabb prioritású nyer (az Úrnapja és a többi vallási/állami ünnep a Pride elé kerül), azonos
  prioritásnál a rövidebb időszak.
- A **Buzi** téma saját szivárványos világot hoz: ott az ünnepi téma szünetel.

## Téli díszlet (advent, Mikulás, karácsony)
Ezekhez az előbeállításokhoz (`PRESETS[...].winter`) összetettebb, rajzolt díszlet tartozik (a `<html>` elemen `data-season-winter`):
- **Hó:** puha fehér pelyhek és hatágú kristályok hullanak (nem emoji); a nagyobb pehely gyorsabb és élesebb (mélységhatás). Csökkentett mozgásnál és adattakarékos módban nem hullik.
- **Hótakaró** a képernyő alján (`#season-ground`), rajta két fenyőfa (csak széles képernyőn). Nem fogja el a kattintást, a lap alján extra térköz van.
- **Jégcsapok** a kártyákon (`.card`, `.custom-card`, `.highlight-box`, `.event-card-modern`): fent hósapka és befelé lógó jégcsapok, lent kifelé lógók (a `overflow: hidden` kártyákon a lenti levágódhat).
- **Fenyőfüzér** a navigáció alatt (bogyókkal, hóval).
- **Adventi koszorú** jobbra lent (`#season-wreath`): az első adventi vasárnaptól december 24-ig, annyi égő gyertyával, ahányadik hét van (`adventWeek`; 3. rózsaszín, a többi lila). Mikulás és Luca-nap alatt is látszik, szentestén mind a négy ég.
- A rajzok a `public/season/` mappában vannak (SVG: jégcsap hosszú és rövid, hósapka, hótakaró, füzér, fenyő, hópehely-kristály, a koszorú hátsó és elülső fele). **Ezeket a `tools/build-season-art.py` állítja elő** (rögzített véletlenmaggal, `python3 tools/build-season-art.py`), a szerkesztéshez ezt kell módosítani, nem a kész SVG-ket. A koszorú két rétege közé a `season-theme.js` rajzolja a gyertyákat és a lángokat az adventi héthez igazodva. A téli rajzok benne vannak az Életút offline listájában (`sw.js`), új téli fájlnál ott is fel kell venni.

## Rajzolt díszlet a többi ünnepen (`PRESETS[...].scene` és `.emblem`)
Az adventhez hasonlóan minden teljes témájú ünnep saját rajzokat kap (a `<html>` elemen `data-season-scene`), emoji nélkül:
- **Hulló / emelkedő elemek** (`<név>-sprites.svg`, négy 32x32-es mező egy lapon): húsvétkor tojás és cseresznyevirág-szirom, virágvasárnap levél és barka,
  Úrnapján rózsaszirom, május 1-jén tulipán és gyöngyvirág, Nagyboldogasszonykor liliomszirom és búzakalász, farsangkor szerpentin és konfetti, március 15-én kokárdaszalag,
  augusztus 20-án tűzijáték-szikra (villogva), áldozócsütörtökön felhő és toll (emelkedve), pünkösdkor láng és szikra (emelkedve), Pride hónapban szív (trans és szivárvány), Márton-napkor tölgylevél és szőlő, újévkor csillag és konfetti (villogva), vízkeresztkor csillag.
- **Díszsor** a navigáció alatt (`<név>-garland.svg`, 360x46, alul 8 egység tartalékkal): virágfüzér, zászlósor, csillagfüzér, lángnyelv-alakú zászlók, felhősor vagy szőlős-leveles inda.
- **Kártyaszegély**: a kártyák tetején a 3 px-es szegélyt takaró sáv (fű, szalag, felhő, láng, levél) a rajta ülő díszekkel (`<név>-cap.svg`), alul lógó virágok, szalagok, csillagok, lángnyelvek vagy szőlőfürtök (`<név>-hang.svg`). Ugyanazokra a kártyákra kerül, mint télen, és ugyanúgy kikapcsolt a levágó (`overflow: hidden`) kártyákon. A sapka rajza 96x36-os, 4-4 egység üres fejtérrel (`viewBox="0 -4 96 36"`), hogy a magas virágok és a lelógó zászlók csúcsa ne vágódjon le; a lenti dísz a következő kártya sapkája mögé kerül (z-index 2 < 3).
- **Alsó sáv** (`<név>-ground.svg`): rét virágokkal, szivárványos dombok, éjszakai város tűzijátékkal (újév, augusztus 20.), dűnék, parázsló dombok, felhőtenger, falevél-halom.
- **Sarokdísz** (`<név>-emblem.svg`, `#season-emblem`, jobbra lent, ahol advent idején a koszorú áll): húsvéti kosár csibével, barkaág, galamb a felhők fölött (áldozócsütörtök) és a lángnyelvek között (pünkösd), monstrancia rózsákkal (Úrnapja), kokárda (március 15.), címer tűzijátékkal (augusztus 20.), májusfa, Mária-csokor (liliom, búza, tizenkét csillag), Márton-napi lámpás, szivárványzászló, éjféli óra (újév), betlehemi csillag a három koronával, farsangi álarc. A sarokdíszek belső mozgása (lengés, lánglobbanás, villogás) magában az SVG-ben van, csökkentett mozgásnál megáll.
- Az **augusztus 20.** önálló előbeállítás (`allamalapitas`), az **október 23.** csendes (`forradalom`), a március 15. a `nemzeti`.
- Csökkentett mozgásnál és adattakarékos módban a hulló elemek elmaradnak, a díszlet és a sarokdísz álló képként marad. Nyomtatáskor semmi nem látszik.
- **A rajzokat a `tools/build-holiday-art.py` készíti** (rögzített véletlenmaggal: `python3 tools/build-holiday-art.py`, vagy egy-egy ünnepre: `... husvet`). Ott van a közös rajzkönyvtár (virágok, tojás, csillag, láng, szőlő, zászlócska, felhő) és az ünnepek leírása (`KITS`); a sarokdíszek külön függvények (`EMBLEMS`). A `season.css` ünnepenkénti változóblokkjait a `python3 tools/build-holiday-art.py --css` írja ki. A csempék `preserveAspectRatio="none"`-nal készülnek, mert a CSS `round` ismétlése kissé nyújtja őket, és így nem marad hézag közöttük.
- A kb. 100 rajz együtt ~1,4 MB, de oldalbetöltéskor csak az aktuális ünnep hat fájlja töltődik (a `sw.js` a használatkor tárolja őket, előre csak a téli rajzok vannak az Életút offline listájában).

## Ünnepi igék (events.html)
| Készlet (`verses-seasonal.json` kulcs) | Mikor |
|---|---|
| `nagyboj` | hamvazószerdától nagyszombatig |
| `husvet` | húsvétvasárnaptól pünkösd előtti szombatig |
| `punkosd` | pünkösdvasárnaptól a Szentháromság vasárnapjáig |
| `nagyboldogasszony` | augusztus 15. |
| `allamalapitas` | augusztus 20. |
| `nemzeti` | március 15. és október 23. |
| `mindenszentek` | november 1–2. |
| `krisztus-kiraly` | az advent előtti vasárnap |
| (`verses-advent.json`) | első adventtől vízkeresztig (a régi, változatlan fájl) |
| (`verses.json`) | az év többi napján |

Kipróbálás: `events.html?ige=husvet` (`advent`, `normal` és a fenti kulcsok).

## Kipróbálás és kikapcsolás
- Előnézet: `?unnep=husvet-hetfo`, `?unnep=pride`, `?unnep=punkosd` … (az azonosítók a `season.js`-ben), kikapcsolás: `?unnep=ki`,
  visszaállás: `?unnep=auto`. Az előnézet a munkamenet végéig marad, és semmit nem ment.
- A láblécben a **Ünnepi téma: be/ki** gomb tartósan kikapcsolja (localStorage: `mfsz-season`). A köszöntő munkamenetenként egyszer jelenik
  meg (sessionStorage: `mfsz-season-seen`, az előnézet: `mfsz-season-preview`); ezek csak a böngészőben maradnak.
- Automatikusan nincs dísz, ha a böngésző csökkentett mozgást kér (`prefers-reduced-motion`), adattakarékos módban van, vagy a Buzi téma aktív.

## Új ünnep / új ige hozzáadása
1. `season.js` `entries(y)`: egy `add(id, név, előbeállítás, fajta, kezdet, vég, {greeting, solemn, quiet})` sor.
2. Új előbeállítás: `PRESETS` + `html[data-season="..."]` szabály a `season.css`-ben (a teszt ellenőrzi, hogy minden használt előbeállításhoz van). A kiemelő színnek (`--s-a`) világos háttéren legalább 3,8:1 kontrasztot kell adnia; ha a sötét téma másik, világosabb árnyalatot kíván, azt `--s-a-dark` adja (a teszt mindkettőt ellenőrzi). Rajzolt díszlethez: `scene: true` és/vagy `emblem: true`, a rajzok leírása a `tools/build-holiday-art.py` `KITS`/`EMBLEMS` szótárában, majd `python3 tools/build-holiday-art.py` és `--css` (a teszt ellenőrzi, hogy minden rajz és blokk megvan).
3. Új ige: a `verses-seasonal.json` megfelelő kulcsa alá. **A szöveg Károli 1908**, szó szerint ellenőrizve (pl. szentiras.hu), a hivatkozás
   `Könyv fejezet:vers` alakú. A teszt ellenőrzi a szerkezetet és az idézőjeleket.
4. Ha a `season.js`, a `season-theme.js` vagy a `season.css` változik, a `public/sw.js` `VERSION` értékét is növeld (ezek az Életút offline listájában vannak).
