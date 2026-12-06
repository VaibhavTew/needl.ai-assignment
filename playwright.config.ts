import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
const channel = process.env.PLAYWRIGHT_CHANNEL;

export default defineConfig({
  testDir: "./tests", testMatch: "**/*.spec.ts", fullyParallel: true, workers: 2,
  use: { baseURL, channel, trace: "retain-on-failure" },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: { command: "npm run dev -- --hostname 127.0.0.1 --port 3100", url: baseURL, env: { DEMO_MODE: "true", NEXT_DIST_DIR: ".next-playwright" }, timeout: 90000 },
});
