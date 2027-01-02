import { defineConfig, devices } from '@playwright/test';
// iPhone běží ve WebKitu (nejblíž Safari), ostatní v nainstalovaném Chromu. Skutečný iPhone to nenahradí.
const chrome = { browserName: 'chromium', channel: 'chrome' };
// Přihlášení na šířce nezávisí a některé testy čekají 30 s na výpadek: stačí jednou v každém jádru (iPhone 13 a w1280)
const bezPrihlaseni = /prihlaseni\.spec/;
const sirka = (w) => ({ name: 'w' + w, testIgnore: w === 1280 ? undefined : bezPrihlaseni, use: { ...chrome, viewport: { width: w, height: 800 } } });
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.mjs/,
  timeout: 30000,
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:8124', locale: 'cs-CZ' },
  webServer: { command: 'node tests/serve.mjs 8124', url: 'http://localhost:8124', reuseExistingServer: true },
  projects: [
    // Víc WebKitů najednou se na Windows navzájem zasekává při stahování souborů (1 prohlížeč 59 z 59, dva a víc skoro nic)
    { name: 'iPhone 13', workers: 1, use: { ...devices['iPhone 13'] } },
    // Appka na ploše přes celý displej. Výřez nahoře WebKit v testu neumí, zkouší ho vyrez.spec.mjs v Chromu.
    { name: 'iPhone 14 Pro Max', workers: 1, testIgnore: bezPrihlaseni, use: { ...devices['iPhone 14 Pro Max'], viewport: { width: 430, height: 932 } } },
    { name: 'Pixel 7', testIgnore: bezPrihlaseni, use: { ...devices['Pixel 7'], channel: 'chrome' } },
    ...[320, 390, 768, 1280].map(sirka)
  ]
});
