import { defineConfig, devices } from '@playwright/test';
// iPhone běží ve WebKitu (nejblíž Safari), ostatní v nainstalovaném Chromu. Skutečný iPhone to nenahradí.
// Testy se nesmí dostat ke skutečnému projektu, ani když požadavek mine náhradu: Chrome a Edge adresu Supabase nepřeloží, WebKit jde mimo localhost na neexistující proxy
const zakaz = { launchOptions: { args: ['--host-resolver-rules=MAP *.supabase.co ~NOTFOUND'] } };
const zakazWebkit = { proxy: { server: 'http://127.0.0.1:9', bypass: 'localhost' } };
const chrome = { browserName: 'chromium', channel: 'chrome', ...zakaz };
// Přihlášení na šířce nezávisí a některé testy čekají 30 s na výpadek: stačí jednou v každém jádru (iPhone 13 a pc1280)
const bezPrihlaseni = /prihlaseni\.spec/;
const pocitac = /(pocitac|fotky|rychlost)\.spec/; // rozložení od 1024 px; ostatní testy čekají telefonní, proto jdou nejvýš do 1023 px
const sirka = (w) => ({ name: 'w' + w, testIgnore: [bezPrihlaseni, pocitac], use: { ...chrome, viewport: { width: w, height: 800 } } });
const pc = (w, edge) => ({ name: (edge ? 'edge' : 'pc') + w, testMatch: w === 1280 ? /(pocitac|fotky|prihlaseni|zaloha)\.spec\.mjs/ : /(pocitac|fotky)\.spec\.mjs/, use: { browserName: 'chromium', channel: edge ? 'msedge' : 'chrome', ...zakaz, viewport: { width: w, height: 800 } } });
// Rychlost jen samostatně: npm run test:rychlost
const rychlost = (w, edge) => ({ ...pc(w, edge), name: 'rychlost-' + (edge ? 'edge' : 'chrome') + w, testMatch: /rychlost\.spec\.mjs/ });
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
    { name: 'iPhone 13', workers: 1, testIgnore: pocitac, use: { ...devices['iPhone 13'], ...zakazWebkit } },
    // Appka na ploše přes celý displej. Výřez nahoře WebKit v testu neumí, zkouší ho vyrez.spec.mjs v Chromu.
    { name: 'iPhone 14 Pro Max', workers: 1, testIgnore: [bezPrihlaseni, pocitac], use: { ...devices['iPhone 14 Pro Max'], ...zakazWebkit, viewport: { width: 430, height: 932 } } },
    { name: 'Pixel 7', testIgnore: [bezPrihlaseni, pocitac], use: { ...devices['Pixel 7'], channel: 'chrome', ...zakaz } },
    ...[320, 390, 768, 1023].map(sirka),
    ...[1024, 1279, 1280, 1920].flatMap((w) => [pc(w), pc(w, true), rychlost(w), rychlost(w, true)])
  ]
});
