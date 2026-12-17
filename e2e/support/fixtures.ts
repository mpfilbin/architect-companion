import { test as base, type Page } from "@playwright/test";
import { PLUGIN_ID, launchObsidian, obsidianExecutable, type ObsidianApp } from "./obsidian-app";

/** Puts the shared Obsidian back as a test found it: no dialogs, no workspace tabs, an empty vault, no recent projects. */
async function reset(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 5 && (await page.locator(".modal-container").count()) > 0; attempt++) await page.keyboard.press("Escape");
  await page.evaluate(async (id) => {
    app.workspace.detachLeavesOfType("architect-companion-workspace");
    const listing = await app.vault.adapter.list("");
    for (const folder of listing.folders) if (!folder.startsWith(".")) await app.vault.adapter.rmdir(folder, true);
    for (const file of listing.files) if (!file.startsWith(".")) await app.vault.adapter.remove(file);
    await app.plugins.plugins[id].clearRecentProjects();
  }, PLUGIN_ID);
}

/**
 * `page` is the window of one Obsidian per worker, with the built plugin installed in a throwaway vault. Tests share
 * it (starting it takes seconds), and each starts from the vault `reset` leaves. A failed test attaches a screenshot.
 */
export const test = base.extend<{ page: Page }, { obsidian: ObsidianApp | undefined }>({
  obsidian: [
    async ({}, use) => {
      const executable = obsidianExecutable();
      if (!executable) return use(undefined);
      const app = await launchObsidian(executable);
      await use(app);
      await app.close();
    },
    { scope: "worker", timeout: 120_000 },
  ],
  page: async ({ obsidian }, use, testInfo) => {
    testInfo.skip(!obsidian, "Obsidian is not installed here (set OBSIDIAN_PATH to its executable)");
    const page = obsidian!.page;
    await reset(page);
    await use(page);
    if (testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach("screenshot", { body: await page.screenshot(), contentType: "image/png" });
    }
  },
});

export { expect } from "@playwright/test";
