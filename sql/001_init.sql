-- 001_init.sql – Knihovna ve sdíleném osobním Supabase projektu
-- Vlastní schéma `knihovna`. Na schémata, tabulky, funkce a buckety ostatních appek nesahá.
-- Spouští se jako jedna migrace (jedna transakce): při chybě se neprovede nic.
-- Ověřeno lokálně: tests/sql.test.mjs (PGlite).
--
-- Po spuštění:
--   1. Settings → Data API → Exposed schemas: přidat `knihovna`, ostatní hodnoty ponechat.
--   2. Přidat členy skriptem mimo repo (sql/lokalni/). Dokud v clenove nikdo není, nikdo nic nevidí.
--
-- Bucket, fotky, skeny a spotreba_ai přijdou až v migracích svých etap.

create schema knihovna;
comment on schema knihovna is 'Rodinný soupis domácích knih – VM73/knihovna';

-- ---------- Přístup ----------
-- Členy přidává jen vlastník projektu přes SQL, appka tabulku jen čte.
create table knihovna.clenove (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  jmeno     text not null check (length(btrim(jmeno)) > 0),
  vytvoreno timestamptz not null default now()
);

create function knihovna.smi() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from knihovna.clenove where user_id = (select auth.uid()));
$$;

-- ---------- Místa a místnosti ----------
create table knihovna.mista (
  id        uuid primary key default gen_random_uuid(),
  nazev     text not null check (length(btrim(nazev)) > 0),
  poradi    integer not null default 0,
  vytvoreno timestamptz not null default now()
);
create unique index mista_nazev_idx on knihovna.mista (lower(btrim(nazev)));

create table knihovna.mistnosti (
  id        uuid primary key default gen_random_uuid(),
  misto_id  uuid not null references knihovna.mista (id) on delete cascade,
  nazev     text not null check (length(btrim(nazev)) > 0),
  poradi    integer not null default 0,
  vytvoreno timestamptz not null default now(),
  unique (id, misto_id) -- cíl složeného klíče z knih: místnost musí patřit k místu knihy
);
create unique index mistnosti_nazev_idx on knihovna.mistnosti (misto_id, lower(btrim(nazev)));

-- ---------- Žánry ----------
create table knihovna.zanry (
  id     uuid primary key default gen_random_uuid(),
  nazev  text not null check (length(btrim(nazev)) > 0),
  poradi integer not null default 0
);
create unique index zanry_nazev_idx on knihovna.zanry (lower(btrim(nazev)));

insert into knihovna.zanry (nazev, poradi) values
  ('Román', 1), ('Detektivka', 2), ('Thriller', 3), ('Sci-fi', 4), ('Fantasy', 5), ('Historie', 6),
  ('Literatura faktu', 7), ('Poezie', 8), ('Dětské', 9), ('Učebnice a slovníky', 10), ('Ostatní', 11);

-- ---------- Knihy ----------
create table knihovna.knihy (
  id              uuid primary key default gen_random_uuid(),
  cislo           bigint generated always as identity unique, -- v appce K0001
  nazev           text not null check (length(btrim(nazev)) > 0),
  podtitul        text,
  autor           text,
  isbn            text check (case when isbn ~ '^97[89][0-9]{10}$' then (
                      substr(isbn, 1, 1)::int + substr(isbn, 3, 1)::int + substr(isbn, 5, 1)::int + substr(isbn, 7, 1)::int
                    + substr(isbn, 9, 1)::int + substr(isbn, 11, 1)::int + substr(isbn, 13, 1)::int
                    + 3 * (substr(isbn, 2, 1)::int + substr(isbn, 4, 1)::int + substr(isbn, 6, 1)::int + substr(isbn, 8, 1)::int
                    + substr(isbn, 10, 1)::int + substr(isbn, 12, 1)::int)) % 10 = 0
                  else isbn is null end),
  nakladatel      text,
  rok             integer check (rok between 1000 and 2200),
  vydani          text,
  jazyk           text,
  vazba           text,
  zanr_id         uuid references knihovna.zanry (id) on delete set null,
  sada            text,
  kusu            integer not null default 1 check (kusu >= 1),
  -- Umístění: místo je povinné, zbytek může chybět. Místo ani místnost s knihami nejde smazat.
  misto_id        uuid not null references knihovna.mista (id),
  mistnost_id     uuid,
  regal           text,
  police          text,
  -- Prodej (obrazovky přijdou v etapě 5)
  stav            text check (stav in ('jako_nova', 'dobra', 'opotrebena', 'poskozena')),
  poznamka        text,
  prodejni_stav   text not null default 'nechat' check (prodejni_stav in ('nechat', 'na_prodej', 'nabidnuto', 'prodano')),
  cena_kc         integer check (cena_kc >= 0),
  -- Původ údajů
  zdroj           text not null default 'rucne' check (zdroj in ('rucne', 'knihovny_cz')),
  knihovny_cz_id  text,
  pridal          uuid default auth.uid() references auth.users (id) on delete set null,
  vytvoreno       timestamptz not null default now(),
  upravil         uuid default auth.uid() references auth.users (id) on delete set null,
  upraveno        timestamptz not null default now(),
  foreign key (mistnost_id, misto_id) references knihovna.mistnosti (id, misto_id)
);
create index knihy_misto_idx on knihovna.knihy (misto_id);
create index knihy_mistnost_idx on knihovna.knihy (mistnost_id, misto_id);
create index knihy_zanr_idx on knihovna.knihy (zanr_id);

-- Kdo a kdy přidal nebo upravil, určuje databáze, ne appka.
-- Smazání účtu (on delete set null) běží bez přihlášeného uživatele, to se nechá projít.
create function knihovna.knihy_podpis() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is null then return new; end if;
  if tg_op = 'INSERT' then
    new.pridal := (select auth.uid());
    new.vytvoreno := now();
  else
    new.pridal := old.pridal;
    new.vytvoreno := old.vytvoreno;
  end if;
  new.upravil := (select auth.uid());
  new.upraveno := now();
  return new;
end $$;
create trigger knihy_podpis before insert or update on knihovna.knihy
  for each row execute function knihovna.knihy_podpis();

-- ---------- RLS: soupis je společný, vidí a upravuje ho každý člen ----------
alter table knihovna.clenove   enable row level security;
alter table knihovna.mista     enable row level security;
alter table knihovna.mistnosti enable row level security;
alter table knihovna.zanry     enable row level security;
alter table knihovna.knihy     enable row level security;

create policy "clen cte" on knihovna.clenove for select to authenticated using ((select knihovna.smi()));
create policy "clen vse" on knihovna.mista for all to authenticated
  using ((select knihovna.smi())) with check ((select knihovna.smi()));
create policy "clen vse" on knihovna.mistnosti for all to authenticated
  using ((select knihovna.smi())) with check ((select knihovna.smi()));
create policy "clen vse" on knihovna.zanry for all to authenticated
  using ((select knihovna.smi())) with check ((select knihovna.smi()));
create policy "clen vse" on knihovna.knihy for all to authenticated
  using ((select knihovna.smi())) with check ((select knihovna.smi()));

-- ---------- Granty: jen přihlášení, anon ani service_role nic ----------
grant usage on schema knihovna to authenticated;
grant select on knihovna.clenove to authenticated;
grant select, insert, update, delete on knihovna.mista, knihovna.mistnosti, knihovna.zanry, knihovna.knihy to authenticated;
revoke execute on all functions in schema knihovna from public, anon, authenticated;
grant execute on function knihovna.smi() to authenticated;

-- ---------- Pojistka: nic ve schématu nesmí být přístupné pro PUBLIC ani anon ----------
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
