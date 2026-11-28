import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, MAX_RECENT_PROJECTS, addRecent, mergeSettings, removeRecent } from "../src/settings";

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
