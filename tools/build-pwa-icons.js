// A PWA-ikonok előállítása (public/icons/). Futtatás: node tools/build-pwa-icons.js
// Kell hozzá a `playwright` csomag (nem része a repó függőségeinek, csak az ikonok újragenerálásához kell) és egy emoji betűtípus.
// (Az eredményt a repóban Pillow-val 256 színre kvantáltuk, 245 KB -> 36 KB: Image.quantize(256, dither=NONE).)
// Az ikon: pasztell átmenet + 🎀. A "maskable" változatban a motívum a biztonságos zónán (középső 60%) belül marad,
// hogy a rendszer bármilyen maszkja (kör, lekerekített négyzet) levághassa a szélét.
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, '..', 'public', 'icons');

const page = (size, emojiPct, rounded) => `<!doctype html><meta charset=utf-8><style>
html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden}
body{display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#f5a9b8 0%,#ffd9e2 45%,#bfe9fb 100%);${rounded ? 'border-radius:22%;' : ''}}
span{font-size:${Math.round(size * emojiPct)}px;line-height:1;font-family:"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif;filter:drop-shadow(0 ${Math.round(size * 0.015)}px ${Math.round(size * 0.03)}px rgba(120,60,90,.25))}
</style><span>🎀</span>`;

(async () => {
    const b = await chromium.launch();
    const jobs = [
        ['icon-192.png', 192, 0.62, false],
        ['icon-512.png', 512, 0.62, false],
        ['icon-maskable-512.png', 512, 0.5, false],     // teljes felületű háttér, kisebb motívum
        ['apple-touch-icon.png', 180, 0.62, false],      // iOS maga kerekíti
    ];
    for (const [name, size, pct, rounded] of jobs) {
        const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
        await p.setContent(page(size, pct, rounded));
        await p.waitForTimeout(300);
        await p.screenshot({ path: path.join(OUT, name), omitBackground: false });
        await p.close();
    }
    await b.close();
})();
