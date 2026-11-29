// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { KrokiClient } from "../src/services/kroki";
import { ArchitectCompanionSettingTab } from "../src/settings-tab";

beforeEach(() => resetObsidianStandIn());

describe("ArchitectCompanionSettingTab", () => {
  it("clears recent projects", async () => {
    const plugin = {
      settings: { recentProjects: [{ path: "A", name: "A", openedAt: "x" }], kroki: { enabled: false, url: "https://kroki.io" } },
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

describe("Diagrams settings", () => {
  function setup(enabled = false) {
    resetObsidianStandIn();
    const app = new App();
    const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: new TextEncoder().encode("<svg/>").buffer as ArrayBuffer }));
    const plugin: any = {
      settings: { recentProjects: [], kroki: { enabled, url: "https://kroki.io" } },
      saveSettings: vi.fn(async () => {}),
      clearRecentProjects: vi.fn(async () => {}),
    };
    plugin.kroki = new KrokiClient(() => plugin.settings.kroki, request);
    const tab = new ArchitectCompanionSettingTab(app as any, plugin);
    tab.display();
    return { plugin, request, tab };
  }

  it("shows the section, off by default", () => {
    setup();
    const toggle = settingNamed("Render non-Mermaid diagrams with Kroki");
    expect(toggle.desc).toBe("Diagram source is sent to this server when you render or export. Mermaid always renders locally.");
    expect(toggle.toggles[0].getValue()).toBe(false);
    expect(settingNamed("Kroki server").texts[0].getValue()).toBe("https://kroki.io");
    expect((settingNamed("Diagrams") as any).heading).toBe(true);
  });

  it("asks before enabling and stays off when declined", async () => {
    const { plugin } = setup();
    settingNamed("Render non-Mermaid diagrams with Kroki").toggles[0].change(true);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Send diagrams to Kroki?");
    expect(modals.at(-1)!.contentEl.textContent).toContain("https://kroki.io");
    await settingNamed("Enable").buttons[0].click(); // Cancel
    await vi.waitFor(() => expect(settingNamed("Render non-Mermaid diagrams with Kroki").toggles[0].getValue()).toBe(false));
    expect(plugin.settings.kroki.enabled).toBe(false);
    expect(plugin.saveSettings).not.toHaveBeenCalled();
  });

  it("enables after confirmation", async () => {
    const { plugin } = setup();
    settingNamed("Render non-Mermaid diagrams with Kroki").toggles[0].change(true);
    await settingNamed("Enable").buttons[1].click();
    await vi.waitFor(() => expect(plugin.settings.kroki.enabled).toBe(true));
    expect(plugin.saveSettings).toHaveBeenCalled();
  });

  it("validates and saves the server URL, confirming a new host while enabled", async () => {
    const { plugin } = setup(true);
    settingNamed("Kroki server").texts[0].change("ftp://x");
    await settingNamed("Kroki server").buttons[0].click();
    expect(notices).toContain("Kroki URL must start with http:// or https://");
    expect(plugin.saveSettings).not.toHaveBeenCalled();
    settingNamed("Kroki server").texts[0].change("https://kroki.example.com/");
    const saving = settingNamed("Kroki server").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.contentEl.textContent).toContain("https://kroki.example.com"));
    await settingNamed("Enable").buttons[1].click();
    await saving;
    expect(plugin.settings.kroki.url).toBe("https://kroki.example.com");
    expect(notices).toContain("Kroki server saved");
  });

  it("puts the stored URL back in the field when the user declines a new host", async () => {
    const { plugin } = setup(true);
    settingNamed("Kroki server").texts[0].change("https://kroki.example.com");
    const saving = settingNamed("Kroki server").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.contentEl.textContent).toContain("https://kroki.example.com"));
    await settingNamed("Enable").buttons[0].click(); // Cancel
    await saving;
    expect(plugin.settings.kroki.url).toBe("https://kroki.io");
    expect(settingNamed("Kroki server").texts[0].getValue()).toBe("https://kroki.io");
    expect(plugin.saveSettings).not.toHaveBeenCalled();
  });

  it("does not store a new host the user declined, and resets to the default", async () => {
    const { plugin } = setup(true);
    plugin.settings.kroki.url = "https://kroki.example.com";
    settingNamed("Reset to kroki.io").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.contentEl.textContent).toContain("https://kroki.io"));
    await settingNamed("Enable").buttons[0].click();
    await vi.waitFor(() => expect(modals.length).toBeGreaterThan(0));
    expect(plugin.settings.kroki.url).toBe("https://kroki.example.com");
    expect(plugin.saveSettings).not.toHaveBeenCalled();
  });

  it("tests the connection only when enabled", async () => {
    const off = setup(false);
    await settingNamed("Test connection").buttons[0].click();
    expect(notices).toContain("Turn on Kroki rendering first.");
    expect(off.request).not.toHaveBeenCalled();
    const on = setup(true);
    await settingNamed("Test connection").buttons[0].click();
    expect(notices).toContain("Kroki responded");
    expect(on.request).toHaveBeenCalledTimes(1);
  });
});
