// A sitemap.xml <lastmod> értékeit az oldalak utolsó módosításának (git) dátumára állítja.
// A Google csak akkor veszi figyelembe a lastmod-ot, ha tartósan hihető: ezért nem kézzel írjuk, és nem "ma" a dátum.
// Használat: node tools/update-sitemap.mjs   (a sitemap.xml-t átírja; commit előtt futtasd, ha oldalt módosítottál)
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const FILE = new URL('../public/sitemap.xml', import.meta.url);
const ROOT = new URL('../', import.meta.url).pathname;
const xml = readFileSync(FILE, 'utf8');
const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);

const pageFile = loc => 'public/' + (new URL(loc).pathname === '/' ? 'index' : new URL(loc).pathname.slice(1)) + '.html';
const lastChange = file => execFileSync('git', ['log', '-1', '--format=%cs', '--', file], { cwd: ROOT }).toString().trim();

const urls = locs.map(loc => `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastChange(pageFile(loc))}</lastmod>\n  </url>`);
writeFileSync(FILE, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
console.log(`${locs.length} cím frissítve`);
