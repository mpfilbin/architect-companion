import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS, MAX_COLLAPSED_TRADEOFFS, MAX_LICENSE_KEY_LENGTH, MAX_RECENT_PROJECTS, addRecent, mergeCollapsedTradeoffs, mergeKroki, mergeLicenseKey,
  mergeSettings, mergeStencilFolder, removeRecent, tradeoffKey, withTradeoffCollapsed,
} from "../src/settings";

const entry = (path: string, openedAt = "2026-01-01T00:00:00.000Z") => ({ path, name: path, openedAt });

describe("mergeSettings", () => {
  it("returns fresh defaults for nothing or garbage", () => {
    for (const stored of [null, undefined, 42, "x", [], { recentProjects: "nope" }]) {
      const result = mergeSettings(stored);
      expect(result).toEqual(DEFAULT_SETTINGS);
      expect(result.recentProjects).not.toBe(DEFAULT_SETTINGS.recentProjects);
    }
  });

  it("keeps only well-formed recent entries, capped", () => {
    const stored = {
      recentProjects: [
        entry("A"),
        { path: 3, name: "x", openedAt: "y" },
        { path: "", name: "x", openedAt: "y" },
        { path: "B", name: "B" },
        ...Array.from({ length: 20 }, (_, i) => entry(`P${i}`)),
      ],
    };
    const result = mergeSettings(stored);
    expect(result.recentProjects[0]).toEqual(entry("A"));
    expect(result.recentProjects).toHaveLength(MAX_RECENT_PROJECTS);
    expect(result.recentProjects.every((item) => typeof item.path === "string" && item.path)).toBe(true);
  });
});

describe("mergeSettings dedupe", () => {
  it("keeps the first occurrence of a repeated path", () => {
    const result = mergeSettings({ recentProjects: [entry("A", "1"), entry("B"), entry("A", "2")] });
    expect(result.recentProjects.map((item) => item.path)).toEqual(["A", "B"]);
    expect(result.recentProjects[0].openedAt).toBe("1");
  });
});

describe("addRecent / removeRecent", () => {
  it("moves an existing project to the front without duplicates", () => {
    const list = [entry("A"), entry("B")];
    expect(addRecent(list, entry("B", "2026-02-02T00:00:00.000Z")).map((item) => item.path)).toEqual(["B", "A"]);
  });
  it("caps the list", () => {
    let list: ReturnType<typeof entry>[] = [];
    for (let i = 0; i < 15; i++) list = addRecent(list, entry(`P${i}`));
    expect(list).toHaveLength(MAX_RECENT_PROJECTS);
    expect(list[0].path).toBe("P14");
  });
  it("removes by path", () => {
    expect(removeRecent([entry("A"), entry("B")], "A")).toEqual([entry("B")]);
  });
});

describe("kroki settings", () => {
  it("defaults to off at kroki.io", () => {
    expect(mergeSettings(null).kroki).toEqual({ enabled: false, url: "https://kroki.io" });
  });

  it("keeps valid values and normalizes the URL", () => {
    expect(mergeKroki({ enabled: true, url: "https://kroki.example.com/" })).toEqual({ enabled: true, url: "https://kroki.example.com" });
  });

  it("treats a non-boolean enabled as false, and an invalid URL as the default with Kroki off", () => {
    expect(mergeKroki({ enabled: "yes", url: "https://kroki.io" })).toEqual({ enabled: false, url: "https://kroki.io" });
    expect(mergeKroki({ enabled: true, url: "file:///etc" })).toEqual({ enabled: false, url: "https://kroki.io" });
    expect(mergeKroki([])).toEqual({ enabled: false, url: "https://kroki.io" });
  });

  it("rejects a present but non-string url, and defaults a missing one", () => {
    expect(mergeKroki({ enabled: true, url: 42 })).toEqual({ enabled: false, url: "https://kroki.io" });
    expect(mergeKroki({ enabled: true })).toEqual({ enabled: true, url: "https://kroki.io" });
  });
});

describe("tldraw license key", () => {
  it("defaults to empty", () => {
    expect(mergeSettings(null).tldrawLicenseKey).toBe("");
    expect(DEFAULT_SETTINGS.tldrawLicenseKey).toBe("");
  });

  it("keeps a stored key, trimmed", () => {
    expect(mergeSettings({ tldrawLicenseKey: "  tldraw-abc.def==  " }).tldrawLicenseKey).toBe("tldraw-abc.def==");
  });

  it("drops anything that is not a string, or is absurdly long", () => {
    for (const value of [42, true, null, [], {}, "x".repeat(MAX_LICENSE_KEY_LENGTH + 1)]) {
      expect(mergeLicenseKey(value), String(value)).toBe("");
    }
    expect(mergeLicenseKey("x".repeat(MAX_LICENSE_KEY_LENGTH))).toHaveLength(MAX_LICENSE_KEY_LENGTH);
  });

  it("does not let the key disturb the other settings", () => {
    const result = mergeSettings({ tldrawLicenseKey: "k", recentProjects: [entry("A")], kroki: { enabled: true, url: "https://kroki.io" } });
    expect(result.recentProjects).toEqual([entry("A")]);
    expect(result.kroki.enabled).toBe(true);
  });
});

describe("collapsed trade-offs", () => {
  it("defaults to none and drops anything that is not a list of strings", () => {
    expect(DEFAULT_SETTINGS.collapsedTradeoffs).toEqual([]);
    expect(mergeSettings(null).collapsedTradeoffs).toEqual([]);
    expect(mergeSettings({ collapsedTradeoffs: "P::a::b" }).collapsedTradeoffs).toEqual([]);
    expect(mergeSettings({ collapsedTradeoffs: ["k1", 2, "", null, "k1", "k2"] }).collapsedTradeoffs).toEqual(["k1", "k2"]);
  });

  it("drops over-long keys and caps the list, keeping the newest", () => {
    expect(mergeCollapsedTradeoffs(["x".repeat(2000), "ok"])).toEqual(["ok"]);
    const many = Array.from({ length: MAX_COLLAPSED_TRADEOFFS + 5 }, (_, i) => `k${i}`);
    const kept = mergeCollapsedTradeoffs(many);
    expect(kept).toHaveLength(MAX_COLLAPSED_TRADEOFFS);
    expect(kept.at(-1)).toBe(`k${MAX_COLLAPSED_TRADEOFFS + 4}`);
  });

  it("builds a key from the project and the pair", () => {
    expect(tradeoffKey("P", "a", "b")).toBe("P::a::b");
  });

  it("collapses and expands one trade-off, returning the same list when nothing changes", () => {
    const list = ["k1"];
    expect(withTradeoffCollapsed(list, "k1", true)).toBe(list);
    expect(withTradeoffCollapsed(list, "k2", false)).toBe(list);
    expect(withTradeoffCollapsed(list, "k2", true)).toEqual(["k1", "k2"]);
    expect(withTradeoffCollapsed(list, "k1", false)).toEqual([]);
    expect(list).toEqual(["k1"]);
  });
});

describe("stencil folder", () => {
  // tests/settings.test.ts
  it("keeps a valid stencil folder and falls back to the default for anything else", () => {
    expect(DEFAULT_SETTINGS.stencilFolder).toBe("Stencils");
    expect(mergeSettings({ stencilFolder: "Design/Stencils/" }).stencilFolder).toBe("Design/Stencils");
    for (const bad of [undefined, 3, "", "../x", "/abs"]) expect(mergeStencilFolder(bad)).toBe("Stencils");
  });
});

describe("diagramEditorLayout", () => {
  it("is beside by default, and only accepts the two layouts from data.json", () => {
    expect(DEFAULT_SETTINGS.diagramEditorLayout).toBe("beside");
    expect(mergeSettings(null).diagramEditorLayout).toBe("beside");
    expect(mergeSettings({ diagramEditorLayout: "below" }).diagramEditorLayout).toBe("below");
    expect(mergeSettings({ diagramEditorLayout: "beside" }).diagramEditorLayout).toBe("beside");
    for (const bad of ["above", "", 1, null, ["below"], {}]) expect(mergeSettings({ diagramEditorLayout: bad }).diagramEditorLayout, JSON.stringify(bad)).toBe("beside");
  });
});

describe("diagramEditorSplit", () => {
  it("is half in each layout by default", () => {
    expect(DEFAULT_SETTINGS.diagramEditorSplit).toEqual({ beside: 0.5, below: 0.5 });
    expect(mergeSettings(null).diagramEditorSplit).toEqual({ beside: 0.5, below: 0.5 });
  });
  it("keeps valid shares, keeps each layout apart, and limits the ones that are too small or large", () => {
    expect(mergeSettings({ diagramEditorSplit: { beside: 0.3, below: 0.7 } }).diagramEditorSplit).toEqual({ beside: 0.3, below: 0.7 });
    expect(mergeSettings({ diagramEditorSplit: { beside: 0.3 } }).diagramEditorSplit).toEqual({ beside: 0.3, below: 0.5 });
    expect(mergeSettings({ diagramEditorSplit: { beside: 0, below: 5 } }).diagramEditorSplit).toEqual({ beside: 0.15, below: 0.85 });
  });
  it("takes half for anything that is not a number, or not an object", () => {
    expect(mergeSettings({ diagramEditorSplit: { beside: "0.3", below: null } }).diagramEditorSplit).toEqual({ beside: 0.5, below: 0.5 });
    for (const bad of ["0.3", 0.3, null, [0.3, 0.4], true]) expect(mergeSettings({ diagramEditorSplit: bad }).diagramEditorSplit, JSON.stringify(bad)).toEqual({ beside: 0.5, below: 0.5 });
  });
});
