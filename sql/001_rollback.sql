-- 001_rollback.sql – vrátí 001_init.sql: smaže schéma knihovna i s daty. Ostatních appek se nedotkne.
-- Postup:
--   1. Nejdřív v Settings → Data API → Exposed schemas odebrat `knihovna`, ostatní hodnoty ponechat.
--      (Kdyby tam zůstalo smazané schéma, může přestat fungovat API všech appek v projektu.)
--   2. Teprve potom spustit tento soubor jako jednu transakci.
-- Když už jsou v soupisu knihy, skončí chybou a nic nesmaže.

-- Zámek: mezi kontrolou a smazáním nikdo nepřidá knihu.
lock table knihovna.knihy in access exclusive mode;

do $$
begin
  if exists (select 1 from knihovna.knihy) then
    raise exception 'V knihovna.knihy jsou knihy. Nejdřív je zazálohuj a smaž, potom spusť rollback znovu.';
  end if;
end $$;

drop schema knihovna cascade;
