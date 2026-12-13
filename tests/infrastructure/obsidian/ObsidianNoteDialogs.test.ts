// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { NOTE_TEMPLATES } from "../../../src/domain/notes";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const dialogs = () => new ObsidianDialogs(makeApp().app);
const file = (path: string) => ({ path, name: path.split("/").at(-1)!, basename: "", extension: "md", mtime: 0 });

describe("The Obsidian note dialogs", () => {
  describe("when asked for a new note", () => {
    it("hands back its name, template and folder", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().newNote({ folders: ["Sync"], folder: "Sync", onsubmit });
      settingNamed("Name").texts[0].change("Kickoff");
      await settingNamed("Create").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("Kickoff", NOTE_TEMPLATES[0].id, "Sync");
    });

    it("stays open while it cannot be created", async () => {
      dialogs().newNote({ folders: [], folder: "", onsubmit: vi.fn(async () => false) });
      settingNamed("Name").texts[0].change("Kickoff");
      await settingNamed("Create").buttons[0].click();
      expect(modals.at(-1)!.isOpen).toBe(true);
    });
  });

  describe("when asked which note to link", () => {
    it("offers the files without their extension", () => {
      dialogs().linkNote({ files: [file("Team/Weekly.md")], onchoose: vi.fn() });
      expect((modals.at(-1) as unknown as { getItems(): unknown[]; getItemText(item: unknown): string }).getItemText(file("Team/Weekly.md"))).toBe("Team/Weekly");
    });

    it("hands back the chosen file", () => {
      const onchoose = vi.fn();
      dialogs().linkNote({ files: [file("Team/Weekly.md"), file("Team/Retro.md")], onchoose });
      (modals.at(-1) as unknown as { choose(text: string): void }).choose("Team/Retro");
      expect(onchoose).toHaveBeenCalledWith(file("Team/Retro.md"));
    });
  });

  describe("when asked for the project's details", () => {
    it("starts from the current name and description", () => {
      dialogs().editDetails({ current: { name: "Payments", description: "Money" }, onsubmit: vi.fn(async () => true) });
      expect([settingNamed("Name").texts[0].value, settingNamed("Description").textAreas[0].value]).toEqual(["Payments", "Money"]);
    });

    it("hands back what was typed", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().editDetails({ current: { name: "Payments", description: "" }, onsubmit });
      settingNamed("Name").texts[0].change("Ledger");
      await settingNamed("Save").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("Ledger", "");
    });
  });

  describe("when asked for a new diagram", () => {
    it("hands back its name, folder, syntax and starter", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().newDiagram({ folders: ["Payments"], folder: "Payments", onsubmit });
      settingNamed("Name").texts[0].change("Checkout");
      await settingNamed("Create").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("Checkout", expect.any(String), expect.any(String), "Payments");
    });

    it("stays open while it cannot be created", async () => {
      dialogs().newDiagram({ folders: [], folder: "", onsubmit: vi.fn(async () => false) });
      settingNamed("Name").texts[0].change("Checkout");
      await settingNamed("Create").buttons[0].click();
      expect(modals.at(-1)!.isOpen).toBe(true);
    });
  });

  describe("when asked which format to export a diagram in", () => {
    const formats = () => [...settingNamed("Format").dropdowns[0].options.keys()];

    it("offers a transparent PNG for Mermaid", () => {
      dialogs().exportDiagram({ type: "mermaid", saveOutside: false, onsubmit: vi.fn(async () => true) });
      expect(formats()).toEqual(["png", "png-transparent", "svg"]);
    });

    it("offers SVG and PNG for the Kroki types", () => {
      dialogs().exportDiagram({ type: "plantuml", saveOutside: false, onsubmit: vi.fn(async () => true) });
      expect(formats()).toEqual(["svg", "png"]);
    });

    it("hands back the format and where to save it", async () => {
      const onsubmit = vi.fn(async () => true);
      dialogs().exportDiagram({ type: "plantuml", saveOutside: true, onsubmit });
      settingNamed("Save to").dropdowns[0].change("outside");
      await settingNamed("Export").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("svg", "outside");
    });

    it("offers no place to save when saving outside cannot work", () => {
      dialogs().exportDiagram({ type: "plantuml", saveOutside: false, onsubmit: vi.fn(async () => true) });
      expect(() => settingNamed("Save to")).toThrow();
    });
  });
});
