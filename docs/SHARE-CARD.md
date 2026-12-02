# Életút eredménykártya

A játék végén (`#el-end`) a játékos PNG-képet tölthet le vagy oszthat meg. Fájlok: `public/eletut-card.js` (rajzolás), `public/eletut.js` (`cardOpts`, `renderCard`, `downloadCard`, `shareCard`), `test/eletut-card.test.js`.

## Működés
1. A befejező jelenet SVG-jét (`#el-end-art svg`) blob-URL-en át `Image`-be töltjük, majd 1080×1350-es canvasra rajzoljuk a címmel, a fix alcímmel és a statisztikával.
2. Letöltés: `canvas.toBlob` → `<a download>`. Megosztás: Web Share API fájlokkal, ha nincs, letöltés.

## Adatvédelmi szabályok (teszt őrzi)
- Minden a böngészőben történik; a modul nem hív hálózatot, nem használ tárhelyet, nincs benne külső URL.
- A képen nincs link, azonosító, metaadat; csak a `femboy.hu/eletut` felirat.
- A játékos neve alapból rejtett, csak a „A nevem is legyen a képen” pipával kerül rá.
- A befejezés hosszú szövege a nevet is tartalmazza, ezért a képre nem kerül.
- A megosztáshoz nem csatolunk `#r=` linket, mert az a nevet is hordozza.
- Nincs hozzá analitika-esemény.

## Miért nincs egyedi `og:image` az eredményekhez
A megosztott link az eredményt a `#` utáni részben viseli, amit a böngésző nem küld el a szervernek, így egy előnézeti képet generáló Worker nem látná. Ha az eredményt a keresési részbe (`?r=`) tennénk, az eredmény (és a név) bekerülne a szerver- és CDN-naplókba, ezt adatvédelmi okból nem tesszük. Az előnézet marad az általános `og-mfsz.jpg`; a személyes megosztásra a letölthető kártya szolgál.
