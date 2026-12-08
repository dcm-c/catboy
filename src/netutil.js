// =========================================================
// KÖZÖS HÁLÓZATI SEGÉDEK (Cloudflare Worker - src/netutil.js)
//
//   ipBucket(ip)            -> az IP "vödre": IPv4-nél maga a cím, IPv6-nál a /64-es előtag (egy előfizető általában egy teljes /64-et kap,
//                              ezért a cím szerinti kulcsolás IPv6-forgatással kijátszható lenne)
//   keyedHash(env, label, v)-> HMAC-SHA256 (kulcs: MOD_SECRET, ennek hiányában rögzített só), 32 hex karakter; a KV-ban tárolt lenyomatból
//                              így a (kis) IPv4-tér nem fejthető vissza a repóból ismert sóval
//   readCapped(request, n)  -> a kérés törzse bájtokként, de legfeljebb n bájt; chunked kérésnél is megáll a korlátnál (null = túl nagy)
// =========================================================

const enc = new TextEncoder();

export function ipBucket(raw) {
    const ip = String(raw || '').trim().toLowerCase();
    if (!ip) return 'ismeretlen';
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);   // IPv4-be ágyazott IPv6
    if (mapped) return mapped[1];
    if (!ip.includes(':')) return ip;
    // IPv6: kibontjuk a "::"-t, és az első 4 csoportot (64 bit) tartjuk meg
    const [head, tail] = ip.split('::');
    const h = head ? head.split(':') : [];
    const t = tail === undefined ? [] : (tail ? tail.split(':') : []);
    const fill = tail === undefined ? [] : new Array(Math.max(0, 8 - h.length - t.length)).fill('0');
    const groups = [...h, ...fill, ...t].slice(0, 4).map((g) => (g || '0').replace(/^0+(?=.)/, ''));
    while (groups.length < 4) groups.push('0');
    return groups.join(':') + '::/64';
}

export async function keyedHash(env, label, value) {
    const key = await crypto.subtle.importKey('raw', enc.encode((env && env.MOD_SECRET) || 'mfsz-nyitott-so'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(label + '|' + value)));
    return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export async function readCapped(request, maxBytes) {
    const declared = Number(request.headers.get('Content-Length'));
    if (declared > maxBytes) return null;
    if (!request.body) return new Uint8Array(0);
    const reader = request.body.getReader();
    const parts = [];
    let n = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        n += value.length;
        if (n > maxBytes) { try { await reader.cancel(); } catch { /* nem baj */ } return null; }
        parts.push(value);
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
}
