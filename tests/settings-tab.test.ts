// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, resetObsidianStandIn, settingNamed } from "obsidian";
import { ArchitectCompanionSettingTab } from "../src/settings-tab";

beforeEach(() => resetObsidianStandIn());

describe("ArchitectCompanionSettingTab", () => {
  it("clears recent projects", async () => {
    const plugin = {
      settings: { recentProjects: [{ path: "A", name: "A", openedAt: "x" }] },
      clearRecentProjects: vi.fn(async () => {
        plugin.settings.recentProjects = [];
      }),
    } as any;
    const tab = new ArchitectCompanionSettingTab(new App() as any, plugin);
    tab.display();
    const setting = settingNamed("Recent projects");
    expect(setting.desc).toBe("1 project remembered.");
    await setting.buttons[0].click();
    expect(plugin.clearRecentProjects).toHaveBeenCalled();
  });
});
