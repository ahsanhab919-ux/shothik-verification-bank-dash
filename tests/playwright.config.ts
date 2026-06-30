import { defineConfig, devices } from "@playwright/test";
import { execSync } from "child_process";

const CHROMIUM_PATH =
  process.env.CHROMIUM_PATH ?? execSync("which chromium").toString().trim();

const devDomain = process.env.REPLIT_DEV_DOMAIN;
const BASE_URL = devDomain ? `https://${devDomain}` : "http://localhost:80";

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  retries: 1,
  use: {
    baseURL: BASE_URL,
    headless: true,
    ...devices["Desktop Chrome"],
    launchOptions: {
      executablePath: CHROMIUM_PATH,
    },
  },
  webServer: [
    {
      command: "PORT=8080 pnpm --filter @workspace/api-server run dev",
      url: "http://localhost:8080/api/healthz",
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command:
        "PORT=23434 BASE_PATH=/portal/ pnpm --filter @workspace/customer-portal run dev",
      url: "http://localhost:23434/portal/",
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command:
        "PORT=19842 BASE_PATH=/ pnpm --filter @workspace/bank-dashboard run dev",
      url: "http://localhost:19842/",
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          executablePath: CHROMIUM_PATH,
        },
      },
    },
  ],
});
