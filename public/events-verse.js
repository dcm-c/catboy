// Az events.html motiváló igéje (korábban beágyazott script: a tartalombiztonsági irányelv (CSP) miatt külön fájlban van)
document.addEventListener('DOMContentLoaded', function () {
    // A motiváló igék JSON-ja: az adventi–karácsonyi időszakban karácsonyi, az egyházi év főbb szakaszain (nagyböjt, húsvét,
    // pünkösd) és néhány ünnepen (Nagyboldogasszony, augusztus 20., nemzeti ünnepek, mindenszentek, Krisztus Király)
    // ünnepi igék jönnek (season.js verseSet). Kipróbálás: ?ige=advent | normal | husvet | nagyboj | punkosd | allamalapitas ...
    var override = null;
    try { override = new URLSearchParams(location.search).get('ige'); } catch (e) { /* nem baj */ }
    var set = window.MFSZSeason && MFSZSeason.verseSet
        ? MFSZSeason.verseSet(new Date(), override)
        : { file: 'data/verses.json', key: null, icon: '' };
    var file = set.file;
    var christmas = file.indexOf('advent') !== -1;
    if (set.icon) {
        var icon = document.querySelector('#bible-text').closest('.card').querySelector('.event-icon');
        if (icon) icon.textContent = set.icon;
    }

    fetch(file)
        .then(response => {
            if (!response.ok) {
                throw new Error('Nem sikerült betölteni az igéket: ' + file);
            }
            return response.json();
        })
        .then(data => {
            // Véletlenszerű ige kiválasztása
            // (az ünnepi fájl kulcsok szerint tartalmazza a készleteket)
            if (set.key) data = data[set.key];
            const randomIndex = Math.floor(Math.random() * data.length);
            const verse = data[randomIndex];

            // HTML elemek frissítése
            document.getElementById('bible-text').textContent = verse.text;
            document.getElementById('bible-ref').textContent = verse.ref;
        })
        .catch(error => {
            console.error('Hiba az ige betöltésekor:', error);
            // Fallback (ha a json még nincs feltöltve a szerverre)
            document.getElementById('bible-text').textContent = christmas
                ? '„Mert született néktek ma a Megtartó, ki az Úr Krisztus, a Dávid városában.”'
                : '„Mindenre van erőm a Krisztusban, a ki engem megerősít.”';
            document.getElementById('bible-ref').textContent = christmas ? 'Lukács 2:11' : 'Filippi 4:13';
        });
});
