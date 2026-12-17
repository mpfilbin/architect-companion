import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests: the built plugin, running in a real (second, isolated) Obsidian, driven through its UI.
 * They run on a developer's machine only: `npm run test:e2e`. See docs/testing/e2e.md.
 */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/support/global-setup.ts",
  // One Obsidian at a time: each worker owns a whole app, and a window is a shared resource.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "e2e/results",
});
