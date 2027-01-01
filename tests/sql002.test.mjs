// Ověření sql/002_fotka_police.sql a 002_rollback.sql na lokálním Postgresu (PGlite). Všechna data jsou vymyšlená.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333';
const sql = (f) => readFileSync(new URL('../sql/' + f, import.meta.url), 'utf8');
const otisk = (n) => String(n).padStart(64, '0');
let db, misto, pokoj;
async function jako(kdo, dotaz, params) {
  const anon = kdo === 'anon';
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${anon ? '' : kdo}', false); set role ${anon ? 'anon' : 'authenticated'};`);
  try { return (await db.query(dotaz, params)).rows; } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}
const chyba = (p, re) => assert.rejects(p, re);
const rezervuj = async (kdo, n, znovu = false) => (await jako(kdo, `select knihovna.rezervuj_cteni($1, $1, $2, $3, $4, 'Regál 1', null, 'model', 'medium', 100, 2000) r`, [otisk(n), znovu, misto, pokoj]))[0].r;
const KNIHY = [{ nazev: 'Druhá ukázka', autor: null, nakladatel: 'Vzorek', jistota: 'castecne' }, { nazev: 'První ukázka', autor: 'Jana Vzorová', nakladatel: null, jistota: 'precteno' }];
const dokonci = async (kdo, r, vysledek = 'ok', knihy = KNIHY) => (await jako(kdo, `select knihovna.dokonci_cteni($1, $2, $3, 1, '{zakryte}', 10, 20, 0, 30, 400, 5000) r`, [r, vysledek, vysledek === 'ok' ? JSON.stringify(knihy) : null]))[0].r;
const sken = async (id) => (await db.query('select *, upraveno::text u from knihovna.skeny where id = $1', [id])).rows[0];
const uprav = (kdo, id, knihy) => jako(kdo, 'update knihovna.skeny set knihy = $2 where id = $1 returning upraveno::text u', [id, JSON.stringify(knihy)]);
const uloz = async (kdo, id, u) => (await jako(kdo, 'select knihovna.uloz_sken($1, $2::timestamptz) r', [id, u]))[0].r;
const posunCas = (minut) => db.exec(`update knihovna.spotreba_ai set cas = cas - interval '${minut} minutes'; update knihovna.skeny set rezervovano = rezervovano - interval '${minut} minutes'`);

before(async () => {
  db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    insert into auth.users values ('${A}'), ('${B}'), ('${C}');`);
  await db.exec(sql('001_init.sql'));
  await db.exec(`insert into knihovna.clenove values ('${A}', 'Člen A'), ('${B}', 'Člen B')`);
  misto = (await jako(A, `insert into knihovna.mista (nazev) values ('Dům') returning id`))[0].id;
  pokoj = (await jako(A, `insert into knihovna.mistnosti (misto_id, nazev) values ($1, 'Pracovna') returning id`, [misto]))[0].id;
  await db.exec('begin;' + sql('002_fotka_police.sql') + 'commit;');
});

test('anon ani nečlen nic nepřečte, nerezervuje a neuloží', async () => {
  for (const t of ['skeny', 'spotreba_ai']) { await chyba(jako('anon', 'select * from knihovna.' + t), /permission denied/); assert.equal((await jako(C, 'select * from knihovna.' + t)).length, 0); }
  await chyba(rezervuj('anon', 1), /permission denied/);
  await chyba(rezervuj(C, 1), /Nemáš přístup/);
  await chyba(dokonci(C, A), /Nemáš přístup/);
  await chyba(uloz(C, A, '2027-01-01'), /neexistuje/);
  assert.equal((await db.query('select count(*)::int n from knihovna.spotreba_ai')).rows[0].n, 0);
});
test('člen nemůže sám založit sken, změnit otisk, rezervaci ani spotřebu', async () => {
  const r = await rezervuj(A, 900);
  await chyba(jako(A, `insert into knihovna.skeny (otisk, stav) values ('${otisk(5)}', 'kontrola')`), /permission denied/);
  await chyba(jako(A, `update knihovna.skeny set otisk = '${otisk(6)}'`), /permission denied/);
  await chyba(jako(A, 'update knihovna.skeny set rezervace = null'), /permission denied/);
  await chyba(jako(A, 'delete from knihovna.skeny'), /permission denied/);
  for (const d of ['update knihovna.spotreba_ai set vystup = 0', 'delete from knihovna.spotreba_ai', `insert into knihovna.spotreba_ai (misto, spoustec, model) values ('x', 'x', 'x')`]) await chyba(jako(A, d), /permission denied/);
  assert.equal((await jako(A, `update knihovna.skeny set stav = 'zruseno' where id = $1 returning id`, [r.sken.id])).length, 0, 'běžící čtení nejde zahodit');
  await dokonci(A, r.rezervace, 'chyba');
  await chyba(jako(A, `update knihovna.skeny set stav = 'kontrola' where id = $1`, [r.sken.id]), /row-level security/); // bez seznamu
});
test('čtení: rezervace, dokončení, stejná fotka podruhé nic nestojí', async () => {
  const r = await rezervuj(A, 1);
  assert.equal(r.stav, 'rezervovano'); assert.equal(r.sken.mistnost_id, pokoj);
  assert.equal((await rezervuj(B, 1)).stav, 'bezi'); assert.equal((await rezervuj(B, 1, true)).stav, 'bezi');
  assert.equal(await dokonci(B, r.rezervace), null, 'cizí rezervaci nejde dokončit');
  const s = await dokonci(A, r.rezervace);
  assert.equal(s.stav, 'kontrola'); assert.deepEqual(s.upozorneni, ['zakryte']);
  assert.deepEqual(s.knihy.map((k) => [k.poradi, k.nazev, k.autor, k.nakladatel, k.jistota]), [[1, 'Druhá ukázka', null, 'Vzorek', 'castecne'], [2, 'První ukázka', 'Jana Vzorová', null, 'precteno']]);
  assert.match(s.knihy[0].id, /^[0-9a-f-]{36}$/);
  const znovu = await dokonci(A, r.rezervace, 'ok', []); // opakované dokončení po ztracené odpovědi
  assert.equal(znovu.knihy.length, 2);
  for (const z of [false, true]) { const h = await rezervuj(B, 1, z); assert.equal(h.stav, 'hotovo'); assert.equal(h.sken.knihy.length, 2); }
  const u = (await jako(B, `select * from knihovna.spotreba_ai where id = $1`, [r.rezervace]))[0];
  assert.deepEqual([u.uzivatel, u.vysledek, u.vstup, u.vystup, u.cache_zapis, u.cache_cteni, u.delka_promptu, u.delka_odpovedi, u.velikost, u.trvani_ms, u.spoustec], [A, 'ok', 10, 20, 0, 30, 100, 400, 2000, 5000, 'rucni']);
});
test('nepovedené čtení jde zopakovat jen výslovně', async () => {
  const r = await rezervuj(A, 2); assert.equal((await dokonci(A, r.rezervace, 'odmitnuto')).stav, 'chyba');
  assert.equal((await rezervuj(A, 2)).stav, 'selhalo');
  const z = await rezervuj(A, 2, true); assert.equal(z.stav, 'rezervovano'); assert.equal(z.sken.id, r.sken.id);
  assert.equal((await dokonci(A, z.rezervace)).stav, 'kontrola');
  await chyba(dokonci(A, z.rezervace, 'nesmysl'), /Neplatný výsledek/);
});
test('rezervace po 5 minutách vyprší, opožděný výsledek nepřepíše nové čtení', async () => {
  const r = await rezervuj(A, 3);
  await posunCas(4); assert.equal((await rezervuj(A, 3)).stav, 'bezi');
  await posunCas(2); assert.equal((await rezervuj(A, 3)).stav, 'selhalo');
  assert.equal((await sken(r.sken.id)).stav, 'preruseno');
  const z = await rezervuj(B, 3, true); assert.equal(z.stav, 'rezervovano');
  assert.equal(await dokonci(A, r.rezervace), null);
  assert.equal((await sken(r.sken.id)).stav, 'cte');
  const stara = (await db.query('select vysledek, vystup from knihovna.spotreba_ai where id = $1', [r.rezervace])).rows[0];
  assert.deepEqual(stara, { vysledek: 'preruseno', vystup: 20 }); // spotřeba se zapsala
  assert.equal((await dokonci(B, z.rezervace)).stav, 'kontrola');
  // opožděný výsledek bez nového čtení se použije: je zaplacený
  const p = await rezervuj(A, 4); await posunCas(6); await rezervuj(A, 4);
  assert.equal((await dokonci(A, p.rezervace)).stav, 'kontrola');
  // vypršené čtení jde zahodit i bez nové rezervace
  const v = await rezervuj(A, 7); await posunCas(6);
  assert.equal((await jako(B, `update knihovna.skeny set stav = 'zruseno' where id = $1 returning id`, [v.sken.id])).length, 1);
  assert.equal((await rezervuj(A, 7)).stav, 'selhalo');
});
test('hromadné uložení: nové, další kus, přeskočené; podruhé nic nepřidá', async () => {
  const id = (await rezervuj(A, 1)).sken.id, s = await sken(id);
  const uz = (await jako(A, `insert into knihovna.knihy (nazev, misto_id) values ('Už doma', $1) returning id`, [misto]))[0].id;
  await chyba(uloz(A, id, s.u), /není zkontrolovaný/);
  const [x, y] = s.knihy, seznam = [{ ...y, akce: 'nova', nazev: ' První ukázka ' }, { ...x, akce: 'nova', autor: '' }, { id: A, poradi: 3, nazev: 'Kus', akce: 'kus', kus_id: uz }, { id: B, poradi: 4, nazev: 'Kus', akce: 'kus', kus_id: uz }, { id: C, poradi: 5, nazev: '', akce: 'preskocit' }];
  const stare = s.u, u = (await uprav(B, id, seznam))[0].u;
  assert.deepEqual(await uloz(A, id, stare), { stav: 'konflikt' });
  assert.deepEqual(await uloz(A, id, u), { stav: 'ulozeno', novych: 2, kusu: 2 });
  assert.deepEqual(await uloz(A, id, u), { stav: 'uz_ulozeno' });
  const k = await jako(A, `select * from knihovna.knihy order by cislo`);
  assert.deepEqual(k.map((z) => [z.nazev, z.autor, z.kusu, z.zdroj, z.regal, z.police, z.isbn, z.nakladatel]), [['Už doma', null, 3, 'rucne', null, null, null, null],
    ['Druhá ukázka', null, 1, 'fotka_police', 'Regál 1', null, null, null], ['První ukázka', 'Jana Vzorová', 1, 'fotka_police', 'Regál 1', null, null, null]]);
  assert.equal(k[1].pridal, A); assert.equal(k[1].mistnost_id, pokoj);
});
test('uložení je všechno, nebo nic', async () => {
  const id = (await rezervuj(A, 2)).sken.id, s = await sken(id), pred = (await jako(A, 'select id from knihovna.knihy')).length;
  for (const [vadny, re] of [[{ akce: 'kus', kus_id: C }, /mezitím někdo smazal/], [{ akce: 'kus' }, /mezitím někdo smazal/], [{ akce: 'nova', nazev: ' ' }, /není zkontrolovaný/]]) {
    const u = (await uprav(A, id, [{ ...s.knihy[0], akce: 'nova' }, { ...s.knihy[1], ...vadny }]))[0].u;
    await chyba(uloz(A, id, u), re);
  }
  assert.equal((await jako(A, 'select id from knihovna.knihy')).length, pred);
  assert.equal((await sken(id)).stav, 'kontrola');
  await jako(A, 'update knihovna.skeny set misto_id = null, mistnost_id = null where id = $1', [id]);
  await chyba(uloz(A, id, (await sken(id)).u), /Vyber místo/);
});
test('smazané místo a místnost rozpracovaný seznam nezablokují ani nesmažou', async () => {
  const m = (await jako(A, `insert into knihovna.mista (nazev) values ('Chalupa') returning id`))[0].id, p = (await jako(A, `insert into knihovna.mistnosti (misto_id, nazev) values ($1, 'Půda') returning id`, [m]))[0].id;
  const id = (await rezervuj(A, 2)).sken.id, umisti = () => jako(A, 'update knihovna.skeny set misto_id = $2, mistnost_id = $3 where id = $1', [id, m, p]);
  await umisti(); await jako(A, 'delete from knihovna.mistnosti where id = $1', [p]);
  let s = await sken(id); assert.equal(s.misto_id, m); assert.equal(s.mistnost_id, null);
  const p2 = (await jako(A, `insert into knihovna.mistnosti (misto_id, nazev) values ($1, 'Půda') returning id`, [m]))[0].id;
  await jako(A, 'update knihovna.skeny set mistnost_id = $2 where id = $1', [id, p2]);
  await jako(A, 'delete from knihovna.mista where id = $1', [m]);
  s = await sken(id); assert.equal(s.misto_id, null); assert.equal(s.mistnost_id, null); assert.equal(s.knihy.length, 2);
});
test('denní strop 40 platí pro celou rodinu a počítá i nepovedená čtení, druhý den běží znovu', async () => {
  await db.exec('delete from knihovna.spotreba_ai');
  for (let i = 0; i < 40; i++) { const r = await rezervuj(i % 2 ? A : B, 1000 + i); assert.equal(r.zbyva, 39 - i); if (i % 3) await dokonci(i % 2 ? A : B, r.rezervace, 'chyba'); }
  const l = await rezervuj(A, 2000); assert.deepEqual(l, { stav: 'limit', strop: 40 });
  assert.equal((await rezervuj(A, 1001, true)).stav, 'limit');
  assert.equal((await db.query(`select count(*)::int n from knihovna.skeny where otisk = '${otisk(2000)}'`)).rows[0].n, 0);
  assert.equal((await rezervuj(A, 1)).stav, 'hotovo'); // hotový seznam se vrátí i po vyčerpání
  await db.exec(`update knihovna.spotreba_ai set cas = cas - interval '1 day'`);
  assert.equal((await rezervuj(A, 2000)).stav, 'rezervovano');
});
test('rollback: s rozpracovanou policí nebo knihami z fotek se zastaví, jinak vrátí stav 001', async () => {
  const beh = (f) => db.exec('begin;' + sql(f) + 'commit;').catch(async (e) => { await db.exec('rollback'); throw e; });
  await chyba(beh('002_rollback.sql'), /rozpracovaná police/);
  await db.exec(`update knihovna.skeny set stav = 'zruseno'`);
  await chyba(beh('002_rollback.sql'), /knihy z fotek/);
  const pred = (await jako(A, 'select * from knihovna.knihy')).length;
  await db.exec(`update knihovna.knihy set zdroj = 'rucne' where zdroj = 'fotka_police'`);
  await beh('002_rollback.sql');
  const popis = async (d) => JSON.stringify([(await d.query(`select relname, relacl::text from pg_class where relnamespace = 'knihovna'::regnamespace and relkind in ('r', 'i', 'S') order by 1`)).rows,
    (await d.query(`select proname, proacl::text from pg_proc where pronamespace = 'knihovna'::regnamespace order by 1`)).rows,
    (await d.query(`select conname, pg_get_constraintdef(oid) from pg_constraint where connamespace = 'knihovna'::regnamespace order by 1`)).rows]);
  const cista = new PGlite();
  await cista.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin; create schema auth; create table auth.users (id uuid primary key); create function auth.uid() returns uuid language sql as 'select null::uuid';`);
  await cista.exec(sql('001_init.sql'));
  assert.equal(await popis(db), await popis(cista));
  assert.equal((await jako(A, 'select * from knihovna.knihy')).length, pred);
  await beh('002_fotka_police.sql'); // po rollbacku jde spustit znovu
});
