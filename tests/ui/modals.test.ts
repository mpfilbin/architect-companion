// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ConfirmModal, confirmAction, confirmDiscard } from "../../src/ui/modals/ConfirmModal";
import { ExportFormatModal } from "../../src/ui/modals/ExportFormatModal";
import { EditDetailsModal } from "../../src/infrastructure/obsidian/EditDetailsModal";
import { FolderSuggestModal } from "../../src/ui/modals/FolderSuggestModal";
import { InitProjectModal } from "../../src/ui/modals/InitProjectModal";
import { NewProjectModal } from "../../src/ui/modals/NewProjectModal";
import { projectMaker } from "../support/projects";
import { makeApp } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("The New project dialog", () => {
  describe("when a name and a location are chosen", () => {
    const created = async () => {
      const env = makeApp();
      await env.vault.createFolder("Work");
      const onCreated = vi.fn();
      new NewProjectModal(env.app, projectMaker(env).create, onCreated).open();
      settingNamed("Name").texts[0].change("Ledger");
      await settingNamed("Location").buttons[0].click();
      (modals.at(-1) as FolderSuggestModal).choose("Work");
      return { onCreated, create: () => settingNamed("Create").buttons[0].click() };
    };

    it("shows the chosen location", async () => {
      await created();
      expect(settingNamed("Location").desc).toBe("Work");
    });

    it("creates the project in that folder", async () => {
      const { onCreated, create } = await created();
      await create();
      expect(onCreated).toHaveBeenCalledWith("Work/ledger");
    });

    it("closes", async () => {
      const { create } = await created();
      await create();
      expect(modals[0].isOpen).toBe(false);
    });
  });

  describe("when the name is missing", () => {
    const attempted = async () => {
      const env = makeApp();
      const modal = new NewProjectModal(env.app, projectMaker(env).create, vi.fn());
      modal.open();
      await settingNamed("Create").buttons[0].click();
      return modal;
    };

    it("shows the error", async () => {
      await attempted();
      expect(notices).toEqual(["Project name is required"]);
    });

    it("stays open", async () => {
      expect((await attempted()).isOpen).toBe(true);
    });
  });
});

describe("The Initialize project dialog", () => {
  describe("when it opens on a folder", () => {
    const opened = async () => {
      const env = makeApp();
      await env.vault.createFolder("Systems/Billing");
      const onCreated = vi.fn();
      new InitProjectModal(env.app, "Systems/Billing", projectMaker(env).initialize, onCreated).open();
      return onCreated;
    };

    it("defaults the name to the folder's name", async () => {
      await opened();
      expect(settingNamed("Name").texts[0].getValue()).toBe("Billing");
    });

    it("initializes the project in that folder", async () => {
      const onCreated = await opened();
      await settingNamed("Initialize").buttons[0].click();
      expect(onCreated).toHaveBeenCalledWith("Systems/Billing");
    });
  });
});

describe("The Edit details dialog", () => {
  const opened = (result: boolean) => {
    const onSubmit = vi.fn(async () => result);
    const modal = new EditDetailsModal(makeApp().app, { name: "A", description: "B" }, onSubmit);
    modal.open();
    settingNamed("Name").texts[0].change("A2");
    return { onSubmit, modal, save: () => settingNamed("Save").buttons[0].click() };
  };

  describe("when saved", () => {
    it("submits the name and description", async () => {
      const { onSubmit, save } = opened(false);
      await save();
      expect(onSubmit).toHaveBeenCalledWith("A2", "B");
    });
  });

  describe("when the submit fails", () => {
    it("stays open", async () => {
      const { modal, save } = opened(false);
      await save();
      expect(modal.isOpen).toBe(true);
    });
  });

  describe("when the submit succeeds", () => {
    it("closes", async () => {
      const { modal, save } = opened(true);
      await save();
      expect(modal.isOpen).toBe(false);
    });
  });
});

describe("The confirmation dialog", () => {
  const opened = () => {
    const onConfirm = vi.fn();
    const modal = new ConfirmModal(makeApp().app, { title: "Delete?", message: "Gone.", confirmText: "Delete" }, onConfirm);
    modal.open();
    return { onConfirm, modal, confirm: () => settingNamed("Delete").buttons[1].click() };
  };

  describe("when it opens", () => {
    it("shows the message", () => {
      expect(opened().modal.contentEl.textContent).toContain("Gone.");
    });
  });

  describe("when the action is confirmed", () => {
    it("runs the action", async () => {
      const { onConfirm, confirm } = opened();
      await confirm();
      expect(onConfirm).toHaveBeenCalled();
    });

    it("closes", async () => {
      const { modal, confirm } = opened();
      await confirm();
      expect(modal.isOpen).toBe(false);
    });
  });
});

describe("Confirming a discard", () => {
  const asked = () => confirmDiscard(makeApp().app);

  it("is titled Discard unsaved changes?", () => {
    asked();
    expect(modals.at(-1)!.titleEl.textContent).toBe("Discard unsaved changes?");
  });

  it("says the edits have not been saved", () => {
    asked();
    expect(modals.at(-1)!.contentEl.textContent).toContain("Your edits to this item have not been saved.");
  });

  it("resolves true on Discard", async () => {
    const answer = asked();
    await settingNamed("Discard").buttons[1].click();
    expect(await answer).toBe(true);
  });

  it("resolves false on Cancel", async () => {
    const answer = asked();
    await settingNamed("Discard").buttons[0].click();
    expect(await answer).toBe(false);
  });
});

describe("Confirming an action", () => {
  it("resolves true when the user confirms", async () => {
    const answer = confirmAction(makeApp().app, { title: "Replace?", message: "It exists.", confirmText: "Replace" });
    await settingNamed("Replace").buttons[1].click();
    expect(await answer).toBe(true);
  });
});

describe("The Export format dialog", () => {
  const formats = [{ id: "svg", label: "SVG (vector)" }, { id: "png", label: "PNG (white background)" }];

  describe("when saving outside the vault is not possible", () => {
    const opened = () => {
      const onsubmit = vi.fn(async () => true);
      const modal = new ExportFormatModal(makeApp().app, { title: "Export sketch", formats, onsubmit });
      modal.open();
      return { onsubmit, modal };
    };

    it("is titled for what it exports", () => {
      expect(opened().modal.titleEl.textContent).toBe("Export sketch");
    });

    it("offers the formats", () => {
      opened();
      expect([...settingNamed("Format").dropdowns[0].options.values()]).toEqual(["SVG (vector)", "PNG (white background)"]);
    });

    it("offers no choice of where to save", () => {
      opened();
      expect(() => settingNamed("Save to")).toThrow();
    });

    describe("and a format is exported", () => {
      const exported = async () => {
        const world = opened();
        settingNamed("Format").dropdowns[0].change("png");
        await settingNamed("Export").buttons[0].click();
        return world;
      };

      it("submits it, saving to the project", async () => {
        expect((await exported()).onsubmit).toHaveBeenCalledWith("png", "project");
      });

      it("closes", async () => {
        expect((await exported()).modal.isOpen).toBe(false);
      });
    });
  });

  describe("when saving outside the vault is possible", () => {
    const opened = () => {
      const onsubmit = vi.fn(async () => true);
      new ExportFormatModal(makeApp().app, { title: "Export sketch", formats: formats.slice(0, 1), saveOutside: true, help: "sketch.format", onsubmit }).open();
      return onsubmit;
    };

    it("offers the project folder or a chosen location", () => {
      opened();
      expect([...settingNamed("Save to").dropdowns[0].options.entries()]).toEqual([["project", "Project folder"], ["outside", "Choose a location…"]]);
    });

    it("preselects the project folder", () => {
      opened();
      expect(settingNamed("Save to").dropdowns[0].getValue()).toBe("project");
    });

    it("passes the choice on", async () => {
      const onsubmit = opened();
      settingNamed("Save to").dropdowns[0].change("outside");
      await settingNamed("Export").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("svg", "outside");
    });
  });
});
