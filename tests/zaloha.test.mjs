// Připomínka zálohy a skript na kontrolu souboru. Všechna data jsou vymyšlená.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import '../vypocty.js';
const K = globalThis.K, DEN = 86400000;

const UCET = randomUUID(), CAS = '2026-05-06T07:08:09.654321+00:00';
function soupis() {
  const misto = { id: randomUUID(), nazev: 'TAJNEMISTO', poradi: 1, vytvoreno: CAS }, mistnost = { id: randomUUID(), misto_id: misto.id, nazev: 'TAJNAMISTNOST', poradi: 1, vytvoreno: CAS };
  const zanr = { id: randomUUID(), nazev: 'TAJNYZANR', poradi: 1 };
  const kniha = (cislo) => ({ id: randomUUID(), cislo, nazev: 'TAJNAKNIHA ' + cislo, podtitul: null, autor: 'TAJNYAUTOR', isbn: null, nakladatel: null, rok: 2001, vydani: null, jazyk: null, vazba: null, zanr_id: zanr.id, sada: null, kusu: 1,
    misto_id: misto.id, mistnost_id: mistnost.id, regal: 'TAJNYREGAL', police: null, stav: null, poznamka: 'řádek\n„uvozovky“ $1 $& \\', prodejni_stav: 'nechat', cena_kc: null, zdroj: 'rucne', knihovny_cz_id: null, pridal: UCET, vytvoreno: CAS, upravil: UCET, upraveno: CAS });
  return { mista: [misto], mistnosti: [mistnost], zanry: [zanr], knihy: [kniha(1), kniha(2), kniha(7)] };
}

test('připomínka: přesná hranice 30 dní, soupis beze změny, odložení o týden', () => {
  const d = soupis(), ted = Date.UTC(2027, 0, 31, 12), z = { cas: ted - 30 * DEN, knih: 3, otisk: K.otiskSoupisu(d) }, zmeneny = { ...d, knihy: d.knihy.slice(1) };
  assert.equal(K.pripomenoutZalohu(z, ted, zmeneny), false); // přesně 30 dní ještě není starší
  assert.equal(K.pripomenoutZalohu(z, ted + 1, zmeneny), true);
  assert.equal(K.pripomenoutZalohu(z, ted + 300 * DEN, d), false); // beze změny nikdy
  assert.equal(K.pripomenoutZalohu(null, ted, zmeneny), false); // ještě se tu nezálohovalo
  const odlozena = { ...z, odlozeno: ted + 1 + 7 * DEN };
  assert.equal(K.pripomenoutZalohu(odlozena, ted + 7 * DEN, zmeneny), false); assert.equal(K.pripomenoutZalohu(odlozena, ted + 1 + 7 * DEN, zmeneny), true);
});
test('otisk soupisu: nezávisí na pořadí řádků, pozná každou změnu a nejde z něj nic přečíst', () => {
  const d = soupis(), o = K.otiskSoupisu(d), jinak = (uprav) => { const x = structuredClone(d); uprav(x); return K.otiskSoupisu(x); };
  assert.equal(jinak((x) => { x.knihy.reverse(); }), o); assert.match(o, /^[0-9a-z]{2,14}$/);
  const zmeny = [(x) => { x.knihy.pop(); }, (x) => { x.knihy[1].upraveno = '2026-05-06T07:08:09.654322+00:00'; }, (x) => { x.mista[0].nazev = 'Jiné'; }, (x) => { x.mistnosti[0].poradi = 2; }, (x) => { x.zanry.push({ id: 'z', nazev: 'Nový', poradi: 2 }); }];
  assert.equal(new Set([o, ...zmeny.map(jinak)]).size, 6);
});

const slozka = mkdtempSync(join(tmpdir(), 'knihovna-test-'));
after(() => rmSync(slozka, { recursive: true, force: true }));
let n = 0;
function over(obsah) { // spustí skript jako uživatel a hlídá, že nic z obsahu neunikne
  const cesta = join(slozka, 'vymyslena ' + ++n + '.json');
  if (obsah !== undefined) writeFileSync(cesta, obsah);
  return new Promise((hotovo) => execFile(process.execPath, [new URL('../scripts/over_zalohu.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cesta], (e, out, err) => {
    assert.doesNotMatch(out + err, /TAJN|uvozovky|[0-9a-f]{8}-|vymyslena/i); assert.equal(err, '');
    hotovo({ kod: e ? e.code : 0, text: out.trim() });
  }));
}
const soubor = (uprav) => { const z = K.zaloha(soupis(), 10, new Date()); if (uprav) uprav(z); return JSON.stringify(z, null, 1); };

test('kontrola zálohy: dobrá záloha vypíše jen výsledek a počty', async () => {
  const [dobra, crlf, prazdna] = await Promise.all([over(soubor()), over(soubor().replace(/\n/g, '\r\n')), over(JSON.stringify(K.zaloha({ mista: [], mistnosti: [], zanry: [], knihy: [] }, 10, new Date())))]);
  const text = 'Zálohu jde obnovit.\nMísta: 1\nMístnosti: 1\nŽánry: 1\nKnihy: 3';
  assert.deepEqual(dobra, { kod: 0, text }); assert.deepEqual(crlf, { kod: 0, text }); assert.match(prazdna.text, /Knihy: 0$/);
});
test('kontrola zálohy: poškozená, neúplná nebo cizí záloha skončí chybou bez obsahu', async () => {
  const s = soubor(), latin = Buffer.from(s.replace('řádek', 'XX'), 'latin1');
  latin[s.indexOf('TAJNEMISTO')] = 0xe1; // soubor uložený v jiném kódování
  const pripady = [
    [s.slice(0, s.length / 2), /poškozený, useknutý/], ['', /poškozený, useknutý/], [latin, /poškozený, useknutý/], [undefined, /nejde otevřít/], ['{"appka":"jina"}', /není záloha/], ['null', /není záloha/],
    [soubor((z) => { z.knihy.pop(); }), /nesedí počet: knihy/], [soubor((z) => { delete z.mistnosti; }), /chybí v ní celá část/], [soubor((z) => { delete z.pocty; }), /chybí v ní celá část/],
    [soubor((z) => { delete z.knihy[1].autor; }), /nesedí údaje: knihy/],
    [soubor((z) => { z.mista[0].id = randomUUID(); }), /odmítla \(kód 23503\)/], [soubor((z) => { z.knihy[0].nazev = ' '; }), /odmítla \(kód 23514\)/], [soubor((z) => { z.knihy[1].cislo = 1; }), /odmítla \(kód 23505\)/],
    [soubor((z) => { z.knihy[0].rok = 'TAJNYROK'; }), /odmítla \(kód 22P02\)/], [soubor((z) => { z.knihy[0].pridal = 'TAJNYUCET'; }), /nedokončila/]];
  for (let i = 0; i < pripady.length; i += 5) await Promise.all(pripady.slice(i, i + 5).map(async ([obsah, ceka]) => {
    const v = await over(obsah); assert.equal(v.kod, 1); assert.match(v.text, /^Zálohu nejde obnovit\. /); assert.match(v.text, ceka);
  }));
});
