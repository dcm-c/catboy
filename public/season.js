/*
 * Ünnepi időszakok és az ünnepnaptár (docs/SEASONS.md)
 *  - Az események oldal igéje az adventi–karácsonyi időszakban (az első adventi vasárnaptól Vízkeresztig, január 6-ig)
 *    karácsonyi igékre vált, utána magától visszaáll a rendesre.
 *  - seasonFor(dátum): melyik ünnepi téma érvényes az adott napon (keresztény és állami ünnepek, a húsvét és a pünkösd
 *    kiszámításával, ortodox húsvéttal; a Pride hónap). A megjelenítést a season-theme.js és a season.css végzi.
 * Böngészőben: window.MFSZSeason; Node-ban (tesztek): require('./season.js').
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.MFSZSeason = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    var DAY = 86400000;

    // Az első adventi vasárnap: a karácsony előtti negyedik vasárnap (a dec. 24-én vagy az előtte lévő legutóbbi vasárnap mínusz 3 hét).
    function adventStart(year) {
        var back = new Date(Date.UTC(year, 11, 24)).getUTCDay();   // 0 = vasárnap
        return Date.UTC(year, 11, 24 - back) - 21 * DAY;
    }

    // A (helyi) naptári nap benne van-e az adventi–karácsonyi időszakban: első advent … január 6. (Vízkereszt) – mindkét nap beleértve.
    function isChristmasSeason(date) {
        var d = date || new Date();
        var day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
        var y = d.getFullYear();
        if (day >= adventStart(y)) return true;                          // advent kezdete → dec. 31.
        return day <= Date.UTC(y, 0, 6);                                // jan. 1–6.: az előző évi advent folytatása
    }

    var FILES = { advent: 'data/verses-advent.json', normal: 'data/verses.json' };

    // override: 'advent' | 'normal' (pl. az ?ige= paraméterből), különben a dátum dönt
    function versesFile(date, override) {
        if (override === 'advent' || override === 'normal') return FILES[override];
        return isChristmasSeason(date) ? FILES.advent : FILES.normal;
    }

    // ---------------------------------------------------------
    // Ünnepi igék: a római katolikus egyházi év főbb szakaszaihoz és néhány ünnephez (az events.html motiváló igéje)
    // A karácsonyi időszak (advent → Vízkereszt) a meglévő verses-advent.json-t használja; az alábbi kulcsok a
    // data/verses-seasonal.json egy-egy listáját. Ami nincs benne, az az évközi (rendes) igék ideje.
    // ---------------------------------------------------------
    var SEASONAL_FILE = 'data/verses-seasonal.json';
    var VERSE_ICONS = {
        husvet: '🐣', nagyboj: '🕯️', punkosd: '🕊️', nagyboldogasszony: '🌹', allamalapitas: '🇭🇺',
        nemzeti: '🇭🇺', mindenszentek: '🕯️', 'krisztus-kiraly': '👑'
    };

    // Melyik ige-készlet érvényes a napra? -> { file, key, icon } (key: null a két régi készletnél)
    // override: 'advent' | 'normal' | az igekulcsok egyike (előnézet: ?ige=punkosd)
    function verseSet(date, override) {
        if (override === 'advent' || override === 'normal') return { file: FILES[override], key: null, icon: override === 'advent' ? '🎄' : '' };
        if (override && VERSE_ICONS[override]) return { file: SEASONAL_FILE, key: override, icon: VERSE_ICONS[override] };
        if (isChristmasSeason(date)) return { file: FILES.advent, key: null, icon: '🎄' };
        var d = date || new Date(), day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), y = d.getFullYear();
        var E = easter(y), key = null;
        var at = function (m, dd) { return day === Date.UTC(y, m - 1, dd); };
        if (at(8, 15)) key = 'nagyboldogasszony';
        else if (at(8, 20)) key = 'allamalapitas';
        else if (at(3, 15) || at(10, 23)) key = 'nemzeti';
        else if (at(11, 1) || at(11, 2)) key = 'mindenszentek';
        else if (day === adventStart(y) - 7 * DAY) key = 'krisztus-kiraly';          // Krisztus Király vasárnapja
        else if (day >= E - 46 * DAY && day <= E - DAY) key = 'nagyboj';             // hamvazószerdától nagyszombatig
        else if (day >= E && day < E + 49 * DAY) key = 'husvet';                     // húsvétvasárnaptól pünkösd előtti szombatig
        else if (day >= E + 49 * DAY && day <= E + 56 * DAY) key = 'punkosd';        // pünkösdtől a Szentháromság vasárnapjáig
        return key ? { file: SEASONAL_FILE, key: key, icon: VERSE_ICONS[key] } : { file: FILES.normal, key: null, icon: '' };
    }

    // ---------------------------------------------------------
    // Ünnepnaptár
    // ---------------------------------------------------------

    // Nyugati (gergely) húsvétvasárnap, a "Anonymous Gregorian" algoritmussal. -> UTC napszám
    function easter(y) {
        var a = y % 19, b = Math.floor(y / 100), c = y % 100;
        var d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
        var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
        var l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
        var month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
        return Date.UTC(y, month - 1, day);
    }

    // Ortodox húsvétvasárnap (Julián-naptár szerint, Meeus), gergely naptárra átszámolva (1900–2099 között +13 nap)
    function orthodoxEaster(y) {
        var a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
        var month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
        return Date.UTC(y, month - 1, day) + 13 * DAY;
    }

    // Megjelenítési előbeállítások (a színeket és a rajzok elérését a season.css adja az azonos nevű data-season értékhez).
    // fx: a gomb/köszöntő emojija (és a nem rajzolt témák hulló emojijai); motion: 'fall' | 'rise' | 'twinkle'; fx nélkül csak a színvilág változik.
    // scene: rajzolt díszlet (hulló elemek, díszsor a navigáció alatt, kártyaszegélyek, alsó sáv: public/season/<név>-*.svg),
    // emblem: sarokdísz (public/season/<név>-emblem.svg); a rajzokat a tools/build-holiday-art.py készíti.
    // winter: téli díszlet (igazi hópelyhek, hótakaró a képernyő alján, jégcsapok a kártyákon, fenyőfüzér, fenyőfák, adventi koszorú).
    var PRESETS = {
        ujev: { fx: ['🎆', '✨', '🥂', '🎊'], motion: 'twinkle', scene: true, emblem: true },
        vizkereszt: { fx: ['⭐', '✨', '🌟'], motion: 'fall', scene: true, emblem: true },
        karacsony: { fx: [], motion: 'fall', winter: true },
        mikulas: { fx: [], motion: 'fall', winter: true },
        advent: { fx: [], motion: 'fall', winter: true },
        farsang: { fx: ['🎭', '🎉', '🎊', '🎈'], motion: 'fall', scene: true, emblem: true },
        nagyboj: { fx: [], motion: null },
        nagypentek: { fx: [], motion: null, emblem: true },
        viragvasarnap: { fx: ['🌿', '🌱', '🍃'], motion: 'fall', scene: true, emblem: true },
        husvet: { fx: ['🥚', '🐣', '🌷', '🌸'], motion: 'fall', scene: true, emblem: true },
        felmenny: { fx: ['☁️', '🕊️', '☁️'], motion: 'rise', scene: true, emblem: true },
        punkosd: { fx: ['🔥', '🕊️', '✨'], motion: 'rise', scene: true, emblem: true },
        urnapja: { fx: ['🌸', '🌼', '🌺'], motion: 'fall', scene: true, emblem: true },
        nemzeti: { fx: ['🇭🇺', '🏵️'], motion: 'fall', scene: true, emblem: true },
        allamalapitas: { fx: ['🎆', '🇭🇺', '🎇'], motion: 'twinkle', scene: true, emblem: true },
        forradalom: { fx: [], motion: null, emblem: true },
        majalis: { fx: ['🌷', '🌼', '🍃'], motion: 'fall', scene: true, emblem: true },
        maria: { fx: ['🌹', '🤍', '🌾'], motion: 'fall', scene: true, emblem: true },
        reformacio: { fx: [], motion: null, emblem: true },
        emlekezes: { fx: [], motion: null, emblem: true },
        marton: { fx: ['🍂', '🏮', '🍇'], motion: 'fall', scene: true, emblem: true },
        pride: { fx: ['🌈', '🏳️‍🌈', '🏳️‍⚧️', '💖', '🩷', '💙'], motion: 'fall', scene: true, emblem: true }
    };

    var PRIO_DAY = 100, PRIO_PRIDE = 50, PRIO_PERIOD = 40, PRIO_LENT = 30;

    // Hányadik adventi gyertya ég az adott napon? 0: nincs advent (első adventi vasárnaptól december 24-ig 1–4)
    function adventWeekOfDay(day) {
        var y = new Date(day).getUTCFullYear(), a = adventStart(y);
        if (day < a || day > Date.UTC(y, 11, 24)) return 0;
        return Math.min(4, Math.floor((day - a) / (7 * DAY)) + 1);
    }
    function adventWeek(date) { return adventWeekOfDay(dayOf(date)); }

    // Az adott év ünnepnapjai és időszakai. start/end: UTC napszám, mindkettő beleértve.
    // kind: 'state' (állami ünnep/munkaszüneti nap), 'christian' (keresztény), 'both', 'pride'
    // solemn: csendes, emlékező nap (nincs mozgó dísz); quiet: csak színvilág, köszöntő nélkül
    function entries(y) {
        var E = easter(y), OE = orthodoxEaster(y), L = [];
        var D = function (m, day) { return Date.UTC(y, m - 1, day); };
        function add(id, name, preset, kind, a, b, o) {
            var e = { id: id, name: name, preset: preset, kind: kind, start: a, end: b == null ? a : b, prio: PRIO_DAY };
            if (o) for (var k in o) e[k] = o[k];
            L.push(e);
        }
        var adv = adventStart(y);
        add('ujev', 'Újév', 'ujev', 'state', D(1, 1), null, { greeting: 'Boldog új évet! 🎆' });
        add('karacsonyi-idoszak-jan', 'Karácsonyi időszak', 'karacsony', 'christian', D(1, 2), D(1, 5), { prio: PRIO_PERIOD, quiet: true });
        add('vizkereszt', 'Vízkereszt', 'vizkereszt', 'christian', D(1, 6), null, { greeting: 'Áldott Vízkeresztet! ⭐' });
        add('ortodox-karacsony', 'Ortodox karácsony', 'karacsony', 'christian', D(1, 7), null, { greeting: 'Áldott ortodox karácsonyt! 🎄' });
        add('farsang', 'Farsang', 'farsang', 'christian', E - 49 * DAY, E - 47 * DAY, { greeting: 'Jó farsangot! 🎭' });
        add('hamvazoszerda', 'Hamvazószerda', 'nagyboj', 'christian', E - 46 * DAY, null, { solemn: true, greeting: 'Hamvazószerda: a nagyböjt kezdete.' });
        add('nagyboj', 'Nagyböjt', 'nagyboj', 'christian', E - 45 * DAY, E - 4 * DAY, { prio: PRIO_LENT, quiet: true });
        add('viragvasarnap', 'Virágvasárnap', 'viragvasarnap', 'christian', E - 7 * DAY, null, { greeting: 'Áldott virágvasárnapot! 🌿' });
        add('nagycsutortok', 'Nagycsütörtök', 'nagypentek', 'christian', E - 3 * DAY, null, { solemn: true, greeting: 'Nagycsütörtök.' });
        add('nagypentek', 'Nagypéntek', 'nagypentek', 'both', E - 2 * DAY, null, { solemn: true, greeting: 'Nagypéntek: a csend és az emlékezés napja.' });
        add('nagyszombat', 'Nagyszombat', 'nagypentek', 'christian', E - 1 * DAY, null, { solemn: true, greeting: 'Nagyszombat: a várakozás napja.' });
        add('ortodox-nagypentek', 'Ortodox nagypéntek', 'nagypentek', 'christian', OE - 2 * DAY, OE - 1 * DAY, { solemn: true, greeting: 'Ortodox nagypéntek és nagyszombat.' });
        add('ortodox-husvet', 'Ortodox húsvét', 'husvet', 'christian', OE, OE + 1 * DAY, { greeting: 'Krisztus feltámadt! Boldog ortodox húsvétot! 🐣' });
        add('husvet-vasarnap', 'Húsvétvasárnap', 'husvet', 'both', E, null, { greeting: 'Boldog húsvétot! 🐣' });
        add('husvet-hetfo', 'Húsvéthétfő', 'husvet', 'both', E + 1 * DAY, null, { greeting: 'Boldog húsvétot! Jó locsolkodást! 🌷' });
        add('aldozocsutortok', 'Áldozócsütörtök', 'felmenny', 'christian', E + 39 * DAY, null, { greeting: 'Áldott áldozócsütörtököt! 🕊️' });
        add('punkosd-vasarnap', 'Pünkösdvasárnap', 'punkosd', 'christian', E + 49 * DAY, null, { greeting: 'Boldog pünkösdöt! 🔥' });
        add('punkosd-hetfo', 'Pünkösdhétfő', 'punkosd', 'both', E + 50 * DAY, null, { greeting: 'Boldog pünkösdöt! 🔥' });
        add('urnapja', 'Úrnapja', 'urnapja', 'christian', E + 60 * DAY, null, { greeting: 'Áldott Úrnapját! 🌸' });
        add('marcius-15', 'Nemzeti ünnep (1848)', 'nemzeti', 'state', D(3, 15), null, { greeting: 'Boldog március 15-ét! 🇭🇺' });
        add('majus-1', 'A munka ünnepe', 'majalis', 'state', D(5, 1), null, { greeting: 'Boldog május elsejét, a munka ünnepét! 🌷' });
        add('pride', 'Pride hónap', 'pride', 'pride', D(6, 1), D(6, 30), { prio: PRIO_PRIDE, greeting: 'Boldog Pride hónapot! 🏳️‍🌈' });
        add('nagyboldogasszony', 'Nagyboldogasszony', 'maria', 'christian', D(8, 15), null, { greeting: 'Áldott Nagyboldogasszony napját! 🌹' });
        add('allamalapitas', 'Államalapítás ünnepe (Szent István)', 'allamalapitas', 'both', D(8, 20), null, { greeting: 'Boldog Szent István-napot és államalapítás ünnepét! 🎆' });
        add('oktober-23', 'Nemzeti ünnep (1956)', 'forradalom', 'state', D(10, 23), null, { solemn: true, greeting: '1956. október 23.: emlékezés és szabadság. 🇭🇺' });
        add('reformacio', 'Reformáció emléknapja', 'reformacio', 'christian', D(10, 31), null, { solemn: true, greeting: 'A reformáció emléknapja.' });
        add('mindenszentek', 'Mindenszentek', 'emlekezes', 'both', D(11, 1), null, { solemn: true, greeting: 'Mindenszentek: emlékezés. 🕯️' });
        add('halottak-napja', 'Halottak napja', 'emlekezes', 'christian', D(11, 2), null, { solemn: true, greeting: 'Halottak napja: emlékezés. 🕯️' });
        add('marton-nap', 'Márton-nap', 'marton', 'christian', D(11, 11), null, { greeting: 'Boldog Márton-napot! 🏮' });
        add('advent', 'Advent', 'advent', 'christian', adv, D(12, 23), { prio: PRIO_PERIOD });
        add('mikulas', 'Mikulás', 'mikulas', 'christian', D(12, 5), D(12, 6), { greeting: 'Jön a Mikulás! 🎅' });
        add('luca-nap', 'Luca-nap', 'advent', 'christian', D(12, 13), null, { greeting: 'Boldog Luca-napot! 🕯️' });
        add('szenteste', 'Szenteste', 'karacsony', 'both', D(12, 24), null, { greeting: 'Áldott szentestét! 🎄' });
        add('karacsony', 'Karácsony', 'karacsony', 'both', D(12, 25), null, { greeting: 'Áldott karácsonyt! 🎄' });
        add('karacsony-masodnap', 'Karácsony másnapja', 'karacsony', 'both', D(12, 26), null, { greeting: 'Áldott karácsonyt! 🎄' });
        add('karacsonyi-idoszak-dec', 'Karácsonyi időszak', 'karacsony', 'christian', D(12, 27), D(12, 30), { prio: PRIO_PERIOD, quiet: true });
        add('szilveszter', 'Szilveszter', 'ujev', 'christian', D(12, 31), null, { greeting: 'Jó szilvesztert! 🥂' });
        return L;
    }

    function dayOf(date) {
        var d = date || new Date();
        return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    }

    // Az adott napra érvényes téma: a legmagasabb prioritású találat (azonos prioritásnál a rövidebb, majd a később felvett).
    // Visszatérés: { id, name, preset, kind, solemn, quiet, greeting, fx, motion, count } vagy null
    function seasonFor(date) {
        var day = dayOf(date), y = new Date(day).getUTCFullYear(), best = null;
        var L = entries(y);
        for (var i = 0; i < L.length; i++) {
            var e = L[i];
            if (day < e.start || day > e.end) continue;
            if (!best || e.prio > best.prio || (e.prio === best.prio && e.end - e.start <= best.end - best.start)) best = e;
        }
        return best ? describe(best, day) : null;
    }

    function describe(e, day) {
        var p = PRESETS[e.preset] || {};
        var out = {
            id: e.id, name: e.name, preset: e.preset, kind: e.kind, solemn: !!e.solemn, quiet: !!e.quiet,
            greeting: e.greeting || '', fx: e.fx || p.fx || [], motion: e.motion || p.motion || null, count: p.count || 14,
            winter: !!p.winter, scene: !!p.scene, emblem: !!p.emblem, wreath: adventWeekOfDay(day)
        };
        if (e.id === 'advent') {
            var week = Math.floor((day - e.start) / (7 * DAY)) + 1;
            out.greeting = 'Adventi időszak, ' + week + '. hét ' + new Array(Math.min(week, 4) + 1).join('🕯️');
        }
        if (out.solemn) { out.fx = []; out.scene = false; }       // csendes napon csak az álló sarokdísz marad
        return out;
    }

    // Előnézethez (?unnep=): ünnep azonosítója az adott évben, vagy előbeállítás neve
    function byId(id, date) {
        var day = dayOf(date), y = new Date(day).getUTCFullYear(), L = entries(y);
        for (var i = 0; i < L.length; i++) if (L[i].id === id) return describe(L[i], L[i].start);
        if (PRESETS[id]) return describe({ id: id, name: id, preset: id, kind: 'christian', greeting: '' }, day);
        return null;
    }

    var KIND_LABELS = { state: 'állami ünnep', christian: 'keresztény ünnep', both: 'állami és keresztény ünnep', pride: 'Pride hónap' };

    return {
        adventStart: adventStart, adventWeek: adventWeek, isChristmasSeason: isChristmasSeason, versesFile: versesFile, FILES: FILES,
        verseSet: verseSet, SEASONAL_FILE: SEASONAL_FILE, VERSE_KEYS: Object.keys(VERSE_ICONS),
        easter: easter, orthodoxEaster: orthodoxEaster, entries: entries, seasonFor: seasonFor, byId: byId,
        PRESETS: PRESETS, KIND_LABELS: KIND_LABELS
    };
});
