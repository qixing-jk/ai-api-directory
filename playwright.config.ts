import { defineConfig, devices } from "@playwright/test";

const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL;
const port = Number(process.env.PORT ?? 3100);
const baseURL = externalBaseURL ?? `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  // The e2e suite shares one mutable observation fixture; serial local runs
  // keep fixture setup isolated and avoid exhausting browser launches.
  workers: process.env.CI ? "50%" : 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    trace: process.env.CI ? "on-first-retry" : "off",
    screenshot: process.env.CI ? "only-on-failure" : "off",
    video: process.env.CI ? "retain-on-failure" : "off",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: "**/compare.spec.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Runs after the shared observation fixture is stable; the comparison
      // suite also takes the screenshot captures for this feature.
      name: "compare",
      testMatch: "**/compare.spec.ts",
      dependencies: ["chromium"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: externalBaseURL
    ? undefined
    : {
        command: `cross-env OBSERVATION_LOCAL_DIR=playwright-report/phase2-models/observation-store pnpm exec next dev --port ${port}`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
      },
});
