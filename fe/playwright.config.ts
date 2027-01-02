import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /(?:sidebar-stability|quote-render|lead-detail-hooks|message-template-preview|mobile-acceptance|mobile-v3|mobile-v4|mobile-v5|hotfix-regressions|desktop-baseline)\.spec\.ts/,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3101',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
});
