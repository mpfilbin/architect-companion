// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createdSettings, resetObsidianStandIn, Setting, settingNamed } from "obsidian";
import { ADR_SECTIONS } from "../../src/domain/adr";
import { CHARACTERISTICS } from "../../src/domain/catalog";
import { newBlock } from "../../src/domain/architecture";
import { blankTransition } from "../../src/domain/roadmap";
import { TransitionModal } from "../../src/ui/roadmap/TransitionModal";
import { BlockModal } from "../../src/ui/architecture/BlockModal";
import { addHelpIcon, fieldHelp } from "../../src/ui/components/help";
import { ExportDiagramModal } from "../../src/ui/diagrams/ExportDiagramModal";
import { NewDiagramModal } from "../../src/ui/diagrams/NewDiagramModal";
import { FIELD_HELP } from "../../src/ui/field-help";
import { EditDetailsModal } from "../../src/ui/modals/EditDetailsModal";
import { ExportFormatModal } from "../../src/ui/modals/ExportFormatModal";
import { InitProjectModal } from "../../src/ui/modals/InitProjectModal";
import { NewFolderModal } from "../../src/ui/modals/NewFolderModal";
import { NewProjectModal } from "../../src/ui/modals/NewProjectModal";
import { NewNoteModal } from "../../src/ui/notes/NewNoteModal";
import { AddCharacteristicModal } from "../../src/ui/quality/AddCharacteristicModal";
import { ExportReportModal } from "../../src/ui/report/ExportReportModal";
import { chooseImportMode } from "../../src/ui/sketches/ImportModeModal";
import { NewSketchModal } from "../../src/ui/sketches/NewSketchModal";
import { StencilGroupModal } from "../../src/ui/sketches/StencilGroupModal";
import { StencilNameModal } from "../../src/ui/sketches/StencilNameModal";
import DateField from "../../src/ui/components/DateField.svelte";
import { expectHelpIcon, expectSettingHelped } from "../support/field-help";
import { render } from "../support/svelte";
import { makeApp } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("FIELD_HELP", () => {
  it("has a full sentence for every field", () => {
    for (const [key, text] of Object.entries(FIELD_HELP)) {
      expect(text.length, key).toBeGreaterThan(30);
      expect(text, key).toMatch(/[.)]$/);
    }
  });

  it("covers every ADR section and quality scenario field, which are looked up by key", () => {
    for (const section of ADR_SECTIONS) expect(FIELD_HELP).toHaveProperty(`decision.${section.key}`);
    for (const key of ["source", "stimulus", "environment", "response", "measure"]) expect(FIELD_HELP).toHaveProperty(`quality.${key}`);
  });
});

describe("help icons", () => {
  it("adds a focusable (?) icon with the text as tooltip and accessible name", () => {
    const parent = document.createElement("div");
    expectHelpIcon(addHelpIcon(parent, "What this field collects."));
  });

  it("does not pass a click on the icon to the field its label belongs to", () => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const onclick = vi.fn();
    input.addEventListener("click", onclick);
    label.append(input);
    const icon = addHelpIcon(label, "Help.");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    icon.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onclick).not.toHaveBeenCalled();
  });

  it("gives a form field its help as a description, so the field's name is its label alone", () => {
    const target = render(DateField, { label: "Date", help: "decision.date", name: "date" });
    const input = target.querySelector<HTMLInputElement>("input")!;
    const label = target.querySelector("label")!;
    expect(input.getAttribute("aria-description")).toBe(FIELD_HELP["decision.date"]);
    expect(label.textContent?.trim()).toBe("Date");
    const icon = label.querySelector<HTMLElement>(".ac-help-icon")!;
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.getAttribute("tabindex")).toBeNull();
  });

  it("does not open the calendar when the help icon of a date field is clicked", () => {
    const target = render(DateField, { label: "Date", help: "decision.date", name: "date" });
    const input = target.querySelector<HTMLInputElement>("input")!;
    const showPicker = vi.fn();
    input.showPicker = showPicker;
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    target.querySelector(".ac-help-icon")!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(showPicker).not.toHaveBeenCalled();
  });

  it("marks a Setting row as a field, keeping its name", () => {
    const setting = fieldHelp(new Setting(document.createElement("div")).setName("Name"), "project.name");
    expect(setting.nameEl.textContent).toBe("Name");
    expectSettingHelped(setting);
    expect(setting.nameEl.querySelector(".ac-help-icon")!.getAttribute("data-tooltip")).toBe(FIELD_HELP["project.name"]);
  });
});

/** Every field row of the open dialog has help, and its action rows (the given names) do not. */
function expectDialog(fields: string[], actions: string[]): void {
  for (const name of fields) expectSettingHelped(settingNamed(name));
  for (const name of actions) expect(settingNamed(name).settingEl.querySelector(".ac-help-icon"), name).toBeNull();
  expect(createdSettings.filter((s) => s.settingEl.classList.contains("ac-setting-field")).length).toBe(fields.length);
}

describe("dialogs", () => {
  it("new project, initialize project and edit details", () => {
    const { app } = makeApp();
    new NewProjectModal(app, vi.fn()).open();
    expectDialog(["Name", "Description", "Location"], ["Create"]);
    resetObsidianStandIn();
    new InitProjectModal(app, "Systems/Billing", vi.fn()).open();
    expectDialog(["Name", "Description"], ["Initialize"]);
    resetObsidianStandIn();
    new EditDetailsModal(app, { name: "A", description: "B" }, vi.fn()).open();
    expectDialog(["Name", "Description"], ["Save"]);
  });

  it("building block, including the Depends on heading", () => {
    const { app } = makeApp();
    const block = newBlock({ name: "API", kind: "Layer", responsibility: "" }, "b1");
    const other = newBlock({ name: "DB", kind: "Layer", responsibility: "" }, "b2");
    const modal = new BlockModal(app, { mode: "edit", block, kinds: ["Layer"], others: [other], onsubmit: vi.fn() });
    modal.open();
    expectDialog(["Name", "Kind", "Domain", "State", "What changes", "Responsibility", "Technology"], ["Save", "DB"]);
    expectHelpIcon(modal.contentEl.querySelector("h4 .ac-help-icon"));
  });

  it("transition", () => {
    const { app } = makeApp();
    new TransitionModal(app, { mode: "add", transition: blankTransition([]), onsubmit: vi.fn() }).open();
    expectDialog(["Name", "Timing", "Description"], ["Add"]);
  });

  it("add characteristic, new diagram and new sketch", () => {
    const { app } = makeApp();
    new AddCharacteristicModal(app, CHARACTERISTICS.slice(0, 2), vi.fn()).open();
    expectDialog(["Characteristic"], ["Add"]);
    resetObsidianStandIn();
    new NewDiagramModal(app, vi.fn()).open();
    expectDialog(["Name", "Syntax", "Starter"], ["Create"]);
    resetObsidianStandIn();
    new NewSketchModal(app, vi.fn()).open();
    expectDialog(["Name"], ["Create"]);
    resetObsidianStandIn();
    new NewNoteModal(app, vi.fn()).open();
    expectDialog(["Name", "Template"], ["Create"]);
    resetObsidianStandIn();
    new NewFolderModal(app, ["Payments"], vi.fn()).open();
    expectDialog(["Name", "Inside"], ["Create"]);
    resetObsidianStandIn();
    new NewSketchModal(app, vi.fn(), { folders: ["Payments"] }).open();
    expectDialog(["Name", "Folder"], ["Create"]);
  });

  it("export formats for diagrams, sketches and the report", () => {
    const { app } = makeApp();
    new ExportDiagramModal(app, "mermaid", vi.fn()).open();
    expectDialog(["Format"], ["Export"]);
    expect(settingNamed("Format").nameEl.querySelector(".ac-help-icon")!.getAttribute("data-tooltip")).toBe(FIELD_HELP["diagram.mermaidFormat"]);
    resetObsidianStandIn();
    new ExportFormatModal(app, { title: "Export sketch", formats: [{ id: "svg", label: "SVG" }], help: "sketch.format", onsubmit: vi.fn() }).open();
    expectDialog(["Format"], ["Export"]);
    expect(settingNamed("Format").nameEl.querySelector(".ac-help-icon")!.getAttribute("data-tooltip")).toBe(FIELD_HELP["sketch.format"]);
    resetObsidianStandIn();
    new ExportReportModal(app, { pdfAvailable: true, onsubmit: vi.fn() }).open();
    expectDialog(["Format"], ["Export"]);
    expect(FIELD_HELP["export.destination"]).toMatch(/Save dialog/);
  });

  it("stencil dialogs: save, rename and import", () => {
    const { app } = makeApp();
    new StencilGroupModal(app, { title: "Save as stencil", groups: ["Mine"], defaultGroup: "Mine", askName: true, submitText: "Save", onsubmit: vi.fn() }).open();
    expectDialog(["Name", "Group", "Existing group"], ["Save"]);
    resetObsidianStandIn();
    new StencilNameModal(app, { title: "Rename stencil", label: "Name", value: "A", submitText: "Rename", onsubmit: vi.fn() }).open();
    expectDialog(["Name"], ["Rename"]);
    resetObsidianStandIn();
    void chooseImportMode(app, { shapesAvailable: true, suggestion: { mode: "pictures", reason: "Because." } });
    expectDialog(["Import as"], ["Import"]);
  });

  it("offers a helped Save to field only where saving outside the vault can work", () => {
    const { app } = makeApp();
    new ExportDiagramModal(app, "mermaid", vi.fn(), true).open();
    expectDialog(["Format", "Save to"], ["Export"]);
    resetObsidianStandIn();
    new ExportFormatModal(app, { title: "Export sketch", formats: [{ id: "svg", label: "SVG" }], help: "sketch.format", saveOutside: true, onsubmit: vi.fn() }).open();
    expectDialog(["Format", "Save to"], ["Export"]);
    resetObsidianStandIn();
    new ExportReportModal(app, { pdfAvailable: true, saveOutside: true, onsubmit: vi.fn() }).open();
    expectDialog(["Format", "Save to"], ["Export"]);
  });
});
