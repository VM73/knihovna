# Knihovna – poznámky pro Claude Code

Rodinný soupis domácích knih: PWA na GitHub Pages, data v Supabase. Pravidla: `VM73/pravidla` v2 + skill `vyvoj-appky-zaklad`.

**Repo je veřejné.** Nikdy sem nepatří fotky polic, seznam knih, jména rodiny, názvy skutečných míst ani klíče. Ukázková data jsou vymyšlená.

## Stav (1. 1. 2027)

- Etapa 0 (průzkum) a etapa 1 (ověření rizik) jsou uzavřené.
- Na https://vm73.github.io/knihovna/ běží jen pokusná stránka z etapy 1 (`index.html`, `isbn.js`, `pokus.js`). Databáze ještě nemá nic.
- Podrobné zadání (`ZADANI.md`), návrh obrazovek (`navrh/`) a souhrny (`_pro_chat/`) jsou jen lokálně, mimo git.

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

## Soubory

- `scripts/cti_polici.py`: lokální zkouška čtení polic. `--odhad` nic neposílá. Klíč je v `.env` (`KNIHOVNA_ANTHROPIC_API_KEY`), výsledky jdou do `vysledky/`, obojí mimo git.
- `PRAVIDLA_ETAPA4` ve stejném skriptu: dvě **neotestovaná** pravidla do promptu (useknuté knihy ze sousední police vynechat; gramodesky, CD a DVD jen jako upozornění).
- `vendor/`: čtečka kódů s licencemi.
- Testy: `npm test` (ISBN v Node, stránka v Playwrightu: iPhone 13, Pixel 7, 320–1280 px).

## Další kroky

1. Etapa 2: databáze, přihlášení, místa a místnosti, police a seznam, hledání, filtry, ruční přidání, náhradní obálky, ikona. Nejdřív schválit plán a migraci 001.
2. Etapa 3: čárový kód a výběr vydání.
3. Etapa 4: fotka police. Otestovat obě nová pravidla promptu.

Na vlastníkovi: odeslat dotaz Knihovny.cz, před etapou 2 určit, kdo dostane přístup.
