// Místa, místnosti, knihy a záloha proti náhradě Supabase. Všechna data jsou vymyšlená.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mockSupabase, prihlas, misto, mistnost, kniha, UID2 } from './supabase-mock.mjs';
test.use({ serviceWorkers: 'block' });

let chyby, ocekavane;
test.beforeEach(async ({ page }) => {
  chyby = []; ocekavane = null;
  page.on('pageerror', (e) => chyby.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') chyby.push(m.text()); });
});
test.afterEach(() => expect(chyby.filter((c) => !(ocekavane && ocekavane.test(c))), 'chyby JS v konzoli').toEqual([]));

async function sirkaSedi(page) {
  const r = await page.evaluate(() => {
    const vidno = (e) => e.getClientRects().length && !e.closest('#debug');
    return {
      preteka: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      male: [...document.querySelectorAll('button, main a, .zahlavi a, input, select, summary')].filter(vidno)
        .filter((e) => { const b = (e.type === 'radio' || e.type === 'checkbox' ? e.closest('label') : e).getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5; }).map((e) => e.outerHTML.slice(0, 90))
    };
  });
  expect(r.preteka, 'vodorovné posouvání').toBeLessThanOrEqual(0);
  expect(r.male, 'dotykové plochy pod 44 px').toEqual([]);
}
// Dům (Obývací pokoj, Ložnice) a Chalupa bez místností
async function pripravena(page, upravStore) {
  const mock = await mockSupabase(page), s = mock.store;
  const dum = misto('Dům'), chalupa = misto('Chalupa', { poradi: 2 });
  const obyvak = mistnost(dum.id, 'Obývací pokoj'), loznice = mistnost(dum.id, 'Ložnice', { poradi: 2 });
  s.mista.push(dum, chalupa); s.mistnosti.push(obyvak, loznice);
  const id = { dum: dum.id, chalupa: chalupa.id, obyvak: obyvak.id, loznice: loznice.id };
  s.knihy.push(kniha(dum.id, 'Zahrada za mlhou', { autor: 'Jana Vzorová', mistnost_id: obyvak.id, regal: 'Regál 1', police: 'Police 2', rok: 2001 }));
  if (upravStore) upravStore(s, id);
  await page.goto('/');
  await prihlas(page);
  await expect(page.locator('.prepinac')).toBeVisible();
  return { ...mock, id };
}
const jdi = (page, hash) => page.evaluate((x) => { location.hash = x; }, hash);
const tl = (page, name) => page.getByRole('button', { name, exact: true });

test('od prázdného soupisu: místo s místnostmi, kniha, detail, obnovení stránky', async ({ page }) => {
  const { store, cizi } = await mockSupabase(page);
  await page.goto('/');
  await prihlas(page);
  await page.getByRole('link', { name: 'Přidat místo' }).click();
  await tl(page, 'Přidat místo').click();
  await tl(page, 'Uložit').click(); // bez názvu
  await expect(page.locator('dialog .err')).toHaveText('Napiš název.');
  await page.locator('#d_nazev').fill('  Dům ');
  await page.getByLabel('Obývací pokoj').check();
  await page.getByLabel('Chodba').check();
  await sirkaSedi(page);
  await tl(page, 'Uložit').click();
  await expect(page.locator('[data-misto-karta="Dům"]')).toContainText('Obývací pokoj');
  expect(store.mista.map((m) => m.nazev)).toEqual(['Dům']);
  expect(store.mistnosti.map((m) => m.nazev)).toEqual(['Obývací pokoj', 'Chodba']);

  await jdi(page, '#/pridat/rucne');
  await tl(page, 'Uložit').click();
  await expect(page.locator('#e_nazev')).toHaveText('Napiš název knihy.');
  await page.locator('#f_nazev').fill(' Poslední   maják ');
  await page.locator('#f_autor').fill('Petr Ukázka');
  await page.locator('#f_isbn').fill('80-00-00001-2');
  await tl(page, 'Uložit').click();
  await expect(page.locator('#e_isbn')).not.toBeEmpty(); // špatná kontrolní číslice
  await page.locator('#f_isbn').fill('978-80-00-00001-5');
  await page.locator('#f_mistnost_id').selectOption({ label: 'Chodba' });
  await page.locator('#f_regal').fill('Regál 1');
  await page.getByText('Další údaje').click();
  await page.locator('#f_zanr_id').selectOption({ label: 'Detektivka' });
  await page.locator('#f_rok').fill('1999');
  await sirkaSedi(page);
  await tl(page, 'Uložit').click();
  await expect(page.locator('#nazev')).toHaveText('Poslední maják');
  await expect(page.locator('dl')).toContainText('Dům, Chodba, Regál 1');
  await expect(page.locator('dl')).toContainText('K0001');
  await expect(page.locator('dl')).toContainText('Tester');
  expect(store.knihy[0]).toMatchObject({ nazev: 'Poslední maják', isbn: '9788000000015', rok: 1999, kusu: 1, police: null, podtitul: null, mistnost_id: store.mistnosti[1].id });
  await sirkaSedi(page);
  await page.reload();
  await expect(page.locator('#nazev')).toHaveText('Poslední maják');
  await page.getByRole('link', { name: 'Zpět' }).click();
  await expect(page.locator('#pocet')).toHaveText('1 kniha');
  await sirkaSedi(page);
  expect(cizi).toEqual([]);
});

test('výběr místa: počty, filtr seznamu, pamatuje si zařízení', async ({ page }) => {
  await pripravena(page, (s, id) => s.knihy.push(kniha(id.chalupa, 'Kocour na střeše', { cislo: 2 })));
  await expect(page.locator('#pocet')).toHaveText('2 knihy');
  await page.getByRole('link', { name: /Změnit místo/ }).click();
  await expect(page.locator('main .volba').first()).toContainText('2 knihy');
  await sirkaSedi(page);
  await page.locator('[data-misto-karta="Dům"] label', { hasText: 'Obývací pokoj' }).click();
  await expect(page.locator('#pocet')).toHaveText('1 kniha');
  await expect(page.locator('.misto')).toContainText('Dům, Obývací pokoj');
  await sirkaSedi(page);
  await page.reload();
  await expect(page.locator('#seznam')).toContainText('Zahrada');
  await expect(page.locator('#seznam')).not.toContainText('Kocour');
  await jdi(page, '#/pridat/rucne');
  await expect(page.locator('#f_mistnost_id option:checked')).toHaveText('Obývací pokoj');
});

test('místa: přejmenování, duplicita, smazání jen prázdného', async ({ page }) => {
  ocekavane = /409|23505/;
  const { store } = await pripravena(page);
  await jdi(page, '#/mista');
  await tl(page, 'Upravit').click();
  await sirkaSedi(page);
  await tl(page, 'Smazat Dům').click();
  await expect(page.locator('#chyba')).toContainText('Dům nejde smazat: je tu 1 kniha');
  await tl(page, 'Smazat Obývací pokoj').click();
  await expect(page.locator('#chyba')).toContainText('Obývací pokoj nejde smazat');
  await tl(page, 'Přejmenovat Chalupa').click();
  await page.locator('#d_nazev').fill('dům');
  await tl(page, 'Uložit').click();
  await expect(page.locator('dialog .err')).toHaveText('Tenhle název už tu je.');
  await expect(page.locator('#d_nazev')).toHaveValue('dům');
  await page.locator('#d_nazev').fill('Chata');
  await tl(page, 'Uložit').click();
  await expect(page.locator('[data-misto-karta="Chata"]')).toBeVisible();
  await tl(page, 'Smazat Ložnice').click();
  await page.locator('dialog').getByRole('button', { name: 'Zrušit' }).click();
  expect(store.mistnosti).toHaveLength(2);
  await tl(page, 'Smazat Ložnice').click();
  await page.locator('dialog').getByRole('button', { name: 'Smazat' }).click();
  await expect(page.locator('main')).not.toContainText('Ložnice');
  await tl(page, 'Smazat Chata').click();
  await page.locator('dialog').getByRole('button', { name: 'Smazat' }).click();
  await expect(page.locator('[data-misto-karta]')).toHaveCount(1);
  expect(store.mista.map((m) => m.nazev)).toEqual(['Dům']);
  await tl(page, 'Hotovo').click();
  await tl(page, 'Přidat místnost').click();
  await page.locator('#d_nazev').fill('Pracovna');
  await tl(page, 'Uložit').click();
  await expect(page.locator('[data-misto-karta="Dům"]')).toContainText('Pracovna');
});

test('místo, kam mezitím někdo přidal knihu, nejde smazat', async ({ page }) => {
  ocekavane = /409/;
  const { store, rest, id } = await pripravena(page);
  await jdi(page, '#/mista');
  await tl(page, 'Upravit').click();
  rest.pred = (s) => s.knihy.push(kniha(id.chalupa, 'Nová od jiného', { cislo: 2 }));
  await tl(page, 'Smazat Chalupa').click();
  await page.locator('dialog').getByRole('button', { name: 'Smazat' }).click();
  await expect(page.locator('#chyba')).toContainText('někdo sem mezitím přidal knihu');
  expect(store.mista).toHaveLength(2);
});

test('regál a police: nabídka použitých názvů a sjednocení zápisu', async ({ page }) => {
  const { store } = await pripravena(page);
  await jdi(page, '#/pridat/rucne');
  await page.locator('#f_nazev').fill('Vlak do Nikam');
  await page.locator('#f_mistnost_id').selectOption({ label: 'Obývací pokoj' });
  await expect(page.locator('#n_regal button')).toHaveText(['Regál 1']);
  await page.locator('#f_regal').fill('  regál  1 ');
  await expect(page.locator('#n_regal button')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#n_police button').click();
  await expect(page.locator('#f_police')).toHaveValue('Police 2');
  await sirkaSedi(page);
  await tl(page, 'Uložit a přidat další').click();
  await expect(page.locator('#hlaska')).toHaveText('Uloženo jako K0002');
  await expect(page.locator('#f_nazev')).toHaveValue('');
  await expect(page.locator('#f_regal')).toHaveValue('Regál 1'); // umístění zůstává pro další knihu
  expect(store.knihy[1]).toMatchObject({ regal: 'Regál 1', police: 'Police 2' });
  await page.locator('#f_mistnost_id').selectOption({ label: 'Ložnice' });
  await expect(page.locator('#n_regal')).toBeHidden(); // názvy z jiné místnosti se nenabízejí
});

test('kniha, kterou už máte: upozorní a nechá rozhodnout', async ({ page }) => {
  const { store } = await pripravena(page);
  await jdi(page, '#/pridat/rucne');
  await page.locator('#f_nazev').fill('zahrada za MLHOU');
  await page.locator('#f_autor').fill('Jana Vzorova');
  await tl(page, 'Uložit').click();
  await expect(page.locator('dialog')).toContainText('Tuhle knihu už máte');
  await expect(page.locator('dialog')).toContainText('Dům, Obývací pokoj, Regál 1, Police 2');
  await tl(page, 'Zpět').click();
  await expect(page.locator('#f_nazev')).toHaveValue('zahrada za MLHOU');
  expect(store.knihy).toHaveLength(1);
  await tl(page, 'Uložit').click();
  await tl(page, 'Přesto přidat').click();
  await expect(page.locator('#nazev')).toBeVisible();
  expect(store.knihy).toHaveLength(2);
});

test('úprava pošle jen změněná pole, přesun vždy i místnost', async ({ page }) => {
  const { store, rest, id } = await pripravena(page);
  await page.locator('.kniha').click();
  await page.getByRole('link', { name: 'Upravit' }).click();
  await page.locator('#f_podtitul').fill('Druhé vydání');
  await page.locator('#f_rok').fill('');
  await sirkaSedi(page);
  await tl(page, 'Uložit').click();
  await expect(page.locator('main')).toContainText('Druhé vydání');
  expect(rest.zapisy.at(-1)).toEqual({ m: 'PATCH', t: 'knihy', data: { podtitul: 'Druhé vydání', rok: null } });

  await page.getByRole('link', { name: 'Přesunout' }).click();
  await page.locator('#f_misto_id').selectOption({ label: 'Chalupa' });
  await expect(page.locator('#f_mistnost_id option')).toHaveText(['Bez místnosti']);
  await sirkaSedi(page);
  await tl(page, 'Přesunout').click();
  await expect(page.locator('dl')).toContainText('Chalupa');
  expect(rest.zapisy.at(-1).data).toMatchObject({ misto_id: id.chalupa, mistnost_id: null });
  expect(store.knihy[0]).toMatchObject({ misto_id: id.chalupa, mistnost_id: null });
});

test('souběžná úprava: nic nepřepíše, ukáže změnu a nechá rozepsané údaje', async ({ page }) => {
  const { store, id } = await pripravena(page);
  const cizi = (x) => Object.assign(store.knihy[0], x, { upravil: UID2, upraveno: new Date().toISOString().replace('Z', '777+00:00') });
  await page.locator('.kniha').click();
  await page.getByRole('link', { name: 'Upravit' }).click();
  await page.locator('#f_podtitul').fill('Moje');
  cizi({ autor: 'Jiný Autor', mistnost_id: id.loznice });
  await tl(page, 'Uložit').click();
  await expect(page.locator('#konflikt')).toContainText('změnil někdo jiný (Druhý člen)');
  await expect(page.locator('#konflikt')).toContainText('Autor: Jana Vzorová → Jiný Autor');
  await expect(page.locator('#konflikt')).toContainText('Místnost: Obývací pokoj → Ložnice');
  await expect(page.locator('#f_podtitul')).toHaveValue('Moje');
  expect(store.knihy[0].podtitul).toBeNull();
  await sirkaSedi(page);
  await tl(page, 'Uložit jen moje změny').click();
  await expect(page.locator('main')).toContainText('Moje');
  expect(store.knihy[0]).toMatchObject({ podtitul: 'Moje', autor: 'Jiný Autor', mistnost_id: id.loznice }); // cizí změny zůstaly
});

test('knihu mezitím někdo smazal: při úpravě i mazání to řekne', async ({ page }) => {
  const { store } = await pripravena(page);
  const k = store.knihy[0];
  await jdi(page, '#/kniha/' + k.id + '/uprava');
  await page.locator('#f_podtitul').fill('Moje');
  store.knihy = [];
  await tl(page, 'Uložit').click();
  await expect(page.locator('#chyba')).toContainText('Knihu mezitím někdo smazal');
  await expect(page.locator('#f_podtitul')).toHaveValue('Moje');
});

test('mazání knihy: potvrzení, změněnou nesmaže', async ({ page }) => {
  const { store } = await pripravena(page);
  await page.locator('.kniha').click();
  await tl(page, 'Smazat').click();
  await sirkaSedi(page);
  await page.locator('dialog').getByRole('button', { name: 'Zrušit' }).click();
  expect(store.knihy).toHaveLength(1);
  Object.assign(store.knihy[0], { autor: 'Jiný Autor', upraveno: '2027-01-01T00:00:00.000009+00:00' });
  await tl(page, 'Smazat').click();
  await page.locator('dialog').getByRole('button', { name: 'Smazat' }).click();
  await expect(page.locator('#chyba')).toContainText('proto se nesmazala');
  await expect(page.locator('main')).toContainText('Jiný Autor');
  await tl(page, 'Smazat').click();
  await page.locator('dialog').getByRole('button', { name: 'Smazat' }).click();
  await expect(page.locator('main')).toContainText('Zatím tu nejsou knihy');
  expect(store.knihy).toHaveLength(0);
});

test('ztracená odpověď při ukládání: druhý pokus knihu nezdvojí', async ({ page }) => {
  ocekavane = /Failed to load|access control|fetch|409|ERR_|knihovna\]/;
  const { store, rest } = await pripravena(page);
  await jdi(page, '#/pridat/rucne');
  await page.locator('#f_nazev').fill('Vlak do Nikam');
  rest.selhani['POST knihy'] = 'ztracena';
  await tl(page, 'Uložit').click();
  await expect(page.locator('#chyba')).toContainText('Server neodpověděl', { timeout: 20000 });
  await expect(page.locator('#f_nazev')).toHaveValue('Vlak do Nikam');
  rest.selhani = {};
  await page.locator('#f_autor').fill('Doplněný Autor');
  await tl(page, 'Uložit').click();
  await expect(page.locator('#nazev')).toHaveText('Vlak do Nikam');
  expect(store.knihy.filter((k) => k.nazev === 'Vlak do Nikam')).toEqual([expect.objectContaining({ autor: 'Doplněný Autor' })]);
});

test('rozepsaný formulář se bez dotazu neztratí', async ({ page }) => {
  await pripravena(page);
  await jdi(page, '#/pridat/rucne');
  await page.locator('#f_nazev').fill('Rozepsaná');
  await page.getByRole('link', { name: 'Knihy', exact: true }).click();
  await tl(page, 'Pokračovat v psaní').click();
  await expect(page.locator('#f_nazev')).toHaveValue('Rozepsaná');
  expect(page.url()).toContain('#/pridat');
  await page.getByRole('link', { name: 'Knihy', exact: true }).click();
  await tl(page, 'Zahodit').click();
  await expect(page.locator('#seznam')).toBeVisible();
});

test('názvy s HTML se zobrazí jako text', async ({ page }) => {
  const zly = '<img src=x onerror="window.zle=1">"\'&';
  await pripravena(page, (s) => { s.mista[0].nazev = zly; Object.assign(s.knihy[0], { nazev: zly, regal: zly }); });
  await expect(page.locator('.kniha .nazev')).toHaveText(zly);
  await page.locator('.kniha').click();
  await expect(page.locator('#nazev')).toHaveText(zly);
  await page.getByRole('link', { name: 'Upravit' }).click();
  await expect(page.locator('#f_nazev')).toHaveValue(zly);
  await page.locator('#n_regal button').click(); // vybraný se zruší
  await page.locator('#n_regal button').click();
  await expect(page.locator('#f_regal')).toHaveValue(zly);
  await jdi(page, '#/mista');
  await expect(page.locator('[data-misto-karta] .jmeno').first()).toHaveText(zly);
  expect(await page.evaluate(() => window.zle)).toBeUndefined();
});

// Sdílení na iPhonu se v testu nahrazuje, skutečnou nabídku ověří jen telefon
const sdileni = (page, vysledek) => page.addInitScript((v) => {
  window.sdilene = [];
  navigator.canShare = () => v !== 'neumi';
  navigator.share = async (d) => { window.sdilene.push({ jmeno: d.files[0].name, text: await d.files[0].text() }); if (v === 'zavreno') throw new DOMException('x', 'AbortError'); };
}, vysledek);

test('záloha 2 345 knih: všechna pole, počty, sdílení nebo stažení', async ({ page }) => {
  await sdileni(page, 'ok');
  const { store, hlavicky } = await pripravena(page, (s, id) => {
    for (let i = 2; i <= 2345; i++) s.knihy.push(kniha(id.dum, 'Ukázka ' + i, { cislo: i, poznamka: i % 2 ? null : 'řádek\n„uvozovky“' }));
  });
  await jdi(page, '#/nastaveni');
  await sirkaSedi(page);
  await tl(page, 'Stáhnout zálohu').click();
  await expect(page.locator('#zaloha-stav')).toContainText('2345 knih, 2 místa, 2 místnosti');
  const dotyk = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  let soubor;
  if (dotyk) {
    await tl(page, 'Uložit soubor').click();
    await expect(page.locator('#hlaska')).toHaveText('Záloha je předaná');
    soubor = await page.evaluate(() => window.sdilene[0]);
  } else {
    const [d] = await Promise.all([page.waitForEvent('download'), tl(page, 'Uložit soubor').click()]);
    soubor = { jmeno: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
  }
  expect(soubor.jmeno).toMatch(/^knihovna-zaloha-\d{4}-\d\d-\d\d\.json$/);
  const z = JSON.parse(soubor.text), podleId = (x) => x.slice().sort((a, b) => (a.id < b.id ? -1 : 1));
  expect(z).toMatchObject({ appka: 'knihovna', format: 1, pocty: { knihy: 2345, mista: 2, mistnosti: 2, zanry: 3 } });
  for (const t of ['mista', 'mistnosti', 'zanry', 'knihy']) expect(JSON.stringify(podleId(z[t]))).toBe(JSON.stringify(podleId(store[t])));
  expect(z.clenove).toBeUndefined();
  expect(soubor.text).not.toContain('tester@');
  expect(new Set(hlavicky)).toEqual(new Set(['knihovna']));
});

test('záloha: při neúplných datech nebo výpadku soubor nevznikne', async ({ page }) => {
  ocekavane = /400|knihovna\]/;
  const { rest } = await pripravena(page);
  await jdi(page, '#/nastaveni');
  rest.pocet = { knihy: 5 };
  await tl(page, 'Stáhnout zálohu').click();
  await expect(page.locator('#zaloha-chyba')).toContainText('nepodařilo načíst celý');
  await expect(page.locator('#zaloha-chyba')).toContainText('Záloha nevznikla');
  await expect(tl(page, 'Uložit soubor')).toHaveCount(0);
  rest.pocet = null; rest.selhani['GET mista'] = 400;
  await tl(page, 'Stáhnout zálohu').click();
  await expect(page.locator('#zaloha-chyba')).toContainText('Záloha nevznikla');
  rest.selhani = {};
  await tl(page, 'Stáhnout zálohu').click();
  await expect(tl(page, 'Uložit soubor')).toBeVisible();
  await expect(page.locator('#zaloha-chyba')).toBeEmpty();
});

test('záloha: zavřená nabídka sdílení není chyba a jde zkusit znovu', async ({ page }) => {
  await sdileni(page, 'zavreno');
  await pripravena(page);
  await jdi(page, '#/nastaveni');
  await tl(page, 'Stáhnout zálohu').click();
  await expect(tl(page, 'Uložit soubor')).toBeVisible();
  test.skip(!await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'na počítači se stahuje');
  await tl(page, 'Uložit soubor').click();
  await expect.poll(() => page.evaluate(() => window.sdilene.length)).toBe(1);
  await expect(page.locator('#zaloha-chyba')).toBeEmpty();
  await expect(tl(page, 'Uložit soubor')).toBeEnabled();
});

test('ukázka ?demo=1 nic neposílá a všechny obrazovky drží šířku v obou režimech', async ({ page }) => {
  const { hlavicky, cizi, auth } = await mockSupabase(page);
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    for (const x of ['#/', '#/pridat', '#/pridat/rucne', '#/prodej', '#/mista', '#/nastaveni', '#/nastaveni/zanry', '#/filtr', 'police', '#/kniha/k0', '#/kniha/k0/uprava', '#/kniha/k0/presun']) {
      await page.goto('/?demo=1' + (x === 'police' ? '#/' : x));
      await page.evaluate((p) => localStorage.setItem('knihovna-pohled', JSON.stringify(p)), x === 'police' ? 'police' : 'seznam');
      await page.reload();
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('main')).not.toContainText('Načítám');
      if (x === 'police') await page.locator('.hrbet').first().click();
      await sirkaSedi(page);
      const slabe = await page.evaluate(() => { // kontrast textu proti nejbližšímu plnému pozadí
        const rgb = (c) => c.match(/[\d.]+/g).map(Number);
        const jas = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const pozadi = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] === 1) return c; } return [255, 255, 255]; };
        return [...document.querySelectorAll('#app *')].filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => {
          const a = jas(rgb(getComputedStyle(e).color).slice(0, 3)), b = jas(pozadi(e).slice(0, 3));
          return [e.textContent.slice(0, 30), (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)];
        }).filter((v) => v[1] < 4.5);
      });
      expect(slabe, 'kontrast pod 4,5 na ' + x + ' ' + colorScheme).toEqual([]);
    }
  }
  expect(hlavicky).toEqual([]); expect(cizi).toEqual([]); expect(auth.odhlaseni).toEqual([]);
});
