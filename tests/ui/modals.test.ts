// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ConfirmModal, confirmAction, confirmDiscard } from "../../src/ui/modals/ConfirmModal";
import { ExportFormatModal } from "../../src/ui/modals/ExportFormatModal";
import { EditDetailsModal } from "../../src/ui/modals/EditDetailsModal";
import { FolderSuggestModal } from "../../src/ui/modals/FolderSuggestModal";
import { InitProjectModal } from "../../src/ui/modals/InitProjectModal";
import { NewProjectModal } from "../../src/ui/modals/NewProjectModal";
import { makeApp } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("NewProjectModal", () => {
  it("creates a project in the chosen folder", async () => {
    const env = makeApp();
    await env.vault.createFolder("Work");
    const onCreated = vi.fn();
    new NewProjectModal(env.app, onCreated).open();
    settingNamed("Name").texts[0].change("Ledger");
    await settingNamed("Location").buttons[0].click();
    (modals.at(-1) as FolderSuggestModal).choose("Work");
    expect(settingNamed("Location").desc).toBe("Work");
    await settingNamed("Create").buttons[0].click();
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ root: "Work/ledger" }));
    expect(modals[0].isOpen).toBe(false);
  });

  it("shows the error and stays open", async () => {
    const env = makeApp();
    const modal = new NewProjectModal(env.app, vi.fn());
    modal.open();
    await settingNamed("Create").buttons[0].click();
    expect(notices).toEqual(["Project name is required"]);
    expect(modal.isOpen).toBe(true);
  });
});

describe("InitProjectModal", () => {
  it("defaults the name to the folder name", async () => {
    const env = makeApp();
    await env.vault.createFolder("Systems/Billing");
    const onCreated = vi.fn();
    new InitProjectModal(env.app, "Systems/Billing", onCreated).open();
    expect(settingNamed("Name").texts[0].getValue()).toBe("Billing");
    await settingNamed("Initialize").buttons[0].click();
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ root: "Systems/Billing" }));
  });
});

describe("EditDetailsModal", () => {
  it("submits and closes only on success", async () => {
    const env = makeApp();
    const onSubmit = vi.fn(async () => false);
    const modal = new EditDetailsModal(env.app, { name: "A", description: "B" }, onSubmit);
    modal.open();
    settingNamed("Name").texts[0].change("A2");
    await settingNamed("Save").buttons[0].click();
    expect(onSubmit).toHaveBeenCalledWith("A2", "B");
    expect(modal.isOpen).toBe(true);
    onSubmit.mockResolvedValueOnce(true);
    await settingNamed("Save").buttons[0].click();
    expect(modal.isOpen).toBe(false);
  });
});

describe("ConfirmModal", () => {
  it("confirms", async () => {
    const env = makeApp();
    const onConfirm = vi.fn();
    const modal = new ConfirmModal(env.app, { title: "Delete?", message: "Gone.", confirmText: "Delete" }, onConfirm);
    modal.open();
    expect(modal.contentEl.textContent).toContain("Gone.");
    await settingNamed("Delete").buttons[1].click();
    expect(onConfirm).toHaveBeenCalled();
    expect(modal.isOpen).toBe(false);
  });
});

describe("confirmDiscard", () => {
  it("resolves true on Discard and false on Cancel", async () => {
    const env = makeApp();
    const yes = confirmDiscard(env.app);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Discard unsaved changes?");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Your edits to this item have not been saved.");
    await settingNamed("Discard").buttons[1].click();
    expect(await yes).toBe(true);

    resetObsidianStandIn();
    const no = confirmDiscard(env.app);
    await settingNamed("Discard").buttons[0].click(); // Cancel
    expect(await no).toBe(false);
  });
});

describe("confirmAction", () => {
  it("resolves with the user's choice", async () => {
    const env = makeApp();
    const yes = confirmAction(env.app, { title: "Replace?", message: "It exists.", confirmText: "Replace" });
    await settingNamed("Replace").buttons[1].click();
    expect(await yes).toBe(true);
  });
});

describe("ExportFormatModal", () => {
  it("offers the formats and submits the chosen one", async () => {
    const onsubmit = vi.fn(async () => true);
    const modal = new ExportFormatModal(makeApp().app, { title: "Export sketch", formats: [{ id: "svg", label: "SVG (vector)" }, { id: "png", label: "PNG (white background)" }], onsubmit });
    modal.open();
    expect(modal.titleEl.textContent).toBe("Export sketch");
    expect([...settingNamed("Format").dropdowns[0].options.values()]).toEqual(["SVG (vector)", "PNG (white background)"]);
    settingNamed("Format").dropdowns[0].change("png");
    await settingNamed("Export").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("png", "project");
    expect(modal.isOpen).toBe(false);
    expect(() => settingNamed("Save to")).toThrow();
  });

  it("offers where to save only when saving outside the vault is possible, and passes the choice on", async () => {
    const onsubmit = vi.fn(async () => true);
    new ExportFormatModal(makeApp().app, { title: "Export sketch", formats: [{ id: "svg", label: "SVG (vector)" }], saveOutside: true, help: "sketch.format", onsubmit }).open();
    expect([...settingNamed("Save to").dropdowns[0].options.entries()]).toEqual([["project", "Project folder"], ["outside", "Choose a location…"]]);
    expect(settingNamed("Save to").dropdowns[0].getValue()).toBe("project");
    settingNamed("Save to").dropdowns[0].change("outside");
    await settingNamed("Export").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("svg", "outside");
  });
});
