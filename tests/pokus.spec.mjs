import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

// Testy nechodí na síť: Knihovny.cz i Open Library jsou nahrazené.
prepareZXingModule({ overrides: { wasmBinary: readFileSync(new URL('../node_modules/zxing-wasm/dist/writer/zxing_writer.wasm', import.meta.url)).buffer } });
const ean = async (text) => Buffer.from(await (await writeBarcode(text, { format: 'EAN13', scale: 4 })).image.arrayBuffer()).toString('base64');
const ZAZNAMY = { resultCount: 2, status: 'OK', records: [
  { title: 'Kniha jako e-kniha', formats: ['0/EBOOK/'], cleanIsbn: '8075551036' },
  { title: 'Vymyšlená kniha', primaryAuthors: ['Jan Vzorový'], publishers: ['Ukázka,'], publicationDates: ['2020'], formats: ['0/BOOKS/'], cleanIsbn: '8075551036' }
] };

async function otevri(page, odpoved = { json: ZAZNAMY }) {
  const dotazy = [], cizi = [];
  await page.route(/^https:/, (r) => {
    const u = r.request().url();
    if (u.startsWith('https://www.knihovny.cz/api/v1/search')) { dotazy.push(u); return odpoved === 'sit' ? r.abort() : r.fulfill({ headers: { 'access-control-allow-origin': '*' }, ...odpoved }); }
    if (u.startsWith('https://covers.openlibrary.org/')) return r.fulfill({ status: 404 });
    cizi.push(u); return r.abort();
  });
  await page.goto('/pokus.html?debug=1');
  return { dotazy, cizi };
}

test('skener přečte EAN-13 a wasm bere z repa', async ({ page }) => {
  const { cizi } = await otevri(page);
  const kod = await page.evaluate(async (b64) => prectiKod(await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())), await ean('9788075551030'));
  expect(kod).toBe('9788075551030');
  expect(cizi).toEqual([]);
});
test('zaseknuté stažení skeneru se zopakuje, trvalé skončí hláškou', async ({ page }) => {
  await otevri(page);
  let n = 0, trvale = false;
  await page.route(/\.wasm$/, (r) => { n++; if (n > 1 && !trvale) return r.continue(); }); // bez odpovědi = zaseknuté
  await page.evaluate(() => { WASM_LIMIT_MS = 500; return pripravSkener(); });
  expect(n).toBe(2);
  trvale = true;
  expect(await page.evaluate(() => { priprava = null; return pripravSkener().catch((e) => e.message); })).toContain('Skener se nepodařilo načíst');
  expect(n).toBe(4);
});
test('kód, který není kniha, se odmítne', async ({ page }) => {
  await otevri(page);
  await page.evaluate(() => zpracujKod('8594001020003'));
  await expect(page.locator('#sken-stav')).toContainText('978 nebo 979');
  await expect(page.locator('#kody li')).toHaveCount(0);
});
test('hledání: tištěná kniha má přednost, stejný dotaz jde ven jednou', async ({ page }) => {
  const { dotazy } = await otevri(page);
  await page.fill('#isbn', '8075551036');
  for (let i = 0; i < 2; i++) { await page.click('#hledat'); await expect(page.locator('#vysledek')).toContainText('Vymyšlená kniha'); }
  await expect(page.locator('#vysledek')).toContainText('9788075551030');
  await expect(page.locator('#vysledek')).toContainText('Obálka v Open Library není');
  expect(dotazy).toHaveLength(1);
});
test('chybné ISBN se neposílá', async ({ page }) => {
  const { dotazy } = await otevri(page);
  await page.fill('#isbn', '9788075551031'); await page.click('#hledat');
  await expect(page.locator('#hledani-stav')).toContainText('nesedí');
  expect(dotazy).toHaveLength(0);
});
for (const [nazev, odpoved, text] of [['výpadek sítě', 'sit', 'nepodařilo načíst'], ['blokace 418', { status: 418, body: '' }, 'neodpovídá (418)'], ['nenalezeno', { json: { resultCount: 0, status: 'OK' } }, 'nenalezena']]) {
  test('Knihovny.cz: ' + nazev, async ({ page }) => {
    await otevri(page, odpoved);
    await page.fill('#isbn', '9788075551030'); await page.click('#hledat');
    await expect(page.locator('#hledani-stav')).toContainText(text);
    await expect(page.locator('#hledat')).toBeEnabled();
    await expect(page.locator('#isbn')).toHaveValue('9788075551030');
  });
}
test('nic nepřetéká a tlačítka mají aspoň 44 px', async ({ page }) => {
  await otevri(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const b of await page.locator('button').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
});
