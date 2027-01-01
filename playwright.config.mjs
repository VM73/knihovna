import { defineConfig, devices } from '@playwright/test';
// iPhone běží ve WebKitu (nejblíž Safari), ostatní v nainstalovaném Chromu. Skutečný iPhone to nenahradí.
const chrome = { browserName: 'chromium', channel: 'chrome' };
const sirka = (w) => ({ name: 'w' + w, use: { ...chrome, viewport: { width: w, height: 800 } } });
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.mjs/,
  timeout: 30000,
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:8124', locale: 'cs-CZ' },
  webServer: { command: 'node tests/serve.mjs 8124', url: 'http://localhost:8124' },
  projects: [
    { name: 'iPhone 13', use: { ...devices['iPhone 13'] } },
    { name: 'Pixel 7', use: { ...devices['Pixel 7'], channel: 'chrome' } },
    ...[320, 390, 768, 1280].map(sirka)
  ]
});
