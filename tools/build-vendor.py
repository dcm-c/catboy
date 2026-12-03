#!/usr/bin/env python3
"""
Saját tárolású (vendor) könyvtárak előállítása a public/vendor/ alá.

Miért: nincs külső CDN-függés (gyorsabb, offline is működik, nem kell SRI-t karbantartani, nincs külső kérés a látogatók IP-jével,
és a CSP szűkebb lehet). A fájlok a hivatalos kiadásokból jönnek, ez a szkript reprodukálhatóvá teszi az elkészítésüket.

Használat (a kiadásokat a GitHub release-ekből töltjük le és csomagoljuk ki egy ideiglenes mappába):

    twbs/bootstrap          v5.3.3  bootstrap-5.3.3-dist.zip
    FortAwesome/Font-Awesome 6.5.2  fontawesome-free-6.5.2-web.zip
    chartjs/Chart.js         v3.9.1  chart.js-3.9.1.tgz

    python3 tools/build-vendor.py <bootstrap-dist-mappa> <fontawesome-web-mappa> <chartjs-package-mappa> [Quicksand[wght].ttf]

  A Quicksand a google/fonts repó ofl/quicksand/ mappájából jön (SIL OFL 1.1). Ha megadod a TTF-et, a szkript 400-700 súlyra vágja,
  latin + latin-ext (magyar ő/ű) karakterekre szűkíti, és WOFF-ba menti (public/vendor/quicksand/). A quicksand.css kézzel karbantartott.

Mit csinál:
  - Bootstrap CSS + JS (bundle): változtatás nélkül másolja (public/vendor/bootstrap/).
  - Font Awesome: csak az oldalon ténylegesen használt ikonokat tartja meg (a fa-* nevek a public/ és src/ fájlokban keresve),
    a három betűtípust (solid, regular, brands) ezekre a karakterekre szűkíti WOFF-ra (fonttools kell; woff2-höz a brotli modul is).
    Így ~1,5 MB helyett pár tíz KB. Ha új ikont használsz, futtasd újra a szkriptet.
  - Chart.js: változtatás nélkül másolja (public/vendor/chartjs/).
Az eredmény a repóban van (nincs build-lépés a telepítéskor).
"""
import os, re, shutil, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'public')
OUT = os.path.join(PUB, 'vendor')


def used_icon_names():
    names = set()
    for base in (PUB, os.path.join(ROOT, 'src')):
        for dp, dn, fn in os.walk(base):
            if os.path.relpath(dp, PUB).startswith('vendor'):
                continue
            for f in fn:
                if f.endswith(('.html', '.js', '.css', '.json', '.md')) and not f.endswith('.min.js'):
                    try:
                        s = open(os.path.join(dp, f), encoding='utf-8').read()
                    except Exception:
                        continue
                    names.update(re.findall(r'\bfa-([a-z0-9]+(?:-[a-z0-9]+)*)', s))
    return names


def build_fa(src):
    css = open(os.path.join(src, 'css', 'all.min.css'), encoding='utf-8').read()
    used = used_icon_names()
    # fa-solid / fa-fw / fa-2x stb. segédosztályok nem ikonnevek: a CSS-ben nincs `content` szabályuk, ezeket megtartjuk
    icon_rule = re.compile(r'((?:\.fa-[a-z0-9-]+:before,?)+)\{content:"([^"]+)"\}')
    codepoints = set()
    kept_icons = set()

    def repl(m):
        sels = [x for x in m.group(1).split(',') if x]
        keep = [x for x in sels if re.match(r'\.fa-([a-z0-9-]+):before', x).group(1) in used]
        if not keep:
            return ''
        for k in keep:
            kept_icons.add(re.match(r'\.fa-([a-z0-9-]+):before', k).group(1))
        for cp in re.findall(r'\\([0-9a-f]+)', m.group(2)):
            codepoints.add(int(cp, 16))
        return ','.join(keep) + '{content:"' + m.group(2) + '"}'

    css = icon_rule.sub(repl, css)
    css = re.sub(r'@font-face\{[^}]*\}', '', css)
    faces = (
        '@font-face{font-family:"Font Awesome 6 Brands";font-style:normal;font-weight:400;font-display:swap;src:url(../fa/fa-brands-400.woff) format("woff")}'
        '@font-face{font-family:"Font Awesome 6 Free";font-style:normal;font-weight:400;font-display:swap;src:url(../fa/fa-regular-400.woff) format("woff")}'
        '@font-face{font-family:"Font Awesome 6 Free";font-style:normal;font-weight:900;font-display:swap;src:url(../fa/fa-solid-900.woff) format("woff")}'
    )
    # a licenc-fejléc (/*! ... */) megmarad az elején
    css = css + faces
    os.makedirs(os.path.join(OUT, 'fa'), exist_ok=True)
    # a CSS a vendor/fa/ mappában van, a betűk mellette: a relatív url(../fa/...) helyett egyszerűen url(fa-xxx.woff2)
    css = css.replace('url(../fa/', 'url(')
    open(os.path.join(OUT, 'fa', 'fa.min.css'), 'w', encoding='utf-8').write(css)
    unicodes = ','.join('U+%04X' % c for c in sorted(codepoints))
    for fam in ('fa-solid-900', 'fa-regular-400', 'fa-brands-400'):
        dst = os.path.join(OUT, 'fa', fam + '.woff')
        # TTF-ből WOFF (zlib): minden böngésző érti, és nem kell hozzá a brotli modul (a woff2 azzal ~20%-kal kisebb volna)
        rc = os.system('pyftsubset "%s" --unicodes="%s" --flavor=woff --layout-features= --no-hinting --output-file="%s"'
                       % (os.path.join(src, 'webfonts', fam + '.ttf'), unicodes, dst))
        if rc != 0:
            sys.exit('pyftsubset hiba: ' + fam)
    missing = used - kept_icons
    print('Font Awesome: %d használt ikon, %d karakter' % (len(kept_icons), len(codepoints)))
    # segédosztályok (fa-solid, fa-2x ...) nem ikonok: ezeket a lista ismeri, a többit jelezzük
    helper = re.compile(r'^((?:solid|regular|brands)-[0-9]+|solid|regular|brands|fw|lg|xs|sm|xl|2xl|2xs|[0-9]+x|spin|pulse|beat|bounce|fade|flip|shake|ul|li|border|stack.*|rotate-.*|flip-.*|pull-.*|inverse|layers.*|classic|sharp|beat-fade|spin-pulse|spin-reverse)$')
    unknown = sorted(n for n in missing if not helper.match(n))
    if unknown:
        print('Figyelem: nincs ilyen ikon / nem ikonnév (ellenőrizd):', ', '.join(unknown))


def build_quicksand(ttf):
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    f = instancer.instantiateVariableFont(TTFont(ttf), {'wght': (400, 700)})
    tmp = os.path.join(tempfile.mkdtemp(), 'qs.ttf')
    f.save(tmp)
    d = os.path.join(OUT, 'quicksand')
    os.makedirs(d, exist_ok=True)
    rc = os.system('pyftsubset "%s" --unicodes="U+0020-007E,U+00A0-00FF,U+0100-017F,U+2010-2015,U+2018-201E,U+2022,U+2026,U+20AC,U+2190-2193,U+2713" '
                   '--flavor=woff --layout-features="kern,liga,locl" --output-file="%s"' % (tmp, os.path.join(d, 'quicksand-latin.woff')))
    if rc != 0:
        sys.exit('pyftsubset hiba: Quicksand')


def copy(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst)


def main():
    if len(sys.argv) not in (4, 5):
        sys.exit(__doc__)
    bs, fa, ch = sys.argv[1:4]
    if len(sys.argv) == 5:
        build_quicksand(sys.argv[4])
    copy(os.path.join(bs, 'css', 'bootstrap.min.css'), os.path.join(OUT, 'bootstrap', 'bootstrap.min.css'))
    copy(os.path.join(bs, 'js', 'bootstrap.bundle.min.js'), os.path.join(OUT, 'bootstrap', 'bootstrap.bundle.min.js'))
    copy(os.path.join(ch, 'dist', 'chart.min.js'), os.path.join(OUT, 'chartjs', 'chart.min.js'))
    build_fa(fa)
    for lic in ('LICENSE',):
        for d, p in ((bs, 'bootstrap'), (ch, 'chartjs')):
            for cand in (os.path.join(d, lic), os.path.join(d, '..', lic)):
                if os.path.exists(cand):
                    copy(cand, os.path.join(OUT, p, lic))
                    break


if __name__ == '__main__':
    main()
