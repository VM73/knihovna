// Přidání podle ISBN: skener, hledání, výběr vydání, uložení. Fotoaparát i Knihovny.cz jsou nahrazené, knihy vymyšlené.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
import { mockSupabase, prihlas, misto, mistnost, kniha } from './supabase-mock.mjs';
test.use({ serviceWorkers: 'block' });
prepareZXingModule({ overrides: { wasmBinary: readFileSync(new URL('../node_modules/zxing-wasm/dist/writer/zxing_writer.wasm', import.meta.url)).buffer } });

const isbn13 = (i) => { const s = '978' + String(i).padStart(9, '0'); let c = 0; for (let j = 0; j < 12; j++) c += s[j] * (j % 2 ? 3 : 1); return s + (10 - c % 10) % 10; };
const A = isbn13(800000001), B = isbn13(800000002);
const zaznam = (isbn, x = {}) => ({ id: 'kat.' + isbn, title: 'Ukázka ' + isbn.slice(-4) + ' : podtitul', primaryAuthors: ['Jana Vzorová, 1970-'], cleanIsbn: isbn, publishers: ['Ukázkové nakladatelství,'],
  publicationDates: ['2019'], edition: 'Vydání druhé', formats: ['0/BOOKS/'], languages: ['Czech'], ...x });
const ok = (...records) => ({ json: { status: 'OK', resultCount: records.length, records } });
const tl = (page, name) => page.getByRole('button', { name, exact: true });
let chyby;
test.beforeEach(({ page }) => { chyby = []; page.on('pageerror', (e) => chyby.push(e.message)); });
test.afterEach(() => expect(chyby).toEqual([]));

// Náhradní fotoaparát: window.kod = co je zrovna před ním
async function pripravena(page, { odpoved = (isbn) => ok(zaznam(isbn)), kamera = 'nahrada', upravStore } = {}) {
  const mock = await mockSupabase(page), s = mock.store, dotazy = [], wasm = [];
  const dum = misto('Dům'), chalupa = misto('Chalupa', { poradi: 2 }), obyvak = mistnost(dum.id, 'Obývací pokoj');
  s.mista.push(dum, chalupa); s.mistnosti.push(obyvak);
  if (upravStore) upravStore(s, dum.id);
  const knihovny = { odpoved };
  await page.route('https://www.knihovny.cz/**', async (r) => {
    const isbn = new URL(r.request().url()).searchParams.get('lookfor'); dotazy.push(isbn);
    const o = await knihovny.odpoved(isbn);
    return o === 'sit' ? r.abort() : r.fulfill({ headers: { 'access-control-allow-origin': '*' }, ...o });
  });
  page.on('request', (r) => { if (r.url().endsWith('.wasm')) wasm.push(r.url()); });
  if (kamera === 'nahrada') await page.addInitScript(() => {
    window.kamery = []; window.kod = null;
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => {
      if (window.zakaz) throw new DOMException('x', 'NotAllowedError');
      if (window.cekejKamera) await window.cekejKamera;
      const t = { readyState: 'live', stop() { this.readyState = 'ended'; }, addEventListener() {} };
      window.kamery.push(t); return { getTracks: () => [t], getVideoTracks: () => [t] };
    } } });
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { configurable: true, set() {}, get() { return null; } });
    HTMLMediaElement.prototype.play = async () => {};
    addEventListener('DOMContentLoaded', () => { window.BarcodeDetectionAPI = { prepareZXingModule: async () => {}, BarcodeDetector: class { async detect() { return window.kod ? [{ rawValue: window.kod }] : []; } } }; });
  });
  await page.goto('/'); await prihlas(page);
  await expect(page.locator('.prepinac')).toBeVisible();
  await page.getByRole('link', { name: 'Přidat', exact: true }).click();
  return { ...mock, dotazy, wasm, knihovny, obyvak, dum, chalupa };
}
const pred = (page, kod) => page.evaluate((k) => { window.kod = k; }, kod);
const bezi = (page) => page.evaluate(() => window.kamery.filter((t) => t.readyState === 'live').length);
async function sirkaSedi(page) {
  const r = await page.evaluate(() => ({ preteka: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    male: [...document.querySelectorAll('button, main a, input, select, summary')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML.slice(0, 90)) }));
  expect(r).toEqual({ preteka: 0, male: [] });
}

test('deset knih za sebou: umístění se drží, fotoaparát se zapne jednou, čtečka se stáhne až se skenerem', async ({ page }) => {
  test.setTimeout(60000);
  const { store, dotazy, wasm, cizi } = await pripravena(page);
  expect(wasm).toEqual([]);
  await sirkaSedi(page);
  await page.locator('summary').click();
  await page.locator('#f_mistnost_id').selectOption({ label: 'Obývací pokoj' });
  await page.locator('#f_regal').fill('Regál 1'); await page.locator('#f_police').fill('Police 2');
  await expect(page.locator('#kde')).toHaveText('Dům, Obývací pokoj, Regál 1, Police 2');
  await sirkaSedi(page);
  await tl(page, 'Spustit skener').click();
  for (let i = 1; i <= 10; i++) {
    await expect(page.locator('#sken-stav')).toContainText('Namiř'); await expect(page.locator('#video')).toBeInViewport({ ratio: 1 });
    await pred(page, isbn13(800000000 + i));
    await expect(page.locator('#f_isbn')).toHaveValue(isbn13(800000000 + i));
    await expect(page.locator('#zprava')).toContainText('Ukázkové nakladatelství, 2019, Vydání druhé, čeština');
    if (i === 1) await sirkaSedi(page);
    await tl(page, 'Uložit a skenovat další').click();
    await expect(page.locator('#hlaska')).toHaveText('Uloženo jako K' + String(i).padStart(4, '0'));
  }
  await expect(page.locator('#sken-stav')).toContainText('další knihy'); // desátá kniha je pořád před fotoaparátem a znovu se nečte
  await page.waitForTimeout(600);
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(store.knihy).toHaveLength(10);
  store.knihy.forEach((k, i) => expect(k).toMatchObject({ isbn: isbn13(800000001 + i), nazev: 'Ukázka ' + k.isbn.slice(-4), podtitul: 'podtitul', autor: 'Jana Vzorová', nakladatel: 'Ukázkové nakladatelství',
    rok: 2019, vydani: 'Vydání druhé', jazyk: 'čeština', regal: 'Regál 1', police: 'Police 2', mistnost_id: store.mistnosti[0].id, zdroj: 'knihovny_cz', knihovny_cz_id: 'kat.' + k.isbn, kusu: 1 }));
  expect(dotazy).toHaveLength(10); expect(wasm).toHaveLength(1); expect(cizi).toEqual([]);
  expect(await page.evaluate(() => window.kamery.length)).toBe(1); expect(await bezi(page)).toBe(1);
  await page.getByRole('link', { name: 'Knihy', exact: true }).click();
  await expect(page.locator('#pocet')).toHaveText('10 knih');
  expect(await bezi(page)).toBe(0);
});

test('víc vydání: nabídne výběr, e-kniha je poslední, jde zvolit žádné', async ({ page }) => {
  const { store } = await pripravena(page, { odpoved: (i) => ok(zaznam(i, { id: 'e', formats: ['0/EBOOK/'] }), zaznam(i, { id: 'k' }), zaznam(i, { id: 'j', publicationDates: ['2001'], cleanIsbn: B })) });
  await page.locator('#f_isbn').fill(A); await tl(page, 'Hledat').click();
  await expect(page.locator('#vydani button')).toHaveCount(3);
  await expect(page.locator('#vydani button').last()).toContainText('e-kniha');
  await sirkaSedi(page);
  await tl(page, 'Žádné z nich, vyplnit ručně').click();
  await expect(page.locator('#f_nazev')).toHaveValue(''); await expect(page.locator('#f_isbn')).toHaveValue(A);
  await page.goBack();
  await page.locator('#vydani button').nth(1).click();
  await expect(page.locator('#zprava')).toContainText('jiné ISBN (' + B + ')');
  await tl(page, 'Uložit').click();
  await expect(page.locator('#nazev')).toBeVisible();
  expect(store.knihy[0]).toMatchObject({ isbn: A, rok: 2001, knihovny_cz_id: 'j', zdroj: 'knihovny_cz' });
});

test('jiné ISBN ve formuláři zruší vazbu na záznam, smazané ne', async ({ page }) => {
  const { store } = await pripravena(page);
  for (const [v, zdroj] of [[B, 'rucne'], ['', 'knihovny_cz']]) {
    await page.locator('#f_isbn').fill(A); await tl(page, 'Hledat').click();
    await expect(page.locator('#zprava')).toBeVisible();
    await page.locator('#f_nazev').fill('Opravený název ' + zdroj); await page.locator('#f_isbn').fill(v);
    await tl(page, 'Uložit a přidat další').click();
    await expect(tl(page, 'Spustit skener')).toBeVisible();
    expect(store.knihy.at(-1)).toMatchObject({ isbn: v || null, zdroj, knihovny_cz_id: v ? null : 'kat.' + A });
  }
});

test('kniha, kterou už máte, se ohlásí před dotazem; potvrzení se neptá podruhé', async ({ page }) => {
  const { store, dotazy } = await pripravena(page, { upravStore: (s, dum) => s.knihy.push(kniha(dum, 'Už doma', { isbn: A })) });
  await tl(page, 'Spustit skener').click(); await pred(page, A);
  await expect(page.locator('dialog')).toContainText('Už doma: Dům');
  await tl(page, 'Přeskočit').click();
  await expect(page.locator('#sken-stav')).toContainText('další knihy');
  await page.waitForTimeout(400); await expect(page.locator('dialog')).toHaveCount(0);
  expect(dotazy).toEqual([]);
  await pred(page, null); await page.evaluate(() => { Skener.limity.stejny = 200; }); await page.waitForTimeout(500); await pred(page, A); // stejná kniha znovu přiložená
  await tl(page, 'Přesto přidat').click();
  await tl(page, 'Uložit a skenovat další').click();
  await expect(page.locator('#hlaska')).toHaveText('Uloženo jako K0002');
  expect(store.knihy).toHaveLength(2); expect(dotazy).toEqual([A]);
});

test('kód, který není kniha, se odmítne a čte se dál; špatné ISBN se neposílá', async ({ page }) => {
  const { dotazy } = await pripravena(page);
  await page.locator('#f_isbn').fill('9788000000016'); await tl(page, 'Hledat').click();
  await expect(page.locator('#e_isbn')).toContainText('nesedí');
  await tl(page, 'Spustit skener').click(); await pred(page, '8594001020003');
  await expect(page.locator('#sken-stav')).toContainText('978 nebo 979');
  expect(dotazy).toEqual([]);
  await pred(page, A);
  await expect(page.locator('#zprava')).toBeVisible();
  expect(dotazy).toEqual([A]);
});

for (const [nazev, odpoved, text, znovu] of [['nenalezeno', { json: { status: 'OK', resultCount: 0 } }, 'neznají', 0], ['odmítnutí 418', { status: 418, body: '' }, 'nepřijímá', 0],
  ['odmítnutí 429', { status: 429, body: '' }, 'nepřijímá', 0], ['výpadek', 'sit', 'nepodařilo načíst', 1]]) {
  test('Knihovny.cz ' + nazev + ': ruční formulář s ISBN', async ({ page }) => {
    const { store, dotazy, knihovny } = await pripravena(page, { odpoved: () => odpoved });
    await page.locator('#f_isbn').fill(A); await tl(page, 'Hledat').click();
    await expect(page.locator('#zprava')).toContainText(text);
    await expect(page.locator('#f_isbn')).toHaveValue(A);
    await expect(tl(page, 'Hledat znovu')).toHaveCount(znovu);
    expect(dotazy).toHaveLength(1);
    await sirkaSedi(page);
    if (znovu) {
      knihovny.odpoved = (i) => ok(zaznam(i));
      await tl(page, 'Hledat znovu').click();
      await expect(page.locator('#f_autor')).toHaveValue('Jana Vzorová');
      return;
    }
    await page.locator('#f_nazev').fill('Ručně psaná');
    await tl(page, 'Uložit a přidat další').click();
    await expect(tl(page, 'Spustit skener')).toBeVisible();
    expect(store.knihy[0]).toMatchObject({ nazev: 'Ručně psaná', isbn: A, zdroj: 'rucne', knihovny_cz_id: null });
  });
}

test('vyčerpaný limit: ruční zadání, po odhlášení počítadlo zůstane a odpovědi zmizí', async ({ page }) => {
  const { dotazy } = await pripravena(page);
  await page.evaluate(() => localStorage.setItem('knihovna-dotazu', '19'));
  const hledej = async (i) => { await page.getByRole('link', { name: 'Přidat', exact: true }).click(); await expect(page.locator('#skenovat')).toBeVisible(); await page.locator('#f_isbn').fill(i); await tl(page, 'Hledat').click(); await expect(page.locator('#zprava')).toBeVisible(); };
  await hledej(A); await hledej(B);
  await expect(page.locator('#zprava')).toContainText('limit 20 dotazů');
  await hledej(A); // uložená odpověď limit nepotřebuje
  await expect(page.locator('#f_autor')).toHaveValue('Jana Vzorová');
  expect(dotazy).toEqual([A]);
  await page.getByRole('link', { name: 'Přidat', exact: true }).click();
  await expect(page.locator('#dotazy')).toContainText('Zbývá 0 z 20');
  expect(await page.evaluate(() => localStorage.getItem('knihovna-odpovedi'))).toContain(A);
  await page.evaluate(() => { location.hash = '#/nastaveni'; });
  await tl(page, 'Odhlásit').click();
  await expect(page.locator('#f_email')).toBeVisible();
  await expect.poll(() => page.evaluate(() => [localStorage.getItem('knihovna-odpovedi') || null, localStorage.getItem('knihovna-dotazu')])).toEqual([null, '20']);
});

test('odchod během hledání nic neotevře a umístění v záhlaví nepřebije to zvolené', async ({ page }) => {
  let pust; const { knihovny } = await pripravena(page);
  knihovny.odpoved = async (i) => { await new Promise((r) => { pust = r; }); return ok(zaznam(i)); };
  await page.evaluate((m) => localStorage.setItem('knihovna-misto', JSON.stringify(m)), { misto: await page.evaluate(() => S.mista[0].id), mistnost: null });
  await page.locator('summary').click(); await page.locator('#f_misto_id').selectOption({ label: 'Chalupa' });
  await page.locator('#f_isbn').fill(A); await tl(page, 'Hledat').click();
  await expect.poll(() => !!pust).toBe(true);
  await page.getByRole('link', { name: 'Knihy', exact: true }).click();
  pust(); await page.waitForTimeout(300);
  expect(page.url()).toMatch(/#\/$/);
  await page.getByRole('link', { name: 'Přidat', exact: true }).click();
  await expect(page.locator('#kde')).toHaveText('Chalupa');
});

test('fotoaparát: zákaz, zastavení, nečinnost, pozadí a odchod při povolování', async ({ page }) => {
  await pripravena(page);
  await page.evaluate(() => { window.zakaz = true; });
  await tl(page, 'Spustit skener').click();
  await expect(page.locator('#sken-stav')).toContainText('zakázaný');
  await page.evaluate(() => { window.zakaz = false; });
  await tl(page, 'Spustit skener').click(); await expect(page.locator('#sken-stav')).toContainText('Namiř');
  await tl(page, 'Zastavit').click(); await expect(page.locator('#sken-stav')).toContainText('vypnutý'); expect(await bezi(page)).toBe(0);
  await page.evaluate(() => { Skener.limity.necinnost = 400; });
  await tl(page, 'Spustit skener').click(); await expect.poll(() => bezi(page)).toBe(1);
  await expect(tl(page, 'Spustit skener')).toBeVisible(); expect(await bezi(page)).toBe(0);
  await page.evaluate(() => { Skener.limity.necinnost = 60000; });
  await tl(page, 'Spustit skener').click(); await expect(page.locator('#sken-stav')).toContainText('Namiř');
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  expect(await bezi(page)).toBe(0); await expect(tl(page, 'Spustit skener')).toBeVisible();
  await page.evaluate(() => { window.cekejKamera = new Promise((r) => { window.povol = r; }); });
  await tl(page, 'Spustit skener').click();
  await page.getByRole('link', { name: 'Knihy', exact: true }).click();
  await page.evaluate(() => window.povol()); await page.waitForTimeout(200);
  expect(await bezi(page)).toBe(0);
});

test('zaseknutá čtečka: jedno opakování, potom hláška a nový pokus', async ({ page }) => {
  await pripravena(page);
  let n = 0, trvale = true;
  await page.route(/\.wasm$/, (r) => { n++; if (!trvale) return r.continue(); }); // bez odpovědi = zaseknuté
  await page.evaluate(() => { Skener.limity.wasm = 400; });
  await tl(page, 'Spustit skener').click();
  await expect(page.locator('#sken-stav')).toContainText('Skener se nepodařilo načíst');
  expect(n).toBe(2); expect(await bezi(page)).toBe(0);
  trvale = false; await page.evaluate(() => { Skener.limity.wasm = 10000; });
  await tl(page, 'Spustit skener').click();
  await expect(page.locator('#sken-stav')).toContainText('Namiř'); expect(n).toBe(3);
});

test('skutečná čtečka přečte kód z obrazu fotoaparátu', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'obraz z plátna jako fotoaparát umí v testu jen Chromium');
  const png = Buffer.from(await (await writeBarcode(A, { format: 'EAN13', scale: 4 })).image.arrayBuffer()).toString('base64');
  await page.addInitScript((b64) => { navigator.mediaDevices.getUserMedia = async () => {
    const o = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), c = document.createElement('canvas'); c.width = 1280; c.height = 720;
    const x = c.getContext('2d'); setInterval(() => { x.fillStyle = '#fff'; x.fillRect(0, 0, 1280, 720); x.drawImage(o, 200, 200); }, 50); return c.captureStream(20);
  }; }, png);
  const { dotazy } = await pripravena(page, { kamera: 'platno' });
  await tl(page, 'Spustit skener').click();
  await expect(page.locator('#f_nazev')).toHaveValue('Ukázka ' + A.slice(-4), { timeout: 15000 });
  expect(dotazy).toEqual([A]);
});
