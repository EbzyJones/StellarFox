import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: 0,
  snapshotPathTemplate: '{testDir}/__snapshots__/{testFilePath}/{arg}{ext}',
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      maxDiffPixelRatio: 0.01,
    },
  },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000',
    trace: 'on-first-retry',
    // Accessibility testing settings
    reducedMotion: 'reduce', // For testing motion preferences
  },
  webServer: undefined, // Set to your dev server if needed
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'a11y-audit',
      use: {
        ...devices['Desktop Chrome'],
        // Accessibility-specific settings
        colorScheme: 'light',
      },
      testMatch: ['**/*a11y*.spec.ts'],
    },
  ],
});
