set client_encoding to 'UTF8'; -- musi zustat na prvnim radku: psql ve Windows by jinak cestinu v souboru precetl spatne
-- Obnova ze zálohy appky. NENÍ to migrace, spouští ji jen vlastník ručně v SQL Editoru, když se soupis ztratí.
-- 1. Soupis musí být prázdný: žádné místo ani kniha. Jinak se obnova zastaví a nic nezmění.
-- 2. V příkazu create temp table nahraď text mezi značkami $zaloha$ celým obsahem souboru knihovna-zaloha-RRRR-MM-DD.json.
-- 3. Spusť. Proběhne celé, nebo vůbec. Členové v záloze nejsou, přidávají se zvlášť.
-- Počítá se stejným projektem Supabase: účty, které knihy přidaly, musí v auth.users dál být.
--
-- Když SQL Editor velkou zálohu nepřijme, spusť stejný soubor přes psql (návrh, zatím nevyzkoušeno):
--   a) Zkopíruj ho do sql/lokalni/obnova.sql (mimo git), vlož zálohu a ulož jako UTF-8 bez BOM.
--   b) Adresu typu Session pooler vezmi v dashboardu pod Connect, bez hesla. Heslo zadej až na výzvu.
--   c) V PowerShellu:
--        $env:PGCLIENTENCODING = 'UTF8'
--        psql -v ON_ERROR_STOP=1 -f sql/lokalni/obnova.sql "<adresa>"
--   d) Zkontroluj v appce počty a háčky v názvech, potom soubor obnova.sql smaž.
begin;
create temp table zaloha on commit drop as select $zaloha$SEM_VLOZ_OBSAH_ZALOHY$zaloha$::text as t;

do $$
declare z jsonb; n bigint; t text;
begin
  if (select left(ltrim(zaloha.t), 1) from zaloha) is distinct from '{' then raise exception 'Chybi obsah zalohy'; end if;
  select zaloha.t::jsonb into z from zaloha;
  if z->>'appka' is distinct from 'knihovna' or z->>'format' is distinct from '1' then raise exception 'Tohle neni zaloha Knihovny'; end if;
  if exists (select 1 from knihovna.mista) or exists (select 1 from knihovna.knihy) then raise exception 'Soupis neni prazdny, obnova se zastavila'; end if;

  delete from knihovna.zanry; -- výchozí žánry nahradí žánry ze zálohy
  insert into knihovna.mista select * from jsonb_populate_recordset(null::knihovna.mista, z->'mista');
  insert into knihovna.mistnosti select * from jsonb_populate_recordset(null::knihovna.mistnosti, z->'mistnosti');
  insert into knihovna.zanry select * from jsonb_populate_recordset(null::knihovna.zanry, z->'zanry');
  insert into knihovna.knihy overriding system value select * from jsonb_populate_recordset(null::knihovna.knihy, z->'knihy');

  -- Počty v databázi musí sedět s počty zapsanými v záloze, jinak se všechno vrátí zpět
  foreach t in array array['mista', 'mistnosti', 'zanry', 'knihy'] loop
    execute format('select count(*) from knihovna.%I', t) into n;
    if n is distinct from (z->'pocty'->>t)::bigint then raise exception 'Pocet nesedi (%): obnoveno %, v zaloze %', t, n, z->'pocty'->>t; end if;
  end loop;
  perform setval('knihovna.knihy_cislo_seq', greatest(1, (select coalesce(max(cislo), 1) from knihovna.knihy)), exists (select 1 from knihovna.knihy));
end $$;
commit;
