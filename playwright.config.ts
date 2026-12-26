import { defineConfig, devices } from '@playwright/test'

const productionURL = process.env.FULLSCALE_PRODUCTION_URL
const baseURL = productionURL ?? 'http://127.0.0.1:4173/fullscale-prototype/'

export default defineConfig({
  testDir: './browser',
  testMatch: '**/*.e2e.ts',
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: productionURL ? undefined : {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: 'chromium-iphone14',
      use: {
        ...devices['iPhone 14'],
        defaultBrowserType: 'chromium',
        launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
      },
    },
    { name: 'webkit-iphone14', use: { ...devices['iPhone 14'] } },
    {
      name: 'chromium-desktop',
      testMatch: '**/p2[123].e2e.ts',
      use: {
        ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 },
        launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
      },
    },
  ],
})
