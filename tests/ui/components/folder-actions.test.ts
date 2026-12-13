// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { deleteFolder, deleteItem, moveToFolder, openNewFolder, openRenameFolder, openRenameItem } from "../../../src/ui/components/folder-actions";
import { ProjectState } from "../../../src/ui/state";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(options: { leave?: boolean } = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const dialogs = new StubDialogs();
  const setMoving = vi.fn();
  const onroute = vi.fn();
  const confirmLeave = vi.fn(async () => options.leave ?? true);
  const opening = (active: string | null) => ({ ui: { dialogs, confirmLeave }, project, active: () => active, setMoving, onroute });
  return { env, project, dialogs, setMoving, onroute, confirmLeave, opening };
}

describe("The folder actions", () => {
  describe("when a new folder is asked for", () => {
    it("offers the module's folders", async () => {
      const { dialogs, project } = await setup();
      await project.run((store) => store.createFolder("diagrams", "", "Payments"));
      openNewFolder(dialogs, project, "diagrams");
      expect(dialogs.newFolderForms[0].folders).toEqual(["Payments"]);
    });

    it("starts inside the folder it was asked from", async () => {
      const { dialogs, project } = await setup();
      openNewFolder(dialogs, project, "diagrams", "Payments");
      expect(dialogs.newFolderForms[0].parent).toBe("Payments");
    });

    it.each([["diagrams", true], ["sketches", true], ["notes", false]] as const)("reserves the exports name for %s: %s", async (module, reserved) => {
      const { dialogs, project } = await setup();
      openNewFolder(dialogs, project, module);
      expect(dialogs.newFolderForms[0].exportsReserved).toBe(reserved);
    });

    it("creates the folder it is given", async () => {
      const { dialogs, project } = await setup();
      openNewFolder(dialogs, project, "sketches");
      const ok = await dialogs.newFolderForms[0].onsubmit("", "Ideas");
      expect([ok, project.store.listFolders("sketches")]).toEqual([true, ["Ideas"]]);
    });

    it("keeps the dialog open when the folder cannot be created", async () => {
      const { dialogs, project } = await setup();
      await project.run((store) => store.createFolder("sketches", "", "Ideas"));
      openNewFolder(dialogs, project, "sketches");
      expect(await dialogs.newFolderForms[0].onsubmit("", "Ideas")).toBe(false);
    });
  });

  describe("when an item is deleted", () => {
    const request = (s: Awaited<ReturnType<typeof setup>>, active: string | null, remove = vi.fn(async () => {})) => ({
      ...s.opening(active), noun: "diagram" as const, fileName: "a.mmd", title: "Checkout", remove,
    });

    it("asks by name first", async () => {
      const s = await setup();
      await deleteItem(request(s, null));
      expect(s.dialogs.confirmations[0]).toEqual({ title: "Delete this diagram?", message: '"Checkout" will be removed from the project folder.', confirmText: "Delete" });
    });

    it("deletes when confirmed", async () => {
      const s = await setup();
      const remove = vi.fn(async () => {});
      await deleteItem(request(s, null, remove));
      expect(remove).toHaveBeenCalled();
    });

    it("keeps it when declined", async () => {
      const s = await setup();
      s.dialogs.confirmAnswer = false;
      const remove = vi.fn(async () => {});
      await deleteItem(request(s, null, remove));
      expect(remove).not.toHaveBeenCalled();
    });

    it("goes back to the list when the open one is deleted", async () => {
      const s = await setup();
      await deleteItem(request(s, "a.mmd"));
      expect(s.onroute).toHaveBeenCalledWith(null);
    });

    it("stays where it is when another one is deleted", async () => {
      const s = await setup();
      await deleteItem(request(s, "b.mmd"));
      expect(s.onroute).not.toHaveBeenCalled();
    });
  });

  describe("when a folder is deleted", () => {
    it("says what goes with it", async () => {
      const s = await setup();
      await deleteFolder({ ...s.opening(null), module: "diagrams", noun: "diagram", folder: "Payments", count: 2 });
      expect(s.dialogs.confirmations[0].message).toContain("Its 2 diagrams");
    });

    it("keeps the folder when declined", async () => {
      const s = await setup();
      await s.project.run((store) => store.createFolder("diagrams", "", "Payments"));
      s.dialogs.confirmAnswer = false;
      await deleteFolder({ ...s.opening(null), module: "diagrams", noun: "diagram", folder: "Payments", count: 0 });
      expect(s.project.store.listFolders("diagrams")).toEqual(["Payments"]);
    });

    it("deletes it when confirmed", async () => {
      const s = await setup();
      await s.project.run((store) => store.createFolder("diagrams", "", "Payments"));
      await deleteFolder({ ...s.opening(null), module: "diagrams", noun: "diagram", folder: "Payments", count: 0 });
      expect(s.project.store.listFolders("diagrams")).toEqual([]);
    });
  });

  describe("when an item is renamed", () => {
    const open = async (s: Awaited<ReturnType<typeof setup>>, active: string | null, rename = vi.fn(async () => "b.mmd")) => {
      openRenameItem({ ...s.opening(active), noun: "diagram", fileName: "a.mmd", title: "Checkout", rename });
      return { form: s.dialogs.renameItemForms[0], rename };
    };

    it("asks with the item's kind and title", async () => {
      const s = await setup();
      const { form } = await open(s, null);
      expect([form.noun, form.title]).toEqual(["diagram", "Checkout"]);
    });

    it("renames to the title it is given", async () => {
      const s = await setup();
      const { form, rename } = await open(s, null);
      await form.onsubmit("Payment");
      expect(rename).toHaveBeenCalledWith(s.project.store, "Payment");
    });

    it("does nothing when the title is only padded", async () => {
      const s = await setup();
      const { form, rename } = await open(s, "a.mmd");
      expect([await form.onsubmit("  Checkout "), rename.mock.calls.length, s.confirmLeave.mock.calls.length]).toEqual([true, 0, 0]);
    });

    it("keeps the dialog open when the user would rather not leave the open editor", async () => {
      const s = await setup({ leave: false });
      const { form, rename } = await open(s, "a.mmd");
      expect([await form.onsubmit("Payment"), rename.mock.calls.length]).toEqual([false, 0]);
    });

    it("routes the open item to its new path", async () => {
      const s = await setup();
      const { form } = await open(s, "a.mmd");
      await form.onsubmit("Payment");
      expect(s.onroute).toHaveBeenCalledWith("b.mmd");
    });
  });

  describe("when a folder is renamed", () => {
    it("is reserved for exports except in notes", async () => {
      const s = await setup();
      openRenameFolder({ ...s.opening(null), module: "notes", folder: "A" });
      expect(s.dialogs.renameFolderForms[0].exportsReserved).toBe(false);
    });

    it("does nothing when the name is as it was", async () => {
      const s = await setup();
      await s.project.run((store) => store.createFolder("diagrams", "", "A"));
      openRenameFolder({ ...s.opening(null), module: "diagrams", folder: "A" });
      expect([await s.dialogs.renameFolderForms[0].onsubmit(" A "), s.project.store.listFolders("diagrams")]).toEqual([true, ["A"]]);
    });

    it("renames the folder", async () => {
      const s = await setup();
      await s.project.run((store) => store.createFolder("diagrams", "", "A"));
      openRenameFolder({ ...s.opening(null), module: "diagrams", folder: "A" });
      await s.dialogs.renameFolderForms[0].onsubmit("B");
      expect(s.project.store.listFolders("diagrams")).toEqual(["B"]);
    });
  });

  describe("when an item is moved", () => {
    it("does nothing when it is already in that folder", async () => {
      const s = await setup();
      const move = vi.fn(async () => "x");
      await moveToFolder({ ...s.opening(null), fileName: "a.mmd", folder: "", move });
      expect(move).not.toHaveBeenCalled();
    });

    it("moves it", async () => {
      const s = await setup();
      const move = vi.fn(async () => "A/a.mmd");
      await moveToFolder({ ...s.opening(null), fileName: "a.mmd", folder: "A", move });
      expect(move).toHaveBeenCalled();
    });

    it("leaves it be when the user would rather not leave the open editor", async () => {
      const s = await setup({ leave: false });
      const move = vi.fn(async () => "A/a.mmd");
      await moveToFolder({ ...s.opening("a.mmd"), fileName: "a.mmd", folder: "A", move });
      expect(move).not.toHaveBeenCalled();
    });
  });
});
