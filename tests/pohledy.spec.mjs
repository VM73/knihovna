// Verze 7: pohled Police, náhradní obálky, filtr s psaním a správa žánrů. Všechny knihy jsou vymyšlené.
import { test, expect } from '@playwright/test';
import { mockSupabase, prihlas, misto, mistnost, kniha, cas, UID2 } from './supabase-mock.mjs';
test.use({ serviceWorkers: 'block' });
const tl = (page, name) => page.getByRole('button', { name, exact: true });
const DLOUHY = 'O hodináři, který zastavil čas a pak ho zase zapomněl natáhnout, než přišla zima';
let chyby;
test.beforeEach(({ page }) => { chyby = []; page.on('pageerror', (e) => chyby.push(e.message)); });
test.afterEach(() => expect(chyby).toEqual([]));

async function pripravena(page, uprav) {
  const mock = await mockSupabase(page), s = mock.store, dum = misto('Dům'), chata = misto('Chalupa', { poradi: 2 });
  const obyvak = mistnost(dum.id, 'Obývací pokoj'), loznice = mistnost(dum.id, 'Ložnice', { poradi: 2 }), z = s.zanry;
  s.mista.push(dum, chata); s.mistnosti.push(obyvak, loznice);
  const k = (n, nazev, autor, x) => kniha(dum.id, nazev, { cislo: n, autor, ...x }), p1 = { mistnost_id: obyvak.id, regal: 'Regál 1', police: 'Police 1' };
  s.knihy.push(
    k(1, 'Zahrada za mlhou', 'Jana Vzorová', { ...p1, zanr_id: z[0].id, isbn: '9788000000015', nakladatel: 'Vzor', jazyk: 'čeština' }),
    k(2, DLOUHY, 'Eva Smyšlená, Petr Ukázka', { ...p1, regal: 'regál 1', zanr_id: z[0].id, nakladatel: 'Smyšlená edice', jazyk: 'angličtina' }),
    k(3, 'Čaj', null, { ...p1, zanr_id: z[1].id }),
    k(4, 'Poslední maják', 'Petr Ukázka', { mistnost_id: loznice.id, regal: 'Skříň', police: 'Police 2', nakladatel: 'Vzor' }),
    k(5, 'Bez police', null, { mistnost_id: loznice.id, regal: 'Skříň' }),
    k(6, 'Atlas', 'Karel Příklad', { misto_id: chata.id }));
  if (uprav) uprav(s, { dum, chata, obyvak, loznice });
  await page.goto('/'); await prihlas(page); await expect(page.locator('#hledat')).toBeVisible();
  return { ...mock, dum, chata, obyvak, loznice };
}
async function sirkaSedi(page) {
  expect(await page.evaluate(() => ({ preteka: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    male: [...document.querySelectorAll('button, main a, .zahlavi a, input, select')].filter((e) => e.getClientRects().length).filter((e) => { const b = (e.type === 'checkbox' ? e.closest('label') : e).getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5; }).map((e) => e.outerHTML.slice(0, 90)) }))).toEqual({ preteka: 0, male: [] });
}
const hrbety = (page) => page.locator('.hrbet').evaluateAll((v) => v.map((e) => e.textContent));

test('Police: skupiny, povytažení, detail a zpět, volba zůstane po obnovení', async ({ page }) => {
  await pripravena(page);
  await tl(page, 'Police').click(); await sirkaSedi(page);
  await expect(page.locator('#police h2')).toHaveText(['Dům, Obývací pokoj', 'Dům, Ložnice', 'Bez regálu nebo police']);
  await expect(page.locator('#police h3')).toHaveText(['Regál 1, Police 1', 'Skříň, Police 2']); // „regál 1“ je tatáž police
  await expect.poll(() => hrbety(page)).toEqual(['Čaj', DLOUHY, 'Zahrada za mlhou', 'Poslední maják', 'Atlas', 'Bez police']);
  await expect(page.locator('#poradi')).toBeVisible(); await expect(page.locator('#razeni')).toBeHidden(); await expect(page.locator('#vytazena')).toBeHidden();
  const maly = page.getByRole('button', { name: 'Poslední maják, Petr Ukázka' });
  const nahore = () => maly.locator('.vazba').evaluate((e) => e.getBoundingClientRect().top - e.parentNode.getBoundingClientRect().top), pred = await nahore();
  await maly.click(); await expect(maly).toHaveAttribute('aria-pressed', 'true'); expect(await nahore()).toBeLessThan(pred - 5);
  await expect(page.locator('#vytazena .nazev')).toHaveText('Poslední maják'); await expect(page.locator('#vytazena')).toContainText('Dům, Ložnice, Skříň, Police 2'); await sirkaSedi(page);
  const zakryta = await page.evaluate(() => document.querySelector('.hrbet[aria-pressed=true]').getBoundingClientRect().bottom - document.querySelector('#vytazena').getBoundingClientRect().top);
  expect(zakryta).toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: 'Otevřít' }).click(); await expect(page.locator('#nazev')).toHaveText('Poslední maják');
  await page.getByRole('link', { name: 'Zpět' }).click(); await expect(maly).toHaveAttribute('aria-pressed', 'true'); await expect(maly).toBeInViewport();
  await page.getByRole('button', { name: 'Čaj', exact: true }).click(); await expect(page.locator('.hrbet[aria-pressed=true]')).toHaveCount(1); await expect(page.locator('#vytazena p')).toHaveText(['Čaj', 'Dům, Obývací pokoj, Regál 1, Police 1']);
  await page.getByRole('button', { name: 'Čaj', exact: true }).click(); await expect(page.locator('#vytazena')).toBeHidden();
  await page.reload(); await expect(page.locator('.hrbet')).toHaveCount(6);
});

test('hledání a výběr ukážou seznam, filtr platí pro oba pohledy', async ({ page }) => {
  await pripravena(page); await tl(page, 'Police').click();
  await page.locator('#hledat').fill('caj'); await expect(page.locator('#seznam .nazev')).toHaveText(['Čaj']); await expect(page.locator('.hrbet')).toHaveCount(0); await expect(tl(page, 'Police')).toBeDisabled();
  await page.locator('#hledat').fill(''); await expect(page.locator('.hrbet')).toHaveCount(6);
  await tl(page, 'Vybrat').click(); await expect(page.locator('#seznam input')).toHaveCount(6); await expect(tl(page, 'Seznam')).toHaveAttribute('aria-pressed', 'true'); await sirkaSedi(page);
  await tl(page, 'Hotovo').click(); await expect(page.locator('.hrbet')).toHaveCount(6);
  await page.locator('#filtr').click(); await tl(page, 'Bez ISBN').click(); await page.locator('#g_misto').selectOption({ label: 'Dům' }); await page.locator('#zobrazit').click();
  await expect.poll(() => hrbety(page)).toEqual(['Čaj', DLOUHY, 'Poslední maják', 'Bez police']);
  await tl(page, 'Seznam').click(); await expect(page.locator('#seznam .nazev')).toHaveText(['Bez police', 'Čaj', DLOUHY, 'Poslední maják']);
});

test('hřbet a obálka: barva podle názvu, dlouhý název se zmenší a zkrátí uvnitř hřbetu', async ({ page }) => {
  await pripravena(page); const barva = (l) => l.evaluate((e) => getComputedStyle(e).backgroundColor);
  await expect(page.locator('#seznam .obalka')).toHaveCount(6);
  const vSeznamu = await barva(page.locator('.kniha', { hasText: 'Zahrada' }).locator('.obalka'));
  await tl(page, 'Police').click(); await page.evaluate(() => document.fonts.ready);
  expect(await barva(page.locator('.hrbet', { hasText: 'Zahrada' }).locator('.vazba'))).toBe(vSeznamu);
  const m = await page.locator('.hrbet').evaluateAll((v) => v.map((e) => { const o = e.querySelector('.vazba').getBoundingClientRect(), t = e.querySelector('.vazba > span'), r = t.getBoundingClientRect(); return { nazev: e.textContent, sirka: e.getBoundingClientRect().width, pismo: parseFloat(getComputedStyle(t).fontSize), uvnitr: r.top >= o.top + 13 && r.bottom <= o.bottom - 13 && r.left >= o.left && r.right <= o.right, zkraceny: t.scrollHeight > t.clientHeight + 1 }; }));
  for (const x of m) { expect(x.sirka).toBeGreaterThanOrEqual(44); expect(x.uvnitr, x.nazev).toBe(true); }
  expect(m.find((x) => x.nazev === 'Čaj')).toMatchObject({ pismo: 17, zkraceny: false }); expect(m.find((x) => x.nazev === DLOUHY)).toMatchObject({ pismo: 13, zkraceny: true });
  await page.locator('.hrbet', { hasText: 'Zahrada' }).click(); await page.getByRole('link', { name: 'Otevřít' }).click();
  await expect(page.locator('.obalka.velka')).toHaveText('Z'); expect(await barva(page.locator('.obalka.velka'))).toBe(vSeznamu); await sirkaSedi(page);
});

test('filtr: autor a nakladatel s psaním, jazyk; nedopsaná hodnota se nepoužije potichu', async ({ page }) => {
  await pripravena(page); await page.locator('#filtr').click(); const z = page.locator('#zobrazit'), autor = page.locator('#g_autor');
  await autor.fill('uka'); await expect(page.locator('#n_autor button')).toHaveText(['Petr Ukázka']); await sirkaSedi(page);
  await z.click(); await expect(page.locator('#e_autor')).toHaveText('Vyber autora z nabídky, nebo pole vymaž.'); await expect(autor).toBeFocused();
  await page.locator('#g_jazyk').selectOption('angličtina'); await expect(autor).toHaveValue('uka'); await expect(z).toHaveText('Zobrazit 1 knihu'); // překreslení nezahodí rozepsané
  await tl(page, 'Petr Ukázka').click(); await expect(autor).toHaveValue('Petr Ukázka'); await page.locator('#g_jazyk').selectOption(''); await expect(z).toHaveText('Zobrazit 2 knihy');
  await page.locator('#g_nakladatel').fill('xyz'); await expect(page.locator('#n_nakladatel')).toHaveText('Takový nakladatel v soupisu není.');
  await page.locator('#g_nakladatel').pressSequentially(''); await page.locator('#g_nakladatel').fill('VZOR'); await expect(z).toHaveText('Zobrazit 1 knihu'); await z.click();
  await expect(page.locator('#seznam .nazev')).toHaveText(['Poslední maják']); await expect(page.locator('#filtry button')).toHaveText(['Petr Ukázka ×', 'Vzor ×', 'Zrušit vše']);
  await tl(page, 'Zrušit filtr Vzor').click(); await expect(page.locator('#seznam .nazev')).toHaveCount(2);
  await page.locator('#filtr').click(); await expect(autor).toHaveValue('Petr Ukázka'); await tl(page, 'Vymazat').click(); await expect(autor).toHaveValue(''); await expect(z).toHaveText('Zobrazit 6 knih');
});

const zanry = (page) => page.locator('#zanry .jmeno').evaluateAll((v) => v.map((e) => e.firstChild.data));
const poradi = (store) => store.zanry.slice().sort((a, b) => a.poradi - b.poradi).map((z) => z.nazev);
async function kZanrum(page, uprav) {
  const m = await pripravena(page, uprav); await page.getByRole('link', { name: 'Nastavení' }).click(); await page.getByRole('link', { name: 'Upravit žánry' }).click(); await expect(page.locator('#zanry')).toBeVisible(); return m;
}
test('žánry: přidat, přejmenovat, změnit pořadí; stejný název odmítne', async ({ page }) => {
  const { store } = await kZanrum(page); await sirkaSedi(page);
  await tl(page, 'Přidat žánr').click(); await page.locator('#d_nazev').fill('román'); await tl(page, 'Uložit').click(); await expect(page.locator('dialog .err')).toHaveText('Tenhle název už tu je.');
  await page.locator('#d_nazev').fill('Poezie'); await tl(page, 'Uložit').click(); await expect.poll(() => zanry(page)).toEqual(['Román', 'Detektivka', 'Ostatní', 'Poezie']);
  await tl(page, 'Upravit Poezie').click(); await page.locator('#d_nazev').fill('Básně'); await sirkaSedi(page); await tl(page, 'Uložit').click(); await expect.poll(() => zanry(page)).toEqual(['Román', 'Detektivka', 'Ostatní', 'Básně']);
  await expect(tl(page, 'Posunout Román nahoru')).toBeDisabled(); await expect(tl(page, 'Posunout Básně dolů')).toBeDisabled();
  await tl(page, 'Posunout Básně nahoru').click(); await expect.poll(() => zanry(page)).toEqual(['Román', 'Detektivka', 'Básně', 'Ostatní']); await expect(tl(page, 'Posunout Básně nahoru')).toBeFocused();
  expect(poradi(store)).toEqual(['Román', 'Detektivka', 'Básně', 'Ostatní']);
});
test('žánry: smazání ukáže počet knih, vyprázdní jim žánr a kniha jde hned uložit', async ({ page }) => {
  const { store } = await kZanrum(page);
  store.knihy[3].zanr_id = store.zanry[0].id; // jiné zařízení mezitím přidalo třetí knihu
  await tl(page, 'Upravit Román').click(); await tl(page, 'Smazat žánr').click();
  await expect(page.locator('dialog h2')).toHaveText('Smazat žánr Román?'); await expect(page.locator('dialog p')).toContainText('vyprázdní u 3 knih'); await sirkaSedi(page);
  await tl(page, 'Zrušit').click(); expect(store.zanry).toHaveLength(3);
  await tl(page, 'Upravit Román').click(); await tl(page, 'Smazat žánr').click(); await expect(page.locator('dialog p')).toContainText('u 3 knih');
  store.knihy[4].zanr_id = store.zanry[0].id; // a ještě jednu, zatímco se appka ptá
  await tl(page, 'Smazat').click(); await expect(page.locator('dialog p')).toContainText('Počet knih se mezitím změnil. Žánr se vyprázdní u 4 knih'); expect(store.zanry).toHaveLength(3);
  await tl(page, 'Smazat').click(); await expect.poll(() => zanry(page)).toEqual(['Detektivka', 'Ostatní']);
  expect(store.knihy.map((k) => k.zanr_id).filter(Boolean)).toHaveLength(1); expect(store.knihy).toHaveLength(6);
  await page.evaluate((id) => { location.hash = '#/kniha/' + id + '/uprava'; }, store.knihy[0].id); await page.locator('#f_nazev').fill('Zahrada za plotem'); await tl(page, 'Uložit').click();
  await expect.poll(() => store.knihy[0].nazev).toBe('Zahrada za plotem'); // žádný falešný souběh
});
test('žánry: změna z jiného zařízení se nepřepíše', async ({ page }) => {
  const { store, rest } = await kZanrum(page), z = (n) => store.zanry.find((x) => x.nazev === n), chyba = page.locator('#chyba');
  await tl(page, 'Upravit Ostatní').click(); z('Ostatní').nazev = 'Různé'; await page.locator('#d_nazev').fill('Zbytek'); await tl(page, 'Uložit').click();
  await expect(chyba).toContainText('mezitím změnil nebo smazal někdo jiný'); await expect.poll(() => zanry(page)).toEqual(['Román', 'Detektivka', 'Různé']);
  z('Román').poradi = 9; await tl(page, 'Posunout Různé nahoru').click(); await expect(chyba).toContainText('Žánry mezitím změnil'); await expect.poll(() => zanry(page)).toEqual(['Detektivka', 'Různé', 'Román']);
  rest.pred = () => { z('Detektivka').poradi = 5; }; await tl(page, 'Posunout Různé nahoru').click(); await expect(chyba).toContainText('Žánry mezitím změnil'); // až mezi kontrolou a zápisem
  await tl(page, 'Upravit Detektivka').click(); z('Detektivka').nazev = 'Krimi'; await tl(page, 'Smazat žánr').click(); await expect(chyba).toContainText('přejmenoval na Krimi'); expect(store.zanry).toHaveLength(3);
  await tl(page, 'Upravit Krimi').click(); await tl(page, 'Smazat žánr').click(); await expect(page.locator('dialog h2')).toHaveText('Smazat žánr Krimi?');
  rest.pred = (s) => { s.zanry.find((x) => x.nazev === 'Krimi').nazev = 'Thriller'; }; await tl(page, 'Smazat').click();
  await expect(chyba).toContainText('mezitím změnil nebo smazal'); await expect.poll(() => zanry(page)).toContain('Thriller');
});

test('nadpis Knihovna je vždy na jednom řádku, i s dlouhým názvem místa', async ({ page }) => {
  await pripravena(page, (s, x) => { x.dum.nazev = 'Dům s opravdu velmi dlouhým názvem'; }); await page.evaluate(() => { nastavMisto(S.mista.find((m) => m.nazev.length > 20).id, null); render(); });
  const r = await page.locator('.zahlavi h1').evaluate((e) => ({ vyska: e.getBoundingClientRect().height, radek: parseFloat(getComputedStyle(e).lineHeight), preteka: e.scrollWidth - e.clientWidth }));
  expect(r.vyska).toBeLessThan(r.radek * 1.5); expect(r.preteka).toBeLessThanOrEqual(0); await sirkaSedi(page);
});

test('1000 knih: oba pohledy i psaní ve filtru se překreslí rychle', async ({ page }) => {
  await pripravena(page, (s, x) => { for (let i = 0; i < 994; i++) s.knihy.push(kniha(x.dum.id, 'Vymyšlená kniha ' + i + (i % 9 ? '' : ' s hodně dlouhým názvem, který se nevejde'), { cislo: 10 + i, autor: i % 7 ? 'Autor ' + i % 200 + ' Vzor' : null, nakladatel: 'Nakladatel ' + i % 60, mistnost_id: x.obyvak.id, regal: i % 5 ? 'Regál ' + i % 6 : null, police: i % 5 ? 'Police ' + i % 7 : null })); });
  const cas = (fn) => page.evaluate(async (f) => { await document.fonts.ready; const v = []; for (let i = 0; i < 5; i++) { const t = performance.now(); (0, eval)('(' + f + ')')(i); document.body.offsetHeight; v.push(performance.now() - t); } return Math.round(Math.max(...v)); }, fn.toString());
  const seznam = await cas(() => { pamet('pohled', 'seznam'); ukazSeznam(); }), police = await cas(() => { pamet('pohled', 'police'); ukazSeznam(); });
  await expect(page.locator('.hrbet')).toHaveCount(1000);
  const posun = await page.evaluate(async () => { let max = 0, pred = performance.now(); for (let i = 0; i < 40; i++) { scrollBy(0, 900); await new Promise(requestAnimationFrame); const t = performance.now(); max = Math.max(max, t - pred); pred = t; } return Math.round(max); });
  const klepnuti = await cas((i) => document.querySelectorAll('.hrbet')[i * 90 + 3].click());
  await page.evaluate(() => { location.hash = '#/filtr'; }); await expect(page.locator('#g_autor')).toBeVisible();
  const psani = await cas((i) => { const e = document.querySelector('#g_autor'); e.value = 'autor ' + i; e.dispatchEvent(new Event('input', { bubbles: true })); });
  console.log(test.info().project.name + ' ms: seznam ' + seznam + ', police ' + police + ', nejdelší snímek při posunu ' + posun + ', klepnutí ' + klepnuti + ', psaní ' + psani);
  for (const x of [seznam, police, klepnuti, psani]) expect(x).toBeLessThan(400);
});
