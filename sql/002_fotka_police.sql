-- 002_fotka_police.sql – čtení polic z fotek: rozpracované seznamy a spotřeba AI
-- Mění jen schéma `knihovna`. Spouští se jako jedna migrace (jedna transakce): při chybě se neprovede nic.
-- Ověřeno lokálně: tests/sql002.test.mjs (PGlite). Vrací ji 002_rollback.sql.
--
-- Fotka se do databáze neukládá, jen její otisk (SHA-256), aby se stejná neplatila dvakrát.
-- AI volá Edge Function knihovna-cti-polici tokenem přihlášeného člena, service_role není potřeba.

-- Kniha uložená ze seznamu z fotky, dokud k ní nejsou údaje z Knihovny.cz
alter table knihovna.knihy drop constraint knihy_zdroj_check,
  add constraint knihy_zdroj_check check (zdroj in ('rucne', 'knihovny_cz', 'fotka_police'));

-- ---------- Spotřeba AI: jeden řádek = jedno volání, vznikne ještě před ním ----------
create table knihovna.spotreba_ai (
  id             uuid primary key default gen_random_uuid(),
  cas            timestamptz not null default now(),
  uzivatel       uuid references auth.users (id) on delete set null,
  misto          text not null,            -- odkud se volá
  spoustec       text not null,            -- 'rucni' nebo 'rucni_znovu'
  model          text not null,
  effort         text,
  vstup          integer,                  -- tokeny
  vystup         integer,
  cache_zapis    integer,
  cache_cteni    integer,
  delka_promptu  integer,                  -- znaky, nikdy text
  delka_odpovedi integer,
  velikost       integer,                  -- obrázek v bajtech
  trvani_ms      integer,
  vysledek       text not null default 'bezi'
                 check (vysledek in ('bezi', 'ok', 'chyba', 'odmitnuto', 'neuplne', 'preruseno'))
);
create index spotreba_ai_cas_idx on knihovna.spotreba_ai (cas);

-- ---------- Skeny: rozpracovaná kontrola police ----------
create table knihovna.skeny (
  id             uuid primary key default gen_random_uuid(),
  otisk          text not null unique check (otisk ~ '^[0-9a-f]{64}$'),   -- odeslaný obrázek
  otisk_puvodni  text check (otisk_puvodni ~ '^[0-9a-f]{64}$'),           -- soubor z telefonu před zmenšením
  stav           text not null check (stav in ('cte', 'kontrola', 'ulozeno', 'zruseno', 'chyba', 'preruseno')),
  rezervace      uuid references knihovna.spotreba_ai (id) on delete set null, -- poslední čtení
  rezervovano    timestamptz not null default now(),
  misto_id       uuid references knihovna.mista (id) on delete set null,
  mistnost_id    uuid,
  regal          text,
  police         text,
  -- [{ id, poradi, nazev, autor, nakladatel, jistota, akce, kus_id }], null = ještě nepřečteno
  knihy          jsonb check (jsonb_typeof(knihy) = 'array' and jsonb_array_length(knihy) <= 300),
  necitelnych    integer not null default 0 check (necitelnych >= 0),
  upozorneni     text[] not null default '{}',
  pridal         uuid default auth.uid() references auth.users (id) on delete set null,
  vytvoreno      timestamptz not null default now(),
  upravil        uuid default auth.uid() references auth.users (id) on delete set null,
  upraveno       timestamptz not null default now(),
  foreign key (mistnost_id, misto_id) references knihovna.mistnosti (id, misto_id) on delete set null (mistnost_id)
);
create index skeny_stav_idx on knihovna.skeny (stav);
create index skeny_puvodni_idx on knihovna.skeny (otisk_puvodni);
-- Bez místa nesmí zbýt místnost. Při smazání místa by jinak ve skenu zůstal odkaz na smazanou místnost.
create function knihovna.skeny_misto() returns trigger
language plpgsql set search_path = '' as $$ begin new.mistnost_id := null; return new; end $$;
create trigger skeny_misto before insert or update on knihovna.skeny
  for each row when (new.misto_id is null) execute function knihovna.skeny_misto();
create trigger skeny_podpis before insert or update on knihovna.skeny
  for each row execute function knihovna.knihy_podpis();

-- ---------- Rezervace čtení ----------
-- Volá ji Edge Function před AI. Jen stav 'rezervovano' smí vést k placenému volání.
create function knihovna.rezervuj_cteni(
  p_otisk text, p_otisk_puvodni text, p_znovu boolean, p_misto_id uuid, p_mistnost_id uuid, p_regal text, p_police text,
  p_model text, p_effort text, p_delka_promptu integer, p_velikost integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  strop constant integer := 40;                       -- čtení za den pro celou rodinu
  vyprsi constant interval := interval '5 minutes';   -- Edge Function běží nejvýš 150 s
  s knihovna.skeny; r uuid; dnes integer;
begin
  if not knihovna.smi() then raise exception 'Nemáš přístup' using errcode = '42501'; end if;
  -- Zámek do konce transakce: dvě zařízení najednou strop ani otisk neobejdou
  lock table knihovna.spotreba_ai in share row exclusive mode;
  update knihovna.spotreba_ai set vysledek = 'preruseno' where vysledek = 'bezi' and cas < now() - vyprsi;
  update knihovna.skeny set stav = 'preruseno' where stav = 'cte' and rezervovano < now() - vyprsi;

  select * into s from knihovna.skeny where otisk = p_otisk for update;
  if found then
    if s.stav = 'cte' then return jsonb_build_object('stav', 'bezi', 'sken', to_jsonb(s)); end if;
    if s.knihy is not null then return jsonb_build_object('stav', 'hotovo', 'sken', to_jsonb(s)); end if;
    if p_znovu is not true then return jsonb_build_object('stav', 'selhalo', 'sken', to_jsonb(s)); end if;
  end if;

  -- Počítá se každé čtení, i nepovedené a přerušené: mohlo se zaplatit
  select count(*) into dnes from knihovna.spotreba_ai
    where cas >= (date_trunc('day', now() at time zone 'Europe/Prague') at time zone 'Europe/Prague');
  if dnes >= strop then return jsonb_build_object('stav', 'limit', 'strop', strop); end if;

  insert into knihovna.spotreba_ai (uzivatel, misto, spoustec, model, effort, delka_promptu, velikost)
    values ((select auth.uid()), 'knihovna-cti-polici', case when p_znovu then 'rucni_znovu' else 'rucni' end, p_model, p_effort, p_delka_promptu, p_velikost)
    returning id into r;
  if s.id is null then
    insert into knihovna.skeny (otisk, otisk_puvodni, stav, rezervace, misto_id, mistnost_id, regal, police)
      values (p_otisk, p_otisk_puvodni, 'cte', r, p_misto_id, p_mistnost_id, p_regal, p_police) returning * into s;
  else
    update knihovna.skeny set stav = 'cte', rezervace = r, rezervovano = now() where id = s.id returning * into s;
  end if;
  return jsonb_build_object('stav', 'rezervovano', 'rezervace', r, 'zbyva', strop - dnes - 1, 'sken', to_jsonb(s));
end $$;

-- ---------- Dokončení čtení ----------
-- Zapíše spotřebu a seznam. Opožděný výsledek se nezapíše přes novější čtení, spotřeba se zaznamená vždy.
-- Vrací sken, nebo null, když už ho mezitím čte nebo přečetl někdo jiný.
create function knihovna.dokonci_cteni(
  p_rezervace uuid, p_vysledek text, p_knihy jsonb, p_necitelnych integer, p_upozorneni text[],
  p_vstup integer, p_vystup integer, p_cache_zapis integer, p_cache_cteni integer, p_delka_odpovedi integer, p_trvani_ms integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s knihovna.skeny; seznam jsonb;
begin
  if not knihovna.smi() then raise exception 'Nemáš přístup' using errcode = '42501'; end if;
  if p_vysledek not in ('ok', 'chyba', 'odmitnuto', 'neuplne') or (p_vysledek = 'ok') <> (p_knihy is not null) then
    raise exception 'Neplatný výsledek čtení' using errcode = '22023';
  end if;
  -- Každou rezervaci jde dokončit jednou a jen tím, kdo ji založil
  update knihovna.spotreba_ai set vysledek = case when vysledek = 'bezi' then p_vysledek else vysledek end,
      vstup = coalesce(p_vstup, 0), vystup = p_vystup, cache_zapis = p_cache_zapis, cache_cteni = p_cache_cteni,
      delka_odpovedi = p_delka_odpovedi, trvani_ms = p_trvani_ms
    where id = p_rezervace and uzivatel = (select auth.uid()) and vysledek in ('bezi', 'preruseno') and vstup is null;
  if not found then
    -- Opakované dokončení po ztracené odpovědi: vrátí, co se uložilo poprvé
    select * into s from knihovna.skeny where rezervace = p_rezervace and pridal = (select auth.uid()) and stav <> 'cte';
    return case when s.id is null then null else to_jsonb(s) end;
  end if;
  if p_knihy is not null then
    select coalesce(jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'poradi', k.n, 'nazev', k.v ->> 'nazev', 'autor', k.v ->> 'autor',
        'nakladatel', k.v ->> 'nakladatel', 'jistota', k.v ->> 'jistota') order by k.n), '[]'::jsonb)
      into seznam from jsonb_array_elements(p_knihy) with ordinality k (v, n);
  end if;
  update knihovna.skeny set stav = case when p_knihy is null then 'chyba' else 'kontrola' end,
      knihy = seznam, necitelnych = coalesce(p_necitelnych, 0), upozorneni = coalesce(p_upozorneni, '{}')
    where rezervace = p_rezervace and stav in ('cte', 'preruseno') returning * into s;
  return case when s.id is null then null else to_jsonb(s) end;
end $$;

-- ---------- Hromadné uložení zkontrolovaného seznamu ----------
-- Běží s právy člena (RLS platí). Buď se uloží všechno, nebo nic. Druhé volání po ztracené odpovědi už nic nepřidá.
-- akce: 'nova' = nový řádek, 'kus' = o kus víc u knihy kus_id, 'preskocit' = nic
create function knihovna.uloz_sken(p_id uuid, p_upraveno timestamptz) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare s knihovna.skeny; novych integer; kusu integer; cekam integer;
begin
  select * into s from knihovna.skeny where id = p_id for update;
  if not found then raise exception 'Seznam neexistuje' using errcode = 'P0002'; end if;
  if s.stav = 'ulozeno' then return jsonb_build_object('stav', 'uz_ulozeno'); end if;
  if s.stav <> 'kontrola' or s.upraveno <> p_upraveno then return jsonb_build_object('stav', 'konflikt'); end if;
  if s.misto_id is null then raise exception 'Vyber místo, kam knihy patří' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(s.knihy) k
             where coalesce(k ->> 'akce', '') not in ('nova', 'kus', 'preskocit')
                or k ->> 'akce' = 'nova' and coalesce(btrim(k ->> 'nazev'), '') = '') then
    raise exception 'Seznam není zkontrolovaný' using errcode = '22023';
  end if;

  insert into knihovna.knihy (id, nazev, autor, misto_id, mistnost_id, regal, police, zdroj)
    select (k ->> 'id')::uuid, btrim(k ->> 'nazev'), nullif(btrim(k ->> 'autor'), ''), s.misto_id, s.mistnost_id,
           nullif(btrim(s.regal), ''), nullif(btrim(s.police), ''), 'fotka_police'
    from jsonb_array_elements(s.knihy) k where k ->> 'akce' = 'nova' order by (k ->> 'poradi')::numeric;
  get diagnostics novych = row_count;

  select count(distinct k ->> 'kus_id') into cekam from jsonb_array_elements(s.knihy) k where k ->> 'akce' = 'kus';
  update knihovna.knihy b set kusu = b.kusu + x.n
    from (select (k ->> 'kus_id')::uuid as id, count(*)::integer as n from jsonb_array_elements(s.knihy) k where k ->> 'akce' = 'kus' group by 1) x
    where b.id = x.id;
  get diagnostics kusu = row_count;
  if kusu <> cekam or exists (select 1 from jsonb_array_elements(s.knihy) k where k ->> 'akce' = 'kus' and k ->> 'kus_id' is null) then
    raise exception 'Knihu, ke které se má přidat kus, mezitím někdo smazal' using errcode = 'P0002';
  end if;

  update knihovna.skeny set stav = 'ulozeno' where id = p_id;
  return jsonb_build_object('stav', 'ulozeno', 'novych', novych, 'kusu', (select count(*) from jsonb_array_elements(s.knihy) k where k ->> 'akce' = 'kus'));
end $$;

-- ---------- RLS a granty ----------
alter table knihovna.spotreba_ai enable row level security;
alter table knihovna.skeny       enable row level security;

create policy "clen cte" on knihovna.spotreba_ai for select to authenticated using ((select knihovna.smi()));
create policy "clen cte" on knihovna.skeny for select to authenticated using ((select knihovna.smi()));
-- Běžící čtení člen nemění. Vypršené smí zahodit. Přečtený stav a rezervaci nastavují jen funkce.
create policy "clen upravuje" on knihovna.skeny for update to authenticated
  using ((select knihovna.smi()) and (stav <> 'cte' or rezervovano < now() - interval '5 minutes'))
  with check ((select knihovna.smi()) and stav in ('kontrola', 'ulozeno', 'zruseno') and (stav = 'zruseno' or knihy is not null));

grant select on knihovna.spotreba_ai, knihovna.skeny to authenticated;
grant update (stav, misto_id, mistnost_id, regal, police, knihy) on knihovna.skeny to authenticated;

revoke execute on all functions in schema knihovna from public, anon, authenticated;
grant execute on function knihovna.smi() to authenticated;
grant execute on function knihovna.rezervuj_cteni(text, text, boolean, uuid, uuid, text, text, text, text, integer, integer) to authenticated;
grant execute on function knihovna.dokonci_cteni(uuid, text, jsonb, integer, text[], integer, integer, integer, integer, integer, integer) to authenticated;
grant execute on function knihovna.uloz_sken(uuid, timestamptz) to authenticated;

-- ---------- Pojistka: stejná jako v 001 ----------
do $$
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'knihovna'::regnamespace
             and (has_function_privilege('anon', p.oid, 'execute') or p.proacl is null
                  or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))) then
    raise exception 'Ve schématu knihovna je funkce spustitelná pro PUBLIC nebo anon';
  end if;
  if has_schema_privilege('anon', 'knihovna', 'usage') then
    raise exception 'anon má přístup ke schématu knihovna';
  end if;
  if exists (select 1 from pg_class c where c.relnamespace = 'knihovna'::regnamespace
             and c.relkind = 'r' and not c.relrowsecurity) then
    raise exception 'Ve schématu knihovna je tabulka bez RLS';
  end if;
end $$;

notify pgrst, 'reload schema'; -- API si načte nové tabulky a funkce
