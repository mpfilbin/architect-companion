// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { KrokiClient } from "../src/services/kroki";
import { isKrokiHostTrusted, trustKrokiHost } from "../src/services/kroki-trust";
import { MAX_LICENSE_KEY_LENGTH } from "../src/settings";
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
  /** `trusted`: this device has confirmed the server (when data.json says on and this is false, Kroki is off). */
  function setup(enabled = false, trusted = enabled) {
    resetObsidianStandIn();
    const app = new App();
    if (trusted) trustKrokiHost(app, "https://kroki.io");
    const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: new TextEncoder().encode("<svg/>").buffer as ArrayBuffer }));
    const plugin: any = {
      settings: { recentProjects: [], kroki: { enabled, url: "https://kroki.io" } },
      saveSettings: vi.fn(async () => {}),
      clearRecentProjects: vi.fn(async () => {}),
    };
    plugin.kroki = new KrokiClient(() => ({ ...plugin.settings.kroki, enabled: plugin.settings.kroki.enabled && isKrokiHostTrusted(app, plugin.settings.kroki.url) }), request);
    const tab = new ArchitectCompanionSettingTab(app as any, plugin);
    tab.display();
    return { plugin, request, tab, app };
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

  it("remembers the confirmed server on this device, outside data.json, so the setting is not what turns Kroki on", async () => {
    const { plugin, app } = setup();
    expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(false);
    settingNamed("Render non-Mermaid diagrams with Kroki").toggles[0].change(true);
    await settingNamed("Enable").buttons[1].click();
    await vi.waitFor(() => expect(plugin.settings.kroki.enabled).toBe(true));
    expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(true);
    expect(plugin.kroki.enabled).toBe(true);
    expect(JSON.stringify(plugin.settings)).not.toContain("trusted");
  });

  it("shows Kroki off, and sends nothing, when data.json says on but this device has not confirmed the server", async () => {
    const { plugin, request } = setup(true, false);
    expect(plugin.settings.kroki.enabled).toBe(true);
    expect(settingNamed("Render non-Mermaid diagrams with Kroki").toggles[0].getValue()).toBe(false);
    expect(plugin.kroki.enabled).toBe(false);
    await expect(plugin.kroki.svg("plantuml", "@startuml\n@enduml")).rejects.toThrow();
    await settingNamed("Test connection").buttons[0].click();
    expect(notices).toContain("Turn on Kroki rendering first.");
    expect(request).not.toHaveBeenCalled();
  });

  it("asks again, and starts sending, when the user turns it on for a server this device has not confirmed", async () => {
    const { plugin, app, request } = setup(true, false);
    settingNamed("Render non-Mermaid diagrams with Kroki").toggles[0].change(true);
    expect(modals.at(-1)!.contentEl.textContent).toContain("https://kroki.io");
    await settingNamed("Enable").buttons[1].click();
    await vi.waitFor(() => expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(true));
    expect(plugin.kroki.enabled).toBe(true);
    await plugin.kroki.svg("plantuml", "@startuml\n@enduml");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("does not confirm a new host on this device when the user declines it", async () => {
    const { app } = setup(true);
    settingNamed("Kroki server").texts[0].change("https://kroki.example.com");
    const declined = settingNamed("Kroki server").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.contentEl.textContent).toContain("https://kroki.example.com"));
    await settingNamed("Enable").buttons[0].click();
    await declined;
    expect(isKrokiHostTrusted(app, "https://kroki.example.com")).toBe(false);
    expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(true);
  });

  it("confirms a new host on this device when it is saved while enabled", async () => {
    const { app } = setup(true);
    settingNamed("Kroki server").texts[0].change("https://kroki.example.com");
    const saving = settingNamed("Kroki server").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.contentEl.textContent).toContain("https://kroki.example.com"));
    await settingNamed("Enable").buttons[1].click();
    await saving;
    expect(isKrokiHostTrusted(app, "https://kroki.example.com")).toBe(true);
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

describe("Sketches settings", () => {
  function setup(tldrawLicenseKey = "") {
    resetObsidianStandIn();
    const plugin: any = {
      settings: { recentProjects: [], kroki: { enabled: false, url: "https://kroki.io" }, tldrawLicenseKey },
      saveSettings: vi.fn(async () => {}),
      clearRecentProjects: vi.fn(async () => {}),
    };
    const tab = new ArchitectCompanionSettingTab(new App() as any, plugin);
    tab.display();
    return { plugin, tab };
  }

  it("shows a Sketches section with an empty, masked license key field", () => {
    setup();
    expect((settingNamed("Sketches") as any).heading).toBe(true);
    const row = settingNamed("tldraw license key");
    expect(row.texts[0].getValue()).toBe("");
    expect(row.texts[0].inputEl.type).toBe("password");
  });

  it("shows the stored key", () => {
    setup("tldraw-key");
    expect(settingNamed("tldraw license key").texts[0].getValue()).toBe("tldraw-key");
  });

  it("saves the key trimmed and says when it takes effect", async () => {
    const { plugin } = setup();
    settingNamed("tldraw license key").texts[0].change("  tldraw-key  ");
    await settingNamed("tldraw license key").buttons[0].click();
    expect(plugin.settings.tldrawLicenseKey).toBe("tldraw-key");
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    expect(notices).toContain("tldraw license key saved. Reopen a sketch to apply it.");
  });

  it("refuses a key that is too long, leaving the stored one alone", async () => {
    const { plugin } = setup("tldraw-key");
    settingNamed("tldraw license key").texts[0].change("x".repeat(MAX_LICENSE_KEY_LENGTH + 1));
    await settingNamed("tldraw license key").buttons[0].click();
    expect(plugin.settings.tldrawLicenseKey).toBe("tldraw-key");
    expect(plugin.saveSettings).not.toHaveBeenCalled();
    expect(notices).toContain("That license key is too long.");
  });

  it("clears the key", async () => {
    const { plugin } = setup("tldraw-key");
    await settingNamed("tldraw license key").buttons[1].click();
    expect(plugin.settings.tldrawLicenseKey).toBe("");
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    expect(settingNamed("tldraw license key").texts[0].getValue()).toBe("");
    expect(notices).toContain("tldraw license key cleared.");
  });

  it("treats saving a blank field as clearing", async () => {
    const { plugin } = setup("tldraw-key");
    settingNamed("tldraw license key").texts[0].change("   ");
    await settingNamed("tldraw license key").buttons[0].click();
    expect(plugin.settings.tldrawLicenseKey).toBe("");
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
  });
});

describe("Stencil folder setting", () => {
  function setup() {
    resetObsidianStandIn();
    const plugin: any = {
      settings: { recentProjects: [], kroki: { enabled: false, url: "https://kroki.io" }, tldrawLicenseKey: "", stencilFolder: "Stencils" },
      saveSettings: vi.fn(async () => {}),
      clearRecentProjects: vi.fn(async () => {}),
    };
    new ArchitectCompanionSettingTab(new App() as any, plugin).display();
    return plugin;
  }

  it("saves a valid folder and rejects an invalid one", async () => {
    const plugin = setup();
    expect(settingNamed("Stencil folder").texts[0].getValue()).toBe("Stencils");
    settingNamed("Stencil folder").texts[0].change("Design/Stencils");
    await settingNamed("Stencil folder").buttons[0].click();
    expect(plugin.settings.stencilFolder).toBe("Design/Stencils");
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    expect(notices.some((n) => n.includes("Stencil folder saved"))).toBe(true);

    settingNamed("Stencil folder").texts[0].change("../x");
    await settingNamed("Stencil folder").buttons[0].click();
    expect(plugin.settings.stencilFolder).toBe("Design/Stencils");
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    expect(notices.some((n) => n.includes("not a valid folder"))).toBe(true);
  });
});
