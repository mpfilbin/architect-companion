// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { KrokiClient } from "../../../src/infrastructure/obsidian/kroki";
import { isKrokiHostTrusted, trustKrokiHost } from "../../../src/infrastructure/obsidian/kroki-trust";
import { MAX_LICENSE_KEY_LENGTH } from "../../../src/settings";
import { ArchitectCompanionSettingTab } from "../../../src/infrastructure/obsidian/SettingsTab";

const KROKI_TOGGLE = "Render non-Mermaid diagrams with Kroki";
const NEW_HOST = "https://kroki.example.com";

beforeEach(() => resetObsidianStandIn());

describe("Clearing recent projects in the settings", () => {
  const shown = () => {
    const plugin = {
      settings: { recentProjects: [{ path: "A", name: "A", openedAt: "x" }], kroki: { enabled: false, url: "https://kroki.io" } },
      clearRecentProjects: vi.fn(async () => {
        plugin.settings.recentProjects = [];
      }),
    } as any;
    new ArchitectCompanionSettingTab(new App() as any, plugin).display();
    return plugin;
  };

  it("counts the projects remembered", () => {
    shown();
    expect(settingNamed("Recent projects").desc).toBe("1 project remembered.");
  });

  it("clears them when the button is clicked", async () => {
    const plugin = shown();
    await settingNamed("Recent projects").buttons[0].click();
    expect(plugin.clearRecentProjects).toHaveBeenCalled();
  });
});

describe("The Diagrams settings", () => {
  /** `trusted`: this device has confirmed the server (when data.json says on and this is false, Kroki is off). */
  function setup(enabled = false, trusted = enabled) {
    const app = new App();
    if (trusted) trustKrokiHost(app, "https://kroki.io");
    const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: new TextEncoder().encode("<svg/>").buffer as ArrayBuffer }));
    const plugin: any = {
      dialogs: new ObsidianDialogs(app as never),
      settings: { recentProjects: [], kroki: { enabled, url: "https://kroki.io" } },
      saveSettings: vi.fn(async () => {}),
      clearRecentProjects: vi.fn(async () => {}),
    };
    plugin.kroki = new KrokiClient(() => ({ ...plugin.settings.kroki, enabled: plugin.settings.kroki.enabled && isKrokiHostTrusted(app, plugin.settings.kroki.url) }), request);
    new ArchitectCompanionSettingTab(app as any, plugin).display();
    return { plugin, request, app };
  }

  const toggle = () => settingNamed(KROKI_TOGGLE);
  const modalText = () => modals.at(-1)!.contentEl.textContent;
  const confirmEnable = () => settingNamed("Enable").buttons[1].click();
  const cancelEnable = () => settingNamed("Enable").buttons[0].click();
  /** Types a server URL and starts saving it; resolves with the pending save once the confirmation shows. */
  async function startSavingServer(url: string) {
    settingNamed("Kroki server").texts[0].change(url);
    const saving = settingNamed("Kroki server").buttons[0].click();
    await vi.waitFor(() => expect(modalText()).toContain(NEW_HOST));
    return { saving };
  }

  describe("when it is shown with Kroki off", () => {
    it("describes where diagram source goes", () => {
      setup();
      expect(toggle().desc).toBe("Diagram source is sent to this server when you render or export. Mermaid always renders locally.");
    });

    it("has the toggle off", () => {
      setup();
      expect(toggle().toggles[0].getValue()).toBe(false);
    });

    it("shows the default server", () => {
      setup();
      expect(settingNamed("Kroki server").texts[0].getValue()).toBe("https://kroki.io");
    });

    it("has a Diagrams heading", () => {
      setup();
      expect((settingNamed("Diagrams") as any).heading).toBe(true);
    });
  });

  describe("when the user turns Kroki on", () => {
    it("asks first, naming the server", () => {
      setup();
      toggle().toggles[0].change(true);
      expect([modals.at(-1)!.titleEl.textContent, modalText()]).toEqual(["Send diagrams to Kroki?", expect.stringContaining("https://kroki.io")]);
    });

    describe("and declines", () => {
      const declined = async () => {
        const loaded = setup();
        toggle().toggles[0].change(true);
        await cancelEnable();
        return loaded;
      };

      it("turns the toggle back off", async () => {
        await declined();
        await vi.waitFor(() => expect(toggle().toggles[0].getValue()).toBe(false));
      });

      it("leaves Kroki disabled", async () => {
        const { plugin } = await declined();
        expect(plugin.settings.kroki.enabled).toBe(false);
      });

      it("saves nothing", async () => {
        const { plugin } = await declined();
        expect(plugin.saveSettings).not.toHaveBeenCalled();
      });
    });

    describe("and confirms", () => {
      const confirmed = async () => {
        const loaded = setup();
        toggle().toggles[0].change(true);
        await confirmEnable();
        await vi.waitFor(() => expect(loaded.plugin.settings.kroki.enabled).toBe(true));
        return loaded;
      };

      it("enables Kroki", async () => {
        expect((await confirmed()).plugin.settings.kroki.enabled).toBe(true);
      });

      it("saves the settings", async () => {
        expect((await confirmed()).plugin.saveSettings).toHaveBeenCalled();
      });

      it("remembers the server on this device", async () => {
        expect(isKrokiHostTrusted((await confirmed()).app, "https://kroki.io")).toBe(true);
      });

      it("turns the client on", async () => {
        expect((await confirmed()).plugin.kroki.enabled).toBe(true);
      });

      it("keeps the confirmation out of data.json", async () => {
        expect(JSON.stringify((await confirmed()).plugin.settings)).not.toContain("trusted");
      });
    });

    describe("before confirming", () => {
      it("has not confirmed the server on this device", () => {
        const { app } = setup();
        expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(false);
      });
    });
  });

  describe("when data.json says on but this device has not confirmed the server", () => {
    it("keeps the stored setting on", () => {
      const { plugin } = setup(true, false);
      expect(plugin.settings.kroki.enabled).toBe(true);
    });

    it("shows the toggle off", () => {
      setup(true, false);
      expect(toggle().toggles[0].getValue()).toBe(false);
    });

    it("keeps the client off", () => {
      const { plugin } = setup(true, false);
      expect(plugin.kroki.enabled).toBe(false);
    });

    it("refuses to render", async () => {
      const { plugin } = setup(true, false);
      await expect(plugin.kroki.svg("plantuml", "@startuml\n@enduml")).rejects.toThrow();
    });

    it("refuses to test the connection, asking to turn Kroki on", async () => {
      setup(true, false);
      await settingNamed("Test connection").buttons[0].click();
      expect(notices).toContain("Turn on Kroki rendering first.");
    });

    it("sends nothing", async () => {
      const { plugin, request } = setup(true, false);
      await plugin.kroki.svg("plantuml", "@startuml\n@enduml").catch(() => undefined);
      await settingNamed("Test connection").buttons[0].click();
      expect(request).not.toHaveBeenCalled();
    });

    describe("and the user turns it on", () => {
      const turnedOn = async () => {
        const loaded = setup(true, false);
        toggle().toggles[0].change(true);
        return loaded;
      };

      it("asks again, naming the server", async () => {
        await turnedOn();
        expect(modalText()).toContain("https://kroki.io");
      });

      it("confirms the server on this device", async () => {
        const { app } = await turnedOn();
        await confirmEnable();
        await vi.waitFor(() => expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(true));
      });

      it("starts sending", async () => {
        const { plugin, app, request } = await turnedOn();
        await confirmEnable();
        await vi.waitFor(() => expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(true));
        await plugin.kroki.svg("plantuml", "@startuml\n@enduml");
        expect(request).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("when the user saves a server URL", () => {
    describe("and the URL is not http or https", () => {
      const rejected = async () => {
        const loaded = setup(true);
        settingNamed("Kroki server").texts[0].change("ftp://x");
        await settingNamed("Kroki server").buttons[0].click();
        return loaded;
      };

      it("says what it must start with", async () => {
        await rejected();
        expect(notices).toContain("Kroki URL must start with http:// or https://");
      });

      it("saves nothing", async () => {
        expect((await rejected()).plugin.saveSettings).not.toHaveBeenCalled();
      });
    });

    describe("and it is a new host while Kroki is enabled", () => {
      it("asks to confirm it, naming the host", async () => {
        setup(true);
        await startSavingServer(`${NEW_HOST}/`);
        expect(modalText()).toContain(NEW_HOST);
      });

      describe("and the user confirms", () => {
        const confirmed = async () => {
          const loaded = setup(true);
          const { saving } = await startSavingServer(`${NEW_HOST}/`);
          await confirmEnable();
          await saving;
          return loaded;
        };

        it("saves the normalized URL", async () => {
          expect((await confirmed()).plugin.settings.kroki.url).toBe(NEW_HOST);
        });

        it("confirms the host on this device", async () => {
          expect(isKrokiHostTrusted((await confirmed()).app, NEW_HOST)).toBe(true);
        });

        it("says the server was saved", async () => {
          await confirmed();
          expect(notices).toContain("Kroki server saved");
        });
      });

      describe("and the user declines", () => {
        const declined = async () => {
          const loaded = setup(true);
          const { saving } = await startSavingServer(NEW_HOST);
          await cancelEnable();
          await saving;
          return loaded;
        };

        it("does not confirm the new host", async () => {
          expect(isKrokiHostTrusted((await declined()).app, NEW_HOST)).toBe(false);
        });

        it("keeps the old host confirmed", async () => {
          expect(isKrokiHostTrusted((await declined()).app, "https://kroki.io")).toBe(true);
        });

        it("keeps the stored URL", async () => {
          expect((await declined()).plugin.settings.kroki.url).toBe("https://kroki.io");
        });

        it("puts the stored URL back in the field", async () => {
          await declined();
          expect(settingNamed("Kroki server").texts[0].getValue()).toBe("https://kroki.io");
        });

        it("saves nothing", async () => {
          expect((await declined()).plugin.saveSettings).not.toHaveBeenCalled();
        });
      });
    });
  });

  describe("when the user resets the server to kroki.io", () => {
    describe("and declines the confirmation", () => {
      const declined = async () => {
        const loaded = setup(true);
        loaded.plugin.settings.kroki.url = NEW_HOST;
        settingNamed("Reset to kroki.io").buttons[0].click();
        await vi.waitFor(() => expect(modalText()).toContain("https://kroki.io"));
        await cancelEnable();
        await vi.waitFor(() => expect(modals.length).toBeGreaterThan(0));
        return loaded;
      };

      it("keeps the stored URL", async () => {
        expect((await declined()).plugin.settings.kroki.url).toBe(NEW_HOST);
      });

      it("saves nothing", async () => {
        expect((await declined()).plugin.saveSettings).not.toHaveBeenCalled();
      });
    });
  });

  describe("when the user tests the connection", () => {
    describe("and Kroki is off", () => {
      it("asks to turn Kroki on", async () => {
        setup(false);
        await settingNamed("Test connection").buttons[0].click();
        expect(notices).toContain("Turn on Kroki rendering first.");
      });

      it("sends nothing", async () => {
        const { request } = setup(false);
        await settingNamed("Test connection").buttons[0].click();
        expect(request).not.toHaveBeenCalled();
      });
    });

    describe("and Kroki is on", () => {
      it("says Kroki responded", async () => {
        setup(true);
        await settingNamed("Test connection").buttons[0].click();
        expect(notices).toContain("Kroki responded");
      });

      it("sends one request", async () => {
        const { request } = setup(true);
        await settingNamed("Test connection").buttons[0].click();
        expect(request).toHaveBeenCalledTimes(1);
      });
    });
  });
});

describe("The Sketches settings", () => {
  function setup(tldrawLicenseKey = "") {
    const plugin: any = {
      settings: { recentProjects: [], kroki: { enabled: false, url: "https://kroki.io" }, tldrawLicenseKey },
      saveSettings: vi.fn(async () => {}),
      clearRecentProjects: vi.fn(async () => {}),
    };
    new ArchitectCompanionSettingTab(new App() as any, plugin).display();
    return plugin;
  }

  const licenseRow = () => settingNamed("tldraw license key");
  const typeKey = (value: string) => licenseRow().texts[0].change(value);
  const save = () => licenseRow().buttons[0].click();

  describe("when no key is stored", () => {
    it("has a Sketches heading", () => {
      setup();
      expect((settingNamed("Sketches") as any).heading).toBe(true);
    });

    it("shows an empty license key field", () => {
      setup();
      expect(licenseRow().texts[0].getValue()).toBe("");
    });

    it("masks the field", () => {
      setup();
      expect(licenseRow().texts[0].inputEl.type).toBe("password");
    });
  });

  describe("when a key is stored", () => {
    it("shows it", () => {
      setup("tldraw-key");
      expect(licenseRow().texts[0].getValue()).toBe("tldraw-key");
    });
  });

  describe("when the user saves a key", () => {
    const saved = async () => {
      const plugin = setup();
      typeKey("  tldraw-key  ");
      await save();
      return plugin;
    };

    it("stores it trimmed", async () => {
      expect((await saved()).settings.tldrawLicenseKey).toBe("tldraw-key");
    });

    it("saves the settings once", async () => {
      expect((await saved()).saveSettings).toHaveBeenCalledTimes(1);
    });

    it("says when it takes effect", async () => {
      await saved();
      expect(notices).toContain("tldraw license key saved. Reopen a sketch to apply it.");
    });
  });

  describe("when the key is too long", () => {
    const refused = async () => {
      const plugin = setup("tldraw-key");
      typeKey("x".repeat(MAX_LICENSE_KEY_LENGTH + 1));
      await save();
      return plugin;
    };

    it("leaves the stored key alone", async () => {
      expect((await refused()).settings.tldrawLicenseKey).toBe("tldraw-key");
    });

    it("saves nothing", async () => {
      expect((await refused()).saveSettings).not.toHaveBeenCalled();
    });

    it("says it is too long", async () => {
      await refused();
      expect(notices).toContain("That license key is too long.");
    });
  });

  describe("when the user clears the key", () => {
    const cleared = async () => {
      const plugin = setup("tldraw-key");
      await licenseRow().buttons[1].click();
      return plugin;
    };

    it("empties the stored key", async () => {
      expect((await cleared()).settings.tldrawLicenseKey).toBe("");
    });

    it("saves the settings once", async () => {
      expect((await cleared()).saveSettings).toHaveBeenCalledTimes(1);
    });

    it("empties the field", async () => {
      await cleared();
      expect(licenseRow().texts[0].getValue()).toBe("");
    });

    it("says it was cleared", async () => {
      await cleared();
      expect(notices).toContain("tldraw license key cleared.");
    });
  });

  describe("when the user saves a blank field", () => {
    const blank = async () => {
      const plugin = setup("tldraw-key");
      typeKey("   ");
      await save();
      return plugin;
    };

    it("clears the stored key", async () => {
      expect((await blank()).settings.tldrawLicenseKey).toBe("");
    });

    it("saves the settings once", async () => {
      expect((await blank()).saveSettings).toHaveBeenCalledTimes(1);
    });
  });
});

describe("The Stencil folder setting", () => {
  function setup() {
    const plugin: any = {
      settings: { recentProjects: [], kroki: { enabled: false, url: "https://kroki.io" }, tldrawLicenseKey: "", stencilFolder: "Stencils" },
      saveSettings: vi.fn(async () => {}),
      clearRecentProjects: vi.fn(async () => {}),
    };
    new ArchitectCompanionSettingTab(new App() as any, plugin).display();
    return plugin;
  }

  const saveFolder = async (value: string) => {
    settingNamed("Stencil folder").texts[0].change(value);
    await settingNamed("Stencil folder").buttons[0].click();
  };

  it("shows the stored folder", () => {
    setup();
    expect(settingNamed("Stencil folder").texts[0].getValue()).toBe("Stencils");
  });

  describe("when the folder is valid", () => {
    it("stores it", async () => {
      const plugin = setup();
      await saveFolder("Design/Stencils");
      expect(plugin.settings.stencilFolder).toBe("Design/Stencils");
    });

    it("saves the settings once", async () => {
      const plugin = setup();
      await saveFolder("Design/Stencils");
      expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    });

    it("says it was saved", async () => {
      setup();
      await saveFolder("Design/Stencils");
      expect(notices.some((n) => n.includes("Stencil folder saved"))).toBe(true);
    });
  });

  describe("when the folder is not valid", () => {
    it("keeps the stored folder", async () => {
      const plugin = setup();
      await saveFolder("../x");
      expect(plugin.settings.stencilFolder).toBe("Stencils");
    });

    it("saves nothing", async () => {
      const plugin = setup();
      await saveFolder("../x");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });

    it("says it is not a valid folder", async () => {
      setup();
      await saveFolder("../x");
      expect(notices.some((n) => n.includes("not a valid folder"))).toBe(true);
    });
  });
});
