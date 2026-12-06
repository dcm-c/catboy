#!/usr/bin/env python3
"""
Az ünnepi témák (húsvét, pünkösd, március 15., Pride stb.) rajzait állítja elő a public/season/ mappába (SVG, külső függés nélkül).

    python3 tools/build-holiday-art.py            # minden ünnep
    python3 tools/build-holiday-art.py husvet     # csak a megadottak
    python3 tools/build-holiday-art.py --css      # a public/season.css ünnepenkénti blokkjai

Rögzített véletlenmaggal dolgozik (a kimenet reprodukálható). A téli rajzok (advent, Mikulás, karácsony) a build-season-art.py-ből jönnek.
Minden ünnephez ugyanaz a hat fájl készül, a name = a season.js előbeállításának azonosítója:

    <név>-sprites.svg  128x32: négy hulló/emelkedő elem egymás mellett (egy-egy 32x32-es mezőben)
    <név>-garland.svg  360x46: díszsor a navigáció alatt (a széleken folytonosan ismétlődik)
    <név>-cap.svg      96x28: díszsor a kártyák felső élén (a sáv teteje, vagyis a kártya külső széle a 9. sornál, y=8-nál van)
    <név>-hang.svg     150x34: a kártyák alsó élén lógó dísz
    <név>-ground.svg   480x50: sáv a képernyő alján
    <név>-emblem.svg   140x140: sarokdísz (mint az adventi koszorú); a belső animációt a fájlban lévő <style> adja

Az egyes ünnepek rajzolóit a KITS szótár köti össze a rajzkönyvtárral. A kimenet a public/season.css-ben a data-season értéken keresztül jelenik meg.
"""
import math, os, random, sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'season')
os.makedirs(OUT, exist_ok=True)

_EID = 0
STYLE_RM = '<style>@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style>'


def f(x):
    return ('%.1f' % x).rstrip('0').rstrip('.') if x != int(x) else str(int(x))


def save(name, body, w, h, anim=''):
    # a csempék (-cap, -hang, -garland, -ground) preserveAspectRatio="none"-nal készülnek: a CSS `round` ismétlése kissé nyújthatja őket, és így nem marad hézag két csempe között
    par = ' preserveAspectRatio="none"' if name.rsplit('-', 1)[-1] in ('cap.svg', 'hang.svg', 'garland.svg', 'ground.svg') else ''
    vb = '0 0 %d %d' % (w, h)
    if name.endswith('-cap.svg'):
        # a sapka tetején és alján 4-4 egység üres hely marad, hogy a magas virágok és a lelógó zászlók csúcsa ne vágódjon le
        vb, h = '0 -4 %d %d' % (w, h + 8), h + 8
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as fh:
        style = ('<style>' + anim + '@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style>') if anim else ''
        fh.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s" width="%d" height="%d"%s>%s%s</svg>\n' % (vb, w, h, par, style, body))


def pt(x, y):
    return '%s %s' % (f(x), f(y))


# ---------------------------------------------------------------------------------------------------------------------
# Alakzatok
# ---------------------------------------------------------------------------------------------------------------------
def shade(hexc, k):
    """Szín világosítása (k>0) vagy sötétítése (k<0), -1..1"""
    h = hexc.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    if k >= 0:
        r, g, b = [round(c + (255 - c) * k) for c in (r, g, b)]
    else:
        r, g, b = [round(c * (1 + k)) for c in (r, g, b)]
    return '#%02x%02x%02x' % (r, g, b)


def leaf(x, y, L, ang, fill, w=0.36, vein=True, dark=None):
    """Levél: a töve (x,y), iránya ang (radián), hossza L"""
    c, s = math.cos(ang), math.sin(ang)
    nx, ny = -s, c
    tx, ty = x + c * L, y + s * L
    mx, my = x + c * L * .5, y + s * L * .5
    k = L * w * 1.15
    d = 'M%sQ%s %sQ%s %sZ' % (pt(x, y), pt(mx + nx * k, my + ny * k), pt(tx, ty), pt(mx - nx * k, my - ny * k), pt(x, y))
    dk = dark or shade(fill, -.28)
    o = '<path d="%s" fill="%s" stroke="%s" stroke-width=".7" stroke-linejoin="round"/>' % (d, fill, dk)
    if vein:
        o += '<path d="M%sL%s" stroke="%s" stroke-width=".7" stroke-linecap="round" opacity=".7"/>' % (pt(x, y), pt(x + c * L * .86, y + s * L * .86), shade(fill, .35))
    return o


def blossom(x, y, r, col, center='#ffd84a', n=5, rot=0.0):
    """Öt kerek szirmú virág (cseresznye-, almavirág), kis árnyékkal"""
    o = ''
    for i in range(n):
        a = rot + 2 * math.pi * i / n - math.pi / 2
        cx, cy = x + math.cos(a) * r * .55, y + math.sin(a) * r * .55
        o += '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".6"/>' % (f(cx), f(cy), f(r * .52), col, shade(col, -.22))
    o += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x), f(y), f(r * .3), center)
    o += '<circle cx="%s" cy="%s" r="%s" fill="#fff" opacity=".6"/>' % (f(x - r * .08), f(y - r * .1), f(r * .1))
    return o


def daisy(x, y, r, col='#ffffff', center='#f6c53b', n=11):
    o = ''
    for i in range(n):
        a = 2 * math.pi * i / n
        o += '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" transform="rotate(%s %s %s)" fill="%s" stroke="%s" stroke-width=".5"/>' % (
            f(x + math.cos(a) * r * .62), f(y + math.sin(a) * r * .62), f(r * .42), f(r * .2), f(math.degrees(a)), f(x + math.cos(a) * r * .62), f(y + math.sin(a) * r * .62), col, shade('#9aa6b8', .3))
    return o + '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".5"/>' % (f(x), f(y), f(r * .3), center, shade(center, -.3))


def tulip(x, y, h, col, stem='#3f9a52', lean=0.0):
    """Tulipán: (x,y) a szár alja, h a teljes magasság"""
    w = h * .26
    top = y - h
    cy = top + h * .22
    cx = x + lean
    o = '<path d="M%sQ%s %s" stroke="%s" stroke-width="%s" fill="none" stroke-linecap="round"/>' % (
        pt(x, y), pt(x + lean * .5, y - h * .5), pt(cx, top + h * .3), stem, f(max(1, h * .07)))
    o += leaf(x, y - 1, h * .55, -math.pi / 2 - .5, stem, .3, vein=False) + leaf(x, y - 1, h * .45, -math.pi / 2 + .55, shade(stem, -.12), .3, vein=False)
    d = ('M%sL%sL%sL%sL%sC%s %s %sC%s %s %sZ' % (
        pt(cx - w, cy - h * .16), pt(cx - w * .5, cy - h * .02), pt(cx, cy - h * .2), pt(cx + w * .5, cy - h * .02), pt(cx + w, cy - h * .16),
        pt(cx + w * 1.08, cy + h * .22), pt(cx + w * .55, cy + h * .38), pt(cx, cy + h * .38),
        pt(cx - w * .55, cy + h * .38), pt(cx - w * 1.08, cy + h * .22), pt(cx - w, cy - h * .16)))
    o += '<path d="%s" fill="%s" stroke="%s" stroke-width=".7" stroke-linejoin="round"/>' % (d, col, shade(col, -.3))
    o += '<path d="M%sQ%s %s" stroke="%s" stroke-width="%s" fill="none" stroke-linecap="round" opacity=".7"/>' % (
        pt(cx - w * .3, cy - h * .02), pt(cx - w * .5, cy + h * .14), pt(cx - w * .3, cy + h * .28), shade(col, .5), f(max(.8, h * .05)))
    return o


def egg(x, y, w, h, base, pat=0, c1='#ffffff', c2='#f4a6c0'):
    """Tojás: középpont (x,y), szélesség w, magasság h. pat: 0 sima, 1 sávos, 2 pöttyös, 3 cikkcakk"""
    top, bot = y - h / 2, y + h / 2
    d = ('M%sC%s %s %sC%s %s %sZ' % (
        pt(x, top), pt(x + w * .36, top), pt(x + w * .68, bot - h * .06), pt(x, bot),
        pt(x - w * .68, bot - h * .06), pt(x - w * .36, top), pt(x, top)))
    global _EID
    _EID += 1
    cid = 'e%d' % _EID
    o = '<defs><clipPath id="%s"><path d="%s"/></clipPath></defs>' % (cid, d)
    o += '<g clip-path="url(#%s)"><path d="%s" fill="%s"/>' % (cid, d, base)
    if pat == 1:
        o += '<rect x="%s" y="%s" width="%s" height="%s" fill="%s"/><rect x="%s" y="%s" width="%s" height="%s" fill="%s"/>' % (
            f(x - w), f(y - h * .12), f(w * 2), f(h * .1), c1, f(x - w), f(y + h * .05), f(w * 2), f(h * .08), c2)
    elif pat == 2:
        for dx, dy in [(-.22, -.18), (.2, -.22), (0, -.02), (-.24, .16), (.22, .14), (0, .28)]:
            o += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x + dx * w), f(y + dy * h), f(w * .09), c1)
    elif pat == 3:
        zz = 'M%s' % pt(x - w * .6, y)
        for i in range(8):
            zz += 'L%s' % pt(x - w * .6 + (i + 1) * w * .15, y + (-h * .07 if i % 2 == 0 else h * .07))
        o += '<path d="%s" stroke="%s" stroke-width="%s" fill="none"/>' % (zz, c1, f(max(.9, h * .07)))
    o += '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="#fff" opacity=".45" transform="rotate(-20 %s %s)"/></g>' % (
        f(x - w * .2), f(y - h * .22), f(w * .1), f(h * .17), f(x - w * .2), f(y - h * .22))
    o += '<path d="%s" fill="none" stroke="%s" stroke-width=".8"/>' % (d, shade(base, -.3))
    return o


def star(x, y, r, fill, n=5, inner=.45, rot=-math.pi / 2, stroke=None, sw=.7):
    pts = []
    for i in range(n * 2):
        a = rot + math.pi * i / n
        rr = r if i % 2 == 0 else r * inner
        pts.append(pt(x + math.cos(a) * rr, y + math.sin(a) * rr))
    return '<path d="M%sZ" fill="%s" stroke="%s" stroke-width="%s" stroke-linejoin="round"/>' % ('L'.join(pts), fill, stroke or shade(fill, -.3), sw)


def sparkle(x, y, r, fill='#fff', op=1):
    d = 'M%s Q%s %s Q%s %s Q%s %s Q%s %sZ' % (pt(x, y - r), pt(x, y), pt(x + r, y), pt(x, y), pt(x, y + r), pt(x, y), pt(x - r, y), pt(x, y), pt(x, y - r))
    return '<path d="%s" fill="%s" opacity="%s"/>' % (d, fill, op)


def heart(x, y, r, fill, stroke=None):
    d = ('M%sC%s %s %sC%s %s %sZ' % (
        pt(x, y + r * .95), pt(x - r * 1.5, y - r * .1), pt(x - r * .9, y - r * 1.15), pt(x, y - r * .35),
        pt(x + r * .9, y - r * 1.15), pt(x + r * 1.5, y - r * .1), pt(x, y + r * .95)))
    return '<path d="%s" fill="%s" stroke="%s" stroke-width=".7" stroke-linejoin="round"/>' % (d, fill, stroke or shade(fill, -.25))


def cloud(x, y, w, fill='#ffffff', sh='#cfe3f5', line='#9fc3e8'):
    """Felhő: alsó éle y-nál, w szélesen; kék körvonal, árnyék és fény (világos háttéren is látszik)"""
    parts = [(-.28, -.02, .2), (-.08, -.2, .26), (.16, -.12, .22), (.34, .0, .16), (-.4, .04, .12)]
    o = ''
    for dx, dy, rr in parts:
        o += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x + dx * w), f(y + dy * w + 1.4), f(rr * w + 1), line)
    o += '<rect x="%s" y="%s" width="%s" height="%s" rx="%s" fill="%s"/>' % (f(x - .45 * w - 1), f(y - .06 * w + .4), f(.9 * w + 2), f(.12 * w + 2.2), f(.06 * w + 1), line)
    for dx, dy, rr in parts:
        o += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x + dx * w), f(y + dy * w + 1.4), f(rr * w), sh)
    o += '<rect x="%s" y="%s" width="%s" height="%s" rx="%s" fill="%s"/>' % (f(x - .45 * w), f(y - .06 * w + 1.4), f(.9 * w), f(.12 * w), f(.06 * w), sh)
    for dx, dy, rr in parts:
        o += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x + dx * w), f(y + dy * w), f(rr * w), fill)
    o += '<rect x="%s" y="%s" width="%s" height="%s" rx="%s" fill="%s"/>' % (f(x - .45 * w), f(y - .06 * w), f(.9 * w), f(.12 * w), f(.06 * w), fill)
    return o


def flame(x, y, h, col1='#ff8a1c', col2='#ffd24a', core='#fff3b8'):
    """Láng: alja (x,y), magassága h"""
    w = h * .36
    d = ('M%sC%s %s %sC%s %s %sC%s %s %sC%s %s %sZ' % (
        pt(x, y - h), pt(x + w * .35, y - h * .72), pt(x + w * 1.1, y - h * .5), pt(x + w * .95, y - h * .24),
        pt(x + w * .85, y - h * .04), pt(x + w * .35, y), pt(x, y),
        pt(x - w * .35, y), pt(x - w * .85, y - h * .04), pt(x - w * .95, y - h * .24),
        pt(x - w * 1.1, y - h * .5), pt(x - w * .35, y - h * .72), pt(x, y - h)))
    o = '<path d="%s" fill="%s"/>' % (d, col1)
    d2 = ('M%sC%s %s %sC%s %s %sQ%s %sZ' % (
        pt(x, y - h * .66), pt(x + w * .55, y - h * .42), pt(x + w * .6, y - h * .1), pt(x + w * .3, y),
        pt(x - w * .3, y), pt(x - w * .6, y - h * .1), pt(x - w * .6, y - h * .42), pt(x - w * .1, y - h * .55), pt(x, y - h * .66)))
    o += '<path d="%s" fill="%s"/>' % (d2, col2)
    o += '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="%s"/>' % (f(x), f(y - h * .16), f(w * .32), f(h * .17), core)
    return o


def grapes(x, y, r, col='#6a3d9a', stem='#5a3a22'):
    """Szőlőfürt: a kocsány teteje (x,y); lefelé szűkül"""
    o = '<path d="M%sl0 -%s" stroke="%s" stroke-width="1.6" stroke-linecap="round"/>' % (pt(x, y), f(r * .9), stem)
    rows = [3, 3, 2, 1] if r >= 3 else [2, 2, 1]
    cy = y + r * .6
    for ri, n in enumerate(rows):
        for k in range(n):
            cx = x + (k - (n - 1) / 2) * r * 1.8
            o += '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".6"/>' % (f(cx), f(cy), f(r), col, shade(col, -.35))
            o += '<circle cx="%s" cy="%s" r="%s" fill="#fff" opacity=".55"/>' % (f(cx - r * .32), f(cy - r * .34), f(r * .26))
        cy += r * 1.55
    return o


def ribbon_bow(x, y, s, col):
    o = ('<path d="M%sC%s %s %sC%s %s %sZ" fill="%s" stroke="%s" stroke-width=".7"/>' % (
        pt(x, y), pt(x - s * .9, y - s * 1.0), pt(x - s * 1.7, y - s * .1), pt(x - s * 1.1, y + s * .6),
        pt(x - s * .6, y + s * .8), pt(x - s * .3, y + s * .4), pt(x, y), col, shade(col, -.3)))
    o += ('<path d="M%sC%s %s %sC%s %s %sZ" fill="%s" stroke="%s" stroke-width=".7"/>' % (
        pt(x, y), pt(x + s * .9, y - s * 1.0), pt(x + s * 1.7, y - s * .1), pt(x + s * 1.1, y + s * .6),
        pt(x + s * .6, y + s * .8), pt(x + s * .3, y + s * .4), pt(x, y), shade(col, -.08), shade(col, -.3)))
    o += '<path d="M%sl%s %sl%s %sl%s %sz" fill="%s"/>' % (pt(x - s * .1, y + s * .1), f(-s * .5), f(s * 1.5), f(s * .35), f(-s * .25), f(s * .3), f(s * .4), shade(col, -.15))
    o += '<path d="M%sl%s %sl%s %sl%s %sz" fill="%s"/>' % (pt(x + s * .1, y + s * .1), f(s * .5), f(s * 1.5), f(-s * .35), f(-s * .25), f(-s * .3), f(s * .4), shade(col, -.2))
    o += '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".7"/>' % (f(x), f(y), f(s * .38), shade(col, .1), shade(col, -.3))
    return o


# ---------------------------------------------------------------------------------------------------------------------
# Közös építőelemek a csempékhez
# ---------------------------------------------------------------------------------------------------------------------
def arc_points(n, W=360, y0=3, sag=19):
    """Két lógó ív egy 360 széles csempén: (x, y, meredekség-szög) listája; a csempe szélén és közepén a kötél a felfüggesztésnél van"""
    half = W / 2
    out = []
    for arc in range(2):
        x0 = arc * half
        for i in range(n):
            t = (i + .5) / n
            x = x0 + t * half
            y = y0 + 4 * sag * t * (1 - t)
            slope = 4 * sag * (1 - 2 * t) / half
            out.append((x, y, math.atan(slope)))
    return out


def cord_path(W=360, y0=3, sag=19, col='#6b5a4a', w=1.4):
    h = W / 2
    return '<path d="M0 %s Q%s %s %s %s Q%s %s %s %s" fill="none" stroke="%s" stroke-width="%s" stroke-linecap="round"/>' % (
        f(y0), f(h / 2), f(y0 + sag * 2), f(h), f(y0), f(h + h / 2), f(y0 + sag * 2), f(W), f(y0), col, f(w))


def pennant(x, y, ang, w, h, col, tip=0.0, edge=None):
    """Zászlócska a kötélről lógva: a teteje (x,y), a hegye lefelé (kissé a kötél lejtése szerint megdöntve)"""
    ca, sa = math.cos(ang * .5), math.sin(ang * .5)

    def rot(dx, dy):
        return (x + dx * ca - dy * sa, y + dx * sa + dy * ca)
    a, b = rot(-w / 2, 0), rot(w / 2, 0)
    if tip:
        c1 = rot(w / 2, h * .5)
        c2 = rot(w * .12, h * .6)
        t = rot(tip * w, h)
        c3 = rot(-w * .1, h * .85)
        c4 = rot(-w / 2, h * .5)
        d = 'M%sL%sC%s %s %sC%s %s %sZ' % (pt(*a), pt(*b), pt(*c1), pt(*c2), pt(*t), pt(*c3), pt(*c4), pt(*a))
    else:
        d = 'M%sL%sL%sZ' % (pt(*a), pt(*b), pt(*rot(0, h)))
    o = '<path d="%s" fill="%s" stroke="%s" stroke-width=".7" stroke-linejoin="round"/>' % (d, col, edge or shade(col, -.3))
    m = rot(-w * .18, h * .1)
    o += '<path d="M%sL%s" stroke="%s" stroke-width="1.1" stroke-linecap="round" opacity=".55"/>' % (pt(*rot(-w * .3, h * .08)), pt(*rot(-w * .08, h * .5)), shade(col, .6))
    return o


def rounded_scallop(W, y, depth, n, col, edge=None, rnd=None, top=0):
    """Vízszintes sáv, alul szabályos körívekkel (a kártyaszegély takarásához): y-ig tömör, alatta n ív"""
    w = W / n
    d = 'M0 %s H%s V%s' % (f(top), f(W), f(y))
    x = W
    for i in range(n):
        nx = x - w
        d += 'Q%s %s %s %s' % (f((x + nx) / 2), f(y + depth * 1.35), f(nx), f(y))
        x = nx
    d += 'Z'
    return '<path d="%s" fill="%s"%s/>' % (d, col, (' stroke="%s" stroke-width=".7"' % edge) if edge else '')


# ---------------------------------------------------------------------------------------------------------------------
# Virágfejek (a díszsorokhoz): mind a (x, y) középpont körül, r sugárral
# ---------------------------------------------------------------------------------------------------------------------
def rose_head(x, y, r, col='#e0507a'):
    """Rózsa fentről: egymásba rakott szirom-gyűrűk"""
    dk, lt = shade(col, -.3), shade(col, .32)
    o = '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".7"/>' % (f(x), f(y), f(r), col, dk)
    o += '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".6"/>' % (f(x + r * .05), f(y + r * .04), f(r * .68), lt, dk)
    o += '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".6"/>' % (f(x - r * .03), f(y - r * .02), f(r * .42), col, dk)
    o += '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".5"/>' % (f(x + r * .03), f(y), f(r * .2), lt, dk)
    return o


def lily_head(x, y, r, col='#ffffff', center='#f6c53b'):
    """Liliom (Nagyboldogasszony): hat hegyes szirom"""
    o = ''
    for i in range(6):
        a = 2 * math.pi * i / 6 - math.pi / 2
        ex, ey = x + math.cos(a) * r, y + math.sin(a) * r
        nx, ny = -math.sin(a), math.cos(a)
        mx, my = x + math.cos(a) * r * .55, y + math.sin(a) * r * .55
        o += '<path d="M%sQ%s %sQ%s %sZ" fill="%s" stroke="%s" stroke-width=".6"/>' % (
            pt(x, y), pt(mx + nx * r * .5, my + ny * r * .5), pt(ex, ey), pt(mx - nx * r * .5, my - ny * r * .5), pt(x, y), col, '#9fb2c8')
    for i in range(3):
        a = 2 * math.pi * i / 3 + .5
        o += '<path d="M%sL%s" stroke="%s" stroke-width=".8"/><circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (
            pt(x, y), pt(x + math.cos(a) * r * .55, y + math.sin(a) * r * .55), '#c58a1a',
            f(x + math.cos(a) * r * .55), f(y + math.sin(a) * r * .55), f(r * .12), center)
    return o


def carnation(x, y, r, col='#d8283f'):
    """Szegfű (május 1.): fodros szélű gömb"""
    o = ''
    for i in range(9):
        a = 2 * math.pi * i / 9
        o += '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".6"/>' % (f(x + math.cos(a) * r * .62), f(y + math.sin(a) * r * .62), f(r * .42), col, shade(col, -.35))
    o += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x), f(y), f(r * .55), shade(col, -.1))
    for i in range(5):
        a = 2 * math.pi * i / 5 + .3
        o += '<path d="M%sL%s" stroke="%s" stroke-width=".8" stroke-linecap="round"/>' % (pt(x, y), pt(x + math.cos(a) * r * .5, y + math.sin(a) * r * .5), shade(col, .45))
    return o


def willow(x, y, L, ang, n=4, rx=None, ry=None):
    """Barkás fűzfaág: vékony barna szár, mentén váltakozva ezüstös, bolyhos barkák"""
    c, s_ = math.cos(ang), math.sin(ang)
    ex, ey = x + c * L, y + s_ * L
    o = '<path d="M%sL%s" stroke="#7a5a3c" stroke-width="1.3" stroke-linecap="round"/>' % (pt(x, y), pt(ex, ey))
    for i in range(n):
        t = .3 + .7 * i / max(1, n - 1) * .95
        side = 1 if i % 2 else -1
        bx, by = x + c * L * t, y + s_ * L * t
        a2 = ang + side * .75
        rx_, ry_ = rx or (L * .09 + 1.1), ry or (L * .15 + 1.4)
        cx_, cy_ = bx + math.cos(a2) * ry_ * .9, by + math.sin(a2) * ry_ * .9
        o += '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" transform="rotate(%s %s %s)" fill="#d4d7dc" stroke="#8d939c" stroke-width=".6"/>' % (
            f(cx_), f(cy_), f(rx_), f(ry_), f(math.degrees(a2) - 90), f(cx_), f(cy_))
        o += '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" transform="rotate(%s %s %s)" fill="#fff" opacity=".75"/>' % (
            f(cx_ - rx_ * .25), f(cy_ - ry_ * .2), f(rx_ * .35), f(ry_ * .5), f(math.degrees(a2) - 90), f(cx_), f(cy_))
    return o


def petal_shape(x, y, L, ang, fill, w=.5):
    return leaf(x, y, L, ang, fill, w, vein=False, dark=shade(fill, -.22))


def tiny_egg(x, y, s, i, pal):
    pats = [(0, '#fff', '#fff'), (1, '#fff', pal[(i + 1) % len(pal)]), (2, '#fff', '#fff'), (3, '#fff', '#fff')]
    pat, c1, c2 = pats[i % 4]
    return egg(x, y, s * .8, s, pal[i % len(pal)], pat, c1, c2)


# ---------------------------------------------------------------------------------------------------------------------
# RÉT-család (húsvét, virágvasárnap, Úrnapja, május 1., Nagyboldogasszony): zöld inda, virágok, fűcsomók
# spec: leaf (3 zöld), heads: [(x,y,r) -> svg ...], tall: [(x,base_y,h) -> svg ...] (szálas virágok a fűben), pendant: [(x,y,size,i) -> svg ...]
# ---------------------------------------------------------------------------------------------------------------------
def meadow_garland(spec, rnd):
    L = spec['leaf']
    b = '<path d="M0 3Q90 41 180 3Q270 41 360 3" fill="none" stroke="%s" stroke-width="3.6" stroke-linecap="round"/>' % shade(L[0], -.35)
    pts = arc_points(24)
    for i, (x, y, a) in enumerate(pts):
        side = 1 if i % 2 else -1
        for k in range(2):
            ang = math.pi / 2 + a + side * rnd.uniform(.35, 1.0) + (k * .0)
            b += leaf(x + rnd.uniform(-1, 1), y, rnd.uniform(8, 12), ang, L[(i + k) % 3], .34)
    heads = spec['heads']
    fl = arc_points(9)
    for i, (x, y, a) in enumerate(fl):
        r = rnd.choice([4.4, 5.2, 6])
        b += heads[i % len(heads)](x, y + 3.5, r)
    b += ''.join('<circle cx="%d" cy="3" r="2.4" fill="%s" stroke="%s" stroke-width=".7"/>' % (x, spec['pin'], shade(spec['pin'], -.3)) for x in (0, 180, 360))
    return b


def meadow_cap(spec, rnd):
    """96x28: a fűsáv teteje y=9-nél van (ez esik egybe a kártya külső szélével), fölötte virágok, alatta fodros szegély"""
    L = spec['leaf']
    b = ''
    for i, x in enumerate([6, 22, 38, 55, 71, 88]):                       # szálas virágok (a fűsáv mögött)
        b += spec['tall'][i % len(spec['tall'])](x + rnd.uniform(-2, 2), 11, rnd.uniform(8.5, 10.5))
    d = 'M0 8 H96 V12'
    n = 12
    w = 96 / n
    x = 96
    for i in range(n):
        nx = x - w
        d += 'Q%s %s %s 12' % (f((x + nx) / 2), f(15.6 + rnd.uniform(-.4, 1.4)), f(nx))
        x = nx
    b += '<path d="%s" fill="%s"/>' % (d + 'Z', L[1])
    b += '<path d="M0 8H96V10H0Z" fill="%s"/>' % L[2]
    for i in range(9):                                                       # fűszálak a sáv tetején
        gx = 4 + i * 11 + rnd.uniform(-2, 2)
        b += leaf(gx, 9, rnd.uniform(3.5, 5.5), -math.pi / 2 + rnd.uniform(-.7, .7), L[i % 3], .3, vein=False)
    return b


def meadow_hang(spec, rnd):
    """150x34: vékony szálakon lógó virágok és levelek (a jégcsap helyén)"""
    L = spec['leaf']
    b = ''
    items = [(8, 12), (25, 22), (42, 15), (60, 24), (77, 10), (95, 20), (112, 14), (129, 23), (142, 10)]
    for i, (x, h) in enumerate(items):
        sway = rnd.uniform(-2.5, 2.5)
        b += '<path d="M%sQ%s %s %s" stroke="%s" stroke-width="1.1" fill="none" stroke-linecap="round"/>' % (pt(x, 0), pt(x + sway, h * .5), pt(x - sway * .4, h * .8), pt(x, h - 3), shade(L[0], -.1))
        for k in range(1, int(h / 9)):
            yy = h * .8 * k / (h / 9)
            b += leaf(x, yy, 5.5, (math.pi / 2 + (.9 if k % 2 else -.9)), L[(i + k) % 3], .34, vein=False)
        b += spec['pendant'][i % len(spec['pendant'])](x, h, i)
    return b


def hills(W, H, layers, rnd):
    """Dombsorok: layers = [(y0, [(ciklus, amplitúdó), ...], fázis, szín, árnyék-szín?)]"""
    b = ''
    ys = []
    for y0, amps, ph, col, edge in layers:
        pts = []
        for x in range(0, W + 1, 4):
            y = y0
            for k, (cyc, a) in enumerate(amps):
                y += a * math.sin(2 * math.pi * cyc * x / W + ph * (k + 1))
            pts.append((x, y))
        d = 'M0 %d' % H + ''.join('L%s' % pt(x, y) for x, y in pts) + 'L%d %dZ' % (W, H)
        if edge:
            b += '<path d="%s" fill="%s" transform="translate(0 -1.5)"/>' % (d, edge)
        b += '<path d="%s" fill="%s"/>' % (d, col)
        ys.append(pts)
    return b, ys


def surface_y(pts, x):
    return pts[min(len(pts) - 1, max(0, int(round(x / 4))))][1]


def meadow_ground(spec, rnd):
    W, H = 480, 50
    G = spec['ground']
    b, ys = hills(W, H, [(15, [(2, 3.5), (5, 1.5)], .6, G[0], None), (23, [(3, 3), (7, 1.2)], 2.1, G[1], None), (31, [(2, 3), (6, 1.4)], 4.0, G[2], shade(G[0], -.15))], rnd)
    front = ys[2]
    for i in range(70):                               # fűszálak az első soron
        x = rnd.uniform(2, W - 2)
        y = surface_y(front, x) + rnd.uniform(1, 12)
        b += leaf(x, y, rnd.uniform(4, 7), -math.pi / 2 + rnd.uniform(-.6, .6), rnd.choice(spec['leaf']), .28, vein=False)
    # virágok: a második és az első dombsoron
    for i in range(spec.get('count', 26)):
        x = 8 + (W - 16) * (i + rnd.uniform(.15, .85)) / spec.get('count', 26)
        row = front if i % 3 else ys[1]
        y = surface_y(row, x) + rnd.uniform(2, 9)
        h = rnd.uniform(9, 14)
        b += spec['tall'][i % len(spec['tall'])](x, y + 3, h)
    return b, W, H


# ---------------------------------------------------------------------------------------------------------------------
# ZÁSZLÓS család (farsang, március 15., Pride, augusztus 20.): zászlócskák a kötélen, szalagok, konfetti
# spec: colors (zászlók), band (a kártyaél szalagja), pin, tip (láng-szerű hegy), confetti
# ---------------------------------------------------------------------------------------------------------------------
def bunting_garland(spec, rnd):
    C = spec['colors']
    b = cord_path(col=spec.get('cord', '#7a6a5c'), w=1.5)
    for i, (x, y, a) in enumerate(arc_points(18)):
        w = 16
        b += pennant(x, y + .5, a, w, rnd.uniform(18, 21), C[i % len(C)], spec.get('tip', 0))
    for x in (0, 180, 360):
        b += '<circle cx="%d" cy="3" r="2.6" fill="%s" stroke="%s" stroke-width=".7"/>' % (x, spec['pin'], shade(spec['pin'], -.3))
    return b


def band_rects(colors, y0, y1, W=96):
    h = (y1 - y0) / len(colors)
    return ''.join('<rect x="0" y="%s" width="%d" height="%s" fill="%s"/>' % (f(y0 + i * h), W, f(h + .2), c) for i, c in enumerate(colors))


def bunting_cap(spec, rnd):
    C = spec['colors']
    b = band_rects(spec['band'], 8, 12.2)
    b += '<rect x="0" y="8" width="96" height=".8" fill="#fff" opacity=".55"/>'
    # két lógó kis füzér a szalag alatt
    b += '<path d="M0 12Q24 22 48 12Q72 22 96 12" fill="none" stroke="%s" stroke-width="1" opacity=".8"/>' % spec.get('cord', '#7a6a5c')
    for arc in range(2):
        for i in range(5):
            t = (i + .5) / 5
            x = arc * 48 + t * 48
            y = 12 + 4 * 5 * t * (1 - t)
            a = math.atan(4 * 5 * (1 - 2 * t) / 48)
            b += pennant(x, y + .3, a, 7.4, 9.5, C[(arc * 5 + i) % len(C)], spec.get('tip', 0))
    for i in range(5):
        b += sparkle(rnd.uniform(6, 90), rnd.uniform(1.5, 6.5), rnd.uniform(1.6, 2.6), rnd.choice(['#fff', C[0], C[2 % len(C)]]), .95)
    return b


def streamer(x, h, col, rnd):
    """Hullámos szalag: x-től h hosszan, a végén vágott vég"""
    amp = rnd.uniform(3, 5)
    sgn = rnd.choice([-1, 1])
    d = 'M%sC%s %s %sS%s %s' % (pt(x, 0), pt(x + sgn * amp, h * .22), pt(x - sgn * amp, h * .42), pt(x, h * .6), pt(x + sgn * amp, h * .85), pt(x, h))
    o = '<path d="%s" fill="none" stroke="%s" stroke-width="3.4" stroke-linecap="butt"/>' % (d, shade(col, -.22))
    o += '<path d="%s" fill="none" stroke="%s" stroke-width="2.2" stroke-linecap="butt"/>' % (d, col)
    o += '<path d="%s" fill="none" stroke="%s" stroke-width=".8" opacity=".6" transform="translate(-.7 0)"/>' % (d, shade(col, .6))
    return o


def bunting_hang(spec, rnd):
    C = spec['colors']
    b = ''
    items = [(8, 14), (24, 26), (40, 18), (58, 28), (74, 12), (92, 24), (108, 17), (126, 27), (142, 13)]
    for i, (x, h) in enumerate(items):
        b += streamer(x, h, C[i % len(C)], rnd)
    for i in range(10):
        x, y = rnd.uniform(4, 146), rnd.uniform(6, 30)
        c = rnd.choice(C)
        b += '<rect x="%s" y="%s" width="3" height="1.8" rx=".4" transform="rotate(%d %s %s)" fill="%s"/>' % (f(x), f(y), rnd.randint(0, 150), f(x), f(y), c)
    return b


def bunting_ground(spec, rnd):
    W, H = 480, 50
    hl = spec['hills']
    layers = []
    for i, c in enumerate(hl):
        layers.append((13 + i * 9, [(2 + i, 3.2), (5 + i, 1.2)], .6 + i * 1.5, c, shade(hl[0], .25) if i == len(hl) - 1 else None))
    b, ys = hills(W, H, layers, rnd)
    for i in range(spec.get('dots', 60)):
        x = rnd.uniform(3, W - 3)
        row = ys[rnd.randrange(len(ys))]
        y = surface_y(row, x) + rnd.uniform(3, 14)
        c = rnd.choice(spec['colors'])
        if i % 3 == 0:
            b += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x), f(y), f(rnd.uniform(1.2, 2)), c)
        else:
            b += '<rect x="%s" y="%s" width="4" height="2" rx=".5" transform="rotate(%d %s %s)" fill="%s"/>' % (f(x), f(y), rnd.randint(0, 170), f(x), f(y), c)
    return b, W, H


# ---------------------------------------------------------------------------------------------------------------------
# CSILLAGOS család (újév, vízkereszt): arany csillagok fonalon, ragyogás
# ---------------------------------------------------------------------------------------------------------------------
def glow(x, y, r, col):
    gid = 'g%d' % (abs(int(x * 7 + y * 13 + r * 3)) % 9999)
    return ('<defs><radialGradient id="%s"><stop offset="0" stop-color="%s" stop-opacity=".75"/><stop offset="1" stop-color="%s" stop-opacity="0"/></radialGradient></defs>'
            '<circle cx="%s" cy="%s" r="%s" fill="url(#%s)"/>' % (gid, col, col, f(x), f(y), f(r), gid))


def stars_garland(spec, rnd):
    S = spec['stars']
    b = cord_path(col=spec.get('cord', '#c9a24a'), w=1.2)
    for i, (x, y, a) in enumerate(arc_points(15)):
        th = rnd.choice([5, 9, 13, 7])
        r = rnd.choice([4.6, 5.8, 3.8, 6.8]) if i % 2 == 0 else rnd.choice([3.6, 4.4])
        c = S[i % len(S)]
        b += '<path d="M%sL%s" stroke="%s" stroke-width=".8"/>' % (pt(x, y), pt(x, y + th), spec.get('cord', '#c9a24a'))
        b += glow(x, y + th + r * .2, r * 1.5, c)
        b += star(x, y + th + r * .25, r, c, inner=.46 if r > 5 else .5)
    for i in range(10):
        x, y, a = arc_points(40)[rnd.randrange(80)]
        b += sparkle(x + rnd.uniform(-5, 5), y + rnd.uniform(14, 18), rnd.uniform(1.6, 2.6), '#fff', .9)
    for x in (0, 180, 360):
        b += star(x, 3, 3.2, S[0])
    return b


def stars_cap(spec, rnd):
    S = spec['stars']
    b = band_rects(spec['band'], 8, 12.2) + '<rect x="0" y="8" width="96" height=".8" fill="#fff" opacity=".6"/>'
    for i, x in enumerate([9, 27, 45, 62, 80]):
        r = rnd.choice([3.6, 4.6, 3.2])
        b += star(x + rnd.uniform(-2, 2), 8 - r * .55, r, S[i % len(S)], inner=.48)
    for i in range(6):
        b += sparkle(rnd.uniform(3, 93), rnd.uniform(1.5, 6), rnd.uniform(1.4, 2.2), '#fff', .95)
    for i in range(8):
        b += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(rnd.uniform(2, 94)), f(rnd.uniform(13, 18)), f(rnd.uniform(.5, .9)), rnd.choice(S))
    return b


def stars_hang(spec, rnd):
    S = spec['stars']
    b = ''
    items = [(9, 10, 3.6), (25, 22, 5), (42, 14, 4), (60, 25, 5.4), (77, 9, 3.4), (95, 20, 4.6), (112, 13, 3.8), (129, 24, 5), (144, 10, 3.4)]
    for i, (x, h, r) in enumerate(items):
        c = S[i % len(S)]
        b += '<path d="M%sL%s" stroke="%s" stroke-width=".8"/>' % (pt(x, 0), pt(x, h), spec.get('cord', '#c9a24a'))
        b += glow(x, h + r * .2, r * 1.6, c) + star(x, h + r * .3, r, c, inner=.48)
    for i in range(10):
        b += sparkle(rnd.uniform(3, 147), rnd.uniform(4, 32), rnd.uniform(1.2, 2), '#fff', .9)
    return b


def skyline_ground(spec, rnd):
    """Éjszakai város a képernyő alján: sziluett, ablakok, tornyok; fölötte tűzijáték-virágok (spec: sky, sil, windows, bursts)"""
    W, H = 480, 50
    b = ''
    for (x, y, r, c) in spec['bursts']:
        y = max(y, r * 1.12 + 3)   # a tűzijáték sugarai ne érjék el a csempe tetejét (ott levágódnának)
        for k in range(14):
            a = 2 * math.pi * k / 14
            b += '<path d="M%sL%s" stroke="%s" stroke-width="1.2" stroke-linecap="round" opacity=".9"/>' % (pt(x + math.cos(a) * r * .35, y + math.sin(a) * r * .35), pt(x + math.cos(a) * r, y + math.sin(a) * r), c)
            b += '<circle cx="%s" cy="%s" r="1.3" fill="%s"/>' % (f(x + math.cos(a) * r * 1.12), f(y + math.sin(a) * r * 1.12), c)
        b += '<circle cx="%s" cy="%s" r="1.8" fill="#fff"/>' % (f(x), f(y))
    x = 0
    sil = spec['sil']
    rects = ''
    wins = ''
    while x < W:
        w = rnd.choice([14, 18, 22, 26, 16])
        h = rnd.choice([12, 16, 21, 26, 18, 14])
        rects += '<rect x="%d" y="%d" width="%d" height="%d" fill="%s"/>' % (x, H - h, w, h, sil)
        if rnd.random() < .22:
            rects += '<path d="M%d %dL%s %dL%d %dZ" fill="%s"/>' % (x + 1, H - h, f(x + w / 2), H - h - 9, x + w - 1, H - h, sil)
        for wy in range(H - h + 3, H - 3, 5):
            for wx in range(x + 3, x + w - 3, 5):
                if rnd.random() < .45:
                    wins += '<rect x="%d" y="%d" width="2" height="2.4" fill="%s" opacity="%s"/>' % (wx, wy, rnd.choice(spec['windows']), f(rnd.choice([.7, .9, 1])))
        x += w + rnd.choice([0, 0, 2])
    return b + rects + wins, W, H


def dunes_ground(spec, rnd):
    W, H = 480, 50
    b, ys = hills(W, H, [(16, [(2, 3.5), (4, 1.4)], .6, spec['hills'][0], None), (25, [(3, 3), (6, 1.2)], 2.1, spec['hills'][1], None), (33, [(2, 3), (5, 1.4)], 4.0, spec['hills'][2], shade(spec['hills'][0], .2))], rnd)
    for i in range(40):
        x = rnd.uniform(4, W - 4)
        b += sparkle(x, surface_y(ys[2], x) + rnd.uniform(2, 14), rnd.uniform(1.4, 2.6), rnd.choice(['#fff6c8', '#ffe27a', '#fff']), .95)
    return b, W, H


# ---------------------------------------------------------------------------------------------------------------------
# LÁNGOS család (pünkösd): lángnyelv-alakú zászlók, lógó lángnyelvek
# ---------------------------------------------------------------------------------------------------------------------
def tongue(x, h, w, c1, c2, flip=1):
    """Lefelé lógó lángnyelv: tetején széles, a vége S-alakban kihegyesedik"""
    d = 'M%sL%sC%s %s %sC%s %s %sZ' % (
        pt(x - w / 2, 0), pt(x + w / 2, 0), pt(x + w / 2, h * .5), pt(x + w * .15 * flip, h * .62), pt(x + w * .45 * flip, h),
        pt(x - w * .2 * flip, h * .82), pt(x - w / 2, h * .55), pt(x - w / 2, 0))
    o = '<path d="%s" fill="%s" stroke="%s" stroke-width=".6"/>' % (d, c1, shade(c1, -.3))
    d2 = 'M%sL%sC%s %s %sC%s %s %sZ' % (
        pt(x - w * .22, 0), pt(x + w * .22, 0), pt(x + w * .22, h * .38), pt(x + w * .08 * flip, h * .46), pt(x + w * .2 * flip, h * .7),
        pt(x - w * .15, h * .5), pt(x - w * .22, h * .3), pt(x - w * .22, 0))
    return o + '<path d="%s" fill="%s"/>' % (d2, c2)


def flames_hang(spec, rnd):
    b = ''
    items = [(9, 13), (24, 26), (41, 17), (58, 29), (75, 11), (92, 23), (109, 16), (126, 28), (142, 12)]
    for i, (x, h) in enumerate(items):
        c1, c2 = spec['tongues'][i % len(spec['tongues'])]
        b += tongue(x, h, rnd.uniform(9, 12), c1, c2, 1 if i % 2 else -1)
    return b


def flames_cap(spec, rnd):
    b = band_rects(spec['band'], 8, 12.2) + '<rect x="0" y="8" width="96" height=".8" fill="#fff" opacity=".5"/>'
    for i, x in enumerate([7, 21, 36, 51, 66, 80, 91]):
        c1, c2 = spec['tongues'][i % len(spec['tongues'])]
        b += flame(x, 9.4, rnd.choice([8, 9, 6.5, 8.6]), c1, c2, '#fff6c8')
    for i in range(5):
        b += '<circle cx="%s" cy="%s" r=".9" fill="%s"/>' % (f(rnd.uniform(2, 94)), f(rnd.uniform(13, 18)), rnd.choice(['#ffd24a', '#ff8a1c']))
    return b


def embers_ground(spec, rnd):
    W, H = 480, 50
    hl = spec['hills']
    b, ys = hills(W, H, [(14, [(2, 3.5), (5, 1.5)], .6, hl[0], None), (23, [(3, 3), (7, 1.2)], 2.1, hl[1], None), (31, [(2, 3), (6, 1.4)], 4.0, hl[2], shade(hl[0], .25))], rnd)
    for i in range(22):
        x = rnd.uniform(6, W - 6)
        b += flame(x, surface_y(ys[2], x) + rnd.uniform(4, 15), rnd.uniform(7, 11), '#ff8a1c', '#ffd24a', '#fff6c8')
    for i in range(30):
        x = rnd.uniform(3, W - 3)
        b += '<circle cx="%s" cy="%s" r="%s" fill="%s" opacity=".9"/>' % (f(x), f(surface_y(ys[2], x) + rnd.uniform(2, 16)), f(rnd.uniform(.7, 1.4)), rnd.choice(['#ffd24a', '#ffe9a0', '#ff8a1c']))
    return b, W, H


# ---------------------------------------------------------------------------------------------------------------------
# FELHŐS család (áldozócsütörtök): puha felhők
# ---------------------------------------------------------------------------------------------------------------------
def clouds_garland(spec, rnd):
    b = ''
    pts = arc_points(26)
    rs = [rnd.uniform(5.2, 7) for _ in pts]
    extra = [(x + rnd.uniform(-3, 3), y + rnd.uniform(-1, 1) + 1, rnd.uniform(4, 6)) for x, y, a in pts[::3]]
    for (x, y, a), r in zip(pts, rs):                                  # körvonal, árnyék, fehér test: három réteg
        b += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x), f(y + 3), f(r + 1), spec['line'])
    for x, y, r in extra:
        b += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x), f(y + 3), f(r + 1), spec['line'])
    for (x, y, a), r in zip(pts, rs):
        b += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x), f(y + 4), f(r), spec['shadow'])
    for (x, y, a), r in zip(pts, rs):
        b += '<circle cx="%s" cy="%s" r="%s" fill="#fff"/>' % (f(x), f(y + 2.6), f(r))
    for x, y, r in extra:
        b += '<circle cx="%s" cy="%s" r="%s" fill="#fff"/>' % (f(x), f(y + 2), f(r))
    for x in (0, 180, 360):
        b += sparkle(x, 8, 3, '#ffe9a0')
    for i in range(8):
        x, y, a = pts[rnd.randrange(len(pts))]
        b += sparkle(x + rnd.uniform(-4, 4), y + rnd.uniform(12, 17), rnd.uniform(1.4, 2.2), '#ffe9a0', .95)
    return b


def clouds_cap(spec, rnd):
    b = ''
    xs = [6, 20, 34, 48, 62, 76, 90]
    rs = [rnd.uniform(4.8, 6) for _ in xs]
    tops = [(x, 5.2, rnd.uniform(3.6, 5)) for x in [13, 41, 69, 95, 0]]
    for x, r in zip(xs, rs):
        b += '<circle cx="%s" cy="9.6" r="%s" fill="%s"/>' % (f(x), f(r + 1), spec['line'])
    for x, y, r in tops:
        b += '<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(x), f(y), f(r + 1), spec['line'])
    for x, r in zip(xs, rs):
        b += '<circle cx="%s" cy="10.6" r="%s" fill="%s"/>' % (f(x), f(r), spec['shadow'])
    for x, r in zip(xs, rs):
        b += '<circle cx="%s" cy="9.2" r="%s" fill="#fff"/>' % (f(x), f(r))
    for x, y, r in tops:
        b += '<circle cx="%s" cy="%s" r="%s" fill="#fff"/>' % (f(x), f(y), f(r))
    b += '<rect x="0" y="8" width="96" height="4.4" fill="#fff"/>'
    for x in (30, 66):
        b += sparkle(x, 2.4, 1.8, '#ffe9a0')
    return b


def clouds_hang(spec, rnd):
    b = ''
    items = [(10, 10), (27, 18), (44, 13), (63, 20), (80, 9), (98, 17), (115, 12), (131, 19), (145, 9)]
    for i, (x, h) in enumerate(items):
        b += '<path d="M%sL%s" stroke="#cfe3f5" stroke-width=".9" stroke-dasharray="1.5 2"/>' % (pt(x, 0), pt(x, h - 3))
        b += cloud(x, h + 4, rnd.choice([13, 15, 17]), '#ffffff', spec['shadow'])
    return b


def cloudbank_ground(spec, rnd):
    W, H = 480, 50
    b = ''
    for layer, (y, rr, col, line) in enumerate([(22, (9, 15), '#c7ddf3', None), (30, (9, 14), '#e2eefa', '#a9c8ea'), (40, (8, 13), '#ffffff', '#a9c8ea')]):
        cs = []
        x = -8
        while x < W + 8:
            r = rnd.uniform(*rr)
            cs.append((x, y + rnd.uniform(-3, 3), r))
            x += r * 1.1
        if line:
            b += ''.join('<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(cx), f(cy - .2), f(r + 1.1), line) for cx, cy, r in cs)
        b += ''.join('<circle cx="%s" cy="%s" r="%s" fill="%s"/>' % (f(cx), f(cy), f(r), col) for cx, cy, r in cs)
        b += '<rect x="0" y="%d" width="%d" height="%d" fill="%s"/>' % (y + 6, W, H, col)
    for i in range(16):
        b += sparkle(rnd.uniform(6, W - 6), rnd.uniform(14, 34), rnd.uniform(1.4, 2.6), '#ffe9a0', .95)
    return b, W, H


# ---------------------------------------------------------------------------------------------------------------------
# SZŐLŐS-LEVELES család (Márton-nap): őszi levelek, szőlőfürtök
# ---------------------------------------------------------------------------------------------------------------------
def oak_leaf(x, y, L, ang, fill):
    """Kerek karéjú őszi levél (tölgy), a töve (x,y)"""
    o = ''
    c, s = math.cos(ang), math.sin(ang)
    o += '<path d="M%sL%s" stroke="%s" stroke-width="1.1" stroke-linecap="round"/>' % (pt(x, y), pt(x + c * L * .22, y + s * L * .22), shade(fill, -.4))
    bx, by = x + c * L * .2, y + s * L * .2
    for k, (t, w_) in enumerate([(.25, .22), (.5, .27), (.75, .2)]):
        for side in (-1, 1):
            nx, ny = -s * side, c * side
            o += '<circle cx="%s" cy="%s" r="%s" fill="%s" stroke="%s" stroke-width=".5"/>' % (f(bx + c * L * t + nx * L * .16), f(by + s * L * t + ny * L * .16), f(L * w_ * .6), fill, shade(fill, -.3))
    o += '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" transform="rotate(%s %s %s)" fill="%s"/>' % (
        f(bx + c * L * .5), f(by + s * L * .5), f(L * .42), f(L * .17), f(math.degrees(ang)), f(bx + c * L * .5), f(by + s * L * .5), fill)
    o += '<path d="M%sL%s" stroke="%s" stroke-width=".6" opacity=".6"/>' % (pt(bx, by), pt(bx + c * L * .85, by + s * L * .85), shade(fill, .35))
    return o


def autumn_garland(spec, rnd):
    A = spec['autumn']
    b = '<path d="M0 3Q90 41 180 3Q270 41 360 3" fill="none" stroke="#5a3a22" stroke-width="3" stroke-linecap="round"/>'
    for i, (x, y, a) in enumerate(arc_points(17)):
        side = 1 if i % 2 else -1
        b += oak_leaf(x + rnd.uniform(-2, 2), y, rnd.uniform(11, 15), math.pi / 2 + a + side * rnd.uniform(.5, 1.0), A[i % len(A)])
    for i, (x, y, a) in enumerate(arc_points(5)):
        b += grapes(x + rnd.uniform(-3, 3), y + 3, 2.9, spec['grape'][i % len(spec['grape'])])
    for x in (0, 180, 360):
        b += '<circle cx="%d" cy="3" r="2.4" fill="#8a5a2c" stroke="#5a3a22" stroke-width=".7"/>' % x
    return b


def autumn_cap(spec, rnd):
    A = spec['autumn']
    b = '<rect x="0" y="8" width="96" height="4.2" fill="%s"/>' % spec['band']
    b += '<rect x="0" y="8" width="96" height=".8" fill="#fff" opacity=".3"/>'
    for i, x in enumerate([8, 24, 40, 56, 72, 88]):
        b += oak_leaf(x, 11, rnd.uniform(9, 12), -math.pi / 2 + rnd.uniform(-1.1, 1.1), A[i % len(A)])
    for i, x in enumerate([16, 50, 82]):
        b += grapes(x, 12, 2.1, spec['grape'][i % len(spec['grape'])])
    return b


def autumn_hang(spec, rnd):
    A = spec['autumn']
    b = ''
    items = [(9, 11), (26, 21), (43, 14), (62, 23), (79, 10), (98, 19), (116, 13), (133, 22), (146, 10)]
    for i, (x, h) in enumerate(items):
        b += '<path d="M%sQ%s %s %s" stroke="#6a4a2c" stroke-width="1" fill="none"/>' % (pt(x, 0), pt(x + rnd.uniform(-2, 2), h * .5), pt(x, h * .62), pt(x, h * .7))
        if i % 2 == 0:
            b += grapes(x, h * .55, 2.7, spec['grape'][(i // 2) % len(spec['grape'])])
        else:
            b += oak_leaf(x, h * .5, 12, math.pi / 2 + rnd.uniform(-.4, .4), A[i % len(A)])
    return b


def leafpile_ground(spec, rnd):
    W, H = 480, 50
    G = spec['hills']
    b, ys = hills(W, H, [(15, [(2, 3.5), (5, 1.5)], .6, G[0], None), (23, [(3, 3), (7, 1.2)], 2.1, G[1], None), (31, [(2, 3), (6, 1.4)], 4.0, G[2], shade(G[0], -.15))], rnd)
    for i in range(56):
        x = rnd.uniform(4, W - 4)
        row = ys[1 + (i % 2)]
        y = surface_y(row, x) + rnd.uniform(1, 14)
        b += oak_leaf(x, y, rnd.uniform(7, 10), rnd.uniform(0, 2 * math.pi), rnd.choice(spec['autumn']))
    for i in range(9):
        x = 20 + i * 52 + rnd.uniform(-10, 10)
        b += grapes(x, surface_y(ys[2], x) + 6, 2.8, rnd.choice(spec['grape']))
    return b, W, H


# ---------------------------------------------------------------------------------------------------------------------
# Hulló / emelkedő elemek: 128x32-es lap, négy 32x32-es mezővel (a season.css background-position-nel választ)
# ---------------------------------------------------------------------------------------------------------------------
def sprite_sheet(name, makers):
    b = ''
    for i, mk in enumerate(makers):
        b += '<g transform="translate(%d 0)">%s</g>' % (i * 32, mk(16, 16))
    save(name + '-sprites.svg', b, 128, 32)


def p_petal(col):
    return lambda cx, cy: (petal_shape(cx - 5, cy + 11, 22, -math.pi / 2 + .45, col, .62) +
                           '<path d="M%sQ%s %s" stroke="%s" stroke-width=".9" fill="none" opacity=".75" stroke-linecap="round"/>' % (pt(cx - 4, cy + 8), pt(cx, cy - 1), pt(cx + 4, cy - 6), shade(col, .5)))


def p_leaf(col):
    return lambda cx, cy: leaf(cx - 9, cy + 8, 20, -math.pi / 2 + .6, col, .34)


def p_blossom(col, ctr='#ffd84a'):
    return lambda cx, cy: blossom(cx, cy, 11, col, ctr, rot=.3)


def p_star(col, n=5):
    return lambda cx, cy: star(cx, cy, 12, col, n, .46)


def p_sparkle(col='#fff', outline=None):
    return lambda cx, cy: (('<g stroke="%s" stroke-width="1.6" stroke-linejoin="round">' % outline) if outline else '<g>') + sparkle(cx, cy, 12, col) + '</g>'


def p_heart(col):
    return lambda cx, cy: heart(cx, cy, 10, col)


def p_egg(i, base, pat, c1='#fff', c2='#f4a6c0'):
    return lambda cx, cy: egg(cx, cy, 15, 20, base, pat, c1, c2)


def p_confetti(col, kind=0):
    def mk(cx, cy):
        if kind == 0:
            return '<rect x="%s" y="%s" width="16" height="7" rx="1.5" transform="rotate(35 %s %s)" fill="%s" stroke="%s" stroke-width=".7"/>' % (f(cx - 8), f(cy - 3.5), f(cx), f(cy), col, shade(col, -.3))
        if kind == 1:
            return '<circle cx="%s" cy="%s" r="6" fill="%s" stroke="%s" stroke-width=".7"/>' % (f(cx), f(cy), col, shade(col, -.3))
        d = 'M%sC%s %s %sS%s %s' % (pt(cx - 11, cy - 7), pt(cx - 5, cy - 14), pt(cx - 3, cy + 1), pt(cx + 1, cy - 4), pt(cx + 6, cy + 10), pt(cx + 11, cy + 6))
        return '<path d="%s" fill="none" stroke="%s" stroke-width="4" stroke-linecap="round"/><path d="%s" fill="none" stroke="%s" stroke-width="2" stroke-linecap="round"/>' % (d, shade(col, -.25), d, col)
    return mk


def p_flame(c1='#ff8a1c', c2='#ffd24a'):
    return lambda cx, cy: flame(cx, cy + 12, 24, c1, c2, '#fff6c8')


def p_spark(col):
    return lambda cx, cy: star(cx, cy, 12, col, 8, .38) + '<circle cx="%s" cy="%s" r="2.4" fill="#fff" opacity=".9"/>' % (f(cx), f(cy))


def p_cloud():
    return lambda cx, cy: cloud(cx, cy + 6, 26)


def p_feather(col='#ffffff'):
    def mk(cx, cy):
        st, tp = (cx - 7, cy + 12), (cx + 8, cy - 12)
        d = 'M%sC%s %s %sC%s %s %sZ' % (pt(*st), pt(cx - 15, cy - 2), pt(cx - 2, cy - 14), pt(*tp), pt(cx + 14, cy - 2), pt(cx + 4, cy + 8), pt(*st))
        return '<path d="%s" fill="%s" stroke="#a9c0d8" stroke-width=".9"/><path d="M%sL%s" stroke="#a9c0d8" stroke-width=".9" stroke-linecap="round"/>' % (d, col, pt(*st), pt(cx + 6, cy - 10))
    return mk


def p_oak(col):
    return lambda cx, cy: oak_leaf(cx - 9, cy + 8, 20, -math.pi / 4, col)


def p_grape(col):
    return lambda cx, cy: grapes(cx, cy - 11, 3.4, col)


def p_catkin():
    return lambda cx, cy: willow(cx - 5, cy + 13, 20, -math.pi / 2 + .3, 3)


def p_wheat():
    def mk(cx, cy):
        o = '<path d="M%sL%s" stroke="#a9812c" stroke-width="1.2" stroke-linecap="round"/>' % (pt(cx - 2, cy + 13), pt(cx + 2, cy - 11))
        for i in range(5):
            y = cy + 8 - i * 4.5
            o += '<ellipse cx="%s" cy="%s" rx="2" ry="3.4" transform="rotate(-28 %s %s)" fill="#e4bd4a" stroke="#a9812c" stroke-width=".5"/>' % (f(cx - 4 + i * .6), f(y), f(cx - 4 + i * .6), f(y))
            o += '<ellipse cx="%s" cy="%s" rx="2" ry="3.4" transform="rotate(28 %s %s)" fill="#f0cc5c" stroke="#a9812c" stroke-width=".5"/>' % (f(cx + 1 + i * .6), f(y - 2), f(cx + 1 + i * .6), f(y - 2))
        return o
    return mk


def p_ribbon(col):
    return p_confetti(col, 2)


def p_tulipettal():
    return lambda cx, cy: tulip(cx, cy + 12, 24, '#e0436a', lean=0)


def p_bell():
    """Gyöngyvirág-harang"""
    def mk(cx, cy):
        o = '<path d="M%sQ%s %s" stroke="#4f9a4a" stroke-width="1.2" fill="none"/>' % (pt(cx - 8, cy + 12), pt(cx - 6, cy - 10), pt(cx + 4, cy - 8))
        for i, (dx, dy) in enumerate([(-6, -6), (-2, -9), (2, -8)]):
            o += '<path d="M%sq-2 5 -4.4 5.4q-2.4 0 -4.4 -.4q2.4 -1.4 3 -5.4z" fill="#fff" stroke="#9fb2c8" stroke-width=".6" transform="translate(%d %d) scale(1.3)"/>' % (pt(cx, cy), dx + 4, dy + 4)
        return o
    return mk


def rose_stem(x, y, h, col):
    o = '<path d="M%sQ%s %s" stroke="#3f8a45" stroke-width="1.2" fill="none" stroke-linecap="round"/>' % (pt(x, y), pt(x + 1, y - h * .5), pt(x, y - h * .8))
    o += leaf(x, y - h * .25, h * .35, -math.pi / 2 - .9, '#4f9a4a', .3, vein=False) + leaf(x, y - h * .4, h * .3, -math.pi / 2 + .9, '#3b8040', .3, vein=False)
    return o + rose_head(x, y - h * .8, h * .22, col)


def wheat(x, y, h):
    o = '<path d="M%sL%s" stroke="#a9812c" stroke-width="1" stroke-linecap="round"/>' % (pt(x, y), pt(x, y - h))
    for i in range(5):
        yy = y - h * .45 - i * h * .11
        o += '<ellipse cx="%s" cy="%s" rx="1.2" ry="2.1" transform="rotate(-30 %s %s)" fill="#e4bd4a"/>' % (f(x - 1.4), f(yy), f(x - 1.4), f(yy))
        o += '<ellipse cx="%s" cy="%s" rx="1.2" ry="2.1" transform="rotate(30 %s %s)" fill="#f0cc5c"/>' % (f(x + 1.4), f(yy - 1), f(x + 1.4), f(yy - 1))
    return o



# ---------------------------------------------------------------------------------------------------------------------
# Az ünnepek: melyik család, milyen színekkel, milyen hulló elemekkel
# ---------------------------------------------------------------------------------------------------------------------
GREEN3 = ['#3f9a52', '#2f7f43', '#6cbd5f']
RAINBOW = ['#e40303', '#ff8c00', '#ffd400', '#12a04a', '#1f6ae6', '#8a2be2']
NATIONAL = ['#cf2f3d', '#ffffff', '#2f8f57']


def tall_tulips(cols):
    return [(lambda c: (lambda x, y, h: tulip(x, y, h, c)))(c) for c in cols]


KITS = {}


def kit(name, **kw):
    KITS[name] = kw


kit('husvet', family='meadow', leaf=GREEN3, pin='#f4a6c0',
    heads=[lambda x, y, r: blossom(x, y, r, '#f7b6cc'), lambda x, y, r: daisy(x, y, r), lambda x, y, r: blossom(x, y, r, '#ffe27a', '#f09a2e'), lambda x, y, r: blossom(x, y, r, '#b9a6f0')],
    tall=tall_tulips(['#f0628a', '#ffd24a', '#b48af0', '#ff9d6b']),
    pendant=[lambda x, y, i: tiny_egg(x, y + 4, 9, i, ['#f7b6cc', '#bfe3a8', '#ffe27a', '#b9d4f5']), lambda x, y, i: blossom(x, y + 2, 4.6, '#f7b6cc')],
    ground=['#aee09a', '#86c970', '#5fae52'], count=30,
    sprites=[p_petal('#f7b6cc'), p_egg(0, '#bfe3a8', 1, '#fff', '#f4a6c0'), p_egg(1, '#ffe27a', 2, '#fff'), p_blossom('#f7b6cc')])
kit('viragvasarnap', family='meadow', leaf=['#4f9a4a', '#3b8040', '#8cc66a'], pin='#b8b8b8',
    heads=[lambda x, y, r: blossom(x, y, r * .8, '#ffe97a', '#d9a21b', 6), lambda x, y, r: blossom(x, y, r * .8, '#fff', '#f6c53b')],
    tall=[lambda x, y, h: willow(x, y, h * .95, -math.pi / 2 + .2, 2), lambda x, y, h: willow(x, y, h * .9, -math.pi / 2 - .25, 2)] + tall_tulips(['#f0e05a']),
    pendant=[lambda x, y, i: willow(x, y - 13, 12, math.pi / 2, 2), lambda x, y, i: leaf(x, y - 8, 12, math.pi / 2, '#8cc66a', .3)],
    ground=['#b8e29a', '#8fcb74', '#66b055'], count=24,
    sprites=[p_leaf('#6cbd5f'), p_leaf('#a8d77c'), p_catkin(), p_leaf('#4f9a4a')])
kit('urnapja', family='meadow', leaf=['#4f9a4a', '#3b8040', '#7ab85a'], pin='#d9719f',
    heads=[lambda x, y, r: rose_head(x, y, r * 1.1, '#e0507a'), lambda x, y, r: lily_head(x, y, r * 1.15), lambda x, y, r: rose_head(x, y, r, '#f4a6c0'), lambda x, y, r: rose_head(x, y, r, '#ffffff')],
    tall=[lambda x, y, h: rose_stem(x, y, h, '#e0507a'), lambda x, y, h: rose_stem(x, y, h, '#f4a6c0'), lambda x, y, h: rose_stem(x, y, h, '#ffffff')],
    pendant=[lambda x, y, i: rose_head(x, y + 3, 4.6, ['#e0507a', '#f4a6c0', '#fff'][i % 3]), lambda x, y, i: petal_shape(x, y - 5, 10, math.pi / 2, '#f4a6c0', .5)],
    ground=['#b9e2a1', '#8fcb74', '#66b055'], count=22,
    sprites=[p_petal('#e86b92'), p_petal('#c8334f'), p_petal('#ffffff'), p_sparkle('#ffe27a')])
kit('majalis', family='meadow', leaf=GREEN3, pin='#d8283f',
    heads=[lambda x, y, r: carnation(x, y, r * 1.1), lambda x, y, r: blossom(x, y, r, '#fff', '#f6c53b'), lambda x, y, r: carnation(x, y, r, '#f0506a')],
    tall=tall_tulips(['#e02f4a', '#ff6b8a', '#fff1c9']),
    pendant=[lambda x, y, i: carnation(x, y + 2, 4.8), lambda x, y, i: blossom(x, y + 2, 4.4, '#fff', '#f6c53b')],
    ground=['#aee09a', '#86c970', '#5fae52'], count=30,
    sprites=[p_tulipettal(), p_leaf('#4f9a4a'), p_bell(), p_petal('#e02f4a')])
kit('maria', family='meadow', leaf=['#4f9a4a', '#3b8040', '#7ab85a'], pin='#5f93d3',
    heads=[lambda x, y, r: lily_head(x, y, r * 1.2), lambda x, y, r: blossom(x, y, r * .9, '#bcd6f5', '#ffd84a'), lambda x, y, r: lily_head(x, y, r * 1.1)],
    tall=[lambda x, y, h: wheat(x, y, h)] + tall_tulips(['#ffffff', '#9fc2ee']),
    pendant=[lambda x, y, i: lily_head(x, y + 3, 5), lambda x, y, i: blossom(x, y + 2, 4.4, '#bcd6f5', '#ffd84a')],
    ground=['#bfe3a8', '#9acf7e', '#7bb85f'], count=26,
    sprites=[p_petal('#ffffff'), p_petal('#bcd6f5'), p_wheat(), p_star('#9fc2ee')])
kit('farsang', family='bunting', colors=['#e0509a', '#4fb9e8', '#f6d35a', '#8fd49a', '#b48af0', '#ff9d6b'], pin='#f6d35a',
    band=['#e0509a', '#f6d35a', '#4fb9e8'], hills=['#f4a6d0', '#a9dcf5', '#ffe27a'],
    sprites=[p_confetti('#e0509a', 2), p_confetti('#4fb9e8', 1), p_star('#f6d35a'), p_confetti('#8fd49a', 0)])
kit('nemzeti', family='bunting', colors=NATIONAL, pin='#cf2f3d', cord='#7a6a5c',
    band=['#cf2f3d', '#ffffff', '#2f8f57'], hills=['#7fc093', '#ffffff', '#e56b76'], dots=26,
    sprites=[p_ribbon('#cf2f3d'), p_ribbon('#2f8f57'), p_star('#ffffff'), p_tulipettal()])
kit('pride', family='bunting', colors=RAINBOW, pin='#ffffff',
    band=RAINBOW, hills=['#8a2be2', '#1f6ae6', '#12a04a'], dots=0, rainbow=True,
    sprites=[p_heart('#f5a9b8'), p_heart('#5bcefa'), p_heart('#ffffff'), p_sparkle('#ffd400')])
kit('allamalapitas', family='bunting', colors=['#cf2f3d', '#ffffff', '#2f8f57', '#e8b93a'], pin='#e8b93a',
    band=['#cf2f3d', '#ffffff', '#2f8f57'], ground='skyline', sky='#1c2340', sil='#232b4d', windows=['#ffd27a', '#fff3c4'],
    bursts=[(60, 14, 11, '#ff6b7a'), (180, 22, 9, '#ffd24a'), (300, 12, 12, '#7fe0a0'), (420, 20, 10, '#fff'), (240, 10, 7, '#ff6b7a')],
    sprites=[p_star('#e8b93a'), p_spark('#cf2f3d'), p_spark('#2f8f57'), p_sparkle('#fff')])
kit('ujev', family='stars', stars=['#f2c94c', '#9fb3f2', '#ffe9a0', '#ff9db0'], band=['#f2c94c', '#ffe9a0', '#f2c94c'], cord='#c9a24a',
    ground='skyline', sil='#1b2142', windows=['#ffd27a', '#fff3c4'],
    bursts=[(50, 16, 11, '#f2c94c'), (170, 24, 8, '#9fb3f2'), (290, 14, 12, '#ff9db0'), (400, 22, 9, '#ffe9a0'), (460, 10, 6, '#fff')],
    sprites=[p_star('#f2c94c'), p_star('#dfe6ff'), p_confetti('#ff9db0', 0), p_sparkle('#ffe9a0')])
kit('vizkereszt', family='stars', stars=['#f2c94c', '#7fb0e3', '#ffe9a0'], band=['#7fb0e3', '#ffe9a0', '#7fb0e3'], cord='#c9a24a',
    ground='dunes', hills=['#f0d39a', '#e4bc78', '#d4a55e'],
    sprites=[p_star('#f2c94c'), p_star('#7fb0e3'), p_sparkle('#fff6c8'), p_star('#ffe9a0', 8)])
kit('punkosd', family='flames', tongues=[('#e0432c', '#ff9a3c'), ('#ff8a1c', '#ffd24a'), ('#f2b84b', '#fff0a8')], band=['#d9542f', '#f2b84b', '#d9542f'], tip=.3,
    colors=['#d9542f', '#ff8a1c', '#f2b84b'], pin='#f2b84b', hills=['#f0956a', '#e4673f', '#c9432b'],
    sprites=[p_flame(), p_spark('#ffd24a'), p_flame('#e0432c', '#ff9a3c'), p_spark('#ff8a1c')])
kit('felmenny', family='clouds', shadow='#cfe2f6', line='#9fc3e8',
    sprites=[p_cloud(), p_feather(), p_sparkle('#fff6c8', '#d8c58a'), p_cloud()])
kit('marton', family='autumn', autumn=['#d9892b', '#c4482c', '#e8b93a', '#a8531f'], grape=['#6a3d9a', '#4b2f7a', '#8a58a3'], band='#7a4a24',
    hills=['#d6a45a', '#b9803a', '#8d5a2a'],
    sprites=[p_oak('#d9892b'), p_oak('#c4482c'), p_oak('#e8b93a'), p_grape('#6a3d9a')])


# ---------------------------------------------------------------------------------------------------------------------
# Sarokdíszek (140x140): a képernyő jobb alsó sarkában állnak, mint az adventi koszorú
# ---------------------------------------------------------------------------------------------------------------------
def ground_shadow(cx=70, cy=130, rx=44, ry=5, op=.22):
    return '<ellipse cx="%d" cy="%d" rx="%d" ry="%d" fill="#000" opacity="%s"/>' % (cx, cy, rx, ry, f(op))


def dove(x, y, sc=1.0, rot=0, lift=0):
    """Fehér galamb oldalról, felemelt szárnnyal; (x,y) a test közepe, a fej jobbra"""
    W, O, SH = '#ffffff', '#8fa7c2', '#dfeaf6'
    o = '<g transform="translate(%s %s) rotate(%s) scale(%s)">' % (f(x), f(y), f(rot), f(sc))
    # hátsó szárny
    o += '<path d="M-2 -3C-10 -22 -22 -34 -34 -36C-30 -26 -28 -16 -22 -4Z" fill="%s" stroke="%s" stroke-width="1.1" stroke-linejoin="round"/>' % (SH, O)
    # farok
    o += '<path d="M-14 2L-38 10L-34 14L-40 19L-30 19L-14 8Z" fill="%s" stroke="%s" stroke-width="1.1" stroke-linejoin="round"/>' % (W, O)
    # test
    o += '<path d="M-16 4C-14 -8 0 -12 12 -9C20 -7 24 -3 22 3C18 11 4 14 -6 12C-12 11 -15 9 -16 4Z" fill="%s" stroke="%s" stroke-width="1.1"/>' % (W, O)
    o += '<path d="M-8 9C0 12 12 10 18 4C14 12 2 15 -8 9Z" fill="%s"/>' % SH
    # fej + csőr + szem
    o += '<circle cx="23" cy="-8" r="6.4" fill="%s" stroke="%s" stroke-width="1.1"/>' % (W, O)
    o += '<path d="M28.6 -9.6L36 -7.4L28.8 -5.6Z" fill="#f2a43a" stroke="#c97a14" stroke-width=".8" stroke-linejoin="round"/>'
    o += '<circle cx="25" cy="-9.4" r="1.2" fill="#333"/>'
    # elülső szárny
    o += '<path d="M4 -5C-2 -28 -12 -44 -26 -50C-22 -38 -22 -26 -16 -8C-10 -2 -2 0 4 -5Z" fill="%s" stroke="%s" stroke-width="1.1" stroke-linejoin="round"/>' % (W, O)
    for k in range(4):
        o += '<path d="M%s %sC%s %s %s %s" stroke="%s" stroke-width=".9" fill="none" stroke-linecap="round"/>' % (f(-2 - k * 3), f(-7 - k * 1), f(-8 - k * 4), f(-22 - k * 5), f(-14 - k * 4), f(-36 - k * 3), O)
    return o + '</g>'


def basket(rnd):
    b = ground_shadow(70, 131, 46, 5)
    b += '<path d="M30 86Q70 96 110 86L100 124Q70 134 40 124Z" fill="#c98a4a" stroke="#8a5a2a" stroke-width="1.4" stroke-linejoin="round"/>'
    for i in range(6):                                                           # fonat
        y = 94 + i * 5.6
        b += '<path d="M%s %sQ70 %s %s %s" stroke="#8a5a2a" stroke-width="1.2" fill="none" opacity=".75"/>' % (f(31 + i * 1.7), f(y - 5), f(y + 5), f(109 - i * 1.7), f(y - 5))
    for i in range(9):
        x = 36 + i * 8.5
        b += '<path d="M%s 92L%s 125" stroke="#e8b878" stroke-width="1.4" opacity=".55"/>' % (f(x), f(70 + (x - 70) * .76))
    # fogantyú
    b = ('<path d="M33 88Q70 -12 107 88" fill="none" stroke="#8a5a2a" stroke-width="6" stroke-linecap="round"/>'
         '<path d="M33 88Q70 -12 107 88" fill="none" stroke="#d9a064" stroke-width="3" stroke-linecap="round"/>') + b
    # fű és tojások
    for i in range(26):
        x = 32 + i * 3.1
        b += leaf(x, 90, rnd.uniform(9, 15), -math.pi / 2 + rnd.uniform(-.8, .8), rnd.choice(GREEN3), .22, vein=False)
    for x, y, w, h, base, pat in [(48, 78, 17, 22, '#f7b6cc', 1), (68, 74, 18, 23, '#bfe3a8', 2), (88, 78, 17, 22, '#b9d4f5', 3), (58, 86, 15, 19, '#ffe27a', 0)]:
        b += egg(x, y, w, h, base, pat, '#ffffff', '#f06292')
    # virágok a rés mellett
    b += tulip(36, 92, 26, '#f0628a', lean=-5) + tulip(104, 92, 24, '#ffd24a', lean=5)
    b += blossom(52, 66, 6, '#f7b6cc') + blossom(92, 68, 5.4, '#fff', '#f6c53b')
    b += ribbon_bow(70, 27, 8, '#f06292')
    # csibe a peremen
    b += '<g><ellipse cx="108" cy="104" rx="11" ry="10.5" fill="#ffd84a" stroke="#d9a21b" stroke-width="1"/>' \
         '<path d="M101 106Q106 114 113 106" fill="#f7c534" stroke="none"/><circle cx="104.5" cy="101.5" r="1.5" fill="#333"/>' \
         '<path d="M98.4 104.5L93 106L98.6 108Z" fill="#f2a43a" stroke="#c97a14" stroke-width=".7" stroke-linejoin="round"/>' \
         '<path d="M105 93.5Q103 88 107 90M108 93Q108 87 112 89" stroke="#d9a21b" stroke-width="1.2" fill="none" stroke-linecap="round"/>' \
         '<path d="M103 113L103 117M110 113L110 117" stroke="#f2a43a" stroke-width="1.6" stroke-linecap="round"/></g>'
    return b


def palm_bunch(rnd):
    b = ground_shadow(70, 132, 30, 4)
    stems = [(-.62, 78, 'palm'), (-.36, 98, 'willow'), (-.12, 104, 'palm'), (.14, 102, 'willow'), (.4, 96, 'palm'), (.64, 80, 'willow')]
    g = '<g class="sw">'
    for ang, L, kind in stems:
        a = -math.pi / 2 + ang
        x0, y0 = 70, 120
        ex, ey = x0 + math.cos(a) * L, y0 + math.sin(a) * L
        g += '<path d="M%sL%s" stroke="#7a5a3c" stroke-width="2.2" stroke-linecap="round"/>' % (pt(x0, y0), pt(ex, ey))
        if kind == 'palm':
            for k in range(7):
                t = .3 + k * .1
                bx, by = x0 + math.cos(a) * L * t, y0 + math.sin(a) * L * t
                for side in (-1, 1):
                    g += leaf(bx, by, 16 - k * 1.2, a + side * (.95 - k * .05), rnd.choice(['#3f9a52', '#4faa5a', '#2f7f43']), .16, vein=False)
            g += leaf(ex, ey, 14, a, '#4faa5a', .16, vein=False)
        else:
            g += willow(x0 + math.cos(a) * L * .3, y0 + math.sin(a) * L * .3, L * .74, a, 6, 2.6, 4.6)
    # kötés és masni
    g += '<path d="M56 104Q70 110 84 104L84 111Q70 117 56 111Z" fill="#d8283f" stroke="#a31d2f" stroke-width="1"/>'
    g += ribbon_bow(70, 109, 8.5, '#d8283f')
    return b + g + '</g>', '.sw{transform-origin:70px 120px;animation:sw 5s ease-in-out infinite alternate}@keyframes sw{from{transform:rotate(-1.6deg)}to{transform:rotate(1.6deg)}}'


def ascension(rnd):
    b = '<defs><radialGradient id="sun"><stop offset="0" stop-color="#fff3b0" stop-opacity=".95"/><stop offset=".55" stop-color="#ffe28a" stop-opacity=".45"/><stop offset="1" stop-color="#ffe28a" stop-opacity="0"/></radialGradient></defs>'
    b += '<circle cx="70" cy="58" r="62" fill="url(#sun)"/>'
    b += '<g class="rays">'
    for i in range(16):
        a = 2 * math.pi * i / 16
        L = 56 if i % 2 == 0 else 44
        b += '<path d="M%sL%s" stroke="#ffe27a" stroke-width="%s" stroke-linecap="round" opacity=".75"/>' % (pt(70 + math.cos(a) * 26, 58 + math.sin(a) * 26), pt(70 + math.cos(a) * L, 58 + math.sin(a) * L), 3 if i % 2 == 0 else 2)
    b += '</g>'
    b += '<g class="dv">' + dove(74, 62, .92, -8) + '</g>'
    b += cloud(36, 124, 56) + cloud(100, 128, 50) + cloud(68, 134, 56)
    return b, '.rays{transform-origin:70px 58px;animation:rot 40s linear infinite}@keyframes rot{to{transform:rotate(360deg)}}.dv{animation:bob 3.6s ease-in-out infinite alternate}@keyframes bob{from{transform:translateY(2px)}to{transform:translateY(-3px)}}'


def pentecost(rnd):
    b = '<defs><radialGradient id="fg"><stop offset="0" stop-color="#ffd24a" stop-opacity=".8"/><stop offset="1" stop-color="#ff8a1c" stop-opacity="0"/></radialGradient></defs>'
    b += '<circle cx="70" cy="72" r="64" fill="url(#fg)"/>'
    b += ground_shadow(70, 133, 30, 3.5, .15)
    g = ''
    for i in range(7):                                                  # hét lángnyelv a galamb fölött, legyezőben
        a = math.radians(-145 + i * (110 / 6))
        x, y = 70 + math.cos(a) * 50, 84 + math.sin(a) * 50
        c1, c2 = [('#e0432c', '#ff9a3c'), ('#ff8a1c', '#ffd24a')][i % 2]
        g += '<g class="fl" style="animation-delay:%ss" transform="translate(%s %s) rotate(%s)">%s</g>' % (f(-i * .27), f(x), f(y), f(math.degrees(a) + 90), flame(0, 0, 24, c1, c2, '#fff6c8'))
    b += g
    b += '<g class="dv">' + dove(70, 86, .95, 12) + '</g>'
    return b, '.fl>path,.fl>ellipse{transform-box:fill-box;transform-origin:50% 100%;animation:fk 1.5s ease-in-out infinite alternate}@keyframes fk{0%{transform:scale(1,1) skewX(-3deg)}50%{transform:scale(.93,1.08) skewX(3deg)}100%{transform:scale(1.05,.96) skewX(-1deg)}}.dv{animation:bob 3.2s ease-in-out infinite alternate}@keyframes bob{from{transform:translateY(2px)}to{transform:translateY(-2px)}}'


def monstrance(rnd):
    GOLD, GD, GL = '#e8b93a', '#a8761a', '#fff0a8'
    b = ground_shadow(70, 134, 42, 4)
    b += '<defs><radialGradient id="mg"><stop offset="0" stop-color="#fff3b0" stop-opacity=".9"/><stop offset="1" stop-color="#ffd24a" stop-opacity="0"/></radialGradient></defs><circle cx="70" cy="52" r="58" fill="url(#mg)"/>'
    b += '<g class="rays">'
    for i in range(24):
        a = 2 * math.pi * i / 24
        L = 50 if i % 2 == 0 else 38
        b += '<path d="M%sL%sL%sZ" fill="%s" stroke="%s" stroke-width=".7" stroke-linejoin="round"/>' % (
            pt(70 + math.cos(a - .1) * 22, 52 + math.sin(a - .1) * 22), pt(70 + math.cos(a) * L, 52 + math.sin(a) * L), pt(70 + math.cos(a + .1) * 22, 52 + math.sin(a + .1) * 22), GOLD if i % 2 == 0 else GL, GD)
    b += '</g>'
    b += '<circle cx="70" cy="52" r="21" fill="%s" stroke="%s" stroke-width="1.4"/><circle cx="70" cy="52" r="15.5" fill="#fff" stroke="%s" stroke-width="1.2"/>' % (GOLD, GD, GD)
    b += '<path d="M70 44V60M63 51H77" stroke="%s" stroke-width="2.2" stroke-linecap="round"/>' % GD
    for i in range(12):
        a = 2 * math.pi * i / 12
        b += '<circle cx="%s" cy="%s" r="1.7" fill="#d8283f" stroke="%s" stroke-width=".5"/>' % (f(70 + math.cos(a) * 18.2), f(52 + math.sin(a) * 18.2), GD)
    b += '<path d="M66 74h8l2 22h-12z" fill="%s" stroke="%s" stroke-width="1.1"/>' % (GOLD, GD)
    b += '<ellipse cx="70" cy="86" rx="9" ry="5" fill="%s" stroke="%s" stroke-width="1.1"/>' % (GL, GD)
    b += '<path d="M58 100h24l8 14H50z" fill="%s" stroke="%s" stroke-width="1.1" stroke-linejoin="round"/><path d="M46 114h48v6a4 4 0 0 1 -4 4H50a4 4 0 0 1 -4 -4z" fill="%s" stroke="%s" stroke-width="1.1"/>' % (GOLD, GD, GOLD, GD)
    b += '<path d="M64 102h4l-2 10h-4z" fill="#fff" opacity=".35"/>'
    for x, y, r, c in [(30, 122, 8, '#e0507a'), (110, 122, 8, '#f4a6c0'), (20, 130, 6, '#fff'), (120, 130, 6, '#e0507a'), (44, 128, 6.5, '#fff'), (96, 128, 6.5, '#e0507a')]:
        b += leaf(x - 2, y + 4, 12, -math.pi / 2 - 1.1, '#4f9a4a', .3, vein=False) + leaf(x + 2, y + 4, 12, -math.pi / 2 + 1.1, '#3b8040', .3, vein=False) + rose_head(x, y, r, c)
    return b, '.rays{transform-origin:70px 52px;animation:rot 60s linear infinite}@keyframes rot{to{transform:rotate(360deg)}}'


def cockade(rnd):
    b = ground_shadow(70, 134, 36, 4, .16)
    cx, cy = 70, 56
    # két szalagvég a rozetta mögül: három, a szalag hosszában futó sáv (piros-fehér-zöld), a végén bevágással
    for k, rot in enumerate((18, -18)):
        x0, w, y0, y1 = cx - 9, 19, cy, 122
        notch = 'M%d %dH%dV%dL%d %dL%d %dZ' % (x0, y0, x0 + w, y1, cx, y1 - 9, x0, y1)
        b += '<defs><clipPath id="tail%d"><path d="%s"/></clipPath></defs>' % (k, notch)
        b += '<g transform="rotate(%d %d %d)"><g clip-path="url(#tail%d)">' % (rot, cx, cy, k)
        for i, col in enumerate(('#cf2f3d', '#ffffff', '#2f8f57')):
            b += '<rect x="%s" y="%d" width="%s" height="%d" fill="%s"/>' % (f(x0 + i * w / 3), y0, f(w / 3 + .2), y1 - y0, col)
        b += '</g><path d="%s" fill="none" stroke="#6b4a4a" stroke-width=".9" stroke-linejoin="round" opacity=".55"/></g>' % notch
    # rozetta: három, redőzött gyűrű (belül piros, középen fehér, kívül zöld), arany gombbal
    b += '<g class="rose">'
    rings = ((34, '#2f8f57'), (23, '#ffffff'), (12.5, '#cf2f3d'))
    for r, col in rings:
        b += '<circle cx="%d" cy="%d" r="%s" fill="%s" stroke="%s" stroke-width="1"/>' % (cx, cy, r, col, shade(col, -.35))
    n = 40
    for r0, r1, col in ((23, 34, '#2f8f57'), (12.5, 23, '#ffffff'), (3, 12.5, '#cf2f3d')):
        for i in range(n):
            a = 2 * math.pi * i / n
            dark = i % 2 == 0
            b += '<path d="M%sL%s" stroke="%s" stroke-width="%s" opacity="%s" stroke-linecap="round"/>' % (
                pt(cx + math.cos(a) * (r0 + .8), cy + math.sin(a) * (r0 + .8)), pt(cx + math.cos(a) * (r1 - .8), cy + math.sin(a) * (r1 - .8)),
                shade(col, -.3) if dark else shade(col, .35), '.9' if dark else '.7', '.55' if dark else '.45')
    b += '<circle cx="%d" cy="%d" r="4.4" fill="#e8b93a" stroke="#a8761a" stroke-width=".9"/><circle cx="%s" cy="%s" r="1.3" fill="#fff6c7"/>' % (cx, cy, f(cx - 1.2), f(cy - 1.3))
    b += '</g>'
    return b, '.rose{transform-origin:70px 56px;animation:rs 6s ease-in-out infinite alternate}@keyframes rs{from{transform:rotate(-2deg)}to{transform:rotate(2deg)}}'


def maypole(rnd):
    b = ground_shadow(70, 134, 46, 4)
    b += '<path d="M12 128Q70 116 128 128V136H12Z" fill="#7fc36b"/><path d="M12 128Q70 116 128 128" stroke="#5aa850" stroke-width="1.6" fill="none"/>'
    # szalagok: a koszorútól a földig, hullámosan
    cols = ['#e0436a', '#ffd24a', '#4fb9e8', '#fff', '#8fd49a', '#b48af0', '#ff9d6b', '#e0436a']
    for i, c in enumerate(cols):
        x1 = 14 + i * 16.2
        d = 'M70 26C%s 44 %s 58 %s 80S%s 112 %s 126' % (f(70 + (x1 - 70) * .3 + (8 if i % 2 else -8)), f(70 + (x1 - 70) * .5 - (7 if i % 2 else -7)), f(70 + (x1 - 70) * .68), f(x1 + (6 if i % 2 else -6)), f(x1))
        b += '<path d="%s" fill="none" stroke="%s" stroke-width="3.6" stroke-linecap="round"/><path d="%s" fill="none" stroke="%s" stroke-width="2.2" stroke-linecap="round"/>' % (d, shade(c, -.25), d, c)
    b += '<rect x="66.6" y="14" width="6.8" height="112" rx="2" fill="#a8743f" stroke="#6a4522" stroke-width="1"/><rect x="68" y="14" width="2" height="112" fill="#d9a064" opacity=".6"/>'
    # koszorú a tetején
    b += '<ellipse cx="70" cy="22" rx="26" ry="9" fill="none" stroke="#2f7f43" stroke-width="7"/>'
    for k in range(18):
        a = 2 * math.pi * k / 18
        b += leaf(70 + math.cos(a) * 26, 22 + math.sin(a) * 9, 9, a + 1.4, rnd.choice(GREEN3), .3, vein=False)
    for k, c in enumerate(['#e0436a', '#ffd24a', '#fff', '#ff9d6b', '#4fb9e8', '#e0436a']):
        a = 2 * math.pi * k / 6 + .4
        b += blossom(70 + math.cos(a) * 26, 22 + math.sin(a) * 9, 4.4, c)
    b += star(70, 8, 5.4, '#f2c94c')
    for x, y, c in [(26, 126, '#e02f4a'), (112, 126, '#ffd24a'), (40, 130, '#ff6b8a'), (98, 130, '#e02f4a')]:
        b += tulip(x, y + 4, 16, c)
    return b, '.rb{animation:fl 3s ease-in-out infinite alternate}@keyframes fl{from{transform:translateX(-1px)}to{transform:translateX(1px)}}'


def marian_bouquet(rnd):
    b = ground_shadow(70, 134, 34, 4)
    # a Mária-koszorú: tizenkét csillag félkörben
    for k in range(12):
        a = math.radians(-195 + k * (210 / 11))
        b += star(70 + math.cos(a) * 54, 66 + math.sin(a) * 50, 4.6, '#f2c94c')
    g = '<g class="sw">'
    stems = [(-.8, 80, 'wheat'), (-.45, 92, 'lily'), (-.15, 100, 'lily'), (.2, 98, 'rose'), (.5, 90, 'lily'), (.85, 78, 'wheat')]
    for ang, L, kind in stems:
        a = -math.pi / 2 + ang
        ex, ey = 70 + math.cos(a) * L, 122 + math.sin(a) * L
        g += '<path d="M70 122L%s" stroke="#4f9a4a" stroke-width="2.4" stroke-linecap="round"/>' % pt(ex, ey)
        if kind == 'wheat':
            g += '<g transform="translate(%s %s) rotate(%s)">%s</g>' % (f(70), f(122), f(math.degrees(ang)), wheat(0, 0, L + 2))
        else:
            g += leaf(70 + math.cos(a) * L * .45, 122 + math.sin(a) * L * .45, 22, a + .9, '#4f9a4a', .24, vein=False)
            g += leaf(70 + math.cos(a) * L * .6, 122 + math.sin(a) * L * .6, 20, a - .9, '#3b8040', .24, vein=False)
    for ang, L, kind in stems:
        a = -math.pi / 2 + ang
        ex, ey = 70 + math.cos(a) * L, 122 + math.sin(a) * L
        if kind == 'lily':
            g += lily_head(ex, ey, 15)
        elif kind == 'rose':
            g += rose_head(ex, ey, 9.5, '#e0507a')
    g += '<path d="M54 108Q70 116 86 108L86 115Q70 123 54 115Z" fill="#5f93d3" stroke="#3a679f" stroke-width="1"/>' + ribbon_bow(70, 113, 8.5, '#5f93d3')
    return b + g + '</g>', '.sw{transform-origin:70px 122px;animation:sw 5s ease-in-out infinite alternate}@keyframes sw{from{transform:rotate(-1.4deg)}to{transform:rotate(1.4deg)}}'


def coat_of_arms(rnd):
    b = ground_shadow(70, 134, 32, 3.5, .16)
    # tűzijátékok a háttérben (a címer két oldalán, a korona mellett)
    for i, (x, y, r, c) in enumerate([(21, 38, 13, '#cf2f3d'), (119, 34, 12, '#2f8f57'), (16, 94, 8, '#e8b93a'), (124, 96, 8, '#cf2f3d')]):
        g = '<g class="bst" style="animation-delay:%ss;transform-origin:%dpx %dpx">' % (f(-i * .8), x, y)
        for k in range(12):
            a = 2 * math.pi * k / 12
            g += '<path d="M%sL%s" stroke="%s" stroke-width="1.8" stroke-linecap="round"/><circle cx="%s" cy="%s" r="1.5" fill="%s"/>' % (
                pt(x + math.cos(a) * r * .4, y + math.sin(a) * r * .4), pt(x + math.cos(a) * r, y + math.sin(a) * r), c, f(x + math.cos(a) * r * 1.16), f(y + math.sin(a) * r * 1.16), c)
        b += g + '</g>'
    # pajzs: lapos teteje, lekerekített csúcs
    shield = 'M38 54H102V80C102 100 88 114 70 124C52 114 38 100 38 80Z'
    b += '<defs><clipPath id="sh"><path d="%s"/></clipPath></defs>' % shield
    b += '<g clip-path="url(#sh)"><rect x="38" y="54" width="64" height="72" fill="#cf2f3d"/>'
    for k in range(4):                                       # Árpád-sávok a bal mezőben: négy ezüst a négy piros között
        b += '<rect x="38" y="%s" width="32" height="9" fill="#ffffff"/>' % f(54 + 9 + k * 18)
    b += '<path d="M70 54V126" stroke="#a8761a" stroke-width=".9"/>'
    # jobb mező: zöld hármas halom, rajta kettős kereszt
    b += '<path d="M70 108Q73 97 79 101Q86 90 93 101Q99 97 102 108V126H70Z" fill="#2f8f57" stroke="#1d6a3d" stroke-width=".9"/>'
    b += '<path d="M86 96V64" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M80.5 71H91.5M78 79H94" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></g>'
    b += '<path d="%s" fill="none" stroke="#e8b93a" stroke-width="3" stroke-linejoin="round"/><path d="%s" fill="none" stroke="#a8761a" stroke-width=".9" stroke-linejoin="round"/>' % (shield, shield)
    # Szent Korona egyszerűsítve: pánt drágakövekkel, két keresztbe ívelő pánt, kupola, kereszt
    b += '<path d="M47 48Q47 28 70 25Q93 28 93 48Z" fill="#f2c94c" stroke="#a8761a" stroke-width="1.1" stroke-linejoin="round"/>'
    b += '<path d="M70 25V48M58 30Q60 40 59 48M82 30Q80 40 81 48" stroke="#a8761a" stroke-width="1" fill="none" stroke-linecap="round"/>'
    b += '<rect x="45" y="46" width="50" height="8" rx="2" fill="#e8b93a" stroke="#a8761a" stroke-width="1"/>'
    for x, c in [(53, '#cf2f3d'), (62, '#3a7fd0'), (70, '#2f8f57'), (78, '#3a7fd0'), (87, '#cf2f3d')]:
        b += '<circle cx="%d" cy="50" r="2" fill="%s" stroke="#a8761a" stroke-width=".5"/>' % (x, c)
    b += '<path d="M70 25V15M66 19H74" stroke="#e8b93a" stroke-width="2.6" stroke-linecap="round"/><path d="M70 25V15M66 19H74" stroke="#a8761a" stroke-width=".7" stroke-linecap="round"/>'
    return b, '.bst{animation:bs 2.6s ease-in-out infinite}@keyframes bs{0%,100%{opacity:.3;transform:scale(.7)}50%{opacity:1;transform:scale(1.08)}}'


def lantern(rnd):
    b = ground_shadow(70, 134, 40, 4)
    b += '<defs><radialGradient id="lg"><stop offset="0" stop-color="#ffd84a" stop-opacity=".9"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient>'
    b += '<linearGradient id="lb" x1="0" x2="1"><stop offset="0" stop-color="#b43a2c"/><stop offset=".5" stop-color="#e0643c"/><stop offset="1" stop-color="#a8301f"/></linearGradient></defs>'
    b += '<circle class="gl" cx="70" cy="66" r="54" fill="url(#lg)"/>'
    b += '<path d="M70 4Q70 18 70 26" stroke="#5a3a22" stroke-width="2.4" stroke-linecap="round"/><path d="M52 6Q70 -2 88 6" stroke="#5a3a22" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
    b += '<path d="M42 40Q42 28 56 28H84Q98 28 98 40V92Q98 102 84 102H56Q42 102 42 92Z" fill="url(#lb)" stroke="#7a2418" stroke-width="1.4"/>'
    b += '<rect x="46" y="24" width="48" height="9" rx="3" fill="#5a3a22" stroke="#3a2412" stroke-width="1"/><rect x="46" y="98" width="48" height="9" rx="3" fill="#5a3a22" stroke="#3a2412" stroke-width="1"/>'
    # kivágott ablakok: csillag, hold, szív (a fény átüt)
    b += '<g class="gl">' + star(70, 66, 15, '#ffe27a', 5, .45, stroke='#ffb62e', sw=1.2) + '<circle cx="57" cy="46" r="3.6" fill="#ffe27a"/><circle cx="83" cy="46" r="3.6" fill="#ffe27a"/><circle cx="57" cy="88" r="3.6" fill="#ffe27a"/><circle cx="83" cy="88" r="3.6" fill="#ffe27a"/>' + '</g>'
    b += '<path d="M50 40V92M90 40V92" stroke="#7a2418" stroke-width="1" opacity=".45"/>'
    b += '<path d="M48 42Q46 60 48 86" stroke="#fff" stroke-width="2" opacity=".25" stroke-linecap="round" fill="none"/>'
    for x, y, c in [(24, 112, '#6a3d9a'), (116, 110, '#8a58a3')]:
        b += grapes(x, y - 6, 4.4, c)
    for x, y, c, a in [(34, 130, '#d9892b', -.5), (100, 130, '#c4482c', -2.6), (48, 133, '#e8b93a', -.2), (88, 133, '#a8531f', -2.9)]:
        b += oak_leaf(x, y, 15, a, c)
    return b, '.gl{animation:gl 2.4s ease-in-out infinite alternate}@keyframes gl{from{opacity:.75}to{opacity:1}}'


def pride_flag(rnd):
    b = ground_shadow(70, 134, 40, 4, .16)
    b += '<rect x="25" y="14" width="4.4" height="118" rx="2" fill="#8a7a6a" stroke="#5c4e42" stroke-width=".8"/><circle cx="27.2" cy="12" r="4.4" fill="#f2c94c" stroke="#a8761a" stroke-width=".8"/>'
    X0, X1, Y0, Y1 = 30, 126, 20, 80
    cols = ['#e40303', '#ff8c00', '#ffd400', '#12a04a', '#1f6ae6', '#8a2be2']
    h = (Y1 - Y0) / 6
    def wy(x, k):
        t = (x - X0) / (X1 - X0)
        return math.sin(t * 2 * math.pi * 1.15) * 5 * t
    g = '<g class="wv">'
    for k, c in enumerate(cols):
        top = [(X0 + (X1 - X0) * i / 24, Y0 + k * h + wy(X0 + (X1 - X0) * i / 24, k)) for i in range(25)]
        bot = [(x, y + h + .3) for x, y in reversed(top)]
        g += '<path d="M%sZ" fill="%s"/>' % ('L'.join(pt(x, y) for x, y in top + bot), c)
    # fényes és árnyékos redők
    for i in range(24):
        x0 = X0 + (X1 - X0) * i / 24
        x1 = X0 + (X1 - X0) * (i + 1) / 24
        op = .16 * math.sin((i / 24) * 2 * math.pi * 1.15 + 1.6)
        g += '<path d="M%sL%sL%sL%sZ" fill="%s" opacity="%s"/>' % (pt(x0, Y0 + wy(x0, 0)), pt(x1, Y0 + wy(x1, 0)), pt(x1, Y1 + wy(x1, 0)), pt(x0, Y1 + wy(x0, 0)), '#fff' if op > 0 else '#000', f(abs(op)))
    g += '</g>'
    b += g
    for x, y, r, c in [(44, 112, 8, '#f5a9b8'), (62, 120, 7, '#5bcefa'), (80, 114, 8.5, '#fff'), (100, 120, 7, '#f5a9b8'), (116, 110, 6, '#5bcefa')]:
        b += heart(x, y, r, c, '#8a5a6a' if c == '#fff' else None)
    for x, y in [(110, 96), (40, 98), (118, 30)]:
        b += sparkle(x, y, 5, '#ffd400')
    return b, '.wv{transform-origin:30px 50px;animation:wv 3.8s ease-in-out infinite alternate}@keyframes wv{from{transform:skewY(-1.2deg)}to{transform:skewY(1.2deg)}}'


def midnight_clock(rnd):
    b = ground_shadow(70, 134, 38, 4, .18)
    cx, cy = 70, 66
    # szerpentinek és konfetti
    for c, d in [('#ff9db0', 'M20 20C36 8 28 40 44 28'), ('#9fb3f2', 'M120 18C106 6 112 40 98 30'), ('#f2c94c', 'M18 96C32 86 26 112 40 104'), ('#ff9db0', 'M122 100C108 92 114 116 100 110')]:
        b += '<path d="%s" fill="none" stroke="%s" stroke-width="3.4" stroke-linecap="round"/>' % (d, c)
    b += '<circle cx="%d" cy="%d" r="46" fill="#e8b93a" stroke="#a8761a" stroke-width="1.6"/><circle cx="%d" cy="%d" r="40" fill="#1b2142" stroke="#a8761a" stroke-width="1.2"/>' % (cx, cy, cx, cy)
    b += '<circle cx="%d" cy="%d" r="36" fill="#232b5a"/>' % (cx, cy)
    for i in range(12):
        a = math.radians(i * 30 - 90)
        r0, r1 = (28, 34) if i % 3 == 0 else (31, 34)
        b += '<path d="M%sL%s" stroke="#f2c94c" stroke-width="%s" stroke-linecap="round"/>' % (pt(cx + math.cos(a) * r0, cy + math.sin(a) * r0), pt(cx + math.cos(a) * r1, cy + math.sin(a) * r1), 2.6 if i % 3 == 0 else 1.4)
    b += '<path d="M70 66V44" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M70 66V36" stroke="#f2c94c" stroke-width="2" stroke-linecap="round"/><circle cx="70" cy="66" r="3.4" fill="#ff6b7a" stroke="#fff" stroke-width=".8"/>'
    b += star(70, 53, 4, '#ffe9a0', inner=.5)
    b += '<g class="tw">' + ''.join(sparkle(x, y, r, c) for x, y, r, c in [(22, 64, 6, '#ffe9a0'), (118, 62, 6, '#fff'), (34, 120, 5, '#9fb3f2'), (106, 122, 5, '#ff9db0'), (70, 8, 6, '#ffe9a0')]) + '</g>'
    for x, y, c in [(30, 46, '#ff9db0'), (110, 44, '#9fb3f2'), (50, 14, '#f2c94c'), (92, 16, '#ff9db0'), (14, 82, '#9fb3f2'), (126, 84, '#f2c94c')]:
        b += '<rect x="%d" y="%d" width="7" height="3.4" rx=".8" transform="rotate(%d %d %d)" fill="%s"/>' % (x, y, (x * 7) % 90, x, y, c)
    return b, '.tw{animation:tw 2.2s ease-in-out infinite alternate}@keyframes tw{from{opacity:.35}to{opacity:1}}'


def bethlehem_star(rnd):
    b = ground_shadow(70, 134, 40, 3.5, .15)
    b += '<defs><radialGradient id="sg"><stop offset="0" stop-color="#fff3b0" stop-opacity=".95"/><stop offset="1" stop-color="#ffd24a" stop-opacity="0"/></radialGradient>'
    b += '<linearGradient id="tail" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe27a" stop-opacity="0"/><stop offset="1" stop-color="#ffd24a" stop-opacity=".95"/></linearGradient></defs>'
    b += '<path d="M136 4C108 14 92 34 70 60C86 46 108 30 136 4Z" fill="url(#tail)"/><path d="M130 16C106 26 90 44 70 62C88 52 104 38 130 16Z" fill="url(#tail)" opacity=".7"/>'
    b += '<g class="st"><circle cx="70" cy="58" r="50" fill="url(#sg)"/>'
    b += star(70, 58, 38, '#f2c94c', 8, .42, stroke='#c58a1a', sw=1.4)
    b += star(70, 58, 24, '#ffe9a0', 8, .42, stroke='none', sw=0)
    b += '<circle cx="70" cy="58" r="5.4" fill="#fff6d0"/></g>'
    b += '<path d="M10 120C30 108 50 118 70 112S110 108 130 120V132H10Z" fill="#e4bc78" stroke="#c9a05a" stroke-width="1"/>'
    for x, y, c in [(40, 124, 0), (70, 120, 1), (100, 124, 2)]:                  # három korona
        col = ['#e8b93a', '#f2c94c', '#e8b93a'][c]
        b += '<path d="M%d %dL%d %dL%d %dL%d %dL%d %dL%d %dL%d %dZ" fill="%s" stroke="#a8761a" stroke-width="1" stroke-linejoin="round"/>' % (
            x - 10, y + 6, x - 11, y - 6, x - 5, y - 1, x, y - 9, x + 5, y - 1, x + 11, y - 6, x + 10, y + 6, col)
        b += '<rect x="%d" y="%d" width="20" height="3.4" fill="#f6e08a" stroke="#a8761a" stroke-width=".8"/>' % (x - 10, y + 3)
        b += '<circle cx="%d" cy="%d" r="1.5" fill="%s"/>' % (x, y - 9, ['#cf2f3d', '#1f6ae6', '#12a04a'][c])
    return b, '.st{transform-origin:70px 58px;animation:sp 3.4s ease-in-out infinite alternate}@keyframes sp{from{transform:scale(.96) rotate(-3deg)}to{transform:scale(1.04) rotate(3deg)}}'


def carnival_mask(rnd):
    b = ground_shadow(70, 134, 42, 3.5, .16)
    for c, d in [('#4fb9e8', 'M96 36C116 14 126 6 134 14'), ('#f6d35a', 'M100 40C122 26 132 24 136 34'), ('#e0509a', 'M92 40C110 8 120 -2 130 4')]:
        b += '<path d="%s" fill="none" stroke="%s" stroke-width="5" stroke-linecap="round"/><path d="%s" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".6"/>' % (d, c, d)
    b += '<path d="M14 62C18 40 44 34 70 46C96 34 122 40 126 62C122 90 100 98 88 90C80 84 76 76 70 76C64 76 60 84 52 90C40 98 18 90 14 62Z" fill="#e0509a" stroke="#a8286d" stroke-width="1.6" stroke-linejoin="round"/>'
    b += '<path d="M20 60C26 44 46 40 68 50C46 46 30 50 20 60Z" fill="#fff" opacity=".28"/>'
    # szemnyílások
    b += '<path d="M28 62C30 52 44 50 54 58C52 70 36 74 28 62Z" fill="#1b1030" stroke="#f2c94c" stroke-width="2.2"/>'
    b += '<path d="M112 62C110 52 96 50 86 58C88 70 104 74 112 62Z" fill="#1b1030" stroke="#f2c94c" stroke-width="2.2"/>'
    # arany díszítés
    b += '<path d="M70 48C66 56 66 62 70 70C74 62 74 56 70 48Z" fill="#f2c94c" stroke="#a8761a" stroke-width="1"/>'
    for x, y, c in [(22, 50, '#4fb9e8'), (118, 50, '#4fb9e8'), (70, 40, '#f6d35a')]:
        b += '<circle cx="%d" cy="%d" r="3.6" fill="%s" stroke="#fff" stroke-width=".8"/>' % (x, y, c)
    b += '<path d="M24 78Q34 84 44 80M96 80Q106 84 116 78" stroke="#f2c94c" stroke-width="2" fill="none" stroke-linecap="round"/>'
    b += '<g class="tw">' + ''.join(sparkle(x, y, r, c) for x, y, r, c in [(14, 24, 6, '#fff'), (124, 100, 5, '#f6d35a'), (20, 108, 5, '#4fb9e8'), (112, 22, 4, '#fff'), (60, 112, 5, '#e0509a')]) + '</g>'
    for x, y, c in [(30, 100, '#4fb9e8'), (84, 108, '#f6d35a'), (120, 80, '#8fd49a'), (46, 22, '#f6d35a')]:
        b += '<rect x="%d" y="%d" width="8" height="3.6" rx=".8" transform="rotate(%d %d %d)" fill="%s"/>' % (x, y, (x * 13) % 120, x, y, c)
    return b, '.tw{animation:tw 2.4s ease-in-out infinite alternate}@keyframes tw{from{opacity:.3}to{opacity:1}}'


# --- csendes napok: állókép, mozgás nélkül ---
def grave_candles(rnd):
    b = ground_shadow(70, 130, 46, 4, .2)
    # fehér krizantém balról
    for k in range(16):
        a = 2 * math.pi * k / 16
        b += '<ellipse cx="%s" cy="%s" rx="11" ry="3.6" transform="rotate(%s %s %s)" fill="#fff" stroke="#b9bfd0" stroke-width=".7"/>' % (f(40 + math.cos(a) * 12), f(104 + math.sin(a) * 12), f(math.degrees(a)), f(40 + math.cos(a) * 12), f(104 + math.sin(a) * 12))
    for k in range(10):
        a = 2 * math.pi * k / 10 + .3
        b += '<ellipse cx="%s" cy="%s" rx="7" ry="2.8" transform="rotate(%s %s %s)" fill="#f2f3fa" stroke="#b9bfd0" stroke-width=".6"/>' % (f(40 + math.cos(a) * 6), f(104 + math.sin(a) * 6), f(math.degrees(a)), f(40 + math.cos(a) * 6), f(104 + math.sin(a) * 6))
    b += '<circle cx="40" cy="104" r="4" fill="#e8c860"/>'
    b += leaf(30, 126, 16, -2.6, '#3b6a45', .3, vein=False) + leaf(52, 126, 16, -.6, '#3b6a45', .3, vein=False)
    for x, h, col in [(78, 52, '#c0392b'), (104, 44, '#a82a22')]:
        y0 = 126 - h
        b += '<defs><linearGradient id="c%d" x1="0" x2="1"><stop offset="0" stop-color="%s"/><stop offset=".45" stop-color="%s"/><stop offset="1" stop-color="%s"/></linearGradient></defs>' % (x, shade(col, -.2), shade(col, .15), shade(col, -.3))
        b += '<path d="M%d %dL%d %dL%d %dL%d %dZ" fill="url(#c%d)" stroke="%s" stroke-width="1.1" stroke-linejoin="round"/>' % (x - 12, y0, x + 12, y0, x + 9, 126, x - 9, 126, x, shade(col, -.45))
        b += '<ellipse cx="%d" cy="%d" rx="12" ry="3.4" fill="#e8e0d0" stroke="#8a8070" stroke-width="1"/><ellipse cx="%d" cy="%d" rx="7.5" ry="2" fill="#fff4d0"/>' % (x, y0, x, y0)
        b += '<rect x="%s" y="%d" width="2.2" height="6" rx="1" fill="#e8e0d0" stroke="#8a8070" stroke-width=".6"/>' % (f(x - 1.1), y0 - 6)
        b += flame(x, y0 - 5, 15, '#ff9a3c', '#ffd24a', '#fff6c8')
        b += '<path d="M%d %dQ%d %d %d %d" stroke="#fff" stroke-width="1.8" opacity=".3" stroke-linecap="round" fill="none"/>' % (x - 8, y0 + 5, x - 8, y0 + h * .5, x - 6, 120)
    return b


def good_friday_cross(rnd):
    b = ground_shadow(70, 134, 44, 4, .2)
    b += '<path d="M10 126Q40 112 70 118Q100 112 130 126V136H10Z" fill="#8f9a8a"/><path d="M10 126Q40 112 70 118Q100 112 130 126" stroke="#707a6c" stroke-width="1.4" fill="none"/>'
    b += '<defs><linearGradient id="wd" x1="0" x2="1"><stop offset="0" stop-color="#7a5230"/><stop offset=".5" stop-color="#a87848"/><stop offset="1" stop-color="#6a4426"/></linearGradient></defs>'
    b += '<rect x="63" y="14" width="14" height="108" rx="2" fill="url(#wd)" stroke="#4a2e16" stroke-width="1.2"/><rect x="34" y="38" width="72" height="14" rx="2" fill="url(#wd)" stroke="#4a2e16" stroke-width="1.2"/>'
    b += '<path d="M63 38H77V52H63Z" fill="#a87848"/>'
    # lila lepel a kereszt szárkeresztezésén átvetve: a szárak vége látszik
    b += '<path d="M48 44Q70 36 92 44L94 68Q98 90 92 110Q81 105 70 112Q59 105 48 110Q42 90 46 68Z" fill="#6b4a9e" stroke="#43296f" stroke-width="1.2" stroke-linejoin="round"/>'
    for x in (55, 63, 70, 77, 85):
        b += '<path d="M%d 46Q%d 76 %d 106" stroke="#43296f" stroke-width="1" fill="none" opacity=".55"/>' % (x, x + (x - 70) * .12, x + (x - 70) * .08)
    b += '<path d="M52 48Q57 76 53 104M78 50Q83 78 80 102" stroke="#a48ae6" stroke-width="1.5" fill="none" opacity=".5" stroke-linecap="round"/>'
    return b


def luther_rose(rnd):
    b = ground_shadow(70, 134, 36, 3.5, .15)
    cx, cy = 70, 66
    b += '<circle cx="%d" cy="%d" r="56" fill="#e8b93a" stroke="#a8761a" stroke-width="1.6"/><circle cx="%d" cy="%d" r="49" fill="#2d5fa8" stroke="#1d4580" stroke-width="1.2"/>' % (cx, cy, cx, cy)
    for k in range(5):                                                             # fehér rózsa: öt szirom
        a = 2 * math.pi * k / 5 - math.pi / 2
        x, y = cx + math.cos(a) * 21, cy + math.sin(a) * 21
        b += '<circle cx="%s" cy="%s" r="16" fill="#fff" stroke="#9fb2c8" stroke-width="1.2"/>' % (f(x), f(y))
    b += '<circle cx="%d" cy="%d" r="19" fill="#fff" stroke="#9fb2c8" stroke-width="1.2"/>' % (cx, cy)
    b += heart(cx, cy + 1, 15, '#cf2f3d', '#8a1c24')
    b += '<path d="M70 52V76M62 60H78" stroke="#1b1b1b" stroke-width="3.6" stroke-linecap="round"/>'
    return b


def holed_flag(rnd):
    b = ground_shadow(70, 134, 38, 3.5, .16)
    b += '<rect x="25" y="14" width="4.4" height="118" rx="2" fill="#6a6a70" stroke="#44444a" stroke-width=".8"/><circle cx="27.2" cy="12" r="4" fill="#8a8a92" stroke="#44444a" stroke-width=".8"/>'
    X0, X1, Y0, Y1 = 30, 126, 22, 90
    h = (Y1 - Y0) / 3

    def wy(x):
        t = (x - X0) / (X1 - X0)
        return math.sin(t * 2 * math.pi * 1.1) * 4.5 * t
    g = ''
    for k, c in enumerate(['#cf2f3d', '#ffffff', '#2f8f57']):
        top = [(X0 + (X1 - X0) * i / 24, Y0 + k * h + wy(X0 + (X1 - X0) * i / 24)) for i in range(25)]
        bot = [(x, y + h + .3) for x, y in reversed(top)]
        g += '<path d="M%sZ" fill="%s" stroke="%s" stroke-width=".5"/>' % ('L'.join(pt(x, y) for x, y in top + bot), c, '#b9b9b9' if c == '#ffffff' else c)
    for i in range(24):
        x0 = X0 + (X1 - X0) * i / 24
        x1 = X0 + (X1 - X0) * (i + 1) / 24
        op = .13 * math.sin((i / 24) * 2 * math.pi * 1.1 + 1.6)
        g += '<path d="M%sL%sL%sL%sZ" fill="%s" opacity="%s"/>' % (pt(x0, Y0 + wy(x0)), pt(x1, Y0 + wy(x1)), pt(x1, Y1 + wy(x1)), pt(x0, Y1 + wy(x0)), '#fff' if op > 0 else '#000', f(abs(op)))
    hx, hy = 78, 56 + wy(78)
    b += '<defs><mask id="hole"><rect width="140" height="140" fill="#fff"/><circle cx="%s" cy="%s" r="13" fill="#000"/></mask></defs><g mask="url(#hole)">%s</g>' % (f(hx), f(hy), g)
    b += '<circle cx="%s" cy="%s" r="13" fill="none" stroke="#4a4a4a" stroke-width="1.2" stroke-dasharray="2.2 1.6" opacity=".7"/>' % (f(hx), f(hy))
    # fekete szalag a rúdon
    b += '<path d="M29.4 24L40 30L33 42L29.4 36Z" fill="#1b1b1b"/>'
    return b


EMBLEMS = {      # név -> rajzoló függvény: SVG-törzs, vagy (SVG-törzs, animáció-CSS)
    'husvet': basket, 'viragvasarnap': palm_bunch, 'felmenny': ascension, 'punkosd': pentecost, 'urnapja': monstrance, 'nemzeti': cockade,
    'majalis': maypole, 'maria': marian_bouquet, 'allamalapitas': coat_of_arms, 'marton': lantern, 'pride': pride_flag, 'ujev': midnight_clock,
    'vizkereszt': bethlehem_star, 'farsang': carnival_mask, 'emlekezes': grave_candles, 'nagypentek': good_friday_cross, 'reformacio': luther_rose,
    'forradalom': holed_flag,
}


def build(name):
    k = KITS[name]
    rnd = random.Random(sum(ord(c) * (i + 3) for i, c in enumerate(name)))
    fam = k['family']
    if fam == 'meadow':
        g, c, h = meadow_garland(k, rnd), meadow_cap(k, rnd), meadow_hang(k, rnd)
        gr = meadow_ground(k, rnd)
    elif fam == 'bunting':
        g, c, h = bunting_garland(k, rnd), bunting_cap(k, rnd), bunting_hang(k, rnd)
        if k.get('ground') == 'skyline':
            gr = skyline_ground(k, rnd)
        elif k.get('rainbow'):
            gr = rainbow_ground(k, rnd)
        else:
            gr = bunting_ground(k, rnd)
    elif fam == 'stars':
        g, c, h = stars_garland(k, rnd), stars_cap(k, rnd), stars_hang(k, rnd)
        gr = skyline_ground(k, rnd) if k.get('ground') == 'skyline' else dunes_ground(k, rnd)
    elif fam == 'flames':
        g, c, h = bunting_garland(k, rnd), flames_cap(k, rnd), flames_hang(k, rnd)
        gr = embers_ground(k, rnd)
    elif fam == 'clouds':
        g, c, h = clouds_garland(k, rnd), clouds_cap(k, rnd), clouds_hang(k, rnd)
        gr = cloudbank_ground(k, rnd)
    elif fam == 'autumn':
        g, c, h = autumn_garland(k, rnd), autumn_cap(k, rnd), autumn_hang(k, rnd)
        gr = leafpile_ground(k, rnd)
    save(name + '-garland.svg', g, 360, 46)   # 8 egység tartalék alul: a zászlók és csüngők csúcsa ne vágódjon le
    save(name + '-cap.svg', c, 96, 28)
    save(name + '-hang.svg', h, 150, 34)
    save(name + '-ground.svg', gr[0], gr[1], gr[2])
    sprite_sheet(name, k['sprites'])
    if name in EMBLEMS:
        res = EMBLEMS[name](random.Random(len(name) * 31))
        body, anim = res if isinstance(res, tuple) else (res, '')
        save(name + '-emblem.svg', fit(name, body), 140, 140, anim)


def rainbow_ground(spec, rnd):
    W, H = 480, 50
    layers = []
    for i, c in enumerate(reversed(RAINBOW)):          # lilától pirosig: hátulról előre, mindegyik egy kicsit lejjebb
        layers.append((15 + i * 4.2, [(3, 3.4), (7, 1.2)], 1.3, c, None))
    b, ys = hills(W, H, layers, rnd)
    for i in range(18):
        x = rnd.uniform(6, W - 6)
        b += sparkle(x, rnd.uniform(18, 44), rnd.uniform(1.4, 2.4), '#fff', .9)
    return b, W, H


SOLEMN = ['emlekezes', 'nagypentek', 'reformacio', 'forradalom']      # csendes napok: csak egy állókép-sarokdísz, mozgás és hulló dísz nélkül


# Néhány sarokdísz tartalma a 140x140-es keret szélét érné (levágódna): ezeket kicsinyítve és eltolva tesszük be
FIT = {'farsang': (8, 8, .88), 'felmenny': (8, 0, .88)}


def fit(name, body):
    if name not in FIT:
        return body
    dx, dy, k = FIT[name]
    return '<g transform="translate(%s %s) scale(%s)">%s</g>' % (dx, dy, k, body)


def build_emblem_only(name):
    res = EMBLEMS[name](random.Random(len(name) * 31))
    body, anim = res if isinstance(res, tuple) else (res, '')
    save(name + '-emblem.svg', fit(name, body), 140, 140, anim)


def css_blocks():
    """A public/season.css ünnepenkénti blokkjai (a --css kapcsolóval a standard kimenetre írja)"""
    out = ''
    for n in KITS:
        out += ('html[data-season="%s"] {\n    --sc-sprites: url("season/%s-sprites.svg");\n    --sc-garland: url("season/%s-garland.svg") repeat-x left top / 360px 46px;\n'
                '    --sc-cap: url("season/%s-cap.svg") round no-repeat left top / 96px 36px;\n    --sc-hang: url("season/%s-hang.svg") round no-repeat left top / 150px 34px;\n'
                '    --sc-ground: url("season/%s-ground.svg") repeat-x left bottom / 480px 50px;\n}\n') % ((n,) * 6)
    return out


if __name__ == '__main__':
    if sys.argv[1:] == ['--css']:
        sys.stdout.write(css_blocks())
        sys.exit(0)
    names = sys.argv[1:] or list(KITS) + SOLEMN
    for n in names:
        build_emblem_only(n) if n in SOLEMN else build(n)
    print('kész:', ', '.join(names))
