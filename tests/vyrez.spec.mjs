// iPhone 14 Pro Max s appkou na ploše: 430 × 932, nahoře výřez 59 px a dole lišta 34 px. Okraje umí podvrhnout jen Chrome.
import { test, expect } from '@playwright/test';
test.use({ serviceWorkers: 'block', viewport: { width: 430, height: 932 } });
test.skip(() => test.info().project.name !== 'w390', 'stačí jednou, velikost si test nastavuje sám');
test('výřez nezakryje záhlaví ani spodní lišty', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, topMax: 59, bottom: 34, bottomMax: 34 } });
  const meze = async (co, sel) => { const b = await page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }); expect(b.top, co).toBeGreaterThanOrEqual(59); expect(b.bottom, co).toBeLessThanOrEqual(932 - 34); };
  await page.goto('/?demo=1'); await expect(page.locator('#seznam')).toBeVisible();
  for (const s of ['.zahlavi h1', '.misto', '.prepinac', '#hledat', '#filtr']) await meze(s, s);
  await page.getByRole('button', { name: 'Vybrat', exact: true }).click(); await page.getByRole('button', { name: /Vybrat všechny/ }).click();
  await meze('Přesunout v liště', '[data-akce=presunVybrane]'); await page.locator('[data-akce=presunVybrane]').click();
  await meze('zpět u přesunu', '.zpet'); await page.locator('#f_police').fill('Police 9'); await page.getByRole('button', { name: 'Přesunout 5 knih' }).click();
  await meze('dialog', 'dialog'); await page.locator('dialog').getByRole('button', { name: 'Zrušit' }).click();
  await page.goto('/?demo=1#/'); await page.getByRole('button', { name: 'Hotovo' }).click().catch(() => {});
  await page.getByRole('button', { name: 'Police', exact: true }).click(); await page.locator('.hrbet').first().click(); await meze('Otevřít u povytažené knihy', '#vytazena .tl');
  await page.goto('/?demo=1#/nastaveni/zanry'); await meze('zpět u žánrů', '.zpet');
  await page.goto('/?demo=1#/filtr'); await meze('zpět u filtru', '.zpet'); await meze('Zobrazit', '#zobrazit');
  await page.goto('/?demo=1#/pridat'); await meze('Vyfotit polici', '.foto');
});
