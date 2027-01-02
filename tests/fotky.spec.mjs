// Fotky polic na počítači: přetažení, potvrzení ceny, čtení po jedné, chyby. Edge Function je nahrazená, AI se nevolá, knihy i fotky jsou vymyšlené.
import { test, expect } from '@playwright/test';
import { mockSupabase, prihlas, misto, mistnost, kniha, radek, sken, cas } from './supabase-mock.mjs';
test.use({ serviceWorkers: 'block' });
const tl = (page, name) => page.getByRole('button', { name, exact: true });
const karty = (page) => page.locator('.fotka');
let chyby;
test.beforeEach(({ page }) => { chyby = []; page.on('pageerror', (e) => chyby.push(e.message)); page.on('dialog', (d) => d.accept()); });
test.afterEach(() => expect(chyby).toEqual([]));

async function pripravena(page, { uprav, ...volby } = {}) {
  const mock = await mockSupabase(page, volby), s = mock.store;
  if (!volby.server) { const dum = misto('Dům'); s.mista.push(dum); s.mistnosti.push(mistnost(dum.id, 'Pracovna')); mock.fce.seznam = [radek('Vymyšlená', 'Autor'), radek('Druhá smyšlená')]; }
  if (uprav) uprav(s, mock);
  await page.goto('/'); await prihlas(page); await expect(page.locator('.prepinac')).toBeVisible();
  await page.getByRole('link', { name: 'Přidat', exact: true }).click(); await expect(page.locator('input[data-fotky]')).toBeAttached();
  return mock;
}
async function fotka(page, jmeno, barva) {
  const url = await page.evaluate((b) => { const c = document.createElement('canvas'); c.width = 900; c.height = 600; const x = c.getContext('2d'); x.fillStyle = b; x.fillRect(0, 0, 900, 600); return c.toDataURL('image/jpeg'); }, barva);
  return { name: jmeno, mimeType: 'image/jpeg', buffer: Buffer.from(url.split(',')[1], 'base64') };
}
const tri = async (page) => [await fotka(page, 'a.jpg', 'teal'), await fotka(page, 'b.jpg', 'maroon'), await fotka(page, 'c.jpg', 'navy')];
const vyber = (page, f) => page.locator('input[data-fotky]').setInputFiles(f);
async function pretahni(page, f) {
  const data = await page.evaluateHandle((f) => { const d = new DataTransfer(); for (const x of f) d.items.add(new File([Uint8Array.from(atob(x.b), (c) => c.charCodeAt(0))], x.name, { type: x.typ })); return d; }, f.map((x) => ({ name: x.name, typ: x.mimeType, b: x.buffer.toString('base64') })));
  await page.dispatchEvent('main', 'dragover', { dataTransfer: data }); await expect(page.locator('body')).toHaveClass(/pousti/);
  await page.dispatchEvent('main', 'drop', { dataTransfer: data }); await expect(page.locator('body')).not.toHaveClass(/pousti/);
}
async function sirkaSedi(page) {
  expect(await page.evaluate(() => ({ preteka: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    male: [...document.querySelectorAll('button, main a, input, select, summary')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML.slice(0, 90)) }))).toEqual({ preteka: 0, male: [] });
}

test('3 fotky najednou přetažením: nic se neodešle bez potvrzení, pak se čtou po jedné', async ({ page }) => {
  let bezi = 0, nejvic = 0;
  const { store, fce, cizi } = await pripravena(page, { uprav: (s, m) => { m.fce.odpoved = async (v, hotovy) => { nejvic = Math.max(nejvic, ++bezi); await new Promise((h) => setTimeout(h, 150)); bezi--; return { telo: { stav: 'hotovo', sken: hotovy(), nove: true } }; };
    s.spotreba_ai.push({ id: 'x', cas: cas() }, { id: 'y', cas: '2026-12-20T10:00:00+00:00' }); } });
  await page.locator('summary').click(); await page.locator('#f_mistnost_id').selectOption({ label: 'Pracovna' }); await page.locator('#f_regal').fill('Regál 2');
  await pretahni(page, await tri(page));
  await expect(karty(page)).toHaveCount(3); await expect(karty(page).locator('img').first()).toBeVisible();
  await expect(page.locator('#odhad')).toHaveText('3 fotky k přečtení, odhad 1,50 Kč.'); await expect(page.locator('#zbyva')).toHaveText('Dnes zbývá 39 z 40 čtení.');
  await expect(page.locator('#f_regal')).toHaveValue('Regál 2'); await sirkaSedi(page);
  await page.locator('[data-police-fotky]').nth(0).fill('Police 1'); await page.locator('[data-police-fotky]').nth(1).fill('Police 2'); await page.keyboard.press('Enter');
  await page.waitForTimeout(300); expect(fce.volani).toHaveLength(0);
  await tl(page, 'Přečíst 3 fotky, asi 1,50 Kč').click();
  await expect(page.locator('#zprava')).toHaveText('Hotovo, přečteno 3 z 3. Teď zkontroluj seznamy knih.'); await expect(page.getByText('Přečteno. 2 knihy ke kontrole.')).toHaveCount(3);
  expect(nejvic).toBe(1); expect(fce.volani).toHaveLength(3);
  expect(fce.volani.map((v) => [v.udaje.regal, v.udaje.police, v.udaje.mistnost_id, v.udaje.znovu])).toEqual([['Regál 2', 'Police 1', store.mistnosti[0].id, false], ['Regál 2', 'Police 2', store.mistnosti[0].id, false], ['Regál 2', null, store.mistnosti[0].id, false]]);
  await expect(page.locator('#precist')).toHaveCount(0); await sirkaSedi(page);
  await page.getByRole('link', { name: 'Zkontrolovat' }).nth(1).click();
  await expect(page.locator('#nahled img')).toBeVisible(); await expect(page.locator('#kde')).toHaveText('Dům, Pracovna, Regál 2, Police 2');
  const f = await page.locator('#nahled').boundingBox(), r = await page.locator('#radky').boundingBox(); expect(f.x + f.width).toBeLessThan(r.x + 1); expect(f.width).toBeGreaterThan(r.width); expect(f.height).toBeGreaterThan(600); await sirkaSedi(page);
  await tl(page, 'Uložit 2 knihy').click(); await expect(page.locator('#hlaska')).toHaveText('Uloženo 2 knihy'); expect(store.knihy.map((k) => k.police)).toEqual(['Police 2', 'Police 2']);
  await page.getByRole('link', { name: 'Přidat', exact: true }).click(); await expect(page.locator('#rozpracovane a')).toHaveCount(2); await page.getByRole('link', { name: 'Zpět k fotkám (3)' }).click(); await expect(page.getByText('Přečteno. Knihy jsou uložené.')).toHaveCount(1);
  expect(cizi).toEqual([]);
});

test('vyřazení fotky změní počet i cenu, vyřazená se neodešle', async ({ page }) => {
  const { fce } = await pripravena(page);
  await vyber(page, await tri(page)); await expect(karty(page)).toHaveCount(3);
  await tl(page, 'Vyřadit b.jpg').click(); await expect(page.locator('#odhad')).toHaveText('2 fotky k přečtení, odhad 1,00 Kč.');
  await tl(page, 'Přečíst 2 fotky, asi 1,00 Kč').click(); await expect(page.locator('#zprava')).toContainText('přečteno 2 z 2'); expect(fce.volani).toHaveLength(2);
});

test('chyba u druhé: fronta se zastaví, řekne co je přečtené, třetí se neodešle a nic se neopakuje samo', async ({ page }) => {
  const { fce } = await pripravena(page, { uprav: (s, m) => { m.fce.odpoved = (v, hotovy) => m.fce.volani.length === 2 ? { telo: { stav: 'chyba', duvod: 'pretizeno' } } : { telo: { stav: 'hotovo', sken: hotovy(), nove: true } }; } });
  await vyber(page, await tri(page)); await tl(page, 'Přečíst 3 fotky, asi 1,50 Kč').click();
  await expect(page.locator('#zprava')).toHaveText('b.jpg: Služba AI je teď přetížená. Zkus to za chvíli. Přečteno 1 z 3. Nepřečtené: b.jpg, c.jpg. Dál se nic neposílá.');
  await expect(karty(page).nth(0)).toContainText('Přečteno.'); await expect(karty(page).nth(1)).toContainText('přetížená'); await expect(karty(page).nth(2)).toContainText('Neodesláno');
  await page.waitForTimeout(800); expect(fce.volani).toHaveLength(2);
  await tl(page, 'Přečíst 2 fotky, asi 1,00 Kč').click(); await expect(page.locator('#zprava')).toContainText('přečteno 2 z 2');
  expect(fce.volani).toHaveLength(4); expect(fce.volani.map((v) => v.udaje.znovu)).toEqual([false, false, true, false]); // první přečtená se znovu neposlala
});

test('přerušené spojení: dočtená fotka se při dalším potvrzení jen převezme', async ({ page }) => {
  const { fce } = await pripravena(page, { uprav: (s, m) => { m.fce.odpoved = (v, hotovy) => { const x = hotovy(); return m.fce.volani.length === 1 ? 'sit' : { telo: { stav: 'hotovo', sken: x } }; }; } });
  await vyber(page, (await tri(page)).slice(0, 2)); await tl(page, 'Přečíst 2 fotky, asi 1,00 Kč').click();
  await expect(page.locator('#zprava')).toContainText('Spojení se přerušilo'); expect(fce.volani).toHaveLength(1);
  await tl(page, 'Přečíst 2 fotky, asi 1,00 Kč').click(); await expect(page.locator('#zprava')).toContainText('přečteno 2 z 2');
  expect(fce.volani).toHaveLength(2); await expect(karty(page).nth(0)).toContainText('Už přečtená, znovu se neplatí.');
});

test('vyčerpaný strop: předem nejde odeslat, při čtení se fronta zastaví', async ({ page }) => {
  const { store, fce } = await pripravena(page, { uprav: (s, m) => { for (let i = 0; i < 38; i++) s.spotreba_ai.push({ id: 's' + i, cas: cas() });
    m.fce.odpoved = (v, hotovy) => m.fce.volani.length === 2 ? { telo: { stav: 'limit', strop: 40 } } : { telo: { stav: 'hotovo', sken: hotovy(), nove: true } }; } });
  await vyber(page, await tri(page)); await expect(page.locator('#zbyva')).toHaveText('Dnes zbývá 2 z 40 čtení.'); await expect(page.locator('#souhrn')).toContainText('čtení se zastaví po 2. fotce');
  store.spotreba_ai.push({ id: 'jiné zařízení', cas: cas() });
  await tl(page, 'Přečíst 3 fotky, asi 1,50 Kč').click();
  await expect(page.locator('#zprava')).toHaveText('Dnešní limit 40 čtení je vyčerpaný. Zkus to zítra. Přečteno 1 z 3. Nepřečtené: b.jpg, c.jpg. Dál se nic neposílá.'); expect(fce.volani).toHaveLength(2);
  await expect(page.locator('#zbyva')).toHaveText('Dnes zbývá 0 z 40 čtení.'); await expect(page.locator('#precist')).toBeDisabled(); await expect(page.locator('#souhrn')).toContainText('Dnešní limit je vyčerpaný');
});

test('když nejde zjistit zbývající čtení, nic se neodešle', async ({ page }) => {
  const { rest } = await pripravena(page); rest.selhani['GET spotreba_ai'] = 500;
  await vyber(page, [await fotka(page, 'a.jpg', 'teal')]); await expect(page.getByText('Nepodařilo se zjistit')).toBeVisible(); await expect(page.locator('#precist')).toBeDisabled();
  delete rest.selhani['GET spotreba_ai']; await tl(page, 'Zjistit znovu').click(); await expect(page.locator('#precist')).toBeEnabled();
});

test('stejná fotka dvakrát: ve výběru jen jednou, už přečtená se neplatí ani na jiném zařízení', async ({ page, browser }) => {
  const mock = await pripravena(page), a = await fotka(page, 'a.jpg', 'teal');
  await vyber(page, [a, { ...a, name: 'kopie.jpg' }]); await expect(page.locator('#odmitnute')).toHaveText('kopie.jpg: tahle fotka už v seznamu je.'); await expect(karty(page)).toHaveCount(1);
  await tl(page, 'Přečíst 1 fotku, asi 0,50 Kč').click(); await expect(page.locator('#zprava')).toContainText('přečteno 1 z 1');
  await vyber(page, [a]); await expect(karty(page)).toContainText('Už přečtená, znovu se neplatí. 2 knihy ke kontrole.'); await expect(page.locator('#precist')).toHaveCount(0);
  const ctx = await browser.newContext({ viewport: page.viewportSize(), serviceWorkers: 'block' }), druhe = await ctx.newPage();
  await pripravena(druhe, { server: mock }); await vyber(druhe, [a]); await expect(karty(druhe)).toContainText('Už přečtená'); await ctx.close();
  expect(mock.fce.volani).toHaveLength(1);
});

test('HEIC a jiný soubor: srozumitelná hláška, ostatní fotky zůstanou', async ({ page }) => {
  const { fce } = await pripravena(page), heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic'), Buffer.alloc(200)]);
  await pretahni(page, [{ name: 'IMG_1.HEIC', mimeType: '', buffer: heic }, { name: 'prejmenovana.jpg', mimeType: 'image/jpeg', buffer: heic }, { name: 'text.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') }, await fotka(page, 'a.jpg', 'teal')]);
  await expect(karty(page)).toHaveCount(1); const e = page.locator('#odmitnute');
  await expect(e).toContainText('IMG_1.HEIC: formát HEIC tenhle prohlížeč neumí otevřít. Ulož fotku jako JPG a přidej ji znovu.'); await expect(e).toContainText('prejmenovana.jpg: formát HEIC'); await expect(e).toContainText('text.pdf: tenhle soubor nejde otevřít jako fotka.');
  await expect(page.locator('#odhad')).toContainText('1 fotka'); expect(fce.volani).toHaveLength(0);
});

test('zavření okna během čtení: hotové zůstane, rozečtená se dokončí, třetí se neodešle', async ({ page, context }) => {
  let pust; const cekej = new Promise((h) => { pust = h; });
  const mock = await pripravena(page, { uprav: (s, m) => { m.fce.odpoved = async (v, hotovy) => { const x = hotovy(); if (m.fce.volani.length === 2) await cekej; return { telo: { stav: 'hotovo', sken: x, nove: true } }; }; } });
  const fotky = await tri(page);
  await vyber(page, fotky); await tl(page, 'Přečíst 3 fotky, asi 1,50 Kč').click();
  await expect(karty(page).nth(1)).toContainText('Čtu knihy'); await expect(page.locator('#f_regal')).toBeDisabled(); await expect.poll(() => mock.fce.volani.length).toBe(2);
  const nova = await context.newPage(); nova.on('dialog', (d) => d.accept());
  await page.close(); pust(); await nova.waitForTimeout(700); expect(mock.fce.volani).toHaveLength(2);
  await nova.goto('/#/pridat'); await expect(nova.locator('#rozpracovane a')).toHaveCount(2); await nova.waitForTimeout(500); expect(mock.fce.volani).toHaveLength(2);
  await nova.locator('#rozpracovane a').first().click(); await expect(nova.locator('#nahled img')).toBeVisible(); // fotka je uložená v zařízení
  await nova.goto('/#/pridat'); await nova.locator('input[data-fotky]').setInputFiles(fotky); await expect(nova.locator('#odhad')).toContainText('1 fotka k přečtení'); await expect(nova.getByText('Už přečtená, znovu se neplatí.')).toHaveCount(2);
});

test('zavření okna se ptá a zastavení i odhlášení další fotky neodešle', async ({ page }) => {
  let pust; const { fce } = await pripravena(page, { uprav: (s, m) => { m.fce.odpoved = async (v, hotovy) => { await new Promise((h) => { pust = h; }); return { telo: { stav: 'hotovo', sken: hotovy(), nove: true } }; }; } });
  const fotky = await tri(page); await vyber(page, fotky); await expect(karty(page)).toHaveCount(3);
  const hlida = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; }); expect(await hlida()).toBe(true);
  await page.locator('#precist').click(); await expect.poll(() => fce.volani.length).toBe(1);
  await tl(page, 'Zastavit po téhle fotce').click(); pust(); await expect(page.locator('#zprava')).toHaveText('Zastaveno. Přečteno 1 z 3. Nepřečtené: b.jpg, c.jpg. Dál se nic neposílá.'); expect(fce.volani).toHaveLength(1);
  await page.locator('#precist').click(); await expect.poll(() => fce.volani.length).toBe(2);
  await page.goto('/#/nastaveni'); await tl(page, 'Odhlásit').click(); await expect(page.locator('#f_email')).toBeVisible(); pust(); await page.waitForTimeout(500); expect(fce.volani).toHaveLength(2); expect(await hlida()).toBe(false);
});

test('dofocení z kontroly i odchod z obrazovky: cena se potvrzuje vždy, soubor puštěný jinam nic neudělá', async ({ page }) => {
  const { fce } = await pripravena(page, { uprav: (s) => { s.skeny.push(sken(s.mista[0].id, [radek('Vymyšlená')], { regal: 'Regál 1', police: 'Police 3' })); } });
  await page.locator('#rozpracovane a').click(); await page.locator('input[data-foto]').setInputFiles(await fotka(page, 'd.jpg', 'olive'));
  await expect(page.locator('#odhad')).toContainText('1 fotka'); await expect(page.locator('[data-police-fotky]')).toHaveValue('Police 3'); await expect(page.locator('#f_regal')).toHaveValue('Regál 1'); expect(fce.volani).toHaveLength(0);
  await page.getByRole('link', { name: 'Zpět', exact: true }).click(); await page.getByRole('link', { name: 'Zpět k fotkám (1)' }).click(); await expect(karty(page)).toHaveCount(1);
  await page.goto('/#/');
  expect(await page.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'x.jpg', { type: 'image/jpeg' })); const e = new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; })).toBe(true);
  expect(await page.evaluate(() => location.hash)).toBe('#/'); expect(fce.volani).toHaveLength(0);
});

test('tabulka: umístění nejvýš na dva řádky, vybrané místo a místnost se neopakují', async ({ page }) => {
  await pripravena(page, { uprav: (s) => { const m = s.mista[0].id; s.knihy.push(kniha(m, 'Vymyšlená', { mistnost_id: s.mistnosti[0].id, regal: 'Velmi dlouhý název regálu u okna', police: 'Police úplně nahoře', zanr_id: s.zanry[1].id, prodejni_stav: 'nabidnuto' }), kniha(m, 'Bez regálu', { cislo: 2 })); } });
  await page.getByRole('link', { name: 'Knihy', exact: true }).click();
  const b = page.locator('#seznam tr', { hasText: 'Vymyšlená' }).locator('.umisteni'), radky = b.locator('div');
  await expect(radky).toHaveText(['Dům, Pracovna', 'Velmi dlouhý název regálu u okna, Police úplně nahoře']); await expect(b).toHaveAttribute('title', 'Dům, Pracovna, Velmi dlouhý název regálu u okna, Police úplně nahoře'); expect((await b.boundingBox()).height).toBeLessThan(50);
  expect(await page.locator('#seznam tr', { hasText: 'Vymyšlená' }).evaluate((tr) => [3, 5].map((i) => { const r = document.createRange(); r.selectNodeContents(tr.cells[i]); return [tr.cells[i].textContent, r.getClientRects().length]; }))).toEqual([['Detektivka', 1], ['Nabídnuto', 1]]); // slovo se neláme
  await page.locator('#pc-mista button', { hasText: 'Dům' }).click(); await expect(radky.first()).toHaveText('Pracovna');
  await page.locator('#pc-mista button', { hasText: 'Pracovna' }).click(); await expect(radky).toHaveCount(1); await expect(radky).toContainText('Velmi dlouhý');
});
