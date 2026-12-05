#!/usr/bin/env python3
"""
A téli téma (advent, Mikulás, karácsony) rajzait állítja elő a public/season/ mappába (SVG, külső függés nélkül).

    python3 tools/build-season-art.py

Rögzített véletlenmaggal dolgozik, így a kimenet reprodukálható. A fájlokat a public/season.css és a season-theme.js használja
(docs/SEASONS.md). A jégcsapok, a hósapka, a hótakaró, a fenyőfüzér, a fenyőfa és a koszorú alapja innen jön; a gyertyákat és a
lángokat a season-theme.js rajzolja, hogy a kép az adventi héthez igazodjon.
"""
import math, os, random

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'season')
os.makedirs(OUT, exist_ok=True)


def save(name, body, w, h, extra=''):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
        f.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d"%s>%s</svg>\n' % (w, h, w, h, extra, body))


def f(x):
    return ('%.1f' % x).rstrip('0').rstrip('.')


# ---------------------------------------------------------------------------------------------------------------------
# Fenyőág (halszálkás): szár + két oldalt tűlevelek, a hegye felé rövidülő; színenként egyetlen <path>-ba gyűjtve
# ---------------------------------------------------------------------------------------------------------------------
class Needles:
    def __init__(self, palette, width=1.7):
        self.palette = palette
        self.width = width
        self.paths = {c: [] for c in palette}

    def sprig(self, rnd, x, y, ang, length, spread=52, gap=2.3, nl=0.36):
        ca, sa = math.cos(ang), math.sin(ang)
        n = max(3, int(length / gap))
        for i in range(n):
            t = i / n
            px, py = x + ca * length * t, y + sa * length * t
            nl_i = length * nl * (1 - 0.75 * t) + 1.2
            for side in (-1, 1):
                a = ang + math.radians(side * (spread + rnd.uniform(-8, 8)))
                col = self.palette[min(len(self.palette) - 1, int(rnd.random() * len(self.palette) * (0.6 + 0.6 * t)))] if rnd.random() < 0.9 else self.palette[-1]
                self.paths[col].append('M%s %sl%s %s' % (f(px), f(py), f(math.cos(a) * nl_i), f(math.sin(a) * nl_i)))
        # a szár hegyén egy központi tű
        self.paths[self.palette[-1]].append('M%s %sl%s %s' % (f(x + ca * length), f(y + sa * length), f(ca * 3), f(sa * 3)))

    def svg(self):
        return ''.join('<path d="%s" stroke="%s" stroke-width="%s" stroke-linecap="round" fill="none"/>' % (''.join(v), c, f(self.width))
                       for c, v in self.paths.items() if v)


GREENS = ['#173f2a', '#1f5a3a', '#2a7a4d', '#3f9a62']      # sötétből világosba: a hegyek felé világosodik


# ---------------------------------------------------------------------------------------------------------------------
# Jégcsapok (fentről lógnak): szabálytalan hosszak és vastagságok, áttetsző jég, fénycsík, egy-két csepp
# A hosszú változat a kártyák alján, a rövid a hósapka alatt (a kártya tetején) lóg; mindkettő a széleken folytonosan ismétlődik
# ---------------------------------------------------------------------------------------------------------------------
def icicle_set(name, W, H, items, drops=()):
    b = ('<defs><linearGradient id="i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/>'
         '<stop offset=".5" stop-color="#d9eefc" stop-opacity=".9"/><stop offset="1" stop-color="#8fc6ee" stop-opacity=".85"/></linearGradient></defs>')
    for x, wd, h in items:
        l, r = x - wd / 2, x + wd / 2
        d = ('M%s 0C%s %s %s %s %s %s' % (f(l), f(l), f(h * .35), f(x - wd * .22), f(h * .72), f(x - .4), f(h * .97)) +
             'Q%s %s %s %s' % (f(x), f(h + 2.2), f(x + .4), f(h * .97)) +
             'C%s %s %s %s %s 0Z' % (f(x + wd * .22), f(h * .72), f(r), f(h * .35), f(r)))
        b += '<path d="%s" fill="url(#i)" stroke="#7db4de" stroke-width=".8" stroke-opacity=".8"/>' % d
        b += '<path d="M%s 1.5C%s %s %s %s %s %s" stroke="#fff" stroke-width="%s" stroke-linecap="round" fill="none" opacity=".95"/>' % (
            f(x - wd * .22), f(x - wd * .2), f(h * .3), f(x - wd * .12), f(h * .5), f(x - wd * .04), f(h * .72), f(max(1, wd * .16)))
    for x, y in drops:
        b += '<path d="M%s %sq-1.3 2.2 0 3.6q1.3-1.4 0-3.6z" fill="#bfe1f7" stroke="#7db4de" stroke-width=".5"/>' % (f(x), f(y))
    save(name, b, W, H)


def icicles():
    icicle_set('icicles.svg', 240, 52,
               [(10, 9, 22), (34, 6, 40), (53, 12, 27), (82, 7, 46), (101, 5, 15), (124, 11, 31), (149, 6, 42), (168, 13, 21),
                (193, 7, 36), (213, 9, 25), (231, 6, 14)], drops=[(82, 47.5), (149, 44)])
    icicle_set('icicles-short.svg', 240, 22,
               [(8, 6, 10), (27, 5, 17), (47, 8, 12), (70, 5, 19), (92, 7, 9), (116, 5, 16), (138, 8, 12), (160, 5, 18),
                (183, 7, 10), (205, 5, 15), (225, 7, 11)])


# ---------------------------------------------------------------------------------------------------------------------
# Hósapka (a kártya felső élén), 96x16: lapos teteje takarja a szegélyt, alul bucis, szabálytalan halmok; kék árnyék
# ---------------------------------------------------------------------------------------------------------------------
def snowcap():
    def shape(dy):
        d = 'M0 %s H96 V%s' % (f(dy), f(4 + dy))
        x = 96
        for w_, depth in [(15, 7), (19, 4.5), (23, 8.5), (18, 5), (21, 7.5)]:
            nx = x - w_
            d += 'Q%s %s %s %s' % (f((x + nx) / 2), f(4 + dy + depth * 1.35), f(nx), f(4 + dy))
            x = nx
        return d + 'Z'
    b = ('<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#eef5fc"/></linearGradient></defs>'
         '<path d="%s" fill="#b7d1ea"/><path d="%s" fill="url(#c)"/>' % (shape(1.8), shape(0)))
    b += ''.join('<circle cx="%d" cy="%s" r="%s" fill="#fff"/>' % (x, f(y), r) for x, y, r in [(12, 2.2, 1.1), (37, 1.4, .9), (63, 2.4, 1.2), (84, 1.6, 1)])
    save('snowcap.svg', b, 96, 16, ' preserveAspectRatio="none"')


# ---------------------------------------------------------------------------------------------------------------------
# Hótakaró a képernyő alján, 480x64: három egymás mögötti dombsor, színátmenet, szikrák
# ---------------------------------------------------------------------------------------------------------------------
def ground():
    rnd = random.Random(5)
    W, H = 480, 64

    def hill(y0, amps, ph):
        pts = []
        for x in range(0, W + 1, 4):
            y = y0
            for k, (cyc, a) in enumerate(amps):
                y += a * math.sin(2 * math.pi * cyc * x / W + ph * (k + 1))
            pts.append((x, y))
        return 'M0 %d' % H + 'L%s %s' % (f(pts[0][0]), f(pts[0][1])) + ''.join('L%s %s' % (f(x), f(y)) for x, y in pts[1:]) + 'L%d %dZ' % (W, H)

    defs = ('<defs>'
            '<linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3d8ef"/><stop offset="1" stop-color="#e3eefa"/></linearGradient>'
            '<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dbe8f7"/><stop offset="1" stop-color="#f5f9fe"/></linearGradient>'
            '<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f1f6fc"/></linearGradient>'
            '</defs>')
    b = defs
    b += '<path d="%s" fill="url(#a)"/>' % hill(18, [(2, 5), (5, 2)], 0.6)
    b += '<path d="%s" fill="url(#b)"/>' % hill(28, [(3, 4.5), (7, 1.6)], 2.1)
    # az első sor: kék árnyék a tetején (a világos oldalon is látszik), fehér test
    front = hill(37, [(2, 4), (6, 1.8)], 4.0)
    b += '<path d="%s" fill="#b9d2ea" transform="translate(0 -1.6)"/>' % front
    b += '<path d="%s" fill="url(#c)"/>' % front
    for _ in range(40):
        x, y = rnd.uniform(2, W - 2), rnd.uniform(40, 62)
        b += '<circle cx="%s" cy="%s" r="%s" fill="#fff" opacity="%s"/>' % (f(x), f(y), f(rnd.choice([.8, 1, 1.4])), f(rnd.choice([.7, .9, 1])))
    for _ in range(14):      # csillámok
        x, y = rnd.uniform(8, W - 8), rnd.uniform(34, 58)
        b += '<path d="M%s %sv-3M%s %sv3M%s %sh-3M%s %sh3" stroke="#bcd9f3" stroke-width=".9" stroke-linecap="round"/>' % (f(x), f(y), f(x), f(y), f(x), f(y), f(x), f(y))
    save('snow-ground.svg', b, W, H, ' preserveAspectRatio="none"')


# ---------------------------------------------------------------------------------------------------------------------
# Fenyőfüzér, 540x56: három, egymástól különböző lógó füzér (a minta ritkábban ismétlődik); a csomópontoknál piros masni.
# A bogyók és aranygömbök a füzérben ülnek, az izzók külön, a bogyók közé eső helyeken, vékony drótról LÓGNAK a lombozat alá
# ---------------------------------------------------------------------------------------------------------------------
def garland():
    rnd = random.Random(11)
    SW, N = 180, 3                      # egy füzér szélessége, a füzérek száma egy csempében
    W, H = SW * N, 56
    nd = Needles(GREENS, 1.9)

    def q(t, x0, sag):                  # a füzér ívének pontja (kvadratikus Bézier) és érintőszöge
        x1, y0 = x0 + SW, 8
        cx, cy = x0 + SW / 2, y0 + sag * 2
        x = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1
        y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y0
        ang = math.atan2(2 * (1 - t) * (cy - y0) + 2 * t * (y0 - cy), 2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx))
        return x, y, ang

    sags = [20, 17, 22]                 # a három füzér ívmélysége különböző
    defs = ('<defs><radialGradient id="g"><stop offset="0" stop-color="#fff0b8" stop-opacity=".95"/><stop offset=".45" stop-color="#ffd25a" stop-opacity=".38"/>'
            '<stop offset="1" stop-color="#ffd25a" stop-opacity="0"/></radialGradient></defs>')
    b = ''
    for s_ in range(N):
        x0 = s_ * SW
        sag = sags[s_]
        b += '<path d="M%d 8Q%s %s %d 8" fill="none" stroke="#12341f" stroke-width="6" stroke-linecap="round"/>' % (x0 - 2, f(x0 + SW / 2), f(8 + sag * 2), x0 + SW + 2)
        for layer in range(3):
            for i in range(0, 46):
                t = i / 45
                x, y, a = q(t, x0, sag)
                ang = a + rnd.uniform(-0.5, 0.5) + (math.pi / 2 if layer == 1 else 0) * rnd.choice([0.5, 1])
                nd.sprig(rnd, x, y + rnd.uniform(-1, 2), ang + (0.35 if i % 2 else -0.35), rnd.uniform(9, 14) - layer, gap=2.1)
    b += nd.svg()
    for s_ in range(N):
        x0 = s_ * SW
        sag = sags[s_]
        # bogyók és aranygömbök a lombozatban (t: .08, .28, .5, .72, .92)
        for t, col in [(.08, '#d63a3a'), (.28, '#e8b93a'), (.5, '#d63a3a'), (.72, '#e8b93a'), (.92, '#d63a3a')]:
            x, y, a = q(t, x0, sag)
            b += '<circle cx="%s" cy="%s" r="3.3" fill="%s"/><circle cx="%s" cy="%s" r="1" fill="#fff" opacity=".75"/>' % (f(x), f(y + 2.5), col, f(x - 1), f(y + 1.5))
        # hó a boltozat tetején
        for _ in range(30):
            x, y, a = q(rnd.random(), x0, sag)
            b += '<circle cx="%s" cy="%s" r="%s" fill="#fff" opacity=".92"/>' % (f(x + rnd.uniform(-2, 2)), f(y - 2.5 + rnd.uniform(-1, 1)), f(rnd.choice([1, 1.4, 1.9])))
    # izzók: a bogyók KÖZÖTT (t: .18, .39, .61, .82), drótról lógnak a lombozat alá, ragyogással
    bulbs = ''
    cols = ['#ffd35a', '#ff7a6b', '#7fd0ff', '#ffd35a', '#ff7a6b', '#ffd35a']
    k = 0
    for s_ in range(N):
        x0 = s_ * SW
        sag = sags[s_]
        for t in (.18, .39, .61, .82):
            x, y, a = q(t, x0, sag)
            by = y + 11 + rnd.uniform(0, 2)
            c = cols[k % len(cols)]
            k += 1
            bulbs += ('<path d="M%s %sL%s %s" stroke="#12341f" stroke-width=".9" fill="none"/><circle cx="%s" cy="%s" r="8" fill="url(#g)"/>'
                      '<rect x="%s" y="%s" width="3.2" height="2.6" rx=".6" fill="#3a3a3a"/>'
                      '<path d="M%s %sc-2.6 0.5 -3.2 3.6 -1.9 5.2c1.1 1.1 3.5 1.1 4.6 0c1.3 -1.6 0.7 -4.7 -1.9 -5.2z" fill="%s" stroke="#fff6cf" stroke-width=".5"/>'
                      '<circle cx="%s" cy="%s" r=".8" fill="#fff" opacity=".85"/>') % (
                f(x), f(y + 1), f(x), f(by - 1), f(x), f(by + 3), f(x - 1.6), f(by - 1.6), f(x + .1), f(by + .8), c, f(x - 1), f(by + 2.4))
    b = defs + b + bulbs
    # piros masni a rögzítési pontoknál (a csempe szélén fél-fél, így a szomszédos csempével egész masni lesz)
    for cx in range(0, W + 1, SW):
        b += ('<g transform="translate(%d 6)"><path d="M0 0C-10 -8 -15 2 -9 6C-5 8 -2 4 0 0Z" fill="#c92f2f"/><path d="M0 0C10 -8 15 2 9 6C5 8 2 4 0 0Z" fill="#b22626"/>'
              '<path d="M-2 3C-6 11 -9 14 -12 17L-7 15L-5 19Z" fill="#a82222"/><path d="M2 3C6 11 9 14 12 17L7 15L5 19Z" fill="#a82222"/>'
              '<circle r="3.2" fill="#e04848"/><circle cx="-1" cy="-1" r="1" fill="#ff9a9a" opacity=".8"/></g>' % cx)
    save('garland.svg', b, W, H)


# ---------------------------------------------------------------------------------------------------------------------
# Fenyőfa, 72x108: lépcsőzetes, csüngő ágak, hó az ágakon, díszek, csillag
# ---------------------------------------------------------------------------------------------------------------------
def fir():
    rnd = random.Random(3)
    W, H = 72, 108
    defs = ('<defs><linearGradient id="t1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3b9360"/><stop offset=".55" stop-color="#2a7a4d"/><stop offset="1" stop-color="#1b5238"/></linearGradient>'
            '<radialGradient id="st"><stop offset="0" stop-color="#fff3b0" stop-opacity=".9"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient></defs>')
    b = defs
    b += '<path d="M31 90h10l1 14H30z" fill="#6a4a2f"/><path d="M31 90h4l.5 14H30z" fill="#835b38"/>'
    b += '<ellipse cx="36" cy="104.5" rx="20" ry="3.6" fill="#e5effa"/><ellipse cx="36" cy="103.6" rx="17" ry="3" fill="#fff"/>'
    tiers = [(72, 100, 33), (54, 84, 27), (36, 66, 21), (16, 48, 15)]        # (csúcs, alj, félszélesség) lentről fölfelé
    for apex_y, base_y, hw in tiers:
        n = 4
        d = 'M36 %d L%s %d' % (apex_y, f(36 - hw), base_y)
        for k in range(n):       # csüngő ágvégek
            x0 = 36 - hw + 2 * hw * k / n
            x1 = 36 - hw + 2 * hw * (k + 1) / n
            d += 'Q%s %s %s %d' % (f((x0 + x1) / 2), f(base_y + 7 + rnd.uniform(-1, 2)), f(x1), base_y)
        d += 'Z'
        b += '<path d="%s" fill="url(#t1)"/>' % d
        # ágak árnyéka a tiers alatt
        b += '<path d="M%s %d Q36 %d %s %d" stroke="#154530" stroke-width="1" fill="none" opacity=".55"/>' % (f(36 - hw + 4), base_y - 4, base_y - 1, f(36 + hw - 4), base_y - 4)
        # hó a tier felső lejtőjén, scalloped alsó éllel
        top = apex_y
        sh = (base_y - apex_y) * 0.55
        sw = hw * 0.72
        snow = 'M36 %s L%s %s' % (f(top - 0.5), f(36 - sw), f(top + sh))
        m = 3
        for k in range(m):
            x0 = 36 - sw + 2 * sw * k / m
            x1 = 36 - sw + 2 * sw * (k + 1) / m
            snow += 'Q%s %s %s %s' % (f((x0 + x1) / 2), f(top + sh + 5 + rnd.uniform(-1, 1.5)), f(x1), f(top + sh))
        snow += 'Z'
        b += '<path d="%s" fill="#fff"/>' % snow
        b += '<path d="M36 %s L%s %s" stroke="#bfd6ec" stroke-width=".8" fill="none" opacity=".9"/>' % (f(top), f(36 + sw), f(top + sh))
    # díszek
    for x, y, c in [(26, 92, '#d63a3a'), (46, 88, '#f1c84b'), (36, 76, '#4a8fe0'), (24, 62, '#f1c84b'), (46, 60, '#d63a3a'), (34, 44, '#d63a3a'), (40, 32, '#f1c84b')]:
        b += '<circle cx="%d" cy="%d" r="2.6" fill="%s"/><circle cx="%s" cy="%s" r=".9" fill="#fff" opacity=".85"/>' % (x, y, c, f(x - .8), f(y - .9))
    b += '<circle cx="36" cy="9" r="11" fill="url(#st)"/><path d="M36 1.5l2.3 5 5.3.6-4 3.6 1.1 5.3-4.7-2.7-4.7 2.7 1.1-5.3-4-3.6 5.3-.6z" fill="#f4c542" stroke="#d99a1e" stroke-width=".6" stroke-linejoin="round"/>'
    save('fir.svg', b, W, H)


# ---------------------------------------------------------------------------------------------------------------------
# Adventi koszorú alapja (hátsó és elülső fél), 140x140: a gyertyák a két réteg közé kerülnek (season-theme.js)
# ---------------------------------------------------------------------------------------------------------------------
WR = dict(cx=70, cy=96, rx=50, ry=19)


def wreath():
    rnd = random.Random(9)
    cx, cy, rx, ry = WR['cx'], WR['cy'], WR['rx'], WR['ry']
    W, H = 140, 140

    def ring(nd, a0, a1, count, jitter=7, length=(10, 15)):
        for _ in range(count):
            t = math.radians(rnd.uniform(a0, a1))
            k = rnd.uniform(-1, 1) * jitter
            x, y = cx + math.cos(t) * (rx + k), cy + math.sin(t) * (ry + k * 0.42)
            tang = math.atan2(math.cos(t) * ry, -math.sin(t) * rx)         # a körbe haladó irány
            nd.sprig(rnd, x, y, tang + rnd.uniform(-0.6, 0.6) + (math.pi if rnd.random() < .5 else 0), rnd.uniform(*length), gap=2.2)

    # alap: sötét gyűrű (a hátsó rétegben a teljes, az elülsőben csak az alsó fele látszik majd a sprigektől)
    back = '<ellipse cx="%d" cy="%d" rx="%d" ry="%d" fill="none" stroke="#12341f" stroke-width="19"/>' % (cx, cy, rx, ry)
    nb = Needles(GREENS, 1.9)
    ring(nb, 180, 360, 190)
    ring(nb, 0, 180, 40)
    back += nb.svg()
    save('wreath-back.svg', back, W, H)

    # elülső fél: sűrű ágak + bogyók + tobozok + masni; a gyertyatalpak köré is kerül lombozat
    xs = [25, 55, 85, 115]
    fr = ''
    nf = Needles(GREENS, 2.0)
    ring(nf, 8, 172, 230, jitter=8)
    for x in xs:
        u = (x - cx) / rx
        by = cy - ry * math.sqrt(max(0, 1 - u * u)) + 2
        for _ in range(9):
            nf.sprig(rnd, x + rnd.uniform(-6, 6), by + rnd.uniform(-1, 4), math.pi / 2 + rnd.uniform(-1.3, 1.3) + (math.pi if rnd.random() < .5 else 0), rnd.uniform(6, 11), gap=2.0)
    fr += nf.svg()
    # hó a gyűrű tetején
    for _ in range(46):
        t = math.radians(rnd.uniform(185, 355))
        x, y = cx + math.cos(t) * (rx + rnd.uniform(-6, 6)), cy + math.sin(t) * (ry + rnd.uniform(-3, 3)) - 2
        fr += '<circle cx="%s" cy="%s" r="%s" fill="#fff" opacity=".9"/>' % (f(x), f(y), f(rnd.choice([.9, 1.3, 1.8])))
    # bogyók
    for deg in range(12, 170, 17):
        t = math.radians(deg + rnd.uniform(-4, 4))
        x, y = cx + math.cos(t) * (rx + rnd.uniform(-5, 5)), cy + math.sin(t) * (ry + rnd.uniform(-2, 4))
        fr += '<circle cx="%s" cy="%s" r="2.7" fill="#d63a3a"/><circle cx="%s" cy="%s" r=".9" fill="#ffb3b3"/>' % (f(x), f(y), f(x - .8), f(y - .9))
    # tobozok és aranygömbök
    for deg, kind in [(30, 'cone'), (150, 'cone'), (60, 'ball'), (125, 'ball')]:
        t = math.radians(deg)
        x, y = cx + math.cos(t) * rx, cy + math.sin(t) * ry + 1
        if kind == 'cone':
            fr += '<ellipse cx="%s" cy="%s" rx="4.4" ry="6" transform="rotate(%d %s %s)" fill="#7a4e2c"/>' % (f(x), f(y), 20 if deg < 90 else -20, f(x), f(y))
            fr += ''.join('<path d="M%s %sq2.4 1.4 4.6 0" stroke="#a8743f" stroke-width="1" fill="none"/>' % (f(x - 2.3), f(y - 3 + i * 2.1)) for i in range(4))
        else:
            fr += '<circle cx="%s" cy="%s" r="3.6" fill="#f1c84b" stroke="#d99a1e" stroke-width=".5"/><circle cx="%s" cy="%s" r="1.1" fill="#fff6c7"/>' % (f(x), f(y), f(x - 1.1), f(y - 1.2))
    # masni elöl középen
    fr += ('<g transform="translate(70 %d)">'
           '<path d="M0 0C-4 7 -9 13 -16 17L-10 15L-8 21Z" fill="#a82222"/><path d="M0 0C4 7 9 13 16 17L10 15L8 21Z" fill="#a82222"/>'
           '<path d="M0 0C-9 -11 -22 -7 -19 3C-16 9 -6 6 0 0Z" fill="#c92f2f"/><path d="M0 0C9 -11 22 -7 19 3C16 9 6 6 0 0Z" fill="#b22626"/>'
           '<path d="M-14 -3C-10 -6 -6 -4 -4 -1" stroke="#e86a6a" stroke-width="1.2" fill="none" stroke-linecap="round"/>'
           '<circle r="4.4" fill="#e04848"/><circle cx="-1.2" cy="-1.3" r="1.3" fill="#ffa7a7"/></g>' % (cy + ry + 1))
    save('wreath-front.svg', fr, W, H)


# ---------------------------------------------------------------------------------------------------------------------
# Hópehely-kristály, 48x48: finom ágakkal, kék körvonallal a világos háttérhez
# ---------------------------------------------------------------------------------------------------------------------
def flake():
    arm = 'M24 24V4M24 11l-5-5M24 11l5-5M24 17l-4-4M24 17l4-4M24 4l-2 2M24 4l2 2'
    rot = ''.join('<g transform="rotate(%d 24 24)"><path d="%s"/></g>' % (a, arm) for a in range(0, 360, 60))
    b = ('<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#7ea7d2" stroke-width="3.8" opacity=".85">%s</g>'
         '<g stroke="#fff" stroke-width="2">%s</g></g><circle cx="24" cy="24" r="2.6" fill="#fff" stroke="#7ea7d2" stroke-width=".8"/>' % (rot, rot))
    save('flake.svg', b, 48, 48)


if __name__ == '__main__':
    icicles(); snowcap(); ground(); garland(); fir(); wreath(); flake()
    print('kész:', ', '.join(sorted(os.listdir(OUT))))
