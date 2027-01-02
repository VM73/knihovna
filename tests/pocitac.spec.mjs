// Rozložení pro počítač od 1024 px proti náhradě Supabase. Všechny knihy jsou vymyšlené, Knihovny.cz se nevolá.
import { test, expect } from '@playwright/test';
import { mockSupabase, prihlas, misto, mistnost, kniha, cas, UID2 } from './supabase-mock.mjs';
test.use({ serviceWorkers: 'block' });
const tl = (page, name) => page.getByRole('button', { name, exact: true });
const nazvy = (page) => page.locator('#seznam .nazev');
const radek = (page, nazev) => page.locator('#seznam tr', { hasText: nazev });
const vybrana = (page) => page.locator('#seznam tr[aria-current]');
const uzke = (page) => page.viewportSize().width < 1280;
let chyby;
test.beforeEach(({ page }) => { chyby = []; page.on('pageerror', (e) => chyby.push(e.message)); });
test.afterEach(() => expect(chyby).toEqual([]));

async function pripravena(page, uprav) {
  const mock = await mockSupabase(page), s = mock.store, dum = misto('Dům'), chata = misto('Chalupa', { poradi: 2 });
  const obyvak = mistnost(dum.id, 'Obývací pokoj'), loznice = mistnost(dum.id, 'Ložnice', { poradi: 2 }), puda = mistnost(chata.id, 'Půda');
  s.mista.push(dum, chata); s.mistnosti.push(obyvak, loznice, puda);
  const k = (n, nazev, autor, x) => kniha(dum.id, nazev, { cislo: n, autor, ...x });
  s.knihy.push(
    k(1, 'Čáp a žába', 'Jana Žitná', { mistnost_id: obyvak.id, regal: 'Regál 1', police: 'Police 1', zanr_id: s.zanry[0].id, isbn: '9788000000015', poznamka: 'Dárek' }),
    k(2, 'Cesta za solí', 'Petr Ukázka', { mistnost_id: obyvak.id, regal: 'Regál 1', police: 'Police 2', zanr_id: s.zanry[1].id, prodejni_stav: 'na_prodej', cena_kc: 90 }),
    k(3, 'Chmurné ráno', 'Eva Áronová, Adam Zlý', { mistnost_id: loznice.id, regal: 'Skříň', stav: 'dobra' }),
    k(4, 'Dům bez oken', null, {}),
    k(12, 'Hvězdný prach', 'Karel Čáp', { misto_id: chata.id, mistnost_id: puda.id, regal: 'regál 1', prodejni_stav: 'nabidnuto' }));
  if (uprav) uprav(s, { dum, chata, obyvak, loznice, puda });
  await page.goto('/'); await prihlas(page); await expect(page.locator('#pc')).toBeVisible();
  return { ...mock, dum, chata, obyvak, loznice, puda };
}
const podle = (s, n) => s.knihy.find((k) => k.nazev === n);
async function sirkaSedi(page) {
  expect(await page.evaluate(() => ({ preteka: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    male: [...document.querySelectorAll('button, main a, input, select, summary')].filter((e) => e.getClientRects().length && !e.closest('.hrbety')).filter((e) => { const b = (e.type === 'checkbox' ? e.closest('label') : e).getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5; }).map((e) => e.outerHTML.slice(0, 90)) }))).toEqual({ preteka: 0, male: [] });
}

for (const colorScheme of ['light', 'dark']) test('tři sloupce, počty, detail: ' + colorScheme, async ({ page }) => {
  await page.emulateMedia({ colorScheme });
  await pripravena(page); await sirkaSedi(page);
  await expect(page.locator('#pc-mista button')).toHaveText([/Všechna místa\s*5/, /Dům\s*4/, /Obývací pokoj\s*2/, /Ložnice\s*1/, /Chalupa\s*1/, /Půda\s*1/]);
  const x = async (s) => (await page.locator(s).boundingBox())?.x;
  expect(await x('#pc-mista')).toBeLessThan(await x('#pc-stred'));
  const detail = page.locator('#pc-detail');
  if (uzke(page)) await expect(detail).toBeHidden(); else { await expect(detail).toBeVisible(); expect(await x('#pc-stred')).toBeLessThan(await x('#pc-detail')); }
  const sirkaTabulky = (await page.locator('#tabulka').boundingBox()).width;
  await nazvy(page).filter({ hasText: 'Čáp a žába' }).click();
  await expect(detail).toBeVisible(); await expect(detail).toContainText('Jana Žitná'); await expect(detail).toContainText('Dárek'); await expect(detail).toContainText('Dům, Obývací pokoj, Regál 1, Police 1');
  expect((await page.locator('#tabulka').boundingBox()).width).toBe(sirkaTabulky); // detail tabulku nezúží
  await sirkaSedi(page);
  await expect(page.locator('.hrbet[aria-pressed=true]')).toContainText('Čáp a žába');
  if (uzke(page)) { await tl(page, 'Zavřít detail').click(); await expect(detail).toBeHidden(); }
  await page.locator('.hrbet', { hasText: 'Hvězdný prach' }).click(); await expect(detail).toContainText('Karel Čáp'); await expect(vybrana(page)).toContainText('Hvězdný prach');
  if (uzke(page)) await page.keyboard.press('Escape');
  await page.locator('#pc-mista button', { hasText: 'Ložnice' }).click(); await expect(nazvy(page)).toHaveText(['Chmurné ráno']); await expect(page.locator('#pc-nadpis')).toHaveText('Dům, Ložnice');
  // barvy textu v tabulce a v detailu se od pozadí liší dost
  expect(await page.evaluate(() => { const j = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((n) => { n /= 255; return n <= .03928 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
    const a = j(getComputedStyle(document.querySelector('#seznam td:nth-child(3)')).color), b = j(getComputedStyle(document.body).backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); })).toBeGreaterThan(4.5);
});

test('řazení klepnutím na záhlaví oběma směry, volba zůstane po obnovení', async ({ page }) => {
  await pripravena(page);
  const zahlavi = (n) => page.locator('th button', { hasText: n });
  await expect(nazvy(page)).toHaveText(['Cesta za solí', 'Čáp a žába', 'Dům bez oken', 'Hvězdný prach', 'Chmurné ráno']);
  await zahlavi('Název').click(); await expect(nazvy(page)).toHaveText(['Chmurné ráno', 'Hvězdný prach', 'Dům bez oken', 'Čáp a žába', 'Cesta za solí']);
  await zahlavi('Autor').click(); await expect(nazvy(page)).toHaveText(['Chmurné ráno', 'Hvězdný prach', 'Cesta za solí', 'Čáp a žába', 'Dům bez oken']);
  await zahlavi('Autor').click(); await expect(nazvy(page)).toHaveText(['Čáp a žába', 'Cesta za solí', 'Hvězdný prach', 'Chmurné ráno', 'Dům bez oken']); // bez autora vždy na konci
  await expect(page.locator('th[aria-sort=descending]')).toContainText('Autor');
  await zahlavi('Prodej').click(); await expect(nazvy(page)).toHaveText(['Čáp a žába', 'Dům bez oken', 'Chmurné ráno', 'Cesta za solí', 'Hvězdný prach']);
  await page.reload(); await expect(page.locator('th[aria-sort=ascending]')).toContainText('Prodej'); await expect(nazvy(page).last()).toHaveText('Hvězdný prach');
});

test('filtry a hledání platí hned, bez dotazu na server, a jdou zrušit naráz', async ({ page }) => {
  await pripravena(page);
  let dotazu = 0; page.on('request', (r) => { if (r.url().includes('supabase')) dotazu++; });
  await page.locator('#g_prodej').selectOption('na_prodej'); await expect(nazvy(page)).toHaveText(['Cesta za solí']);
  await page.locator('#g_prodej').selectOption('nabidnuto'); await expect(nazvy(page)).toHaveText(['Hvězdný prach']);
  await tl(page, 'Zrušit filtry').click(); await expect(nazvy(page)).toHaveCount(5); await expect(tl(page, 'Zrušit filtry')).toHaveCount(0);
  await page.locator('#g_zanr').selectOption('-'); await expect(nazvy(page)).toHaveCount(3);
  await tl(page, 'Bez místnosti').click(); await expect(nazvy(page)).toHaveText(['Dům bez oken']); await tl(page, 'Zrušit filtry').click();
  await page.locator('#g_autor').pressSequentially('zit'); await expect(nazvy(page)).toHaveCount(5); await tl(page, 'Jana Žitná').click(); await expect(nazvy(page)).toHaveText(['Čáp a žába']);
  await tl(page, 'Zrušit filtry').click(); await page.locator('#g_autor').fill('nikdo'); await page.locator('#hledat').click(); await expect(page.locator('#e_autor')).not.toBeEmpty(); await expect(nazvy(page)).toHaveCount(5); await tl(page, 'Zrušit filtry').count() && await tl(page, 'Zrušit filtry').click(); await page.locator('#hledat').fill('hvez'); await expect(nazvy(page)).toHaveText(['Hvězdný prach']); await expect(page.locator('#pocet')).toHaveText('1');
  expect(dotazu).toBe(0);
});

test('úprava v řádku: Enter uloží jen změněná pole, chyba zůstane u pole', async ({ page }) => {
  const { store, rest, loznice } = await pripravena(page);
  await tl(page, 'Upravit Čáp a žába').click(); await expect(page.locator('#f_nazev')).toBeFocused(); await sirkaSedi(page);
  await page.locator('#f_nazev').fill(''); await page.keyboard.press('Enter'); await expect(page.locator('#e_nazev')).not.toBeEmpty(); expect(rest.zapisy).toHaveLength(0);
  await page.locator('#f_nazev').fill('Čáp a dvě žáby'); await page.locator('#f_prodejni_stav').selectOption('na_prodej'); await page.locator('#f_nazev').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.uprava')).toHaveCount(0); await expect(radek(page, 'Čáp a dvě žáby')).toContainText('Na prodej');
  expect(podle(store, 'Čáp a dvě žáby')).toMatchObject({ prodejni_stav: 'na_prodej', poznamka: 'Dárek', isbn: '9788000000015', regal: 'Regál 1' });
  expect(JSON.stringify(rest.zapisy)).not.toMatch(/poznamka|autor|regal/); expect(rest.zapisy).toHaveLength(1);
  await radek(page, 'Dům bez oken').locator('td').nth(2).dblclick(); await page.locator('#f_mistnost_id').selectOption(loznice.id); await tl(page, 'Uložit').click();
  await expect(radek(page, 'Dům bez oken')).toContainText('Dům, Ložnice'); expect(podle(store, 'Dům bez oken').mistnost_id).toBe(loznice.id);
});

test('neuloženou úpravu Esc, šipka ani klepnutí jinam nezahodí bez dotazu; při psaní zkratky mlčí', async ({ page }) => {
  const { rest } = await pripravena(page);
  await tl(page, 'Upravit Čáp a žába').click();
  await page.locator('#f_nazev').fill('Nový'); await page.keyboard.type('/1'); await expect(page.locator('#f_nazev')).toHaveValue('Nový/1'); // v poli je lomítko obyčejný znak
  await page.keyboard.press('ArrowDown'); await expect(page.locator('dialog')).toHaveCount(0); await expect(vybrana(page)).toHaveCount(0); await expect(page.locator('#f_nazev')).toBeFocused();
  const dialog = page.locator('dialog'), zustat = async () => { await expect(dialog).toContainText('Zahodit rozepsané údaje?'); await tl(page, 'Pokračovat v psaní').click(); await expect(dialog).toHaveCount(0); await expect(page.locator('#f_nazev')).toHaveValue('Nový/1'); };
  await page.keyboard.press('Escape'); await zustat();
  await page.locator('#vybrano').click(); await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('ArrowDown'); await zustat();
  await nazvy(page).filter({ hasText: 'Dům bez oken' }).click(); await zustat();
  await tl(page, 'Upravit Dům bez oken').click(); await zustat();
  await page.getByRole('link', { name: 'Přidat', exact: true }).click(); await zustat(); await expect(page.locator('#pc')).toBeVisible();
  await page.locator('#hledat').fill('hvez'); await page.locator('#hledat').fill(''); await expect(page.locator('#f_nazev')).toHaveValue('Nový/1'); // hledání úpravu nechá
  await page.locator('#pc-mista button', { hasText: 'Chalupa' }).click(); await expect(page.locator('#f_nazev')).toHaveValue('Nový/1');
  await page.locator('#f_nazev').focus(); await page.keyboard.press('Escape'); await tl(page, 'Zahodit').click(); await expect(page.locator('.uprava')).toHaveCount(0);
  expect(rest.zapisy).toHaveLength(0);
  await page.locator('#pc-mista button', { hasText: 'Všechna místa' }).click(); await tl(page, 'Upravit Čáp a žába').click(); await page.keyboard.press('Escape'); await expect(page.locator('.uprava')).toHaveCount(0); await expect(dialog).toHaveCount(0); // beze změny se neptá
});

test('klávesy: / do hledání, šipky mění knihu, Enter otevře, Esc zavře', async ({ page }) => {
  await pripravena(page);
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('ArrowDown'); await expect(vybrana(page)).toContainText('Cesta za solí');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await expect(vybrana(page)).toContainText('Dům bez oken');
  await page.keyboard.press('ArrowUp'); await expect(vybrana(page)).toContainText('Čáp a žába'); await expect(vybrana(page)).toHaveCount(1);
  await page.keyboard.press('Enter'); await expect(page.locator('#pc-detail')).toBeVisible(); await expect(page.locator('#pc-detail')).toContainText('Jana Žitná');
  if (uzke(page)) { await page.keyboard.press('Escape'); await expect(page.locator('#pc-detail')).toBeHidden(); }
  await page.keyboard.press('/'); await expect(page.locator('#hledat')).toBeFocused(); await expect(page.locator('#hledat')).toHaveValue('');
  await page.keyboard.type('dum/'); await expect(page.locator('#hledat')).toHaveValue('dum/');
});

test('USB čtečka: najde knihu i z české klávesnice, neznámý kód nabídne přidat a počítá dotazy', async ({ page }) => {
  await pripravena(page);
  const hledat = page.locator('#hledat'), detail = page.locator('#pc-detail');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.type('9788000000015', { delay: 5 }); await page.keyboard.press('Enter');
  await expect(hledat).toHaveValue('9788000000015'); await expect(nazvy(page)).toHaveText(['Čáp a žába']); await expect(detail).toBeVisible(); await expect(detail).toContainText('Jana Žitná');
  await hledat.fill(''); await hledat.fill('íýááééééééé+ř'); await hledat.press('Enter'); // čtečka na české klávesnici
  await expect(hledat).toHaveValue('9788000000015'); await expect(nazvy(page)).toHaveText(['Čáp a žába']);
  await hledat.fill('9788000000022'); await hledat.press('Enter'); await expect(page.getByText('Nic se nenašlo')).toBeVisible();
  const zbyva = await page.evaluate(() => Knihovny.zbyva());
  await tl(page, 'Přidat knihu s ISBN 9788000000022').click(); await expect(page).toHaveURL(/#\/pridat/);
  await expect.poll(() => page.evaluate(() => Knihovny.zbyva())).toBe(zbyva - 1); // náhrada spojení zastaví, počítadlo platí dál
});

test('hromadná změna 20 knih: jen vybraná pole, každá kniha s vlastním upraveno, souběh se nepřepíše', async ({ page }) => {
  const { store, rest, dum, loznice } = await pripravena(page, (s, m) => { for (let i = 0; i < 20; i++) s.knihy.push(kniha(m.dum.id, 'Svazek ' + String(i).padStart(2, '0'), { cislo: 20 + i, mistnost_id: m.obyvak.id, regal: 'R' + i % 3, zanr_id: i % 2 ? s.zanry[0].id : null, stav: 'dobra', poznamka: 'p' + i })); });
  await page.locator('#hledat').fill('svazek'); await page.locator('#vse').check(); await expect(page.locator('#vybrano')).toContainText('vybráno: 20');
  await page.locator('#hledat').fill(''); await expect(page.locator('#vybrano')).toContainText('vybráno: 20');
  await tl(page, 'Hromadně změnit').click(); await sirkaSedi(page);
  const zmenit = tl(page, 'Změnit 20 knih'); await zmenit.click(); await expect(page.locator('#chyba')).not.toBeEmpty(); expect(rest.zapisy).toHaveLength(0); // nic nevybráno
  await expect(page.locator('#f_zanr_id option').first()).toContainText('Beze změny'); await expect(page.locator('#f_prodejni_stav')).not.toContainText('Vymazat');
  await page.locator('#f_mistnost_id').selectOption(loznice.id); await page.locator('#f_zanr_id').selectOption('-'); await page.locator('#f_prodejni_stav').selectOption('na_prodej');
  await zmenit.click(); const d = page.locator('dialog');
  await expect(d).toContainText('Změnit 20 knih?'); await expect(d).toContainText('U 10 knih se vymaže žánr.'); await expect(d).toContainText('Stav: beze změny'); await expect(d).toContainText('Regál: beze změny'); await expect(d).toContainText('Prodej: Na prodej');
  rest.pred = (s) => { const k = podle(s, 'Svazek 05'); k.stav = 'poskozena'; k.upravil = UID2; k.upraveno = cas(); };
  await d.getByRole('button', { name: 'Změnit', exact: true }).click();
  await expect(page.locator('main')).toContainText('nezměnila'); await expect(page.locator('main')).toContainText('Svazek 05');
  const sv = store.knihy.filter((k) => k.nazev.startsWith('Svazek')), jina = podle(store, 'Svazek 05');
  expect(sv.filter((k) => k.mistnost_id === loznice.id && k.zanr_id === null && k.prodejni_stav === 'na_prodej' && k.stav === 'dobra')).toHaveLength(19);
  expect(jina).toMatchObject({ stav: 'poskozena', prodejni_stav: 'nechat', upravil: UID2 });
  expect(sv.every((k, i) => k.misto_id === dum.id && k.regal === 'R' + i % 3 && k.poznamka === 'p' + i)).toBe(true);
  expect(podle(store, 'Cesta za solí').zanr_id).not.toBeNull();
  await page.locator('#presunout').click(); await page.locator('dialog').getByRole('button', { name: 'Změnit', exact: true }).click(); await expect(page.locator('#pc')).toBeVisible();
  expect(podle(store, 'Svazek 05')).toMatchObject({ stav: 'poskozena', prodejni_stav: 'na_prodej', mistnost_id: loznice.id });
});

test('souběžná změna při úpravě v řádku: nic nepřepíše a rozepsané údaje zůstanou', async ({ page }) => {
  const { store, rest } = await pripravena(page);
  await tl(page, 'Upravit Dům bez oken').click(); await page.locator('#f_autor').fill('Můj Zápis');
  rest.pred = (s) => { const k = podle(s, 'Dům bez oken'); k.prodejni_stav = 'prodano'; k.upravil = UID2; k.upraveno = cas(); };
  await tl(page, 'Uložit').click(); await expect(page.locator('#konflikt')).toContainText('Prodej'); await expect(page.locator('#konflikt')).toContainText('Prodáno');
  await expect(page.locator('#f_autor')).toHaveValue('Můj Zápis'); expect(podle(store, 'Dům bez oken')).toMatchObject({ autor: null, prodejni_stav: 'prodano' });
  await page.locator('#konflikt button').last().click(); await expect(page.locator('.uprava')).toHaveCount(0);
  expect(podle(store, 'Dům bez oken').prodejni_stav).toBe('prodano');
});

test('zaškrtávání se Shiftem a zrušení výběru', async ({ page }) => {
  await pripravena(page);
  const z = page.locator('#seznam input[type=checkbox]');
  await z.nth(1).click(); await z.nth(3).click({ modifiers: ['Shift'] }); await expect(page.locator('#vybrano')).toContainText('vybráno: 3'); await expect(page.locator('#seznam tr.vybrany')).toHaveCount(3);
  await tl(page, 'Upravit Dům bez oken').click(); await page.locator('#f_autor').fill('Rozepsaný'); await tl(page, 'Hromadně změnit').click(); // na rozepsanou úpravu se zeptá jednou
  await tl(page, 'Zahodit').click(); await expect(page.locator('#presunout')).toBeVisible(); await expect(page.locator('dialog')).toHaveCount(0); await page.goBack(); await expect(page.locator('#pc')).toBeVisible();
  await tl(page, 'Zrušit výběr').click(); await expect(page.locator('#vybrano')).toContainText('vybráno: 0'); await expect(tl(page, 'Hromadně změnit')).toBeDisabled();
});

test('přihlášení přežije F5 a adresa knihy otevře detail', async ({ page }) => {
  const { store } = await pripravena(page);
  await page.reload(); await expect(nazvy(page)).toHaveCount(5); await expect(page.locator('#f_email')).toHaveCount(0);
  await page.goto('/#/kniha/' + podle(store, 'Chmurné ráno').id); await expect(page.locator('#pc-detail')).toContainText('Adam Zlý'); await expect(vybrana(page)).toContainText('Chmurné ráno');
});

test('okno zúžené pod 1024 px přejde na telefonní rozložení a zpět, rozepsanou úpravu nezahodí', async ({ page }) => {
  const { store } = await pripravena(page), v = page.viewportSize();
  await page.setViewportSize({ width: 1023, height: 800 }); await expect(page.locator('#pc')).toHaveCount(0); await expect(page.locator('#filtr')).toBeVisible();
  await page.setViewportSize(v); await expect(page.locator('#pc')).toBeVisible();
  await tl(page, 'Upravit Dům bez oken').click(); await page.locator('#f_autor').fill('Rozepsaný');
  await page.setViewportSize({ width: 1023, height: 800 }); await expect(page.locator('#f_autor')).toHaveValue('Rozepsaný');
  await page.locator('#f_autor').press('Enter'); await expect(page.locator('#pc')).toHaveCount(0); await expect(page.locator('#filtr')).toBeVisible();
  expect(podle(store, 'Dům bez oken').autor).toBe('Rozepsaný');
});

test('1000 knih v tabulce: hledání, řazení, šipky a výběr jsou plynulé', async ({ page }) => {
  await pripravena(page, (s, m) => { for (let i = 0; i < 995; i++) s.knihy.push(kniha(m.dum.id, 'Svazek ' + String(i * 7919 % 995).padStart(3, '0'), { cislo: 20 + i, autor: 'Autor ' + i % 90, mistnost_id: m.obyvak.id, regal: 'Regál ' + i % 6, police: 'Police ' + i % 5 })); });
  await expect(nazvy(page)).toHaveCount(1000); await sirkaSedi(page);
  const ms = await page.evaluate(async () => {
    const zmer = async (f) => { const t = performance.now(); f(); document.body.offsetHeight; const cas = performance.now() - t; await new Promise((h) => requestAnimationFrame(() => setTimeout(h))); return Math.round(cas); };
    const hledat = document.querySelector('#hledat'), pis = (v) => () => { hledat.value = v; hledat.dispatchEvent(new Event('input', { bubbles: true })); };
    const sipka = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    return { hledani: await zmer(pis('svazek 1')), vse: await zmer(pis('')), razeni: await zmer(() => document.querySelector('[data-sloupec=autor]').click()), sipka: await zmer(sipka), zaskrtnuti: await zmer(() => document.querySelector('#seznam input').click()), vyberVse: await zmer(() => document.querySelector('#vse').click()) };
  });
  console.log(test.info().project.name, '1000 knih, ms:', JSON.stringify(ms));
  for (const [co, t] of Object.entries(ms)) expect(t, co).toBeLessThan(400);
  await expect(page.locator('#vybrano')).toContainText('vybráno: 1000');
});
