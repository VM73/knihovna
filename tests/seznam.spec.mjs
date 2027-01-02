// Hledání, filtr, řazení, výběr a hromadný přesun proti náhradě Supabase. Všechny knihy jsou vymyšlené.
import { test, expect } from '@playwright/test';
import { mockSupabase, prihlas, misto, mistnost, kniha, cas, UID2 } from './supabase-mock.mjs';
test.use({ serviceWorkers: 'block' });
const tl = (page, name) => page.getByRole('button', { name, exact: true });
const nazvy = (page) => page.locator('#seznam .nazev');
let chyby;
test.beforeEach(({ page }) => { chyby = []; page.on('pageerror', (e) => chyby.push(e.message)); });
test.afterEach(() => expect(chyby).toEqual([]));

async function pripravena(page, uprav) {
  const mock = await mockSupabase(page), s = mock.store, dum = misto('Dům'), chata = misto('Chalupa', { poradi: 2 });
  const obyvak = mistnost(dum.id, 'Obývací pokoj'), loznice = mistnost(dum.id, 'Ložnice', { poradi: 2 }), puda = mistnost(chata.id, 'Půda');
  s.mista.push(dum, chata); s.mistnosti.push(obyvak, loznice, puda);
  const k = (n, nazev, autor, x) => kniha(dum.id, nazev, { cislo: n, autor, ...x });
  s.knihy.push(
    k(1, 'Čáp a žába', 'Jana Žitná', { mistnost_id: obyvak.id, regal: 'Regál 1', police: 'Police 1', zanr_id: s.zanry[0].id, isbn: '9788000000015' }),
    k(2, 'Cesta za solí', 'Petr Ukázka', { mistnost_id: obyvak.id, regal: 'Regál 1', police: 'Police 2', zanr_id: s.zanry[1].id, prodejni_stav: 'na_prodej' }),
    k(3, 'Chmurné ráno', 'Eva Áronová, Adam Zlý', { mistnost_id: loznice.id, regal: 'Skříň', stav: 'dobra' }),
    k(4, 'Dům bez oken', null, {}),
    k(12, 'Hvězdný prach', 'Karel Čáp', { misto_id: chata.id, mistnost_id: puda.id, regal: 'regál 1' }));
  if (uprav) uprav(s, { dum, chata, obyvak, loznice, puda });
  await page.goto('/'); await prihlas(page); await expect(page.locator('#hledat')).toBeVisible();
  return { ...mock, dum, chata, obyvak, loznice, puda };
}
async function sirkaSedi(page) {
  expect(await page.evaluate(() => ({ preteka: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    male: [...document.querySelectorAll('button, main a, input, select, summary')].filter((e) => e.getClientRects().length).filter((e) => { const b = (e.type === 'checkbox' ? e.closest('label') : e).getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5; }).map((e) => e.outerHTML.slice(0, 90)) }))).toEqual({ preteka: 0, male: [] });
}

test('hledání: název, autor, ISBN i číslo, bez diakritiky a hned při psaní, bez dotazu na server', async ({ page }) => {
  await pripravena(page); await sirkaSedi(page);
  let dotazu = 0; page.on('request', (r) => { if (r.url().includes('supabase')) dotazu++; });
  const pole = page.locator('#hledat');
  for (const [q, ceka] of [['zaba', ['Čáp a žába']], ['ČAP', ['Čáp a žába', 'Hvězdný prach']], ['zitna cap', ['Čáp a žába']], ['978-80-00-00001', ['Čáp a žába']], ['80-00-00001-X', []], ['K0012', ['Hvězdný prach']], ['12', ['Hvězdný prach']], ['k001', ['Čáp a žába', 'Hvězdný prach']], ['  ', ['Cesta za solí', 'Čáp a žába', 'Dům bez oken', 'Hvězdný prach', 'Chmurné ráno']]]) {
    await pole.fill(q); await expect(nazvy(page), q).toHaveText(ceka);
  }
  await pole.fill(''); await pole.pressSequentially('hvez'); await expect(nazvy(page)).toHaveText(['Hvězdný prach']); await expect(pole).toBeFocused();
  await expect(page.locator('#nalezeno')).toHaveText('1 kniha z 5');
  await pole.fill('xyz'); await expect(page.getByText('Nic se nenašlo')).toBeVisible(); await tl(page, 'Zrušit vše').click();
  await expect(pole).toHaveValue(''); await expect(page.locator('#nalezeno')).toHaveText('5 knih'); await expect(tl(page, 'Zrušit vše')).toHaveCount(0);
  expect(dotazu).toBe(0);
});

test('řazení: název česky, autor podle příjmení, naposledy přidané; volba zůstane po obnovení', async ({ page }) => {
  await pripravena(page);
  await expect(nazvy(page)).toHaveText(['Cesta za solí', 'Čáp a žába', 'Dům bez oken', 'Hvězdný prach', 'Chmurné ráno']);
  await page.locator('#razeni').selectOption('autor');
  await expect(nazvy(page)).toHaveText(['Chmurné ráno', 'Hvězdný prach', 'Cesta za solí', 'Čáp a žába', 'Dům bez oken']);
  await page.locator('#razeni').selectOption('nove');
  await expect(nazvy(page)).toHaveText(['Hvězdný prach', 'Dům bez oken', 'Chmurné ráno', 'Cesta za solí', 'Čáp a žába']);
  await page.reload(); await expect(page.locator('#razeni')).toHaveValue('nove'); await expect(nazvy(page).first()).toHaveText('Hvězdný prach');
});

test('filtr: kombinace, počet předem, rušení po jednom i naráz, zůstane po návratu z detailu', async ({ page }) => {
  await pripravena(page);
  await page.locator('#filtr').click(); await sirkaSedi(page);
  const z = page.locator('#zobrazit'), vyber = (p, x) => page.locator('#g_' + p).selectOption(x);
  await expect(z).toHaveText('Zobrazit 5 knih');
  await vyber('regal', { label: 'Regál 1' }); await expect(z).toHaveText('Zobrazit 3 knihy'); // „regál 1“ na chalupě je stejný název
  await vyber('misto', { label: 'Dům' }); await expect(z).toHaveText('Zobrazit 2 knihy');
  await vyber('police', { label: 'Police 2' }); await expect(z).toHaveText('Zobrazit 1 knihu');
  await vyber('mistnost', { label: 'Ložnice' }); await expect(page.locator('#g_regal')).toHaveValue(''); await expect(z).toHaveText('Zobrazit 1 knihu');
  await vyber('mistnost', ''); await expect(z).toHaveText('Zobrazit 4 knihy');
  await tl(page, 'Bez místnosti').click(); await expect(z).toHaveText('Zobrazit 1 knihu'); await tl(page, 'Bez místnosti').click();
  await tl(page, 'Na prodej').click(); await expect(z).toHaveText('Zobrazit 1 knihu'); await tl(page, 'Na prodej').click();
  await vyber('zanr', { label: 'Bez žánru' }); await expect(z).toHaveText('Zobrazit 2 knihy');
  await vyber('stav', { label: 'Dobrá' }); await z.click();
  await expect(nazvy(page)).toHaveText(['Chmurné ráno']); await expect(page.locator('#filtr')).toHaveText('Filtr (3)');
  await expect(page.locator('#filtry button')).toHaveText(['Dům ×', 'Bez žánru ×', 'Dobrá ×', 'Zrušit vše']); await sirkaSedi(page);
  await expect(page.locator('.misto')).toHaveText('Dům'); // stejný výběr jako v záhlaví
  await tl(page, 'Zrušit filtr Dobrá').click(); await expect(nazvy(page)).toHaveText(['Dům bez oken', 'Chmurné ráno']);
  await page.locator('#hledat').fill('chmur'); await nazvy(page).click(); await expect(page.locator('#nazev')).toHaveText('Chmurné ráno');
  await page.getByRole('link', { name: 'Zpět' }).click();
  await expect(page.locator('#hledat')).toHaveValue('chmur'); await expect(nazvy(page)).toHaveText(['Chmurné ráno']); await expect(page.locator('#filtry button')).toHaveCount(3);
  await tl(page, 'Zrušit vše').click(); await expect(nazvy(page)).toHaveCount(5); await expect(page.locator('.misto')).toHaveText('Všechna místa');
  await page.locator('#filtr').click(); await vyber('mistnost', { label: 'Půda' }); await expect(page.locator('#g_misto')).toHaveValue(/.+/); // místnost doplní místo
  await page.getByRole('link', { name: 'Zpět' }).click(); await expect(nazvy(page)).toHaveCount(5); // bez Zobrazit se nic nezmění
});

test('hromadný přesun: výběr přes hledání, všechny nalezené, počet a cíl předem, jeden dotaz', async ({ page }) => {
  const { store, rest, puda, chata } = await pripravena(page);
  await tl(page, 'Vybrat').click(); await expect(tl(page, 'Přesunout')).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Dům bez oken' }).check();
  await page.locator('#hledat').fill('ca'); // „Čáp a žába“ a Karel Čáp
  await expect(page.locator('#vybrano')).toHaveText('Vybráno: 1 kniha, z toho 1 mimo zobrazené');
  await tl(page, 'Vybrat všechny (2)').click(); await expect(page.locator('#vybrano')).toHaveText('Vybráno: 3 knihy, z toho 1 mimo zobrazené'); await sirkaSedi(page);
  await tl(page, 'Přesunout').click(); await expect(page.getByRole('heading', { name: 'Přesunout 3 knihy' })).toBeVisible(); await sirkaSedi(page);
  await page.locator('#f_misto_id').selectOption({ label: 'Chalupa' }); await page.locator('#f_mistnost_id').selectOption({ label: 'Půda' }); await page.locator('#f_regal').fill('REGÁL 1');
  await expect(page.locator('#kde')).toHaveText('Chalupa, Půda, REGÁL 1');
  await tl(page, 'Přesunout 3 knihy').click();
  await expect(page.locator('dialog')).toContainText('Přesunout 2 knihy?'); await expect(page.locator('dialog')).toContainText('Kam: Chalupa, Půda, regál 1 (bez police). 1 vybraná kniha už tam je.');
  await tl(page, 'Zrušit').click(); expect(rest.zapisy).toEqual([]);
  await tl(page, 'Přesunout 3 knihy').click(); await page.locator('dialog').getByRole('button', { name: 'Přesunout' }).click();
  await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 2 knihy'); await expect(tl(page, 'Vybrat')).toBeVisible(); await expect(page.locator('#hledat')).toHaveValue('ca');
  expect(rest.zapisy).toEqual([{ m: 'PATCH', t: 'knihy', data: { misto_id: chata.id, mistnost_id: puda.id, regal: 'regál 1', police: null } }]);
  expect(store.knihy.filter((k) => k.mistnost_id === puda.id).map((k) => k.cislo)).toEqual([1, 4, 12]);
});

test('přesun nepřepíše změnu z jiného zařízení, smazanou knihu oznámí, podruhé jde potvrdit', async ({ page }) => {
  const { store, rest, chata, loznice } = await pripravena(page);
  await tl(page, 'Vybrat').click(); await tl(page, 'Vybrat všechny (5)').click(); await tl(page, 'Přesunout').click();
  await page.locator('#f_misto_id').selectOption({ label: 'Chalupa' });
  rest.pred = (s) => { Object.assign(s.knihy[0], { regal: 'Od druhého', mistnost_id: loznice.id, upraveno: cas(), upravil: UID2 }); s.knihy.splice(1, 1); };
  const presun = async (n) => { await tl(page, 'Přesunout ' + n).click(); await page.locator('dialog').getByRole('button', { name: 'Přesunout' }).click(); };
  await presun('5 knih');
  await expect(page.locator('#zprava')).toContainText('Přesunuto: 3 knihy.'); await expect(page.locator('#zprava')).toContainText('1 knihu mezitím někdo smazal');
  await expect(page.locator('#zprava')).toContainText('1 knihu mezitím změnil někdo jiný, proto se nepřesunula.'); await expect(page.locator('#zprava li')).toHaveText('Čáp a žába: Dům, Ložnice, Od druhého, Police 1');
  expect(store.knihy.find((k) => k.cislo === 1)).toMatchObject({ regal: 'Od druhého', mistnost_id: loznice.id }); await sirkaSedi(page);
  await presun('1 knihu'); await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 1 kniha');
  expect(store.knihy.map((k) => [k.misto_id, k.mistnost_id, k.regal])).toEqual(Array(4).fill([chata.id, null, null]));
});

test('výpadek při přesunu: výběr zůstane a další pokus dokončí i ztracenou odpověď', async ({ page }) => {
  const { store, rest, chata } = await pripravena(page, (s, x) => { for (let i = 0; i < 70; i++) s.knihy.push(kniha(x.dum.id, 'Díl ' + i, { cislo: 100 + i })); });
  await tl(page, 'Vybrat').click(); await tl(page, 'Vybrat všechny (75)').click(); await tl(page, 'Přesunout').click();
  await page.locator('#f_misto_id').selectOption({ label: 'Chalupa' });
  const presun = async () => { await tl(page, 'Přesunout 75 knih').click(); await page.locator('dialog').getByRole('button', { name: 'Přesunout' }).click(); };
  rest.selhani['PATCH knihy'] = 'ztracena'; await presun();
  await expect(page.locator('#zprava')).toContainText('Zbývá 75 knih, zkus to znovu.'); await expect(page.locator('#kde')).toHaveText('Chalupa');
  expect(store.knihy.filter((k) => k.misto_id === chata.id && !k.mistnost_id).length).toBe(30);
  rest.selhani = {}; await presun(); await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 75 knih');
  expect(store.knihy.every((k) => k.misto_id === chata.id && !k.mistnost_id)).toBe(true);
});

test('1000 knih: psaní, filtr a výběr jsou plynulé, návrat z detailu zůstane u knihy', async ({ page }) => {
  await pripravena(page, (s, x) => { s.knihy.length = 0; for (let i = 0; i < 1000; i++) s.knihy.push(kniha(x.dum.id, ['Žlutý', 'Tichý', 'Čerstvý', 'Šedý'][i % 4] + ' příběh ' + i, { cislo: i + 1, autor: 'Jméno' + i % 50 + ' Příjmení' + i % 97, mistnost_id: i % 2 ? x.obyvak.id : x.loznice.id, regal: 'Regál ' + i % 9 })); });
  await expect(nazvy(page)).toHaveCount(1000);
  const ms = await page.evaluate(async () => {
    const e = document.querySelector('#hledat'), r = [];
    for (const q of ['p', 'pr', 'pri', 'prib', 'zluty', 'z', '']) { const t = performance.now(); e.value = q; e.dispatchEvent(new Event('input')); document.body.offsetHeight; r.push(Math.round(performance.now() - t)); await new Promise((h) => requestAnimationFrame(h)); }
    return r;
  });
  test.info().annotations.push({ type: 'ms', description: ms.join() }); console.log(test.info().project.name, 'překreslení 1000 knih v ms:', ms.join(', '));
  expect(Math.max(...ms)).toBeLessThan(400);
  await page.locator('#hledat').fill('zluty'); await expect(page.locator('#pocet')).toHaveText('250 knih'); await page.locator('#hledat').fill('');
  const cil = page.getByRole('link', { name: 'Šedý příběh 503' }); await cil.scrollIntoViewIfNeeded(); await cil.click(); await expect(page.locator('#nazev')).toHaveText('Šedý příběh 503');
  await page.getByRole('link', { name: 'Zpět' }).click(); await expect(cil).toBeInViewport();
});

test('výběr skončí odchodem ze seznamu a odhlášení smaže hledání i filtr', async ({ page }) => {
  await pripravena(page);
  await page.locator('#hledat').fill('cap'); await tl(page, 'Vybrat').click(); await page.getByRole('checkbox').first().check();
  await page.getByRole('link', { name: 'Prodej', exact: true }).click(); await page.getByRole('link', { name: 'Knihy', exact: true }).click();
  await expect(tl(page, 'Vybrat')).toBeVisible(); await expect(page.locator('#hledat')).toHaveValue('cap');
  await page.goto('/#/presun'); await expect(page).toHaveURL(/#\/$/);
  await page.goto('/#/nastaveni'); await tl(page, 'Odhlásit').click(); await prihlas(page);
  await expect(page.locator('#hledat')).toHaveValue(''); await expect(nazvy(page)).toHaveCount(5);
});
