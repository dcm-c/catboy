/*
 * Ünnepi időszakok: az események oldal igéje az adventi–karácsonyi időszakban (az első adventi vasárnaptól
 * Vízkeresztig, január 6-ig) karácsonyi igékre vált, utána magától visszaáll a rendesre.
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

    return { adventStart: adventStart, isChristmasSeason: isChristmasSeason, versesFile: versesFile, FILES: FILES };
});
