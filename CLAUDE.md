# Knihovna – poznámky pro Claude Code

Rodinný soupis domácích knih: PWA na GitHub Pages, data v Supabase. Pravidla: `VM73/pravidla` v2 + skill `vyvoj-appky-zaklad`.

**Repo je veřejné.** Nikdy sem nepatří fotky polic, seznam knih, zálohy, jména rodiny, názvy skutečných míst ani klíče. Ukázková data jsou vymyšlená.

## Stav (2. 1. 2027)

- **Na webu je verze 9** (`44fcb4b`): https://vm73.github.io/knihovna/, ukázka `?demo=1`, pokusná stránka `/pokus.html`. Push do `main` = nasazení, vždy až po potvrzení vlastníkem.
- **Verze 10 je hotová jen místně ve větvi `rozpracovano`:** poslední záloha, připomínka, kontrola zálohy, README. Bez migrace, Edge Function beze změny.
- **Etapy:** 0, 1, 3 a 4 splněné. Stavba etapy 2 hotová, zbývá zkouška dvou účtů. Etapa 5 (prodej) odložená. Etapa 6 (dokončení) je verze 10.
- **Databáze:** migrace 001 (`20270101195835`) i 002 běžely 1. 1. 2027, znovu je nespouštět. 002 běžela ručně v SQL Editoru, proto není v historii migrací. Schéma `knihovna` je v Exposed schemas.
- **Na iPhonu vyzkoušené:** záloha, skener a opsané ISBN (10 knih), Knihovny.cz v Safari i z plochy, fotka police (12 z 12 čitelných hřbetů).
- **Členové:** v `knihovna.clenove` je 1, druhého přidává vlastník přes `sql/lokalni/001b_pristup.sql` (mimo git).
- **Edge Function `knihovna-cti-polici`** verze 3 je shodná s repem, `verify_jwt = false`, secret `KNIHOVNA_ANTHROPIC_API_KEY` vložil vlastník.
- **Jen lokálně, mimo git:** `ZADANI.md`, `_pro_chat/` (plány a souhrny), `navrh/` (návrh obrazovek).

## Rozhodnutí

- **Model:** `claude-sonnet-5-6`, jedno volání na fotku, bez opakování.
- **Čtení polic, výsledky zkoušek:** Sonnet 71 ze 71 čitelných knih, asi 0,47 Kč a 9 s za fotku, Haiku 68 ze 71. Platný prompt „jen hlavní řada“: všech 49 povinných knih na 4 fotkách, nic navíc.
- **Nakladatel** se bere z Knihovny.cz. Ze hřbetu je jen pomůcka do dotazu.
- **Obálky:** vlastní fotka, jinak náhradní obálka. Open Library je jen doplněk.
- **Prodej je odložený (vlastník, 2. 1. 2027):** počítá s Knihobotem. Etapu 5 (fotky, export CSV a XLSX) nestavět, dokud vlastník neřekne. Pole stav, prodej a cena v databázi zůstávají, obrazovka Prodej také.
- **Přístup:** vlastní tabulka `knihovna.clenove` a funkce `knihovna.smi()`. Tabulka `profily` v osobním projektu není. Členy přidává jen vlastník, mimo appku.
- **Knihovny.cz:** hledat po jedné knize na pokyn uživatele. Ochranu proti robotům neobcházet, při zastavení nabídnout ruční zadání. Než odpoví provozovatel, jen ruční zkoušky.
- **Skener:** soubor `.wasm` se ve WebKitu v testech občas zasekl (4 z 80), příčina neznámá. Proto limit 10 s a jedno opakování.
- **Cache:** adresu `vm73.github.io` sdílí víc appek, service worker smí mazat jen vlastní cache (prefix `knihovna-`).
- **Supabase:** bez `service_role`, migrace se spouští až po kontrole a potvrzení vlastníkem.
- **Dashboard, Data API:** nepoužívat přepínače „Exposed tables“, „Exposed functions“ ani „Automatically expose new tables“. Mění práva v databázi a ta se u Knihovny řídí jen migracemi.
- **Ukládání:** změna místa posílá vždy i místnost; prázdné pole je `null`; `update` a mazání knihy mají podmínku na původní `upraveno` jako text (`Date` ztratí mikrosekundy). Id nové knihy vzniká v appce, aby ji opakované uložení po výpadku nezdvojilo.
- **Záloha:** JSON ze čerstvě načtených dat; když počet nesedí s databází, soubor nevznikne. Obnova jen ručně vlastníkem podle `sql/obnova_zalohy.sql`.
- **Poslední záloha a připomínka:** jen v zařízení (`knihovna-posledni-zaloha`: čas, počet knih, otisk soupisu, odložení), bez migrace. Zapíše se až po předání v nabídce sdílení nebo po spuštění stažení, dál prohlížeč nic neřekne. Připomínka je na Knihách po víc než 30 dnech a jen když se změnil `K.otiskSoupisu`. Ukázka sdílí s appkou úložiště, proto datum drží jen v paměti.
- **Soubory záloh** nikdy do gitu, hlídá je `.gitignore` i s příponami kopií. `npm run over-zalohu` nesmí vypsat nic z obsahu ani v chybě (ani hlášku databáze), proto má jen předem napsané texty. Skutečnou zálohu Claude neotvírá.
- **Skutečné knihy:** před první z nich smazat zkušební knihu a vynulovat číslování přes `sql/vynulovani_cislovani.sql` (první bude K0001). Soubor se zastaví při víc než 1 knize. Spouští se až po kontrole v chatu.
- **Jazyk z Knihovny.cz:** pole `languages` vrací API u běžných (MARC) záznamů prázdné, i když jazyk v jejich indexu je (ovladač čte `language`, index má `language_display_mv`). Není to chyba appky. Jazyk se neodhaduje, zůstává prázdný.
- **Fotka police:** jedno volání AI na fotku, samo se nic neopakuje. Stejnou fotku pozná podle otisku a podruhé ji neplatí. Strop 40 čtení za den a vypršení rezervace po 5 minutách jsou v databázi (`rezervuj_cteni`). Fotka zůstává jen v telefonu (IndexedDB) a po uložení se smaže.
- **Seznam z fotky** je od přečtení v tabulce `skeny`. Uloží se celý najednou funkcí `uloz_sken`, opakované uložení nic nepřidá. Shoda s knihou v soupisu se musí rozhodnout: další kus, přeskočit, jiná kniha.
- **Bez migrace 002** appka fotku police neukáže a zbytek funguje.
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
- `README.md`: instalace, záloha a obnova, přidání člena, testy a nasazení.
- `scripts/over_zalohu.mjs`: kontrola souboru zálohy (`npm run over-zalohu -- "cesta"`), obnoví ji do PGlite v paměti podle `sql/obnova_zalohy.sql`.
- `index.html`, `app.css`, `app.js` (obrazovky), `api.js` (přihlášení, data, číslo verze), `vypocty.js` (čisté funkce), `demo.js` (`?demo=1`, vymyšlené knihy bez Supabase), `knihovny.js` (hledání, paměť odpovědí, počítadlo), `skener.js` (fotoaparát a čtečka), `fotka.js` (zmenšení bez polohy, úložiště v telefonu), `police.js` (čtení, kontrola a uložení police), `fotky.js` (víc fotek najednou na počítači), `hrbety.js` (pohled Police, hřbety, obálky), `pocitac.js` (rozložení od 1024 px, tabulka, úprava v řádku, klávesy), `seznam.js` (seznam knih, filtr, výběr, hromadný přesun), `zanry.js` (správa žánrů), `isbn.js`, `sw.js`. Při vydání zvýšit `VERZE` v `api.js` i `CACHE` v `sw.js`.
- `pokus.html`, `pokus.js`: pokusná stránka z etapy 1 (skener, Knihovny.cz).
- `vendor/`: čtečka kódů a supabase-js 2.121.0, `fonts/`: EB Garamond a Alegreya Sans, vše s licencemi.
- `?debug=1` ukáže log. Nepatří do něj e-maily, tokeny ani názvy knih.
- Testy: `npm test` (Node, Chrome, Edge, iPhone 13 a iPhone 14 Pro Max 430 × 932), jen proti náhradě Supabase (`tests/supabase-mock.mjs`), do skutečné databáze nic nezapisují. Spojení na `*.supabase.co` mají prohlížeče v `playwright.config.mjs` zakázané (Chrome a Edge `--host-resolver-rules`, WebKit neexistující proxy), protože požadavek rozdělaný při zavření stránky náhradu mine. Zákaz nerušit. WebKit pouštět samostatně a v jednom procesu, víc najednou se na Windows zasekává. Výřez nahoře umí podvrhnout jen Chrome, zkouší ho `tests/vyrez.spec.mjs`. Rozložení od 1024 px zkouší `tests/pocitac.spec.mjs` a `tests/fotky.spec.mjs` v projektech `pc…` a `edge…` (1024, 1279, 1280, 1920), ostatní testy čekají telefonní rozložení a jdou nejvýš do 1023 px. Rychlost s 1000 knihami v tabulce (`tests/rychlost.spec.mjs`) běží jen samostatně, `npm run test:rychlost`. Limit 400 ms nezvyšovat.

## Další kroky

1. Verze 10: kontrola v chatu, potom push do `main`.
2. Zkouška dvou účtů, tím se etapa 2 uzavře.
3. Na iPhonu vyzkoušet fotku police se zadní řadou, hromadný přesun na skutečných knihách a pohled Police.
4. Na počítači vyzkoušet USB čtečku a 2 až 3 skutečné fotky polic.
5. Etapa 5 (prodej) jen na pokyn vlastníka.

Na vlastníkovi: přidat druhého člena, odeslat dotaz Knihovny.cz, zrušit klíč `knihovna-test`. Poslední souhrn je v `_pro_chat/posledni.md`.
