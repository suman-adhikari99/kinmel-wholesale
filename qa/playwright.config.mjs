import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const channel = process.env.CHROME_CHANNEL || (existsSync(chrome) ? 'chrome' : undefined);

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4180',
    channel,
    viewport: { width: 1440, height: 960 },
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'npm run build && APP_DIST=dist DB_PATH=:memory: PORT=4180 node server/index.mjs',
    cwd,
    env: { KINMEL_WHATSAPP_NUMBER: '+61491570006' },
    url: 'http://127.0.0.1:4180/api/health',
    timeout: 45_000,
    reuseExistingServer: false
  }
});
