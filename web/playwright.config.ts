import { defineConfig, devices } from '@playwright/test'

/**
 * The real build in a real browser, with its security headers. No account, no AI and no network are needed.
 * `BROWSER_CHANNEL=chrome` uses the Chrome on this computer, with an empty profile, instead of a downloaded browser.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['line']] : 'line',
  use: { baseURL: 'http://localhost:3100', trace: 'off', ...devices['Desktop Chrome'], channel: process.env.BROWSER_CHANNEL },
  webServer: {
    command: 'npx next start -p 3100',
    url: 'http://localhost:3100',
    reuseExistingServer: !process.env.CI,
  },
})
