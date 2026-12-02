// =========================================================
// ÉLETÚT – megosztható eredménykártya (PNG)
//
// Adatvédelem: a kártya kizárólag a böngészőben készül (SVG → canvas → PNG), semmit nem küldünk szerverre és nem hívunk külső
// szolgáltatást. A képen csak az életút végének címe, rövid szövege és a játékstatisztika áll; a játékos neve csak akkor,
// ha a játékos kifejezetten kéri (alapból rejtett). A PNG-be nem kerül metaadat, link vagy azonosító: csak a „femboy.hu/eletut” felirat.
// =========================================================
(function (root) {
    'use strict';

    var W = 1080, H = 1350;
    var FONT = '"Nunito", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

    // Szöveg tördelése megadott szélességre; a mérő függvényt kívülről kapja, így tesztelhető canvas nélkül is
    function wrap(text, maxWidth, measure, maxLines) {
        var words = String(text || '').split(/\s+/).filter(Boolean), lines = [], cur = '';
        for (var i = 0; i < words.length; i++) {
            var next = cur ? cur + ' ' + words[i] : words[i];
            if (cur && measure(next) > maxWidth) { lines.push(cur); cur = words[i]; } else cur = next;
        }
        if (cur) lines.push(cur);
        if (maxLines && lines.length > maxLines) {
            lines = lines.slice(0, maxLines);
            var last = lines[maxLines - 1];
            while (last.length > 1 && measure(last + '…') > maxWidth) last = last.slice(0, -1);
            lines[maxLines - 1] = last.replace(/[\s,.;:]+$/, '') + '…';
        }
        return lines;
    }

    function rrect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    // A jelenet SVG-jét képpé alakítja. Csak a saját, kiszűrt jelenet-SVG-t kapja, külső erőforrást nem tölt be.
    function svgToImage(svgMarkup) {
        return new Promise(function (resolve, reject) {
            var svg = String(svgMarkup || '');
            if (!/^<svg[\s>]/.test(svg)) { reject(new Error('nincs jelenet')); return; }
            if (!/xmlns=/.test(svg.slice(0, 200))) svg = svg.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"');
            // Az animációkhoz tartozó „rejtett kezdőállapot” itt nem kell: statikus kép készül
            var blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
            var url = URL.createObjectURL(blob);
            var img = new Image();
            img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('a jelenet nem rajzolható')); };
            img.src = url;
        });
    }

    // opts: { svg, title, text, stats: [[címke, érték]…], name (opcionális), kicker }
    function draw(ctx, img, opts) {
        var title = String(opts.title || ''), stats = (opts.stats || []).slice(0, 6);
        var pad = 56;

        // Háttér: pasztell átmenet
        var bg = ctx.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, '#ffe3ee'); bg.addColorStop(0.55, '#f1e6ff'); bg.addColorStop(1, '#dff3ff');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        // Kártya
        ctx.save();
        ctx.shadowColor = 'rgba(120, 90, 160, .22)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
        ctx.fillStyle = '#ffffff';
        rrect(ctx, 40, 40, W - 80, H - 80, 44);
        ctx.fill();
        ctx.restore();

        // Jelenet (400×240 arányban), lekerekítve
        var ax = pad + 8, ay = 116, aw = W - 2 * (pad + 8), ah = Math.round(aw * 240 / 400);
        ctx.save();
        rrect(ctx, ax, ay, aw, ah, 30);
        ctx.clip();
        if (img) ctx.drawImage(img, ax, ay, aw, ah);
        else { ctx.fillStyle = '#f5d9ea'; ctx.fillRect(ax, ay, aw, ah); }
        ctx.restore();
        ctx.lineWidth = 4; ctx.strokeStyle = '#f5a9b8';
        rrect(ctx, ax, ay, aw, ah, 30);
        ctx.stroke();

        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        // Fejléc
        ctx.fillStyle = '#b25a7a';
        ctx.font = '800 30px ' + FONT;
        ctx.fillText(String(opts.kicker || 'PASZTELL ÉLETÚT'), W / 2, 90);

        // Cím (legfeljebb 2 sor, a hosszabb kisebb betűvel)
        var y = ay + ah + 78;
        var size = 64;
        ctx.fillStyle = '#3b2d4f';
        var tl;
        for (;;) {
            ctx.font = '900 ' + size + 'px ' + FONT;
            tl = wrap(title, W - 2 * pad - 20, function (s) { return ctx.measureText(s).width; }, 2);
            if (tl.length <= 2 && !/…$/.test(tl[tl.length - 1] || '') || size <= 40) break;
            size -= 4;
        }
        tl.forEach(function (line, i) { ctx.fillText(line, W / 2, y + i * (size + 8)); });
        y += (tl.length - 1) * (size + 8);

        // Név (csak ha a játékos kéri)
        if (opts.name) {
            y += 52;
            ctx.fillStyle = '#7a5f93';
            ctx.font = '700 34px ' + FONT;
            var nm = wrap(opts.name + ' története', W - 2 * pad, function (s) { return ctx.measureText(s).width; }, 1)[0];
            ctx.fillText(nm, W / 2, y);
        }

        // Rövid szöveg (3 sor)
        if (opts.text) {
            y += 54;
            ctx.fillStyle = '#5a4a72';
            ctx.font = '500 30px ' + FONT;
            var lines = wrap(opts.text, W - 2 * pad - 40, function (s) { return ctx.measureText(s).width; }, 3);
            lines.forEach(function (line, i) { ctx.fillText(line, W / 2, y + i * 42); });
            y += (lines.length - 1) * 42;
        }

        // Statisztika: 4 oszlop
        if (stats.length) {
            y += 34;
            var cols = 3, gap = 16, bw = Math.floor((W - 2 * pad - gap * (cols - 1)) / cols), bh = 104;
            stats.forEach(function (s, i) {
                var cx = pad + (i % cols) * (bw + gap), cy = y + Math.floor(i / cols) * (bh + gap);
                ctx.fillStyle = '#fbf3fa';
                rrect(ctx, cx, cy, bw, bh, 20); ctx.fill();
                ctx.lineWidth = 3; ctx.strokeStyle = '#efd3e4'; rrect(ctx, cx, cy, bw, bh, 20); ctx.stroke();
                ctx.fillStyle = '#8a7a9c'; ctx.font = '600 24px ' + FONT;
                var lab = wrap(String(s[0]), bw - 16, function (t) { return ctx.measureText(t).width; }, 1)[0] || '';
                ctx.fillText(lab, cx + bw / 2, cy + 38);
                ctx.fillStyle = '#3b2d4f'; ctx.font = '800 34px ' + FONT;
                var val = wrap(String(s[1]), bw - 16, function (t) { return ctx.measureText(t).width; }, 1)[0] || '';
                ctx.fillText(val, cx + bw / 2, cy + 80);
            });
        }

        // Lábléc
        ctx.fillStyle = '#b25a7a';
        ctx.font = '800 32px ' + FONT;
        ctx.fillText('femboy.hu/eletut', W / 2, H - 78);
    }

    function render(opts) {
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var ctx = cv.getContext('2d');
        return svgToImage(opts.svg).catch(function () { return null; }).then(function (img) {
            draw(ctx, img, opts);
            return cv;
        });
    }

    root.MFSZEletutCard = { WIDTH: W, HEIGHT: H, wrap: wrap, draw: draw, render: render, svgToImage: svgToImage };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.MFSZEletutCard;
})(typeof window !== 'undefined' ? window : globalThis);
