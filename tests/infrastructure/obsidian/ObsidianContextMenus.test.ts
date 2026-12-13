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
});
