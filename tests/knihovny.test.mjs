// Převod odpovědi Knihovny.cz na vydání, paměť odpovědí a počítadlo. Všechny knihy jsou vymyšlené, na síť se nechodí.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
await import('../isbn.js'); await import('../vypocty.js');

const ISBN = '9788000000015';
const zaznam = (x = {}) => ({ id: 'a.1', title: 'Vymyšlená kniha : podtitul /', primaryAuthors: ['Jan Vzorový, 1950-'], cleanIsbn: '8000000016', publishers: ['Ukázka,'],
  publicationDates: ['2020'], edition: 'Vydání první', formats: ['0/BOOKS/'], languages: ['Czech'], ...x });
let sklad, dotazy, odpoved, rozbite;
beforeEach(() => {
  sklad = new Map(); dotazy = []; odpoved = { status: 'OK', records: [zaznam()] }; rozbite = false;
  const pozor = () => { if (rozbite) throw new Error('blokováno'); };
  globalThis.DEMO = false; globalThis.log = () => {};
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k) => { pozor(); return sklad.has(k) ? sklad.get(k) : null; }, setItem: (k, v) => { pozor(); sklad.set(k, String(v)); }, removeItem: (k) => { pozor(); sklad.delete(k); } } });
  globalThis.fetch = async (u) => {
    dotazy.push({ u: String(u), t: performance.now() });
    if (odpoved instanceof Error) throw odpoved;
    return typeof odpoved === 'number' ? { ok: false, status: odpoved } : { ok: true, status: 200, json: async () => { if (odpoved === 'html') throw new SyntaxError('x'); return odpoved; } };
  };
});
let n = 0;
const novy = async () => { await import('../knihovny.js?' + ++n); return globalThis.Knihovny; }; // jako nové otevření stránky
const isbn13 = (i) => { const s = '978' + String(i).padStart(9, '0'); let c = 0; for (let j = 0; j < 12; j++) c += s[j] * (j % 2 ? 3 : 1); return s + (10 - c % 10) % 10; };

test('údaje: podtitul, autor bez roků života, nakladatel bez čárky, rok, jazyk', async () => {
  const K1 = await novy(), v = (x) => K1.vydani({ records: [zaznam(x)] }, ISBN).vydani[0];
  assert.deepEqual(v(), { id: 'a.1', nazev: 'Vymyšlená kniha', podtitul: 'podtitul', autor: 'Jan Vzorový', nakladatel: 'Ukázka', rok: 2020, vydani: 'Vydání první', jazyk: 'čeština', isbn: ISBN, druh: 'kniha' });
  for (const [a, b] of [['Vzorový, Jan, 1900-1980', 'Vzorový, Jan'], ['Jan Vzorový', 'Jan Vzorový'], ['Jan Vzorový (1950-)', 'Jan Vzorový'], ['Jan Vzorový, 1950–2001.', 'Jan Vzorový']]) assert.equal(v({ primaryAuthors: [a] }).autor, b);
  assert.equal(v({ primaryAuthors: ['Jan Vzorový, 1950-', 'Eva Ukázková'] }).autor, 'Jan Vzorový, Eva Ukázková');
  assert.equal(v({ publicationDates: ['c2003'] }).rok, 2003);
  assert.equal(v({ title: 'Rok 1984' }).podtitul, null);
});
test('podtitul bez hranatých závorek a se čárkou místo středníku, nakladatel „A : B“ jako „A, B“', async () => {
  let K1 = await novy(); const v = (x) => K1.vydani({ records: [zaznam(x)] }, ISBN).vydani[0];
  assert.equal(v({ title: 'Vymyšlená kniha : [první příběh] ; druhý příběh ; třetí' }).podtitul, 'první příběh, druhý příběh, třetí');
  assert.equal(v({ title: 'Vymyšlená kniha : [román]' }).podtitul, 'román');
  assert.equal(v({ title: 'Vymyšlená kniha : []' }).podtitul, null);
  assert.equal(v({ publishers: ['Ukázka : Vzorek,'] }).nakladatel, 'Ukázka, Vzorek');
  assert.equal(v({ publishers: ['Ukázka:Vzorek'] }).nakladatel, 'Ukázka:Vzorek');
  // odpověď uložená verzí 3 se upraví při čtení, nový dotaz nejde ven
  sklad.set('knihovna-odpovedi', JSON.stringify([[ISBN, { vydani: [{ ...v(), podtitul: '[a] ; b', nakladatel: 'A : B' }], celkem: 1 }]]));
  K1 = await novy(); const r = (await K1.najdi(ISBN)).vydani[0];
  assert.deepEqual([r.podtitul, r.nakladatel, dotazy.length], ['a, b', 'A, B', 0]);
});
test('typ: e-kniha a audiokniha se neoznačí jako tištěná ani s BOOKS v názvu, tištěná zůstane první', async () => {
  const K1 = await novy(), typ = (...f) => K1.vydani({ records: [zaznam({ formats: f })] }, ISBN).vydani[0].druh;
  for (const [f, druh] of [['0/BOOKS/', 'kniha'], ['0/EBOOK/', 'e-kniha'], ['0/EBOOKS/', 'e-kniha'], ['0/AUDIO/', 'audiokniha'], ['0/AUDIOBOOKS/', 'audiokniha'], ['0/AUDIO_BOOKS/', 'audiokniha'], ['0/MAPS/', 'jiný typ']]) assert.equal(typ(f), druh, f);
  assert.equal(typ('0/BOOKS/', '1/BOOKS/EBOOKS/'), 'e-kniha');
  const r = K1.vydani({ records: [zaznam({ id: 'e', formats: ['0/EBOOKS/'] }), zaznam({ id: 'a', formats: ['0/AUDIOBOOKS/'] }), zaznam({ id: 'k' })] }, ISBN);
  assert.deepEqual(r.vydani.map((v) => v.id), ['k', 'e', 'a']);
});
test('chybějící a nečekaná pole nespadnou a jsou prázdná', async () => {
  const K1 = await novy();
  assert.deepEqual(K1.vydani({ records: [{ id: 'x', title: 'Jen název' }] }, ISBN).vydani[0], { id: 'x', nazev: 'Jen název', podtitul: null, autor: null, nakladatel: null, rok: null, vydani: null, jazyk: null, isbn: null, druh: 'jiný typ' });
  assert.deepEqual(K1.vydani({ records: [{ id: 'x' }, { title: null, primaryAuthors: [null, 5], publishers: {} }] }, ISBN), { vydani: [], celkem: 0 });
  assert.deepEqual(K1.vydani({}, ISBN), { vydani: [], celkem: 0 });
});
test('stejné vydání z více knihoven se sloučí a doplní, tištěné je první, nejvýš 4', async () => {
  const K1 = await novy();
  const r = K1.vydani({ records: [
    zaznam({ id: 'e', formats: ['0/EBOOK/'] }), zaznam({ id: 'bez', edition: '', languages: [] }), zaznam({ id: 'b', title: 'Vymyšlená kniha podtitul', primaryAuthors: ['Vzorový Jan'], publishers: ['UKÁZKA'] }),
    zaznam({ id: 'jiny', publicationDates: ['2001'], cleanIsbn: '' })] }, ISBN);
  assert.deepEqual(r.vydani.map((v) => v.id), ['bez', 'jiny', 'e']);
  assert.equal(r.vydani[0].vydani, 'Vydání první'); assert.equal(r.vydani[0].jazyk, 'čeština');
  const mnoho = K1.vydani({ records: [1, 2, 3, 4, 5, 6].map((i) => zaznam({ id: 'm' + i, publicationDates: [String(2000 + i)] })) }, ISBN);
  assert.equal(mnoho.vydani.length, 4); assert.equal(mnoho.celkem, 6);
});
test('stejný dotaz jde ven jednou, i po novém otevření; nenalezená kniha také', async () => {
  let K1 = await novy();
  await K1.najdi(ISBN); await K1.najdi(ISBN); K1 = await novy(); await K1.najdi(ISBN);
  assert.equal(dotazy.length, 1); assert.equal(K1.zbyva(), 19);
  assert.match(dotazy[0].u, /^https:\/\/www\.knihovny\.cz\/api\/v1\/search\?lookfor=9788000000015&type=AllFields&limit=10&/);
  odpoved = { status: 'OK', resultCount: 0 };
  await K1.najdi(isbn13(7)); assert.deepEqual(await K1.najdi(isbn13(7)), { vydani: [], celkem: 0 });
  assert.equal(dotazy.length, 2);
});
test('dva dotazy najednou: jdou po jednom s pauzou aspoň 0,7 s, dva stejné jen jednou', async () => {
  const K1 = await novy();
  await Promise.all([K1.najdi(isbn13(1)), K1.najdi(isbn13(1)), K1.najdi(isbn13(2))]);
  assert.equal(dotazy.length, 2);
  assert.ok(dotazy[1].t - dotazy[0].t >= 695, 'pauza ' + (dotazy[1].t - dotazy[0].t));
});
test('uloží se posledních 200 odpovědí', async () => {
  sklad.set('knihovna-odpovedi', JSON.stringify(Array.from({ length: 200 }, (_, i) => [isbn13(i), { vydani: [], celkem: 0 }])));
  const K1 = await novy(); await K1.najdi(ISBN);
  const ulozene = JSON.parse(sklad.get('knihovna-odpovedi'));
  assert.equal(ulozene.length, 200); assert.equal(ulozene[199][0], ISBN); assert.equal(ulozene[0][0], isbn13(1));
});
test('odhlášení smaže odpovědi, počítadlo zůstane, rozběhnutý dotaz už nic neuloží', async () => {
  const K1 = await novy(); await K1.najdi(ISBN);
  const druhy = K1.najdi(isbn13(5)).catch((e) => e);
  await new Promise((r) => setTimeout(r, 50)); K1.zapomen();
  assert.equal((await druhy).druh, 'odhlaseni');
  assert.ok(!sklad.get('knihovna-odpovedi')); assert.equal(sklad.get('knihovna-dotazu'), '1'); assert.equal(K1.zbyva(), 19);
  let pust; const puvodni = globalThis.fetch; globalThis.fetch = async (u) => { await new Promise((r) => { pust = r; }); return puvodni(u); };
  const treti = K1.najdi(isbn13(6)); while (!pust) await new Promise((r) => setTimeout(r, 20));
  K1.zapomen(); pust(); await treti;
  assert.ok(!sklad.get('knihovna-odpovedi')); assert.equal(K1.zbyva(), 18);
});
test('když localStorage nejde nebo má nesmysl, paměť i počítadlo drží do zavření', async () => {
  sklad.set('knihovna-odpovedi', '{"x":1}');
  let K1 = await novy(); await K1.najdi(ISBN); assert.equal(dotazy.length, 1);
  rozbite = true; K1 = await novy();
  await K1.najdi(ISBN); await K1.najdi(ISBN); assert.equal(dotazy.length, 2); assert.equal(K1.zbyva(), 19);
  K1.zapomen(); await new Promise((r) => setTimeout(r, 10)); await K1.najdi(ISBN); assert.equal(dotazy.length, 3);
});
test('limit 20 dotazů: uložené odpovědi jdou dál, nový dotaz ne', async () => {
  sklad.set('knihovna-dotazu', '19');
  const K1 = await novy(); await K1.najdi(ISBN); assert.equal(K1.zbyva(), 0);
  await assert.rejects(K1.najdi(isbn13(3)), (e) => e.druh === 'limit' && /20 dotazů/.test(e.message));
  await K1.najdi(ISBN); assert.equal(dotazy.length, 1);
});
test('odmítnutí robotům: další dotazy se půl hodiny neposílají', async () => {
  for (const s of [403, 418, 429]) {
    const K1 = await novy(); odpoved = s; dotazy.length = 0;
    await assert.rejects(K1.najdi(ISBN), (e) => e.druh === 'zastaveno');
    odpoved = { status: 'OK', records: [] };
    await assert.rejects(K1.najdi(isbn13(4)), (e) => e.druh === 'zastaveno');
    assert.equal(dotazy.length, 1);
  }
});
test('výpadek se neuloží a nic se samo neopakuje', async () => {
  for (const o of [new TypeError('fetch failed'), 503, 'html', { status: 'ERROR' }]) {
    const K1 = await novy(); odpoved = o; dotazy.length = 0;
    await assert.rejects(K1.najdi(ISBN), (e) => e.druh === 'vypadek');
    assert.equal(dotazy.length, 1); assert.ok(!sklad.get('knihovna-odpovedi'));
  }
});

test('hledání podle názvu a autora: stejné počítadlo i paměť, záznam bez ISBN nemá přednost', async () => {
  const K1 = await novy();
  odpoved = { status: 'OK', records: [zaznam({ id: 'bez', cleanIsbn: '', publicationDates: ['1999'] }), zaznam({ id: 's' })] };
  const r = await K1.najdi('Vymyšlená kniha Vzorový');
  assert.deepEqual(r.vydani.map((v) => v.id), ['bez', 's']); assert.equal(K1.zbyva(), 19);
  await K1.najdi('Vymyšlená kniha Vzorový'); assert.equal(dotazy.length, 1);
});
