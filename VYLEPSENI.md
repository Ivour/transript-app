# Ladění přepisu: stav, zkoušky, měření

Stav k 2026-12-26. Pravidla a rozhodnutí jsou v `CLAUDE.md`; tady je, co zbývá
vyzkoušet, co se naměřilo a proč se něco (ne)dělalo. Parametry Sonioxu před
změnou ověř v dokumentaci.

## Kde to je

| Co | Stav |
|---|---|
| Rychlost prvního textu (`stt-rt-v6`) | **~500 ms** (2026-12-26), v listopadu ~900 ms |
| Klíč Sonioxu v protokolu WebSocketu | funguje na localhostu, **nasadit před 15. 1. 2027** |
| EU server Sonioxu | funguje na localhostu, na iPhonu nezměřeno |
| Výběr mluvčích, 10 barev | hotovo, na iPhonu nevyzkoušeno |
| Zavírání WebSocketu (kredit) | hotovo, na iPhonu odzkoušeno 2026-10-10 |
| Měření v hluku a s Rode | chybí |

## Zkouška na iPhonu

Vše najednou po nasazení, výchozí nastavení (čerstvě načtená stránka).

**Základ**
1. Start → text → Stop. Ověří klíč v protokolu WebSocketu i EU server. V Soniox
   Console má být využití v EU projektu.
2. „Slovo → text“ v panelu, stejný čtený text ~1 minutu (viz Jak měřit).
   Srovnání: ~500 ms teď na Macu, 610 / 672 ms v říjnu na iPhonu (v5, US server).

**Rozlišení mluvčích**

3. Rozhovor muže a ženy naživo. Ve Vivaldi na Macu je Soniox 2026-12-26 občas
   sloučil pod jedno id. Aplikace číslo ze Sonioxu jen zobrazuje (ověřeno v kódu
   a testem), viz Když se slijí hlasy.

**Výběr mluvčích, s puštěnou televizí**

4. Tlačítko se vejde do hlavičky, seznam je čitelný přes text pod ním a podle
   posledních slov se pozná, kdo je televize.
5. Vypnout televizi: zmizí i její starší text a věty lidí se nesekají.
6. Televize přepne na jiný hlas: v přepisu se neobjeví, jen přibude v seznamu.
   Dokud mluví, je na tlačítku oranžová tečka.
7. Po několika minutách mlčení promluvit. Kdo dostane nové id, zmizí, dokud ho
   uživatel v seznamu nezapne. Kdyby se to stávalo často, nová id při výběru
   raději zobrazovat.
8. Slova lidí při zapnutém výběru nenaskakují znatelně později. Soniox živému
   textu občas nejdřív dá špatné id a slovo se ukáže až po opravě.
9. Barvy 5–10 se dají rozeznat v tmavém i světlém motivu.

**Výkon a baterie**

10. „Záseky“ zůstanou na 0 i s výběrem a mluvící televizí.
11. Rozhovor aspoň 20 minut, porovnat úbytek baterie. Kdyby byl velký, začít
    ukazatelem hlasitosti (viz Odložené).

## Další otevřené věci

- **Po 2027-02-01 odstranit přepínač modelu** (`SONIOX_MODELS`, `model` v
  `DEFAULT_TUNING`). Soniox v5 vypne a požadavky pošle na v6.
- **Hluk a Rode.** Podle přepisu a mluvčích (ne podle čísel) rozhodnout o
  potlačení šumu, ozvěny a automatické hlasitosti. Ta je od 2026-10-11 vypnutá;
  ověřit, jestli se neztrácí slova tiššího vzdálenějšího člověka.
- **Stop uprostřed promptu na mikrofon** může po povolení ukázat zbytečnou chybu
  mikrofonu. Socket se přitom zavře správně. Neřešeno.

### Odložené (nízká priorita)

- **Ukazatel hlasitosti** překresluje 10× za sekundu celou stránku. Případně ho
  oddělit od zbytku.
- **WebSocket ve Web Workeru.** Zatím není důvod, záseky jsou 0.
- **Blob URL pro worklet** ušetří jedno síťové načtení při startu.
- **Indikátor špatného spojení** podle `socket.bufferedAmount`.

## Když se slijí hlasy

Dva lidé pod jedním id znamenají, že je sloučil Soniox. Nastavit to nejde (žádný
parametr pro počet mluvčích ani podobnost hlasů). Jak zjistit příčinu:

1. Obnovit stránku, aby platilo výchozí nastavení. Slabý signál, posuvník
   citlivosti a potlačení šumu nebo ozvěny můžou hlasy zkreslit.
2. DevTools → Network → WS → Messages: `"speaker"` u slov obou lidí.
3. Stejnou ukázku pustit na v6, na v5 a na webu Sonioxu. Když se slijí všude, je
   to modelem.

Hlasy z reproduktoru si můžou být podobnější než naživo, rozhoduje rozhovor
naživo na iPhonu. Pomoct může i Stop a nový Start.

## Měření

### Model: v5 a v6

| Kdy | Kde | v5 | v6 |
|---|---|---|---|
| 2026-11-16 | Arc na Macu | ~570 ms | ~900 ms |
| 2026-12-26 | Vivaldi na Macu, localhost | neměřeno | **~500 ms** |

V listopadu byl v6 pomalejší i na webu Sonioxu, takže to nebylo aplikací.
Zrychlení je nejspíš také na jejich straně: zpracování zvuku se v aplikaci mezi
měřeními neměnilo. Prosincové číslo je odečtené uživatelem z panelu, bez p90 a v
jiném prohlížeči; přesné srovnání s v5 by chtělo oba modely po sobě na stejném
textu.

Žádný parametr Sonioxu dobu do prvního textu nezkracuje (dokumentace prošlá
2026-11-16 a 2026-12-22).

### iPhone, říjen 2026 (v5, US server)

Klidná místnost, stejný čtený text, jeden běh na řádek, `n` = počet měření.

| Situace | slovo → text<br>medián / p90 (n) | slovo → finál<br>medián / p90 (n) | záseky /<br>nejdelší mezera |
|---|---|---|---|
| základ (Wi‑Fi, chunk 60 ms) | 610 / 672 ms (40) | 4,7 / 5,1 s (21) | 0 / 68 ms |
| konec promluvy zapnutý | 611 / 667 ms (40) | 4,7 / 5,1 s (18) | 0 / 74 ms |
| chunk 20 ms | 673 / 682 ms (40) | 4,8 / 5,4 s (19) | 0 / 27 ms |
| chunk 100 ms | 683 / 749 ms (40) | 4,8 / 5,2 s (18) | 0 / 105 ms |
| mobilní data 5G | 677 / 681 ms (40) | 4,8 / 5,1 s (19) | 0 / 68 ms |
| dlouhá session, konec | 620 / 670 ms (40) | 4,7 / 4,9 s (40) | 0 / 70 ms |
| 5× opakovaný Start | 612 / 671 ms (40) | 4,7 / 5,1 s (3) | 0 / 65 ms |

- **V aplikaci není co zrychlit:** z 610 ms je její podíl odhadem 50–70 ms,
  zbytek je síť a model.
- **Chunk zůstává 60 ms.** Menší ani větší nepomohl, rozdíly jsou nejspíš šum.
- **Zčernání ~4,7 s nejde u souvislé řeči zkrátit.** Detekce konce promluvy
  zasáhne jen při pauze nebo střídání mluvčích.
- Dlouhá session se nezhoršuje, 5G přidá ~70 ms.

### Odpověď serveru Sonioxu z Prahy (2026-10-12)

US ~125 ms, EU ~50 ms (neplatný klíč, 6 pokusů na server). EU by tedy měl ubrat
~75 ms. Benchmark na webu Sonioxu (~260 ms) měří jinou situaci: konec promluvy →
finální text s ručním `finalize`.

### Výpočty na jednu zprávu Sonioxu (Node, 2026-12-26)

Před výběrem mluvčích ~0,035 ms, teď ~0,05 ms, se zapnutým výběrem ~0,17 ms (drží
se i text skrytých). Zanedbatelné. Nejdražší z nových věcí je otevřený seznam
mluvčích (velká skleněná plocha nad textem), proto ho nenechávat otevřený.

## Rozhodnuto nedělat (neotevírat bez nového důvodu)

- **Ruční nebo periodický `finalize` a detekce konce promluvy:** podle
  dokumentace zhoršují rozlišení mluvčích.
- **Dohrání konce poslední věty při Stopu** (prázdný textový rámec a čekání na
  `finished`): na posledních větách nezáleží.
- **Změna `usage_sessions`:** počítá se od první zprávy Sonioxu, `cost_usd` je
  jen odhad.
- **Odstranění bufferu `pendingChunksRef`:** chrání začátek věty, když je
  mikrofon rychlejší než spojení.
- **Hlasování o mluvčím po větách:** Soniox neposílá jistotu ani druhé
  nejlepší id.
- **Stálý řádek štítků a upozornění na nový hlas** u výběru mluvčích: používá se
  jen občas, stačí tlačítko s tečkou.

## Jak měřit

Ladicí panel je ve všech buildech. Čísla se obnovují 1× za sekundu, po Stopu
zůstanou na obrazovce a nikam se neukládají. Mezi měřeními stačí Stop, přepnout a
znovu Start. **Stránku neobnovuj**, čísla i nastavení by zmizely.

- Číst stejný text stejným tempem ~1 minutu, aspoň 30 měření (`n`). S menším
  `n` nevěřit p90 ani „slovo → finál“.
- Měnit vždy jednu věc, každou situaci nejlíp 2×. Prvních pár sekund ignorovat.
- Zvukové filtry hodnotit podle přepisu a mluvčích v hlučném prostředí, ne podle
  čísel.

| Hodnota v panelu | Co říká |
|---|---|
| **slovo → text** (medián, p90) | Od konce slova po první text. Priorita č. 1, rozhoduje p90. Počítá i skryté mluvčí. |
| **slovo → finál** | Od konce slova po „zčernání“. |
| **Soniox zaostává** | Poslaný minus zpracovaný zvuk. Podezřele nízké, nestavět na něm. |
| **záseky / nejdelší mezera** | Kolikrát se zvuk zdržel v aplikaci o víc než 100 ms. |
| **spojení** | Od tapu na Start po odeslání konfigurace (bez čekání na „Povolit“). |

Text ke čtení: „Za úsvitu se les probouzí pomalu. Mezi vysokými smrky se
převalují zbytky mlhy a první paprsky slunce dopadají na vlhký mech. Někde v
korunách stromů začíná zpívat drozd, brzy se k němu přidají další ptáci. Vzduch
voní po jehličí, hlíně a čerstvé rose. Potok, který se vine údolím, bublá mezi
kameny a nese s sebou listy opadané z bříz. V průzračné vodě se mihne pstruh a
zmizí pod kořeny staré olše. Na břehu se pase srnka, ale při sebemenším zvuku
zvedne hlavu a v jediném skoku zmizí v houští.“
