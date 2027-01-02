// Rychlost tabulky s 1000 knihami. Běží samostatně a po jednom (npm run test:rychlost), při souběhu testů měří vytížení počítače, ne appku.
import { test, expect } from '@playwright/test';
import { mockSupabase, prihlas, misto, mistnost, kniha } from './supabase-mock.mjs';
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
    k(1, 'Čáp a žába', 'Jana Žitná', { mistnost_id: obyvak.id, regal: 'Regál 1', police: 'Police 1', zanr_id: s.zanry[0].id, isbn: '9788000000015', poznamka: 'Dárek' }),
    k(2, 'Cesta za solí', 'Petr Ukázka', { mistnost_id: obyvak.id, regal: 'Regál 1', police: 'Police 2', zanr_id: s.zanry[1].id, prodejni_stav: 'na_prodej', cena_kc: 90 }),
    k(3, 'Chmurné ráno', 'Eva Áronová, Adam Zlý', { mistnost_id: loznice.id, regal: 'Skříň', stav: 'dobra' }),
    k(4, 'Dům bez oken', null, {}),
    k(12, 'Hvězdný prach', 'Karel Čáp', { misto_id: chata.id, mistnost_id: puda.id, regal: 'regál 1', prodejni_stav: 'nabidnuto' }));
  if (uprav) uprav(s, { dum, chata, obyvak, loznice, puda });
  await page.goto('/'); await prihlas(page); await expect(page.locator('#pc')).toBeVisible();
  return { ...mock, dum, chata, obyvak, loznice, puda };
}
async function sirkaSedi(page) {
  expect(await page.evaluate(() => ({ preteka: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    male: [...document.querySelectorAll('button, main a, input, select, summary')].filter((e) => e.getClientRects().length && !e.closest('.hrbety')).filter((e) => { const b = (e.type === 'checkbox' ? e.closest('label') : e).getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5; }).map((e) => e.outerHTML.slice(0, 90)) }))).toEqual({ preteka: 0, male: [] });
}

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
