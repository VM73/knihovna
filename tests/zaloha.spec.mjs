// Poslední záloha a připomínka na obrazovce Knihy. Běží v telefonu i na počítači, všechny knihy jsou vymyšlené.
import { test, expect } from '@playwright/test';
import { mockSupabase, prihlas, misto, kniha } from './supabase-mock.mjs';
test.use({ serviceWorkers: 'block' });
const tl = (page, name) => page.getByRole('button', { name, exact: true });
const DEN = 86400000;
let chyby;
test.beforeEach(({ page }) => { chyby = []; page.on('pageerror', (e) => chyby.push(e.message)); });
test.afterEach(() => expect(chyby).toEqual([]));

async function pripravena(page, sdileni = 'ok') {
  await page.addInitScript((v) => { // nabídka sdílení se nahrazuje, skutečnou ověří jen telefon
    window.sdileno = 0; window.vysledekSdileni = v;
    navigator.canShare = () => true;
    navigator.share = async () => { window.sdileno++; if (window.vysledekSdileni === 'ceka') await new Promise((h) => { window.predej = h; }); if (window.vysledekSdileni === 'zavreno') throw new DOMException('x', 'AbortError'); };
  }, sdileni);
  const mock = await mockSupabase(page), dum = misto('Dům');
  mock.store.mista.push(dum); mock.store.knihy.push(kniha(dum.id, 'Vymyšlená', { cislo: 1 }), kniha(dum.id, 'Druhá smyšlená', { cislo: 2 }));
  await page.goto('/'); await prihlas(page); await expect(page.locator('#hledat')).toBeVisible();
  return { ...mock, dum, dotyk: await page.evaluate(() => matchMedia('(pointer: coarse)').matches) };
}
const jdi = (page, h) => page.evaluate((x) => { location.hash = x; }, h);
const ulozeno = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('knihovna-posledni-zaloha')));
const posun = (page, zmena) => page.evaluate((z) => { const k = 'knihovna-posledni-zaloha', x = JSON.parse(localStorage.getItem(k)); for (const p in z) x[p] = Date.now() + z[p]; localStorage.setItem(k, JSON.stringify(x)); }, zmena);
async function uloz(page, dotyk) {
  await expect(tl(page, 'Uložit soubor')).toBeVisible();
  if (dotyk) return tl(page, 'Uložit soubor').click();
  await Promise.all([page.waitForEvent('download'), tl(page, 'Uložit soubor').click()]);
}
async function znovu(page) { await page.goto('/#/'); await page.reload(); await expect(page.locator('#hledat')).toBeVisible(); }
const sirkaSedi = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

test('datum poslední zálohy se zapíše až po předání, ne při přípravě ani po zavření nabídky', async ({ page }) => {
  const { dotyk } = await pripravena(page, 'zavreno'), posledni = page.locator('#posledni-zaloha');
  await jdi(page, '#/nastaveni'); await expect(posledni).toHaveText('Z tohoto zařízení se ještě nezálohovalo.');
  await tl(page, 'Stáhnout zálohu').click(); await expect(tl(page, 'Uložit soubor')).toBeVisible(); expect(await ulozeno(page)).toBeNull();
  if (dotyk) {
    await tl(page, 'Uložit soubor').click(); await expect.poll(() => page.evaluate(() => window.sdileno)).toBe(1);
    await expect(posledni).toHaveText('Z tohoto zařízení se ještě nezálohovalo.'); expect(await ulozeno(page)).toBeNull();
    await page.evaluate(() => { window.vysledekSdileni = 'ceka'; }); // otevřená nabídka ještě není předání
    await tl(page, 'Uložit soubor').click(); await expect.poll(() => page.evaluate(() => typeof window.predej)).toBe('function'); expect(await ulozeno(page)).toBeNull();
    await page.evaluate(() => window.predej());
  } else await uloz(page, false);
  const dnes = await page.evaluate(() => new Date().toLocaleDateString('cs-CZ'));
  await expect(posledni).toHaveText('Poslední záloha z tohoto zařízení: ' + dnes + ', 2 knihy.');
  expect(JSON.stringify(await ulozeno(page))).not.toMatch(/Vymyšlená|Dům/);
  await page.reload(); await expect(posledni).toContainText(', 2 knihy.'); await sirkaSedi(page);
});

test('připomínka: jen po 30 dnech a po změně soupisu, odložení o týden, nová záloha ji zruší', async ({ page }) => {
  const { store, dum, dotyk } = await pripravena(page), pripominka = page.locator('#pripominka');
  const zmen = () => store.knihy.push(kniha(dum.id, 'Přidaná', { cislo: store.knihy.length + 1 }));
  await expect(pripominka).toHaveCount(0); zmen(); await znovu(page); await expect(pripominka).toHaveCount(0); // ještě se tu nezálohovalo
  await jdi(page, '#/nastaveni'); await tl(page, 'Stáhnout zálohu').click(); await uloz(page, dotyk); await expect(page.locator('#posledni-zaloha')).toContainText('3 knihy');
  await posun(page, { cas: -90 * DEN }); await znovu(page); await expect(pripominka).toHaveCount(0); // starší, ale beze změny
  zmen(); await posun(page, { cas: -30 * DEN + 60000 }); await znovu(page); await expect(pripominka).toHaveCount(0);
  await posun(page, { cas: -30 * DEN }); await znovu(page); await expect(pripominka).toContainText('soupis se od té doby změnil'); await sirkaSedi(page);
  for (const jmeno of ['Zálohovat', 'Připomenout za týden']) expect((await tl(page, jmeno).boundingBox()).height).toBeGreaterThan(43);
  await tl(page, 'Připomenout za týden').click(); await expect(pripominka).toHaveCount(0); await znovu(page); await expect(pripominka).toHaveCount(0);
  const z = await ulozeno(page); expect(Math.abs(z.odlozeno - Date.now() - 7 * DEN)).toBeLessThan(60000); expect(z.knih).toBe(3);
  await posun(page, { odlozeno: -1 }); await znovu(page); await expect(pripominka).toBeVisible();
  await tl(page, 'Zálohovat').click(); await expect(page.locator('#zaloha-stav')).toContainText('4 knihy'); await uloz(page, dotyk); await expect(page.locator('#posledni-zaloha')).toContainText('4 knihy');
  await posun(page, { cas: -60 * DEN }); await znovu(page); await expect(pripominka).toHaveCount(0);
});

test('ukázka datum zálohy skutečné appky nepřepíše', async ({ page }) => {
  await mockSupabase(page);
  await page.addInitScript(() => { navigator.canShare = () => true; navigator.share = async () => {}; if (!localStorage.getItem('knihovna-posledni-zaloha')) localStorage.setItem('knihovna-posledni-zaloha', '{"cas":1,"knih":7,"otisk":"x"}'); });
  await page.goto('/?demo=1#/nastaveni'); await expect(page.locator('#posledni-zaloha')).toHaveText('Z tohoto zařízení se ještě nezálohovalo.');
  await tl(page, 'Stáhnout zálohu').click(); await uloz(page, await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
  await expect(page.locator('#posledni-zaloha')).toContainText('Poslední záloha'); expect((await ulozeno(page)).knih).toBe(7);
});
