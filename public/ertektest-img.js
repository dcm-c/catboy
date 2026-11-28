// =========================================================
// ÉRTÉKTEST - kategóriánkénti eredménykép (canvas, 1080 × 1350)
// Négy kép: Értékrend-térkép, Utált értékek, Előítélet-barométer, Megbízhatóság. Mindegyik letölthető és megosztható.
// Emoji-mentes, determinisztikus vektoros kirajzolás: böngészők között és Node tesztkörnyezetben sem törik el.
// =========================================================
(function (root) {
    'use strict';

    var data = (typeof module !== 'undefined' && module.exports) ? require('./ertektest-data.js') : root.MFSZErtek.data;
    var core = (typeof module !== 'undefined' && module.exports) ? require('./ertektest-core.js') : root.MFSZErtek.core;

    var W = 1080, H = 1350, PAD = 52;
    var FONT = '"Quicksand", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
    var C = {
        bgTop: '#f6f7fb', bgBot: '#edf0f7',
        card: '#ffffff', cardAlt: '#f8f9fc',
        border: '#dde2ee', divider: '#e6eaf3', shadow: 'rgba(20, 24, 48, .06)',
        ink: '#171926', soft: '#5a607a', muted: '#858ba6',
        blue: '#0284c7', blueSoft: '#e0f2fe', blueTrack: '#7dd3fc',
        pink: '#db2777', pinkSoft: '#fce7f3', pinkTrack: '#f9a8d4',
        track: '#eaedf5', white: '#ffffff',
        good: '#15803d', goodSoft: '#dcfce7',
        mid: '#b45309', midSoft: '#fef3c7',
        bad: '#dc2626', badSoft: '#fee2e2',
        stripe: ['#5bcefa', '#f5a9b8', '#e2e8f0', '#f5a9b8', '#5bcefa']
    };
    var LEVEL_COLOR = [C.bad, C.mid, C.good];
    var LEVEL_BG = [C.badSoft, C.midSoft, C.goodSoft];

    function font(px, weight) { return (weight || 600) + ' ' + (px || 24) + 'px ' + FONT; }

    function resetCtx(ctx) {
        if (ctx.clearRect) ctx.clearRect(0, 0, W, H);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'miter';
        ctx.lineWidth = 1;
        ctx.globalAlpha = 1;
    }

    function rrect(ctx, x, y, w, h, r) {
        r = Math.max(0, Math.min(r, w / 2, h / 2));
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y, x + w, y + r, r);
        ctx.lineTo(x + w, y + h - r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.lineTo(x + r, y + h);
        ctx.arcTo(x, y + h, x, y + h - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
    }
    function fillRR(ctx, x, y, w, h, r, fill) {
        if (w <= 0 || h <= 0) return;
        rrect(ctx, x, y, w, h, r);
        ctx.fillStyle = fill;
        ctx.fill();
    }
    function strokeRR(ctx, x, y, w, h, r, stroke, lw) {
        if (w <= 0 || h <= 0) return;
        rrect(ctx, x, y, w, h, r);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw || 1.5;
        ctx.stroke();
    }
    function panel(ctx, x, y, w, h, r, fill) {
        fillRR(ctx, x, y + 4, w, h, r || 22, C.shadow);
        fillRR(ctx, x, y, w, h, r || 22, fill || C.card);
        strokeRR(ctx, x, y, w, h, r || 22, C.border, 1.5);
    }
    function hGrad(ctx, x, w, c1, c2) {
        var g = ctx.createLinearGradient(x, 0, x + Math.max(1, w), 0);
        g.addColorStop(0, c1);
        g.addColorStop(1, c2);
        return g;
    }

    function text(ctx, str, x, y, px, weight, color, align) {
        ctx.font = font(px, weight);
        ctx.fillStyle = color || C.ink;
        ctx.textAlign = align || 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(String(str), x, y);
    }
    function measure(ctx, str, px, weight) {
        ctx.font = font(px, weight);
        return ctx.measureText(String(str)).width;
    }
    // Egyetlen sorra illesztett szöveg: sosem csonkol és sosem lóg ki maxW-ből
    function fitText(ctx, str, x, y, maxW, px, weight, color, align, minPx) {
        var s = String(str), size = px, lo = minPx || 13;
        while (size > lo && measure(ctx, s, size, weight) > maxW) size -= 1;
        text(ctx, s, x, y, size, weight, color, align);
        return size;
    }
    // Sortörés: a sorokat visszaadja (legfeljebb maxLines, a végén kihagyással)
    function wrap(ctx, str, maxW, px, weight, maxLines) {
        ctx.font = font(px || 24, weight || 600);
        var words = String(str).split(/\s+/).filter(Boolean), lines = [], cur = '';
        words.forEach(function (w) {
            var t = cur ? cur + ' ' + w : w;
            if (ctx.measureText(t).width <= maxW || !cur) cur = t;
            else { lines.push(cur); cur = w; }
        });
        if (cur) lines.push(cur);
        if (maxLines && lines.length > maxLines) {
            lines = lines.slice(0, maxLines);
            lines[maxLines - 1] = lines[maxLines - 1].replace(/[\s,.;:]*$/, '') + '…';
        }
        return lines;
    }
    function paragraph(ctx, str, x, y, maxW, px, weight, color, lineH, maxLines, align) {
        var lines = wrap(ctx, str, maxW, px, weight, maxLines);
        lines.forEach(function (l, i) { text(ctx, l, x, y + i * lineH, px, weight, color, align); });
        return lines.length;
    }
    function pill(ctx, x, y, str, px, bg, fg, align, maxW, border) {
        var s = String(str), size = px;
        while (maxW && size > 13 && measure(ctx, s, size, 700) + size * 1.4 > maxW) size -= 1;
        var w = measure(ctx, s, size, 700) + size * 1.4;
        var h = Math.round(px * 1.72);
        var left = align === 'center' ? x - w / 2 : (align === 'right' ? x - w : x);
        fillRR(ctx, left, y, w, h, h / 2, bg);
        if (border) strokeRR(ctx, left, y, w, h, h / 2, border, 1.5);
        text(ctx, s, left + w / 2, y + Math.round(h * 0.67), size, 700, fg || C.white, 'center');
        return { x: left, w: w, h: h };
    }

    function frame(ctx, kicker, version) {
        resetCtx(ctx);
        var g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, C.bgTop);
        g.addColorStop(1, C.bgBot);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);

        // Vékony márka-akcentus a felső élen
        var seg = W / C.stripe.length;
        C.stripe.forEach(function (c, i) { ctx.fillStyle = c; ctx.fillRect(i * seg, 0, seg + 1, 7); });

        // Fejléc
        fillRR(ctx, PAD, 38, 10, 26, 5, hGrad(ctx, PAD, 10, C.blue, C.pink));
        text(ctx, 'ÉRTÉKTEST', PAD + 20, 58, 22, 800, C.ink);
        text(ctx, '·  MFSZ', PAD + 148, 58, 20, 700, C.muted);
        pill(ctx, W - PAD, 33, kicker, 17, C.white, C.soft, 'right', 360, C.border);

        // Lábléc
        ctx.fillStyle = C.divider;
        ctx.fillRect(PAD, H - 58, W - 2 * PAD, 1.5);
        text(ctx, 'femboy.hu/ertektest  ·  v' + version + '  ·  szórakoztató teszt, nem tudományos mérés', W / 2, H - 26, 18, 600, C.muted, 'center');
    }

    function level(rel, a) { return rel && rel.axes && a in rel.axes ? rel.axes[a] : null; }
    function scoreColor(score) { return score >= 58 ? C.bad : score <= 42 ? C.blue : C.mid; }

    // ---------- 1. Értékrend-térkép ----------
    function drawValues(ctx, r, defs) {
        frame(ctx, 'ÉRTÉKREND-TÉRKÉP', r.ver || data.VERSION);
        var ar = core.find(defs.ARCHETYPES, r.a);
        var innerW = W - 2 * PAD;

        // Hero kártya (fix, ütközésmentes szerkesztőségi fejléc)
        var hy = 86, hh = 196;
        panel(ctx, PAD, hy, innerW, hh, 24);
        fillRR(ctx, PAD + 18, hy + 22, 7, hh - 44, 3.5, hGrad(ctx, PAD + 18, 7, C.blue, C.pink));

        var tx = PAD + 44, tmax = W - PAD - 28 - tx;
        text(ctx, 'A TE TÍPUSOD', tx, hy + 46, 16, 800, C.muted);
        var titleStr = ar ? ar.title : 'Értékrend';
        fitText(ctx, titleStr, tx, hy + 98, tmax, 38, 800, C.ink, 'left', 22);

        // Metrika sáv (illeszkedés + megbízhatóság dinamikus távolsággal)
        var py = hy + 128;
        var p1 = pill(ctx, tx, py, r.fit + '% illeszkedés', 20, C.ink, C.white, 'left', 260);
        if (r.rel) {
            var tier = core.relTier(r.rel.index);
            var lvIdx = r.rel.index >= 80 ? 2 : r.rel.index >= 40 ? 1 : 0;
            var p2x = p1.x + p1.w + 14;
            var remW = (W - PAD - 28) - p2x;
            pill(ctx, p2x, py, 'Megbízhatóság: ' + tier.name.toLowerCase() + ' (' + r.rel.index + '%)', 19, LEVEL_BG[lvIdx], LEVEL_COLOR[lvIdx], 'left', Math.max(200, remW), LEVEL_COLOR[lvIdx]);
        }

        // Tengelycsoportok külön kártyákban
        var groups = [], gi = {};
        defs.AXES.forEach(function (a) {
            var g = a.group || 'Értékrend';
            if (!(g in gi)) { gi[g] = groups.length; groups.push({ name: g, axes: [] }); }
            groups[gi[g]].axes.push(a);
        });
        var multi = groups.length > 1;
        var y = hy + hh + 18;
        var bottomLimit = r.rel ? H - 98 : H - 72;
        var gap = multi ? 14 : 0;
        var cardHead = multi ? 42 : 20;
        var cardFoot = 12;
        var totalOverhead = groups.length * (cardHead + cardFoot) + (groups.length - 1) * gap;
        var rowH = Math.min(144, Math.floor((bottomLimit - y - totalOverhead) / defs.AXES.length));

        var innerL = PAD + 26, innerR = W - PAD - 26;
        var nameW = 186;
        var barX = innerL + nameW + 18;
        var valW = 104;
        var barW = innerR - valW - barX;
        var barH = multi ? 12 : 16;

        groups.forEach(function (g) {
            var ch = cardHead + g.axes.length * rowH + cardFoot;
            panel(ctx, PAD, y, innerW, ch, 20);
            var ry = y + (multi ? 30 : 16);
            if (multi) {
                text(ctx, g.name.toUpperCase(), innerL, ry, 15, 800, C.muted);
                ctx.fillStyle = C.divider;
                ctx.fillRect(innerL, ry + 10, innerR - innerL, 1);
                ry += 16;
            }
            g.axes.forEach(function (a, idx) {
                var sc = r.s[a.id] || 0;
                var midY = ry + Math.round(rowH * 0.36);

                if (idx > 0) {
                    ctx.fillStyle = '#f1f3f9';
                    ctx.fillRect(innerL, ry - 2, innerR - innerL, 1);
                }

                // Tengely neve
                fitText(ctx, a.name, innerL, midY + 8, nameW, multi ? 22 : 26, 800, C.ink, 'left', 16);

                // Csúszka sáv + osztások
                var by = midY - barH / 2;
                fillRR(ctx, barX, by, barW, barH, barH / 2, C.track);
                ctx.fillStyle = '#cfd5e6';
                ctx.fillRect(barX + barW * 0.25, by + 1, 1.5, barH - 2);
                ctx.fillRect(barX + barW * 0.75, by + 1, 1.5, barH - 2);

                var half = barW / 2, w = Math.abs(sc) / 100 * half;
                var col = sc > 0 ? C.pink : sc < 0 ? C.blue : C.muted;
                if (w > 0) {
                    var fill = sc > 0 ? hGrad(ctx, barX + half, w, C.pinkTrack, C.pink) : hGrad(ctx, barX + half - w, w, C.blue, C.blueTrack);
                    fillRR(ctx, sc > 0 ? barX + half : barX + half - w, by, Math.max(w, barH), barH, barH / 2, fill);
                }
                // Középvonal és jelölőpont
                ctx.fillStyle = '#9aa2ba';
                ctx.fillRect(barX + half - 1, by - 4, 2, barH + 8);
                var thumbX = barX + half + (sc / 100) * half;
                ctx.beginPath(); ctx.arc(thumbX, midY, barH * 0.72, 0, Math.PI * 2); ctx.fillStyle = C.white; ctx.fill();
                ctx.beginPath(); ctx.arc(thumbX, midY, barH * 0.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();

                // Biztosság pötty + százalék
                var lv = level(r.rel, a.id);
                if (lv !== null) {
                    ctx.beginPath(); ctx.arc(barX + barW + 24, midY, 6.5, 0, Math.PI * 2);
                    ctx.fillStyle = LEVEL_COLOR[lv]; ctx.fill();
                }
                var label = sc === 0 ? '0%' : Math.abs(sc) + '%';
                text(ctx, label, innerR, midY + 8, multi ? 21 : 25, 800, col, 'right');

                // Pólus feliratok a sáv alatt, garantáltan ütközésmentesen
                var poleY = midY + (multi ? 28 : 38);
                var maxPoleW = half - 14;
                fitText(ctx, a.neg, barX, poleY, maxPoleW, multi ? 16 : 19, sc < 0 ? 700 : 600, sc < 0 ? C.blue : C.soft, 'left', 12);
                fitText(ctx, a.pos, barX + barW, poleY, maxPoleW, multi ? 16 : 19, sc > 0 ? 700 : 600, sc > 0 ? C.pink : C.soft, 'right', 12);

                ry += rowH;
            });
            y += ch + gap;
        });

        // Alsó jelmagyarázat
        if (r.rel) {
            var ly = H - 72;
            var items = [
                { c: C.good, t: 'biztos tengely' },
                { c: C.mid, t: 'közepes biztosság' },
                { c: C.bad, t: 'bizonytalan tengely' }
            ];
            var lx = PAD + 12;
            items.forEach(function (it) {
                ctx.beginPath(); ctx.arc(lx, ly - 5, 6, 0, Math.PI * 2); ctx.fillStyle = it.c; ctx.fill();
                text(ctx, it.t, lx + 14, ly, 17, 600, C.soft);
                lx += 44 + measure(ctx, it.t, 17, 600);
            });
        }
    }

    // ---------- 2. Utált értékek ----------
    function scaleRows(r, defs) {
        if (r.hs) return core.hatedRanking(r.hs, defs.HATED).map(function (x) { return { id: x.id, score: x.score }; });
        if (r.counts) {
            return defs.HATED.map(function (h, i) { return { id: h.id, score: Math.round((r.counts[h.id] || 0) / 2 * 100), i: i }; })
                .sort(function (a, b) { return b.score - a.score || a.i - b.i; });
        }
        return null;
    }

    function drawHated(ctx, r, defs) {
        frame(ctx, 'UTÁLT ÉRTÉKEK', r.ver || data.VERSION);
        var rows = scaleRows(r, defs);
        var topIds = r.h && r.h.length ? r.h : (rows ? rows.filter(function (x) { return x.score >= 58; }).map(function (x) { return x.id; }) : []);
        var top = topIds.length ? core.find(defs.HATED, topIds[0]) : null;
        var innerW = W - 2 * PAD;

        // Hero kártya
        var hy = 86, hh = 216;
        panel(ctx, PAD, hy, innerW, hh, 24);
        fillRR(ctx, PAD + 18, hy + 22, 7, hh - 44, 3.5, top ? C.bad : C.blue);

        var tx = PAD + 44, rightX = W - PAD - 26;
        text(ctx, top ? 'LEGJOBBAN ZAVAR' : 'BÉKÉS LÉLEK', tx, hy + 44, 16, 800, C.muted);
        if (r.rel) {
            var tier = core.relTier(r.rel.index);
            var lvIdx = r.rel.index >= 80 ? 2 : r.rel.index >= 40 ? 1 : 0;
            pill(ctx, rightX, hy + 22, 'Megbízhatóság: ' + tier.name.toLowerCase(), 16, LEVEL_BG[lvIdx], LEVEL_COLOR[lvIdx], 'right', 340, LEVEL_COLOR[lvIdx]);
        }

        var tmax = rightX - tx;
        var topTitle = top ? top.name : 'Nincs kirívó utált érték';
        fitText(ctx, topTitle, tx, hy + 94, tmax, 38, 800, C.ink, 'left', 24);
        var desc = top ? top.roast : 'Egyik vizsgált érték sem zavar kirívóan: vagy nagyon türelmes vagy, vagy többnyire középen álltál.';
        paragraph(ctx, desc, tx, hy + 130, tmax, 20, 600, C.soft, 27, 3);

        if (rows) {
            var cy = hy + hh + 18;
            var ch = (H - 74) - cy;
            panel(ctx, PAD, cy, innerW, ch, 22);

            var innerL = PAD + 26, innerR = W - PAD - 26;
            var nameW = 352;
            var barX = innerL + nameW + 16;
            var scoreW = 62;
            var barW = innerR - scoreW - barX;

            // Kártya fejléc + 0 / 50 / 100 skála jelölés
            text(ctx, '0–100 SKÁLA · KÖZÉPEN (50) A SEMLEGES', innerL, cy + 34, 15, 800, C.muted);
            text(ctx, '0', barX, cy + 34, 15, 700, C.muted, 'left');
            text(ctx, '50', barX + barW / 2, cy + 34, 15, 800, C.soft, 'center');
            text(ctx, '100', barX + barW, cy + 34, 15, 700, C.muted, 'right');
            ctx.fillStyle = C.divider;
            ctx.fillRect(innerL, cy + 44, innerR - innerL, 1.5);

            var listTop = cy + 58;
            var maxBottom = H - 96; // minden szöveg garantáltan H - 90 felett marad
            var compact = rows.length > 12;
            var step = Math.min(compact ? 47 : 72, Math.floor((maxBottom - listTop) / rows.length));
            var barH = compact ? 13 : 18;

            // Folytonos 50%-os referenciavonal a teljes skálán
            var chartBottom = listTop + rows.length * step - (compact ? 10 : 18);
            ctx.fillStyle = '#cbd2e4';
            ctx.fillRect(barX + barW / 2 - 1, listTop - 6, 2, chartBottom - listTop + 10);

            var y = listTop;
            rows.forEach(function (x, i) {
                var nm = core.find(defs.HATED, x.id).name;
                var hot = i === 0 && x.score >= 58;
                var col = scoreColor(x.score);
                var midY = y + Math.round(step * 0.44);

                if (i > 0) {
                    ctx.fillStyle = '#f3f5fa';
                    ctx.fillRect(innerL, y - 3, innerR - innerL, 1);
                }

                // Pontos név (nem csonkoljuk), csak a betűméret igazodik
                fitText(ctx, nm, innerL, midY + (compact ? 7 : 8), nameW, compact ? 20 : 25, hot ? 800 : 600, hot ? C.bad : C.ink, 'left', 14);

                fillRR(ctx, barX, midY - barH / 2, barW, barH, barH / 2, C.track);
                var fw = Math.max(barH, barW * x.score / 100);
                var grad = x.score >= 58 ? hGrad(ctx, barX, fw, '#fb923c', C.bad)
                    : x.score <= 42 ? hGrad(ctx, barX, fw, '#38bdf8', C.blue)
                        : hGrad(ctx, barX, fw, '#fbbf24', C.mid);
                fillRR(ctx, barX, midY - barH / 2, fw, barH, barH / 2, grad);

                // Kis függőleges 50-es rovátka a sávon
                ctx.fillStyle = 'rgba(23, 25, 38, .35)';
                ctx.fillRect(barX + barW / 2 - 1, midY - barH / 2 - 2, 2, barH + 4);

                text(ctx, String(x.score), innerR, midY + (compact ? 7 : 8), compact ? 20 : 24, 800, col, 'right');
                y += step;
            });
        } else {
            var y2 = hy + hh + 24;
            topIds.slice(0, 3).forEach(function (id, i) {
                var h = core.find(defs.HATED, id);
                panel(ctx, PAD, y2, innerW, 158, 22);
                pill(ctx, PAD + 26, y2 + 26, '#' + (i + 1), 20, i === 0 ? C.bad : C.ink, C.white);
                fitText(ctx, h.name, PAD + 98, y2 + 54, innerW - 126, 32, 800, C.ink, 'left', 22);
                paragraph(ctx, h.blurb, PAD + 26, y2 + 98, innerW - 52, 22, 600, C.soft, 29, 2);
                y2 += 178;
            });
        }
    }

    // ---------- 3. Előítélet-barométer ----------
    function drawPrejBar(ctx, y, name, score, leftX, rightX) {
        var barW = rightX - leftX - 66;
        var col = scoreColor(score);
        fitText(ctx, name, leftX, y + 18, rightX - leftX - 66, 19, 700, C.ink, 'left', 14);
        fillRR(ctx, leftX, y + 28, barW, 16, 8, C.track);
        var fw = Math.max(16, barW * score / 100);
        var grad = score >= 58 ? hGrad(ctx, leftX, fw, '#fb923c', C.bad)
            : score <= 42 ? hGrad(ctx, leftX, fw, '#38bdf8', C.blue)
                : hGrad(ctx, leftX, fw, '#fbbf24', C.mid);
        fillRR(ctx, leftX, y + 28, fw, 16, 8, grad);
        ctx.fillStyle = '#9aa2ba';
        ctx.fillRect(leftX + barW / 2 - 1, y + 24, 2, 24);
        text(ctx, String(score), rightX, y + 43, 21, 800, col, 'right');
    }

    function drawPrej(ctx, r) {
        frame(ctx, 'ELŐÍTÉLET-BAROMÉTER', r.ver || data.VERSION);
        var innerW = W - 2 * PAD;

        // Intro kártya – sosem ér össze a címsor és a megbízhatósági jelvény
        var hy = 86, hh = 142;
        panel(ctx, PAD, hy, innerW, hh, 22);
        fillRR(ctx, PAD + 18, hy + 20, 7, hh - 40, 3.5, C.pink);

        var tx = PAD + 44, rightX = W - PAD - 24;
        var badgeReserve = r.rel ? 330 : 0;
        if (r.rel) {
            var tier = core.relTier(r.rel.index);
            var lvIdx = r.rel.index >= 80 ? 2 : r.rel.index >= 40 ? 1 : 0;
            pill(ctx, rightX, hy + 22, 'Megbízhatóság: ' + tier.name.toLowerCase(), 16, LEVEL_BG[lvIdx], LEVEL_COLOR[lvIdx], 'right', 310, LEVEL_COLOR[lvIdx]);
        }
        fitText(ctx, r.pj ? 'Fenntartás témánként, két irányban' : 'Melyik oldal lenézése zavar jobban?', tx, hy + 52, rightX - tx - badgeReserve, 27, 800, C.ink, 'left', 20);
        paragraph(ctx, r.pj
            ? '50 a semleges középvonal, a magasabb érték nagyobb fenntartást jelez. Játékos felmérés, nem minősít senkit.'
            : 'Jobbra: a kisebbségi oldal lenézése zavar jobban, balra: a többségié. Középen kiegyenlített.',
            tx, hy + 88, rightX - tx, 19, 600, C.soft, 26, 2);

        // 4 témakártya pontosan kiszámított magassággal
        var y = hy + hh + 18;
        var gap = 16;
        var cardH = Math.floor(((H - 74) - y - 3 * gap) / data.TOPICS.length);
        var innerL = PAD + 26, innerR = W - PAD - 26;

        data.TOPICS.forEach(function (t) {
            panel(ctx, PAD, y, innerW, cardH, 20);
            fillRR(ctx, innerL, y + 22, 6, 26, 3, C.blue);
            fitText(ctx, t.name, innerL + 18, y + 43, innerR - innerL - 180, 25, 800, C.ink, 'left', 19);

            if (r.pj) {
                text(ctx, '0 — 50 — 100', innerR, y + 40, 15, 700, C.muted, 'right');
                ctx.fillStyle = C.divider;
                ctx.fillRect(innerL, y + 56, innerR - innerL, 1);
                drawPrejBar(ctx, y + 72, t.up, r.pj[t.id + '_up'], innerL, innerR);
                drawPrejBar(ctx, y + 150, t.dn, r.pj[t.id + '_dn'], innerL, innerR);
            } else if (r.m) {
                var sc = r.m[t.id] || 0;
                var col = sc > 0 ? C.pink : sc < 0 ? C.blue : C.muted;
                text(ctx, sc === 0 ? 'középen' : Math.abs(sc) + '%', innerR, y + 42, 21, 800, col, 'right');
                ctx.fillStyle = C.divider;
                ctx.fillRect(innerL, y + 56, innerR - innerL, 1);

                var bw = innerR - innerL, half = bw / 2, w = Math.abs(sc) / 100 * half;
                var by = y + 98;
                fillRR(ctx, innerL, by, bw, 20, 10, C.track);
                if (w > 0) {
                    var fill = sc >= 0 ? hGrad(ctx, innerL + half, w, C.pinkTrack, C.pink) : hGrad(ctx, innerL + half - w, w, C.blue, C.blueTrack);
                    fillRR(ctx, sc >= 0 ? innerL + half : innerL + half - w, by, Math.max(w, 16), 20, 10, fill);
                }
                ctx.fillStyle = '#9aa2ba';
                ctx.fillRect(innerL + half - 1, by - 5, 2, 30);
                var thumbX = innerL + half + (sc / 100) * half;
                ctx.beginPath(); ctx.arc(thumbX, by + 10, 12, 0, Math.PI * 2); ctx.fillStyle = C.white; ctx.fill();
                ctx.beginPath(); ctx.arc(thumbX, by + 10, 8, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();

                fitText(ctx, t.majSide, innerL, by + 54, half - 14, 18, sc < 0 ? 700 : 600, sc < 0 ? C.blue : C.soft, 'left', 13);
                fitText(ctx, t.minSide, innerR, by + 54, half - 14, 18, sc > 0 ? 700 : 600, sc > 0 ? C.pink : C.soft, 'right', 13);
            }
            y += cardH + gap;
        });
    }

    // ---------- 4. Megbízhatóság ----------
    function drawTrust(ctx, r) {
        frame(ctx, 'MEGBÍZHATÓSÁG', r.ver || data.VERSION);
        var index = r.rel ? r.rel.index : (r.honesty ? r.honesty.index : 0);
        var tier = r.rel ? core.relTier(index) : core.honestyTier(index);
        var lvIdx = index >= 80 ? 2 : index >= 40 ? 1 : 0;
        var col = LEVEL_COLOR[lvIdx];
        var innerW = W - 2 * PAD;

        // 1. Mérőóra kártya
        var gy = 86, gh = 402;
        panel(ctx, PAD, gy, innerW, gh, 24);
        var cx = W / 2, cy = gy + 242, rad = 172;
        ctx.lineCap = 'round';
        ctx.lineWidth = 30; ctx.strokeStyle = C.track;
        ctx.beginPath(); ctx.arc(cx, cy, rad, Math.PI, 2 * Math.PI); ctx.stroke();
        ctx.strokeStyle = col;
        ctx.beginPath(); ctx.arc(cx, cy, rad, Math.PI, Math.PI + Math.PI * index / 100); ctx.stroke();
        ctx.lineCap = 'butt';

        text(ctx, index + '%', cx, cy - 16, 98, 800, C.ink, 'center');
        text(ctx, tier.name, cx, cy + 44, 34, 800, col, 'center');
        paragraph(ctx, tier.text, cx, cy + 84, innerW - 100, 21, 600, C.soft, 28, 3, 'center');

        // 2. Megállapítások kártya
        var hasAxes = !!(r.rel && r.rel.axes);
        var dy = gy + gh + 18;
        var dh = hasAxes ? 392 : (H - 74) - dy;
        panel(ctx, PAD, dy, innerW, dh, 22);

        var innerL = PAD + 26, contentW = innerW - 52;
        var flags = r.rel ? r.rel.flags.map(function (id) { return core.find(data.REL_FLAGS, id); }).filter(Boolean) : [];
        if (r.honesty && !r.rel) {
            if (r.honesty.straight) flags.push(core.find(data.REL_FLAGS, 'straight'));
            if (r.honesty.liesN) flags.push(core.find(data.REL_FLAGS, 'lies'));
            if (r.honesty.twinsN) flags.push(core.find(data.REL_FLAGS, 'twins'));
        }

        text(ctx, flags.length ? 'EZEK RONTOTTÁK AZ EREDMÉNYT' : 'ELLENŐRZÉS EREDMÉNYE', innerL, dy + 40, 16, 800, C.muted);
        ctx.fillStyle = C.divider;
        ctx.fillRect(innerL, dy + 52, contentW, 1.5);

        var fy = dy + 84;
        var maxFlagY = dy + dh - (r.honesty ? 72 : 24);
        if (!flags.length) {
            fillRR(ctx, innerL, fy - 16, contentW, 68, 16, C.goodSoft);
            text(ctx, 'Nem találtunk ellentmondást vagy gyanús mintát.', innerL + 22, fy + 26, 22, 700, C.good);
        } else {
            var dense = flags.length > 3;
            var fPx = dense ? 19 : 21, fLh = dense ? 24 : 28, fGap = dense ? 10 : 14;
            flags.slice(0, 5).forEach(function (f) {
                var lines = wrap(ctx, f.text, contentW - 30, fPx, 600, 2);
                if (fy + (lines.length - 1) * fLh > maxFlagY) return;
                ctx.beginPath(); ctx.arc(innerL + 8, fy - 6, 5.5, 0, Math.PI * 2); ctx.fillStyle = C.mid; ctx.fill();
                lines.forEach(function (l, i) { text(ctx, l, innerL + 26, fy + i * fLh, fPx, 600, C.ink); });
                fy += lines.length * fLh + fGap;
            });
        }

        if (r.honesty) {
            var parts = ['Őszinteség: ' + core.honestyTier(r.honesty.index).name.toLowerCase() + ' (' + r.honesty.index + '%)'];
            if (r.honesty.liesN) parts.push(r.honesty.liesN + ' gyanús ellenőrző válasz');
            if (r.honesty.twinsN) parts.push(r.honesty.twinsN + ' ellentmondó pár');
            var barY = dy + dh - 56;
            fillRR(ctx, innerL, barY, contentW, 38, 12, C.cardAlt);
            strokeRR(ctx, innerL, barY, contentW, 38, 12, C.border, 1);
            fitText(ctx, parts.join('  ·  '), innerL + 16, barY + 25, contentW - 32, 18, 700, C.soft, 'left', 14);
        }

        // 3. Tengelyek biztossága – 2×5-ös, tiszta tipográfiájú csemperács
        if (hasAxes) {
            var defs = core.defsFor(r.ver || data.VERSION) || data;
            var ay = dy + dh + 18;
            var ah = (H - 74) - ay;
            panel(ctx, PAD, ay, innerW, ah, 22);

            text(ctx, 'TENGELYEK BIZTOSSÁGA', innerL, ay + 40, 16, 800, C.muted);
            var lg = [{ c: C.good, t: 'biztos' }, { c: C.mid, t: 'közepes' }, { c: C.bad, t: 'bizonytalan' }];
            var rx = W - PAD - 26;
            for (var li = lg.length - 1; li >= 0; li--) {
                var tw = measure(ctx, lg[li].t, 16, 600);
                text(ctx, lg[li].t, rx, ay + 40, 16, 600, C.soft, 'right');
                ctx.beginPath(); ctx.arc(rx - tw - 11, ay + 34, 5.5, 0, Math.PI * 2); ctx.fillStyle = lg[li].c; ctx.fill();
                rx -= tw + 34;
            }
            ctx.fillStyle = C.divider;
            ctx.fillRect(innerL, ay + 52, contentW, 1.5);

            var cols = 5, tileGap = 12;
            var tileW = (contentW - (cols - 1) * tileGap) / cols;
            var rowsN = Math.ceil(defs.AXES.length / cols);
            var gridTop = ay + 68;
            var tileH = Math.min(130, Math.floor((ay + ah - 22 - gridTop - (rowsN - 1) * tileGap) / rowsN));

            defs.AXES.forEach(function (a, i) {
                var colI = i % cols, rowI = Math.floor(i / cols);
                var tx0 = innerL + colI * (tileW + tileGap);
                var ty0 = gridTop + rowI * (tileH + tileGap);
                var lv = r.rel.axes[a.id];
                var lvi = lv === undefined ? 0 : lv;
                var lvCol = LEVEL_COLOR[lvi], lvBg = LEVEL_BG[lvi];

                fillRR(ctx, tx0, ty0, tileW, tileH, 14, C.cardAlt);
                strokeRR(ctx, tx0, ty0, tileW, tileH, 14, C.border, 1.5);
                fillRR(ctx, tx0 + 14, ty0 + 12, tileW - 28, 6, 3, lvCol);

                fitText(ctx, a.name, tx0 + tileW / 2, ty0 + Math.round(tileH * 0.50), tileW - 20, 19, 800, C.ink, 'center', 13);
                pill(ctx, tx0 + tileW / 2, ty0 + Math.round(tileH * 0.62), data.AXIS_LEVELS[lvi].name, 14, lvBg, lvCol, 'center', tileW - 18);
            });
        }
    }

    var CATEGORIES = [
        { id: 'values', label: 'Értékrend-térkép', file: 'ertekrend', draw: drawValues, has: function (r) { return !!r.s; } },
        { id: 'hated', label: 'Utált értékek', file: 'utalt-ertekek', draw: drawHated, has: function (r) { return !!(r.hs || r.counts || (r.h && r.h.length)); } },
        { id: 'prej', label: 'Előítélet-barométer', file: 'eloitelet', draw: drawPrej, has: function (r) { return !!(r.pj || r.m); } },
        { id: 'trust', label: 'Megbízhatóság', file: 'megbizhatosag', draw: drawTrust, has: function (r) { return !!(r.rel || r.honesty); } }
    ];

    function available(r) { return CATEGORIES.filter(function (c) { return c.has(r); }); }
    function draw(ctx, cat, r) {
        var c = typeof cat === 'string' ? core.find(CATEGORIES, cat) : cat;
        if (!c) throw new Error('ismeretlen kép: ' + cat);
        var defs = core.defsFor(r.ver || data.VERSION) || data;
        c.draw(ctx, r, defs);
    }
    function render(cat, r) {
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        draw(cv.getContext('2d'), cat, r);
        return cv;
    }

    var api = { WIDTH: W, HEIGHT: H, CATEGORIES: CATEGORIES, available: available, draw: draw, render: render, wrap: wrap };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.MFSZErtek = root.MFSZErtek || {};
    root.MFSZErtek.img = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);