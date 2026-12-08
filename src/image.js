// =========================================================
// KÉPELLENŐRZÉS ÉS METAADAT-TISZTÍTÁS (Cloudflare Worker - src/image.js)
//
// A beküldött képről a fájl TARTALMA alapján döntünk (nem a kiterjesztés vagy a Content-Type alapján), és a képből töröljük
// a rejtett személyes adatokat: EXIF (pl. GPS-helyadat, telefon típusa, sorozatszám), XMP, megjegyzések, szöveges chunkok,
// beágyazott bélyegképek, a fájl végére fűzött többletadat. Csak PNG, JPEG és (nem animált) WebP fogadható el; az SVG
// és a GIF szándékosan tiltott (szkript-, illetve animációs kockázat).
//
// inspectImage(bytes) -> { ok: true, type, ext, mime, width, height, bytes } | { ok: false, error }
// Tiszta JS, nincs külső függőség, hálózatot nem használ.
// =========================================================

// maxPixels: a nyilvános galéria az eredeti képet adja ki, ezért a dekódolás költségét (telefonos böngészők!) is korlátozzuk; 16 MP egy 4000×4000-es kép
// maxChunks: a PNG-chunkok / JPEG-szegmensek száma (millió üres szegmenssel a bejárás memóriát és CPU-t égetne)
export const LIMITS = { minSide: 64, maxSide: 8000, maxPixels: 16e6, maxChunks: 4096 };

const fail = (error) => ({ ok: false, error });
const u32be = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const tag = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);

function concat(parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
}

function sizeOk(w, h) {
    if (!(w >= LIMITS.minSide && h >= LIMITS.minSide)) return 'A kép túl kicsi (legalább ' + LIMITS.minSide + ' képpont mindkét irányban).';
    if (w > LIMITS.maxSide || h > LIMITS.maxSide || w * h > LIMITS.maxPixels) return 'A kép felbontása túl nagy.';
    return null;
}

// ---------------------------------------------------------
// PNG
// ---------------------------------------------------------
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// Megtartott chunkok: ami a megjelenítéshez kell. Minden más (tEXt, zTXt, iTXt, eXIf, tIME, APNG-chunkok, ismeretlenek) törlődik.
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'gAMA', 'cHRM', 'sRGB', 'sBIT']);

function cleanPng(b) {
    for (let i = 0; i < 8; i++) if (b[i] !== PNG_SIG[i]) return fail('Ez nem érvényes PNG-fájl.');
    const parts = [b.subarray(0, 8)];
    let i = 8, width = 0, height = 0, sawIdat = false, sawIend = false, first = true, chunks = 0;
    while (i + 12 <= b.length) {
        if (++chunks > LIMITS.maxChunks) return fail('A PNG-fájl szerkezete szokatlan (túl sok részre tagolt).');
        const len = u32be(b, i), type = tag(b, i + 4), end = i + 12 + len;
        if (len > 0x7fffffff || end > b.length) return fail('A PNG-fájl sérült.');
        if (first) {
            if (type !== 'IHDR' || len !== 13) return fail('A PNG-fájl sérült.');
            width = u32be(b, i + 8); height = u32be(b, i + 12);
            first = false;
        }
        if (PNG_KEEP.has(type)) parts.push(b.subarray(i, end));
        if (type === 'IDAT') sawIdat = true;
        i = end;
        if (type === 'IEND') { sawIend = true; break; }   // ami az IEND után van, az nem kép: eldobjuk
    }
    if (!sawIdat || !sawIend) return fail('A PNG-fájl sérült vagy csonka.');
    return { ok: true, type: 'png', ext: 'png', mime: 'image/png', width, height, bytes: concat(parts) };
}

// ---------------------------------------------------------
// JPEG
// ---------------------------------------------------------
// Megtartott jelölők: a képadat szerkezete (DQT, DHT, SOFn, SOS, DRI, RSTn), a JFIF (APP0) és az Adobe (APP14, színtér).
// Törlődik: APP1 (EXIF/XMP), APP2 (ICC/MPF), APP3–APP13, APP15, COM (megjegyzés) és minden, ami az EOI után van.
function jpegKeep(marker, b, i, len) {
    // APP0: csak a valódi JFIF-fejléc (16 bájt, "JFIF\0"; a JFXX-bővítés beágyazott bélyegképet vihetne), APP14: csak az Adobe színtér-jelölő (14 bájt)
    if (marker === 0xe0) return len === 16 && b[i + 4] === 0x4a && b[i + 5] === 0x46 && b[i + 6] === 0x49 && b[i + 7] === 0x46 && b[i + 8] === 0x00;
    if (marker === 0xee) return len === 14 && b[i + 4] === 0x41 && b[i + 5] === 0x64 && b[i + 6] === 0x6f && b[i + 7] === 0x62 && b[i + 8] === 0x65;
    if (marker >= 0xe1 && marker <= 0xef) return false;
    if (marker === 0xfe) return false;
    return true;
}
const isSof = (m) => m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;

function cleanJpeg(b) {
    if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) return fail('Ez nem érvényes JPEG-fájl.');
    const out = [b.subarray(0, 2)];
    let i = 2, width = 0, height = 0, sawSof = false, sawSos = false, sawEoi = false, segs = 0;
    while (i < b.length) {
        if (b[i] !== 0xff) {
            if (!sawSos) return fail('A JPEG-fájl sérült.');
            // Tömörített képadat: a következő jelölőig változtatás nélkül másoljuk
            // (a natív indexOf gyors: a Cloudflare ingyenes csomagjában a CPU-idő rövid, a bájtonkénti JS-ciklus 4 MB-nál sok volna)
            let j = i;
            for (;;) {
                j = b.indexOf(0xff, j);
                if (j < 0) { j = b.length; break; }
                if (j + 1 < b.length && b[j + 1] !== 0x00 && !(b[j + 1] >= 0xd0 && b[j + 1] <= 0xd7)) break;
                j++;
            }
            out.push(b.subarray(i, j));
            i = j;
            continue;
        }
        while (b[i + 1] === 0xff) i++;   // kitöltő 0xFF bájtok
        const m = b[i + 1];
        if (m === undefined) break;
        if (m === 0x00) { out.push(b.subarray(i, i + 2)); i += 2; continue; }
        if (m === 0xd9) { out.push(b.subarray(i, i + 2)); sawEoi = true; break; }   // EOI: utána minden eldobva
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { out.push(b.subarray(i, i + 2)); i += 2; continue; }
        if (i + 4 > b.length) return fail('A JPEG-fájl sérült.');
        if (++segs > LIMITS.maxChunks) return fail('A JPEG-fájl szerkezete szokatlan (túl sok részre tagolt).');
        const len = (b[i + 2] << 8) | b[i + 3];
        if (len < 2 || i + 2 + len > b.length) return fail('A JPEG-fájl sérült.');
        if (isSof(m)) {
            if (len < 8) return fail('A JPEG-fájl sérült.');
            // Több SOF: a dekódolók eltérően döntenek (az első vagy az utolsó számít), így a méretellenőrzés kijátszható volna
            if (sawSof) return fail('A JPEG-fájl sérült (többszörös méretjelölő).');
            height = (b[i + 5] << 8) | b[i + 6]; width = (b[i + 7] << 8) | b[i + 8];
            sawSof = true;
        }
        if (m === 0xda) sawSos = true;
        if (jpegKeep(m, b, i, len)) out.push(b.subarray(i, i + 2 + len));
        i += 2 + len;
    }
    if (!sawSof || !sawSos || !sawEoi) return fail('A JPEG-fájl sérült vagy csonka.');
    return { ok: true, type: 'jpeg', ext: 'jpg', mime: 'image/jpeg', width, height, bytes: concat(out) };
}

// ---------------------------------------------------------
// WebP
// ---------------------------------------------------------
function webpDims(type, b, o, len) {
    if (type === 'VP8X' && len >= 10) return [1 + (b[o + 4] | (b[o + 5] << 8) | (b[o + 6] << 16)), 1 + (b[o + 7] | (b[o + 8] << 8) | (b[o + 9] << 16))];
    if (type === 'VP8L' && len >= 5 && b[o] === 0x2f) {
        const v = u32le(b, o + 1);
        return [1 + (v & 0x3fff), 1 + ((v >>> 14) & 0x3fff)];
    }
    if (type === 'VP8 ' && len >= 10 && b[o + 3] === 0x9d && b[o + 4] === 0x01 && b[o + 5] === 0x2a) {
        return [(b[o + 6] | (b[o + 7] << 8)) & 0x3fff, (b[o + 8] | (b[o + 9] << 8)) & 0x3fff];
    }
    return null;
}

function cleanWebp(b) {
    if (!(tag(b, 0) === 'RIFF' && tag(b, 8) === 'WEBP')) return fail('Ez nem érvényes WebP-fájl.');
    const riffEnd = Math.min(b.length, 8 + u32le(b, 4));
    const chunks = [];
    let i = 12, width = 0, height = 0, image = false;
    while (i + 8 <= riffEnd) {
        const type = tag(b, i), len = u32le(b, i + 4), data = i + 8, end = data + len + (len & 1);
        if (data + len > riffEnd) return fail('A WebP-fájl sérült.');
        if (type === 'ANIM' || type === 'ANMF') return fail('Animált WebP nem fogadható el.');
        const d = webpDims(type, b, data, len);
        if (d) { if (type === 'VP8X' || !width) { width = d[0]; height = d[1]; } }
        if (type === 'VP8 ' || type === 'VP8L') image = true;
        // Megtartott: a kép és az átlátszóság. Törölt: EXIF, XMP, ICCP és minden ismeretlen.
        if (type === 'VP8X' || type === 'VP8 ' || type === 'VP8L' || type === 'ALPH') {
            const chunk = b.slice(i, Math.min(end, b.length));
            if (type === 'VP8X') chunk[8] &= ~(0x20 | 0x08 | 0x04 | 0x02);   // jelzők: ICC, EXIF, XMP, animáció törlése
            chunks.push(chunk);
        }
        i = end;
    }
    if (!image || !width) return fail('A WebP-fájl sérült.');
    const body = concat(chunks);
    const head = new Uint8Array(12);
    head.set([0x52, 0x49, 0x46, 0x46]);
    const size = 4 + body.length;
    head[4] = size & 255; head[5] = (size >>> 8) & 255; head[6] = (size >>> 16) & 255; head[7] = (size >>> 24) & 255;
    head.set([0x57, 0x45, 0x42, 0x50], 8);
    return { ok: true, type: 'webp', ext: 'webp', mime: 'image/webp', width, height, bytes: concat([head, body]) };
}

// ---------------------------------------------------------
// Belépési pont
// ---------------------------------------------------------
export function inspectImage(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (b.length < 32) return fail('A fájl nem kép, vagy üres.');
    let r;
    if (b[0] === 0x89 && b[1] === 0x50) r = cleanPng(b);
    else if (b[0] === 0xff && b[1] === 0xd8) r = cleanJpeg(b);
    else if (tag(b, 0) === 'RIFF' && b.length > 12 && tag(b, 8) === 'WEBP') r = cleanWebp(b);
    else return fail('Csak PNG, JPEG vagy WebP kép tölthető fel.');
    if (!r.ok) return r;
    const bad = sizeOk(r.width, r.height);
    if (bad) return fail(bad);
    return r;
}
