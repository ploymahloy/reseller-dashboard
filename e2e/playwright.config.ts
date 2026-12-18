import { defineConfig, devices } from "@playwright/test";

import { API_URL, AUTH_STATE_PATH, CLIENT_URL, rootDirPath } from "./env";

const reuse = process.env.PW_REUSE_SERVER === "1";
const apiPort = new URL(API_URL).port;
const clientPort = new URL(CLIENT_URL).port;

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
      url: `${API_URL}/session`,
      reuseExistingServer: reuse,
      timeout: 120_000,
      env: {
        ...process.env,
        PORT: apiPort,
        CLIENT_ORIGIN: CLIENT_URL,
        PUBLIC_API_URL: API_URL,
        SALES_POLLER: "0",
      },
    },
    {
      command: `npm run dev -w client -- --port ${clientPort} --strictPort --bypass-lock`,
      cwd: rootDirPath,
      url: CLIENT_URL,
      reuseExistingServer: reuse,
      timeout: 120_000,
      env: {
        ...process.env,
        VITE_API_URL: API_URL,
      },
    },
  ],
});
