// Fotka police: čtení, kontrola, hromadné uložení. Edge Function i Knihovny.cz jsou nahrazené, AI se nevolá, knihy jsou vymyšlené.
import { test, expect } from '@playwright/test';
import { mockSupabase, prihlas, misto, mistnost, kniha, sken, radek } from './supabase-mock.mjs';
test.use({ serviceWorkers: 'block' });
const tl = (page, name) => page.getByRole('button', { name, exact: true });
let chyby;
test.beforeEach(({ page }) => { chyby = []; page.on('pageerror', (e) => chyby.push(e.message)); });
test.afterEach(() => expect(chyby).toEqual([]));

async function pripravena(page, { uprav, ...volby } = {}) {
  const mock = await mockSupabase(page, volby), s = mock.store;
  if (!volby.server) { const dum = misto('Dům'); s.mista.push(dum); s.mistnosti.push(mistnost(dum.id, 'Pracovna')); }
  if (uprav) uprav(s, s.mista[0].id, mock);
  await page.goto('/'); await prihlas(page);
  await expect(page.locator('.prepinac')).toBeVisible();
  await page.getByRole('link', { name: 'Přidat', exact: true }).click();
  return mock;
}
// JPEG s EXIF, ve kterém je „poloha“; barva odliší fotky
async function fotka(page, barva = 'teal', w = 3000, h = 2000) {
  const url = await page.evaluate(([b, w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = b; x.fillRect(0, 0, w, h); return c.toDataURL('image/jpeg'); }, [barva, w, h]);
  const j = Buffer.from(url.split(',')[1], 'base64'), exif = Buffer.from('Exif\0\0POLOHA-TAJNA');
  return { name: 'IMG.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([j.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, exif.length + 2]), exif, j.subarray(2)]) };
}
const vyfot = async (page, f) => page.locator('input[data-foto]').setInputFiles(f || await fotka(page));
const ulozenychFotek = (page) => page.evaluate(() => new Promise((h) => { const r = indexedDB.open('knihovna-fotky'); r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.length) return h(0); const q = d.transaction('fotky').objectStore('fotky').count(); q.onsuccess = () => h(q.result); }; }));
const patnact = Array.from({ length: 15 }, (_, i) => radek('Vymyšlený díl ' + (i + 1), 'Autor ' + (i + 1)));
const ulozBezMistnosti = async (page, tlacitko) => { await tl(page, tlacitko).click(); await tl(page, 'Uložit bez místnosti').click(); };
const radky = (page) => page.locator('.radek-police');
async function sirkaSedi(page) {
  expect(await page.evaluate(() => ({ preteka: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    male: [...document.querySelectorAll('button, main a, input, select, summary')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML.slice(0, 90)) }))).toEqual({ preteka: 0, male: [] });
}

test('15 knih: jedna fotka, jedno čtení, jedno klepnutí na uložení', async ({ page, browserName }) => {
  const { store, fce, cizi } = await pripravena(page, { uprav: (s, m, k) => { k.fce.seznam = patnact; } });
  await page.locator('summary').click();
  await page.locator('#f_mistnost_id').selectOption({ label: 'Pracovna' });
  await page.locator('#f_regal').fill('Regál 2');
  await vyfot(page);
  await expect(page.getByRole('heading', { name: 'V pořádku 15 knih' })).toBeVisible();
  await expect(page.locator('#nahled img')).toBeVisible();
  await expect(page.locator('#kde')).toHaveText('Dům, Pracovna, Regál 2');
  await sirkaSedi(page);
  await tl(page, 'Uložit 15 knih').click();
  await expect(page.locator('#hlaska')).toHaveText('Uloženo 15 knih');
  await expect(page.locator('#pocet')).toHaveText('15 knih');
  expect(fce.volani.length).toBe(1); expect(fce.volani[0].prihlasen).toBe(true);
  expect(store.knihy.map((k) => [k.nazev, k.cislo])).toEqual(patnact.map((k, i) => [k.nazev, i + 1]));
  for (const k of store.knihy) expect([k.zdroj, k.regal, k.mistnost_id, k.isbn]).toEqual(['fotka_police', 'Regál 2', store.mistnosti[0].id, null]);
  expect(await ulozenychFotek(page)).toBe(0);
  expect(cizi).toEqual([]);
  if (browserName === 'webkit') return;
  const { foto, udaje } = fce.volani[0];
  expect(foto.includes('POLOHA')).toBe(false); expect(foto.includes('Exif')).toBe(false);
  const v = await page.evaluate(async (b) => { const i = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b)).blob()); return [i.width, i.height]; }, foto.toString('base64'));
  expect(Math.max(...v)).toBeLessThanOrEqual(2576); expect(Math.ceil(v[0] / 28) * Math.ceil(v[1] / 28)).toBeLessThanOrEqual(4784);
  expect(udaje).toMatchObject({ znovu: false, regal: 'Regál 2', otisk_puvodni: expect.stringMatching(/^[0-9a-f]{64}$/) });
});

test('nejisté první a oranžové, oprava, potvrzení, smazání a doplnění přežijí zavření appky', async ({ page }) => {
  const { store, rest } = await pripravena(page, { uprav: (s, m, k) => { Object.assign(k.fce, { seznam: [radek('Jistá', 'Autor'), radek('Půlka náz', null, 'castecne'), radek('Omyl'), radek('Nejasná', 'X', 'castecne')], necitelnych: 2, upozorneni: ['zakryte', 'druha_rada', 'neznama'] }); } });
  await vyfot(page);
  await expect(page.getByRole('heading', { name: 'Zkontroluj 2 knihy' })).toBeVisible();
  await expect(radky(page).locator('.nazev')).toHaveText(['Půlka náz', 'Nejasná', 'Jistá', 'Omyl']);
  await expect(page.locator('#upozorneni p')).toHaveText(['2 knihy z této řady nejdou přečíst. Doplň je ručně.', 'Některé knihy jsou zakryté. Odkryj je a dofoť.']);
  const barva = (i) => radky(page).nth(i).evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await barva(0)).not.toBe(await barva(2));
  await radky(page).nth(0).locator('.kniha').click();
  await page.locator('#d_nazev').fill(' '); await tl(page, 'Použít').click(); await expect(page.locator('dialog .err')).toHaveText('Napiš název.');
  await page.locator('#d_nazev').fill('Půlka názvu <b>'); await page.locator('#d_autor').fill('Jana Vzorová'); await tl(page, 'Použít').click();
  await expect(tl(page, 'Je to správně')).toHaveCount(1); await tl(page, 'Je to správně').click();
  await expect(page.getByRole('heading', { name: 'V pořádku 4 knihy' })).toBeVisible();
  await page.getByRole('button', { name: 'Omyl' }).click(); await tl(page, 'Smazat ze seznamu').click();
  await tl(page, 'Doplnit knihu').click(); await page.locator('#d_nazev').fill('Doplněná'); await page.keyboard.press('Enter');
  await expect(tl(page, 'Uložit 4 knihy')).toBeVisible();
  await expect.poll(() => store.skeny[0].knihy.map((k) => k.nazev).join()).toBe('Jistá,Půlka názvu <b>,Nejasná,Doplněná');
  await page.goto('/#/pridat'); await page.reload();
  await page.locator('#rozpracovane a').click();
  await expect(page.getByRole('heading', { name: 'V pořádku 4 knihy' })).toBeVisible();
  rest.zapisy.length = 0;
  await ulozBezMistnosti(page, 'Uložit 4 knihy');
  await expect(page.locator('#pocet')).toHaveText('4 knihy');
  expect(store.knihy.find((k) => k.nazev === 'Půlka názvu <b>').autor).toBe('Jana Vzorová');
});

test('nejisté knihy se bez potvrzení neuloží', async ({ page }) => {
  const { store } = await pripravena(page, { uprav: (s, m) => s.skeny.push(sken(m, [radek('Půlka', null, 'castecne')])) });
  await page.locator('#rozpracovane a').click();
  await tl(page, 'Uložit 1 knihu').click(); await tl(page, 'Zpět ke kontrole').click();
  await expect(tl(page, 'Uložit 1 knihu')).toBeEnabled(); expect(store.knihy).toEqual([]);
  await tl(page, 'Uložit 1 knihu').click(); await tl(page, 'Uložit').click(); await tl(page, 'Uložit bez místnosti').click();
  await expect(page.locator('#pocet')).toHaveText('1 kniha');
});

test('kniha, kterou už máte, a kniha na fotce dvakrát: další kus, přeskočit, jiná kniha', async ({ page }) => {
  const { store } = await pripravena(page, { uprav: (s, m) => {
    s.knihy.push(kniha(m, 'Maják', { autor: 'Petr Ukázka', cislo: 1 }), kniha(m, 'Vlak', { cislo: 2 }), kniha(m, 'Zahrada', { autor: 'Eva Smyšlená', cislo: 3 }));
    s.skeny.push(sken(m, [radek('MAJÁK', 'Ukázka'), radek('Vlak', 'Jana'), radek('Zahrada', 'Smyšlená'), radek('Dvojče', 'A'), radek('Dvojče', 'A'), radek('Nová')]));
  } });
  await page.locator('#rozpracovane a').click();
  await expect(page.getByRole('heading', { name: 'Zkontroluj 4 knihy' })).toBeVisible();
  await expect(radky(page).nth(0)).toContainText('Už máte: Maják, Dům'); await expect(radky(page).nth(3)).toContainText('V seznamu je dvakrát.');
  await sirkaSedi(page);
  await tl(page, 'Uložit 6 knih').click();
  await expect(page.locator('#chyba')).toHaveText('Vyber, co s knihami, které už máte.'); expect(store.knihy.length).toBe(3);
  for (const volba of ['Další kus', 'Přeskočit', 'Jiná kniha', 'Další kus']) await radky(page).nth(0).getByRole('button', { name: volba, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'V pořádku 6 knih' })).toBeVisible();
  await ulozBezMistnosti(page, 'Uložit 5 knih');
  await expect(page.locator('#hlaska')).toHaveText('Uloženo 5 knih');
  expect(store.knihy.map((k) => [k.nazev, k.kusu])).toEqual([['Maják', 2], ['Vlak', 1], ['Zahrada', 1], ['Zahrada', 1], ['Dvojče', 2], ['Nová', 1]]);
});

test('nepovedené čtení: srozumitelný důvod, nic se neopakuje samo, placené opakování jen s cenou', async ({ page }) => {
  let o; const { fce } = await pripravena(page, { uprav: (s, m, k) => { k.fce.seznam = patnact; k.fce.odpoved = () => o; } });
  const zkus = async (odpoved, text, tlacitko, cena) => {
    o = odpoved; const pred = fce.volani.length;
    await tl(page, 'Zkusit znovu').or(tl(page, 'Přečíst znovu')).or(tl(page, 'Podívat se znovu')).click();
    await expect(page.locator('#chyba')).toContainText(text);
    if (tlacitko) await expect(tl(page, tlacitko)).toBeVisible();
    await expect(page.getByText('Nové čtení se platí zvlášť')).toHaveCount(cena ? 1 : 0);
    expect(fce.volani.length).toBe(pred + 1);
  };
  const ch = (duvod, status) => ({ status, telo: { stav: 'chyba', duvod } });
  o = ch('odmitnuto'); await vyfot(page);
  await expect(page.locator('#chyba')).toContainText('odmítla přečíst');
  await zkus(ch('pretizeno'), 'přetížená', 'Zkusit znovu', true);
  await zkus({ telo: { stav: 'selhalo' } }, 'předtím nepovedlo', 'Přečíst znovu', true);
  await zkus({ telo: { stav: 'bezi' } }, 'ještě čte', 'Podívat se znovu', false);
  await zkus('sit', 'Spojení se přerušilo', 'Zkusit znovu', false);
  await zkus(ch('klic', 503), 'chybí klíč', 'Zkusit znovu', false);
  await zkus({ status: 404, telo: { code: 'NOT_FOUND' } }, 'ještě není zapnuté', 'Zkusit znovu', false);
  await zkus({ status: 546, telo: { code: 'WORKER_LIMIT' } }, 'Spojení se přerušilo', 'Zkusit znovu', false);
  await zkus({ telo: { stav: 'limit', strop: 40 } }, 'Dnešní limit 40 čtení', null, false);
  await expect(page.getByRole('button')).toHaveCount(0);
  if (fce.volani[0].foto) expect(fce.volani.map((v) => v.udaje.znovu)).toEqual([false, true, true, true, false, false, false, false, false]);
});

test('Fotka police je první, umístění i Vyfotit polici jsou vidět bez posouvání, výběr umístění je jen jeden', async ({ page }) => {
  if (page.viewportSize().width === 320) await page.setViewportSize({ width: 320, height: 568 });
  await pripravena(page, { uprav: (s, m) => s.skeny.push(sken(m, [radek('Jedna')], { regal: 'A' })) });
  await expect(page.locator('#frm h2')).toHaveText(['Fotka police', 'Rozpracované police', 'Čárový kód']);
  const poradi = await page.evaluate(() => ['[data-foto]', '#rozpracovane', '#skenovat', '#f_isbn', 'a[href="#/pridat/rucne"]'].map((s) => document.querySelector(s).getBoundingClientRect().top));
  expect(poradi).toEqual([...poradi].sort((a, b) => a - b));
  const videt = async () => { for (const e of ['summary', '.foto']) await expect(page.locator(e)).toBeInViewport({ ratio: 1 }); };
  await expect(page.locator('.foto')).toHaveText('Vyfotit polici'); await videt(); await sirkaSedi(page);
  await expect(page.locator('details')).toHaveCount(1); await expect(page.locator('#f_regal')).toBeHidden();
  await page.locator('#kde').click();
  await page.locator('#f_mistnost_id').selectOption({ label: 'Pracovna' }); await page.locator('#f_regal').fill('Regál u okna vlevo'); await page.locator('#f_police').fill('Třetí police odshora');
  await sirkaSedi(page); await page.locator('#kde').click();
  await expect(page.locator('#kde')).toHaveText('Dům, Pracovna, Regál u okna vlevo, Třetí police odshora'); await videt(); await sirkaSedi(page);
});

test('odmítnuté přihlášení (401): hláška i Zkusit znovu jsou vidět bez posouvání, další pokus projde', async ({ page }) => {
  const sirka = page.viewportSize().width; if (sirka === 320) await page.setViewportSize({ width: 320, height: 568 }); // nejmenší iPhone
  let o = { status: 401, telo: { stav: 'chyba', duvod: 'prihlaseni' } };
  const { store, fce } = await pripravena(page, { uprav: (s, m, k) => { k.fce.seznam = patnact; k.fce.odpoved = (v, novy) => o || { telo: { stav: 'hotovo', sken: novy(), nove: true } }; } });
  await page.locator('summary').click(); await page.locator('#f_mistnost_id').selectOption({ label: 'Pracovna' });
  await page.locator('#f_regal').fill('Regál u okna vlevo'); await page.locator('#f_police').fill('Třetí police odshora');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); // fotí se z odrolované stránky
  await vyfot(page, await fotka(page, 'teal', 1500, 2000));
  const videt = async () => {
    await expect(page.locator('#chyba')).toHaveText('Server nepřijal přihlášení. Zkus to znovu, a když to nepomůže, odhlas se a znovu přihlas.');
    await expect(page.locator('#chyba')).toBeInViewport({ ratio: 1 }); await expect(tl(page, 'Zkusit znovu')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.nahled img')).toBeVisible(); await sirkaSedi(page);
  };
  await videt();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); // i po druhém neúspěchu z odrolované stránky
  await tl(page, 'Zkusit znovu').click(); await expect.poll(() => fce.volani.length).toBe(2); await videt();
  await expect(page.getByText('Nové čtení se platí zvlášť')).toHaveCount(0);
  o = null; await tl(page, 'Zkusit znovu').click();
  await expect(tl(page, 'Uložit 15 knih')).toBeVisible(); expect(fce.volani.length).toBe(3); expect(store.skeny.length).toBe(1);
});

test('přerušené spojení: čtení mezitím doběhlo, druhé klepnutí ho jen převezme', async ({ page }) => {
  let s1; const { store } = await pripravena(page, { uprav: (s, m, k) => { k.fce.seznam = patnact; k.fce.odpoved = (v, novy) => { if (s1) return { telo: { stav: 'hotovo', sken: s1 } }; s1 = novy(); return 'sit'; }; } });
  await vyfot(page); await tl(page, 'Zkusit znovu').click();
  await expect(tl(page, 'Uložit 15 knih')).toBeVisible(); expect(store.skeny.length).toBe(1);
});

test('stejná fotka podruhé se nečte; zahozený seznam jde zdarma otevřít', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright ve WebKitu nevydá tělo s fotkou, náhrada pak nezná otisk');
  const { store, fce } = await pripravena(page, { uprav: (s, m, k) => { k.fce.seznam = [radek('Jedna')]; } }), f = await fotka(page);
  await vyfot(page, f); await tl(page, 'Zahodit seznam').click(); await tl(page, 'Zahodit').click();
  await expect(page.locator('#hlaska')).toHaveText('Seznam je zahozený'); await expect(page.locator('#rozpracovane')).toHaveCount(0);
  expect(await ulozenychFotek(page)).toBe(0);
  await vyfot(page, f); await tl(page, 'Otevřít seznam').click();
  await ulozBezMistnosti(page, 'Uložit 1 knihu'); await expect(page.locator('#pocet')).toHaveText('1 kniha');
  await page.getByRole('link', { name: 'Přidat', exact: true }).click(); await vyfot(page, f);
  await expect(page.locator('#chyba')).toHaveText('Knihy z téhle fotky už jsou uložené.');
  expect(fce.volani.length).toBe(1); expect(store.knihy.length).toBe(1);
});

test('dvě zařízení: cizí změna se nepřepíše, uložená police se neuloží podruhé', async ({ page }) => {
  const { store, rest } = await pripravena(page, { uprav: (s, m) => s.skeny.push(sken(m, [radek('Jedna'), radek('Dvě')])) });
  await page.locator('#rozpracovane a').click(); await expect(tl(page, 'Uložit 2 knihy')).toBeVisible();
  store.skeny[0].knihy.push({ id: crypto.randomUUID(), poradi: 3, ...radek('Od druhého') }); store.skeny[0].upraveno = 'jinak';
  await page.getByRole('button', { name: 'Jedna' }).click(); await page.locator('#d_nazev').fill('Moje'); await tl(page, 'Použít').click();
  await expect(page.locator('#hlaska')).toContainText('mezitím změnil někdo jiný');
  await expect(radky(page).locator('.nazev')).toHaveText(['Jedna', 'Dvě', 'Od druhého']);
  rest.selhani['POST rpc/uloz_sken'] = 'ztracena';
  await ulozBezMistnosti(page, 'Uložit 3 knihy'); await expect(page.locator('#chyba')).toContainText('zkus to znovu');
  rest.selhani = {};
  await ulozBezMistnosti(page, 'Uložit 3 knihy'); await expect(page.locator('#pocet')).toHaveText('3 knihy');
  expect(store.knihy.length).toBe(3);
});

test('výpadek při úpravě: změna zůstane a uloží se s dalším pokusem, ztracená odpověď není konflikt', async ({ page }) => {
  const { store, rest } = await pripravena(page, { uprav: (s, m) => s.skeny.push(sken(m, [radek('Jedna', null, 'castecne'), radek('Dvě', null, 'castecne')])) });
  await page.locator('#rozpracovane a').click();
  rest.selhani['PATCH skeny'] = 'ztracena';
  await tl(page, 'Je to správně').first().click(); await expect(page.locator('#chyba')).toContainText('zatím není uložená');
  rest.selhani['PATCH skeny'] = 'sit'; await tl(page, 'Je to správně').click(); await expect(page.locator('#chyba')).toContainText('zatím není uložená');
  rest.selhani = {};
  await page.locator('summary').click(); await page.locator('#f_police').fill('Police 4'); await page.locator('#f_police').blur();
  await expect.poll(() => [store.skeny[0].police, ...store.skeny[0].knihy.map((k) => k.zkontrolovano)].join()).toBe('Police 4,true,true');
  await expect(page.locator('#chyba')).toHaveText('');
  await ulozBezMistnosti(page, 'Uložit 2 knihy'); await expect(page.locator('#pocet')).toHaveText('2 knihy');
  expect(store.knihy.map((k) => k.police)).toEqual(['Police 4', 'Police 4']);
});

test('rozpracovaná police na jiném zařízení, nepovedené a běžící čtení', async ({ page }) => {
  const stare = new Date(Date.now() - 6 * 60000).toISOString();
  const { store } = await pripravena(page, { uprav: (s, m) => s.skeny.push(sken(m, [radek('Jedna')], { regal: 'A' }), sken(m, null, { stav: 'cte', regal: 'B' }), sken(m, null, { stav: 'cte', regal: 'C', rezervovano: stare }), sken(m, null, { stav: 'chyba', regal: 'D' }), sken(m, [radek('x')], { stav: 'ulozeno' })) });
  await expect(page.locator('#rozpracovane a')).toHaveCount(4);
  await expect(page.locator('#rozpracovane')).toContainText('Čte se');
  await page.getByRole('link', { name: 'Dům, A' }).click(); await expect(page.locator('#nahled')).toBeHidden(); await expect(tl(page, 'Uložit 1 knihu')).toBeVisible();
  await page.goBack(); await page.getByRole('link', { name: 'Dům, B' }).click(); await expect(page.getByText('Fotka se ještě čte.')).toBeVisible();
  Object.assign(store.skeny[1], { stav: 'kontrola', knihy: sken(store.mista[0].id, [radek('Dočtená')]).knihy, upraveno: 'x' });
  await tl(page, 'Podívat se znovu').click(); await expect(tl(page, 'Uložit 1 knihu')).toBeVisible();
  await page.goBack(); await page.getByRole('link', { name: 'Dům, C' }).click(); await expect(page.getByText('nepovedlo nebo přerušilo')).toBeVisible(); await expect(page.getByText('Vyfoť polici znovu.')).toBeVisible();
  await tl(page, 'Zahodit').click(); await page.locator('dialog').getByRole('button', { name: 'Zahodit', exact: true }).click();
  await expect(page.locator('#rozpracovane a')).toHaveCount(3);
});

test('odchod během čtení nic nezruší a odhlášení smaže fotky ze zařízení', async ({ page }) => {
  let pust; const { fce } = await pripravena(page, { uprav: (s, m, k) => { k.fce.seznam = [radek('Jedna')]; k.fce.odpoved = async (v, novy) => { await new Promise((h) => { pust = h; }); return { telo: { stav: 'hotovo', sken: novy(), nove: true } }; }; } });
  await vyfot(page); await expect(page.locator('#cteni')).toContainText('Čtu knihy');
  await page.getByRole('link', { name: 'Zpět' }).first().click();
  await expect.poll(() => fce.volani.length).toBe(1); await vyfot(page, await fotka(page, 'red'));
  await expect(page.locator('#hlaska')).toHaveText('Ještě čtu předchozí fotku');
  pust(); await expect(page.locator('#hlaska')).toHaveText('Police je přečtená, čeká na kontrolu');
  expect(await ulozenychFotek(page)).toBe(1);
  await page.goto('/#/nastaveni'); await tl(page, 'Odhlásit').click(); await expect(page.locator('#f_email')).toBeVisible();
  await expect.poll(() => ulozenychFotek(page)).toBe(0);
});

test('před migrací 002 se fotka police neukáže a zbytek funguje', async ({ page }) => {
  await pripravena(page, { skeny: false });
  await expect(page.locator('#skenovat')).toBeVisible(); await expect(page.getByText('Fotka police')).toHaveCount(0);
});

test('Najít údaje u uložené knihy: výběr vydání, doplnění, umístění zůstane', async ({ page }) => {
  const { store } = await pripravena(page, { uprav: (s, m) => s.knihy.push(kniha(m, 'MĚSTO POD HLADINOU', { autor: 'Vzorová', regal: 'Regál 1', poznamka: 'moje', zdroj: 'fotka_police' })) });
  const dotazy = []; let zaznamy = [];
  await page.route('https://www.knihovny.cz/**', (r) => { dotazy.push(new URL(r.request().url()).searchParams.get('lookfor')); return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { status: 'OK', records: zaznamy } }); });
  const k = store.knihy[0];
  await page.goto('/#/kniha/' + k.id); await tl(page, 'Najít údaje na Knihovny.cz').click();
  await expect(page.locator('#chyba')).toContainText('neznají');
  k.nazev = 'Město pod hladinou'; await page.reload();
  zaznamy = [{ id: 'kat.1', title: 'Město pod hladinou : [příběh]', primaryAuthors: ['Jana Vzorová, 1970-'], cleanIsbn: '8000000016', publishers: ['Ukázka : Vzorek,'], publicationDates: ['2019'], edition: '', formats: ['0/BOOKS/'], languages: [] }];
  await tl(page, 'Najít údaje na Knihovny.cz').click();
  await expect(page.getByRole('heading', { name: 'Které vydání to je?' })).toBeVisible();
  await page.locator('#vydani button').click();
  await expect(page.locator('#f_podtitul')).toHaveValue('příběh'); await expect(page.locator('#f_nakladatel')).toHaveValue('Ukázka, Vzorek'); await expect(page.locator('#f_regal')).toHaveValue('Regál 1');
  await tl(page, 'Uložit').click(); await expect(page.locator('#nazev')).toHaveText('Město pod hladinou');
  await expect(tl(page, 'Najít údaje na Knihovny.cz')).toHaveCount(0);
  expect(store.knihy[0]).toMatchObject({ autor: 'Jana Vzorová', isbn: '9788000000015', rok: 2019, zdroj: 'knihovny_cz', knihovny_cz_id: 'kat.1', regal: 'Regál 1', poznamka: 'moje', jazyk: null });
  expect(dotazy).toEqual(['MĚSTO POD HLADINOU Vzorová', 'Město pod hladinou Vzorová']);
});

test('bez místnosti: upozornění před focením i u kontroly, uložení až po potvrzení', async ({ page }) => {
  const { store, fce } = await pripravena(page, { uprav: (s, m, k) => { k.fce.seznam = [radek('Jedna')]; k.fce.necitelnych = 1; k.fce.upozorneni = ['druha_rada']; } });
  const pozor = page.locator('#bez-mistnosti'), text = 'Není vybraná místnost. Vyber ji v umístění.';
  await expect(pozor).toHaveText(text); await expect(pozor).toBeInViewport({ ratio: 1 });
  await page.locator('#kde').click(); await page.locator('#f_mistnost_id').selectOption({ label: 'Pracovna' }); await expect(pozor).toBeHidden();
  await page.locator('#f_mistnost_id').selectOption(''); await expect(pozor).toHaveText(text);
  await vyfot(page); await expect(page.locator('#upozorneni p')).toHaveText(['1 kniha z této řady nejde přečíst. Doplň ji ručně.']);
  await expect(pozor).toHaveText(text);
  await tl(page, 'Uložit 1 knihu').click(); await expect(page.locator('dialog')).toContainText('1 kniha se uloží jen sem: Dům.');
  await tl(page, 'Zpět').click(); expect(store.knihy).toEqual([]); await expect(tl(page, 'Uložit 1 knihu')).toBeEnabled();
  await page.locator('#kde').click(); await page.locator('#f_mistnost_id').selectOption({ label: 'Pracovna' }); await expect(pozor).toBeHidden();
  await tl(page, 'Uložit 1 knihu').click(); await expect(page.locator('#pocet')).toHaveText('1 kniha');
  expect(store.knihy[0].mistnost_id).toBe(store.mistnosti[0].id); expect(fce.volani.length).toBe(1);
});

test('dlouhé názvy se vejdou, i tmavý režim a seznam bez knih', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const d = 'Nejneobhospodařovávatelnější '.repeat(4);
  await pripravena(page, { uprav: (s, m) => { s.knihy.push(kniha(m, d, { regal: d })); s.skeny.push(sken(m, [radek(d, d, 'castecne'), radek('x'.repeat(90))], { regal: 'y'.repeat(70) }), sken(m, [], { regal: 'prázdný' })); } });
  await sirkaSedi(page); await page.getByRole('link', { name: 'yyy' }).click(); await expect(radky(page)).toHaveCount(2); await sirkaSedi(page);
  await page.goBack(); await page.getByRole('link', { name: 'prázdný' }).click();
  await expect(page.getByText('Na fotce se nenašla žádná kniha.')).toBeVisible(); await expect(page.locator('#ulozit')).toBeDisabled();
});
