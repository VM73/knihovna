// Ověření sql/001_init.sql a 001_rollback.sql na lokálním Postgresu (PGlite).
// Role, auth a cizí appka jsou stuby podle průzkumu projektu. Všechna data jsou vymyšlená.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const A = '11111111-1111-1111-1111-111111111111'; // člen
const B = '22222222-2222-2222-2222-222222222222'; // druhý člen
const C = '33333333-3333-3333-3333-333333333333'; // přihlášený jen do cizí appky
const sql = (f) => readFileSync(new URL('../sql/' + f, import.meta.url), 'utf8');
const STUB = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  insert into auth.users values ('${A}'), ('${B}'), ('${C}');
  create schema cizi; create table cizi.data (id int primary key, owner uuid references auth.users);
  alter table cizi.data enable row level security;
  create policy "vlastni" on cizi.data for all to authenticated using (owner = (select auth.uid()));
  grant usage on schema cizi to authenticated; grant select on cizi.data to authenticated;
  insert into cizi.data values (1, '${C}'), (2, '${A}');
`;

let db, doma, chata, pokoj;
async function jako(kdo, dotaz, params) {
  const anon = kdo === 'anon';
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${anon ? '' : kdo}', false); set role ${anon ? 'anon' : 'authenticated'};`);
  try { return (await db.query(dotaz, params)).rows; }
  finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}
const chyba = (p, re) => assert.rejects(p, re);
const TABULKY = ['clenove', 'mista', 'mistnosti', 'zanry', 'knihy'];

before(async () => {
  db = new PGlite();
  await db.exec(STUB);
  await db.exec(sql('001_init.sql'));
  await db.exec(`insert into knihovna.clenove (user_id, jmeno) values ('${A}', 'Člen A'), ('${B}', 'Člen B')`);
  doma = (await jako(A, `insert into knihovna.mista (nazev) values ('Doma') returning id`))[0].id;
  chata = (await jako(A, `insert into knihovna.mista (nazev) values ('Chata') returning id`))[0].id;
  pokoj = (await jako(A, `insert into knihovna.mistnosti (misto_id, nazev) values ($1, 'Ložnice') returning id`, [doma]))[0].id;
});

test('anon nedostane nic', async () => {
  for (const t of TABULKY) await chyba(jako('anon', `select * from knihovna.${t}`), /permission denied for schema/);
  await chyba(jako('anon', 'select knihovna.smi()'), /permission denied/);
});

test('přihlášený bez členství nic nevidí ani nezapíše', async () => {
  assert.equal((await jako(C, 'select knihovna.smi() s'))[0].s, false);
  for (const t of TABULKY) assert.equal((await jako(C, `select * from knihovna.${t}`)).length, 0, t);
  await chyba(jako(C, `insert into knihovna.mista (nazev) values ('X')`), /row-level security/);
  assert.equal((await jako(C, `update knihovna.mista set nazev = 'X' returning id`)).length, 0);
  assert.equal((await jako(C, 'delete from knihovna.zanry returning id')).length, 0);
  await chyba(jako(C, `insert into knihovna.clenove values ('${C}', 'Já')`), /permission denied/);
});

test('člen nemůže měnit členy', async () => {
  await chyba(jako(A, `insert into knihovna.clenove values ('${C}', 'X')`), /permission denied/);
  await chyba(jako(A, 'delete from knihovna.clenove'), /permission denied/);
  assert.equal((await jako(A, 'select * from knihovna.clenove')).length, 2);
});

test('soupis je společný, podpis určuje databáze', async () => {
  const k = (await jako(A, `insert into knihovna.knihy (nazev, misto_id, mistnost_id, pridal) values ('Zkušební kniha', $1, $2, '${C}') returning *`, [doma, pokoj]))[0];
  assert.equal(k.pridal, A); assert.equal(k.prodejni_stav, 'nechat'); assert.equal(Number(k.cislo), 1);
  const u = (await jako(B, `update knihovna.knihy set autor = 'Autor', pridal = '${B}' where id = $1 returning *`, [k.id]))[0];
  assert.equal(u.pridal, A); assert.equal(u.upravil, B); assert.ok(u.upraveno >= k.upraveno);
  assert.equal((await jako(A, 'select autor from knihovna.knihy'))[0].autor, 'Autor');
});

test('místnost musí patřit k místu, stejný název na dvou místech smí být', async () => {
  await chyba(jako(A, `insert into knihovna.knihy (nazev, misto_id, mistnost_id) values ('X', $1, $2)`, [chata, pokoj]), /foreign key/);
  await jako(A, `insert into knihovna.mistnosti (misto_id, nazev) values ($1, 'Ložnice')`, [chata]);
  await chyba(jako(A, `insert into knihovna.mistnosti (misto_id, nazev) values ($1, ' ložnice ')`, [doma]), /duplicate key/);
  await chyba(jako(A, `insert into knihovna.mista (nazev) values ('doma')`), /duplicate key/);
  await chyba(jako(A, `insert into knihovna.knihy (nazev) values ('Bez místa')`), /null value/);
});

test('místo ani místnost s knihami nejde smazat, prázdné místo ano i s místnostmi', async () => {
  await chyba(jako(A, 'delete from knihovna.mista where id = $1', [doma]), /foreign key/);
  await chyba(jako(A, 'delete from knihovna.mistnosti where id = $1', [pokoj]), /foreign key/);
  await jako(A, 'delete from knihovna.mista where id = $1', [chata]);
  assert.equal((await jako(A, 'select * from knihovna.mistnosti')).length, 1);
});

test('ISBN: jen platné ISBN-13 nebo nic', async () => {
  const vloz = (i) => jako(A, `insert into knihovna.knihy (nazev, misto_id, isbn) values ('ISBN', $1, $2)`, [doma, i]);
  for (const i of ['9788075551030', '9788073590055', null]) await vloz(i);
  for (const i of ['9788075551031', '8075551036', '4006381333931', '', '978807555103X']) await chyba(vloz(i), /check constraint/);
});

test('žánry jsou předvyplněné, smazaný žánr knihu nesmaže', async () => {
  assert.equal((await jako(A, 'select * from knihovna.zanry')).length, 11);
  const z = (await jako(A, `insert into knihovna.zanry (nazev) values ('Zkušební') returning id`))[0].id;
  const k = (await jako(A, `insert into knihovna.knihy (nazev, misto_id, zanr_id) values ('Se žánrem', $1, $2) returning id`, [doma, z]))[0].id;
  const radek = async () => (await jako(A, 'select zanr_id, upraveno::text, upravil from knihovna.knihy where id = $1', [k]))[0], pred = await radek();
  assert.equal((await jako(B, "delete from knihovna.zanry where id = $1 and nazev = 'Jiný' returning id", [z])).length, 0); // název mezitím změněný jinde
  await jako(B, "delete from knihovna.zanry where id = $1 and nazev = 'Zkušební'", [z]);
  const po = await radek(); // smazání žánru mění i podpis knihy, appka proto potom načítá data znovu
  assert.equal(po.zanr_id, null); assert.notEqual(po.upraveno, pred.upraveno); assert.equal(po.upravil, B);
});

test('smazání účtu nechá knihy v soupisu', async () => {
  const pred = (await jako(A, 'select * from knihovna.knihy')).length;
  await db.exec(`delete from auth.users where id = '${B}'`);
  const po = await jako(A, 'select upravil from knihovna.knihy');
  assert.equal(po.length, pred); assert.ok(po.every((x) => x.upravil !== B));
});

test('service_role nemá ke schématu přístup', async () => {
  await db.exec('set role service_role');
  try { await chyba(db.query('select * from knihovna.knihy'), /permission denied/); } finally { await db.exec('reset role'); }
});

test('vynulování číslování: s víc než 1 knihou se zastaví, s 1 nebo 0 začne od K0001', async () => {
  const cisla = async () => (await db.query('select cislo::int c, nazev from knihovna.knihy order by 1')).rows;
  const ostatni = async () => JSON.stringify([(await db.query('select * from knihovna.mista order by id')).rows, (await db.query('select * from knihovna.mistnosti order by id')).rows, (await db.query('select * from knihovna.zanry order by id')).rows]);
  const vloz = (nazev) => jako(A, `insert into knihovna.knihy (nazev, misto_id) values ($1, $2) returning cislo::int c`, [nazev, doma]);
  const pred = await cisla(), predOstatni = await ostatni();
  assert.ok(pred.length > 1);
  await chyba(db.exec(sql('vynulovani_cislovani.sql')), /nic se nezmenilo: v soupisu je \d+ knih/);
  await db.exec('rollback');
  assert.deepEqual(await cisla(), pred);
  assert.ok((await vloz('Další'))[0].c > pred.at(-1).c, 'číslování po zastavení pokračuje');
  await db.exec('delete from knihovna.knihy'); await vloz('Jediná zkušební');
  for (const nazev of ['První skutečná', 'Znovu z prázdného']) {
    const r = await db.exec(sql('vynulovani_cislovani.sql'));
    assert.deepEqual(JSON.parse(JSON.stringify(r.at(-1).rows[0], (k, v) => typeof v === 'bigint' ? Number(v) : v)), { knih: 0, pristi_cislo: 1 });
    assert.equal((await vloz(nazev))[0].c, 1);
    if (nazev.startsWith('První')) await db.exec('delete from knihovna.knihy');
  }
  assert.equal((await vloz('Druhá'))[0].c, 2);
  assert.equal(await ostatni(), predOstatni);
});

test('rollback s knihami nic nesmaže, bez knih uklidí vše; cizí appka beze změny', async () => {
  const cizi = async () => JSON.stringify([await jako(C, 'select * from cizi.data'), await jako(A, 'select * from cizi.data'),
    (await db.query(`select nspname, nspacl::text from pg_namespace where nspname in ('cizi','public','auth') order by 1`)).rows]);
  const pred = await cizi();
  await chyba(db.exec(sql('001_rollback.sql')), /jsou knihy/);
  assert.ok((await jako(A, 'select * from knihovna.knihy')).length > 0);
  await db.exec('delete from knihovna.knihy');
  await db.exec(sql('001_rollback.sql'));
  assert.equal((await db.query(`select 1 from pg_namespace where nspname = 'knihovna'`)).rows.length, 0);
  assert.equal(await cizi(), pred);
  await db.exec(sql('001_init.sql')); // po rollbacku jde spustit znovu
});
