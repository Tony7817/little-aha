import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const live = process.env.npm_lifecycle_event === 'test:live' || process.env.E2E_LIVE === '1'
const port = live ? 8893 : 8891
const baseURL = 'http://127.0.0.1:' + port
const chrome =
  process.env.PLAYWRIGHT_CHANNEL ||
  (existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') ? 'chrome' : undefined)
export default defineConfig({
  testDir: 'tests',
  testMatch: live ? '**/*.live.ts' : '**/*.spec.ts',
  workers: live ? 1 : 2,
  fullyParallel: !live,
  timeout: live ? 160000 : 35000,
  expect: { timeout: live ? 45000 : 6000 },
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1280, height: 800 },
    channel: chrome,
    trace: live ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node scripts/start.mjs',
    url: baseURL + '/health',
    timeout: 30000,
    env: {
      PORT: String(port),
      AGENT_PORT: String(port + 1),
      DATABASE_PATH: '.local/e2e-' + process.pid + '.db',
      LLM_OFFLINE: live ? '0' : '1',
    },
    gracefulShutdown: { signal: 'SIGTERM', timeout: 4500 },
    reuseExistingServer: false,
  },
})
