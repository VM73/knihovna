# Knihovna – poznámky pro Claude Code

Rodinný soupis domácích knih: PWA na GitHub Pages, data v Supabase. Pravidla: `VM73/pravidla` v2 + skill `vyvoj-appky-zaklad`.

**Repo je veřejné.** Nikdy sem nepatří fotky polic, seznam knih, jména rodiny, názvy skutečných míst ani klíče. Ukázková data jsou vymyšlená.

## Stav (2. 1. 2027)

- Etapa 0 (průzkum) a etapa 1 (ověření rizik) jsou uzavřené.
- **Databáze hotová:** migrace 001 spuštěná 1. 1. 2027 (`20270101195835`, `knihovna_001_init`), znovu ji nespouštět. Schéma `knihovna` je v Exposed schemas. V `knihovna.clenove` je 1 člen, druhý chybí; přidává ho vlastník přes `sql/lokalni/001b_pristup.sql` (mimo git).
- **Etapa 2, body 2 a 3 plánu nasazené 1. 1. 2027 (`ade59de`, verze 2):** přihlášení, kostra, místa, místnosti, ruční přidání, detail, záloha. Push do `main` = nasazení, vždy až po potvrzení vlastníkem.
- Web: https://vm73.github.io/knihovna/, ukázka `?demo=1`, pokusná stránka z etapy 1 na `/pokus.html`.
- Záloha z iPhonu je vyzkoušená a zkontrolovaná (1. 1. 2027). Oprava obnovy je v `main` (`7741347`).
- **Etapa 3, čárový kód, splněná 1. 1. 2027 (verze 3 na webu).** Vlastník přidal na iPhonu 10 skutečných knih, funguje i opsané desetimístné ISBN.
- **Etapa 4, fotka police, splněná 2. 1. 2027 (verze 5 na webu).** Zkouška na iPhonu: 12 z 12 čitelných hřbetů přečteno správně a uloženo.
- **Verze 6 je na webu od 2. 1. 2027 (`e5de2d7`):** hledání, filtry, řazení, hromadný přesun, upozornění na chybějící místnost. Bez migrace.
- **Prompt „jen hlavní řada“ je nasazený od 2. 1. 2027:** funkce `knihovna-cti-polici` verze 3, shodná s repem, bez přihlášení vrací 401. Přes appku se skutečnou fotkou zatím neběžela.
- **Verze 7 je na webu od 2. 1. 2027 (`1c63d6c`):** pohled Police, náhradní obálky, správa žánrů, filtr autor, nakladatel, jazyk a bez ISBN. Bez migrace, Edge Function beze změny. Na iPhonu neběžela.
- **Stavba etapy 2 je hotová, zbývá zkouška dvou účtů** (druhého člena přidává vlastník).
- **Verze 9 je na webu od 2. 1. 2027 (`44fcb4b`):** fotky polic na počítači, poslední část etapy 2. Bez migrace, Edge Function beze změny. Pod 1024 px je vzhled shodný s verzí 8 (104 snímků na pixel).
- **Verze 8 je na webu od 2. 1. 2027 (`738299b`):** rozložení pro počítač od 1024 px. Bez migrace, Edge Function beze změny. Pod 1024 px je vzhled shodný s verzí 7 (104 snímků na pixel).
- **Migrace 002 běžela 1. 1. 2027 ručně v SQL Editoru**, proto není v historii migrací. Znovu ji nespouštět. Ověřeno čtením databáze.
- **Edge Function `knihovna-cti-polici`** je nasazená s `verify_jwt = false`, secret `KNIHOVNA_ANTHROPIC_API_KEY` vložil vlastník.
- Podrobné zadání (`ZADANI.md`), plán etapy 2 a souhrny (`_pro_chat/`) a návrh obrazovek (`navrh/`) jsou jen lokálně, mimo git.

### Výsledek etapy 1

| Kritérium | Výsledek |
| --- | --- |
| 1. AI čte police, aspoň 66 ze 71 čitelných knih, žádná vymyšlená | splněno: Sonnet 5.6 71 ze 71, Haiku 5.5 68 ze 71 |
| 2. Porovnání modelů | Sonnet asi 0,47 Kč a 9 s za fotku, Haiku 0,04 Kč a 12 s |
| 3. Skener na iPhonu přečte 5 z 5 kódů | definitivně splněno v Safari i z plochy, všechna ISBN odpovídají skutečným knihám |
| 4. Knihovny.cz z GitHub Pages na iPhonu | splněno v Safari i z plochy |

### Zkouška promptu „jen hlavní řada“ (2. 1. 2027)

**Platné znění, 2. kolo:** přidané pravidlo, že knihy stojící za komínem ležatých knih nebo za opřenou knihou jsou zadní řada. 4 fotky, každá jednou, 2,11 Kč. Všech 49 povinných knih (15, 11, 12 a 11), nic navíc, zadní řada ani sousední police v seznamu nejsou. Na jedné fotce je o 1 nečitelnou víc, což chat přijal. Dvě fotky jen s hlavní řadou s tímhle zněním neběžely, v 1. kole byly v pořádku.

**1. kolo, bez tohoto pravidla:** 6 fotek z etapy 1, každá jednou, Sonnet 5.6, 2,86 Kč. Zadní řada je na 3 fotkách, sousední police s knihami na 4, aspoň jedno z toho na 5 ze 6.

- Splněno: všech 71 povinných knih hlavní řady je v seznamu, sousední police není v seznamu na žádné fotce, na dvou fotkách ze tří je zadní řada vynechaná.
- **Nesplněno:** na fotce, kde je vpředu komín ležatých knih a slovník a za nimi stojí druhá řada, vypsal model 8 položek ze zadní řady (4 z nich gramodesky) a 5 dalších započítal do nečitelných. Na jedné další fotce vyšly 2 nečitelné místo 1, původ druhé není jasný.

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
- **Jazyk z Knihovny.cz:** pole `languages` vrací API u běžných (MARC) záznamů prázdné, i když jazyk v jejich indexu je (ovladač čte `language`, index má `language_display_mv`). Není to chyba appky. Jazyk se neodhaduje, zůstává prázdný.
- **Fotka police:** jedno volání AI na fotku, samo se nic neopakuje. Stejnou fotku pozná podle otisku a podruhé ji neplatí. Strop 40 čtení za den a vypršení rezervace po 5 minutách jsou v databázi (`rezervuj_cteni`). Fotka zůstává jen v telefonu (IndexedDB) a po uložení se smaže.
- **Seznam z fotky** je od přečtení v tabulce `skeny`. Uloží se celý najednou funkcí `uloz_sken`, opakované uložení nic nepřidá. Shoda s knihou v soupisu se musí rozhodnout: další kus, přeskočit, jiná kniha.
- **Bez migrace 002** appka fotku police neukáže a zbytek funguje, takže verze 4 smí na web i dřív.
- **Edge Function** se nasazuje s `verify_jwt = false`, přihlášení i členství ověřuje sama. Pořadí: migrace 002, secret, funkce, zkouška.
- **Dotazy na Knihovny.cz:** nejvýš 20 na zařízení, než odpoví provozovatel. Knihy z fotek se do té doby ukládají bez doplněných údajů. Jdou po jednom s pauzou 0,7 s, po 403, 418 a 429 se appka na 30 minut odmlčí. Posledních 200 odpovědí je v zařízení, odhlášení je smaže, počítadlo ne.
- **Klient Supabase ve funkci:** hlavička v `global.headers` musí být `Authorization` s velkým A. S malým přidá supabase-js pro auth vlastní, odejde `Bearer X, Bearer X` a `getUser` selže. Nastavení je jen v `klient.ts`, hlídá ho `tests/klient.test.mjs` skutečným klientem proti serveru, který zdvojenou hlavičku odmítne. Proč funkce odmítla přihlášení, je v jejím logu (krátká platnost tokenu, nebo kód z `getUser`).
- **Obrazovka Přidat:** první je karta Fotka police, pod ní rozpracované police. Jediný výběr umístění je v té kartě a platí i pro skener a ISBN. Spuštěný skener appka sama odroluje do záběru.
- **Fotka police čte jen hlavní řadu** vpředu na jedné polici. Zadní řada, sousední police a useknuté knihy se vynechají a nehlásí, výjimka je useknutá kniha z hlavní řady s čitelným názvem (`castecne`). Knihy stojící za komínem ležatých knih nebo za opřenou knihou jsou zadní řada, i když jdou přečíst. Hodnotu `druha_rada` ze starších záznamů appka neukazuje.
- **Bez místnosti** appka u fotky police upozorní předem a uloží až po potvrzení.
- **Seznam knih:** hledání, filtr i řazení běží jen v telefonu nad načtenými daty. Místo a místnost filtru jsou totéž co výběr v záhlaví. Hledání a filtr drží do zavření appky nebo odhlášení, řazení se pamatuje. Autor se řadí podle posledního slova před čárkou (příjmení).
- **Pohled Police / Seznam:** pamatuje se v zařízení, výchozí je Seznam. Hledání a výběr ukážou vždy seznam, uloženou volbu nemění. Police se skupinuje podle místa, místnosti, regálu a police, kniha bez regálu nebo bez police je v poslední společné skupině. Na polici se řadí podle názvu a appka píše, že to není skutečné pořadí.
- **Vazba:** barvu, šířku a výšku hřbetu počítá `K.vazba` jen z názvu (bez diakritiky a velikosti písmen). Výpočet neměnit, přebarvil by celou knihovnu. Kreslí ji CSS, obrázky se neukládají, Open Library není zapojená. Písmo hřbetu 17 až 13 px, pak tři tečky.
- **Filtr autor a nakladatel:** píše se, platí ale jen hodnota, která v soupisu je. Nedopsaný text appka potichu nepoužije, řekne si o výběr. Autoři v jednom poli se dělí čárkou, filtr najde i spoluautora.
- **Žánry:** tabulka nemá `upraveno`, souběh hlídá podmínka na původní název nebo pořadí. Počet knih se před smazáním načte ze serveru a těsně před smazáním ověří znovu, mezi tím ověřením a smazáním zůstává zlomek sekundy. Smazání vyprázdní žánr v databázi (`on delete set null`) a tím změní i `upraveno` knih, appka proto potom načítá data znovu.
- **Hromadný přesun:** mění se jen to, co uživatel vybere, ostatní pole se neposílají. Prázdné nebo různé pole znamená „Beze změny“, maže jen výslovné „Vymazat“. Potvrzení vypíše všechna čtyři pole a u kolika knih se co vymaže. Změna místa bez místnosti místnost vymaže (patří k původnímu místu), regál a police zůstanou; knihy, které na cílovém místě už jsou, o místnost nepřijdou a mají vlastní zápis. Jde po 30 knihách a každá má podmínku na vlastní `upraveno`. Co mezitím změnil někdo jiný, se nepřesune a appka to ukáže.
- **Počítač od 1024 px:** tři sloupce na jedné obrazovce, řídí to `SIROKY` v `pocitac.js` a `@media (min-width: 1024px)` v `app.css`. Pod 1280 px se detail otevře přes tabulku. Filtry platí hned, pohled Police / Seznam se tu nepoužívá (obojí je vidět naráz). Adresa `#/kniha/…` otevře stejnou obrazovku s detailem. Řazení tabulky se pamatuje zvlášť.
- **Úprava v řádku** používá stejný formulář, kontrolu i souběh jako telefon (`F.radek`). Rozepsanou úpravu přežije hledání, filtr, změna místa i zúžení okna; zavření, šipka a jiná kniha se nejdřív zeptají.
- **Hromadná změna na počítači** je přesun rozšířený o žánr, stav a prodej (`M.vse`), pravidla jsou stejná. Prodej nejde vymazat, v databázi je povinný. Na telefonu zůstává jen přesun.
- **USB čtečka:** píše do hledání (i když v něm není kurzor) nebo do pole ISBN v Přidat. Znaky z české klávesnice (`+ěščřžýáíé`) se převedou na číslice jen tehdy, když jich je přesně 10 nebo 13. Karta skeneru je na počítači s myší schovaná.
- **Fotky polic na počítači** (`fotky.js`): placené čtení spustí jen tlačítko „Přečíst“ s počtem a cenou, platí to i pro „Dofotit“ v kontrole od 1024 px. Čte se po jedné, první chyba frontu zastaví, další pokus je nové potvrzení. Neodeslané fotky jsou jen v paměti a zavřením okna zmizí. Přečtené seznamy jsou v tabulce `skeny`.
- **Zbývající čtení** appka počítá z `knihovna.spotreba_ai` od pražské půlnoci (`K.pulnoc`), člen ji smí číst. `STROP_CTENI` ve `fotky.js` je jen k zobrazení, strop hlídá `rezervuj_cteni`. Když změníš jedno, změň i druhé. Když se počet nepodaří zjistit, nejde nic odeslat.
- **HEIC** se pozná podle obsahu souboru. Převodní knihovna se nepřidává, appka řekne, ať se fotka uloží jako JPG.
- **Umístění v tabulce** má nejvýš dva řádky (místo a místnost, regál a police), dlouhé se zkrátí a celé je v popisku. Co je vybrané vlevo, se neopakuje.
- **Skener v appce:** `.wasm` se stahuje až při spuštění skeneru, proto není v `SHELL` v `sw.js`. Fotoaparát zůstává zapnutý mezi knihami, vypne ho odchod, pozadí nebo minuta nečinnosti.
- **Umístění při přidávání** se drží, dokud uživatel nezmění výběr v záhlaví. Úprava ani přesun jiné knihy ho nemění.

## Soubory

- `scripts/cti_polici.py`: lokální zkouška čtení polic. `--odhad` nic neposílá. Klíč je v `.env` (`KNIHOVNA_ANTHROPIC_API_KEY`), výsledky jdou do `vysledky/`, obojí mimo git.
- `supabase/functions/knihovna-cti-polici/`: `jadro.ts` (celá logika, testuje se v Node), `klient.ts` (nastavení klienta Supabase), `index.ts` (připojení k Supabase a AI). `PROMPT` a `SCHEMA` musí být stejné jako v `cti_polici.py`.
- `PRAVIDLA_ETAPA4` v `cti_polici.py`: jedno **neotestované** pravidlo (gramodesky, CD a DVD jen jako upozornění), v promptu není.
- `index.html`, `app.css`, `app.js` (obrazovky), `api.js` (přihlášení, data, číslo verze), `vypocty.js` (čisté funkce), `demo.js` (`?demo=1`, vymyšlené knihy bez Supabase), `knihovny.js` (hledání, paměť odpovědí, počítadlo), `skener.js` (fotoaparát a čtečka), `fotka.js` (zmenšení bez polohy, úložiště v telefonu), `police.js` (čtení, kontrola a uložení police), `fotky.js` (víc fotek najednou na počítači), `hrbety.js` (pohled Police, hřbety, obálky), `pocitac.js` (rozložení od 1024 px, tabulka, úprava v řádku, klávesy), `seznam.js` (seznam knih, filtr, výběr, hromadný přesun), `zanry.js` (správa žánrů), `isbn.js`, `sw.js`. Při vydání zvýšit `VERZE` v `api.js` i `CACHE` v `sw.js`.
- `pokus.html`, `pokus.js`: pokusná stránka z etapy 1 (skener, Knihovny.cz).
- `vendor/`: čtečka kódů a supabase-js 2.121.0, `fonts/`: EB Garamond a Alegreya Sans, vše s licencemi.
- `?debug=1` ukáže log. Nepatří do něj e-maily, tokeny ani názvy knih.
- Testy: `npm test` (Node, Chrome, Edge, iPhone 13 a iPhone 14 Pro Max 430 × 932), jen proti náhradě Supabase (`tests/supabase-mock.mjs`), do skutečné databáze nic nezapisují. Spojení na `*.supabase.co` mají prohlížeče v `playwright.config.mjs` zakázané (Chrome a Edge `--host-resolver-rules`, WebKit neexistující proxy), protože požadavek rozdělaný při zavření stránky náhradu mine. Zákaz nerušit. WebKit pouštět samostatně a v jednom procesu, víc najednou se na Windows zasekává. Výřez nahoře umí podvrhnout jen Chrome, zkouší ho `tests/vyrez.spec.mjs`. Rozložení od 1024 px zkouší `tests/pocitac.spec.mjs` a `tests/fotky.spec.mjs` v projektech `pc…` a `edge…` (1024, 1279, 1280, 1920), ostatní testy čekají telefonní rozložení a jdou nejvýš do 1023 px. Rychlost s 1000 knihami v tabulce (`tests/rychlost.spec.mjs`) běží jen samostatně, `npm run test:rychlost`. Limit 400 ms nezvyšovat.

## Další kroky

Pořadí změnil vlastník 1. 1. 2027, rychlé přidávání knih jde dřív. Čísla etap zůstávají.

1. Fotka police s novým promptem na iPhonu, nejlíp police se zadní řadou.
2. Hromadný přesun vyzkoušet na iPhonu na skutečných knihách.
3. Verzi 7 vyzkoušet na iPhonu. Verzi 8 vyzkoušet na počítači se skutečnou USB čtečkou. Verzi 9 vyzkoušet na počítači se 2 až 3 skutečnými fotkami.
4. Zkouška dvou účtů, tím se etapa 2 uzavře.
5. Etapa 5: prodej. Začít až na pokyn vlastníka.
6. Etapa 6: dokončení.

Plány jsou v `_pro_chat/posledni.md`.

Na vlastníkovi: přidat druhého člena, odeslat dotaz Knihovny.cz.
