# Knihovna – poznámky pro Claude Code

Rodinný soupis domácích knih: PWA na GitHub Pages, data v Supabase. Pravidla: `VM73/pravidla` v2 + skill `vyvoj-appky-zaklad`.

**Repo je veřejné.** Nikdy sem nepatří fotky polic, seznam knih, jména rodiny, názvy skutečných míst ani klíče. Ukázková data jsou vymyšlená.

## Stav (1. 1. 2027)

- Etapa 0 (průzkum) a etapa 1 (ověření rizik) jsou uzavřené.
- **Databáze hotová:** migrace 001 spuštěná 1. 1. 2027 (`20270101195835`, `knihovna_001_init`), znovu ji nespouštět. Schéma `knihovna` je v Exposed schemas. V `knihovna.clenove` je 1 člen, druhý chybí; přidává ho vlastník přes `sql/lokalni/001b_pristup.sql` (mimo git).
- **Etapa 2, body 2 a 3 plánu nasazené 1. 1. 2027 (`ade59de`, verze 2):** přihlášení, kostra, místa, místnosti, ruční přidání, detail, záloha. Push do `main` = nasazení, vždy až po potvrzení vlastníkem.
- Web: https://vm73.github.io/knihovna/, ukázka `?demo=1`, pokusná stránka z etapy 1 na `/pokus.html`.
- Záloha z iPhonu je vyzkoušená a zkontrolovaná (1. 1. 2027). Oprava obnovy je v `main` (`7741347`).
- **Etapa 3, čárový kód (verze 3), hotová jen ve větvi `rozpracovano`, nenasazená.** Na skutečném iPhonu ještě nezkoušená. Push až po potvrzení vlastníkem.
- Podrobné zadání (`ZADANI.md`), plán etapy 2 a souhrny (`_pro_chat/`) a návrh obrazovek (`navrh/`) jsou jen lokálně, mimo git.

### Výsledek etapy 1

| Kritérium | Výsledek |
| --- | --- |
| 1. AI čte police, aspoň 66 ze 71 čitelných knih, žádná vymyšlená | splněno: Sonnet 5.6 71 ze 71, Haiku 5.5 68 ze 71 |
| 2. Porovnání modelů | Sonnet asi 0,47 Kč a 9 s za fotku, Haiku 0,04 Kč a 12 s |
| 3. Skener na iPhonu přečte 5 z 5 kódů | definitivně splněno v Safari i z plochy, všechna ISBN odpovídají skutečným knihám |
| 4. Knihovny.cz z GitHub Pages na iPhonu | splněno v Safari i z plochy |

## Rozhodnutí

- **Model:** `claude-sonnet-5-6`, jedno volání na fotku, bez opakování.
- **Nakladatel** se bere z Knihovny.cz. Ze hřbetu je jen pomůcka do dotazu.
- **Obálky:** vlastní fotka, jinak náhradní obálka. Open Library je jen doplněk.
- **Přístup:** vlastní tabulka `knihovna.clenove` a funkce `knihovna.smi()`. Tabulka `profily` v osobním projektu není. Členy přidává jen vlastník, mimo appku.
- **Knihovny.cz:** hledat po jedné knize na pokyn uživatele. Ochranu proti robotům neobcházet, při zastavení nabídnout ruční zadání. Než odpoví provozovatel, jen ruční zkoušky.
- **Skener:** soubor `.wasm` se ve WebKitu v testech občas zasekl (4 z 80), příčina neznámá. Proto limit 10 s a jedno opakování.
- **Cache:** adresu `vm73.github.io` sdílí víc appek, service worker smí mazat jen vlastní cache (prefix `knihovna-`).
- **Supabase:** bez `service_role`, migrace se spouští až po kontrole a potvrzení vlastníkem.
- **Dashboard, Data API:** nepoužívat přepínače „Exposed tables“, „Exposed functions“ ani „Automatically expose new tables“. Mění práva v databázi a ta se u Knihovny řídí jen migracemi.
- **Ukládání:** změna místa posílá vždy i místnost; prázdné pole je `null`; `update` a mazání knihy mají podmínku na původní `upraveno` jako text (`Date` ztratí mikrosekundy). Id nové knihy vzniká v appce, aby ji opakované uložení po výpadku nezdvojilo.
- **Záloha:** JSON ze čerstvě načtených dat; když počet nesedí s databází, soubor nevznikne. Obnova jen ručně vlastníkem podle `sql/obnova_zalohy.sql`.
- **Skutečné knihy:** před první z nich smazat zkušební knihu a vynulovat číslování přes `sql/vynulovani_cislovani.sql` (první bude K0001). Soubor se zastaví při víc než 1 knize. Spouští se až po kontrole v chatu, zatím nespuštěno.
- **Dotazy na Knihovny.cz:** nejvýš 20 na zařízení, než odpoví provozovatel. Jdou po jednom s pauzou 0,7 s, po 403, 418 a 429 se appka na 30 minut odmlčí. Posledních 200 odpovědí je v zařízení, odhlášení je smaže, počítadlo ne.
- **Skener v appce:** `.wasm` se stahuje až při spuštění skeneru, proto není v `SHELL` v `sw.js`. Fotoaparát zůstává zapnutý mezi knihami, vypne ho odchod, pozadí nebo minuta nečinnosti.
- **Umístění při přidávání** se drží, dokud uživatel nezmění výběr v záhlaví. Úprava ani přesun jiné knihy ho nemění.

## Soubory

- `scripts/cti_polici.py`: lokální zkouška čtení polic. `--odhad` nic neposílá. Klíč je v `.env` (`KNIHOVNA_ANTHROPIC_API_KEY`), výsledky jdou do `vysledky/`, obojí mimo git.
- `PRAVIDLA_ETAPA4` ve stejném skriptu: dvě **neotestovaná** pravidla do promptu (useknuté knihy ze sousední police vynechat; gramodesky, CD a DVD jen jako upozornění).
- `index.html`, `app.css`, `app.js` (obrazovky), `api.js` (přihlášení, data, číslo verze), `vypocty.js` (čisté funkce), `demo.js` (`?demo=1`, vymyšlené knihy bez Supabase), `knihovny.js` (hledání, paměť odpovědí, počítadlo), `skener.js` (fotoaparát a čtečka), `isbn.js`, `sw.js`. Při vydání zvýšit `VERZE` v `api.js` i `CACHE` v `sw.js`.
- `pokus.html`, `pokus.js`: pokusná stránka z etapy 1 (skener, Knihovny.cz).
- `vendor/`: čtečka kódů a supabase-js 2.121.0, `fonts/`: EB Garamond a Alegreya Sans, vše s licencemi.
- `?debug=1` ukáže log. Nepatří do něj e-maily, tokeny ani názvy knih.
- Testy: `npm test` (Node, Chrome, iPhone), jen proti náhradě Supabase (`tests/supabase-mock.mjs`), do skutečné databáze nic nezapisují. WebKit pouštět samostatně a v jednom procesu, víc najednou se na Windows zasekává.

## Další kroky

Pořadí změnil vlastník 1. 1. 2027, rychlé přidávání knih jde dřív. Čísla etap zůstávají.

1. Etapa 3: zkontrolovat a nasadit verzi 3, vynulovat číslování, na iPhonu přidat skenem 10 skutečných knih a zkontrolovat údaje. Obálky z Open Library přijdou s náhradními obálkami.
2. Etapa 4: fotka police. Jen návrh, stavět až po schválení etapy 3. Otestovat obě nová pravidla promptu.
3. Zbytek etapy 2: hledání, police, filtry, náhradní obálky, správa žánrů, počítač.
4. Etapa 5: prodej.
5. Etapa 6: dokončení.

Plány jsou v `_pro_chat/posledni.md`.

Na vlastníkovi: potvrdit nasazení verze 3, přidat druhého člena, odeslat dotaz Knihovny.cz.
