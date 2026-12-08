import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  timeout: 180_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  outputDir: 'qa-artifacts/test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: process.env.PLAYWRIGHT_HTML_OUTPUT || 'qa-artifacts/playwright-report', open: 'never' }],
    ['json', { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT || 'qa-artifacts/playwright-results.json' }],
  ],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'e2e',
      testDir: './tests/e2e',
      testMatch: '**/*.spec.ts',
      outputDir: 'qa-artifacts/test-results-e2e',
    },
    {
      name: 'a11y',
      testDir: './tests/a11y',
      testMatch: '**/*.a11y.spec.ts',
      outputDir: 'qa-artifacts/test-results-a11y',
    },
    {
      name: 'mobile-e2e',
      testDir: './tests/e2e',
      testMatch: '**/*.spec.ts',
      outputDir: 'qa-artifacts/test-results-mobile-e2e',
      use: {
        ...devices['Pixel 7'],
      },
    },
  ],
});
