// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const dialogs = () => new ObsidianDialogs(makeApp().app);

describe("The Obsidian sketch dialogs", () => {
  describe("when asked for a new sketch", () => {
    it("hands back its name and folder", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().newSketch({ folders: ["Payments"], folder: "Payments", onsubmit });
      settingNamed("Name").texts[0].change("Context");
      await settingNamed("Create").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("Context", "Payments");
    });

    it("stays open while it cannot be created", async () => {
      dialogs().newSketch({ folders: [], folder: "", onsubmit: vi.fn(async () => false) });
      settingNamed("Name").texts[0].change("Context");
      await settingNamed("Create").buttons[0].click();
      expect(modals.at(-1)!.isOpen).toBe(true);
    });
  });

  describe("when asked to export a sketch", () => {
    it("offers SVG and two PNG formats, SVG first", () => {
      dialogs().exportSketch({ saveOutside: false, onsubmit: vi.fn(async () => true) });
      expect([...settingNamed("Format").dropdowns[0].options].map(([id]) => id)).toEqual(["svg", "png", "png-transparent"]);
    });

    it("hands back the format and the project folder by default", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().exportSketch({ saveOutside: false, onsubmit });
      settingNamed("Format").dropdowns[0].change("png");
      await settingNamed("Export").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("png", "project");
    });

    it("offers a place outside the vault only when it can work", () => {
      dialogs().exportSketch({ saveOutside: true, onsubmit: vi.fn(async () => true) });
      expect(() => settingNamed("Save to")).not.toThrow();
    });

    it("offers no such choice otherwise", () => {
      dialogs().exportSketch({ saveOutside: false, onsubmit: vi.fn(async () => true) });
      expect(() => settingNamed("Save to")).toThrow();
    });
  });

  describe("when asked how to import a stencil library", () => {
    const options = { suggestion: { mode: "shapes" as const, reason: "Shapes." }, shapesAvailable: true };

    it("resolves with the chosen mode", async () => {
      const answer = dialogs().chooseStencilImportMode(options);
      settingNamed("Import as").dropdowns[0].change("both");
      await settingNamed("Import").buttons[0].click();
      expect(await answer).toBe("both");
    });

    it("resolves null when it is closed without importing", async () => {
      const answer = dialogs().chooseStencilImportMode(options);
      modals.at(-1)!.close();
      expect(await answer).toBeNull();
    });
  });

  describe("when asked for a stencil name", () => {
    it("starts from the given name and hands back the new one", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().nameStencil({ title: "Rename stencil", label: "Name", value: "Queue", submitText: "Rename", onsubmit });
      expect(settingNamed("Name").texts[0].value).toBe("Queue");
      settingNamed("Name").texts[0].change("Topic");
      await settingNamed("Rename").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("Topic");
    });
  });

  describe("when asked for a stencil group", () => {
    it("hands back the group and the name", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().pickStencilGroup({ title: "Save as stencil", groups: ["A"], defaultGroup: "My stencils", askName: true, submitText: "Save", onsubmit });
      settingNamed("Name").texts[0].change("Order service");
      await settingNamed("Save").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith({ group: "My stencils", name: "Order service" });
    });

    it("asks for no name when it was not asked to", () => {
      dialogs().pickStencilGroup({ title: "Add SVG files", groups: [], defaultGroup: "SVG", askName: false, submitText: "Add", onsubmit: vi.fn(async () => true) });
      expect(() => settingNamed("Name")).toThrow();
    });
  });
});
