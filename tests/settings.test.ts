import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS, MAX_COLLAPSED_TRADEOFFS, MAX_LICENSE_KEY_LENGTH, MAX_RECENT_PROJECTS, addRecent, mergeCollapsedTradeoffs, mergeKroki, mergeLicenseKey,
  mergeSettings, mergeStencilFolder, removeRecent, tradeoffKey, withTradeoffCollapsed,
} from "../src/settings";

const entry = (path: string, openedAt = "2026-01-01T00:00:00.000Z") => ({ path, name: path, openedAt });
const KROKI_OFF = { enabled: false, url: "https://kroki.io" };

describe("Merging stored settings", () => {
  describe("when nothing usable is stored", () => {
    it.each([null, undefined, 42, "x", [], { recentProjects: "nope" }])("gives the defaults for %j", (stored) => {
      expect(mergeSettings(stored)).toEqual(DEFAULT_SETTINGS);
    });

    it("gives a fresh copy of the defaults", () => {
      expect(mergeSettings(null).recentProjects).not.toBe(DEFAULT_SETTINGS.recentProjects);
    });
  });

  describe("when recent projects are stored", () => {
    const merged = () => mergeSettings({
      recentProjects: [
        entry("A"),
        { path: 3, name: "x", openedAt: "y" },
        { path: "", name: "x", openedAt: "y" },
        { path: "B", name: "B" },
        ...Array.from({ length: 20 }, (_, i) => entry(`P${i}`)),
      ],
    });

    it("keeps a well-formed entry", () => {
      expect(merged().recentProjects[0]).toEqual(entry("A"));
    });

    it("drops the malformed ones", () => {
      expect(merged().recentProjects.every((item) => typeof item.path === "string" && item.path)).toBe(true);
    });

    it("caps the list", () => {
      expect(merged().recentProjects).toHaveLength(MAX_RECENT_PROJECTS);
    });
  });

  describe("when a path is repeated", () => {
    const merged = () => mergeSettings({ recentProjects: [entry("A", "1"), entry("B"), entry("A", "2")] });

    it("keeps one entry for it", () => {
      expect(merged().recentProjects.map((item) => item.path)).toEqual(["A", "B"]);
    });

    it("keeps the first occurrence", () => {
      expect(merged().recentProjects[0].openedAt).toBe("1");
    });
  });
});

describe("Adding a recent project", () => {
  describe("when it is already listed", () => {
    it("moves it to the front without duplicates", () => {
      expect(addRecent([entry("A"), entry("B")], entry("B", "2026-02-02T00:00:00.000Z")).map((item) => item.path)).toEqual(["B", "A"]);
    });
  });

  describe("when the list is full", () => {
    const filled = () => {
      let list: ReturnType<typeof entry>[] = [];
      for (let i = 0; i < 15; i++) list = addRecent(list, entry(`P${i}`));
      return list;
    };

    it("caps the list", () => {
      expect(filled()).toHaveLength(MAX_RECENT_PROJECTS);
    });

    it("puts the newest first", () => {
      expect(filled()[0].path).toBe("P14");
    });
  });
});

describe("Removing a recent project", () => {
  it("removes it by path", () => {
    expect(removeRecent([entry("A"), entry("B")], "A")).toEqual([entry("B")]);
  });
});

describe("Merging the Kroki settings", () => {
  it("defaults to off at kroki.io", () => {
    expect(mergeSettings(null).kroki).toEqual(KROKI_OFF);
  });

  describe("when the values are valid", () => {
    it("keeps them, normalizing the URL", () => {
      expect(mergeKroki({ enabled: true, url: "https://kroki.example.com/" })).toEqual({ enabled: true, url: "https://kroki.example.com" });
    });
  });

  describe("when enabled is not a boolean", () => {
    it("turns Kroki off", () => {
      expect(mergeKroki({ enabled: "yes", url: "https://kroki.io" })).toEqual(KROKI_OFF);
    });
  });

  describe("when the URL is invalid", () => {
    it("uses the default with Kroki off", () => {
      expect(mergeKroki({ enabled: true, url: "file:///etc" })).toEqual(KROKI_OFF);
    });
  });

  describe("when the value is not an object", () => {
    it("uses the defaults", () => {
      expect(mergeKroki([])).toEqual(KROKI_OFF);
    });
  });

  describe("when the URL is present but not a string", () => {
    it("uses the default with Kroki off", () => {
      expect(mergeKroki({ enabled: true, url: 42 })).toEqual(KROKI_OFF);
    });
  });

  describe("when the URL is missing", () => {
    it("defaults it and keeps Kroki on", () => {
      expect(mergeKroki({ enabled: true })).toEqual({ enabled: true, url: "https://kroki.io" });
    });
  });
});

describe("Merging the tldraw license key", () => {
  it("defaults to empty", () => {
    expect(mergeSettings(null).tldrawLicenseKey).toBe("");
  });

  it("has an empty default setting", () => {
    expect(DEFAULT_SETTINGS.tldrawLicenseKey).toBe("");
  });

  describe("when a key is stored", () => {
    it("keeps it, trimmed", () => {
      expect(mergeSettings({ tldrawLicenseKey: "  tldraw-abc.def==  " }).tldrawLicenseKey).toBe("tldraw-abc.def==");
    });
  });

  describe("when the value is not a string", () => {
    it.each([42, true, null, [], {}])("drops %j", (value) => {
      expect(mergeLicenseKey(value)).toBe("");
    });
  });

  describe("when the key is absurdly long", () => {
    it("drops it", () => {
      expect(mergeLicenseKey("x".repeat(MAX_LICENSE_KEY_LENGTH + 1))).toBe("");
    });
  });

  describe("when the key is at the limit", () => {
    it("keeps it", () => {
      expect(mergeLicenseKey("x".repeat(MAX_LICENSE_KEY_LENGTH))).toHaveLength(MAX_LICENSE_KEY_LENGTH);
    });
  });

  describe("when other settings are stored too", () => {
    const merged = () => mergeSettings({ tldrawLicenseKey: "k", recentProjects: [entry("A")], kroki: { enabled: true, url: "https://kroki.io" } });

    it("leaves the recent projects alone", () => {
      expect(merged().recentProjects).toEqual([entry("A")]);
    });

    it("leaves the Kroki settings alone", () => {
      expect(merged().kroki.enabled).toBe(true);
    });
  });
});

describe("Merging collapsed trade-offs", () => {
  it("defaults to none", () => {
    expect(DEFAULT_SETTINGS.collapsedTradeoffs).toEqual([]);
  });

  it("is none when nothing is stored", () => {
    expect(mergeSettings(null).collapsedTradeoffs).toEqual([]);
  });

  describe("when what is stored is not a list", () => {
    it("drops it", () => {
      expect(mergeSettings({ collapsedTradeoffs: "P::a::b" }).collapsedTradeoffs).toEqual([]);
    });
  });

  describe("when the list has entries that are not usable", () => {
    it("keeps the distinct non-empty strings", () => {
      expect(mergeSettings({ collapsedTradeoffs: ["k1", 2, "", null, "k1", "k2"] }).collapsedTradeoffs).toEqual(["k1", "k2"]);
    });
  });

  describe("when a key is over-long", () => {
    it("drops it", () => {
      expect(mergeCollapsedTradeoffs(["x".repeat(2000), "ok"])).toEqual(["ok"]);
    });
  });

  describe("when the list is over the cap", () => {
    const many = Array.from({ length: MAX_COLLAPSED_TRADEOFFS + 5 }, (_, i) => `k${i}`);

    it("caps it", () => {
      expect(mergeCollapsedTradeoffs(many)).toHaveLength(MAX_COLLAPSED_TRADEOFFS);
    });

    it("keeps the newest", () => {
      expect(mergeCollapsedTradeoffs(many).at(-1)).toBe(`k${MAX_COLLAPSED_TRADEOFFS + 4}`);
    });
  });
});

describe("Keying a trade-off", () => {
  it("builds the key from the project and the pair", () => {
    expect(tradeoffKey("P", "a", "b")).toBe("P::a::b");
  });
});

describe("Collapsing a trade-off", () => {
  describe("when it is already collapsed", () => {
    it("returns the same list", () => {
      const list = ["k1"];
      expect(withTradeoffCollapsed(list, "k1", true)).toBe(list);
    });
  });

  describe("when it is already expanded", () => {
    it("returns the same list", () => {
      const list = ["k1"];
      expect(withTradeoffCollapsed(list, "k2", false)).toBe(list);
    });
  });

  describe("when it is collapsed", () => {
    it("adds its key", () => {
      expect(withTradeoffCollapsed(["k1"], "k2", true)).toEqual(["k1", "k2"]);
    });
  });

  describe("when it is expanded", () => {
    it("removes its key", () => {
      expect(withTradeoffCollapsed(["k1"], "k1", false)).toEqual([]);
    });
  });

  describe("when the list changes", () => {
    it("leaves the original list alone", () => {
      const list = ["k1"];
      withTradeoffCollapsed(list, "k2", true);
      expect(list).toEqual(["k1"]);
    });
  });
});

describe("Merging the stencil folder", () => {
  it("defaults to Stencils", () => {
    expect(DEFAULT_SETTINGS.stencilFolder).toBe("Stencils");
  });

  describe("when the folder is valid", () => {
    it("keeps it, without the trailing slash", () => {
      expect(mergeSettings({ stencilFolder: "Design/Stencils/" }).stencilFolder).toBe("Design/Stencils");
    });
  });

  describe("when the folder is not valid", () => {
    it.each([undefined, 3, "", "../x", "/abs"])("falls back to the default for %j", (bad) => {
      expect(mergeStencilFolder(bad)).toBe("Stencils");
    });
  });
});

describe("Merging the diagram editor layout", () => {
  it("is beside by default", () => {
    expect(DEFAULT_SETTINGS.diagramEditorLayout).toBe("beside");
  });

  it("is beside when nothing is stored", () => {
    expect(mergeSettings(null).diagramEditorLayout).toBe("beside");
  });

  it.each(["below", "beside"])("accepts %s from data.json", (layout) => {
    expect(mergeSettings({ diagramEditorLayout: layout }).diagramEditorLayout).toBe(layout);
  });

  describe("when the layout is neither", () => {
    it.each(["above", "", 1, null, ["below"], {}])("falls back to beside for %j", (bad) => {
      expect(mergeSettings({ diagramEditorLayout: bad }).diagramEditorLayout).toBe("beside");
    });
  });
});

describe("Merging the diagram editor split", () => {
  const split = (value: unknown) => mergeSettings({ diagramEditorSplit: value }).diagramEditorSplit;

  it("is half in each layout by default", () => {
    expect(DEFAULT_SETTINGS.diagramEditorSplit).toEqual({ beside: 0.5, below: 0.5 });
  });

  it("is half in each layout when nothing is stored", () => {
    expect(mergeSettings(null).diagramEditorSplit).toEqual({ beside: 0.5, below: 0.5 });
  });

  describe("when both shares are valid", () => {
    it("keeps them", () => {
      expect(split({ beside: 0.3, below: 0.7 })).toEqual({ beside: 0.3, below: 0.7 });
    });
  });

  describe("when only one layout has a share", () => {
    it("keeps it and takes half for the other", () => {
      expect(split({ beside: 0.3 })).toEqual({ beside: 0.3, below: 0.5 });
    });
  });

  describe("when a share is too small or too large", () => {
    it("limits it to between 0.15 and 0.85", () => {
      expect(split({ beside: 0, below: 5 })).toEqual({ beside: 0.15, below: 0.85 });
    });
  });

  describe("when a share is not a number", () => {
    it("takes half", () => {
      expect(split({ beside: "0.3", below: null })).toEqual({ beside: 0.5, below: 0.5 });
    });
  });

  describe("when the split is not an object", () => {
    it.each(["0.3", 0.3, null, [0.3, 0.4], true])("takes half in each layout for %j", (bad) => {
      expect(split(bad)).toEqual({ beside: 0.5, below: 0.5 });
    });
  });
});
