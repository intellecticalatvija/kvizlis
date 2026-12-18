# Kvizlis: viktorīnas un aptaujas ar QR kodu

Kvizlis ir tīmekļa lietotne, kurā vadītājs veido jautājumu komplektus un vada spēli uz lielā ekrāna, bet dalībnieki atbild savos telefonos. Valoda: latviešu (poga **RU** pārslēdz uz krievu).

## Adreses

| Kas | Adrese |
|---|---|
| Dalībnieku saite (QR kods ved šeit) | https://intellecticalatvija.github.io/kvizlis/ |
| Vadītāja panelis | https://intellecticalatvija.github.io/kvizlis/host.html |
| Projektora skats | atveras no vadītāja paneļa ar pogu “Atvērt projektora skatu” |

Lokālā testa adrese (piemēram, `http://localhost:8080`) der tikai pārbaudei uz paša datora. Dalībniekiem vienmēr jādod interneta saite augstāk.

## Pirmā reize (vadītājs)

1. Atver vadītāja paneli un spied **Pirmo reizi? Izveido kontu**. Ievadi e-pastu un paroli (vismaz 8 zīmes).
2. Ja Supabase atsūta apstiprinājuma e-pastu, uzspied saiti tajā. Pat ja pēc tam atveras tukša lapa, konts ir apstiprināts. Atgriezies vadītāja panelī un piesakies.
   (Ja nevēlies apstiprinājuma e-pastus: Supabase → Authentication → Sign In / Providers → Email → izslēdz **Confirm email**.)
3. Panelī jau būs divi tukši melnraksti “Viktorīna 1” un “Viktorīna 2”.

## Jautājumu ievadīšana

**Ātrākais veids: 📋 Ielīmēt sarakstu.** Redaktorā spied šo pogu un ielīmē tekstu (vai izvēlies .txt failu), piemēram:

```
Vai ENERGUM suns ir zils?
1. Nē, nav
2. Rīža
3. Sarkanīgs
4. Laikam nē
Pareizā atbilde: 2
```

Der arī a) b) c), vairākas pareizās ("Pareizās atbildes: a, c"), "Laiks: 30" un JSON. Labajā pusē uzreiz redzi, kā jautājumi tiks saprasti.

* Spied **Rediģēt**. Kreisajā pusē ir jautājumu saraksts, vidū jautājums un atbilžu varianti, labajā pusē iestatījumi.
* Pie pareizā varianta atzīmē **Pareizs**. Ja pareizi ir vairāki, ieslēdz **Drīkst izvēlēties vairākus**.
* Režīms **Viktorīna** dod punktus, **Aptauja** nedod punktus un atļauj arī atvērtus jautājumus.
* Taimeris: 5–120 sekundes vai izslēgts. Noklusējums 20 s.
* Punkti: pareiza atbilde uzreiz dod 1000 punktu, un ar katru sekundi punktu kļūst mazāk, līdz laika beigās 0. Ja “Punkti par ātrumu” izslēgti vai taimeris izslēgts, pareiza atbilde dod 1000. Nepareiza vai neiesniegta: 0.
* **Krieviski**: zem jautājuma un variantiem ir krievu lauki. Poga **🌐 Tulkot visu uz krievu valodu** tos aizpilda automātiski; ja kāds paliek tukšs, tas tiek iztulkots, sākot spēli. Dalībnieks valodu izvēlas pirms pievienošanās.
* **Bilde vai GIF**: augšupielādē failu (GIF līdz 2,5 MB saglabā animāciju) vai ielīmē saiti, piemēram, no giphy.com.
* Viss saglabājas automātiski (augšā redzams “Saglabāts”). Sarkanā kastīte precīzi pasaka, kurš jautājums jālabo pirms spēles.
* Pogas: ↑ ↓ maina secību (var arī vilkt ar peli), **Kopēt** dublē jautājumu, **📱 Priekšskatīt tālrunī** parāda, kā izskatīsies telefonā.

## Spēles vakars

1. Vadītāja panelī spied **Atvērt spēles istabu**. Parādās 6 ciparu PIN, QR kods un saite.
2. Spied **🖥 Atvērt projektora skatu** un šo logu pārvelc uz projektora ekrānu (pilnekrāns: F11).
3. Dalībnieki noskenē QR kodu, ieraksta savu vārdu. Vadītāja logā redzi sarakstu, vari kādu **Izslēgt** un vēlāk **Atgriezt spēlē**, kā arī **Slēgt pievienošanos**.
4. Izvēlies komplektu un spied **Sākt spēli**.
5. Jautājums aizveras pats, kad beidzas laiks vai visi atbildējuši, un lielajā ekrānā uzreiz parādās Ziemassvētku līderu tabula ar punktiem un atbildes ātrumu. Telefonā katrs redz tikai savu rezultātu. Nākamajam jautājumam spied pogu vadītāja logā (vai atstarpi / bultiņu → projektora logā).
6. Beigās uz ekrāna ir pjedestāls ar 1.–3. vietu un visu kopvērtējums. Telefonos katrs redz savas atbildes un pareizos variantus.
7. Otrajai spēlei spied **Nākamā spēle šajā istabā**, izvēlies otru komplektu un **Sākt spēli**. Dalībniekiem nav jāpievienojas vēlreiz.

## Pārskati

Vadītāja panelī sadaļā **Spēļu pārskati** ir katra spēle (datums, nosaukums, dalībnieku skaits):
* **Pēc jautājumiem**: katrs variants, cik to izvēlējās un %, neatbildējušo skaits, pareizie atzīmēti.
* **Pēc dalībniekiem**: tabula, uzklikšķini uz vārda, lai redzētu atbildes, laiku un punktus.
* **Lejupielādēt CSV (Excel)**: viena rinda katram dalībniekam par katru jautājumu, UTF-8, atveras Excel.

Spēles sākumā saglabājas jautājumu kopija, tāpēc vēlāki labojumi komplektā neizmaina vecos pārskatus.

## Tehniskā daļa

* Frontend: statiskas HTML/JS lapas (`index.html` dalībniekiem, `host.html` vadītājam, `screen.html` projektoram), bez būvēšanas soļa.
* Backend: Supabase (Postgres + Auth). Visa spēles loģika ir servera funkcijās failā `sql/001_schema.sql`: PIN, termiņi, viena atbilde uz jautājumu, punkti, pareizo atbilžu slēpšana līdz atklāšanai, vadītāja tiesību pārbaude.
* `js/config.js` satur tikai publisko projekta adresi un publisko (anon) atslēgu. Slepeno `service_role` atslēgu nekad neliec šajos failos.
* Dalībnieki atjauno stāvokli reizi sekundē, tāpēc pēc lapas pārlādes vai tīkla pārrāvuma viss atjaunojas pats.

### Kā uzstādīt no jauna (ja vajag savu kopiju)

1. Izveido Supabase projektu, atver **SQL Editor**, ielīmē `sql/001_schema.sql` un spied **Run**, tad tāpat `sql/002_improvements.sql`.
2. **Project Settings → API Keys**: nokopē Project URL un anon atslēgu uz `js/config.js`.
3. Ieliec failus jebkurā statiskā hostingā (GitHub Pages: Settings → Pages → Deploy from branch → main).

### Testi

* `tests/backend-test.mjs`: 35 vienlaicīgi dalībnieki, divas spēles vienā istabā. Palaišana:
  `SUPABASE_URL=... SUPABASE_ANON_KEY=... HOST_EMAIL=... HOST_PASSWORD=... node tests/backend-test.mjs`
