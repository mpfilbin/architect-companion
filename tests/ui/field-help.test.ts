// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createdSettings, resetObsidianStandIn, Setting, settingNamed } from "obsidian";
import { ADR_SECTIONS } from "../../src/domain/adr";
import { CHARACTERISTICS } from "../../src/domain/catalog";
import { newBlock } from "../../src/domain/architecture";
import { blankTransition } from "../../src/domain/roadmap";
import { TransitionModal } from "../../src/infrastructure/obsidian/TransitionModal";
import { BlockModal } from "../../src/infrastructure/obsidian/BlockModal";
import { addHelpIcon } from "../../src/ui/components/help";
import { fieldHelp } from "../../src/infrastructure/obsidian/field-help";
import { ExportDiagramModal } from "../../src/infrastructure/obsidian/ExportDiagramModal";
import { NewDiagramModal } from "../../src/infrastructure/obsidian/NewDiagramModal";
import { FIELD_HELP } from "../../src/ui/field-help";
import { EditDetailsModal } from "../../src/infrastructure/obsidian/EditDetailsModal";
import { ExportFormatModal } from "../../src/infrastructure/obsidian/ExportFormatModal";
import { RecordingIcons } from "../support/doubles/RecordingIcons";
import { InitProjectModal } from "../../src/infrastructure/obsidian/InitProjectModal";
import { NewFolderModal } from "../../src/infrastructure/obsidian/NewFolderModal";
import { NewProjectModal } from "../../src/infrastructure/obsidian/NewProjectModal";
import { NewNoteModal } from "../../src/infrastructure/obsidian/NewNoteModal";
import { AddCharacteristicModal } from "../../src/infrastructure/obsidian/AddCharacteristicModal";
import { ExportReportModal } from "../../src/infrastructure/obsidian/ExportReportModal";
import { chooseImportMode } from "../../src/infrastructure/obsidian/ImportModeModal";
import { NewSketchModal } from "../../src/infrastructure/obsidian/NewSketchModal";
import { StencilGroupModal } from "../../src/infrastructure/obsidian/StencilGroupModal";
import { StencilNameModal } from "../../src/infrastructure/obsidian/StencilNameModal";
import DateField from "../../src/ui/components/DateField.svelte";
import { expectHelpIcon, expectSettingHelped } from "../support/field-help";
import { render } from "../support/svelte";
import { makeApp } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("The field help texts", () => {
  const entries = Object.entries(FIELD_HELP);

  it.each(entries)("%s is a full sentence", (_key, text) => {
    expect(text.length).toBeGreaterThan(30);
  });

  it.each(entries)("%s ends with a full stop", (_key, text) => {
    expect(text).toMatch(/[.)]$/);
  });

  it.each(ADR_SECTIONS.map((section) => `decision.${section.key}`))("cover the decision section %s, which is looked up by key", (key) => {
    expect(FIELD_HELP).toHaveProperty(key);
  });

  it.each(["source", "stimulus", "environment", "response", "measure"].map((key) => `quality.${key}`))("cover the quality scenario field %s", (key) => {
    expect(FIELD_HELP).toHaveProperty(key);
  });
});

describe("A help icon", () => {
  it("is a focusable (?) with the text as tooltip and accessible name", () => {
    expectHelpIcon(addHelpIcon(new RecordingIcons(), document.createElement("div"), "What this field collects."));
  });

  describe("when it is clicked inside a label", () => {
    const clicked = () => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      const onclick = vi.fn();
      input.addEventListener("click", onclick);
      label.append(input);
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      addHelpIcon(new RecordingIcons(), label, "Help.").dispatchEvent(event);
      return { event, onclick };
    };

    it("is kept from its default action", () => {
      expect(clicked().event.defaultPrevented).toBe(true);
    });

    it("does not pass the click to the field the label belongs to", () => {
      expect(clicked().onclick).not.toHaveBeenCalled();
    });
  });

  describe("on a form field", () => {
    const field = () => render(DateField, { label: "Date", help: "decision.date", name: "date" });

    it("gives the field its help as a description", () => {
      expect(field().querySelector<HTMLInputElement>("input")!.getAttribute("aria-description")).toBe(FIELD_HELP["decision.date"]);
    });

    it("leaves the field's name as its label alone", () => {
      expect(field().querySelector("label")!.textContent?.trim()).toBe("Date");
    });

    it("hides the icon from assistive technology", () => {
      expect(field().querySelector(".ac-help-icon")!.getAttribute("aria-hidden")).toBe("true");
    });

    it("takes the icon out of the tab order", () => {
      expect(field().querySelector(".ac-help-icon")!.getAttribute("tabindex")).toBeNull();
    });

    describe("when the icon is clicked on a date field", () => {
      const clicked = () => {
        const target = field();
        const showPicker = vi.fn();
        target.querySelector<HTMLInputElement>("input")!.showPicker = showPicker;
        const event = new MouseEvent("click", { bubbles: true, cancelable: true });
        target.querySelector(".ac-help-icon")!.dispatchEvent(event);
        return { event, showPicker };
      };

      it("is kept from its default action", () => {
        expect(clicked().event.defaultPrevented).toBe(true);
      });

      it("does not open the calendar", () => {
        expect(clicked().showPicker).not.toHaveBeenCalled();
      });
    });
  });

  describe("on a Setting row", () => {
    const row = () => fieldHelp(new Setting(document.createElement("div")).setName("Name"), "project.name");

    it("keeps the row's name", () => {
      expect(row().nameEl.textContent).toBe("Name");
    });

    it("marks the row as a helped field", () => {
      expectSettingHelped(row());
    });

    it("has the help text as its tooltip", () => {
      expect(row().nameEl.querySelector(".ac-help-icon")!.getAttribute("data-tooltip")).toBe(FIELD_HELP["project.name"]);
    });
  });
});

/** Every field row of the open dialog has help, and its action rows (the given names) do not. */
function expectDialog(fields: string[], actions: string[]): void {
  for (const name of fields) expectSettingHelped(settingNamed(name));
  for (const name of actions) expect(settingNamed(name).settingEl.querySelector(".ac-help-icon"), name).toBeNull();
  expect(createdSettings.filter((s) => s.settingEl.classList.contains("ac-setting-field")).length).toBe(fields.length);
}

const app = () => makeApp().app;
const block = (name: string, id: string) => newBlock({ name, kind: "Layer", responsibility: "" }, id);
const formats = [{ id: "svg", label: "SVG" }];

describe("A dialog's fields", () => {
  const dialogs: [string, () => unknown, string[], string[]][] = [
    ["New project", () => new NewProjectModal(app(), vi.fn(), vi.fn()).open(), ["Name", "Description", "Location"], ["Create"]],
    ["Initialize project", () => new InitProjectModal(app(), "Systems/Billing", vi.fn(), vi.fn()).open(), ["Name", "Description"], ["Initialize"]],
    ["Edit details", () => new EditDetailsModal(app(), { name: "A", description: "B" }, vi.fn()).open(), ["Name", "Description"], ["Save"]],
    ["Building block", () => new BlockModal(app(), { mode: "edit", block: block("API", "b1"), kinds: ["Layer"], others: [block("DB", "b2")], onsubmit: vi.fn() }).open(), ["Name", "Kind", "Domain", "State", "What changes", "Responsibility", "Technology"], ["Save", "DB"]],
    ["Transition", () => new TransitionModal(app(), { mode: "add", transition: blankTransition([]), onsubmit: vi.fn() }).open(), ["Name", "Timing", "Description"], ["Add"]],
    ["Add characteristic", () => new AddCharacteristicModal(app(), CHARACTERISTICS.slice(0, 2), vi.fn()).open(), ["Characteristic"], ["Add"]],
    ["New diagram", () => new NewDiagramModal(app(), vi.fn()).open(), ["Name", "Syntax", "Starter"], ["Create"]],
    ["New sketch", () => new NewSketchModal(app(), vi.fn()).open(), ["Name"], ["Create"]],
    ["New sketch, with folders", () => new NewSketchModal(app(), vi.fn(), { folders: ["Payments"] }).open(), ["Name", "Folder"], ["Create"]],
    ["New note", () => new NewNoteModal(app(), vi.fn()).open(), ["Name", "Template"], ["Create"]],
    ["New folder", () => new NewFolderModal(app(), ["Payments"], vi.fn()).open(), ["Name", "Inside"], ["Create"]],
    ["Export diagram", () => new ExportDiagramModal(app(), "mermaid", vi.fn()).open(), ["Format"], ["Export"]],
    ["Export sketch", () => new ExportFormatModal(app(), { title: "Export sketch", formats, help: "sketch.format", onsubmit: vi.fn() }).open(), ["Format"], ["Export"]],
    ["Export report", () => new ExportReportModal(app(), { pdfAvailable: true, onsubmit: vi.fn() }).open(), ["Format"], ["Export"]],
    ["Save as stencil", () => new StencilGroupModal(app(), { title: "Save as stencil", groups: ["Mine"], defaultGroup: "Mine", askName: true, submitText: "Save", onsubmit: vi.fn() }).open(), ["Name", "Group", "Existing group"], ["Save"]],
    ["Rename stencil", () => new StencilNameModal(app(), { title: "Rename stencil", label: "Name", value: "A", submitText: "Rename", onsubmit: vi.fn() }).open(), ["Name"], ["Rename"]],
    ["Import library", () => void chooseImportMode(app(), { shapesAvailable: true, suggestion: { mode: "pictures", reason: "Because." } }), ["Import as"], ["Import"]],
  ];

  it.each(dialogs)("all have help in the %s dialog, and its actions do not", (_name, open, fields, actions) => {
    open();
    expectDialog(fields, actions);
  });

  describe("where saving outside the vault can work", () => {
    const outside: [string, () => unknown][] = [
      ["Export diagram", () => new ExportDiagramModal(app(), "mermaid", vi.fn(), true).open()],
      ["Export sketch", () => new ExportFormatModal(app(), { title: "Export sketch", formats, help: "sketch.format", saveOutside: true, onsubmit: vi.fn() }).open()],
      ["Export report", () => new ExportReportModal(app(), { pdfAvailable: true, saveOutside: true, onsubmit: vi.fn() }).open()],
    ];

    it.each(outside)("has a helped Save to field in the %s dialog", (_name, open) => {
      open();
      expectDialog(["Format", "Save to"], ["Export"]);
    });
  });

  describe("the format fields' help", () => {
    it("explains the Mermaid format for a diagram", () => {
      new ExportDiagramModal(app(), "mermaid", vi.fn()).open();
      expect(settingNamed("Format").nameEl.querySelector(".ac-help-icon")!.getAttribute("data-tooltip")).toBe(FIELD_HELP["diagram.mermaidFormat"]);
    });

    it("explains the sketch format for a sketch", () => {
      new ExportFormatModal(app(), { title: "Export sketch", formats, help: "sketch.format", onsubmit: vi.fn() }).open();
      expect(settingNamed("Format").nameEl.querySelector(".ac-help-icon")!.getAttribute("data-tooltip")).toBe(FIELD_HELP["sketch.format"]);
    });

    it("mentions the Save dialog for the report's destination", () => {
      expect(FIELD_HELP["export.destination"]).toMatch(/Save dialog/);
    });
  });

  describe("the building block dialog's Depends on heading", () => {
    it("has a help icon", () => {
      const modal = new BlockModal(app(), { mode: "edit", block: block("API", "b1"), kinds: ["Layer"], others: [block("DB", "b2")], onsubmit: vi.fn() });
      modal.open();
      expectHelpIcon(modal.contentEl.querySelector("h4 .ac-help-icon"));
    });
  });
});
