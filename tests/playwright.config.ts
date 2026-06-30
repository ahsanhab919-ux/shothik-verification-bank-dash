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
