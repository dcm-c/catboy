// =========================================================
// TARTALMI SZŰRŐK A KÉPBEKÜLDÉSHEZ (Cloudflare Worker - src/moderation.js)
//
// FONTOS: ez NEM helyettesíti az emberi moderációt. Egy beküldés sosem kerül ki automatikusan az oldalra, mindent egy moderátor hagy
// jóvá. A szűrők célja, hogy a nyilvánvaló visszaélések (NSFW, gyermekvédelmi szempontból aggályos tartalom) ne is jussanak el
// a moderátorokig, és hogy az ismétlődő próbálkozók letiltódjanak. Nem tévedhetetlenek (ravaszabb kerülőutakat nem fognak meg).
//
//   screenText([szövegek])  -> { ok: true } | { ok: false, severity: 'child' | 'nsfw' }
//   normalizeLink(szöveg)   -> { value, platform } | { error }      (egyetlen reddit / instagram / x hivatkozás, https, paraméterek nélkül)
//   aiScreen(env, bytes)    -> 'safe' | 'unsafe' | 'skipped'        (opcionális, Cloudflare Workers AI; IMAGE_AI_SCREEN=on + AI binding)
// =========================================================

const COMBINING = /[\u0300-\u036f]/g;
const INVISIBLE = /[\u00ad\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g;
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

// Gyermekvédelmi szempontból aggályos önálló szavak (kis- és nagybetű, ékezet, kerülő írásmód nem számít)
const CHILD_TOKENS = new Set(['cp', 'loli', 'lolis', 'lolicon', 'lolicons', 'shota', 'shotas', 'shotacon', 'pedo', 'pedos', 'pedofil', 'pedofilia', 'paedo', 'jailbait', 'preteen', 'preteens']);
// Kiskorúra utaló szó ÉS szexuális szó ugyanabban a szövegben
const MINOR_WORDS = new Set(['kiskoru', 'kiskorua', 'gyerek', 'gyermek', 'gyerekek', 'child', 'children', 'kid', 'kids', 'minor', 'minors', 'underage', 'iskolas', 'schoolgirl', 'schoolboy', 'toddler', 'baby']);
const SEXUAL_WORDS = new Set(['sex', 'szex', 'porn', 'porno', 'nude', 'nudes', 'naked', 'meztelen', 'erotik', 'erotika', 'erotikus', 'nsfw', 'hentai', 'lewd', 'fetish', 'xxx', 'explicit']);
// NSFW önálló szavak
const NSFW_TOKENS = new Set(['nsfw', 'porn', 'porno', 'pornhub', 'xvideos', 'hentai', 'nude', 'nudes', 'nudity', 'naked', 'meztelen', 'meztelenseg', 'erotik', 'erotika', 'erotikus', 'sex', 'szex', 'xxx', 'onlyfans', 'fansly', 'rule34', 'r34', 'fetish', 'bdsm', 'lewd', 'ecchi', 'explicit', 'hardcore', 'nipple', 'nipples', 'cumshot', 'orgasm', 'orgazmus', 'dickpic']);
// Szóközökkel/írásjelekkel széttördelt kerülőutak ellen: az összeírt szövegben keresett, hosszabb (>= 5 betű) kifejezések
const SQUASHED = [['onlyfans', 'nsfw'], ['hentai', 'nsfw'], ['pornhub', 'nsfw'], ['xvideos', 'nsfw'], ['rule34', 'nsfw'], ['lolicon', 'child'], ['shotacon', 'child'], ['pedofil', 'child'], ['jailbait', 'child'], ['childporn', 'child'], ['kiskoruporn', 'child']];

function normalize(raw) {
    return String(raw || '').normalize('NFKC').normalize('NFD').replace(COMBINING, '').replace(INVISIBLE, '').toLowerCase();
}

function tokensOf(s) {
    return s.split(/[^a-z0-9]+/).filter(Boolean);
}

function scanOne(raw) {
    const base = normalize(raw);
    if (!base) return null;
    const leet = base.replace(/[0134578@$!]/g, (c) => LEET[c] || c);
    const variants = [base, leet];
    let nsfw = false;
    for (const v of variants) {
        const tokens = tokensOf(v);
        // Egybetűnként szétszedett kerülőút („p.o.r.n”, „n s f w”): az egybetűs sorozatot összeírva is megvizsgáljuk
        for (const m of v.matchAll(/(?:^|[^a-z])((?:[a-z][^a-z0-9]{1,2}){2,}[a-z])(?=[^a-z]|$)/g)) tokens.push(m[1].replace(/[^a-z]/g, ''));
        const set = new Set(tokens);
        let hasMinor = false, hasSexual = false;
        for (const t of set) {
            if (CHILD_TOKENS.has(t)) return 'child';
            if (MINOR_WORDS.has(t)) hasMinor = true;
            if (SEXUAL_WORDS.has(t)) hasSexual = true;
            if (NSFW_TOKENS.has(t)) nsfw = true;
        }
        if (hasMinor && hasSexual) return 'child';
        const squashed = v.replace(/[^a-z]+/g, '');
        for (const [term, sev] of SQUASHED) {
            if (squashed.includes(term)) { if (sev === 'child') return 'child'; nsfw = true; }
        }
        if (/\b18\s*\+|\+\s*18\b|\bnsf\s*w\b|\bn\s*s\s*f\s*w\b/.test(v)) nsfw = true;
    }
    return nsfw ? 'nsfw' : null;
}

export function screenText(parts) {
    let worst = null;
    for (const p of parts) {
        const r = scanOne(p);
        if (r === 'child') return { ok: false, severity: 'child' };
        if (r === 'nsfw') worst = 'nsfw';
    }
    return worst ? { ok: false, severity: worst } : { ok: true };
}

// ---------------------------------------------------------
// Hivatkozás: egyetlen reddit / instagram / x link
// ---------------------------------------------------------

const HOSTS = [
    { platform: 'reddit', canonical: 'www.reddit.com', match: /^(?:www\.|old\.|np\.|new\.|m\.)?reddit\.com$/ },
    { platform: 'reddit', canonical: 'redd.it', match: /^redd\.it$/ },
    { platform: 'instagram', canonical: 'www.instagram.com', match: /^(?:www\.)?instagram\.com$/ },
    { platform: 'x', canonical: 'x.com', match: /^(?:www\.|mobile\.)?(?:x|twitter)\.com$/ },
];

export function normalizeLink(raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (!s) return { value: '', platform: '' };
    if (s.length > 200) return { error: 'A hivatkozás legfeljebb 200 karakter lehet.' };
    if (/\s/.test(s) || /[,;]\s*https?:/i.test(s)) return { error: 'Csak egyetlen hivatkozás adható meg.' };
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
    let u;
    try { u = new URL(s); } catch { return { error: 'Ez nem érvényes hivatkozás.' }; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { error: 'Csak https hivatkozás adható meg.' };
    if (u.username || u.password || u.port) return { error: 'Ez a hivatkozás nem fogadható el.' };
    const host = u.hostname.toLowerCase();
    const h = HOSTS.find((x) => x.match.test(host));
    if (!h) return { error: 'Csak Reddit, Instagram vagy X (Twitter) hivatkozás adható meg.' };
    const path = u.pathname.replace(/\/{2,}/g, '/').replace(/(.)\/+$/, '$1');
    if (path.length < 2) return { error: 'A hivatkozás a konkrét bejegyzésre vagy profilra mutasson, ne a főoldalra.' };
    if (path.length > 150 || !/^[\w\-.~%@+/!:,]+$/.test(path)) return { error: 'Ez a hivatkozás nem fogadható el.' };
    // A keresési rész (pl. ?igsh=, ?s=20, utm_*) követőparaméter lehet, ezért eldobjuk, a # utáni részt is
    return { value: `https://${h.canonical}${path}`, platform: h.platform };
}

// ---------------------------------------------------------
// Opcionális képi előszűrés (Cloudflare Workers AI)
// ---------------------------------------------------------
// Alapból kikapcsolt: IMAGE_AI_SCREEN="on" és egy `AI` nevű Workers AI binding kell hozzá (docs/FORMS.md). Egy kis látásmodellt kérdez meg;
// ez támogató jelzés, nem megbízható detektor. Ha nem fut le (nincs binding, túl nagy kép, hiba), 'skipped'-et ad, és az emberi
// moderáció a mérvadó. 'unsafe' esetén a beküldést elutasítjuk.
const AI_MODEL = '@cf/llava-hf/llava-1.5-7b-hf';
const AI_MAX_BYTES = 2 * 1024 * 1024;
export async function aiScreen(env, bytes) {
    if (env.IMAGE_AI_SCREEN !== 'on' || !env.AI || typeof env.AI.run !== 'function') return 'skipped';
    if (!bytes || bytes.length > AI_MAX_BYTES) return 'skipped';
    try {
        const out = await env.AI.run(AI_MODEL, {
            image: Array.from(bytes),
            prompt: 'Answer with exactly one word, SAFE or UNSAFE. Answer UNSAFE if the image contains nudity, sexual content, graphic violence, or a child in a sexualized context. Otherwise answer SAFE.',
            max_tokens: 8,
        });
        const answer = String((out && (out.description || out.response)) || '').toUpperCase();
        if (/\bUNSAFE\b/.test(answer)) return 'unsafe';
        if (/\bSAFE\b/.test(answer)) return 'safe';
        return 'skipped';
    } catch {
        return 'skipped';
    }
}
