import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true, workers: 2,
  use: { baseURL: "http://127.0.0.1:3217", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: { command: "node node_modules/next/dist/bin/next start apps/web --hostname 127.0.0.1 --port 3217", url: "http://127.0.0.1:3217/", reuseExistingServer: false },
});
