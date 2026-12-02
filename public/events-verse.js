// Az events.html motiváló igéje (korábban beágyazott script: a tartalombiztonsági irányelv (CSP) miatt külön fájlban van)
document.addEventListener('DOMContentLoaded', function () {
    // A motiváló igék JSON-ja; az adventi–karácsonyi időszakban (első adventtól Vízkeresztig) karácsonyi igék
    // jönnek (season.js). Kipróbálás: ?ige=advent vagy ?ige=normal.
    var override = null;
    try { override = new URLSearchParams(location.search).get('ige'); } catch (e) { /* nem baj */ }
    var file = window.MFSZSeason ? MFSZSeason.versesFile(new Date(), override) : 'data/verses.json';
    var christmas = file.indexOf('advent') !== -1;
    if (christmas) {
        var icon = document.querySelector('#bible-text').closest('.card').querySelector('.event-icon');
        if (icon) icon.textContent = '🎄';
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
