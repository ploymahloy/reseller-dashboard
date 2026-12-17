import { defineConfig, devices } from "@playwright/test";

import { AUTH_STATE_PATH, CLIENT_URL, rootDirPath } from "./env";

const reuse = process.env.PW_REUSE_SERVER === "1";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  outputDir: "test-results",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  globalSetup: "./global-setup.ts",
  use: {
    baseURL: CLIENT_URL,
    storageState: AUTH_STATE_PATH,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npm run dev:server",
      cwd: rootDirPath,
      url: "http://localhost:3000/session",
      reuseExistingServer: reuse,
      timeout: 120_000,
      env: {
        ...process.env,
        CLIENT_ORIGIN: CLIENT_URL,
      },
    },
    {
      command: "npm run dev -w client -- --port 5174 --strictPort",
      cwd: rootDirPath,
      url: CLIENT_URL,
      reuseExistingServer: reuse,
      timeout: 120_000,
    },
  ],
});
