// @vitest-environment jsdom
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed, Setting, type App } from "obsidian";
import { newBlock } from "../../../src/domain/architecture";
import { CHARACTERISTICS } from "../../../src/domain/catalog";
import { blankTransition } from "../../../src/domain/roadmap";
import { BlockModal } from "../../../src/infrastructure/obsidian/BlockModal";
import { NewDiagramModal } from "../../../src/infrastructure/obsidian/NewDiagramModal";
import { ConfirmModal } from "../../../src/infrastructure/obsidian/ConfirmModal";
import { EditDetailsModal } from "../../../src/infrastructure/obsidian/EditDetailsModal";
import { ExportFormatModal } from "../../../src/infrastructure/obsidian/ExportFormatModal";
import { FormModal } from "../../../src/infrastructure/obsidian/FormModal";
import { InitProjectModal } from "../../../src/infrastructure/obsidian/InitProjectModal";
import { NewFolderModal } from "../../../src/infrastructure/obsidian/NewFolderModal";
import { NewProjectModal } from "../../../src/infrastructure/obsidian/NewProjectModal";
import { NewNoteModal } from "../../../src/infrastructure/obsidian/NewNoteModal";
import { AddCharacteristicModal } from "../../../src/infrastructure/obsidian/AddCharacteristicModal";
import { ExportReportModal } from "../../../src/infrastructure/obsidian/ExportReportModal";
import { TransitionModal } from "../../../src/infrastructure/obsidian/TransitionModal";
import { chooseImportMode } from "../../../src/infrastructure/obsidian/ImportModeModal";
import { NewSketchModal } from "../../../src/infrastructure/obsidian/NewSketchModal";
import { StencilGroupModal } from "../../../src/infrastructure/obsidian/StencilGroupModal";
import { StencilNameModal } from "../../../src/infrastructure/obsidian/StencilNameModal";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { projectMaker } from "../../support/projects";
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

const app = (): App => makeApp().app;

describe("The form modal", () => {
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

  describe("when Enter is pressed in a field", () => {
    it("keeps the key from the field", () => {
      const modal = open();
      expect(enter(modal, add(modal, "input"))).toBe(false);
    });

    it("presses the main button", () => {
      const modal = open();
      enter(modal, add(modal, "input"));
      expect(modal.submitted).toHaveBeenCalledTimes(1);
    });
  });

  describe("when Enter is pressed on a field's help icon, which is not a button", () => {
    const icon = (modal: Probe) => {
      const el = add(modal, "span");
      el.setAttribute("role", "img");
      el.tabIndex = 0;
      return el;
    };

    it("keeps the key from the icon, as Obsidian focuses it first", () => {
      const modal = open();
      expect(enter(modal, icon(modal))).toBe(false);
    });

    it("presses the main button", () => {
      const modal = open();
      enter(modal, icon(modal));
      expect(modal.submitted).toHaveBeenCalledTimes(1);
    });
  });

  describe("when Enter is pressed in a text area", () => {
    it("is left alone, as it starts a new line", () => {
      const modal = open();
      expect(enter(modal, add(modal, "textarea"))).toBe(true);
    });

    it("presses nothing", () => {
      const modal = open();
      enter(modal, add(modal, "textarea"));
      expect(modal.submitted).not.toHaveBeenCalled();
    });
  });

  describe("when Enter is pressed on something that deals with it itself", () => {
    it.each(["select", "button", "a"])("leaves it to a %s", (tag) => {
      const modal = open();
      expect(enter(modal, add(modal, tag))).toBe(true);
    });

    it("leaves it to what is inside a button", () => {
      const modal = open();
      const inner = document.createElement("span");
      add(modal, "button").appendChild(inner);
      expect(enter(modal, inner)).toBe(true);
    });

    it("presses nothing", () => {
      const modal = open();
      for (const tag of ["select", "button", "a"]) enter(modal, add(modal, tag));
      expect(modal.submitted).not.toHaveBeenCalled();
    });
  });

  describe("when the key is held down", () => {
    it("is ignored", () => {
      const modal = open();
      expect(enter(modal, add(modal, "input"), { repeat: true })).toBe(true);
    });
  });

  describe("when the key is choosing a character with an input method", () => {
    it("is ignored", () => {
      const modal = open();
      expect(enter(modal, add(modal, "input"), { isComposing: true })).toBe(true);
    });
  });

  describe("when the main button is disabled", () => {
    const disabled = () => {
      const modal = open();
      settingNamed("Go").buttons[0].setDisabled(true);
      return modal;
    };

    it("leaves the key alone", () => {
      const modal = disabled();
      expect(enter(modal, add(modal, "input"))).toBe(true);
    });

    it("presses nothing", () => {
      const modal = disabled();
      enter(modal, add(modal, "input"));
      expect(modal.submitted).not.toHaveBeenCalled();
    });
  });

  describe("when the dialog has no main button", () => {
    const without = () => {
      const modal = new Probe(makeApp().app);
      modal.onOpen = () => void new Setting(modal.contentEl).setName("Stop").addButton((button) => button.setButtonText("Stop").setWarning().onClick(modal.submitted));
      modal.open();
      return modal;
    };

    it("leaves the key alone", () => {
      expect(enter(without())).toBe(true);
    });

    it("presses nothing", () => {
      const modal = without();
      enter(modal);
      expect(modal.submitted).not.toHaveBeenCalled();
    });
  });
});

describe("Enter in each dialog", () => {
  describe("in the project details", () => {
    const opened = () => {
      const onSubmit = vi.fn(async () => true);
      const modal = new EditDetailsModal(app(), { name: "Ledger", description: "" }, onSubmit);
      modal.open();
      return { modal, onSubmit };
    };

    it("deals with the key", () => {
      expect(enter(opened().modal)).toBe(false);
    });

    it("saves them", async () => {
      const { modal, onSubmit } = opened();
      enter(modal);
      await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledWith("Ledger", ""));
    });

    it("closes", async () => {
      const { modal } = opened();
      enter(modal);
      await vi.waitFor(() => expect(modal.isOpen).toBe(false));
    });
  });

  describe("in a new folder", () => {
    it("creates the folder", async () => {
      const onsubmit = vi.fn(async () => true);
      const modal = new NewFolderModal(app(), [], onsubmit);
      modal.open();
      settingNamed("Name").texts[0].change("Payments");
      enter(modal);
      await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledWith("", "Payments"));
    });
  });

  describe("in an export dialog", () => {
    it("exports a diagram or sketch", async () => {
      const onsubmit = vi.fn(async () => true);
      const modal = new ExportFormatModal(app(), { title: "Export sketch", formats: [{ id: "svg", label: "SVG" }], help: "sketch.format", onsubmit });
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledWith("svg", "project"));
    });

    it("exports a report", async () => {
      const onsubmit = vi.fn(async () => true);
      const modal = new ExportReportModal(app(), { pdfAvailable: false, onsubmit });
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledWith("md", "project"));
    });
  });

  describe("in a stencil dialog", () => {
    it("names a stencil", async () => {
      const onsubmit = vi.fn(async () => true);
      const modal = new StencilNameModal(app(), { title: "Rename", label: "Name", value: "Box", submitText: "Rename", onsubmit });
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledWith("Box"));
    });

    it("chooses its group", async () => {
      const onsubmit = vi.fn(async () => true);
      const modal = new StencilGroupModal(app(), { title: "Add", groups: ["Shapes"], defaultGroup: "Shapes", askName: false, submitText: "Add", onsubmit });
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(onsubmit).toHaveBeenCalled());
    });
  });

  describe.each([
    ["a sketch", (onsubmit: never) => new NewSketchModal(app(), onsubmit)],
    ["a diagram", (onsubmit: never) => new NewDiagramModal(app(), onsubmit)],
    ["a note", (onsubmit: never) => new NewNoteModal(app(), onsubmit)],
  ])("when creating %s", (_what, make) => {
    it("creates it", async () => {
      const onsubmit = vi.fn(async () => true);
      const modal = make(onsubmit as never);
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(onsubmit).toHaveBeenCalled());
    });
  });

  describe("in a transition", () => {
    it("adds it", async () => {
      const onsubmit = vi.fn(async () => true);
      const modal = new TransitionModal(app(), { mode: "add", transition: blankTransition([]), onsubmit });
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(onsubmit).toHaveBeenCalled());
    });
  });

  describe("in a building block", () => {
    it("saves it", async () => {
      const onsubmit = vi.fn(async () => true);
      const modal = new BlockModal(app(), { mode: "edit", block: newBlock({ name: "API", kind: "Tier", responsibility: "" }, "b1"), kinds: ["Tier"], others: [], onsubmit });
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledWith(expect.objectContaining({ id: "b1", name: "API" })));
    });
  });

  describe("in the library import choice", () => {
    it("chooses the suggestion", async () => {
      const choice = chooseImportMode(app(), { suggestion: { mode: "pictures", reason: "Looks best." }, shapesAvailable: false });
      enter(modals.at(-1));
      await expect(choice).resolves.toBe("pictures");
    });
  });

  describe("in the add characteristic dialog", () => {
    const opened = () => {
      const onadd = vi.fn();
      const modal = new AddCharacteristicModal(app(), CHARACTERISTICS.slice(0, 3), onadd);
      modal.open();
      return { modal, onadd };
    };

    describe("before a full name is typed", () => {
      it("leaves the key alone", () => {
        expect(enter(opened().modal)).toBe(true);
      });

      it("adds nothing", () => {
        const { modal, onadd } = opened();
        enter(modal);
        expect(onadd).not.toHaveBeenCalled();
      });
    });

    describe("once a full name is typed", () => {
      const typed = () => {
        const world = opened();
        settingNamed("Characteristic").searches[0].change(CHARACTERISTICS[0].name);
        return world;
      };

      it("deals with the key", () => {
        expect(enter(typed().modal)).toBe(false);
      });

      it("adds the characteristic", () => {
        const { modal, onadd } = typed();
        enter(modal);
        expect(onadd).toHaveBeenCalledWith(CHARACTERISTICS[0].id);
      });
    });
  });

  describe("in a new project without a name", () => {
    const pressed = async () => {
      const env = makeApp();
      const modal = new NewProjectModal(env.app, projectMaker(env).create, vi.fn());
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(notices).toHaveLength(1));
      return modal;
    };

    it("says what is missing", async () => {
      await pressed();
      expect(notices).toEqual(["Project name is required"]);
    });

    it("stays open", async () => {
      expect((await pressed()).isOpen).toBe(true);
    });
  });

  describe("in initialize project", () => {
    it("makes an existing folder a project", async () => {
      const env = makeApp();
      await env.vault.createFolder("Systems");
      const onCreated = vi.fn();
      const modal = new InitProjectModal(env.app, "Systems", projectMaker(env).initialize, onCreated);
      modal.open();
      enter(modal);
      await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
    });
  });

  describe("in a confirmation", () => {
    const opened = () => {
      const onConfirm = vi.fn();
      const modal = new ConfirmModal(app(), { title: "Delete this?", message: "Gone for good.", confirmText: "Delete" }, onConfirm);
      modal.open();
      return { modal, onConfirm };
    };

    it("leaves the key alone", () => {
      expect(enter(opened().modal)).toBeUndefined();
    });

    it("never confirms", () => {
      const { modal, onConfirm } = opened();
      enter(modal);
      expect(onConfirm).not.toHaveBeenCalled();
    });

    it("stays open", () => {
      const { modal } = opened();
      enter(modal);
      expect(modal.isOpen).toBe(true);
    });
  });
});

describe("A dialog that is still working", () => {
  /** An `onsubmit` that stays busy until `finish()`, and counts how often it was started. */
  function slow() {
    let finish: (ok: boolean) => void = () => {};
    const onsubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    return { onsubmit, finish: (ok = true) => finish(ok) };
  }

  /** Presses the dialog's main button twice (a double click) and Enter once more. */
  async function pressTwice(modal: unknown, work: ReturnType<typeof slow>) {
    const { contentEl } = modal as { contentEl: HTMLElement };
    const button = () => contentEl.querySelector<HTMLButtonElement>("button.mod-cta")!;
    button().click();
    button().click();
    enter(modal);
    await vi.waitFor(() => expect(work.onsubmit).toHaveBeenCalled());
    await Promise.resolve();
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

  describe.each(cases)("%s", (_label, make) => {
    const pressed = async () => {
      const work = slow();
      const modal = make(work.onsubmit as never);
      modal.open();
      await pressTwice(modal, work);
      return { work, modal };
    };

    it("runs once for a double click and an Enter", async () => {
      expect((await pressed()).work.onsubmit).toHaveBeenCalledTimes(1);
    });

    it("closes when the work finishes", async () => {
      const { work, modal } = await pressed();
      work.finish();
      await vi.waitFor(() => expect(modal.isOpen).toBe(false));
    });
  });

  describe("while a project is being created", () => {
    const creating = async () => {
      const create = vi.spyOn(ProjectStore, "create");
      onTestFinished(() => create.mockRestore());
      let release: () => void = () => {};
      create.mockImplementation(() => new Promise((_resolve, reject) => (release = () => reject(new Error("stop")))));
      const env = makeApp();
      const modal = new NewProjectModal(env.app, projectMaker(env).create, vi.fn());
      modal.open();
      settingNamed("Name").texts[0].change("Ledger");
      const button = modal.contentEl.querySelector<HTMLButtonElement>("button.mod-cta")!;
      button.click();
      button.click();
      enter(modal);
      await Promise.resolve();
      return { create, button, release: () => release() };
    };

    it("creates it once, whatever is pressed", async () => {
      expect((await creating()).create).toHaveBeenCalledTimes(1);
    });

    it("says why when it fails", async () => {
      const { release } = await creating();
      release();
      await vi.waitFor(() => expect(notices).toContain("stop"));
    });

    it("can be tried again once it has failed", async () => {
      const { create, button, release } = await creating();
      release();
      await vi.waitFor(() => expect(notices).toContain("stop"));
      button.click();
      await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    });
  });

  describe("while the report is exported", () => {
    const exporting = async () => {
      const work = slow();
      const modal = new ExportReportModal(app(), { pdfAvailable: false, onsubmit: work.onsubmit });
      modal.open();
      const button = settingNamed("Export").buttons[0];
      button.buttonEl.click();
      await vi.waitFor(() => expect(button.disabled).toBe(true));
      return { work, modal, button };
    };

    it("says it is being exported", async () => {
      expect((await exporting()).button.text).toBe("Exporting…");
    });

    describe("and it fails", () => {
      const failed = async () => {
        const world = await exporting();
        world.work.finish(false);
        await vi.waitFor(() => expect(world.button.disabled).toBe(false));
        return world;
      };

      it("works again", async () => {
        expect((await failed()).button.disabled).toBe(false);
      });

      it("says Export again", async () => {
        expect((await failed()).button.text).toBe("Export");
      });

      it("stays open", async () => {
        expect((await failed()).modal.isOpen).toBe(true);
      });
    });
  });
});
