import { defineConfig } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: baseURL ?? 'http://localhost:3105', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  workers: 1,
  ...(baseURL === undefined && {
    webServer: {
      command: 'npm run build && npm run start',
      url: 'http://localhost:3105',
      reuseExistingServer: false,
      timeout: 240_000,
    },
  }),
});
