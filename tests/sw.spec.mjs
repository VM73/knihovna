// Service worker: appka se otevře bez připojení a cizí cache na stejné adrese zůstanou
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
test.skip(({ browserName }) => browserName !== 'chromium', 'režim offline se service workerem umí v testu jen Chromium');
const CACHE = 'knihovna-v' + readFileSync(new URL('../api.js', import.meta.url), 'utf8').match(/VERZE = (\d+)/)[1]; // verze appky a cache se zvyšují spolu
test('maže jen vlastní cache a bez připojení ukáže přihlášení', async ({ page, context }) => {
  await page.goto('/manifest.webmanifest');
  await page.goto('/pokus.html'); // stránka, která service worker neregistruje
  await page.evaluate(() => Promise.all(['mtb-v9', 'knihovna-v1'].map((n) => caches.open(n))));
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['mtb-v9', CACHE]);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // čtečka kódů se nestahuje při startu, ale po prvním použití funguje i bez připojení
  const vCache = () => page.evaluate(async (c) => (await (await caches.open(c)).keys()).filter((r) => r.url.endsWith('.wasm')).length, CACHE);
  expect(await vCache()).toBe(0);
  const velikost = () => page.evaluate(async () => (await (await fetch('vendor/zxing_reader.wasm')).arrayBuffer()).byteLength);
  const puvodni = await velikost();
  await expect.poll(vCache).toBe(1);
  await context.setOffline(true);
  expect(await velikost()).toBe(puvodni);
  await page.reload();
  await expect(page.locator('#f_email')).toBeVisible();
  expect(await page.evaluate(() => document.fonts.load("600 20px 'EB Garamond'").then((f) => f.length))).toBeGreaterThan(0);
});
test('verze v sw.js a api.js sedí a všechny soubory existují', async ({ request }) => {
  const sw = await (await request.get('/sw.js')).text(), api = await (await request.get('/api.js')).text();
  expect(sw.match(/knihovna-v(\d+)/)[1]).toBe(api.match(/VERZE = (\d+)/)[1]);
  const soubory = [...sw.match(/SHELL = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const html = await (await request.get('/')).text();
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) expect(soubory).toContain(m[1]);
  for (const f of soubory) expect((await request.get('/' + f.replace('./', ''))).ok(), f).toBe(true);
});
