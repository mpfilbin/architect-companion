// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const dialogs = () => new ObsidianDialogs(makeApp().app);
const textOf = (name: string) => settingNamed(name).texts[0];

describe("The Obsidian folder dialogs", () => {
  describe("when asked where to move an item", () => {
    it("titles the dialog as asked", () => {
      dialogs().moveItem({ title: "Move sketch", fileName: "a.tldr", folders: ["A"], onsubmit: vi.fn() });
      expect(modals.at(-1)!.titleEl.textContent).toBe("Move sketch");
    });

    it("hands back the chosen folder", async () => {
      const onsubmit = vi.fn();
      dialogs().moveItem({ title: "Move sketch", fileName: "a.tldr", folders: ["A", "B"], onsubmit });
      settingNamed("Move to").dropdowns[0].change("B");
      await settingNamed("Move").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("B");
    });
  });

  describe("when asked for a new folder", () => {
    it("hands back where it goes and its name", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().newFolder({ folders: ["A"], parent: "A", exportsReserved: true, onsubmit });
      textOf("Name").change("inner");
      await settingNamed("Create").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("A", "inner");
    });

    it("marks the reserved name as unusable at the top level when it is reserved", () => {
      dialogs().newFolder({ folders: [], parent: "", exportsReserved: true, onsubmit: vi.fn(async () => true) });
      textOf("Name").change("exports");
      expect(settingNamed("Name").texts[0].inputEl.getAttribute("aria-invalid")).toBe("true");
    });

    it("does not mark that name when it is not reserved", () => {
      dialogs().newFolder({ folders: [], parent: "", exportsReserved: false, onsubmit: vi.fn(async () => true) });
      textOf("Name").change("exports");
      expect(settingNamed("Name").texts[0].inputEl.getAttribute("aria-invalid")).toBe("false");
    });
  });

  describe("when asked for a folder's new name", () => {
    it("starts from its current name", () => {
      dialogs().renameFolder({ folder: "A/inner", exportsReserved: true, onsubmit: vi.fn(async () => true) });
      expect(textOf("Name").value).toBe("inner");
    });

    it("hands back the new name", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().renameFolder({ folder: "A/inner", exportsReserved: true, onsubmit });
      textOf("Name").change("deeper");
      await settingNamed("Rename").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("deeper");
    });
  });

  describe("when asked for an item's new name", () => {
    it("names the kind of item in the title", () => {
      dialogs().renameItem({ noun: "note", title: "Sync", onsubmit: vi.fn(async () => true) });
      expect(modals.at(-1)!.titleEl.textContent).toBe("Rename note");
    });

    it("starts from its current title", () => {
      dialogs().renameItem({ noun: "note", title: "Sync", onsubmit: vi.fn(async () => true) });
      expect(textOf("Name").value).toBe("Sync");
    });

    it("hands back the new title", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().renameItem({ noun: "note", title: "Sync", onsubmit });
      textOf("Name").change("Platform sync");
      await settingNamed("Rename").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("Platform sync");
    });

    it("marks a title the caller rules out as unusable", () => {
      dialogs().renameItem({ noun: "note", title: "Sync", isValid: (value) => value !== "bad", onsubmit: vi.fn(async () => true) });
      textOf("Name").change("bad");
      expect(settingNamed("Name").texts[0].inputEl.getAttribute("aria-invalid")).toBe("true");
    });
  });
});
