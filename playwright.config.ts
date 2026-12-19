import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: process.env.DEMO_URL ? 90000 : 22000,
  expect: { timeout: process.env.DEMO_URL ? 15000 : 5000 },
  use: {
    baseURL: process.env.DEMO_URL || 'http://127.0.0.1:4342',
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    locale: 'ko-KR',
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  webServer: process.env.DEMO_URL
    ? undefined
    : {
        command: 'node server/index.ts',
        env: { PORT: '4342', CLASSFLOW_DB: ':memory:' },
        url: 'http://127.0.0.1:4342',
        timeout: 12000,
      },
})
