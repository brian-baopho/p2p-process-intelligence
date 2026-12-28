import { defineConfig, devices } from '@playwright/test'

const PORT = 4173

// The browser tests run against the built app and its real server; see e2e/server.ts.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: '75%',
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  // Without motion every picture stands still, so that a test sees the same as the next one.
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', contextOptions: { reducedMotion: 'reduce' } },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /screens\.spec/ },
    // The same tests in the engines of Firefox and Safari. They run on GitHub; locally they need
    // `npx playwright install firefox webkit` once.
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1360, height: 900 } } },
    { name: 'safari', use: { ...devices['Desktop Safari'], viewport: { width: 1360, height: 900 } } },
    { name: 'iphone', use: { ...devices['iPhone 15'] }, testMatch: /screens\.spec/ },
  ],
  webServer: { command: 'node e2e/server.ts', env: { PORT: String(PORT) }, url: `http://localhost:${PORT}/health`, reuseExistingServer: !process.env.CI },
})
