// Čisté výpočty a zkouška obnovy zálohy do prázdné databáze (PGlite). Všechna data jsou vymyšlená.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import '../vypocty.js';
const K = globalThis.K;

test('text: ořízne mezery, prázdné je null', () => {
  assert.equal(K.text('  Regál   1 '), 'Regál 1');
  assert.equal(K.text('   '), null); assert.equal(K.text(''), null); assert.equal(K.text(null), null);
});
test('regál a police: stejné místo a místnost, existující název má přednost', () => {
  const knihy = [
    { misto_id: 'a', mistnost_id: 'x', regal: 'Regál 1', police: 'Police 2' }, { misto_id: 'a', mistnost_id: 'x', regal: 'Regál 1', police: 'Police 10' },
    { misto_id: 'a', mistnost_id: null, regal: 'Skříň', police: null }, { misto_id: 'b', mistnost_id: 'y', regal: 'Jinde', police: null }
  ];
  assert.deepEqual(K.pouzite(knihy, 'regal', 'a', 'x'), ['Regál 1']);
  assert.deepEqual(K.pouzite(knihy, 'police', 'a', 'x', 'regál 1'), ['Police 2', 'Police 10']);
  assert.deepEqual(K.pouzite(knihy, 'regal', 'a', null), ['Skříň']);
  assert.equal(K.sjednot(' regál  1 ', ['Regál 1']), 'Regál 1');
  assert.equal(K.sjednot('Regál 2', ['Regál 1']), 'Regál 2');
  assert.equal(K.sjednot('  ', ['Regál 1']), null);
});
test('změny: jen změněná pole, místo vždy s místností', () => {
  const k = { nazev: 'A', autor: null, misto_id: 'm1', mistnost_id: 'r1' };
  assert.deepEqual(K.zmeny(k, { ...k }), {});
  assert.deepEqual(K.zmeny(k, { ...k, nazev: 'B' }), { nazev: 'B' });
  assert.deepEqual(K.zmeny(k, { ...k, misto_id: 'm2', mistnost_id: null }), { misto_id: 'm2', mistnost_id: null });
  assert.deepEqual(K.zmeny({ ...k, mistnost_id: null }, { ...k, misto_id: 'm2', mistnost_id: null }), { misto_id: 'm2', mistnost_id: null });
  assert.deepEqual(K.zmeny(k, { ...k, mistnost_id: 'r2' }), { misto_id: 'm1', mistnost_id: 'r2' });
});
test('stejná kniha: podle ISBN, jinak název a autor bez diakritiky', () => {
  const s = [{ id: 1, nazev: 'Žlutý dům', autor: 'Jan Vzor', isbn: '9788000000015' }];
  assert.equal(K.stejne(s, { id: 2, nazev: 'zluty  DUM', autor: 'jan vzor' }).length, 1);
  assert.equal(K.stejne(s, { id: 2, nazev: 'Jiný', isbn: '9788000000015' }).length, 1);
  assert.equal(K.stejne(s, { id: 2, nazev: 'Žlutý dům', autor: 'Jan Vzor', isbn: '9788000000022' }).length, 0); // jiné vydání
  assert.equal(K.stejne(s, { id: 1, nazev: 'Žlutý dům', autor: 'Jan Vzor' }).length, 0);
});
test('česká čísla, číslo knihy a datum souboru', () => {
  assert.deepEqual([0, 1, 2, 4, 5, 22].map(K.knih), ['0 knih', '1 kniha', '2 knihy', '4 knihy', '5 knih', '22 knih']);
  assert.equal(K.cislo(7), 'K0007'); assert.equal(K.cislo(12345), 'K12345');
  assert.equal(K.den(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
});
test('záloha odmítne knihu bez existujícího místa nebo s cizí místností', () => {
  const d = { mista: [{ id: 'm' }, { id: 'n' }], mistnosti: [{ id: 'r', misto_id: 'n' }], zanry: [], knihy: [{ id: 1, misto_id: 'x' }] };
  const pokus = (kniha) => () => K.zaloha({ ...d, knihy: [kniha] }, 2, new Date());
  assert.throws(pokus({ misto_id: 'x' }), /změnil/);
  assert.throws(pokus({ misto_id: 'm', mistnost_id: 'r' }), /změnil/);
  assert.throws(pokus({ misto_id: 'm', zanr_id: 'z' }), /změnil/);
  assert.equal(pokus({ misto_id: 'n', mistnost_id: 'r' })().pocty.knihy, 1);
});

// Stejný postup je v sql/obnova_zalohy.sql
test('obnova: 1 250 knih ze zálohy do prázdné databáze, všechna pole shodná a číslování naváže', async () => {
  const A = randomUUID(), B = randomUUID();
  const cti = (f) => readFileSync(new URL('../sql/' + f, import.meta.url), 'utf8');
  const nova = async () => {
    const db = new PGlite();
    await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      insert into auth.users values ('${A}'), ('${B}');`);
    await db.exec(cti('001_init.sql'));
    return db;
  };
  // jako PostgREST: řádky jako JSON, časy jako text
  const nacti = async (db) => Object.fromEntries(await Promise.all(['mista', 'mistnosti', 'zanry', 'knihy'].map(async (t) =>
    [t, (await db.query(`select coalesce(json_agg(x order by id), '[]')::text j from knihovna.${t} x`)).rows[0].j]).map(async (p) => { const [t, j] = await p; return [t, JSON.parse(j)]; })));
  const [stara, prazdna] = await Promise.all([nova(), nova()]);
  await stara.exec(`
    insert into knihovna.mista (nazev, poradi) values ('Dům', 1), ('Chalupa', 2);
    insert into knihovna.mistnosti (misto_id, nazev) select id, 'Ložnice' from knihovna.mista;
    insert into knihovna.knihy (nazev, autor, isbn, rok, kusu, misto_id, mistnost_id, zanr_id, regal, poznamka, pridal, upravil, vytvoreno, upraveno)
    select 'Ukázka „' || n || '“ ěščřžýáíé ĚŠČŘŽÝÁÍÉ ďťňúů', case when n % 3 = 0 then 'Autor ' || n end, null, 1900 + n % 120, 1 + n % 2, r.misto_id, r.id,
      (select id from knihovna.zanry order by poradi limit 1), 'Regál ' || n % 7, E'řádek 1\\nřádek 2 '' "', '${A}', '${B}', '2026-01-02 03:04:05.123456+00', '2026-05-06 07:08:09.654321+00'
    from generate_series(1, 1250) n join lateral (select * from knihovna.mistnosti order by nazev, id offset n % 2 limit 1) r on true;
    delete from knihovna.knihy where cislo = 5;`);
  const puvodni = await nacti(stara);
  const soubor = JSON.stringify(K.zaloha(puvodni, 2, new Date()), null, 1); // stejné odsazení jako zalohuj() v app.js
  assert.match(readFileSync(new URL('../app.js', import.meta.url), 'utf8'), /new File\(\[JSON\.stringify\(z, null, 1\)\]/);
  assert.equal(JSON.parse(soubor).pocty.knihy, 1249);
  console.log('velikost zálohy 1 249 knih: ' + Math.round(Buffer.byteLength(soubor) / 1024) + ' kB');

  const obnova = cti('obnova_zalohy.sql');
  assert.equal(obnova.split('SEM_VLOZ_OBSAH_ZALOHY').length, 2); // zástupný text jen jednou
  assert.match(obnova, /^set client_encoding to 'UTF8';[\x20-\x7e]*\r?\n/); // první řádek, bez BOM a bez diakritiky
  await assert.rejects(prazdna.exec(obnova), /zaloh/i); // bez vloženého souboru se nic nestane
  await prazdna.exec('rollback').catch(() => {});
  // nesedící nebo chybějící počet kterékoli tabulky obnovu zastaví a nic nezůstane
  const predtim = await nacti(prazdna);
  for (const t of ['mista', 'mistnosti', 'zanry', 'knihy']) {
    for (const pocet of [JSON.parse(soubor).pocty[t] + 1, undefined]) {
      const vadna = JSON.parse(soubor); vadna.pocty[t] = pocet;
      await assert.rejects(prazdna.exec(obnova.replace('SEM_VLOZ_OBSAH_ZALOHY', () => JSON.stringify(vadna, null, 1))), new RegExp('Pocet nesedi \\(' + t + '\\)'));
      await prazdna.exec('rollback');
      assert.deepEqual(await nacti(prazdna), predtim);
    }
  }
  // soubor vložený ve Windows může mít konce řádků CRLF
  await prazdna.exec(obnova.replace('SEM_VLOZ_OBSAH_ZALOHY', () => soubor).replace(/\r?\n/g, '\r\n'));
  assert.deepEqual(await nacti(prazdna), puvodni);
  const znaky = (await prazdna.query(`select count(*)::int n from knihovna.knihy where nazev like '%ěščřžýáíé ĚŠČŘŽÝÁÍÉ ďťňúů'`)).rows[0].n;
  assert.equal(znaky, 1249);
  const m = puvodni.mista[0].id;
  assert.equal((await prazdna.query(`insert into knihovna.knihy (nazev, misto_id) values ('Další', '${m}') returning cislo`)).rows[0].cislo, 1251);
  await assert.rejects(prazdna.exec(obnova.replace('SEM_VLOZ_OBSAH_ZALOHY', () => soubor)), /prazdn/i); // do plné databáze ne
});

test('záloha řadí knihy podle čísla a data v appce nechá, jak jsou', () => {
  const k = (cislo) => ({ id: 'k' + cislo, cislo, misto_id: 'm' }), knihy = [k(10), k(2), k(1)];
  const z = K.zaloha({ mista: [{ id: 'm' }], mistnosti: [], zanry: [], knihy }, 1, new Date());
  assert.deepEqual(z.knihy.map((x) => x.cislo), [1, 2, 10]); assert.equal(knihy[0].cislo, 10);
});

test('stejná kniha podle hřbetu: název bez ohledu na zápis, autor může chybět nebo být jen příjmení', () => {
  const S = [{ id: 'a', nazev: 'Vlak do Nikam', autor: 'Jana Vzorová' }, { id: 'b', nazev: 'Maják', autor: null }];
  const n = (nazev, autor = null) => K.stejneNaPolici(S, { id: 'x', nazev, autor }).map((k) => k.id).join();
  assert.equal(n('VLAK DO NIKAM'), 'a'); assert.equal(n('Vlak do Nikam!', 'VZOROVÁ'), 'a'); assert.equal(n('Maják', 'Petr Ukázka'), 'b');
  assert.equal(n('Vlak do Nikam', 'Petr Ukázka'), ''); assert.equal(n('Vlak'), '');
  assert.equal(K.stejneNaPolici(S, S[0]).length, 0);
});
test('velikost fotky pro AI: strany i tokeny v mezích, nezvětšuje', () => {
  for (const [w, h] of [[4032, 3024], [3024, 4032], [8000, 1000], [2000, 2000], [5712, 4284]]) {
    const r = K.rozmerFotky(w, h);
    assert.ok(Math.max(r.w, r.h) <= 2576 && Math.ceil(r.w / 28) * Math.ceil(r.h / 28) <= 4784, w + 'x' + h);
    assert.ok(Math.abs(r.w / r.h - w / h) / (w / h) < 0.01);
  }
  assert.deepEqual(K.rozmerFotky(800, 600), { w: 800, h: 600 });
});
test('hledání podle slov, čísla a ISBN', () => {
  const k = { nazev: 'Žluťoučký kůň', podtitul: 'Druhý díl', autor: 'Eva Říhová', isbn: '9788000000015', cislo: 42 };
  const najde = (q, isbn) => K.hledac(q, isbn)(k);
  for (const q of ['', 'zlutoucky', 'KŮŇ říh', 'dil druhy', 'k0042', 'K42', '42', 'k004', '0000001', '978-80-00 00001-5', '978 80 00']) assert.ok(najde(q), q);
  for (const q of ['zluty', 'k0043', '4', 'kun novak', '800', '1984']) assert.ok(!najde(q), q);
  assert.ok(najde('8000000016', '9788000000015'), 'desetimístné ISBN');
  assert.ok(!K.hledac('1234')({ nazev: 'x', isbn: null, cislo: 1 }));
});
test('filtr a řazení', () => {
  const k = (cislo, x) => ({ cislo, nazev: 'N' + cislo, misto_id: 'a', mistnost_id: null, regal: null, police: null, zanr_id: null, stav: null, prodejni_stav: 'nechat', vytvoreno: '2027-01-01T10:00:00+00:00', ...x });
  const v = [k(1, { mistnost_id: 'r', regal: 'Regál 1' }), k(2, { regal: 'regál 1', zanr_id: 'z', prodejni_stav: 'na_prodej' }), k(3, { misto_id: 'b', stav: 'dobra' })], c = (f) => K.filtruj(v, f).map((x) => x.cislo);
  assert.deepEqual([c({}), c({ misto: 'a' }), c({ bezMistnosti: true }), c({ regal: 'REGÁL 1' }), c({ zanr: '-' }), c({ zanr: 'z' }), c({ stav: '-' }), c({ stav: 'dobra', misto: 'a' }), c({ prodej: true })], [[1, 2, 3], [1, 2], [2, 3], [1, 2], [1, 3], [2], [1, 2], [], [2]]);
  assert.deepEqual(K.nazvy(v, 'regal'), ['Regál 1']); assert.deepEqual(K.nazvy(v.slice().reverse(), 'regal'), ['Regál 1'], 'nezáleží na pořadí');
  assert.deepEqual(K.nazvy(v.concat(k(4, { regal: 'regál 1' })), 'regal'), ['regál 1'], 'častější zápis');
  const r = [k(1, { nazev: 'Chata', autor: 'Adam Zlý' }), k(2, { nazev: 'Cíl', autor: 'Zora Čápová, Adam Abc' }), k(3, { nazev: 'Hora', autor: null }), k(4, { nazev: 'Čas', autor: 'Cílek, Jan', vytvoreno: '2027-01-01T10:00:00.5+00:00' })], s = (t) => K.serazene(r, t).map((x) => x.cislo);
  assert.deepEqual(s('nazev'), [2, 4, 3, 1]); assert.deepEqual(s('autor'), [4, 2, 1, 3]); assert.deepEqual(s('nove'), [4, 3, 2, 1]);
});

test('filtr: autor i jako spoluautor, nakladatel, jazyk a bez ISBN; napovídání podle slov bez diakritiky', () => {
  const v = [{ id: 1, autor: 'Eva Áronová, Adam Zlý', nakladatel: 'Vzor', jazyk: 'čeština', isbn: '9788000000015' }, { id: 2, autor: 'adam zlý', nakladatel: 'vzor', jazyk: 'angličtina', isbn: null }, { id: 3, autor: null, nakladatel: null, jazyk: null, isbn: null }];
  const c = (f) => K.filtruj(v, f).map((k) => k.id);
  assert.deepEqual([c({ autor: 'Adam Zlý' }), c({ autor: 'Adam' }), c({ nakladatel: 'VZOR' }), c({ jazyk: 'čeština' }), c({ bezIsbn: true }), c({ autor: 'Adam Zlý', bezIsbn: true })], [[1, 2], [], [1, 2], [1], [2, 3], [2]]);
  assert.deepEqual(K.jmenaAutoru(v), ['Adam Zlý', 'Eva Áronová']);
  const n = ['Adam Zlý', 'Eva Áronová', 'Karel Čáp'];
  assert.deepEqual([K.naseptej(n, 'zly a'), K.naseptej(n, 'aro'), K.naseptej(n, 'l'), K.naseptej(n, 'onov'), K.naseptej(n, ' ')], [['Adam Zlý'], ['Eva Áronová'], [], ['Eva Áronová'], []]);
});
test('vazba: stejný název má vždy stejný vzhled, hřbet má aspoň 44 px a barvy jsou rozložené', () => {
  assert.deepEqual(K.vazba('Zahrada za mlhou'), { barva: 2, sirka: 52, vyska: 174 });
  assert.deepEqual(K.vazba('  ZAHRADA za  mlhou'), K.vazba('Zahrada za mlhou'));
  const pocty = Array(7).fill(0);
  for (let i = 0; i < 7000; i++) { const v = K.vazba('Kniha číslo ' + i); pocty[v.barva]++; assert.ok(v.sirka >= 44 && v.sirka <= 56 && v.vyska >= 166 && v.vyska <= 188); }
  assert.ok(Math.min(...pocty) > 800 && Math.max(...pocty) < 1200, pocty.join());
});
test('police: místo, místnost, regál, police a knihy podle názvu; bez regálu nebo police až na konci', () => {
  const k = (cislo, nazev, misto_id, mistnost_id, regal, police) => ({ id: cislo, cislo, nazev, misto_id, mistnost_id, regal, police });
  const r = K.naPolice([k(1, 'Ž', 'a', 'r2', 'Regál 1', 'Police 1'), k(2, 'B', 'b', null, 'Regál 1', 'Police 1'), k(3, 'Č', 'a', 'r1', 'Regál 10', 'Police 1'), k(4, 'C', 'a', 'r1', 'regál 2', 'police 1'), k(5, 'A', 'a', 'r1', 'Regál 2', 'Police 1'),
    k(6, 'X', 'a', 'r1', 'Regál 2', null), k(7, 'D', 'a', 'r1', null, 'Police 1'), k(8, 'E', 'a', null, 'Regál 1', 'Police 1')], [{ id: 'a' }, { id: 'b' }], [{ id: 'r1' }, { id: 'r2' }]);
  assert.deepEqual(r.map((p) => [p.regal, p.police, p.knihy.map((x) => x.id)]), [['Regál 2', 'Police 1', [5, 4]], ['Regál 10', 'Police 1', [3]], ['Regál 1', 'Police 1', [1]], ['Regál 1', 'Police 1', [8]], ['Regál 1', 'Police 1', [2]], [undefined, undefined, [7, 6]]]);
  assert.equal(r.at(-1).zbytek, true);
});
test('seradPodle: oba směry, prázdné vždy na konci, česká abeceda', () => {
  const k = (cislo, nazev, autor) => ({ cislo, nazev, autor }), x = [k(1, 'Chata', null), k(2, 'Cesta', 'Z'), k(3, 'Čáp', 'A'), k(4, 'Dům', '')];
  const jdi = (dolu) => globalThis.K.seradPodle(x, (a) => a.autor, dolu).map((a) => a.nazev);
  assert.deepEqual(jdi(false), ['Čáp', 'Cesta', 'Dům', 'Chata']);
  assert.deepEqual(jdi(true), ['Cesta', 'Čáp', 'Dům', 'Chata']);
});
test('půlnoc v Praze: zima, léto, den změny času i těsně kolem půlnoci', () => {
  const p = (t) => globalThis.K.pulnoc(new Date(t)).toISOString();
  assert.equal(p('2027-01-02T10:00:00Z'), '2027-01-01T23:00:00.000Z'); assert.equal(p('2027-07-02T10:00:00Z'), '2027-07-01T22:00:00.000Z');
  assert.equal(p('2027-01-02T22:59:59.900Z'), '2027-01-01T23:00:00.000Z'); assert.equal(p('2027-01-02T23:00:00Z'), '2027-01-02T23:00:00.000Z');
  assert.equal(p('2027-03-28T12:00:00Z'), '2027-03-27T23:00:00.000Z'); assert.equal(p('2027-10-31T12:00:00Z'), '2027-10-30T22:00:00.000Z');
});
