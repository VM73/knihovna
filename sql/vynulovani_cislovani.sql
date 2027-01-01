-- vynulovani_cislovani.sql – smaže zkušební knihu a vrátí číslování na začátek: první skutečná kniha bude K0001.
-- Spustit jednou, před zadáním první skutečné knihy. NESPOUŠTĚT bez kontroly v chatu. Maže natrvalo, předtím stáhnout zálohu.
-- Zastaví se a nic nezmění, když je v soupisu víc než 1 kniha. Místa, místnosti, žánry ani členy nemění.
-- Ověřeno lokálně: tests/sql.test.mjs (PGlite).
--
-- Krok 1, jen čtení: ověř, že jediná kniha je ta zkušební.
--   select cislo, nazev, autor, vytvoreno from knihovna.knihy;
--
-- Krok 2: spusť celý soubor najednou v SQL Editoru.

begin;

-- Od kontroly počtu do konce nikdo jiný nepřidá ani nezmění knihu
lock table knihovna.knihy in access exclusive mode;

do $$
declare n bigint;
begin
  select count(*) into n from knihovna.knihy;
  if n > 1 then raise exception 'Zastaveno, nic se nezmenilo: v soupisu je % knih, cekam nejvys 1', n; end if;
  delete from knihovna.knihy;
  alter table knihovna.knihy alter column cislo restart with 1;
end $$;

commit;

-- Kontrola: knih = 0, pristi_cislo = 1
select (select count(*) from knihovna.knihy) as knih,
       (select case when is_called then last_value + 1 else last_value end from knihovna.knihy_cislo_seq) as pristi_cislo;
