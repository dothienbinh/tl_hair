import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: /(?:sidebar-stability|quote-render|lead-detail-hooks|message-template-preview)\.spec\.ts/,
  use: {
    baseURL: 'http://localhost:3001',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {},
  },
});
