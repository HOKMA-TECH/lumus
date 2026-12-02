import { defineConfig, devices } from 'playwright/test'

export default defineConfig({
  testDir: 'tests/visual',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  webServer: {
    command: 'node scripts/serve-visual.mjs',
    url: 'http://127.0.0.1:4173/apps/web/index.html',
    reuseExistingServer: true
  },
  use: { baseURL: 'http://127.0.0.1:4173' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:4173' } }]
})
