import { defineConfig, devices } from '@playwright/test'

const live = process.env.SYNTH_URL
/** Runs against the production build, or against a published site when SYNTH_URL is set. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 2,
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: live || 'http://127.0.0.1:4340/', viewport: { width: 1440, height: 900 }, trace: 'off', screenshot: 'only-on-failure' },
  webServer: live ? undefined : { command: 'pnpm preview', url: 'http://127.0.0.1:4340/', reuseExistingServer: true },
  projects: [
    { name: 'chromium', testIgnore: /touch/, use: { browserName: 'chromium' } },
    { name: 'firefox', testIgnore: /touch/, use: { browserName: 'firefox' } },
    { name: 'webkit', testIgnore: /touch/, use: { browserName: 'webkit' } },
    { name: 'phone-chromium', testMatch: /touch|sound/, use: { ...devices['Pixel 7'] } },
    { name: 'phone-webkit', testMatch: /touch|sound/, use: { ...devices['iPhone 14'] } },
  ],
})
