livelife – PWA (React + Vite + Tailwind 4) pro iPhone 16 Pro na živý přepis češtiny s rozlišením mluvčích. Styl Liquid Glass (iOS 26): sklo jen na plovoucí vrstvě, obsah je plný a čitelný. Tenhle design odpovídá aplikaci k 28. 12. 2026.

## Obrazovka
1. Hlavička: vlevo pilulka se znakem a `livelife`, vpravo jen ozubené kolo. Všechno, co se mění málo, je pod ním: potlačení šumu, striktní čeština, velikost kousku zvuku, slabý signál, tmavý režim, Moje slova, Využití a odhlášení.
2. Karty přepisu přes celou šířku – nejdůležitější část. Mluvčí = barevný okraj karty a malé „id N“. Žádná jména ani časy.
3. Dock: nahoře citlivost s ukazatelem hlasitosti a číslo latence, dole velikost písma, mluvčí a Start/Stop.

Design ukazuje hlavní obrazovku. Aplikace má navíc Moje slova, Využití a přihlášení, ty tu zatím nejsou.

## Pravidla, která platí
- V docku je jen to, co je potřeba během rozhovoru. Nic dalšího do něj nepřidávat.
- Stop nesmí uhýbat: ovladače v docku mají pevnou velikost, i když se v nich mění číslo.
- Otevřený je vždy nejvýš jeden panel (nastavení, nebo mluvčí). Zavře ho Start i klepnutí na přepis.
- Výběr mluvčích je občasná věc: jedno tlačítko, žádný stálý řádek štítků. Bez filtru je na něm ikona, se skrytým mluvčím „2/7“, nikdy text „Všichni“.
- Položky v nastavení nemají vysvětlující popisky a nic se nesbaluje.
- Nastavení se neukládá, po obnovení stránky je všechno výchozí. Výchozí motiv je tmavý.
- Přepis se čte od konce, nejnovější text je dole nad dockem.

## Barva
- `canvas` / `ink` / `ink-muted`; hlavní akce `brand` + `on-brand`; značka v textu `brand-ink`.
- Průběžný text v kartě je `ink-partial`, jen o stupeň slabší než potvrzený `ink`. Čte se nejvíc, `ink-muted` na něj nepoužívat.
- Mluvčích je 10 barev: karta `card-bg` s okrajem `spkN-border` 1,5 px. Žádné barevné výplně karet.
- `live` = nahrávání a chyby. `warn` / `warn-ink` = upozornění: štítky pod hlavičkou, tečka 10 px na tlačítku (změněné nastavení, mluví někdo skrytý), poznámka v nastavení. Jinde nepoužívat.

## Sklo a tvar
- Sklo: `glass` + `glass-sheen` + `blur-glass` + `glass-edge` + `glass-shadow`. Jen hlavička, nastavení, štítky a dock. Ovladače uvnitř skla mají `glass-strong`.
- Karty přepisu zůstávají plné, průsvitné se zkoušely a nepomohly.
- Pod sklem svítí tři skvrny: `glow-mint` vlevo, `glow-blue` vpravo dole, `glow-warm` v levém dolním rohu. Horních 160 px je čisté plátno.
- Slabý signál: sklo → `surface-solid`, bez blur, stínů a skvrn.
- Rohy docku jsou soustředné s displejem: `screen-radius` → `dock-radius` → `dock-inner-radius`. Karty a nastavení `radius-lg`, skupiny v nastavení `radius-sm`, ovladače `radius-pill`.
- Tlačítka: hlavička 44 px, dock 48 px. Fokus 3 px `focus` s odstupem 3 px.

## Písmo
Systémové SF: `sans` na text, `rounded` na název, nadpis prázdného stavu a A/A. Přepis 19 px s řádkováním 1,42, uživatel mění 15–27 px po 2 px.

## Ikony
`lucide-react`, 24 px mřížka, tah 2 px (malé a výrazné 2,4 px), `currentColor`. V tlačítkách 22 px, ve Start/Stop a v nastavení 20 px, ve štítcích 16 px.

## Pohyb
Ukazatel hlasitosti plynule 90 ms, stisk Startu zmenšení na 98 %. Žádný blikající kurzor ani pulzování.

## PWA
`viewport-fit=cover`, status bar `black` (iOS kreslí vlastní černý pruh a stránka začíná pod ním; `black-translucent` rozmazával ikony v hlavičce). Okraje z `env(safe-area-inset-*)`, aspoň 12 px. `theme-color` `#0a0c0f` / `#eef1f3`, motiv `data-theme` na `<html>`. Ikona na ploše je jedna, tmavá, a webový manifest aplikace záměrně nemá.
