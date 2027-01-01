// Edge Function knihovna-cti-polici: skutečná logika (jadro.ts) a skutečné SQL (PGlite), AI je jen napodobená.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { obsluz, prevezmi, PROMPT, MAX_FOTKA } from '../supabase/functions/knihovna-cti-polici/jadro.ts';

const A = '11111111-1111-1111-1111-111111111111', C = '33333333-3333-3333-3333-333333333333';
const cti = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const SEZNAM = { knihy: [{ nazev: ' Vymyšlená  kniha ', autor: 'Jana Vzorová', nakladatel: null, jistota: 'precteno' }, { nazev: 'Půlka náz', autor: null, nakladatel: '', jistota: 'castecne' }, { nazev: ' ', autor: null, nakladatel: null, jistota: 'castecne' }], necitelnych: 1, upozorneni: ['zakryte', 'nesmysl'] };
const usage = { input_tokens: 3900, output_tokens: 700, cache_creation_input_tokens: 0, cache_read_input_tokens: 1019 };
const odp = (x = {}) => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(SEZNAM) }], usage, ...x });
let db, misto, volani, ai, log, rpcChyba, prihlasen, n = 0;

before(async () => {
  db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin; create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated; insert into auth.users values ('${A}'), ('${C}');`);
  await db.exec(cti('sql/001_init.sql')); await db.exec(cti('sql/002_fotka_police.sql'));
  await db.exec(`insert into knihovna.clenove values ('${A}', 'Člen A')`);
  misto = (await db.query(`insert into knihovna.mista (nazev) values ('Dům') returning id`)).rows[0].id;
});
beforeEach(() => { volani = []; ai = async () => odp(); log = []; rpcChyba = null; prihlasen = true; });

const jwt = (sub, za = 3600) => 'x.' + Buffer.from(JSON.stringify({ sub, exp: Date.now() / 1000 + za })).toString('base64url') + '.x';
const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from('fotka ' + ++n)]);
function posli(foto, { kdo = A, za, udaje = {}, klic = true, ...init } = {}) {
  const f = new FormData(); f.set('foto', new Blob([foto]), 'police.jpg'); f.set('udaje', JSON.stringify({ misto_id: misto, regal: ' Regál 1 ', ...udaje }));
  return obsluz(new Request('http://x/', { method: 'POST', body: f, headers: kdo ? { authorization: 'Bearer ' + jwt(kdo, za) } : {}, ...init }), {
    klicNastaven: klic, pauza: 1, log: (z) => log.push(z), uzivatel: async () => prihlasen ? null : 'bad_jwt',
    ai: async (b64) => { volani.push(b64); return ai(); },
    rpc: async (fn, p = {}) => {
      const ch = rpcChyba?.(fn); if (ch) return { data: null, error: ch };
      await db.exec(`select set_config('request.jwt.claim.sub', '${kdo}', false); set role authenticated;`);
      try {
        const k = Object.keys(p);
        return { data: (await db.query(`select knihovna.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) r`, k.map((x) => x === 'p_knihy' && p[x] ? JSON.stringify(p[x]) : p[x]))).rows[0].r, error: null };
      } catch (e) { return { data: null, error: { code: e.code, message: e.message } }; } finally { await db.exec('reset role'); }
    }
  }).then(async (r) => ({ status: r.status, hlavicky: r.headers, ...(r.status === 204 ? {} : await r.json()) }));
}
const spotreba = async () => (await db.query('select * from knihovna.spotreba_ai order by cas desc limit 1')).rows[0];
const pocet = async () => (await db.query('select count(*)::int n from knihovna.spotreba_ai')).rows[0].n;

test('prompt je shodný s tím, který prošel etapou 1', () => {
  assert.equal(PROMPT, cti('scripts/cti_polici.py').replace(/\r/g, '').match(/^PROMPT = """([\s\S]*?)"""/m)[1]);
  assert.ok(cti('api.js').includes(cti('supabase/functions/knihovna-cti-polici/index.ts').match(/sb_publishable_\w+/)[0]));
});
test('přečte fotku jedním voláním, uloží seznam a spotřebu', async () => {
  const foto = jpeg(), r = await posli(foto);
  assert.equal(r.status, 200); assert.equal(r.stav, 'hotovo'); assert.equal(r.nove, true); assert.equal(r.hlavicky.get('access-control-allow-origin'), '*');
  assert.deepEqual(volani, [Buffer.from(foto).toString('base64')]);
  assert.deepEqual(r.sken.knihy.map((k) => [k.nazev, k.autor, k.nakladatel, k.jistota]), [['Vymyšlená kniha', 'Jana Vzorová', null, 'precteno'], ['Půlka náz', null, null, 'castecne']]);
  assert.equal(r.sken.necitelnych, 2); assert.deepEqual(r.sken.upozorneni, ['zakryte']); assert.equal(r.sken.regal, 'Regál 1');
  const s = await spotreba();
  assert.deepEqual([s.vysledek, s.vstup, s.vystup, s.cache_zapis, s.cache_cteni, s.model, s.effort, s.velikost, s.delka_promptu], ['ok', 3900, 700, 0, 1019, 'claude-sonnet-5-6', 'medium', foto.length, PROMPT.length]);
  assert.ok(!log.join().includes('Vymyšlená'), 'v logu nejsou názvy');
  // stejná fotka podruhé, i s „znovu“: uložený seznam zdarma
  for (const znovu of [false, true]) { const d = await posli(foto, { udaje: { znovu } }); assert.equal(d.stav, 'hotovo'); assert.equal(d.sken.knihy.length, 2); }
  assert.equal(volani.length, 1);
});
test('bez přihlášení, bez členství, bez klíče a s krátkou platností se AI ani databáze nezavolá', async () => {
  const pred = await pocet();
  for (const [volby, status, duvod] of [[{ kdo: null }, 401, 'prihlaseni'], [{ za: 100 }, 401, 'prihlaseni'], [{ kdo: C }, 403, 'pristup'], [{ klic: false }, 503, 'klic']]) {
    const r = await posli(jpeg(), volby); assert.deepEqual([r.status, r.stav, r.duvod], [status, 'chyba', duvod]);
  }
  log = []; await posli(jpeg(), { za: 100 }); assert.deepEqual(log, ['přihlášení: krátká platnost tokenu', 'odmítnuto: prihlaseni']);
  log = []; prihlasen = false; assert.equal((await posli(jpeg())).status, 401); assert.deepEqual(log, ['přihlášení: bad_jwt', 'odmítnuto: prihlaseni']);
  assert.equal(volani.length, 0); assert.equal(await pocet(), pred);
});
test('nesprávný soubor a požadavek', async () => {
  const pred = await pocet();
  assert.equal((await posli(Buffer.from('<svg/>'))).duvod, 'typ');
  const velka = new Uint8Array(MAX_FOTKA + 1); velka.set([0xff, 0xd8, 0xff]); assert.equal((await posli(velka)).status, 413);
  assert.equal((await posli(jpeg(), { body: 'nic' })).duvod, 'pozadavek');
  assert.equal((await posli(jpeg(), { method: 'GET', body: undefined })).status, 405);
  const o = await posli(jpeg(), { method: 'OPTIONS', body: undefined, headers: { 'access-control-request-headers': 'authorization,x-neco' } });
  assert.equal(o.status, 204); assert.equal(o.hlavicky.get('access-control-allow-headers'), 'authorization,x-neco');
  assert.equal((await posli(jpeg(), { udaje: { misto_id: 'nesmysl' } })).duvod, 'databaze');
  assert.equal(volani.length, 0); assert.equal(await pocet(), pred);
});
test('odmítnutá nebo neúplná odpověď: nic se nepřevezme, spotřeba se zapíše, samo se nic neopakuje', async () => {
  const utnuty = [{ type: 'text', text: JSON.stringify(SEZNAM).slice(0, 80) }];
  for (const [x, vysledek] of [[{ stop_reason: 'refusal', content: [] }, 'odmitnuto'], [{ stop_reason: 'max_tokens', content: utnuty }, 'neuplne'], [{ stop_reason: 'schema_enforcement_failed' }, 'neuplne'], [{ content: utnuty }, 'neuplne'], [{ content: [] }, 'neuplne']]) {
    volani = []; ai = async () => odp(x);
    const foto = jpeg(), r = await posli(foto);
    assert.deepEqual([r.stav, r.duvod, r.sken.knihy, r.sken.stav], ['chyba', vysledek, null, 'chyba']);
    const s = await spotreba(); assert.deepEqual([s.vysledek, s.vystup], [vysledek, 700]);
    assert.equal((await posli(foto)).stav, 'selhalo'); assert.equal(volani.length, 1);
    ai = async () => odp(); assert.equal((await posli(foto, { udaje: { znovu: true } })).stav, 'hotovo'); assert.equal(volani.length, 2);
  }
});
test('chyby API: důvod pro appku, jedno volání', async () => {
  for (const [e, duvod] of [[{ status: 400 }, 'odmitl_api'], [{ status: 401 }, 'odmitl_api'], [{ status: 429 }, 'odmitl_api'], [{ status: 529 }, 'pretizeno'], [{ name: 'APIConnectionTimeoutError' }, 'spojeni']]) {
    volani = []; ai = async () => { throw Object.assign(new Error('tajné'), e); };
    const r = await posli(jpeg()); assert.deepEqual([r.stav, r.duvod, volani.length], ['chyba', duvod, 1]);
    assert.equal((await spotreba()).vysledek, 'chyba');
  }
  assert.ok(!log.join().includes('tajné'));
});
test('dvě zařízení se stejnou fotkou najednou: jedno volání AI', async () => {
  let pust; const cekej = new Promise((h) => { pust = h; }); ai = async () => { await cekej; return odp(); };
  const foto = jpeg(), prvni = posli(foto);
  while (!volani.length) await new Promise((h) => setTimeout(h, 5));
  assert.equal((await posli(foto, { udaje: { znovu: true } })).stav, 'bezi');
  pust(); assert.equal((await prvni).stav, 'hotovo'); assert.equal(volani.length, 1);
});
test('výpadek databáze při zápisu: opakuje se zápis, ne AI', async () => {
  let selhani = 2; rpcChyba = (fn) => fn === 'dokonci_cteni' && selhani-- > 0 && { message: 'výpadek' };
  assert.equal((await posli(jpeg())).stav, 'hotovo'); assert.equal(volani.length, 1);
  rpcChyba = (fn) => fn === 'dokonci_cteni' && { message: 'výpadek' };
  const r = await posli(jpeg()); assert.deepEqual([r.status, r.duvod, volani.length], [502, 'zapis', 2]);
  rpcChyba = (fn) => fn === 'rezervuj_cteni' && { message: 'výpadek' };
  assert.equal((await posli(jpeg())).duvod, 'databaze'); assert.equal(volani.length, 2);
});
test('po vyčerpání denního stropu se AI nezavolá', async () => {
  await db.exec(`insert into knihovna.spotreba_ai (misto, spoustec, model, vysledek) select 'x', 'rucni', 'x', 'chyba' from generate_series(1, 40)`);
  const r = await posli(jpeg()); assert.deepEqual([r.stav, r.strop, volani.length], ['limit', 40, 0]);
});
test('převzetí odpovědi: nesprávný tvar se odmítne', () => {
  for (const v of ['', 'null', '[]', '{}', '{"knihy":[1],"necitelnych":0,"upozorneni":[]}', JSON.stringify({ ...SEZNAM, knihy: Array(301).fill(SEZNAM.knihy[0]) })]) assert.equal(prevezmi(v), null, v.slice(0, 30));
  assert.deepEqual(prevezmi('{"knihy":[],"necitelnych":-2,"upozorneni":[]}'), { knihy: [], necitelnych: 0, upozorneni: [] });
});
