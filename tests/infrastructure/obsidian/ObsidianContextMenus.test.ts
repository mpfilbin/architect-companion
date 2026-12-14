import { beforeEach, describe, expect, it, vi } from "vitest";
import { menus, resetObsidianStandIn } from "obsidian";
import { ObsidianContextMenus } from "../../../src/infrastructure/obsidian/ObsidianContextMenus";

beforeEach(() => resetObsidianStandIn());

describe("The Obsidian context menus", () => {
  describe("when shown a menu", () => {
    const shown = () => {
      const rename = vi.fn();
      const remove = vi.fn();
      new ObsidianContextMenus().show({ x: 12, y: 34 }, [
        { label: "Rename…", icon: "pencil", run: rename },
        { label: "Delete…", icon: "trash-2", warning: true, run: remove },
      ]);
      return { menu: menus.at(-1)!, rename, remove };
    };

    it("opens at the pointer", () => {
      expect(shown().menu.position).toEqual({ x: 12, y: 34 });
    });

    it("lists the entries in order", () => {
      expect(shown().menu.items.map((item) => item.title)).toEqual(["Rename…", "Delete…"]);
    });

    it("gives each its icon", () => {
      expect(shown().menu.items.map((item) => item.icon)).toEqual(["pencil", "trash-2"]);
    });

    it("marks only the destructive one as a warning", () => {
      expect(shown().menu.items.map((item) => item.warning)).toEqual([false, true]);
    });

    it("runs the entry that is clicked", () => {
      const { menu, rename, remove } = shown();
      menu.items[1].run();
      expect([rename.mock.calls.length, remove.mock.calls.length]).toEqual([0, 1]);
    });
  });

  describe("when shown a menu bar's menu", () => {
    const shown = (onhide?: () => void) => {
      new ObsidianContextMenus().show({ x: 0, y: 0 }, [
        { label: "Rename…", run: vi.fn() },
        "separator",
        { label: "Sort", checked: true, run: vi.fn() },
        { label: "Export", disabled: true, run: vi.fn() },
      ], onhide);
      return menus.at(-1)!;
    };

    it("draws a line for a separator", () => {
      expect(shown().items.map((item) => item.separator)).toEqual([false, true, false, false]);
    });

    it("ticks a checked entry and leaves the rest alone", () => {
      expect(shown().items.filter((item) => !item.separator).map((item) => item.checked)).toEqual([null, true, null]);
    });

    it("greys out a disabled entry", () => {
      expect(shown().items.filter((item) => !item.separator).map((item) => item.disabled)).toEqual([false, false, true]);
    });

    it("leaves out the icon of an entry without one", () => {
      expect(shown().items[0].icon).toBe("");
    });

    it("tells when the menu goes away", () => {
      const onhide = vi.fn();
      shown(onhide).hide();
      expect(onhide).toHaveBeenCalledTimes(1);
    });
  });
});
