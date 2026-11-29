// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { newBlock } from "../../../src/domain/architecture";
import { BlockModal } from "../../../src/ui/architecture/BlockModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("BlockModal", () => {
  it("adds with name, kind and responsibility", async () => {
    const onsubmit = vi.fn(async () => true);
    new BlockModal(makeApp().app, { mode: "add", block: newBlock({ name: "", kind: "Layer", responsibility: "" }, "b1"), kinds: ["Tier", "Layer"], others: [], onsubmit }).open();
    expect(modals[0].titleEl.textContent).toBe("Add building block");
    expect([...settingNamed("Kind").dropdowns[0].options.keys()]).toEqual(["Tier", "Layer"]);
    expect(() => settingNamed("Technology")).toThrow();
    settingNamed("Name").texts[0].change("API");
    settingNamed("Kind").dropdowns[0].change("Tier");
    settingNamed("Responsibility").textAreas[0].change("Requests");
    await settingNamed("Add").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith({ id: "b1", name: "API", kind: "Tier", responsibility: "Requests", technology: "", dependsOn: [] });
    expect(modals[0].isOpen).toBe(false);
  });

  it("stays open when the save fails", async () => {
    const modal = new BlockModal(makeApp().app, { mode: "add", block: newBlock({ name: "", kind: "Component", responsibility: "" }, "b1"), kinds: ["Component"], others: [], onsubmit: async () => false });
    modal.open();
    await settingNamed("Add").buttons[0].click();
    expect(modal.isOpen).toBe(true);
  });

  it("edits every field, including dependencies, and keeps an off-list kind", async () => {
    const onsubmit = vi.fn(async () => true);
    const block = { id: "b1", name: "API", kind: "Gateway", responsibility: "", technology: "", dependsOn: [] };
    const other = { id: "b2", name: "Worker", kind: "Service", responsibility: "", technology: "", dependsOn: [] };
    new BlockModal(makeApp().app, { mode: "edit", block, kinds: ["Service"], others: [other], onsubmit }).open();
    expect(modals[0].titleEl.textContent).toBe("Edit building block");
    expect([...settingNamed("Kind").dropdowns[0].options.keys()]).toEqual(["Service", "Gateway"]);
    expect(settingNamed("Name").texts[0].getValue()).toBe("API");
    settingNamed("Technology").texts[0].change("Node");
    settingNamed("Worker").toggles[0].change(true);
    await settingNamed("Save").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith({ ...block, technology: "Node", dependsOn: ["b2"] });
  });

  it("submits the first kind when the block has no kind", async () => {
    const onsubmit = vi.fn(async () => true);
    const block = { id: "b1", name: "API", kind: "", responsibility: "", technology: "", dependsOn: [] };
    new BlockModal(makeApp().app, { mode: "edit", block, kinds: ["Service", "Gateway"], others: [], onsubmit }).open();
    expect([...settingNamed("Kind").dropdowns[0].options.keys()]).toEqual(["Service", "Gateway"]);
    expect(settingNamed("Kind").dropdowns[0].getValue()).toBe("Service");
    await settingNamed("Save").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith({ ...block, kind: "Service" });
  });
});
