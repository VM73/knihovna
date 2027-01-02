# Knihovna

Rodinný soupis domácích knih. Webová appka pro iPhone a počítač, běží na GitHub Pages a data má v Supabase.

- Appka: https://vm73.github.io/knihovna/ (jen pro přihlášené členy)
- Ukázka s vymyšlenými knihami: https://vm73.github.io/knihovna/?demo=1

Repo je veřejné. Nepatří do něj seznam knih, zálohy, fotky polic, jména, e-maily, názvy skutečných míst ani klíče.

## Co umí

- **Přidání knihy:** fotkou police (hřbety přečte AI a seznam se před uložením zkontroluje), čárovým kódem, opsaným ISBN nebo ručně. Údaje podle ISBN doplní Knihovny.cz.
- **Soupis:** hledání podle názvu, autora, ISBN a čísla, filtry, řazení, pohled Seznam a Police.
- **Umístění:** místo, místnost, regál a police, hromadný přesun více knih.
- **Počítač od šířky 1024 px:** tabulka, úprava v řádku, hromadné změny, víc fotek polic najednou, USB čtečka kódů.
- **Záloha:** celý soupis v jednom souboru a připomínka po 30 dnech.

Prodej appka neřeší, je odložený.

## Instalace

**iPhone:** otevři adresu appky v Safari, klepni na Sdílet, vyber Přidat na plochu a potvrď. Appku pak spouštěj z plochy a přihlas se v ní znovu, Safari a ikona na ploše mají oddělená data. Když se ikona po změně neobnoví, odeber ji z plochy a přidej znovu.

**Počítač:** otevři adresu v Edge nebo Chromu a v adresním řádku klikni na ikonu instalace. Appka se otevře ve vlastním okně. Funguje i bez instalace.

Novou verzi si appka stáhne sama při dalším otevření s připojením. Číslo verze je dole v Nastavení.

## Záloha a obnova

**Záloha:** Nastavení, Stáhnout zálohu, Uložit soubor. Soubor `knihovna-zaloha-RRRR-MM-DD.json` ulož mimo zařízení. Jsou v něm místa, místnosti, žánry a knihy, nejsou v něm členové ani fotky. Obsahuje celý soupis, proto nepatří do repa, `.gitignore` ho vynechává.

Nastavení ukazuje datum poslední zálohy z tohoto zařízení. Připomínka se objeví na obrazovce Knihy, když je záloha starší než 30 dní a soupis se od ní změnil. Každé zařízení si pamatuje jen vlastní zálohy.

**Kontrola souboru** na počítači, po `npm install`:

```powershell
npm run over-zalohu -- "C:\cesta\knihovna-zaloha-2027-01-02.json"
```

Skript zálohu obnoví do dočasné databáze v paměti, vypíše jen výsledek a počty a nic nikam neposílá.

**Obnova** je ruční a dělá ji jen správce: postup je na začátku souboru `sql/obnova_zalohy.sql`. Soupis musí být prázdný. Obnova proběhne celá, nebo vůbec. Počítá se stejným projektem Supabase, ve kterém účty členů pořád jsou.

## Přidání člena

Přidává jen správce, mimo appku:

1. V Supabase v části Authentication založ účet s e-mailem a heslem.
2. V SQL Editoru přidej do tabulky `knihovna.clenove` řádek s id účtu (`user_id`) a jménem (`jmeno`).
3. Nový člen se přihlásí. Bez řádku v tabulce účet nic neuvidí.

SQL se skutečnými údaji patří do `sql/lokalni/`, která je mimo git.

## Nastavení serveru

- **Databáze:** schéma `knihovna`, migrace `sql/001_init.sql` a `sql/002_fotka_police.sql`, ke každé je rollback. Schéma musí být v Exposed schemas.
- **Edge Function:** `supabase/functions/knihovna-cti-polici`, nasazuje se s `verify_jwt = false`, přihlášení i členství ověřuje sama. Čtení je nejvýš 40 za den pro celou rodinu.
- **Secrets (jen názvy):** `KNIHOVNA_ANTHROPIC_API_KEY` v Supabase a stejný název v místním `.env` pro zkoušky ve složce `scripts`. Klíč `sb_publishable_…` v kódu je veřejný, data chrání práva v databázi.

## Testy

```powershell
npm install
```

```powershell
npm test
```

Potřebují Node, Chrome, Edge a WebKit z Playwrightu (`npx playwright install webkit`). Běží proti náhradě Supabase a na skutečný projekt se nedostanou, AI se nevolá. Části jdou pustit zvlášť: `test:node`, `test:chrome`, `test:edge`, `test:rychlost`, `test:iphone`.

## Nasazení

1. Zvyš `VERZE` v `api.js` a `CACHE` v `sw.js`.
2. Pusť celou sadu testů.
3. Push do `main` = nasazení na GitHub Pages. Rozpracované změny patří do větve `rozpracovano`.
4. V Nastavení na webu zkontroluj číslo verze.

Migrace a Edge Function se nasazují zvlášť, ručně. Rozhodnutí a stav projektu jsou v `CLAUDE.md`, náklady v `NAKLADY.md`.
