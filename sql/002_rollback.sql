-- 002_rollback.sql – vrátí 002_fotka_police.sql. Knihy v soupisu zůstanou, ostatních appek se nedotkne.
-- Postup:
--   1. Nejdřív vypnout (smazat) Edge Function knihovna-cti-polici, aby mezitím nevolala AI.
--   2. Spustit tento soubor jako jednu transakci. Appka potom fotku police sama skryje.
-- Smaže evidenci spotřeby AI i otisky přečtených fotek. Evidenci si předtím případně stáhni.
-- Zastaví se a nic nezmění, když někdo police právě čte nebo má neuložený seznam, nebo když jsou v soupisu knihy z fotek.

lock table knihovna.knihy, knihovna.skeny, knihovna.spotreba_ai in access exclusive mode;

do $$
begin
  if exists (select 1 from knihovna.skeny where stav in ('cte', 'kontrola')) then
    raise exception 'Je tu rozpracovaná police. Nejdřív ji v appce ulož nebo zahoď.';
  end if;
  if exists (select 1 from knihovna.knihy where zdroj = 'fotka_police') then
    raise exception 'V soupisu jsou knihy z fotek. Vědomě je převeď: update knihovna.knihy set zdroj = ''rucne'' where zdroj = ''fotka_police''';
  end if;
end $$;

drop function knihovna.uloz_sken(uuid, timestamptz);
drop function knihovna.dokonci_cteni(uuid, text, jsonb, integer, text[], integer, integer, integer, integer, integer, integer);
drop function knihovna.rezervuj_cteni(text, text, boolean, uuid, uuid, text, text, text, text, integer, integer);
drop table knihovna.skeny;
drop function knihovna.skeny_misto();
drop table knihovna.spotreba_ai;
alter table knihovna.knihy drop constraint knihy_zdroj_check,
  add constraint knihy_zdroj_check check (zdroj in ('rucne', 'knihovny_cz'));

notify pgrst, 'reload schema';
