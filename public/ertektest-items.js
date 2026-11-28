// =========================================================
// ÉRTÉKTEST - az új (v3) kérdések
//   VALUE:   az értékrész új állításai (a régi 50 az ertektest-data.js-ben marad). tier: 1 = gyors, 2 = + részletes, 3 = + extra hosszú.
//            w = tengely-súlyok (a + irány: lásd AXES), h = az utált értékek skáláira gyakorolt hatás.
//   RANK:    rangsorolós feladatok (5 lehetőség, tengelyenként más): a helyezésből +2 … −2 válasz lesz.
//   HATED_B: az utált értékek tételei (szerep: D közvetlen, R fordított, X összehasonlító, S helyzetfüggő). 4 tétel értékenként.
//   PREJ_B:  az előítélet-barométer tételei (témánként 8: két irány × közvetlen / helyzetfüggő / fordított + két ellentétes hatású).
// A szöveg szándékosan mindkét irányból érkezik: fordított és ellentétes állítások is vannak, hogy ne lehessen „csak bólogatni”.
// =========================================================
(function (root) {
    'use strict';

    var VALUE = [
        // ---- Környezet (g): − növekedéspárti ... + természetóvó ----
        { id: 'g_auto', tier: 1, text: 'A belvárosba be kellene tiltani a benzines autókat, akkor is, ha ez kényelmetlen.', w: { g: 1 }, h: { kornyezet: 0.3 }, help: 'A tiszta levegő és a kényelem közti választás: a tiltás mellett vagy ellene vagy.', joke: 'A dugó legalább mindenkit egyformán bosszant.' },
        { id: 'g_novekedes', tier: 1, text: 'A gazdasági növekedés fontosabb annál, hogy minden erdő és mező érintetlen maradjon.', w: { g: -1 }, h: { kornyezet: -0.3 }, help: 'Munkahely és építkezés kontra természet: melyik nyer, ha ütközik.' },
        { id: 'g_fogyaszt', tier: 1, text: 'Kevesebbet kellene vásárolnunk: kevesebb ruhát, kevesebb műszaki cikket, kevesebb csomagolást.', w: { g: 1 }, help: 'A mértékletes fogyasztás szükségességéről kérdezünk, nem egy konkrét termékről.', joke: 'A szekrény alján úgyis ott lapul az az egy kabát.' },
        { id: 'g_tech', tier: 1, text: 'A technológia majd megoldja a klímaproblémát, nem kell hozzá lemondanunk semmiről.', w: { g: -1 }, help: 'Hiszel-e abban, hogy az újítások életmódváltás nélkül is elegendők.', joke: 'A jövő autója úgyis repül. Vagy legalább elektromos.' },
        { id: 'g_szelektiv', tier: 1, text: 'A szelektív hulladékgyűjtés legyen mindenkinek kötelező, mulasztás esetén bírsággal.', w: { g: 1 }, h: { kornyezet: 0.4 }, help: 'Kötelező szétválogatás: ráhagyás helyett szabály és bírság.', joke: 'A sárga kuka nem dekoráció.' },
        { id: 'g_hus', tier: 2, text: 'A klímavédelem érdekében akkor is korlátoznám vagy különadóztatnám a nagyipari hústermelést, ha ettől drágább lenne a vasárnapi rántott hús.', w: { g: 1 }, help: 'Hajlandó vagy-e az étkezési árak emelkedését is vállalni a környezeti terhelés csökkentéséért.', joke: 'A vasárnapi rántott hús szent, de a bolygónak nincs másik serpenyője.' },
        { id: 'g_klima', tier: 2, text: 'A klímaváltozás körüli pánikkeltés és túlszabályozás ma már nagyobb gazdasági kárt okoz, mint maga a felmelegedés.', w: { g: -1 }, help: 'Szerinted a klímapolitika túllőtt-e a célon a gazdasági károkhoz képest.' },
        { id: 'g_erdo', tier: 2, text: 'Az erdőt és a patakpartot akkor is meg kell védeni, ha ott lehetne építeni.', w: { g: 1 }, h: { kornyezet: 0.3 }, help: 'Építési érdek kontra természeti terület: kinek van elsőbbsége.' },
        { id: 'g_muanyag', tier: 2, text: 'Az eldobható műanyag poharakat és zacskókat be kellene tiltani.', w: { g: 1 }, h: { kornyezet: 0.3 }, help: 'Tiltás igen vagy nem. (A következő iker-kérdés az ellenkezőjét kérdezi.)' },
        { id: 'g_muanyag2', tier: 2, text: 'Az eldobható műanyag tilalma felesleges: a vásárló döntse el, mit használ.', w: { g: -1 }, help: 'Az előző kérdés ellentéte: a tilalom helyett az egyéni döntés.' },
        { id: 'g_repulo', tier: 3, text: 'A nyaralás és a repülés a szabadság része: nem a szén-dioxid dönti el, hová utazhatok.', w: { g: -1, l: -0.3 }, help: 'Utazási szabadság kontra klímaszempont.', joke: 'A bőrönd súlyát legalább mindenki ismeri.' },
        { id: 'g_arkep', tier: 3, text: 'A zöld termék csak akkor jó, ha nem kerül többe, mint a hagyományos.', w: { g: -1 }, help: 'Ár és fenntarthatóság: mennyit ér a „zöld” jelző a pénztárnál.' },
        { id: 'g_fizet', tier: 3, text: 'Szívesen fizetek többet a fenntarthatóbb, helyi termékért.', w: { g: 1 }, help: 'Hajlandóság arra, hogy a környezetbarát változat többe kerüljön.' },
        { id: 'g_foldek', tier: 3, text: 'A termőföldet szabadon át lehetne minősíteni építési telekké, ha van rá igény.', w: { g: -1, e: -0.3 }, h: { kornyezet: -0.3 }, help: 'Földhasználat: a mezőgazdasági terület védelme vagy az építési igény.' },
        { id: 'g_lombfuvo', tier: 3, text: 'A benzines kerti gépeket és a régi dízeleket szigorúan ki kellene szorítani a lakóövezetekből, még ha ez sokaknak drága csere is.', w: { g: 1 }, h: { zaj: 0.4 }, help: 'Környezeti és egészségügyi szigorítás kontra az átállás anyagi terhe.', joke: 'A szombat reggel hétkor indított lombfúvó külön genfi egyezményt érdemelne.' },

        // ---- Biztonság (m): − békepárti ... + erőpárti ----
        { id: 'm_hadsereg', tier: 1, text: 'Az országnak erős hadseregre van szüksége, még ha ez sokba kerül is.', w: { m: 1 }, help: 'Védelmi kiadások kontra más kiadások: mennyire tartod fontosnak az erőt.', joke: 'A hadsereg is csak annyira erős, amennyire a szakaszvezető jókedvű.' },
        { id: 'm_diplomacia', tier: 1, text: 'Még egy agresszív konfliktusban is a tárgyalásos kompromisszum a jobb út, akkor is, ha fájó engedményekkel jár.', w: { m: -1 }, help: 'A békés rendezést választod-e akkor is, ha komoly árat kell fizetni érte.' },
        { id: 'm_vedelem', tier: 1, text: 'Aki megtámad egy országot, azzal szemben a világnak erővel is fel kell lépnie.', w: { m: 1 }, help: 'Háborús helyzet: az erőteljes válaszról kérdezünk, nem egy konkrét országról.' },
        { id: 'm_fegyver', tier: 1, text: 'Háborús területre fegyvert szállítani inkább olaj a tűzre, mint segítség.', w: { m: -1 }, help: 'Fegyverszállítás konfliktusban: segítség vagy a konfliktus fokozása.' },
        { id: 'm_bekeero', tier: 1, text: 'A békét az tartja fenn, aki kész megvédeni magát.', w: { m: 1 }, help: 'Az elrettentés elve: a béke az erőn is múlik-e.', joke: 'A házőrző kutya is azért van, hogy ne kelljen harapnia.' },
        { id: 'm_semleges', tier: 2, text: 'Semleges államként jobban járna az ország, mint katonai szövetségben.', w: { m: -1, n: 0.2 }, help: 'Semlegesség kontra szövetség: melyik ad nagyobb biztonságot.' },
        { id: 'm_hadiipar', tier: 2, text: 'Egy erős hazai hadiipar a nemzeti önállóság egyik záloga.', w: { m: 1, n: 0.3 }, help: 'Fegyvergyártás és önállóság: kell-e saját hadiipar.' },
        { id: 'm_kiadas', tier: 2, text: 'A világ biztonságosabb lenne, ha minden ország kevesebbet költene fegyverekre.', w: { m: -1 }, help: 'Leszerelés: kevesebb fegyver kevesebb háborút jelent-e.' },
        { id: 'm_kemeny', tier: 2, text: 'A nemzetközi vitákban a határozott, kemény hang többet ér az udvarias tárgyalásnál.', w: { m: 1 }, help: 'Nemzetközi hangnem: erő vagy udvariasság.' },
        { id: 'm_diplomata', tier: 2, text: 'A jó diplomata hosszú távon többet ér egy hadosztálynál.', w: { m: -1 }, help: 'Diplomácia vagy fegyverek: melyik ér többet hosszú távon.', joke: 'A diplomata fegyvere a kávészünet.' },
        { id: 'm_haboru', tier: 3, text: 'Nincs olyan helyzet, amiért egy háborút igazolni lehet.', w: { m: -1 }, help: 'Elvi kérdés: megengedhető-e valaha a háború. (A következő iker-kérdés az ellenkezőjét kérdezi.)' },
        { id: 'm_haboru2', tier: 3, text: 'Vannak helyzetek, amikor a háború az egyetlen igazságos válasz.', w: { m: 1 }, help: 'Az előző kérdés ellentéte: van-e igazságos háború.' },
        { id: 'm_diszszemle', tier: 3, text: 'A katonai díszszemle és a haditechnikai bemutató jó ünnepi program.', w: { m: 1, t: 0.3 }, help: 'A katonai hagyományok és ünnepségek megítélése.', joke: 'A gyerekek legalább a tankokat szeretik.' },
        { id: 'm_polgari', tier: 3, text: 'A katonai szolgálat helyett inkább polgári szolgálatot (mentő, tűzoltó, szociális munka) kellene választhatóvá tenni.', w: { m: -1, l: -0.3 }, help: 'Katonai vagy polgári szolgálat: melyiknek van nagyobb értéke.' },
        { id: 'm_nato', tier: 3, text: 'Egy kis ország biztonságát nem a diplomáciai mosolyok, hanem a szövetséges katonai erő és az elrettentés garantálja.', w: { m: 1 }, help: 'A katonai elrettentés és erő szerepe a biztonságban a puszta diplomáciával szemben.' },

        // ---- Hatalom (d): − szakértői ... + népi ----
        { id: 'd_nepszavazas', tier: 1, text: 'A nagy országos kérdésekben mindig népszavazást kellene tartani.', w: { d: 1 }, help: 'Közvetlen demokrácia: a nagy kérdéseket a választók döntsék el.', joke: 'A „kérem, szavazzon” üzenet ritkán érkezik meg időben.' },
        { id: 'd_szakerto', tier: 1, text: 'A bonyolult kérdésekben a szakértők döntsenek, nem a szavazók.', w: { d: -1 }, help: 'Szakértelem kontra többségi akarat.' },
        { id: 'd_kisember', tier: 1, text: 'A „kisember” józan esze gyakran többet ér a szakértők tanulmányainál.', w: { d: 1 }, help: 'A mindennapi tapasztalat és a szakértelem összevetése.', joke: 'A sarki kocsmában mindent előre megmondtak.' },
        { id: 'd_techno', tier: 1, text: 'Egy képzett szakértői kormány jobban vezetné az országot, mint a választott politikusok.', w: { d: -1 }, help: 'Szakértői (technokrata) kormány: jobb-e, mint a választott politikusoké.' },
        { id: 'd_visszahiv', tier: 1, text: 'A képviselőket a választók a ciklus közben is visszahívhatnák.', w: { d: 1 }, help: 'Visszahívás: a választó közvetlen ellenőrzési joga a négy év alatt.' },
        { id: 'd_pilota', tier: 2, text: 'A kormányzás olyan, mint a repülés: a szakmai tudás nem szavazás kérdése.', w: { d: -1 }, help: 'Szakmai döntések és a demokrácia viszonya.', joke: 'A pilótafülkében senki nem kérdezi meg az utasokat, merre menjen a gép.' },
        { id: 'd_helyi', tier: 2, text: 'A helyi nagy beruházások előtt a lakókat szavazással kellene megkérdezni.', w: { d: 1 }, help: 'Helyi döntések: a lakók szavazata kötelező legyen-e.' },
        { id: 'd_nepakarat', tier: 2, text: 'A népakarat felülírhatja a szakmai szempontokat is.', w: { d: 1 }, help: 'Ha a szakértők és a többség ütközik, ki dönt. (A következő iker-kérdés az ellenkezőjét kérdezi.)' },
        { id: 'd_nepakarat2', tier: 2, text: 'A szakmai szempontok akkor is előbbre valók, ha a közvélemény mást szeretne.', w: { d: -1 }, help: 'Az előző kérdés ellentéte: a szakmai szempont erősebb a közvéleménynél.' },
        { id: 'd_tapasztalat', tier: 2, text: 'Az egyszerű emberek tapasztalata fontosabb az elméleti modelleknél.', w: { d: 1 }, help: 'Tapasztalat kontra elmélet a közéleti döntésekben.' },
        { id: 'd_tudas', tier: 3, text: 'A közéleti és gazdasági alapismeretek oktatása nélkül a szavazás fele annyit sem ér.', w: { d: -1 }, help: 'Tájékozottság és szavazás: mennyit számít az előzetes tudás.' },
        { id: 'd_kozvetlen', tier: 3, text: 'A fontos törvények tervezetét az interneten a polgárok is megszavazhatnák.', w: { d: 1 }, help: 'Online közvetlen szavazás a törvényekről.' },
        { id: 'd_bizottsag', tier: 3, text: 'Egy szakértői testület (például a jegybank) függetlensége fontosabb, mint hogy a politikusok beleszóljanak.', w: { d: -1 }, help: 'Független intézmények: a szakmai függetlenség védelme.' },
        { id: 'd_valaszto', tier: 3, text: 'A politikusoknak a választóik akaratát kell követniük, akkor is, ha ők jobban tudnák.', w: { d: 1 }, help: 'A képviselő feladata: követni a választókat vagy a saját ítélete szerint dönteni.' },
        { id: 'd_komm', tier: 3, text: 'Egy hosszú egyeztetés a szakértőkkel jobb törvényt ad, mint egy gyors népszavazás.', w: { d: -1 }, help: 'Gyorsaság és alaposság: egyeztetés kontra szavazás.', joke: 'A „még egyeztetünk” szó a hosszú távú tervezés alapja.' },

        // ---- Kötelék (k): − egyéni út ... + közösségi, családi kötelék ----
        { id: 'k_csalad', tier: 1, text: 'A család mindig előbb való, mint a karrier.', w: { k: 1, t: 0.3 }, help: 'Család és munka ütközése: melyik nyer.' },
        { id: 'k_ut', tier: 1, text: 'Mindenkinek a saját útját kell járnia: a család és a barátok támogassanak, de ne irányítsanak.', w: { k: -1 }, help: 'Önálló életút kontra családi elvárások.' },
        { id: 'k_szulok', tier: 1, text: 'A felnőtt gyerek dolga, hogy gondoskodjon az idős szüleiről.', w: { k: 1 }, help: 'Generációk közti kötelesség: az idős szülők ellátása.' },
        { id: 'k_koltozes', tier: 1, text: 'Jobb korán önállósodni: minél előbb ki kell költözni a szülőktől.', w: { k: -1 }, help: 'Korai önállóság kontra a családi fészek közelsége.' },
        { id: 'k_szomszed', tier: 1, text: 'A szomszédokkal jóban kell lenni: a közösség a legjobb védőháló.', w: { k: 1 }, h: { zaj: 0.2 }, help: 'A szomszédi közösség szerepe a mindennapokban.', joke: 'A sütemény a szomszédi diplomácia alapeszköze.' },
        { id: 'k_ismeretlen', tier: 2, text: 'A szomszédaimat alig ismerem, és ez így van jól.', w: { k: -1 }, help: 'A szomszédokkal való kapcsolat mértéke: távolság vagy közelség.' },
        { id: 'k_unnep', tier: 2, text: 'Az ünnepeket (karácsony, húsvét) a nagycsaláddal együtt kell tölteni.', w: { k: 1, t: 0.3 }, help: 'Családi ünnepek: kötelező közös program vagy szabad döntés.' },
        { id: 'k_gyerek', tier: 2, text: 'Szabad dönteni arról, hogy valaki nem szeretne családot vagy gyereket.', w: { k: -1, t: -0.3 }, help: 'Egyéni életút: a családalapítás szabad választás.' },
        { id: 'k_szulofalu', tier: 2, text: 'Hűnek kell maradni a szülőfaluhoz, a szülővároshoz.', w: { k: 1, n: 0.3 }, help: 'A szülőföldhöz való kötődés: erkölcsi kötelesség-e.' },
        { id: 'k_boldog', tier: 2, text: 'Ha a saját önmegvalósításom és a családi elvárások ütköznek, lelkiismeret-furdalás nélkül a saját utamat választom.', w: { k: -1 }, help: 'Egyéni szabadság kontra családi kötelességtudat éles helyzetben.' },
        { id: 'k_aldozat', tier: 3, text: 'A közösségért hozott áldozat többet ér az egyéni sikernél.', w: { k: 1 }, help: 'Áldozat és siker: melyik az értékesebb. (A következő iker-kérdés az ellenkezőjét kérdezi.)' },
        { id: 'k_siker', tier: 3, text: 'Az egyéni siker többet ér annál, amit a közösségért feladhatnék.', w: { k: -1 }, help: 'Az előző kérdés ellentéte: az egyéni siker fontosabb-e az áldozatnál.' },
        { id: 'k_segit', tier: 3, text: 'A családom vagy a helyi közösségem érdekében akkor is félretenném a saját terveimet, ha ez nekem komoly lemondással jár.', w: { k: 1, e: 0.2 }, help: 'Mennyire helyezed a közösségi kötelességet a saját kényelmed és céljaid elé.' },
        { id: 'k_vasarnap', tier: 3, text: 'A vasárnapi ebéd a család kötelező közös programja.', w: { k: 1, t: 0.4 }, help: 'A közös családi étkezés hagyománya: kötelező vagy választható.', joke: 'A rántott hús nem hiányozhat, és a hozzászólás sem.' },
        { id: 'k_csapat', tier: 3, text: 'A munkahelyi csapatépítő inkább kötelező szenvedés, mint közösségi élmény.', w: { k: -1 }, help: 'Kötelező közös programok: élmény vagy teher.', joke: 'A közös kötéllabirintus mindig a legfurcsább főnököt hozza ki az emberből.' },

        // ---- Világlátás (s): − tudomány, mérhető ... + megérzés, hit, ösztön ----
        { id: 's_bizonyitek', tier: 1, text: 'Csak azt hiszem el, amit tudományos bizonyíték támaszt alá.', w: { s: -1 }, help: 'A hit és a bizonyíték viszonya: mennyire fogadsz el valamit bizonyíték nélkül.' },
        { id: 's_megerzes', tier: 1, text: 'A megérzéseimre többször hallgatok, mint a statisztikákra.', w: { s: 1 }, help: 'Megérzés kontra adat a mindennapi döntésekben.' },
        { id: 's_horoszkop', tier: 1, text: 'A horoszkóp szórakoztató, de nincs benne semmi igazság.', w: { s: -1 }, help: 'A horoszkóp megítélése: tréfa vagy valódi útmutatás.', joke: 'A Rák szerint ma jó napom lesz. Egyelőre egyik napom sem volt rák.' },
        { id: 's_nagyi', tier: 1, text: 'A népi csodaszerekben, gyógyító kristályokban vagy kézrátételben sokszor több erő van, mint amit a modern orvostudomány elismer.', w: { s: 1, t: 0.3 }, help: 'Mennyire hiszel a tudományosan nem igazolt, hagyományos vagy spirituális gyógymódokban.', joke: 'A merkúr retrográdja közben az ametiszt legalább jól mutat a polcon.' },
        { id: 's_adat', tier: 1, text: 'Egy vitát az dönt el, akinek jobb adatai vannak.', w: { s: -1 }, help: 'Vitában mi dönt: adat vagy meggyőződés.' },
        { id: 's_jel', tier: 2, text: 'Van olyan, amit nem lehet megmagyarázni, és nem is kell.', w: { s: 1 }, help: 'Az észszerűen megmagyarázhatatlan dolgokhoz való viszony.' },
        { id: 's_babona', tier: 2, text: 'A babonáknak nincs valós alapja: a péntek 13. is csak egy nap.', w: { s: -1 }, help: 'Babonák megítélése: hiszel-e bennük.' },
        { id: 's_szerencse', tier: 2, text: 'A szerencsehozó tárgyaknak (patkó, lóhere, szerencsepénz) tényleg van hatásuk.', w: { s: 1 }, help: 'Szerencsehozó tárgyakba vetett hit.' },
        { id: 's_konszenzus', tier: 2, text: 'A tudományos konszenzus meggyőzőbb, mint a saját tapasztalatom.', w: { s: -1 }, help: 'Ha a tudomány és a saját tapasztalat ütközik, melyiket hiszed.' },
        { id: 's_elso', tier: 2, text: 'Emberekről és helyzetekről az első zsigeri megérzésem általában pontosabb, mint a hideg adatok vagy a háttérelemzés.', w: { s: 1 }, help: 'Mennyire bízol az ösztönös megérzésben az elemzéssel szemben.' },
        { id: 's_dont_esz', tier: 3, text: 'Fontos döntéseket mindig az észérvek, nem az érzéseim alapján hozok.', w: { s: -1 }, help: 'Döntéshozatal: ész vagy érzés. (A következő iker-kérdés az ellenkezőjét kérdezi.)' },
        { id: 's_dont_erzes', tier: 3, text: 'A legfontosabb döntéseket végül mindig a megérzésem dönti el.', w: { s: 1 }, help: 'Az előző kérdés ellentéte: a megérzés a végső döntőbíró.' },
        { id: 's_sors', tier: 3, text: 'A sors vagy valamilyen „jel” szerepet játszik az életemben.', w: { s: 1 }, help: 'Sors, jelek és véletlenek: a hit mértéke.' },
        { id: 's_term', tier: 3, text: 'Az iskolában a hagyomány- és hitalapú magyarázatok helyett sokkal nagyobb hangsúlyt kellene adni a kritikai, természettudományos gondolkodásnak.', w: { s: -1, t: -0.3 }, help: 'Az oktatás súlypontja: bizonyítékalapú gondolkodás kontra hagyományos világnézet.' },
        { id: 's_nephagyo', tier: 3, text: 'A néphagyományok (népmesék, szokások, népi mondák) megőrzése fontosabb, mint hogy igaz-e bennük bármi.', w: { s: 1, t: 0.4 }, help: 'Hagyomány kontra igazságtartalom.' },

        // ---- Új tételek a régi tengelyekhez ----
        // Gazdaság (e), csak extra
        { id: 'e_min', tier: 3, text: 'A minimálbérnek lehetővé kellene tennie, hogy egy ember egy fizetésből is megéljen.', w: { e: 1 }, help: 'Minimálbér: elég-e a megélhetéshez, vagy a piac döntsön.' },
        { id: 'e_egyenado', tier: 3, text: 'Mindenki ugyanannyi százalékot fizessen adóba, a gazdagok se többet.', w: { e: -1 }, help: 'Adórendszer: egykulcsos adó kontra progresszív.' },
        { id: 'e_szakszerv', tier: 3, text: 'Az erős szakszervezetek jót tesznek a munkavállalóknak, és az országnak is.', w: { e: 1 }, help: 'A szakszervezetek szerepe a munkavilágban.' },
        { id: 'e_verseny', tier: 3, text: 'A verseny mindig jobb, mint az állami szabályozás: a piac előbb-utóbb rendet tesz.', w: { e: -1 }, help: 'Szabad verseny vagy szabályozás: ki hoz jobb eredményt.' },
        { id: 'e_alapjov', tier: 3, text: 'Az államnak az alapvető szükségletekre (étel, lakás, ellátás) mindenkinek garanciát kell adnia.', w: { e: 1, c: -0.2 }, help: 'Az állam alapvető felelőssége a megélhetésért.' },
        // Társadalom (l), csak extra
        { id: 'l_szabadido', tier: 3, text: 'Az állam nem dönthet arról, hogy egy felnőtt hogyan tölti a szabadidejét, amíg másnak nem árt.', w: { l: -1 }, help: 'Személyes szabadság: meddig szólhat bele az állam a magánéletbe.' },
        { id: 'l_titok', tier: 3, text: 'A levelezésemet és a telefonom tartalmát az állam csak bírói engedéllyel nézhesse meg, kivétel nélkül.', w: { l: -1, c: 0.2 }, help: 'Magánélet kontra biztonság: a megfigyelés korlátai.' },
        // Haza (n)
        { id: 'n_vilag', tier: 2, text: 'A nagy problémákat (járvány, klíma, migráció) csak nemzetek feletti összefogással lehet megoldani.', w: { n: -1 }, help: 'Nemzetközi összefogás kontra nemzeti megoldások.' },
        { id: 'n_kulfold', tier: 2, text: 'Minden fiatalnak érdemes lenne egy-két évet külföldön tanulnia vagy dolgoznia.', w: { n: -1 }, help: 'A külföldi tapasztalat értéke.', joke: 'A hazai kenyér hiányát hamar megérzi az ember.' },
        { id: 'n_nyitott', tier: 3, text: 'Egy ország akkor erős, ha nyitott a külföldi ötletekre és a külföldi tőkére.', w: { n: -1, e: -0.2 }, help: 'Nyitottság kontra önellátás.' },
        { id: 'n_hatarok', tier: 3, text: 'A határok a modern világban egyre kevésbé számítanak.', w: { n: -1 }, help: 'Határok szerepe: elavulóban van-e a gondolat.' },
        { id: 'n_nyelv3', tier: 3, text: 'Nem baj, ha a mindennapi nyelvünkbe angol szavak kerülnek: a nyelv változik.', w: { n: -1, t: -0.3 }, help: 'Nyelvi változás: természetes vagy óvandó.' },
        // Értékek (t)
        { id: 't_tradicio', tier: 2, text: 'A régi szokások (disznóvágás, bál, falunap) megőrzése a közösség alapja.', w: { t: 1, k: 0.3 }, help: 'A hagyományos közösségi szokások szerepe.', joke: 'A falunapi sorsolás nyereménye mindig ugyanaz a szalmakalap.' },
        { id: 't_uj', tier: 2, text: 'A 21. században a régi szabályok sokszor akadályt jelentenek, nem értéket.', w: { t: -1 }, help: 'A régi szabályok és szokások megítélése a mai világban.' },
        { id: 't_neptanc', tier: 3, text: 'Az iskolákban kötelező lenne a néptánc és a hagyományőrzés.', w: { t: 1, n: 0.3 }, help: 'Hagyományőrzés az oktatásban.' },
        { id: 't_tisztelet', tier: 3, text: 'A fiataloknak jobban kellene tisztelniük az idősebbeket.', w: { t: 1 }, help: 'Tisztelet és generációk: elvárható-e az idősek előtti tisztelet.' },
        { id: 't_kiserlet', tier: 3, text: 'Teljesen rendben van, ha valaki felnőttként szakít a klasszikus élettervvel (házasság, saját ház, két gyerek), és szokatlan életformát választ.', w: { t: -1 }, help: 'Új, nem hagyományos életutak és családformák elfogadása.' },
        { id: 't_divat', tier: 3, text: 'A ruházat, a frizura és az életmód mindenkinek magánügye, akármilyen szokatlan.', w: { t: -1, l: -0.3 }, help: 'Egyéni stílus és a társadalmi elvárások viszonya.' },
        { id: 't_kozerkolcs', tier: 3, text: 'A közerkölcs védelme a társadalom feladata is, nem csak a magánügyé.', w: { t: 1, l: 0.3 }, help: 'Erkölcs és közösség: a társadalom szerepe.' },
        // Bizalom (c)
        { id: 'c_ceg', tier: 2, text: 'A nagy cégek és a nagy pártok a háttérben végül úgyis összejátszanak.', w: { c: 1 }, help: 'Bizalom a hatalmi szereplők közti verseny valódiságában.' },
        { id: 'c_ig', tier: 3, text: 'Aki sokat ígér, az keveset tart be.', w: { c: 1 }, help: 'Ígéretek és teljesítés: a szavak hitele.', joke: 'A kampányplakáton minden mosolyogva ígér.' },
        { id: 'c_titok', tier: 3, text: 'A fontos ügyekről a nyilvánosság ritkán tud meg valódi tényeket.', w: { c: 1 }, help: 'Átláthatóság: mennyit tudhat meg a közönség.' },
        { id: 'c_jo', tier: 3, text: 'Egy vadidegennel szemben alapból megelőlegezem a bizalmat, egészen addig, amíg az ellenkezőjét nem bizonyítja.', w: { c: -1 }, help: 'Alapvető bizalom kontra óvatos gyanakvás ismeretlen emberekkel szemben.' },
        { id: 'c_penztarca', tier: 3, text: 'Ha elhagyom a pénztárcámat, nagy eséllyel visszakapom.', w: { c: -1 }, help: 'Mennyire bízol idegenek tisztességében.', joke: 'A benne lévő bonuszkártyákat úgyis csak én becsülöm.' },
        { id: 'c_segit', tier: 3, text: 'Ha bajba kerülnék az utcán, valaki biztosan segítene.', w: { c: -1 }, help: 'Bizalom a segítőkészségben.' }
    ];

    // Az utált értékek (B rész). Szerep: D közvetlen, R fordított, X összehasonlító (két érték között), S helyzetfüggő.
    // Az X tételek az utált értékek körében haladnak (a HATED_PAIRS sorrendjében): az első érték +0,5-öt, a második −0,5-öt kap.
    var HATED_B = [
        // Rongálás
        { id: 'z_ron1', role: 'D', tier: 1, text: 'Felmegy bennem a pumpa, amikor összefirkált buszmegállót, letört padot vagy szétvert közteret látok.', h: { rongalas: 1 }, joke: 'A fekete alkoholos filc nem street art, hanem vandalizmus kezdőszett.' },
        { id: 'z_ron_r', role: 'R', tier: 1, text: 'A falfirka sokszor inkább színt visz a városba, mint kárt okoz.', h: { rongalas: -1 }, joke: 'Néha a szürke fal is hálás a figyelemért.' },
        { id: 'z_ron_s', role: 'S', tier: 2, text: 'A rongálás akkor is zavar, ha az elkövető dühös vagy fiatal: a kárt ettől még másnak kell kifizetnie.', h: { rongalas: 1 } },
        // Környezetszennyezés
        { id: 'z_kor1', role: 'D', tier: 1, text: 'Képtelen vagyok elnézni, ha valaki az erdőben, a parkban vagy az autó ablakából szórja el a szemetét.', h: { kornyezet: 1 }, joke: 'Az erdei csokipapír nem komposztálódik el attól, hogy senki nem látta.' },
        { id: 'z_kor_r', role: 'R', tier: 1, text: 'Egy elhajított csikk vagy papír nem akkora tragédia, nem érdemes belőle ügyet csinálni.', h: { kornyezet: -1 }, joke: 'A szemétgyűjtő kutya úgyis megoldja.' },
        { id: 'z_kor_s', role: 'S', tier: 2, text: 'A szemetelés akkor is zavar, ha a kuka tele van: a bokor ettől még nem hulladékgyűjtő.', h: { kornyezet: 1 } },
        // Figyelmetlenség
        { id: 'z_fig1', role: 'D', tier: 1, text: 'Mérhetetlenül zavar, ha komolyan beszélek valakihez, ő meg közben fél szemmel a telefonját görgeti.', h: { figyelem: 1 }, joke: 'A „persze, hallgatlak, mondjad” közben küldött három emoji már árulás.' },
        { id: 'z_fig_r', role: 'R', tier: 1, text: 'Nem zavar, ha a társaságban mindenki a telefonját nyomkodja: ez már a mai világ.', h: { figyelem: -1 }, joke: 'A legjobb beszélgetések gyakran a Wi-Fi-jelszó körül indulnak.' },
        { id: 'z_fig_s', role: 'S', tier: 2, text: 'Akkor is zavar a telefonozás, ha valaki „csak egy percre” néz rá, miközben fontosat mondok neki.', h: { figyelem: 1 } },
        // Trágárság
        { id: 'z_tra2', role: 'D', tier: 1, text: 'Kellemetlenül érzem magam, ha egy beszélgetés vagy vita érvek helyett trágárkodásba és mocskolódásba fordul.', h: { tragar: 1 }, joke: 'Ha minden második szó kötőszóként káromkodás, a mondanivaló már régen kiszállt.' },
        { id: 'z_tra_r', role: 'R', tier: 1, text: 'A jó káromkodás néha őszintébb és kifejezőbb, mint a kimért udvariasság.', h: { tragar: -1 }, joke: 'Egy jól időzített káromkodás a szókincs rendkívüli esete.' },
        { id: 'z_tra_s', role: 'S', tier: 2, text: 'A trágárság akkor is zavar, ha „csak vicc”, és mindenki más nevet rajta.', h: { tragar: 1 } },
        // Szexizmus
        { id: 'z_szx1', role: 'D', tier: 1, text: 'Kiakaszt, amikor valakit pusztán a neme miatt néznek le, skatulyáznak be vagy vesznek kevésbé komolyan.', h: { szexizmus: 1 }, joke: 'A „hagyjad, ez férfi/női dolog” mondat többnyire ott hangzik el, ahol lustaság van.' },
        { id: 'z_szx_r', role: 'R', tier: 1, text: 'Egy kis nemi alapú tréfa ártalmatlan, nem kell belőle ügyet csinálni.', h: { szexizmus: -1 } },
        { id: 'z_szx_s', role: 'S', tier: 2, text: 'Az is zavar, ha a vitát azzal zárják le, hogy „a férfiak (vagy a nők) úgyis ilyenek”, mintha mindenki egyformán gondolkodna.', h: { szexizmus: 1 } },
        // Szabálytalan zűrzavar
        { id: 'z_ana1', role: 'D', tier: 1, text: 'Kifejezetten felbosszant, ha valaki a közös szabályokat (piros lámpa, házirend, KRESZ) csak udvarias javaslatnak veszi.', h: { anarchia: 1 }, joke: 'A vészvillogó nem teszi parkolóhellyé a biciklisávot.' },
        { id: 'z_ana_r', role: 'R', tier: 1, text: 'Néha a szabályszegés a jobb döntés: nem minden szabály ésszerű.', h: { anarchia: -1 }, joke: 'A tilosban parkolás legalább közösségi élmény: mindenki ott áll.' },
        { id: 'z_ana_s', role: 'S', tier: 2, text: 'A „szabad ország” érve nem mentség arra, hogy valaki mások nyugalmát vagy biztonságát felborítsa.', h: { anarchia: 1 } },
        // Lopás és csalás
        { id: 'z_tol1', role: 'D', tier: 1, text: 'Nálam vörös vonal, ha valaki más pénzét, munkáját vagy akár csak a közös hűtőből az ebédjét nyúlja le.', h: { tolvaj: 1 }, joke: 'A munkahelyi hűtőből eltűnt joghurt miatt már buktak meg barátságok.' },
        { id: 'z_tol_r', role: 'R', tier: 1, text: 'A „mindenki csal egy kicsit” miatt a kisebb csalást nem érdemes komolyan venni.', h: { tolvaj: -1 } },
        { id: 'z_tol_s', role: 'S', tier: 2, text: 'A kisebb lopás vagy csalás akkor is zavar, ha a kár kicsi, és az elkövető „csak kipróbálta”.', h: { tolvaj: 1 } },
        // Hangoskodás
        { id: 'z_zaj1', role: 'D', tier: 1, text: 'Az őrületbe kerget, ha este vagy hétvégén hajnalban a szomszéd ütvefúróval, bömbölő zenével vagy ordibálással teszi tönkre a pihenést.', h: { zaj: 1 }, joke: 'Minden panelházban él egy szomszéd, aki öt éve ugyanazt az egy polcot fúrja fel.' },
        { id: 'z_zaj_r', role: 'R', tier: 1, text: 'A zaj az élet része: aki városban lakik, számítson rá, és ne panaszkodjon.', h: { zaj: -1 } },
        { id: 'z_zaj_s', role: 'S', tier: 2, text: 'Az éjszakai hangoskodás akkor is zavar, ha ünnep van: a szomszéd ettől még aludni szeretne.', h: { zaj: 1 } },
        // Pletyka és hátbatámadás
        { id: 'z_ple1', role: 'D', tier: 1, text: 'Undorodom attól, ha valaki a szemembe mosolyog, a hátam mögött meg kibeszél és pletykát gyárt rólam.', h: { pletyka: 1 }, joke: 'A „ne mondd el senkinek, de...” mondat garantáltan gyorsabb a 5G-nél.' },
        { id: 'z_ple_r', role: 'R', tier: 1, text: 'A pletyka a közösség velejárója, és legtöbbször ártalmatlan.', h: { pletyka: -1 }, joke: 'A lépcsőházi hírügynökség néha gyorsabb, mint a hírek.' },
        { id: 'z_ple_s', role: 'S', tier: 2, text: 'A pletykát akkor is rossz néven veszem, ha „csak jó szándékból” mondják tovább.', h: { pletyka: 1 } },
        // Lógás és potyázás
        { id: 'z_pot1', role: 'D', tier: 1, text: 'Vérnyomásnövelő, amikor közös munkában valaki végiglógja az egészet, a végén meg büszkén bezsebeli a sikert.', h: { potyazo: 1 }, joke: 'A csoportmunkában mindig van egy ember, akinek a hozzájárulása a betűtípus átállítása.' },
        { id: 'z_pot_r', role: 'R', tier: 1, text: 'Nem baj, ha valaki néha lazít, míg a többiek dolgoznak: a közösség ezt elbírja.', h: { potyazo: -1 } },
        { id: 'z_pot_s', role: 'S', tier: 2, text: 'A lógás akkor is zavar, ha az illető kedves ember: a munkát ettől még más végzi el.', h: { potyazo: 1 } },
        // X: összehasonlítások a körben (az első érték +0,5, a második −0,5)
        { id: 'x_ron_kor', role: 'X', tier: 1, text: 'Egy lerombolt pad rosszabb, mint egy szemétdombbá vált patakpart.', h: { rongalas: 0.5, kornyezet: -0.5 } },
        { id: 'x_kor_fig', role: 'X', tier: 1, text: 'Az erdőben hagyott szemét jobban zavar, mint ha valaki a telefonját nézi, miközben hozzá beszélek.', h: { kornyezet: 0.5, figyelem: -0.5 } },
        { id: 'x_fig_tra', role: 'X', tier: 1, text: 'A telefonozás beszélgetés közben rosszabb, mint a csúnya beszéd.', h: { figyelem: 0.5, tragar: -0.5 } },
        { id: 'x_tra_szx', role: 'X', tier: 1, text: 'A durva káromkodás jobban zavar, mint egy sértő megjegyzés a nemről.', h: { tragar: 0.5, szexizmus: -0.5 } },
        { id: 'x_szx_ana', role: 'X', tier: 1, text: 'A nemi alapú lenézés rosszabb, mint a szabályok semmibevétele.', h: { szexizmus: 0.5, anarchia: -0.5 } },
        { id: 'x_ana_ple', role: 'X', tier: 1, text: 'A szabályok semmibevétele rosszabb, mint a háttérben terjesztett pletyka.', h: { anarchia: 0.5, pletyka: -0.5 } },
        { id: 'x_ple_pot', role: 'X', tier: 1, text: 'A hátam mögötti pletyka jobban zavar, mint ha valaki kihasznál a munkában.', h: { pletyka: 0.5, potyazo: -0.5 } },
        { id: 'x_pot_zaj', role: 'X', tier: 1, text: 'A lógás és a potyázás rosszabb, mint a szomszéd éjszakai zaja.', h: { potyazo: 0.5, zaj: -0.5 } },
        { id: 'x_zaj_tol', role: 'X', tier: 1, text: 'Az éjszakai hangoskodás jobban zavar, mint egy eltűnt joghurt a közös hűtőből.', h: { zaj: 0.5, tolvaj: -0.5 }, joke: 'A joghurt legalább nem dübörög.' },
        { id: 'x_tol_ron', role: 'X', tier: 1, text: 'A lopás rosszabb, mint a rongálás: legalább ott nem visznek el semmit.', h: { tolvaj: 0.5, rongalas: -0.5 } },
        // ---- v4: további irritáló dolgok ----
        // Késés és megbízhatatlanság
        { id: 'z_kes1', role: 'D', tier: 1, text: 'Instant idegbaj, amikor valaki krónikusan elkésik, és közben negyedórája azt hazudja, hogy „már a sarkon vagyok”.', h: { keses: 1 }, joke: 'A „már úton vagyok” általában a fürdőszoba és a cipősszekrény közti utat jelenti.' },
        { id: 'z_kes_r', role: 'R', tier: 1, text: 'A késés nem nagy ügy: a megbeszélt időpont inkább irányadó, mint kötelező.', h: { keses: -1 }, joke: 'A „negyed óra csúszás” nálunk akadémiai negyed.' },
        { id: 'z_kes_s', role: 'S', tier: 2, text: 'A késés akkor is zavar, ha az illető kedves és elnézést kér: az én időm ettől még elment.', h: { keses: 1 } },
        // Sorbaállás és előzés
        { id: 'z_sor1', role: 'D', tier: 1, text: 'Ki nem állhatom, amikor valaki a sorban vagy a dugóban pofátlanul kikerüli a többieket, és bevág előre.', h: { sorban: 1 }, joke: 'A pénztárnál elhangzó „csak egy gyors kérdésem lenne” ritkán rövidebb egy évadnál.' },
        { id: 'z_sor_r', role: 'R', tier: 1, text: 'Ha valakinek tényleg sietnie kell, nem baj, ha egy kicsit előrébb megy a sorban.', h: { sorban: -1 } },
        { id: 'z_sor_s', role: 'S', tier: 2, text: 'A sorban tolakodás akkor is zavar, ha az illető udvariasan kér: a többiek is dolgozni mennének.', h: { sorban: 1 } },
        // Fölényeskedés és közbevágás
        { id: 'z_oko1', role: 'D', tier: 1, text: 'Felforr az agyvizem, ha valaki rendszeresen a szavamba vág, és fölényesen elmagyarázza, miért tud mindent jobban.', h: { okos: 1 }, joke: 'A „hát ez egyértelmű, figyelj, elmagyarázom” a beszélgetések természetes gyilkosa.' },
        { id: 'z_oko_r', role: 'R', tier: 1, text: 'A közbevágás a lelkes beszélgetés jele: aki szenvedélyesen vitázik, az nem udvariatlan.', h: { okos: -1 } },
        { id: 'z_oko_s', role: 'S', tier: 2, text: 'A közbevágás akkor is zavar, ha az illetőnek igaza van: a mondatomat ettől még be akarom fejezni.', h: { okos: 1 } },
        // Üres ígéret
        { id: 'z_ige1', role: 'D', tier: 1, text: 'Nagyon nehéz megbocsátanom, ha valaki lazán megígér valamit, aztán szó nélkül felszívódik vagy elfelejti.', h: { igeret: 1 }, joke: 'A „majd mindenképp összefutunk jövő héten” a magyar naptár legnagyobb fikciója.' },
        { id: 'z_ige_r', role: 'R', tier: 1, text: 'Egy elfelejtett kisebb ígéret nem számít: mindenkivel előfordul, nem érdemes számon kérni.', h: { igeret: -1 } },
        { id: 'z_ige_s', role: 'S', tier: 2, text: 'Az üres ígéret akkor is zavar, ha az illető jó szándékú volt: a megbízhatóság nem hangulat kérdése.', h: { igeret: 1 } },
        // Gazdátlan kutyapiszok
        { id: 'z_kut1', role: 'D', tier: 1, text: 'Felháborít, amikor a kutyás úgy sétál tovább a járdán hagyott kupac mellől, mintha semmi köze nem lenne hozzá.', h: { kutya: 1 }, joke: 'A sötétben járdán sétálás így már nem séta, hanem élő Aknakereső.' },
        { id: 'z_kut_r', role: 'R', tier: 1, text: 'A kutyapiszok a városi élet velejárója: nem érdemes ezen felháborodni.', h: { kutya: -1 } },
        { id: 'z_kut_s', role: 'S', tier: 2, text: 'A kutyapiszok akkor is zavar, ha a kutya édes, és a gazdi „éppen sietett”: a járdát ettől még mindenki használja.', h: { kutya: 1 } },
        // Rendetlenség a közös térben
        { id: 'z_ren1', role: 'D', tier: 1, text: 'Kiborít, ha valaki a közös konyhában vagy mosdóban maga után hagyja a csatateret, mondván, majd valaki eltakarítja.', h: { rendetlen: 1 }, joke: 'A mosogatóban „beáztatva” hagyott serpenyő harmadik napra már önálló ökoszisztéma.' },
        { id: 'z_ren_r', role: 'R', tier: 1, text: 'Egy kis rendetlenség a közös térben nem nagy baj: a lakótársak úgyis kiegyenlítik egymást.', h: { rendetlen: -1 } },
        { id: 'z_ren_s', role: 'S', tier: 2, text: 'A rendetlenség akkor is zavar, ha az illető kedves, és mindig megígéri, hogy rendet rak.', h: { rendetlen: 1 } },
        // Spoilerezés
        { id: 'z_spo1', role: 'D', tier: 1, text: 'Komolyan haragszom arra, aki figyelmeztetés nélkül lelövi egy film, játék vagy sorozat csavarját, mielőtt láttam volna.', h: { spoiler: 1 }, joke: 'A „nem spoilerezek, de készíts zsepit a végére” pontosan ugyanakkora bűn.' },
        { id: 'z_spo_r', role: 'R', tier: 1, text: 'Az, hogy ismerem a végét, nem rontja el a történetet: a lényeg a hogyan, nem a mi.', h: { spoiler: -1 } },
        { id: 'z_spo_s', role: 'S', tier: 2, text: 'A spoilerezés akkor is zavar, ha „már mindenki látta”: aki még nem, annak ez ugyanúgy elveszi az élményt.', h: { spoiler: 1 } },
        // Hencegés és fényezés
        { id: 'z_hen1', role: 'D', tier: 1, text: 'Elmegy a kedvem a társaságtól, ha valaki minden beszélgetést visszakanyarít arra, mennyit keres, hol nyaralt vagy milyen zseniális.', h: { henceg: 1 }, joke: 'A szerény „amúgy semmi extra, csak megint előléptettek” sosem a szerénységről szól.' },
        { id: 'z_hen_r', role: 'R', tier: 1, text: 'A dicsekvés ártalmatlan: aki büszke valamire, az az örömét osztja meg.', h: { henceg: -1 } },
        { id: 'z_hen_s', role: 'S', tier: 2, text: 'A hencegés akkor is zavar, ha minden szava igaz: a tény ettől még nem lesz szimpatikusabb.', h: { henceg: 1 } },
        // X: összehasonlítások az új értékek körében
        { id: 'x_kes_sor', role: 'X', tier: 1, text: 'A rendszeres késés jobban zavar, mint ha valaki a sorban előre tolakszik.', h: { keses: 0.5, sorban: -0.5 } },
        { id: 'x_sor_oko', role: 'X', tier: 1, text: 'A sorban tolakodás rosszabb, mint a közbevágás egy beszélgetésben.', h: { sorban: 0.5, okos: -0.5 } },
        { id: 'x_oko_ige', role: 'X', tier: 1, text: 'A közbevágás és a fölényeskedés jobban zavar, mint egy elfelejtett ígéret.', h: { okos: 0.5, igeret: -0.5 } },
        { id: 'x_ige_kut', role: 'X', tier: 1, text: 'Az üres ígéret rosszabb, mint a kutyapiszok a járdán.', h: { igeret: 0.5, kutya: -0.5 } },
        { id: 'x_kut_ren', role: 'X', tier: 1, text: 'A gazdátlan kutyapiszok jobban zavar, mint a közös konyhában hagyott mosatlan.', h: { kutya: 0.5, rendetlen: -0.5 } },
        { id: 'x_ren_spo', role: 'X', tier: 1, text: 'A közös térben hagyott rendetlenség rosszabb, mint egy elspoilerezett sorozat.', h: { rendetlen: 0.5, spoiler: -0.5 } },
        { id: 'x_spo_hen', role: 'X', tier: 1, text: 'A spoilerezés jobban zavar, mint a hencegés.', h: { spoiler: 0.5, henceg: -0.5 } },
        { id: 'x_hen_kes', role: 'X', tier: 1, text: 'A folyamatos hencegés rosszabb, mint ha valaki tíz percet késik.', h: { henceg: 0.5, keses: -0.5 } }
    ];

    // Az előítélet-barométer tételei. Téma × 8: U1 (fenntartás felfelé), U2 (felfelé, helyzetben), UR (fordított),
    // D1 (lefelé), D2 (lefelé, helyzetben), DR (fordított), X1 és X2 (ellentétes hatású: az egyik skálát növeli, a másikat csökkenti).
    // Szándékosan enyhe, felmérés-stílusú állítások: azt mérjük, mennyire zavar egy hozzáállás, nem csoportokat minősítünk.
    var PREJ_B = [
        // Nemek
        { id: 'p_nem1', role: 'U1', tier: 1, text: 'A gyereknevelés és a háztartás alapvetően a nők dolga.', g: { nem_up: 1 }, help: 'Azt kérdezzük, szerinted a gyereknevelés és a háztartás eleve a nők feladata-e. Az egyetértés a hagyományos szerepek felé visz.' },
        { id: 'p_nem_u2', role: 'U2', tier: 1, text: 'Egy vezetői állásra azonos képességek mellett inkább férfit választanék.', g: { nem_up: 1 }, help: 'Azonos képességű jelentkezők közül nemek szerinti választás. Az egyetértés a nőkkel szembeni fenntartást növeli.' },
        { id: 'p_nem5', role: 'UR', tier: 1, text: 'A gyereknevelés és a háztartás mindkét szülő közös dolga, nemtől függetlenül.', g: { nem_up: -1 }, help: 'Fordított állítás: az egyetértés itt a nyitottabb, egyenlőbb hozzáállást jelzi.' },
        { id: 'p_nem3', role: 'D1', tier: 1, text: 'A férfiak többsége eleve elnyomó, még ha nem is tud róla.', g: { nem_dn: 1 }, help: 'Azt kérdezzük, gyanakszol-e a férfiakra csak azért, mert férfiak. Az egyetértés a férfiakkal szembeni fenntartást növeli.' },
        { id: 'p_nem_d2', role: 'D2', tier: 1, text: 'Azonos hiba esetén egy férfit szigorúbban ítélek meg, mint egy nőt.', g: { nem_dn: 1 }, help: 'Azonos hiba, eltérő megítélés: az egyetértés a férfiakkal szembeni fenntartást növeli.' },
        { id: 'p_nem6', role: 'DR', tier: 1, text: 'A férfiak többsége tisztességesen áll a nemek egyenjogúságához.', g: { nem_dn: -1 }, help: 'Fordított állítás: az egyetértés itt a férfiakkal szembeni fenntartást csökkenti.' },
        { id: 'p_nem7', role: 'X1', tier: 2, text: 'A nők sérelmei eltúlzottak, miközben a férfiak gondjaira alig figyel valaki.', g: { nem_up: 0.7, nem_dn: -0.4 }, help: 'Ellentétes hatású állítás: az egyetértés a nők ügyével szembeni fenntartást növeli, a férfiakkal szembenit csökkenti.' },
        { id: 'p_nem_x2', role: 'X2', tier: 2, text: 'A férfiak sérelmei eltúlzottak, miközben a nők hátrányaira alig figyel valaki.', g: { nem_dn: 0.7, nem_up: -0.4 }, help: 'Ellentétes hatású állítás: az egyetértés a férfiakkal szembeni fenntartást növeli, a nőkkel szembenit csökkenti.' },

        // Külföldiek és hazafiak
        { id: 'p_kulf1', role: 'U1', tier: 1, text: 'Nem szívesen laknék olyan környéken, ahol sok a külföldi.', g: { kulf_up: 1 }, help: 'Azt kérdezzük, zavarna-e, ha a környéken sok külföldi élne. Az egyetértés a külföldiekkel szembeni fenntartást növeli.' },
        { id: 'p_kulf_u2', role: 'U2', tier: 1, text: 'Egy azonos képességű külföldi jelentkező helyett inkább magyart vennék fel.', g: { kulf_up: 1 }, help: 'Azonos képességű jelentkezők közül származás szerinti választás. Az egyetértés a külföldiekkel szembeni fenntartást növeli.' },
        { id: 'p_kulf5', role: 'UR', tier: 1, text: 'Aki beilleszkedik és megtanul magyarul, az ugyanolyan magyar, mint én.', g: { kulf_up: -1 }, help: 'Fordított állítás: az egyetértés itt a nyitottabb, befogadóbb hozzáállást jelzi.' },
        { id: 'p_kulf3', role: 'D1', tier: 1, text: 'Aki büszke a magyarságára, az általában szűk látókörű.', g: { kulf_dn: 1 }, help: 'Azt kérdezzük, gyanúsnak tartod-e azt, aki büszke a magyarságára. Az egyetértés a hazafiakkal szembeni fenntartást növeli.' },
        { id: 'p_kulf_d2', role: 'D2', tier: 1, text: 'Aki kitűzi a nemzeti színeket, abban eleve kevésbé bízom.', g: { kulf_dn: 1 }, help: 'Szimbólumok és bizalom: az egyetértés a hazafiakkal szembeni fenntartást növeli.' },
        { id: 'p_kulf6', role: 'DR', tier: 1, text: 'A magyarságára büszke ember is lehet nyitott és világlátott.', g: { kulf_dn: -1 }, help: 'Fordított állítás: az egyetértés itt a hazafiakkal szembeni fenntartást csökkenti.' },
        { id: 'p_kulf7', role: 'X1', tier: 2, text: 'A saját hazánk dolgai előbbre valók, mint a külföldiek bajai.', g: { kulf_up: 0.7, kulf_dn: -0.4 }, help: 'Ellentétes hatású állítás: az egyetértés a külföldiekkel szembeni fenntartást növeli, a hazafiakkal szembenit csökkenti.' },
        { id: 'p_kulf_x2', role: 'X2', tier: 2, text: 'A hazafiaskodás ma már többet árt, mint a külföldiek érkezése.', g: { kulf_dn: 0.7, kulf_up: -0.4 }, help: 'Ellentétes hatású állítás: az egyetértés a hazafiakkal szembeni fenntartást növeli, a külföldiekkel szembenit csökkenti.' },

        // Szerelem és család
        { id: 'p_lgbt1', role: 'U1', tier: 1, text: 'Zavar, ha két azonos nemű ember nyilvánosan csókolózik.', g: { lgbt_up: 1 }, help: 'Azt kérdezzük, zavar-e a közterületi, azonos neműek közötti gyengédség. Az egyetértés az LMBTQ+ emberekkel szembeni fenntartást növeli.' },
        { id: 'p_lgbt_u2', role: 'U2', tier: 1, text: 'Zavar, ha a reklámokban és a műsorokban azonos nemű párok szerepelnek.', g: { lgbt_up: 1 }, help: 'Az azonos nemű párok médiabeli megjelenése. Az egyetértés az LMBTQ+ emberekkel szembeni fenntartást növeli.' },
        { id: 'p_lgbt5', role: 'UR', tier: 1, text: 'Két ember szerelme magánügy: mindegy, hogy azonos nemű vagy sem.', g: { lgbt_up: -1 }, help: 'Fordított állítás: az egyetértés itt a nyitottabb hozzáállást jelzi.' },
        { id: 'p_lgbt3', role: 'D1', tier: 1, text: 'Aki a hagyományos családmodellt védi, az eleve gyűlölködő.', g: { lgbt_dn: 1 }, help: 'Azt kérdezzük, gyűlölködőnek tartod-e a hagyományos családmodell védőit. Az egyetértés a hagyományvédőkkel szembeni fenntartást növeli.' },
        { id: 'p_lgbt_d2', role: 'D2', tier: 1, text: 'Aki a hagyományos családot tartja fontosnak, azt nehezen tudom komolyan venni.', g: { lgbt_dn: 1 }, help: 'A hagyományos család védőinek megítélése. Az egyetértés a hagyományvédőkkel szembeni fenntartást növeli.' },
        { id: 'p_lgbt6', role: 'DR', tier: 1, text: 'Aki a hagyományos családot választja, attól még lehet elfogadó másokkal.', g: { lgbt_dn: -1 }, help: 'Fordított állítás: az egyetértés itt a hagyományvédőkkel szembeni fenntartást csökkenti.' },
        { id: 'p_lgbt7', role: 'X1', tier: 2, text: 'Ma már inkább a hagyományos családban élőket éri hátrány, mint a szivárványos közösséget.', g: { lgbt_up: 0.7, lgbt_dn: -0.4 }, help: 'Ellentétes hatású állítás: az egyetértés az LMBTQ+ emberekkel szembeni fenntartást növeli, a hagyományvédőkkel szembenit csökkenti.' },
        { id: 'p_lgbt_x2', role: 'X2', tier: 2, text: 'A hagyományos családmodell védői ma túl nagy teret kapnak, a többi életforma háttérbe szorul.', g: { lgbt_dn: 0.7, lgbt_up: -0.4 }, help: 'Ellentétes hatású állítás: az egyetértés a hagyományvédőkkel szembeni fenntartást növeli, az LMBTQ+ emberekkel szembenit csökkenti.' },

        // Hit és hitetlenség
        { id: 'p_vall1', role: 'U1', tier: 1, text: 'Zavar, ha egy másik vallás szokásai láthatóvá válnak a környezetemben.', g: { vall_up: 1 }, help: 'Azt kérdezzük, zavar-e egy másik vallás látható jelenléte (öltözet, ünnep). Az egyetértés a más hitűekkel szembeni fenntartást növeli.' },
        { id: 'p_vall_u2', role: 'U2', tier: 1, text: 'Zavar, ha egy más vallású ember a munkahelyen külön szokásokat kér (étkezés, ünnepnap).', g: { vall_up: 1 }, help: 'Vallási szokások a munkahelyen: az egyetértés a más hitűekkel szembeni fenntartást növeli.' },
        { id: 'p_vall5', role: 'UR', tier: 1, text: 'Egy másik hitű szomszéd ugyanolyan jó szomszéd lehet, mint bárki más.', g: { vall_up: -1 }, help: 'Fordított állítás: az egyetértés itt a más hitűekkel szembeni nyitottságot jelzi.' },
        { id: 'p_vall3', role: 'D1', tier: 1, text: 'A vallásos emberek általában kevésbé gondolkodnak önállóan.', g: { vall_dn: 1 }, help: 'Azt kérdezzük, gondolkodnak-e kevésbé a hívők. Az egyetértés a vallásosakkal szembeni fenntartást növeli.' },
        { id: 'p_vall_d2', role: 'D2', tier: 1, text: 'Aki vallásos, annak a véleményét eleve fenntartással kezelem.', g: { vall_dn: 1 }, help: 'A vallásos emberek véleményének megítélése. Az egyetértés a vallásosakkal szembeni fenntartást növeli.' },
        { id: 'p_vall6', role: 'DR', tier: 1, text: 'A hívők között is sok az önálló, gondolkodó ember.', g: { vall_dn: -1 }, help: 'Fordított állítás: az egyetértés itt a vallásosakkal szembeni fenntartást csökkenti.' },
        { id: 'p_vall7', role: 'X1', tier: 2, text: 'A saját hitünk és hagyományunk védelme fontosabb, mint a más vallások szokásainak hangsúlyozása.', g: { vall_up: 0.7, vall_dn: -0.4 }, help: 'Ellentétes hatású állítás: az egyetértés a más hitűekkel szembeni fenntartást növeli, a vallásosakkal szembenit csökkenti.' },
        { id: 'p_vall_x2', role: 'X2', tier: 2, text: 'A vallásos emberek véleménye ma túl nagy súlyt kap, a más hitűek és a hitetlenek rovására.', g: { vall_dn: 0.7, vall_up: -0.4 }, help: 'Ellentétes hatású állítás: az egyetértés a vallásosakkal szembeni fenntartást növeli, a más hitűekkel szembenit csökkenti.' }
    ];

    // Rangsorolós feladatok: 5 lehetőség, a válaszadó sorba állítja őket (a legfontosabbtól a legkevésbé fontosig).
    // A helyezésből tételenkénti válasz lesz: 1. hely = +2, 2. = +1, 3. = 0, 4. = −1, 5. = −2 (lásd RANK_VALUES az ertektest-data.js-ben).
    // Minden lehetőség más tengelyt mozgat, így a sorrend tengelyek közti fontossági sorrendet is jelent.
    var RANK = [
        {
            id: 'r_koltseg', tier: 1, text: 'Váratlanul találtál 1000 milliárd forintot az államkassza kanapéja mögött (stadionra most nem költhető). Milyen sorrendben szórnád szét?',
            help: 'Koppints sorban a lehetőségekre: az első kapja a legtöbbet, az ötödik csak aprót. Az utolsót magunk kitöltjük.',
            opts: [
                { id: 'r_koltseg_a', text: 'Kórházak, rendelők és szociális védőháló', w: { e: 0.9 } },
                { id: 'r_koltseg_b', text: 'Modern hadsereg és megerősített határvédelem', w: { m: 0.9 } },
                { id: 'r_koltseg_c', text: 'Egyetemek, laborok és űr- vagy MI-kutatás', w: { s: -0.9 } },
                { id: 'r_koltseg_d', text: 'Erdőtelepítés, napelemek és klímavédelem', w: { g: 0.9 } },
                { id: 'r_koltseg_e', text: 'Több rendőr, jobb közbiztonság és gyorsabb igazságszolgáltatás', w: { l: 0.9 } }
            ]
        },
        {
            id: 'r_ero', tier: 2, text: 'Ha egy stratégiai játékban saját országot építenél a nulláról, melyik statra pakolnád az első pontokat?',
            help: 'Koppints sorban a lehetőségekre: az első a legfontosabb alap, az ötödik ráér később.',
            opts: [
                { id: 'r_ero_a', text: 'Összetartó helyi közösségek, erős családok és civil körök', w: { k: 0.9 } },
                { id: 'r_ero_b', text: 'Alacsony adók, szabad piac és pörgő vállalkozói kedv', w: { e: -0.9 } },
                { id: 'r_ero_c', text: 'Közös hagyományok, erős gyökerek és megőrzött szokások', w: { t: 0.9 } },
                { id: 'r_ero_d', text: 'Nyitott határok, nemzetközi egyetemek és világlátott polgárok', w: { n: -0.9 } },
                { id: 'r_ero_e', text: 'Profi szakértők által irányított, hibátlan államapparátus', w: { d: -0.9 } }
            ]
        },
        {
            id: 'r_polgarmester', tier: 2, text: 'Véletlenül megválasztottak egy magyar kisváros polgármesterének. Mi az első, amivel a ciklusodat kezded?',
            help: 'Koppints sorban a lehetőségekre: az első kerül a hétfő reggeli napirendre, az ötödik a fiók mélyére.',
            opts: [
                { id: 'r_polgarmester_a', text: 'Felújított művház, közösségi terek és városi fesztiválok', w: { k: 0.9 } },
                { id: 'r_polgarmester_b', text: 'Fásítás, árnyékos parkok és bringaút minden utcába', w: { g: 0.9 } },
                { id: 'r_polgarmester_c', text: 'Térfigyelő kamerák, közterület-felügyelet és szigorú rend', w: { l: 0.9 } },
                { id: 'r_polgarmester_d', text: 'Helyi népszavazás és lakossági vétójog minden nagy ügyben', w: { d: 0.9 } },
                { id: 'r_polgarmester_e', text: 'Adókedvezmény és zéró bürokrácia a helyi vállalkozóknak', w: { e: -0.9 } }
            ]
        },
        {
            id: 'r_veszely', tier: 3, text: 'Ha csak egyetlen globális vészféket húzhatnál meg ma este, melyik fenyegetést állítanád meg először?',
            help: 'Koppints sorban a lehetőségekre: az első a legsúlyosabb vészhelyzet, az ötödik a legkevésbé sürgős.',
            opts: [
                { id: 'r_veszely_a', text: 'Háborúk és nagyhatalmi konfliktusok, amikre erős haderő nélkül esélyünk sincs', w: { m: 0.9 } },
                { id: 'r_veszely_b', text: 'A klímakatasztrófa és a természeti környezet felélése', w: { g: 0.9 } },
                { id: 'r_veszely_c', text: 'A hagyományos családi és erkölcsi kapaszkodók szétesése', w: { t: 0.9 } },
                { id: 'r_veszely_d', text: 'A nemzeti önállóság és a saját kulturális identitás elvesztése', w: { n: 0.9 } },
                { id: 'r_veszely_e', text: 'Az általános bizalmatlanság, amikor már senki nem hisz senkinek', w: { c: -0.9 } }
            ]
        },
        {
            id: 'r_atad', tier: 3, text: 'Időkapszulát zársz le a következő generációnak egy rövid használati útmutatóval az élethez. Mi kerüljön az első sorba?',
            help: 'Koppints sorban a lehetőségekre: az első a legfontosabb útravaló, az ötödik a legkevésbé fontos.',
            opts: [
                { id: 'r_atad_a', text: 'Kérdezz, kísérletezz és ellenőrizd a tényeket!', w: { s: -0.9 } },
                { id: 'r_atad_b', text: 'Őrizd meg a gyökereidet, az ünnepeket és a családi történeteket!', w: { t: 0.9 } },
                { id: 'r_atad_c', text: 'Állj a saját lábadra, és ne mások elvárásai szerint élj!', w: { k: -0.9 } },
                { id: 'r_atad_d', text: 'Merj bízni az emberekben, a világ nem csak ellenségekből áll!', w: { c: -0.9 } },
                { id: 'r_atad_e', text: 'Ne engedd, hogy bárki megmondja, hogyan élj vagy mit gondolj!', w: { l: -0.9 } }
            ]
        }
    ];

    // =========================================================
    // TÉMA-RÉTEG (v4+): femboyosabb, tematikusabb szövegek és csattanósabb poénok.
    // Csak a szöveget (text), a súgót (help) és a poént (joke) írja felül: az azonosítók, szintek és súlyok változatlanok,
    // ezért a pontozás és a megosztott linkek nem érintettek. Az ikerpárok szövegét nem módosítjuk.
    // =========================================================
    var THEME = {
        VALUE: {
            // ---- szöveg is változik ----
            t_divat: { text: 'A ruházat (akár szoknya a fiúnak), a frizura és az életmód mindenkinek magánügye, akármilyen szokatlan.', help: 'Egyéni stílus (ruha, haj, életmód) és a társadalmi elvárások viszonya.', joke: 'A hajszín és a körömlakk magánügy, a nagyi véleménye viszont ingyen jár hozzá.' },
            moderal: { text: 'A közösségi oldalakon és a Discord-szervereken a károsnak ítélt tartalmat gyorsan le kell venni, még ha néha tévedésből is.', help: 'Gyors tartalomszűrés közösségi felületeken: elfogadod-e, hogy néha tévedésből is töröl.', joke: 'A moderátor a Discord-szerver rendőre: néha túlbuzgó, de nélküle a #általános felrobban.' },
            haver: { text: 'Az igazi ügyek mindig a háttérben, haverok között vagy privát csoportchaten dőlnek el.', help: 'Szerinted a fontos döntések nem hivatalos úton, ismeretségek és privát csoportok között születnek-e.', joke: 'A mai háttér a privát Discord-csatorna: ott dől el, ki hozza a sütit.' },
            g_muanyag: { text: 'Az eldobható műanyag poharakat, szívószálakat és zacskókat be kellene tiltani.', joke: 'A tiltás után kiderül, ki viszi magával a saját fém szívószálát a boba teához.' },
            g_fogyaszt: { text: 'Kevesebbet kellene vásárolnunk: kevesebb ruhát (még pasztell hoodie-t is), kevesebb műszaki cikket, kevesebb csomagolást.', help: 'A mértékletes fogyasztás szükségességéről kérdezünk, nem egy konkrét termékről.', joke: 'A harmadik pasztell hoodie már nem vásárlás, hanem színkorrekció.' },
            fegyelem: { text: 'Az iskolában legyen szigorú öltözködési szabály és egyenruha, a rend a félsiker.', help: 'Iskolai egyenruha és öltözködési szabályok: a rend vagy a szabadság fontosabb-e.', joke: 'Az egyenruha előnye: reggel nem kell kitalálni, melyik szoknyát vegyem fel. A hátránya: ugyanez.' },
            allam: { text: 'Az állam ne szóljon bele, mit eszem, iszom, mit veszek fel, vagy mit csinálok a négy fal között.', help: 'Személyes szabadság: az állam ne avatkozzon bele az étkezésbe, az öltözködésbe és a magánéletbe.', joke: 'A négy fal között nálam a legveszélyesebb dolog a harmadik macskafül-fejpánt.' },

            // ---- csak a poén ----
            t_kiserlet: { joke: 'A nagyi szerint a CSOK és a két gyerek az alapértelmezett gyári beállítás, minden más egyéni mod.' },
            bkk: { joke: 'Ingyen BKK mellett legalább senki nem sprintelne a 4-es 6-os után úgy, mintha az élete múlna rajta. Vagy mégis.' },
            hatar: { joke: 'A közös Discord-szerver sem kér útlevelet, csak egy normális bemutatkozást.' },
            csalad: { joke: 'A nagyi szerint a család alapja a leves; hogy ki mit vesz fel hozzá, az már a kiegészítő.' },
            piac: { joke: 'A piac láthatatlan keze valahogy mindig akkor csap le, amikor épp fizetésnap előtt vagyok három nappal.' },
            sorkaton: { joke: 'Az egyetlen állami program, ahol a dress code garantáltan nem pasztell.' },
            euro: { joke: 'Euróval végre nem kellene fejben 400-zal szorozni minden külföldi webshopos kosárnál.' },
            hazassag: { joke: 'Az esküvői torta szerint a lényeg a krém, nem a nem.' },
            tanar: { joke: 'Az „elhivatottság” remek dolog, csak a sarki pékségben még mindig forintot kérnek érte.' },
            kamera: { joke: 'A térfigyelő kamera felbontása valahogy mindig pont a legfontosabb pillanatban vált át Minecraft-módba.' },
            nyelv: { joke: 'A „cuki” már hivatalosan is beépült, az „uwu” pedig amúgy is hanghatás, nem jövevényszó.' },
            privat: { joke: 'Ha a MÁV késéseit összeadjuk, egy év alatt kényelmesen ki lehet olvasni a teljes Háború és békét.' },
            eu: { joke: 'Az EU egyik legkézzelfoghatóbb vívmánya, hogy végre nem kell hat különböző kábelt vinni egy hétvégére.' },
            vallas: { joke: 'A templom és a Discord-szerver között az a különbség, hogy az előbbiben csend van, ha belépsz.' },
            ai: { joke: 'Az MI legalább nem ítélkezik, ha hajnali háromkor megkérdezem, melyik szoknya passzol a hoodie-hoz.' },
            albi: { joke: 'Budapesten a „hangulatos garzon” fordítása: a hűtőajtó csak akkor nyílik ki, ha kinyitod a bejárati ajtót.' },
            nyelv2: { joke: 'Mindenki a japánt választaná, hogy végre felirat nélkül értse, mit sír a főszereplő az animében.' },
            sorkaton2: { joke: 'Az önkéntes jelentkezés az egyetlen alakulat, ahol a „nem” is érvényes válasz.' },
            euro2: { joke: 'A forint ingadozása teszi izgalmassá minden külföldi térdzokni-rendelést.' },
            szavazat2: { joke: 'Ha egymillió ember gondolja egyszerre, hogy egy szavazat nem számít, abból már egész szép meglepetés szokott lenni.' },
            adoemel: { joke: 'A cégek júniusban szívesen tesznek szivárványt a logóra, az adóbevallásnál viszont hirtelen nagyon konzervatívak lesznek.' },
            smink: { joke: 'A szoknya nem lázadás, csak szellőzés: a skótok már régen megmondták.' },
            g_novekedes: { joke: 'A végtelen növekedés egy véges bolygón pont úgy működik, mint a „még öt percet alszom” hétfő reggel.' },
            g_klima: { joke: 'Negyven fokban a betonon a szellős szoknya már nem divatdöntés, hanem mérnöki túlélési stratégia.' },
            g_erdo: { joke: 'Az erdő a legjobb háttér a fotóhoz, az építési terület csak a hirdetésen szép.' },
            g_muanyag2: { joke: 'Szívószál nélkül a boba gyöngyei a pohár aljában maradnak: ez már nem környezetvédelem, hanem kínzás.' },
            g_repulo: { joke: 'A bőrönd fele úgyis térdzokni, a másik fele töltő.' },
            g_arkep: { joke: 'A „bio” felirat a csomagoláson sokszor annyit jelent, hogy a pénztárcád is gyorsabban lebomlik.' },
            g_fizet: { joke: 'A helyi termelő legalább tudja a nevemet, a webshop csak a rendelésszámomat.' },
            g_foldek: { joke: 'A kukorica nem ír panaszlevelet, amikor építkeznek.' },
            m_diplomacia: { joke: 'A jó diplomácia művészete: úgy mondani, hogy „kizárt”, hogy a másik még meg is köszönje a kávét.' },
            m_vedelem: { joke: 'A kapuőr nem gonosz, csak azt mondja, hogy „ide ne”.' },
            m_fegyver: { joke: 'A „kérek egy teát” mondat még soha nem vezetett háborúhoz.' },
            m_semleges: { joke: 'A semlegesség remekül működik, feltéve, hogy körülötted mindenki legalább olyan udvarias, mint Svájcban.' },
            m_hadiipar: { joke: 'Ha már gyártunk valamit itthon, legalább az alkatrész ne egy másik kontinensről jöjjön hat hét alatt.' },
            m_kiadas: { joke: 'Ha a fegyverköltség fele plüssre menne, a világ legnagyobb veszélye az ölelés lenne.' },
            m_kemeny: { joke: 'Az asztalcsapkodás addig tűnik határozottnak, amíg nem neked kell összetakarítani a leborult poharakat.' },
            m_haboru: { joke: 'Háború nélkül a híradó végre unalmas lenne: ezt az unalmat kérem.' },
            m_haboru2: { joke: 'Az „igazságos háború” olyan, mint az „őszinte reklám”: elméletben létezik, élőben ritkán látott faj.' },
            m_polgari: { joke: 'Polgári szolgálatnál a hajnali ébresztő után legalább mentő vár, nem sorakozó.' },
            m_nato: { joke: 'A NATO olyan, mint a jó Discord-szerver: ha valakit megtámadnak, mindenki beírja, hogy „mi történt?”.' },
            d_szakerto: { joke: 'A szakértő is csak ember: a Zoomon ő sem találja a némítás gombot.' },
            d_techno: { joke: 'Egy szakértői kormány legfeljebb abban hibázna, hogy mindenről diát készítene.' },
            d_visszahiv: { joke: 'A képviselő-visszahívás olyan, mint a webshop-visszaküldés: csak a postaköltség fáj.' },
            d_helyi: { joke: 'Ha a lakók szavaznának a főtéri szoborról, ott már rég macska ülne.' },
            d_nepakarat: { joke: 'A közvetlen demokrácia legjobb tesztje egy húszfős csoportchat, ahol pizzát kellene rendelni.' },
            d_nepakarat2: { joke: 'Ha a repülőn a leszállás szögéről szavazást írnának ki, hirtelen mindenki szakértőpárti lenne.' },
            d_tapasztalat: { joke: 'Az elméleti modell szerint a MÁV pontosan indul; a tapasztalat szerint érdemes vinni egy szendvicset.' },
            d_tudas: { joke: 'Az alapismeret olyan, mint a fürdés előtti zuhany: nem kötelező, de mindenki jobban jár vele.' },
            d_kozvetlen: { joke: 'Ha az interneten szavaznánk a törvényekről, az első cikkely macskavideó lenne.' },
            d_bizottsag: { joke: 'A független jegybank olyan, mint a jó moderátor: senki nem szereti, de nélküle káosz lenne.' },
            d_valaszto: { joke: 'A választó és a képviselő kapcsolata néha olyan, mint a fodrász: mást kértél, de végül azt mondod, jó lesz.' },
            k_csalad: { joke: 'A karrier legalább nem kérdezi meg minden karácsonykor, hogy mikor lesz már végre párod.' },
            k_ut: { joke: 'A saját út ott kezdődik, ahol a nagyi azt mondja: „jaj, kisfiam, hová mész így?”, és te mész.' },
            k_szulok: { joke: 'A szülők gondozása az egyetlen tartozás, amit levessel is lehet törleszteni.' },
            k_koltozes: { joke: 'A kiköltözés első tanulsága: a mosatlan nem tűnik el, ha nem nézed.' },
            k_ismeretlen: { joke: 'A legjobb szomszéd átveszi a csomagot, és nem kérdezi, mi volt a három doboz térdzokni.' },
            k_unnep: { joke: 'A nagycsaládi ebéden a legnehezebb kérdés nem a politika, hanem hogy ki ül a nagymama mellé.' },
            k_gyerek: { joke: 'Az is felelősség, ha a macska kapja a legjobb helyet a kanapén.' },
            k_szulofalu: { joke: 'A szülőfaluban te leszel mindig „az Erzsi unokája”, bármilyen szoknyában jössz haza.' },
            k_boldog: { joke: 'A „mit fognak szólni a szomszédok?” kérdésre a legjobb válasz: úgyis találnak valami mást.' },
            k_aldozat: { joke: 'Az áldozat az, amikor a nagyobb szeletet másnak adod, és még mosolyogsz is.' },
            k_siker: { joke: 'Az egyéni siker szép dolog, csak nincs kivel koccintani, ha mindenkit lehagytál a rajtnál.' },
            k_segit: { joke: 'A közösségi összefogás ott kezdődik, amikor költözésnél nem tűnik el hirtelen minden barátodnak a térerője.' },
            s_bizonyitek: { joke: 'Bizonyíték nélkül csak vélemény van: olyan, mint a Discordon az, hogy „szerintem”.' },
            s_megerzes: { joke: 'A megérzés az, ami szerint ma ez a zokni passzol: a fejem csak utólag bólint.' },
            s_adat: { joke: 'A vitát az dönti el, akinek jobb a diagramja, és szebb a színe: a pasztell mindig nyer.' },
            s_jel: { joke: 'Jel az, ha a bolt pont az utolsó pasztell hoodie-t teszi félre neked: ezt a statisztika sem magyarázza.' },
            s_babona: { joke: 'A péntek 13. is csak egy nap: a körömlakk száradási ideje az igazi horror.' },
            s_szerencse: { joke: 'A négylevelű lóhere nem biztos, hogy bejön, de legalább addig is a friss levegőn hajolgat az ember.' },
            s_konszenzus: { joke: 'A saját tapasztalatom egy minta: ebből nem lesz statisztika, csak anekdota.' },
            s_elso: { joke: 'Az első benyomás pontos, a második már csak mentegetőzés.' },
            s_dont_esz: { joke: 'Fontos döntésnél Excel, vásárlásnál viszont a „de olyan cuki” szokott nyerni.' },
            s_dont_erzes: { joke: 'A megérzés a legjobb szakértő: mindig a rózsaszín cellát választja.' },
            s_sors: { joke: 'A sors jele az, ha ugyanaz a dal szól háromszor egymás után ugyanabban a kávézóban.' },
            s_term: { joke: 'Több természettudomány: végre tudnánk, miért lesz a kék szín a mosás után lila.' },
            s_nephagyo: { joke: 'A népmesékben a csodaszarvas senkit nem zavar: szebb, mint a valóság.' },
            e_min: { joke: 'A fizetés végére maradó hó a legrégebbi magyar csillagászati jelenség.' },
            e_egyenado: { joke: 'Egykulcsos adónál a matek egyszerű, csak a számla vége nem mindenkinek fáj ugyanúgy.' },
            e_szakszerv: { joke: 'A legjobb szakszervezet az, ahol a gyűlésen mindenki hoz sütit, és senki sem sztrájkol az utolsó szeletért.' },
            e_verseny: { joke: 'A szabad verseny gyönyörű, amíg a végén nem ugyanaz a két óriáscég marad a pályán.' },
            e_alapjov: { joke: 'Lakhatás, ellátás, normális kaja — és akkor még a havi internetről nem is beszéltünk.' },
            l_szabadido: { joke: 'Amíg másnak nem árt: a szoknya, a smink és a hajnali anime is magánügy.' },
            l_titok: { joke: 'A telefonom tartalma államtitok: főleg a kétezer képernyőkép és a tizenhét sosem elküldött üzenet.' },
            n_vilag: { joke: 'A világ problémái olyan csoportmunka, ahol mindenki szerint a másik felel az utolsó diáért.' },
            n_nyitott: { joke: 'A zárt ajtó mögött nagy a nyugalom, csak előbb-utóbb elfogy bent a friss levegő.' },
            n_hatarok: { joke: 'A határ egyre inkább olyan, mint a „ne zavarjanak” jelzés a Discordon: csak ajánlás.' },
            n_nyelv3: { joke: 'A „cringe” már magyar, a „rizz” pedig még útlevélre vár.' },
            t_uj: { joke: 'A régi szabály olyan, mint a lyukas zokni: kényelmes, de már rég ki kellett volna dobni.' },
            t_neptanc: { joke: 'A néptánc az egyetlen óra, ahol a „pörögj még” kötelező, és senki sem kérdezi, miért.' },
            t_tisztelet: { joke: 'A tisztelet kétirányú, a Wi-Fi jelszót viszont mindig a fiatal tudja.' },
            t_kozerkolcs: { joke: 'A közerkölcs védelmének legnagyobb ellensége a hosszú Facebook-hozzászólás.' },
            c_ceg: { joke: 'A nyilvános vita délután öt óráig tart, utána közös vacsora van a sarokasztalnál.' },
            c_titok: { joke: 'A tények ott vannak, csak olyan kisbetűvel, mint a mosási címkén.' },
            c_jo: { joke: 'A buszon felejtett hátizsák visszakerülése még ma is a legolcsóbb hit-erősítő terápia.' },
            c_segit: { joke: 'Ha bajba kerülsz, valaki segít: legalább megkérdezi, jól vagy-e, és közben még a kapucnidat is megigazítja.' }
        },
        RANK: {
            r_koltseg: { joke: 'A „mindenkinek ingyen kávé és klíma a 3-as metrón” opció sajnos lemaradt a szavazólapról.' },
            r_ero: { joke: 'A pasztell hoodie nincs a listán, mert az nem nemzeti stratégia, hanem alapfelszerelés.' },
            r_polgarmester: { joke: 'A nulladik napirendi pont persze a főtéri díszkút, amiből senki nem tudja, mikor folyik víz.' },
            r_veszely: { joke: 'A 2%-os telefon töltő nélkül kimaradt, mert az minden ideológián felül áll.' },
            r_atad: { joke: 'Plusz egy titkos sor az aljára: sose menj éhesen az IKEA-ba.' }
        },
        HATED: {
            z_ron_s: { joke: 'A kár nem lesz kisebb attól, hogy az elkövető szívből dühös: a padnak mindegy.' },
            z_kor_s: { joke: 'A bokor nem kuka, még ha a legközelebb is áll.' },
            z_fig_s: { joke: 'Egy „csak egy perc” a telefonnál legalább kilenc üzenetre elég.' },
            z_tra_s: { joke: 'A „csak vicc” a káromkodás mentegetőzése, a nagyi viszont nem nevet.' },
            z_szx_r: { joke: 'A tréfa ott ér véget, ahol a nevetők száma eggyel kisebb, mint a jelenlévőké.' },
            z_szx_s: { joke: 'A „férfiak úgyis ilyenek” olyan, mint a „one size”: valakinek mindig szorít.' },
            z_ana_s: { joke: 'A „szabad ország” nem azt jelenti, hogy a piros lámpa ajánlott program.' },
            z_tol_r: { joke: 'A „mindenki csal” olyan érv, mint a „mindenki kajál a hűtőből”: attól még nem lesz üres a hűtő.' },
            z_tol_s: { joke: 'A lopott hoodie attól még nem lesz a tiéd, hogy „csak kölcsönvetted”.' },
            z_zaj_r: { joke: 'Aki városban csendet vár, az a metróban is erdőt keres.' },
            z_zaj_s: { joke: 'A szilveszter is csak egy éjszaka: a szomszéd álma viszont reggel is kell.' },
            z_ple_s: { joke: 'A jó szándékú pletyka olyan, mint a „csak jót akartam”: legtöbbször nem az.' },
            z_pot_r: { joke: 'A lazítás addig jó, amíg a csapatból mindenki ugyanazt nem kezdi el.' },
            z_pot_s: { joke: 'A kedves lógós is lóg: legfeljebb közben még a kapucnidat is megigazítja.' },
            x_ron_kor: { joke: 'A patakpart legalább visszavirágzik, a lerombolt pad viszont nem.' },
            x_kor_fig: { joke: 'A szemét legalább nem kérdezi meg, hogy figyelek-e.' },
            x_fig_tra: { joke: 'A csúnya beszédet legalább figyelmesen mondják.' },
            x_tra_szx: { joke: 'A káromkodás legalább egyenlő esélyű: mindenkit egyformán megsért.' },
            x_szx_ana: { joke: 'Aki a szabályt nem tartja be, legalább egyformán rosszul bánik mindenkivel.' },
            x_ana_ple: { joke: 'A pletyka legalább betartja a szabályt: a hátad mögött marad.' },
            x_ple_pot: { joke: 'A pletyka legalább dolgozik: a hátad mögött is.' },
            x_pot_zaj: { joke: 'A potyázó legalább csendben van.' },
            x_tol_ron: { joke: 'A lopott dolog legalább használható: a lerombolt padot már senki sem.' },
            z_kes_s: { joke: 'Az elnézéskérés a késés legkésőbbi része: mindig az érkezéskor jön.' },
            z_sor_r: { joke: 'A sorban az udvariasság olcsó: egy „elnézést” többet ér, mint tíz idegesítő sóhaj.' },
            z_sor_s: { joke: 'Az udvarias előzés is előzés, csak szebb csomagolásban.' },
            z_oko_r: { joke: 'A lelkes közbevágás olyan, mint a macska, aki a monitor elé ül: szeretetből van, de mégis zavar.' },
            z_oko_s: { joke: 'Ha igazad van, megvárhatod a mondat végét: az igazad így is igaz marad.' },
            z_ige_r: { joke: 'A kisebb ígéret is ígéret: a hajgumi is csak kicsi, mégis ott tartja a frizurát.' },
            z_ige_s: { joke: 'A jó szándék kevés: a térdzokni gumija sem tart meg jóakaratból.' },
            z_kut_r: { joke: 'Aki ebben nem lát gondot, még nem lépett bele a szandáljában.' },
            z_kut_s: { joke: 'Az édes kutya édes, az otthagyott ajándéka viszont nem az.' },
            z_ren_r: { joke: 'A rendetlenség egyensúlya addig tart, amíg valaki nem veszi elő a mosogatószivacsot.' },
            z_ren_s: { joke: 'A kedves lakótárs is lakótárs: a mosatlan akkor sem tűnik el, ha elnézést kér.' },
            z_spo_r: { joke: 'A „hogyan” tényleg fontos, de a „ki volt a gyilkos” akkor is csak egyszer lehet meglepetés.' },
            z_spo_s: { joke: 'A „már mindenki látta” azokra nem érvényes, akik még nem látták.' },
            z_hen_r: { joke: 'A büszkeség akkor szép, ha nem a harmadik mondatban kezdődik.' },
            z_hen_s: { joke: 'A tény nem lesz szimpatikusabb attól, hogy igaz: legfeljebb hosszabb a mondat.' },
            x_kes_sor: { joke: 'A késő és az előbbre furakodó ugyanaz az ember: csak a helyszín más.' },
            x_sor_oko: { joke: 'A sorban tolakodó legalább nem mond közbe.' },
            x_oko_ige: { joke: 'Az elfelejtett ígéret legalább nem szól közbe.' },
            x_ige_kut: { joke: 'A kutyapiszkot legalább szagról lehet észrevenni, az üres ígéretet csak később.' },
            x_kut_ren: { joke: 'A mosatlant legalább el lehet mosni.' },
            x_ren_spo: { joke: 'A mosatlan legalább nem árulja el a sorozat végét.' },
            x_spo_hen: { joke: 'A hencegő legalább nem árulja el a végét: csak a kezdetét, százszor.' },
            x_hen_kes: { joke: 'A késő legalább nem dicsekszik azzal, hogy késett.' }
        }
    };

    var api = { VALUE: VALUE, RANK: RANK, HATED_B: HATED_B, PREJ_B: PREJ_B, THEME: THEME };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.MFSZErtek = root.MFSZErtek || {};
    root.MFSZErtek.items = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
