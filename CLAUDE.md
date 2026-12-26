# TranscribeApp

Živý přepis češtiny na text s rozlišením mluvčích (diarizace). Webová appka
(React + Vite) pro autora a na ukázku firmám, cílové zařízení **iPhone 16 Pro, Safari**.
Vývoj a rychlé zkoušky běží často v desktopovém Chromiu (Arc) na localhostu —
audio se tam chová jinak než na iPhonu. Přepis dělá **Soniox** (realtime
WebSocket), přihlášení a vydávání klíčů **Supabase**.

Komunikace s uživatelem česky. Kód, komentáře a commity anglicky, texty v UI
česky.

## Priority (v tomto pořadí)

1. **Nízká latence** (od slova po text, a od textu po „finální“).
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
  `lib/transcript.ts`) — čte se jen konec přepisu. Není to bug.
- **Filtr mluvčích** (od 2026-12-26): zapíná se jen občas, proto je to jedno
  tlačítko v hlavičce („Všichni“ / „2/7“), které otevře seznam; stálý řádek
  štítků v docku se zamítl. Výchozí stav je bez filtru. Když je někdo skrytý,
  každé nové ID ze Sonioxu se skryje samo (televize má víc hlasů). Cena:
  člověk, který dostane nové ID, zmizí, dokud ho uživatel v seznamu nezapne;
  upozornění na nový hlas se odstranilo jako zbytečné. Oranžová tečka na
  tlačítku znamená, že právě mluví někdo skrytý. Filtr se nikam
  neukládá a každý Start ho vynuluje (Soniox čísluje znovu od 1).
- **16 kHz mono `pcm_s16le` stačí.** Nezvyšovat vzorkování ani bitrate,
  spotřeba dat je už teď dost vysoká. Režim slabého signálu = 8 kHz μ-law.
- **Žádný auto-reconnect.** Při pádu spojení se session ukončí chybou.
- **Soniox běží na EU serveru, bez US zálohy** (od 2026-10-12). EU region
  povolil Soniox na žádost, klíč je z EU projektu (oprávnění jen
  Speech-to-text real-time + Temporary API keys). Klíč, API doména
  (`api.eu.soniox.com` v `soniox-token`) a WebSocket
  (`stt-rt.eu.soniox.com` v `lib/soniox.ts`) musí být ze stejného regionu,
  jinak 401. Důvod: odpověď serveru na neplatný klíč z Prahy US ~125 ms, EU
  ~50 ms (dřívější měření vidělo jen hranu Cloudflare). Čeká na ověření
  latence na iPhonu.
- **Detekce konce promluvy zůstává vypnutá** a ruční/periodický `finalize` se
  nepřidává (zhoršují diarizaci, s kterou je uživatel spokojený).
- **Dohrání konce poslední věty při Stopu se neřeší** (čekání na `finished`).
  Důležité je jen správné zavření session (kredit Sonioxu).
- **Statistiky `usage_sessions` se nemění**, i když se počítají od první zprávy
  Sonioxu a Soniox účtuje od odeslání konfigurace (čekání na „Povolit“ se
  ztrácí). `cost_usd` je jen odhad.
- **Buffer `pendingChunksRef` zůstává.** Na iPhonu bývá prázdný, ale chrání
  začátek věty, když je mikrofon rychlejší než spojení (desktopový Chromium,
  pomalé spojení, klíč bez prefetche).
- **Nastavení UI se neukládá** (tmavý režim, velikost písma, citlivost,
  režim signálu) — po refreshi se vše vrací na výchozí. Nepřidávat
  localStorage.
- **Přepisy se nikam neukládají.** Jediná DB tabulka je `usage_sessions`.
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
  „Povolit“ (do měření ve `TuningPanel` se nezapočítává).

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
  `COST_PER_HOUR`, ne skutečná fakturace. Čte to `UsagePage` (TanStack Query).
- **Nikdy sám nenasazuj ani nemigruj vzdálený Supabase** (`supabase functions
  deploy`, `db push`, `secrets set`). Změnu připrav a řekni uživateli
  příkaz. Migrace patří do `supabase/migrations`.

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
- `getUserMedia` má `echoCancellation` a `noiseSuppression` **vypnuté**
  (`MIC_*` v `audio/constants.ts`): na iOS zapínají voice processing, který
  mění zabarvení hlasu a zhoršuje diarizaci (dvě podobné ženy se slily).
  Od 2026-10-11 je vypnuté i `autoGainControl` (`MIC_AUTO_GAIN_CONTROL`,
  rozhodl uživatel): v pauzách by zesilovalo hluk a vedlejší stůl. Cena:
  tichý vzdálený hlas se nezesílí. Neověřeno v hlučném prostředí a s Rode,
  k porovnání slouží ladicí panel (viz níže, u AGC i „výchozí“ =
  prohlížeč).
- **Ladicí panel** (`TuningPanel`, `lib/tuning.ts`; od 2026-10-11 ve všech
  buildech, rozhodl uživatel, `VITE_APP_ENV` se už nečte): přepínače pro detekci konce promluvy, ozvěnu, šum,
  automatickou hlasitost a velikost chunku, plus diagnostika (vzorkování
  mikrofonu, surové ID mluvčího ze Sonioxu) a měření latence (slovo → text,
  slovo → finál, záseky, `lib/latencyStats.ts`; čísla zůstanou po Stopu na
  obrazovce). „Slovo → text“ stojí na časech slov od Sonioxu. Přepínač
  „Jen čeština (striktně)“ (`language_hints_strict`) je výchozí zapnutý
  (přesnější čeština); vypíná se pro rozhovory s angličtinou, cizí věty se pak
  píšou v původním jazyce. Diarizace je vždy zapnutá. Dočasné měření pro test
  v6 („začátek řeči → text“, „model drží zpět“) a přepínač mluvčích se
  2026-11-19 odstranily. Hodnoty se čtou při Startu, neukládají se; mezi měřeními se
  proto nic neobnovuje, stačí Stop, přepnout a znovu Start. Každé načtení
  stránky začíná s `DEFAULT_TUNING`.
- Wake Lock se drží během přepisu (`useWakeLock`).

## Soniox session

- Model je přepínač v ladicím panelu (`model` v `DEFAULT_TUNING`,
  `SONIOX_MODELS` v `lib/tuning.ts`), **výchozí `stt-rt-v6`**
  (rozhodl uživatel 2026-11-19 kvůli lepší přesnosti a diarizaci). V listopadu
  byl v „slovo → text“ pomalejší než v5 (~900 proti ~570 ms), od prosince 2026
  má ~500 ms, takže ten kompromis odpadl. v5 jde zapnout pro srovnání, dokud ho
  Soniox 2027-02-01 nevypne; pak požadavky přesměruje na v6, přepínač nic
  nemění a je třeba ho odstranit.
  `language_hints: ["cs"]` (striktně podle přepínače, výchozí zap),
  `enable_speaker_diarization` vždy. v6 píše
  ceny a kódy tak, jak zazní (slovy, bez doplněných pomlček).
- **Žádný parametr Sonioxu nezkracuje dobu do prvního (nefinálního) textu**
  (dokumentace prošlá 2026-11-16). Laditelné je jen „zčernání“ (`endpoint_*`,
  `finalize`). Jedinou pákou na straně Sonioxu je model.
- **Detekce konce promluvy** (`endpointDetection` v `DEFAULT_TUNING`,
  `lib/tuning.ts`) zrychluje „zčernání“ textu, ale podle dokumentace snižuje
  přesnost diarizace: stejný člověk dostával v další větě nového mluvčího.
  Je **vypnutá**; zapnutí je trade-off latence a diarizace (při zapnutí se
  použije `max_endpoint_delay_ms` 2000, `endpoint_sensitivity` −0,5).
  Ostatní Soniox parametry diarizace nemá, počet mluvčích ani práh
  podobnosti hlasů se nastavit nedá. Token `<end>` se filtruje. `endpoint_sensitivity` a
  `endpoint_latency_adjustment_level` umí jen v5 a v6; záporná citlivost se
  nedoporučuje, když je úroveň > 0 (nastavení se pak vzájemně ruší).
  Změřeno (2026-10): zapnutá detekce nezrychlila ani první text (611 vs
  610 ms), ani „zčernání“ souvislé řeči jednoho mluvčího (4,7 s v obou
  případech). Soniox větu uzavře až při pauze nebo střídání mluvčích; v
  monologu bez pauz se detekce neprojeví.
- **Parametry Sonioxu před změnou ověř v dokumentaci**
  (`https://soniox.com/docs/stt/api-reference/websocket-api`); některé
  parametry jsou jen pro některé modely a jiné je mohou odmítnout chybou 400.
  Nové modely a data vypnutí starých jsou na `https://docs.soniox.com/stt/models`.
- Diarizace v UI: barva (a štítek „Mluvčí N“) se přiděluje jednou za session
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
  (`null` = všichni). Limit 600 tokenů platí zvlášť pro viditelné a zvlášť pro
  skryté, aby televize nevytlačila text lidí. Skrytí mluvčí se dál účtují a
  počítají do měření latence.
- Stop (`stop()`) pošle `finalize` a po 300 ms zavře socket bez čekání na
  `finished`. Může se tím ztratit konec poslední věty. **Uživatel to
  neřeší** (na posledních větách nezáleží), důležité je jen, aby se session
  vždy správně zavřela.
- **Soniox účtuje celou dobu otevřeného streamu, ne jen zpracovaný zvuk**
  (dokumentace, stránka o keepalive), včetně prostojů s keepalive. Otevřený
  WebSocket bez mikrofonu tedy stojí kredit (~0,12 $/h, strop 60 min z
  `MAX_SESSION_DURATION_SECONDS`). Proto je důležité zavřít socket při selhání
  mikrofonu, při Stopu před dokončením startu a při novém Startu
  (`sessionIdRef` a zrušení časovače ve `start`/`stop`, hotovo, na iPhonu
  odzkoušeno 2026-10-10).
- **Klíč jde se spojením, přes seznam protokolů WebSocketu** (od 2026-12-22):
  `new WebSocket(url, ["soniox-api-key", klíč])`, v úvodní zprávě `api_key`
  není. Starý způsob (jen `api_key` v úvodní zprávě) Soniox od 15. 1. 2027
  odmítne, nevracet. Neplatný klíč nezruší otevření spojení, chyba 401 přijde
  jako zpráva. Funguje jen s dočasnými klíči ve formátu `snx_temp_…` (starší
  `temp:` formát jen v hlavičce `Authorization`, kterou prohlížeč nenastaví).

## Otevřené úkoly (stav k 2026-12-26)

Podrobnosti, postup zkoušek a výsledky měření jsou ve `VYLEPSENI.md`.

1. **Nasadit před 15. 1. 2027** (klíč Sonioxu v protokolu WebSocketu; na
   localhostu funguje).
2. **Zkouška na iPhonu** podle seznamu ve `VYLEPSENI.md`: klíč a EU server,
   „slovo → text“ na v6, rozlišení mluvčích naživo, výběr mluvčích s televizí,
   baterie.
3. **Slité hlasy:** ve Vivaldi na Macu Soniox 2026-12-26 občas sloučil muže a
   ženu pod jedno ID. Aplikace ID jen zobrazuje (ověřeno), rozhodne iPhone.
4. **Měření v hluku / s Rode** a podle přepisu rozhodnout o potlačení šumu,
   ozvěny a automatické hlasitosti.
5. **Po 2027-02-01 odstranit přepínač modelu** (v5 se vypne).
6. Známá drobnost: Stop uprostřed promptu na mikrofon může po povolení ukázat
   zbytečnou chybu mikrofonu.

## Naměřená latence

Celé tabulky jsou ve `VYLEPSENI.md`.

- **Teď (v6, EU server, Vivaldi na Macu, 2026-12-26): „slovo → text“ ~500 ms**,
  odečetl uživatel z panelu. V listopadu měl v6 ~900 ms; zrychlení je nejspíš na
  straně Sonioxu. Na iPhonu zatím nezměřeno.
- iPhone, říjen 2026 (v5, US server): první text ~610 ms (p90 ~670 ms),
  „zčernání“ ~4,7 s (p90 ~5,1 s), záseky 0. 5G přidá ~70 ms, dlouhá session se
  nezhoršuje.
- Podíl naší aplikace je odhadem ~50–70 ms, zbytek je síť (EU ~50 ms, US
  ~125 ms) a model. **V audio pipeline ani v Reactu není co zrychlit.**
  Rozhodovat podle čísel z panelu, ne podle dojmu.
- Benchmark Sonioxu (soniox.com/benchmarks, ~260 ms) měří něco jiného: konec
  promluvy → **finální** text s ručním `finalize`, který je u nás zamítnutý.
- Velikost chunku nic nezlepšila → nechat 60 ms.
- „Soniox zaostává“ v panelu je podezřele nízké (nestavět na něm); „slovo →
  finál“ potřebuje víc měření.

## Konvence

- TypeScript strict, `erasableSyntaxOnly` (žádné enumy, namespace ani
  parameter properties), `verbatimModuleSyntax` (u typů `import type`),
  `noUnusedLocals`. Alias `@/` = `src/`.
- Lint obsahuje pravidla `react-hooks` včetně těch od React Compileru
  (např. `useCallback`, který odkazuje sám na sebe, lint odmítne). Logika
  s vedlejšími efekty patří do hooků, komponenty držet „hloupé“.
- Tailwind 4 (bez `tailwind.config`, konfigurace v `src/index.css`), shadcn
  `base-nova` nad `@base-ui/react`, ikony `lucide-react`.
- **Design livelife** (`livelife-design/` = podklad a mockupy). V kódu:
  `src/styles/tokens.css` (barvy podle motivu), `shadcn.css` (mapování),
  `theme.css` (`@theme` statické hodnoty + `@theme inline` barvy). Barvy jen přes tokeny (`bg-canvas`,
  `text-ink`, `border-spk1-border`…), žádné `slate-*`. Motiv řídí
  `data-theme` na `<html>` (výchozí tmavý, `useTheme`), varianta `dark:`
  na něj reaguje. Sklo (utilita `glass`) jen na hlavičce, docku a kartách na
  Využití; bubliny přepisu zůstávají plné kvůli čitelnosti (průsvitné se
  zkoušely 2026-10-11, rozdíl skoro nebyl vidět). Režim slabého signálu
  (`data-signal="low"`) mění sklo na plné pozadí. Vědomé odchylky od
  `IMPLEMENT.md`: bez localStorage, bez „Ve frontě“ (appka nemá frontu
  textu), bez blikajícího kurzoru, nefinální text `ink-partial` (výraznější
  než `ink-muted`), výraznější okraje mluvčích, bez dělení karty na odstavce, slider filtru ukazuje dB na škále
  noise gate.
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
- `.clinerules` je původní soubor z Clinu a **zčásti zastaralý** (tvrdí, že
  v projektu nemá být DB ani migrace, nezná noise gate ani režim slabého
  signálu). Tento soubor má přednost. Komentáře v kódu na něj odkazují
  jako na „.clinerules section N“.

## Probrané nápady (neimplementováno)

Nejsou to rozhodnutí, jen podklad pro další ladění.

- Vyhlazení diarizace v UI: krátký úsek jiného mluvčího mezi dvěma úseky
  stejného mluvčího přilepit k okolí (riziko: ztratí se krátké „jo“ od
  druhého člověka).
- Zlepšit režim slabého signálu: Opus místo μ-law (nutno ověřit podporu
  `AudioEncoder` v Safari a přijetí Sonioxem).
- WebSocket přesunout z hlavního vlákna do Web Workeru (nižší jitter při
  překreslování dlouhého přepisu).
- Soniox `context` (jména, termíny) se zamítlo: uživatel mluví pokaždé s
  někým jiným. Dávalo by smysl jen pro opakující se slova z jeho oboru.
