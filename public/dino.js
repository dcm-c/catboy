// =========================================================
// DINÓS MINIJÁTÉK a 404 és az offline oldalra: egy femboy fiú futkos, és tárgyakat kell átugrálni.
// Egyszínű (a <canvas> szövegszínével rajzol, így világos és sötét témán is jó), nincs mentés, nincs hálózat.
// Irányítás: szóköz / felfelé nyíl / koppintás = ugrás (és újraindítás is).
// A rajzok egyszerű szöveges "pixelképek": a # a festett pont, a . az üres.
// =========================================================
(function () {
    'use strict';

    var canvas = document.getElementById('dino');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');

    var W = canvas.width, H = canvas.height;
    var GROUND = H - 20;      // a talaj vonala (y)
    var PX = 3;               // egy pixelkép-pont mérete

    // A fiú két lépésképe (a fej, a masni és a szoknya adja a hangulatot)
    var BODY = [
        '......##.##.',
        '.......###..',
        '......##.##.',
        '..########..',
        '.##########.',
        '.##......##.',
        '.#..#..#..#.',
        '.#........#.',
        '..#......#..',
        '....####....',
        '...######...',
        '..########..',
        '..#.####.#..',
        '....####....',
        '..########..',
        '.##########.',
    ];
    var LEGS = [
        ['...#....#...', '...#....#...', '...##...##..'],
        ['....#.#.....', '...#...#....', '..##...##...'],
    ];

    // Akadályok: doboz, virágcserép, könyvkupac
    var THINGS = [
        ['########', '#......#', '#..##..#', '#..##..#', '#......#', '########'],
        ['..#.#...', '.#.#.#..', '..###...', '.#####..', '.#...#..', '..###...'],
        ['.#######.', '#########', '..#####..', '.#######.', '#########'],
    ];

    var ROWS = BODY.length + 3;   // a fiú magassága pixelképben (test + láb)
    var GRAVITY = 0.6;
    // Az ugrás csúcsa úgy van méretezve, hogy a fiú feje a vászon tetején belül maradjon (nem lóg ki a keretből)
    var JUMP_V = Math.sqrt(2 * GRAVITY * (GROUND - ROWS * PX - 8));
    var best = 0;
    var s;   // a játék állapota

    function reset() {
        s = { y: 0, vy: 0, t: 0, dist: 0, speed: 5, obs: [], next: 300, dead: false, started: false, last: 0 };
    }

    function draw(rows, x, y) {
        for (var r = 0; r < rows.length; r++)
            for (var c = 0; c < rows[r].length; c++)
                if (rows[r][c] === '#') ctx.fillRect(Math.round(x + c * PX), Math.round(y + r * PX), PX, PX);
    }

    function jump() {
        if (s.dead) {                                        // röviden várunk, hogy a pánikszerű nyomogatás ne indítsa újra
            if (Date.now() - s.deadAt > 400) { reset(); s.started = true; }
            return;
        }
        s.started = true;
        if (s.y === 0) s.vy = JUMP_V;
    }

    function update(k) {
        s.t += k;
        s.dist += s.speed * k;
        s.speed = 5 + s.dist / 2500;                         // lassan gyorsul
        s.vy -= GRAVITY * k;                                     // gravitáció
        s.y = Math.max(0, s.y + s.vy * k);
        if (s.y === 0 && s.vy < 0) s.vy = 0;

        for (var i = 0; i < s.obs.length; i++) s.obs[i].x -= s.speed * k;
        if (s.obs.length && s.obs[0].x < -40) s.obs.shift();
        s.next -= s.speed * k;
        if (s.next <= 0) {                                   // új akadály jobbról, véletlen távolságra (mindig átugorható)
            var rows = THINGS[Math.floor(Math.random() * THINGS.length)];
            s.obs.push({ x: W + 10, rows: rows, w: rows[0].length * PX, h: rows.length * PX });
            s.next = 240 + Math.random() * 260 + s.speed * 12;
        }

        // ütközés: a fiú téglalapja (kicsit kisebb, hogy ne legyen méltánytalan) és az akadályok
        var px = 30, pw = 12 * PX - 8, ph = ROWS * PX - 6, pbottom = GROUND - s.y;
        for (var j = 0; j < s.obs.length; j++) {
            var o = s.obs[j];
            if (px + pw - 4 > o.x + 3 && px + 4 < o.x + o.w - 3 && pbottom > GROUND - o.h + 3) {
                s.dead = true; s.deadAt = Date.now();
                best = Math.max(best, Math.floor(s.dist / 10));
            }
        }
    }

    function render() {
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = getComputedStyle(canvas).color;      // a színt a környezet adja (világos/sötét)
        ctx.font = '14px monospace';
        ctx.fillRect(0, GROUND + 1, W, 2);                   // talaj
        for (var g = 0; g < 14; g++) ctx.fillRect(((g * 97 - s.dist * 0.6) % W + W) % W, GROUND + 8, 6, 2);   // talajfoltok (mozgás érzete)

        var legs = LEGS[s.y > 0 || s.dead ? 0 : Math.floor(s.t / 6) % 2];
        draw(BODY.concat(legs), 30, GROUND - s.y - ROWS * PX);
        for (var i = 0; i < s.obs.length; i++) draw(s.obs[i].rows, s.obs[i].x, GROUND - s.obs[i].h);

        ctx.textAlign = 'right';
        ctx.fillText('HI ' + pad(best) + '  ' + pad(Math.floor(s.dist / 10)), W - 10, 20);
        ctx.textAlign = 'center';
        if (!s.started) ctx.fillText('Szóköz vagy koppintás: indítás', W / 2, 60);
        if (s.dead) ctx.fillText('Vége! Szóköz vagy koppintás: újra', W / 2, 60);
    }

    function pad(n) { return ('0000' + n).slice(-5); }

    function frame(now) {
        var k = Math.min((now - (s.last || now)) / 16.67, 3);   // a lépés az eltelt időhöz igazodik (120 Hz-es kijelzőn sem gyorsabb)
        s.last = now;
        if (s.started && !s.dead) update(k);
        render();
        requestAnimationFrame(frame);
    }

    document.addEventListener('keydown', function (e) {
        if (e.key !== ' ' && e.key !== 'ArrowUp') return;
        if (/^(A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;   // a linkeket és gombokat nem zavarjuk
        e.preventDefault();                                                         // a szóköz ne görgesse az oldalt
        jump();
    });
    canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); jump(); });

    reset();
    requestAnimationFrame(frame);
})();
