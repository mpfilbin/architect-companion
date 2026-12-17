import { expect, test } from "./support";

test.describe("The plugin's settings tab", () => {
  test.afterEach(async ({ page }) => {
    await page.evaluate(() => {
      app.setting.close();
    });
  });

  test("is listed under community plugins and shows the Kroki settings", async ({ page }) => {
    await page.evaluate(() => {
      app.setting.open();
      app.setting.openTabById("architect-companion");
    });
    // Obsidian may show the settings in a window of its own, so read the tab's content from the app rather than the page.
    await expect
      .poll(() => page.evaluate(() => (app.setting.activeTab as unknown as { containerEl: HTMLElement } | null)?.containerEl.textContent ?? ""))
      .toContain("Render non-Mermaid diagrams with Kroki");
    const text = await page.evaluate(() => (app.setting.activeTab as unknown as { containerEl: HTMLElement }).containerEl.textContent ?? "");
    expect(text).toContain("Stencil folder");
  });

  test("keeps Kroki off until the user turns it on", async ({ page }) => {
    await page.evaluate(() => {
      app.setting.open();
      app.setting.openTabById("architect-companion");
    });
    const enabled = await page.evaluate(() => {
      const plugin = app.plugins.plugins["architect-companion"] as unknown as { settings: { kroki: { enabled: boolean } } };
      return plugin.settings.kroki.enabled;
    });
    expect(enabled).toBe(false);
  });
});
