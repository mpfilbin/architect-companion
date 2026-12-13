// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { App, modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { chooseImportMode } from "../../../src/infrastructure/obsidian/ImportModeModal";

beforeEach(() => resetObsidianStandIn());

const suggestion = { mode: "shapes" as const, reason: "Mostly diagram shapes, so editable shapes are suggested." };
const choose = (shapesAvailable = true) => chooseImportMode(new App() as never, { suggestion, shapesAvailable });
const modeSelect = () => settingNamed("Import as").dropdowns[0];

describe("Choosing how to import a library", () => {
  describe("when the editor is ready", () => {
    it("is titled Import library", () => {
      choose();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Import library");
    });

    it("offers all three modes", () => {
      choose();
      expect([...modeSelect().options]).toEqual([["pictures", "Pictures (exact look)"], ["shapes", "Editable shapes"], ["both", "Both (switch between them)"]]);
    });

    it("preselects the suggestion", () => {
      choose();
      expect(modeSelect().getValue()).toBe("shapes");
    });

    it("shows the reason for the suggestion", () => {
      choose();
      expect(modals.at(-1)!.contentEl.textContent).toContain("Mostly diagram shapes");
    });

    it("resolves the suggestion when imported unchanged", async () => {
      const choosing = choose();
      await settingNamed("Import").buttons[0].click();
      expect(await choosing).toBe("shapes");
    });

    it.each(["pictures", "both"])("resolves %s when it is chosen", async (mode) => {
      const choosing = choose();
      modeSelect().change(mode);
      await settingNamed("Import").buttons[0].click();
      expect(await choosing).toBe(mode);
    });

    it("resolves null when closed without importing", async () => {
      const choosing = choose();
      modals.at(-1)!.close();
      expect(await choosing).toBeNull();
    });
  });

  describe("when the editor is not ready", () => {
    it("offers only pictures", () => {
      choose(false);
      expect([...modeSelect().options].map(([value]) => value)).toEqual(["pictures"]);
    });

    it("says editable shapes need the editor", () => {
      choose(false);
      expect(modals.at(-1)!.contentEl.textContent).toContain("Editable shapes need the sketch editor to be ready.");
    });

    it("resolves pictures", async () => {
      const choosing = choose(false);
      await settingNamed("Import").buttons[0].click();
      expect(await choosing).toBe("pictures");
    });
  });
});
