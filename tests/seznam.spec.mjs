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
  await tl(page, 'Přesunout 3 knihy').click();
  await expect(page.locator('dialog h2')).toHaveText('Přesunout 2 knihy?');
  await expect(page.locator('dialog p')).toHaveText('Místo: Chalupa Místnost: Půda Regál: regál 1 Police: beze změny 1 vybraná kniha už tam je.');
  await tl(page, 'Zrušit').click(); expect(rest.zapisy).toEqual([]);
  await tl(page, 'Přesunout 3 knihy').click(); await potvrdit(page);
  await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 2 knihy'); await expect(tl(page, 'Vybrat')).toBeVisible(); await expect(page.locator('#hledat')).toHaveValue('ca');
  expect(rest.zapisy).toEqual([{ m: 'PATCH', t: 'knihy', data: { misto_id: chata.id, mistnost_id: puda.id, regal: 'regál 1' } }]);
  expect(store.knihy.filter((k) => k.mistnost_id === puda.id).map((k) => [k.cislo, k.police])).toEqual([[1, 'Police 1'], [4, null], [12, null]]);
});

const potvrdit = (page) => page.locator('dialog').getByRole('button', { name: 'Přesunout' }).click();
const umisteni = (k) => [k.cislo, k.misto_id, k.mistnost_id, k.regal, k.police];
async function kPresunu(page, nazvyKnih) {
  await tl(page, 'Vybrat').click();
  for (const n of nazvyKnih) await page.getByRole('checkbox', { name: n }).check();
  await tl(page, 'Přesunout').click();
}

test('přesun: různé hodnoty jsou beze změny a neposílají se, bez volby se nic neuloží', async ({ page }) => {
  const { store, rest } = await pripravena(page), pred = store.knihy.map(umisteni);
  await kPresunu(page, ['Čáp a žába', 'Cesta za solí', 'Chmurné ráno']);
  await expect(page.locator('#f_misto_id')).toHaveValue(''); await expect(page.locator('#f_misto_id option:checked')).toHaveText('Beze změny (Dům)');
  await expect(page.locator('#f_mistnost_id option:checked')).toHaveText('Beze změny (různé)');
  await expect(page.locator('#f_regal')).toHaveValue(''); await expect(page.locator('#f_regal')).toHaveAttribute('placeholder', 'Beze změny (různé)');
  await tl(page, 'Přesunout 3 knihy').click(); await expect(page.locator('#chyba')).toHaveText('Vyber, co se má změnit.');
  // Napsaný a zase smazaný text není vymazání
  await page.locator('#f_regal').fill('X'); await page.locator('#f_regal').fill('');
  await tl(page, 'Přesunout 3 knihy').click(); await expect(page.locator('#chyba')).toHaveText('Vyber, co se má změnit.'); await expect(page.locator('dialog')).toHaveCount(0);
  await page.locator('#f_police').fill('Police 9'); await expect(page.locator('#vymaze')).toBeEmpty();
  await tl(page, 'Přesunout 3 knihy').click(); await expect(page.locator('dialog p')).toHaveText('Místo: beze změny Místnost: beze změny Regál: beze změny Police: Police 9'); await potvrdit(page);
  await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 3 knihy');
  expect(rest.zapisy.map((z) => z.data)).toEqual([{ police: 'Police 9' }]);
  expect(store.knihy.map(umisteni)).toEqual(pred.map((u, i) => (i < 3 ? [...u.slice(0, 4), 'Police 9'] : u)));
});

test('přesun: vymazat jde jen výslovně a potvrzení řekne u kolika knih', async ({ page }) => {
  const { store, rest, dum } = await pripravena(page);
  await kPresunu(page, ['Čáp a žába', 'Cesta za solí', 'Chmurné ráno', 'Dům bez oken']); await sirkaSedi(page);
  await tl(page, 'Vymazat regál').click(); await expect(tl(page, 'Vymazat regál')).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('#f_regal')).toHaveAttribute('placeholder', 'Vymaže se');
  await expect(page.locator('#vymaze')).toHaveText('U 3 knih se vymaže regál.');
  await tl(page, 'Vymazat regál').click(); await expect(page.locator('#vymaze')).toBeEmpty(); // druhé klepnutí vrátí beze změny
  await tl(page, 'Vymazat regál').click(); await page.locator('#f_regal').fill('Nový'); await expect(tl(page, 'Vymazat regál')).toHaveAttribute('aria-pressed', 'false'); // napsaný text má přednost
  await tl(page, 'Vymazat regál').click(); await expect(page.locator('#f_regal')).toHaveValue('');
  await tl(page, 'Vymazat polici').click(); await page.locator('#f_mistnost_id').selectOption({ label: 'Vymazat místnost' }); await sirkaSedi(page);
  await tl(page, 'Přesunout 4 knihy').click(); await expect(page.locator('dialog h2')).toHaveText('Přesunout 3 knihy?');
  await expect(page.locator('dialog p')).toHaveText('Místo: beze změny Místnost: vymazat Regál: vymazat Police: vymazat U 3 knih se vymaže místnost. U 3 knih se vymaže regál. U 2 knih se vymaže police. 1 vybraná kniha už tam je.');
  await potvrdit(page); await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 3 knihy');
  expect(rest.zapisy.map((z) => z.data)).toEqual([{ mistnost_id: null, regal: null, police: null }]);
  expect(store.knihy.slice(0, 4).map(umisteni)).toEqual([1, 2, 3, 4].map((n) => [n, dum.id, null, null, null]));
});

test('přesun na jiné místo bez místnosti vymaže jen místnost a oznámí to, knihy na místě o ni nepřijdou', async ({ page }) => {
  const { store, rest, chata, puda } = await pripravena(page);
  await kPresunu(page, ['Čáp a žába', 'Chmurné ráno', 'Hvězdný prach']);
  await page.locator('#f_misto_id').selectOption({ label: 'Chalupa' });
  await expect(page.locator('#f_mistnost_id option:checked')).toHaveText('Přesunuté bez místnosti, ostatní beze změny');
  await expect(page.locator('#vymaze')).toHaveText('U 2 knih se vymaže místnost, protože patří k původnímu místu.'); await sirkaSedi(page);
  await page.locator('#f_police').fill('Police 5');
  await tl(page, 'Přesunout 3 knihy').click();
  await expect(page.locator('dialog p')).toHaveText('Místo: Chalupa Místnost: bez místnosti, u knih, které už tam jsou, beze změny Regál: beze změny Police: Police 5 U 2 knih se vymaže místnost, protože patří k původnímu místu.');
  await potvrdit(page); await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 3 knihy');
  expect(rest.zapisy.map((z) => z.data)).toEqual([{ misto_id: chata.id, mistnost_id: null, police: 'Police 5' }, { police: 'Police 5' }]);
  expect(store.knihy.filter((k) => k.misto_id === chata.id).map(umisteni)).toEqual([[1, chata.id, null, 'Regál 1', 'Police 5'], [3, chata.id, null, 'Skříň', 'Police 5'], [12, chata.id, puda.id, 'regál 1', 'Police 5']]);
});

test('změna místnosti nechá regál i polici a neposílá je', async ({ page }) => {
  const { store, rest, loznice, dum } = await pripravena(page);
  await kPresunu(page, ['Čáp a žába', 'Cesta za solí']);
  await expect(page.locator('#f_regal')).toHaveAttribute('placeholder', 'Beze změny (Regál 1)');
  await page.locator('#f_mistnost_id').selectOption({ label: 'Ložnice' }); await expect(page.locator('#vymaze')).toBeEmpty();
  await tl(page, 'Přesunout 2 knihy').click(); await expect(page.locator('dialog p')).toHaveText('Místo: beze změny Místnost: Ložnice Regál: beze změny Police: beze změny'); await potvrdit(page);
  await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 2 knihy'); expect(rest.zapisy.map((z) => z.data)).toEqual([{ mistnost_id: loznice.id }]);
  expect(store.knihy.slice(0, 2).map(umisteni)).toEqual([[1, dum.id, loznice.id, 'Regál 1', 'Police 1'], [2, dum.id, loznice.id, 'Regál 1', 'Police 2']]);
});

test('přesun nepřepíše změnu z jiného zařízení, smazanou knihu oznámí, podruhé jde potvrdit', async ({ page }) => {
  const { store, rest, chata, loznice, puda } = await pripravena(page);
  await tl(page, 'Vybrat').click(); await tl(page, 'Vybrat všechny (5)').click(); await tl(page, 'Přesunout').click();
  await page.locator('#f_misto_id').selectOption({ label: 'Chalupa' }); await tl(page, 'Vymazat regál').click();
  rest.pred = (s) => { Object.assign(s.knihy[0], { regal: 'Od druhého', mistnost_id: loznice.id, upraveno: cas(), upravil: UID2 }); s.knihy.splice(1, 1); };
  const presun = async (n) => { await tl(page, 'Přesunout ' + n).click(); await potvrdit(page); };
  await presun('5 knih');
  await expect(page.locator('#zprava')).toContainText('Přesunuto: 3 knihy.'); await expect(page.locator('#zprava')).toContainText('1 knihu mezitím někdo smazal');
  await expect(page.locator('#zprava')).toContainText('1 knihu mezitím změnil někdo jiný, proto se nepřesunula.'); await expect(page.locator('#zprava li')).toHaveText('Čáp a žába: Dům, Ložnice, Od druhého, Police 1');
  expect(store.knihy.find((k) => k.cislo === 1)).toMatchObject({ regal: 'Od druhého', mistnost_id: loznice.id }); await sirkaSedi(page);
  await expect(page.locator('#f_misto_id option:checked')).toHaveText('Chalupa'); await expect(tl(page, 'Vymazat regál')).toHaveAttribute('aria-pressed', 'true'); // volba zůstala
  await expect(page.locator('#vymaze')).toHaveText('U 1 knihy se vymaže místnost, protože patří k původnímu místu. U 1 knihy se vymaže regál.');
  await presun('1 knihu'); await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 1 kniha');
  expect(store.knihy.map(umisteni)).toEqual([[1, chata.id, null, null, 'Police 1'], [3, chata.id, null, null, null], [4, chata.id, null, null, null], [12, chata.id, puda.id, null, null]]);
});

test('konflikt: knihu, kterou druhý odvezl jinam, vybraná místnost po potvrzení vrátí na její místo', async ({ page }) => {
  const { store, rest, dum, loznice, chata } = await pripravena(page);
  await kPresunu(page, ['Čáp a žába']); await page.locator('#f_mistnost_id').selectOption({ label: 'Ložnice' });
  rest.pred = (s) => Object.assign(s.knihy[0], { misto_id: chata.id, mistnost_id: null, upraveno: cas(), upravil: UID2 });
  await tl(page, 'Přesunout 1 knihu').click(); await potvrdit(page);
  await expect(page.locator('#zprava li')).toHaveText('Čáp a žába: Chalupa, Regál 1, Police 1'); await expect(page.locator('#f_misto_id option:checked')).toHaveText('Dům'); await expect(page.locator('#f_mistnost_id option:checked')).toHaveText('Ložnice');
  await tl(page, 'Přesunout 1 knihu').click(); await potvrdit(page); await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 1 kniha');
  expect(umisteni(store.knihy[0])).toEqual([1, dum.id, loznice.id, 'Regál 1', 'Police 1']);
});

test('výpadek při přesunu: výběr zůstane a další pokus dokončí i ztracenou odpověď', async ({ page }) => {
  const { store, rest, chata, puda } = await pripravena(page, (s, x) => { for (let i = 0; i < 70; i++) s.knihy.push(kniha(x.dum.id, 'Díl ' + i, { cislo: 100 + i, mistnost_id: x.obyvak.id, regal: 'Řada ' + i % 3, police: 'Dole' })); });
  await tl(page, 'Vybrat').click(); await tl(page, 'Vybrat všechny (75)').click(); await tl(page, 'Přesunout').click();
  await page.locator('#f_misto_id').selectOption({ label: 'Chalupa' }); await tl(page, 'Vymazat polici').click();
  rest.selhani['PATCH knihy'] = 'ztracena';
  await tl(page, 'Přesunout 75 knih').click(); await expect(page.locator('dialog')).toContainText('Přesunout 74 knih?'); await expect(page.locator('dialog')).toContainText('U 72 knih se vymaže police.'); await potvrdit(page);
  await expect(page.locator('#zprava')).toContainText('Zbývá 74 knih, zkus to znovu.');
  expect(store.knihy.filter((k) => k.misto_id === chata.id && !k.mistnost_id).length).toBe(30);
  // Hvězdný prach na Chalupě už je a nic se u něj nemění, v dalším pokusu proto chybí
  rest.selhani = {}; await tl(page, 'Přesunout 74 knih').click(); await expect(page.locator('#f_misto_id option:checked')).toHaveText('Chalupa'); await expect(page.locator('dialog')).toContainText('U 72 knih se vymaže police.'); await potvrdit(page);
  await expect(page.locator('#hlaska')).toHaveText('Přesunuto: 74 knih');
  expect(store.knihy.every((k) => k.misto_id === chata.id && k.mistnost_id === (k.cislo === 12 ? puda.id : null) && !k.police)).toBe(true);
  expect(store.knihy.filter((k) => k.cislo >= 100).every((k) => k.regal === 'Řada ' + (k.cislo - 100) % 3)).toBe(true); // regál zůstal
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
