import { defineConfig, devices } from "@playwright/test";

// These tests use Stellar's real public servers and test network, so they're slow and need internet.
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/build-extension.ts",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 3,
  use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4173", screenshot: "only-on-failure" },
  webServer: { command: "npm run build -w @who-got-out/web && npm run preview -w @who-got-out/web -- --port 4173 --strictPort --bypass-lock", port: 4173 },
});
