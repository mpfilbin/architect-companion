// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed, Setting, type App } from "obsidian";
import { newBlock } from "../../../src/domain/architecture";
import { CHARACTERISTICS } from "../../../src/domain/catalog";
import { blankTransition } from "../../../src/domain/roadmap";
import { BlockModal } from "../../../src/ui/architecture/BlockModal";
import { NewDiagramModal } from "../../../src/ui/diagrams/NewDiagramModal";
import { ConfirmModal } from "../../../src/ui/modals/ConfirmModal";
import { EditDetailsModal } from "../../../src/ui/modals/EditDetailsModal";
import { ExportFormatModal } from "../../../src/ui/modals/ExportFormatModal";
import { FormModal } from "../../../src/ui/modals/FormModal";
import { InitProjectModal } from "../../../src/ui/modals/InitProjectModal";
import { NewFolderModal } from "../../../src/ui/modals/NewFolderModal";
import { NewProjectModal } from "../../../src/ui/modals/NewProjectModal";
import { NewNoteModal } from "../../../src/ui/notes/NewNoteModal";
import { AddCharacteristicModal } from "../../../src/ui/quality/AddCharacteristicModal";
import { ExportReportModal } from "../../../src/ui/report/ExportReportModal";
import { TransitionModal } from "../../../src/ui/roadmap/TransitionModal";
import { chooseImportMode } from "../../../src/ui/sketches/ImportModeModal";
import { NewSketchModal } from "../../../src/ui/sketches/NewSketchModal";
import { StencilGroupModal } from "../../../src/ui/sketches/StencilGroupModal";
import { StencilNameModal } from "../../../src/ui/sketches/StencilNameModal";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

type Pressable = { scope: { press(key: string, event: KeyboardEvent): unknown }; contentEl: HTMLElement };

/** Presses Enter where `target` has the focus, and says what the dialog answered: false when it dealt with the key. */
function enter(modal: unknown, target?: HTMLElement, init: KeyboardEventInit = {}): unknown {
  const { scope, contentEl } = modal as Pressable;
  const where = target ?? contentEl;
  let answer: unknown;
  where.addEventListener("keydown", (event) => (answer = scope.press("Enter", event)), { once: true });
  where.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...init }));
  return answer;
}

class Probe extends FormModal {
  submitted = vi.fn();
  onOpen(): void {
    new Setting(this.contentEl).setName("Name").addText(() => {});
    new Setting(this.contentEl).setName("Go").addButton((button) => button.setButtonText("Go").setCta().onClick(this.submitted));
  }
}

describe("FormModal", () => {
  const open = () => {
    const modal = new Probe(makeApp().app);
    modal.open();
    return modal;
  };
  const add = (modal: Probe, tag: string) => {
    const el = document.createElement(tag);
    modal.contentEl.appendChild(el);
    return el;
  };

  it("presses the main button when Enter is pressed in a field, and keeps the key from the field", () => {
    const modal = open();
    expect(enter(modal, add(modal, "input"))).toBe(false);
    expect(modal.submitted).toHaveBeenCalledTimes(1);
  });

  it("submits from a field's help icon, which is not a button, as Obsidian focuses it first", () => {
    const modal = open();
    const icon = add(modal, "span");
    icon.setAttribute("role", "img");
    icon.tabIndex = 0;
    expect(enter(modal, icon)).toBe(false);
    expect(modal.submitted).toHaveBeenCalledTimes(1);
  });

  it("leaves Enter alone in a text area, where it starts a new line", () => {
    const modal = open();
    expect(enter(modal, add(modal, "textarea"))).toBe(true);
    expect(modal.submitted).not.toHaveBeenCalled();
  });

  it("leaves Enter to a drop-down list, a button or a link", () => {
    const modal = open();
    for (const tag of ["select", "button", "a"]) expect(enter(modal, add(modal, tag)), tag).toBe(true);
    const inner = document.createElement("span");
    add(modal, "button").appendChild(inner);
    expect(enter(modal, inner)).toBe(true);
    expect(modal.submitted).not.toHaveBeenCalled();
  });

  it("ignores a key held down, and one that is choosing a character with an input method", () => {
    const modal = open();
    expect(enter(modal, add(modal, "input"), { repeat: true })).toBe(true);
    expect(enter(modal, add(modal, "input"), { isComposing: true })).toBe(true);
    expect(modal.submitted).not.toHaveBeenCalled();
  });

  it("does nothing while the main button is disabled", () => {
    const modal = open();
    settingNamed("Go").buttons[0].setDisabled(true);
    expect(enter(modal, add(modal, "input"))).toBe(true);
    expect(modal.submitted).not.toHaveBeenCalled();
  });

  it("does nothing in a dialog without a main button", () => {
    const modal = new Probe(makeApp().app);
    modal.onOpen = () => void new Setting(modal.contentEl).setName("Stop").addButton((button) => button.setButtonText("Stop").setWarning().onClick(modal.submitted));
    modal.open();
    expect(enter(modal)).toBe(true);
    expect(modal.submitted).not.toHaveBeenCalled();
  });
});

describe("Enter in each dialog", () => {
  const app = (): App => makeApp().app;

  it("saves the project details", async () => {
    const onSubmit = vi.fn(async () => true);
    const modal = new EditDetailsModal(app(), { name: "Ledger", description: "" }, onSubmit);
    modal.open();
    expect(enter(modal)).toBe(false);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledWith("Ledger", ""));
    await vi.waitFor(() => expect(modal.isOpen).toBe(false));
  });

  it("creates a folder", async () => {
    const onsubmit = vi.fn(async () => true);
    const modal = new NewFolderModal(app(), [], onsubmit);
    modal.open();
    settingNamed("Name").texts[0].change("Payments");
    enter(modal);
    await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledWith("", "Payments"));
  });

  it("exports a diagram, sketch or report", async () => {
    const onsubmit = vi.fn(async () => true);
    const format = new ExportFormatModal(app(), { title: "Export sketch", formats: [{ id: "svg", label: "SVG" }], help: "sketch.format", onsubmit });
    format.open();
    enter(format);
    await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledWith("svg", "project"));
    resetObsidianStandIn();
    const report = vi.fn(async () => true);
    const modal = new ExportReportModal(app(), { pdfAvailable: false, onsubmit: report });
    modal.open();
    enter(modal);
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith("md", "project"));
  });

  it("names a stencil, and chooses its group", async () => {
    const onsubmit = vi.fn(async () => true);
    const name = new StencilNameModal(app(), { title: "Rename", label: "Name", value: "Box", submitText: "Rename", onsubmit });
    name.open();
    enter(name);
    await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledWith("Box"));
    resetObsidianStandIn();
    const group = vi.fn(async () => true);
    const modal = new StencilGroupModal(app(), { title: "Add", groups: ["Shapes"], defaultGroup: "Shapes", askName: false, submitText: "Add", onsubmit: group });
    modal.open();
    enter(modal);
    await vi.waitFor(() => expect(group).toHaveBeenCalled());
  });

  it("creates a sketch, a diagram and a note", async () => {
    const sketch = vi.fn(async () => true);
    const a = new NewSketchModal(app(), sketch);
    a.open();
    enter(a);
    await vi.waitFor(() => expect(sketch).toHaveBeenCalled());
    resetObsidianStandIn();
    const diagram = vi.fn(async () => true);
    const b = new NewDiagramModal(app(), diagram);
    b.open();
    enter(b);
    await vi.waitFor(() => expect(diagram).toHaveBeenCalled());
    resetObsidianStandIn();
    const note = vi.fn(async () => true);
    const c = new NewNoteModal(app(), note);
    c.open();
    enter(c);
    await vi.waitFor(() => expect(note).toHaveBeenCalled());
  });

  it("adds or edits a transition and a building block", async () => {
    const onsubmit = vi.fn(async () => true);
    const transition = new TransitionModal(app(), { mode: "add", transition: blankTransition([]), onsubmit });
    transition.open();
    enter(transition);
    await vi.waitFor(() => expect(onsubmit).toHaveBeenCalled());
    resetObsidianStandIn();
    const save = vi.fn(async () => true);
    const block = new BlockModal(app(), { mode: "edit", block: newBlock({ name: "API", kind: "Tier", responsibility: "" }, "b1"), kinds: ["Tier"], others: [], onsubmit: save });
    block.open();
    enter(block);
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: "b1", name: "API" })));
  });

  it("chooses how to import a library", async () => {
    const choice = chooseImportMode(app(), { suggestion: { mode: "pictures", reason: "Looks best." }, shapesAvailable: false });
    enter(modals.at(-1));
    await expect(choice).resolves.toBe("pictures");
  });

  it("adds a characteristic only once its full name is typed", async () => {
    const onadd = vi.fn();
    const modal = new AddCharacteristicModal(app(), CHARACTERISTICS.slice(0, 3), onadd);
    modal.open();
    expect(enter(modal)).toBe(true);
    expect(onadd).not.toHaveBeenCalled();
    settingNamed("Characteristic").searches[0].change(CHARACTERISTICS[0].name);
    expect(enter(modal)).toBe(false);
    expect(onadd).toHaveBeenCalledWith(CHARACTERISTICS[0].id);
  });

  it("starts creating a project, and says what is missing", async () => {
    const modal = new NewProjectModal(app(), vi.fn());
    modal.open();
    enter(modal);
    await vi.waitFor(() => expect(notices).toEqual(["Project name is required"]));
    expect(modal.isOpen).toBe(true);
  });

  it("makes an existing folder a project", async () => {
    const env = makeApp();
    await env.vault.createFolder("Systems");
    const onCreated = vi.fn();
    const modal = new InitProjectModal(env.app, "Systems", onCreated);
    modal.open();
    enter(modal);
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
  });

  it("leaves a confirmation alone, so Enter never deletes anything", () => {
    const onConfirm = vi.fn();
    const modal = new ConfirmModal(app(), { title: "Delete this?", message: "Gone for good.", confirmText: "Delete" }, onConfirm);
    modal.open();
    expect(enter(modal)).toBeUndefined();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(modal.isOpen).toBe(true);
  });
});

describe("a dialog that is still working", () => {
  const app = (): App => makeApp().app;

  /** An `onsubmit` that stays busy until `finish()`, and counts how often it was started. */
  function slow() {
    let finish: (ok: boolean) => void = () => {};
    const onsubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    return { onsubmit, finish: (ok = true) => finish(ok) };
  }

  /** Presses the dialog's main button twice (a double click) and Enter once more, then lets the work finish. */
  async function pressTwice(modal: unknown, work: ReturnType<typeof slow>, expectedCalls = 1) {
    const { contentEl } = modal as { contentEl: HTMLElement };
    const button = () => contentEl.querySelector<HTMLButtonElement>("button.mod-cta")!;
    button().click();
    button().click();
    enter(modal);
    await vi.waitFor(() => expect(work.onsubmit).toHaveBeenCalledTimes(expectedCalls));
    await Promise.resolve();
    expect(work.onsubmit).toHaveBeenCalledTimes(expectedCalls);
    work.finish();
    await vi.waitFor(() => expect((modal as { isOpen: boolean }).isOpen).toBe(false));
  }

  const cases: [string, (onsubmit: (...args: never[]) => Promise<boolean>) => FormModal][] = [
    ["Add transition", (onsubmit) => new TransitionModal(app(), { mode: "add", transition: blankTransition([]), onsubmit: onsubmit as never })],
    ["Add building block", (onsubmit) => new BlockModal(app(), { mode: "edit", block: newBlock({ name: "API", kind: "Tier", responsibility: "" }, "b1"), kinds: ["Tier"], others: [], onsubmit: onsubmit as never })],
    ["Export report", (onsubmit) => new ExportReportModal(app(), { pdfAvailable: false, onsubmit: onsubmit as never })],
    ["Export diagram, sketch", (onsubmit) => new ExportFormatModal(app(), { title: "Export", formats: [{ id: "svg", label: "SVG" }], help: "sketch.format", onsubmit: onsubmit as never })],
    ["New sketch", (onsubmit) => new NewSketchModal(app(), onsubmit as never)],
    ["Save as stencil", (onsubmit) => new StencilGroupModal(app(), { title: "Add", groups: ["Shapes"], defaultGroup: "Shapes", askName: false, submitText: "Add", onsubmit: onsubmit as never })],
    ["Rename stencil", (onsubmit) => new StencilNameModal(app(), { title: "Rename", label: "Name", value: "Box", submitText: "Rename", onsubmit: onsubmit as never })],
    ["Edit project details", (onsubmit) => new EditDetailsModal(app(), { name: "Ledger", description: "" }, onsubmit as never)],
  ];

  for (const [label, make] of cases) {
    it(`runs "${label}" once for a double click and an Enter`, async () => {
      const work = slow();
      const modal = make(work.onsubmit as never);
      modal.open();
      await pressTwice(modal, work);
    });
  }

  it("creates a project once, whatever is pressed while it is being created", async () => {
    const env = makeApp();
    const create = vi.spyOn(ProjectStore, "create");
    let release: () => void = () => {};
    create.mockImplementation(() => new Promise((_resolve, reject) => (release = () => reject(new Error("stop")))));
    const modal = new NewProjectModal(env.app, vi.fn());
    modal.open();
    settingNamed("Name").texts[0].change("Ledger");
    const button = modal.contentEl.querySelector<HTMLButtonElement>("button.mod-cta")!;
    button.click();
    button.click();
    enter(modal);
    await Promise.resolve();
    expect(create).toHaveBeenCalledTimes(1);
    release();
    await vi.waitFor(() => expect(notices).toContain("stop"));
    // Once it has failed the dialog can be tried again.
    button.click();
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    create.mockRestore();
  });

  it("says the report is being exported while it is, and the dialog works again if it fails", async () => {
    const work = slow();
    const modal = new ExportReportModal(app(), { pdfAvailable: false, onsubmit: work.onsubmit });
    modal.open();
    const button = settingNamed("Export").buttons[0];
    button.buttonEl.click();
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    expect(button.text).toBe("Exporting…");
    work.finish(false);
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(button.text).toBe("Export");
    expect(modal.isOpen).toBe(true);
  });
});

