# TranscribeApp

Živý přepis češtiny na text s rozlišením mluvčích (diarizace). Webová appka
(React + Vite) pro autora a na ukázku firmám, cílové zařízení **iPhone 16 Pro, Safari**.
Vývoj a rychlé zkoušky běží často v desktopovém Chromiu (Arc) na localhostu —
audio se tam chová jinak než na iPhonu. Přepis dělá **Soniox** (realtime
WebSocket), přihlášení a vydávání klíčů **Supabase**.

Komunikace s uživatelem česky. Kód, komentáře a commity anglicky, texty v UI
česky.

## Priority (v tomto pořadí)

1. **Nízká latence** od slova po jeho první text. Rychlost „zčernání“ (kdy se
   text stane finálním) je vedlejší: 2026-12-28 kvůli tomu uživatel nechal
   odstranit detekci konce promluvy.
2. **Přesnost přepisu** a **správná diarizace** (jedna věta = jeden mluvčí).
3. Spotřeba dat a baterie.

Čistý a čitelný kód je důležitý, ale není to priorita: když je v konfliktu s
latencí nebo přesností, ustupuje. Účtů je víc (autor a ukázkové
účty pro firmy, zakládané ručně v Supabase), veřejní uživatelé se neřeší a
ladí se podle iPhonu autora. Použití je i v hlučném prostředí, někdy s externím bezdrátovým
mikrofonem Rode.

## Kdo za co odpovídá

Uživatel je React vývojář (medior), **audio a zpracování signálu nezná**.

- **Architektura audia je svěřená mně**: worklet, převod vzorkování, velikost
  chunků, formát, napojení na Soniox. Původně ji navrhla AI (Fable 5 v
  Clinu), takže není nedotknutelná — když existuje lepší řešení, navrhni ho
  nebo ho udělej.
- Technická rozhodnutí v audiu dělej sám a zdůvodni je. **Neptej se na věci,
  které uživatel nemůže posoudit** (délka filtru, velikost bufferu...). Ptej
  se na to, co posoudí: jak se aplikace chová (je text rychlejší, dělí se
  věta, funguje to v hluku) a na produktová rozhodnutí.
- Vysvětluj česky a bez žargonu: co se změní v praxi a co má uživatel
  vyzkoušet. Odborné pojmy (aliasing, FIR, Nyquist) patří do komentářů v
  kódu, v odpovědích je jen krátce vysvětli.
- Hodnoty (chunky, prahy, parametry Sonioxu) se ladí podle pocitu uživatele
  z reálného provozu. Změny, které ovlivní latenci, přesnost nebo UX,
  nedělej potichu: řekni, co se změnilo, jak to poznat, a rizikové věci
  dělej jako A/B přepínač (konstanta) nebo malé, snadno vratné kroky.
- U Reactu, UI a Supabase je uživatel plnohodnotný reviewer, tam stačí
  běžná technická komunikace.

## Rozhodnutí uživatele (neměnit bez dotazu)

- **Staré finální tokeny se záměrně zahazují** (`MAX_FINAL_TOKENS` v
  `lib/transcript.ts`) — čte se jen konec přepisu. Není to bug. Od 2026-12-28
  se nad 600 tokenů naráz zahodí nejstarší celé bubliny a zůstane aspoň 400
  (`KEEP_FINAL_TOKENS`); zkrátí se jen bublina, která je sama delší (monolog).
  Neořezávat po troškách s každou zprávou: přeskakovaly tím řádky.
- **Filtr mluvčích** (od 2026-12-26): zapíná se jen občas, proto je to jedno
  tlačítko s ikonou lidí, které otevře seznam; při zapnutém filtru je místo
  ikony číslo „2/7“, nikdy text „Všichni“. Stálý řádek štítků se zamítl. Od 2026-12-28 je v docku u palce (dřív v hlavičce) a seznam roste z
  docku nahoru; že při výběru zakryje nejnovější text, je záměr
  (jednoduchost). Tlačítko je vidět pořád (s jedním mluvčím neaktivní) a
  nemění velikost, aby Stop vedle něj neuhýbal.
  - Výchozí stav je bez filtru. Když je někdo skrytý, každé nové ID ze Sonioxu
    se skryje samo (televize má víc hlasů). Cena: člověk, který dostane nové
    ID, zmizí, dokud ho uživatel v seznamu nezapne; upozornění na nový hlas se
    odstranilo jako zbytečné.
  - Oranžová tečka na tlačítku znamená, že právě mluví někdo skrytý. Filtr se
    nikam neukládá a každý Start ho vynuluje (Soniox čísluje znovu od 1).
- **Všechna nastavení jsou pod ozubeným kolem v hlavičce** (`SettingsPanel`,
  od 2026-12-28), protože se mění málo: potlačení šumu, striktní čeština,
  velikost chunku, slabý signál, tmavý režim, Moje slova, Využití a odhlášení. Nic se
  nesbaluje a položky jsou bez vysvětlujících popisků, i když jsou při přepisu
  zamčené (poznámku o tom uživatel 2026-12-28 odstranil). Texty v UI stručně a
  odborně („Chunky“, ne „kousky zvuku“). Oranžová tečka na kole =
  nastavení se liší od `DEFAULT_TUNING`. Otevřený je vždy nejvýš jeden panel
  (nastavení, nebo seznam mluvčích); zavře ho Start i klepnutí na přepis.
- **V docku je jen to, co je potřeba během rozhovoru:** nahoře citlivost a číslo
  latence, dole velikost písma, mluvčí a Start/Stop.
- **16 kHz mono `pcm_s16le` stačí.** Nezvyšovat vzorkování ani bitrate,
  spotřeba dat je už teď dost vysoká. Režim slabého signálu = 8 kHz μ-law.
- **Žádný auto-reconnect.** Při pádu spojení se session ukončí chybou.
- **Soniox běží na EU serveru, bez US zálohy** (od 2026-10-12). EU region
  povolil Soniox na žádost, klíč je z EU projektu (oprávnění jen
  Speech-to-text real-time + Temporary API keys). Klíč, API doména
  (`api.eu.soniox.com` v `soniox-token`) a WebSocket
  (`stt-rt.eu.soniox.com` v `lib/soniox.ts`) musí být ze stejného regionu,
  jinak 401. Důvod: odpověď serveru na neplatný klíč z Prahy US ~125 ms, EU
  ~50 ms (dřívější měření vidělo jen hranu Cloudflare). Nasazeno, na iPhonu
  běží (potvrdil uživatel 2026-12-26).
- **Model je napořád `stt-rt-v6`** (rozhodl uživatel 2026-12-26): konstanta
  `SONIOX_MODEL` v `lib/soniox.ts`, bez přepínače a bez jiného modelu.
- **Detekce konce promluvy v aplikaci není** (2026-12-28 odstraněna i z
  nastavení) a ruční/periodický `finalize` se nepřidává: zrychlují jen
  „zčernání“, ne první text, a zhoršují diarizaci, s kterou je uživatel
  spokojený.
- **Dohrání konce poslední věty při Stopu se neřeší** (čekání na `finished`).
  Důležité je jen správné zavření session (kredit Sonioxu).
- **Statistiky `usage_sessions` se nemění**, i když se počítají od první zprávy
  Sonioxu a Soniox účtuje od odeslání konfigurace (čekání na „Povolit“ se
  ztrácí). `cost_usd` je jen odhad (sazba opravena podle ceníku 2026-12-28).
- **Buffer `pendingChunksRef` zůstává.** Na iPhonu bývá prázdný, ale chrání
  začátek věty, když je mikrofon rychlejší než spojení (desktopový Chromium,
  pomalé spojení, klíč bez prefetche).
- **Žádné nastavení se neukládá** (tmavý režim, velikost písma, citlivost,
  slabý signál ani nastavení přepisu) — po refreshi se vše vrací na výchozí. Nepřidávat
  localStorage.
- **Přepisy se nikam neukládají.** DB tabulky jsou jen `usage_sessions` a
  `context_terms`.
- **Moje slova** (`/words`, rozhodl uživatel 2026-12-28): asi deset výrazů, které
  Soniox komolí, každý účet má svoje. Jen přidat a smazat, bez úpravy. Je to
  obyčejná routa jako Využití: odchod na ni přepis ukončí a text zmizí, to je v
  pořádku. Co nejmíň kódu, nepřidávat limity ani přepínač.
- **Auto-stop při odchodu do pozadí** (`visibilitychange`, `pagehide`) chrání
  kredit před zapomenutou session.
- **Ztráta zvuku během přepisu se neřeší** (odpojený Rode, hovor nebo Siri
  převezme mikrofon; rozhodl uživatel 2026-12-22). Appka pak může dál
  ukazovat, že nahrává, a Soniox účtuje do Stopu.
- **Safari se nenastavuje na „vždy povolit“ mikrofon.** Uživatel ho povoluje
  ručně v promptu po každém tapu na Start. Důsledky: WebSocket (otevírá se
  souběžně s mikrofonem) je obvykle otevřený dřív, než přijde první zvuk, takže
  `pendingChunksRef` bývá prázdný; předotevírat spojení před tapem nemá smysl;
  doba do prvního textu závisí i na tom, jak rychle uživatel klepne na
  „Povolit“ (do měření v docku se nezapočítává).

## Příkazy

- Jen **pnpm** (žádné `npm`, `yarn`, `npx`; jednorázové nástroje `pnpm dlx`).
  Nikdy needitovat `pnpm-lock.yaml` ručně. Node 24 (`.nvmrc`).
- `pnpm dev` (port 5173; devcontainer ho spouští po startu), `pnpm lint`,
  `pnpm exec tsc -b --noEmit`, `pnpm build`. Testy nejsou.
- Po netriviální změně spusť lint a tsc.
- `README.md` je nezměněná šablona Vite, ignoruj ji.

## Co nemůžu ověřit

K iPhonu, mikrofonu ani prohlížeči nemám přístup. Změny v audiu, Soniox
parametrech a diarizaci proto nejsou ověřené na zařízení, dokud je
neotestuje uživatel. Po takové změně napiš, **co přesně má vyzkoušet**.

Co ověřit jde: `public/worklets/pcm-recorder-worklet.js` je čisté JS bez
importů, takže ho jde spustit v Node s podvrženými globály
(`AudioWorkletProcessor`, `registerProcessor`, `sampleRate`) a pustit přes
něj sinusovky (odezva resampleru, velikost chunků). Podobně jde testovat hooky
s falešnými časovači.

## Klíče a Supabase

- **Trvalý Soniox klíč nikdy v kódu prohlížeče.** Žije jen jako secret
  Supabase (`SONIOX_API_KEY`, z EU projektu). `VITE_*` proměnné jsou veřejné: smí tam být jen
  `VITE_SUPABASE_URL` a `VITE_SUPABASE_ANON_KEY`.
- `.env.local` je mimo git. Neotevírej ho a nevypisuj hodnoty (kdyby bylo
  potřeba, jen názvy proměnných).
- Tok: přihlášení (Supabase Auth, ručně vytvořené účty, bez
  registrace) → Edge Function `soniox-token` (nenasazovat s
  `--no-verify-jwt`) vrátí dočasný klíč na jedno použití → prohlížeč se připojí
  **přímo** na Soniox. Žádný relay audia přes server.
- **Samotné `verify_jwt` volajícího neověří** (zjištěno 2026-12-22): pustí i
  veřejný klíč aplikace z buildu, takže klíč k Sonioxu mohl získat kdokoliv.
  `soniox-token` proto sám ověří uživatele přes Supabase Auth a klíč vydá
  každému přihlášenému účtu (rozhodl uživatel 2026-12-22, bez limitu a bez
  přehledu čerpání podle účtů). Tuto kontrolu neodstraňovat; platí i pro
  každou další Edge Function.
- **Registrace musí být v Supabase vypnutá** (Authentication, nastavení
  přihlašování), jinak si účet založí a na náš kredit přepisuje kdokoliv.
  2026-12-22 byla omylem zapnutá. Účty pro firmy se zakládají ručně v
  Authentication → Users a po skončení ukázky se tam mažou.
- Edge Function: platnost klíče `TEMPORARY_KEY_TTL_SECONDS` (300 s) a
  tvrdý strop session 60 min (`MAX_SESSION_DURATION_SECONDS`, Soniox sám
  ukončí spojení). Frontend čte `expiresAt`, takže funguje s jakoukoliv
  hodnotou.
- `usage_sessions` (RLS: každý vidí a zapisuje jen své) se plní při stopu
  nebo neočekávaném ukončení. `cost_usd` je jen odhad z konstanty
  `COST_PER_HOUR`, ne skutečná fakturace: 0,12 $/h podle ceníku pro `stt-rt-v6`
  (ověřeno 2026-12-28, diarizace v ceně). Zhruba polovina je za otevřený stream,
  polovina za text, takže hodina s pauzami vyjde levněji. Řádky zapsané před
  touto změnou mají starou sazbu 0,082 $/h. Čte to `UsagePage` (TanStack Query).
- **Nikdy sám nenasazuj ani nemigruj vzdálený Supabase** (`supabase functions
  deploy`, `db push`, `secrets set`). Změnu připrav a řekni uživateli
  příkaz. Migrace patří do `supabase/migrations`.
  - Supabase CLI od verze 3 míří bez dalšího nastavení na lokální databázi (ta tu
    není, skončí `ECONNREFUSED 127.0.0.1:54322`). Na připojený projekt je potřeba
    `--remote`: `pnpm dlx supabase db push --remote --dry-run`, pak bez `--dry-run`.
    U jiných příkazů ověřit cíl v `--help` (část TARGET).
- `context_terms` (RLS: každý vidí a mění jen své, `user_id` vyplní databáze) čte a
  mění `useContextTerms`. **Nová tabulka potřebuje v migraci výslovný `grant`** pro
  `authenticated`: od 2026-10-30 ji Supabase přes API sám nezpřístupní.

## Audio pipeline

Tap na Start → `useSonioxTranscription.start` → `useAudioCapture`
(`AudioContext` → `AudioWorkletNode`) a souběžně klíč z
`useSonioxKeyPrefetch` → WebSocket → tokeny → `rebuildTranscriptState` →
`applySpeakerFilter` → `TranscriptView`.

- **Žádný `MediaRecorder`** (na iOS jen mp4/AAC s velkým bufferem).
- **`AudioContext` se musí vytvořit synchronně v handleru tapu**, před
  jakýmkoliv `await` (iOS vyžaduje gesto). `RecordButton.onStart` volá
  `start()` hned, bez asynchronní předkontroly.
- **`addModule` a `getUserMedia` musí běžet za sebou.** Souběžně spuštěný
  `addModule` zůstal v Arcu navždy „pending“ (příčina nezjištěna).
- **`useAudioCapture.start` chyby mikrofonu polyká** (nastaví jen `error` a
  `status`, nevyhazuje) a vrací `Promise<boolean>` (`true` = mikrofon běží).
  `useSonioxTranscription.start` podle toho po selhání mikrofonu zavře
  WebSocket, který se otevírá souběžně (Soniox účtuje celý otevřený stream).
  Chybu mikrofonu ukazuje UI z `audioError`. Ověřeno na iPhonu 2026-10-10;
  zavření socketu samo uživatel přímo
  nepozoroval, vyplývá z kódu a z chování aplikace.
- Worklet je **čisté JS v `public/`** (Vite ho vydává beze změny) a nemůže
  importovat ze `src/`. Konstanty noise gate v něm zrcadlí
  `src/audio/constants.ts` — při ladění udržuj obě místa shodná.
- `process()` běží na audio vlákně: **žádné alokace v hot path**
  (předalokované buffery), jinak hrozí výpadky zvuku.
- **Resampler (`AntiAliasResampler`)** dělá FIR low-pass před decimací
  (48→16 kHz: 145 taps, plochý do 7 kHz, nad 8,5 kHz −70 dB). Nevracet lineární
  interpolaci — bez filtru se šum a zvuk nad 8 kHz překládá do pásma řeči a
  kazí sykavky (s, š, z, č).
- Chunk **60 ms** (`CHUNK_DURATION_MS`). Menší = méně latence, víc režie.
  Měření 20 / 60 / 100 ms nic nezlepšilo, zůstává 60 ms.
- Worklet node má `channelCountMode: "explicit"`, aby se stereo vstup (např.
  přijímač Rode) smíchal do mono místo čtení jen levého kanálu.
- Noise gate (slider „citlivost“) běží před resamplingem a zeslabuje audio
  k nule; může useknout začátky slov, takže nezvyšovat agresivitu bez
  konzultace.
  - Začátek posuvníku je od 2026-12-28 roztažený (`NOISE_GATE_SLIDER_CURVE` v
    `audio/constants.ts`), rozsah −50 až −8 dB zůstal. Uživatel ho používá jen
    občas a potřebuje jen pár prvních dB, víc už kazí srozumitelnost; dřív to
    byly asi 2 mm. Kdyby to nestačilo, zvýšit na 3 nebo snížit maximum. Worklet
    se nemění, dostává dál lineární hodnotu.
- `getUserMedia` má `echoCancellation`, `noiseSuppression` i `autoGainControl`
  **vypnuté** (`MIC_*` v `audio/constants.ts`). První dvě na iOS zapínají voice
  processing, který mění zabarvení hlasu a zhoršuje diarizaci (dvě podobné ženy
  se slily). Automatická hlasitost je vypnutá od 2026-10-11 (rozhodl uživatel):
  v pauzách by zesilovala hluk a vedlejší stůl. Cena: tichý vzdálený hlas se
  nezesílí. Neověřeno v hlučném prostředí a s Rode.
  - V nastavení jde zapnout jen potlačení šumu. Přepínače ozvěny a automatické
    hlasitosti se 2026-12-28 odstranily (uživatel je nepoužívá), obojí se ale
    musí dál posílat výslovně jako `false`, jinak je prohlížeč zapne.
- **Nastavení přepisu** (`SettingsPanel`, `lib/tuning.ts`; ve všech buildech,
  rozhodl uživatel, `VITE_APP_ENV` se už nečte): potlačení šumu, velikost
  chunku a „Jen čeština (striktně)“ (`language_hints_strict`). Ta je výchozí
  zapnutá (přesnější čeština); vypíná se pro rozhovory s angličtinou, cizí věty
  se pak píšou v původním jazyce. Uživatel si ji 2026-12-28 výslovně nechal.
  Diarizace je vždy zapnutá. Hodnoty se čtou při Startu, neukládají se; stačí
  Stop, přepnout a znovu Start. Každé načtení stránky začíná s `DEFAULT_TUNING`.
- **Latence v docku** (`LatencyBadge` vedle posuvníku citlivosti, rozhodl
  uživatel 2026-12-28): jen číslo slovo → text (medián) bez popisku, zůstane po
  Stopu do dalšího Startu. Počítá ji `lib/latencyStats.ts` z časů slov od
  Sonioxu. Ostatní čísla (záseky, spojení, slovo → finál, p90, „Soniox
  zaostává“, nejdelší mezera) se odstranila, uživatel je nepotřebuje. Záseky
  byly ve všech měřeních na iPhonu 0.
- **Upozornění na jiný mikrofon** (`lib/mic.ts`, od 2026-12-28): telefon se
  občas sám připojí na uživatelova naslouchadla (zapnutý Bluetooth). Oranžový
  štítek pod hlavičkou (`WarningPill`, stejný jako „Slabý signál“) se ukáže jen
  tehdy, když název není mezi známými (iPhone, iPad, MacBook, Rode), obsahuje
  „Bluetooth“, nebo je frekvence pod 44,1 kHz; jinak se o mikrofonu nepíše nic.
  Samotná frekvence nestačí, novější Bluetooth může hlásit 48 kHz. Mikrofon se
  čte jednou při Startu, připojení během přepisu se nepozná. Názvy pro Rode jsou
  odhad, s naslouchadly a Rode neověřeno.
- Wake Lock se drží během přepisu (`useWakeLock`).

## Soniox session

- Model je `stt-rt-v6` (`SONIOX_MODEL` v `lib/soniox.ts`), viz rozhodnutí výše.
  `language_hints: ["cs"]` (striktně podle přepínače, výchozí zap),
  `enable_speaker_diarization` vždy. v6 píše
  ceny a kódy tak, jak zazní (slovy, bez doplněných pomlček).
- **Žádný parametr Sonioxu nezkracuje dobu do prvního (nefinálního) textu**
  (dokumentace prošlá 2026-11-16). Laditelné je jen „zčernání“ (`endpoint_*`,
  `finalize`).
- **Detekce konce promluvy** (`enable_endpoint_detection`) se neposílá
  (výchozí stav dokumentace neuvádí). Podle dokumentace snižuje přesnost
  diarizace: stejný člověk dostával v další větě nového mluvčího. Změřeno (2026-10):
  nezrychlila ani první text (611 vs 610 ms), ani „zčernání“ souvislé řeči
  jednoho mluvčího (4,7 s v obou případech). Soniox větu uzavře až při pauze
  nebo střídání mluvčích. Řídicí tokeny `<end>` a `<fin>` (odpověď na
  `finalize` při Stopu) se filtrují (`SONIOX_CONTROL_TOKENS`).
- **Moje slova** se posílají jako `context.terms` (pole stringů) v úvodní zprávě,
  prázdný seznam se neposílá vůbec. Start na jejich načtení nečeká, bez nich jede
  normálně. Je to jen nápověda: Soniox výraz použije, když sedí do věty, a napíše ho
  přesně tak, jak je uložený. Limit je 8 000 tokenů (~10 000 znaků), delší kontext
  odmítne chybou. Vliv na latenci dokumentace neuvádí, skloňování řeší jen na
  angličtině (https://docs.soniox.com/stt/concepts/context, 2026-12-28).
- Jiné parametry pro diarizaci Soniox nemá, počet mluvčích ani práh podobnosti
  hlasů se nastavit nedá.
- **Parametry Sonioxu před změnou ověř v dokumentaci**
  (`https://soniox.com/docs/stt/api-reference/websocket-api`); některé
  parametry jsou jen pro některé modely a jiné je mohou odmítnout chybou 400.
  Nové modely a data vypnutí starých jsou na `https://docs.soniox.com/stt/models`.
- Diarizace v UI: mluvčí se pozná podle barvy okraje a malého „id N“ (surové
  číslo ze Sonioxu) v bublině i v seznamu. Barva se přiděluje jednou za session
  (`SpeakerRegistry` v `lib/transcript.ts`), ořez tokenů ji nemění.
  Barev je 10 (`SPEAKER_BORDERS`, rozhodl uživatel 2026-12-26). Nové ID
  dostane nejdéle nepoužitou (LRU), aby jedenácté ID (hluk, vedlejší stůl)
  nepřebralo barvu aktivního člověka. Dřív se barvy počítaly
  jen z tokenů v okně a při ořezu se přeházely; v hospodě (2026-10-10) to
  vypadalo, jako by diarizace po čase přestala fungovat. Bublina je souvislý
  běh tokenů stejného mluvčího. Jeden špatně označený token tedy rozdělí
  bublinu.
- **Filtr mluvčích je jen pohled na přepis**, Soniox mluvčího vyloučit neumí
  (žádný parametr, ID nejsou zaručeně stálá, max. 15 na session; dokumentace
  2026-12-26). Tokeny skrytých se nezahazují, proto skrytí platí i zpětně a
  jde vrátit. Logika je v `lib/transcript.ts` (`applySpeakerFilter`,
  `listSpeakers`, `toggleSpeaker`; jen typové importy, jde testovat v
  Node), UI v `SpeakerPicker`. `SpeakerFilter` je jen množina zapnutých ID
  (`null` = všichni). Limit tokenů platí zvlášť pro viditelné a zvlášť pro
  skryté, aby televize nevytlačila text lidí. Skrytí mluvčí se dál účtují a
  počítají do měření latence.
  - Ověřeno 2026-12-28 proti buildu ze 17. 12. (před filtrem; větev `main`
    přímo porovnaná není): worklet i výchozí nastavení pro Soniox stejné, na
    náhodných rozhovorech 0 rozdílů v mluvčích. Zapnutý filtr ale může jako
    horší diarizace vypadat: člověk s novým ID zmizí a slovo, u kterého Soniox
    mluvčího opraví, naskočí později. Diarizaci proto posuzovat s vypnutým
    filtrem.
- Stop (`stop()`) pošle `finalize` a po 300 ms zavře socket bez čekání na
  `finished`. Může se tím ztratit konec poslední věty. **Uživatel to
  neřeší** (na posledních větách nezáleží), důležité je jen, aby se session
  vždy správně zavřela.
- **Soniox účtuje celou dobu otevřeného streamu, ne jen zpracovaný zvuk**
  (dokumentace, stránka o keepalive), včetně prostojů s keepalive. Otevřený
  WebSocket bez mikrofonu tedy stojí kredit (~0,06 $/h i bez řeči, strop 60 min z
  `MAX_SESSION_DURATION_SECONDS`). Proto je důležité zavřít socket při selhání
  mikrofonu, při Stopu před dokončením startu a při novém Startu
  (`sessionIdRef` a zrušení časovače ve `start`/`stop`, hotovo, na iPhonu
  odzkoušeno 2026-10-10).
- **Klíč jde se spojením, přes seznam protokolů WebSocketu** (od 2026-12-22):
  `new WebSocket(url, ["soniox-api-key", klíč])`, v úvodní zprávě `api_key`
  není. Nasazeno. Starý způsob (jen `api_key` v úvodní zprávě) Soniox od 15. 1. 2027
  odmítne, nevracet. Neplatný klíč nezruší otevření spojení, chyba 401 přijde
  jako zpráva. Funguje jen s dočasnými klíči ve formátu `snx_temp_…` (starší
  `temp:` formát jen v hlavičce `Authorization`, kterou prohlížeč nenastaví).

## Otevřené úkoly (stav k 2026-12-28)

Nasazené je všechno kromě změn z 2026-12-28 (nastavení v hlavičce, mluvčí a
latence v docku, upozornění na mikrofon, filtr `<fin>`, cena 0,12 $/h, Moje slova).
Migrace pro Moje slova už v Supabase je (2026-12-28).

1. **Zkouška dnešních změn na iPhonu:** nastavení se vejde nad dock, citlivost jde
   nastavit palcem i s kratším posuvníkem, Stop se nepohne, když přibude druhý
   mluvčí, a po Stopu není na konci textu `<fin>`.
2. **Upozornění na mikrofon:** se samotným iPhonem a s Rode se štítek nesmí ukázat
   (jinak doplnit název do `lib/mic.ts`), s naslouchadly ano.
3. **Výběr mluvčích s puštěnou televizí** (na iPhonu nevyzkoušeno): jestli lidé
   nedostávají často nové ID a nemizí, jestli slova nenaskakují později a jestli
   se dají rozeznat barvy 5–10.
4. **Slité hlasy:** ve Vivaldi na Macu Soniox 2026-12-26 občas sloučil muže a
   ženu pod jedno ID. Aplikace ID jen zobrazuje (ověřeno), rozhodne rozhovor
   naživo na iPhonu.
   - Jak zjistit příčinu: obnovit stránku (výchozí nastavení; slabý signál,
     citlivost a potlačení šumu hlasy zkreslují), v DevTools → Network → WS
     porovnat `"speaker"` u slov obou lidí a stejnou ukázku pustit na webu
     Sonioxu. Když se slijí i tam, je to modelem.
5. **Hluk a Rode:** podle přepisu a mluvčích, ne podle čísla latence, rozhodnout o
   potlačení šumu a ověřit, že se neztrácí tišší vzdálený hlas.
6. **Baterie** při rozhovoru aspoň 20 minut. Ukazatel hlasitosti od 2026-12-28
   překresluje 10× za sekundu jen svůj proužek (`lib/micLevel.ts`), ne celou
   stránku. Kdyby baterie ubývala moc, je na řadě jeho plynulá animace
   (`transition: clip-path 90ms` ve skleněném docku).
7. **Známé chyby, které se neopravují** (rozhodl uživatel 2026-12-28; zjištěno z
   kódu):
   - Odhlášení během přepisu ho ukončí, ale nezapíše do `usage_sessions` (uživatel
     už není přihlášený). Odchod na Využití nebo Moje slova se od 2026-12-28 zapíše
     a zruší i Start, který ještě čeká na klíč (`endSessionOnUnmount`).
   - Zastavení uprostřed promptu na mikrofon může po povolení ukázat zbytečnou
     chybu mikrofonu. Socket se přitom zavře správně.
8. **Moje slova** (nevyzkoušeno): přečíst text s problémovými slovy před přidáním a po
   něm, každé 2×. Sledovat skloňování („Novák“ v seznamu, říct „s Novákem“), jestli se
   slova neobjevují tam, kde nezazněla, a jestli se nezhoršilo číslo latence.

## Naměřená latence

- **Teď (v6, iPhone, nasazená verze, 2026-12-26): „slovo → text“ ~500 ms.**
  Předtím ~900 ms. Zlepšilo se to v prosinci samo, bez nasazení nové verze,
  takže zrychlil Soniox. S EU serverem to nesouvisí, ten běžel už předtím.
- iPhone, říjen 2026 (starší model, US server): první text ~610 ms (p90 ~670 ms),
  „zčernání“ ~4,7 s (p90 ~5,1 s), záseky 0. 5G přidá ~70 ms, dlouhá session se
  nezhoršuje.
- Podíl naší aplikace je odhadem ~50–70 ms, zbytek je síť (EU ~50 ms, US
  ~125 ms) a model. **V audio pipeline ani v Reactu není co zrychlit.**
  Rozhodovat podle čísla v docku, ne podle dojmu.
- Benchmark Sonioxu (soniox.com/benchmarks, ~260 ms) měří něco jiného: konec
  promluvy → **finální** text s ručním `finalize`, který je u nás zamítnutý.
- Velikost chunku nic nezlepšila (20 ms: 673, 60 ms: 610, 100 ms: 683 ms) →
  nechat 60 ms.
- **Jak měřit:** číst stejný text stejným tempem ~1 minutu, začátek ignorovat,
  měnit vždy jednu věc a každou situaci zkusit 2×. Mezi měřeními Stop, přepnout,
  Start; obnovení stránky číslo i nastavení smaže. Neměřit s oranžovým štítkem
  „Mikrofon: …“. Když se číslo zhorší bez nasazení nové verze, je to u Sonioxu.

## Konvence

- TypeScript strict, `erasableSyntaxOnly` (žádné enumy, namespace ani
  parameter properties), `verbatimModuleSyntax` (u typů `import type`),
  `noUnusedLocals`. Alias `@/` = `src/`.
- Lint obsahuje pravidla `react-hooks` včetně těch od React Compileru
  (např. `useCallback`, který odkazuje sám na sebe, lint odmítne). Logika
  s vedlejšími efekty patří do hooků, komponenty držet „hloupé“.
- Tailwind 4 (bez `tailwind.config`, konfigurace v `src/index.css`), shadcn
  `base-nova` nad `@base-ui/react`, ikony `lucide-react`.
- **Design livelife** (`livelife/` = kopie designu z prohlížeče). V kódu:
  `src/styles/tokens.css` (barvy podle motivu), `shadcn.css` (mapování),
  `theme.css` (`@theme` statické hodnoty + `@theme inline` barvy). Barvy jen přes tokeny (`bg-canvas`,
  `text-ink`, `border-spk1-border`…), žádné `slate-*`. Motiv řídí
  `data-theme` na `<html>` (výchozí tmavý, `useTheme`), varianta `dark:`
  na něj reaguje. Sklo (utilita `glass`) jen na hlavičce, panelu nastavení,
  štítcích upozornění, docku a kartách na Využití a Mých slovech; bubliny přepisu zůstávají plné kvůli čitelnosti (průsvitné se
  zkoušely 2026-10-11, rozdíl skoro nebyl vidět). Režim slabého signálu
  (`data-signal="low"`) mění sklo na plné pozadí. Vědomá
  rozhodnutí: bez localStorage, bez „Ve frontě“ (appka nemá frontu
  textu), bez blikajícího kurzoru, nefinální text `ink-partial` (výraznější
  než `ink-muted`), výraznější okraje mluvčích, bez dělení karty na odstavce, slider filtru ukazuje dB na škále
  noise gate.
  - **Design sync 2026-12-28:** design `livelife` (Design System na claude.ai)
    byl srovnaný podle aplikace a `livelife/` je jeho kopie. Vzorem je
    **aplikace**. Hodnoty žijí v `src/styles`, takže po změně vzhledu upravit i
    `livelife/` (`tokens.json`, `components/bundle.css`, náhledy) a do prohlížeče ji
    poslat, až si o to uživatel řekne. Když změna naopak vznikne v prohlížeči,
    nejdřív stáhnout jeho soubory a nepřepsat je.
  - V designu je jen hlavní obrazovka, Moje slova, Využití a přihlášení tam záměrně nejsou
    (rozhodl uživatel). `livelife/tokens.css`, `api/` a `manifest.json` jsou
    generované, do prohlížeče se neposílají.
  - **Ikona na ploše iPhonu** (`public/apple-touch-icon.png`) je záměrně jedna a
    tmavá pro oba režimy telefonu; zvláštní tmavou variantu pro webové aplikace se
    na iOS nepodařilo doložit. Při změně obrázku zvýšit `?v=` v `index.html`, na
    telefonu ikonu smazat a přidat znovu. Webový manifest záměrně není: pro iPhone
    není potřeba a zdroje se rozcházejí v tom, jestli s ním Safari
    `apple-touch-icon` nepřestane používat.
- Existující kód je hustě komentovaný „proč“. U nezřejmých věcí (audio, iOS,
  Soniox) v tom pokračuj, jinak stručně.
- **Nikdy necommituj ani nepushuj.** Commity i push dělá uživatel sám (ve VS
  Code). **Žádný příkaz `git` se nevolá** (ani `status`, `diff`, `log`) —
  vynucené v `.claude/settings.json` (`permissions.deny`). Změny nech v pracovním stromu a
  na konci stručně napiš, co se změnilo; zprávu commitu můžeš jen navrhnout
  (styl `feat:`, `fix:`, `chore:` + krátký anglický popis).

## Prostředí

- Devcontainer (image Node 24, pnpm přes corepack, port 5173 přeposlaný, po
  startu se spouští `pnpm run dev`). Na macOS je načítání localhostu pomalé
  kvůli sdílené složce — uživatel to vědomě neřeší, nasazená appka na iPhonu
  se toho netýká.
- `.pnpm-store/`, `node_modules/` a `dist/` jsou v `.gitignore`.
- Komentáře v kódu občas odkazují na „.clinerules section N“. Byl to původní
  soubor pravidel z Clinu, **v projektu už není**; platí tento soubor.

## Probrané nápady (neimplementováno)

Nejsou to rozhodnutí, jen podklad pro další ladění.

- Vyhlazení diarizace v UI: krátký úsek jiného mluvčího mezi dvěma úseky
  stejného mluvčího přilepit k okolí (riziko: ztratí se krátké „jo“ od
  druhého člověka).
- Zlepšit režim slabého signálu: Opus místo μ-law (nutno ověřit podporu
  `AudioEncoder` v Safari a přijetí Sonioxem).
- WebSocket přesunout z hlavního vlákna do Web Workeru (nižší jitter při
  překreslování dlouhého přepisu).
- Blob URL pro worklet (ušetří jedno síťové načtení při startu) a indikátor
  špatného spojení podle `socket.bufferedAmount`: nízká priorita.
- Hlasování o mluvčím po větách se zamítlo: Soniox neposílá jistotu ani druhé
  nejlepší ID.
- Ze Soniox `context` se používá jen `terms` (Moje slova). `general` a `text` (téma,
  popis situace) ne: uživatel mluví pokaždé s někým jiným.
