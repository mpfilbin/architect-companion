// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { COMMON_BLOCK_KINDS, blockKindGroups, newBlock } from "../../../src/domain/architecture";
import { BlockModal } from "../../../src/ui/architecture/BlockModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("BlockModal", () => {
  it("adds with name, kind and responsibility", async () => {
    const onsubmit = vi.fn(async () => true);
    new BlockModal(makeApp().app, { mode: "add", block: newBlock({ name: "", kind: "Layer", responsibility: "" }, "b1"), kinds: ["Tier", "Layer"], others: [], onsubmit }).open();
    expect(modals[0].titleEl.textContent).toBe("Add building block");
    expect([...settingNamed("Kind").dropdowns[0].options.keys()]).toEqual(["Tier", "Layer", "__divider__", ...COMMON_BLOCK_KINDS]);
    expect(() => settingNamed("Technology")).toThrow();
    settingNamed("Name").texts[0].change("API");
    settingNamed("Kind").dropdowns[0].change("Tier");
    settingNamed("Responsibility").textAreas[0].change("Requests");
    await settingNamed("Add").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith({ id: "b1", name: "API", kind: "Tier", responsibility: "Requests", technology: "", dependsOn: [], state: "retained", domain: "", change: "" });
    expect(modals[0].isOpen).toBe(false);
  });

  it("asks for a domain and a state, and for what changes only once the block is not retained", async () => {
    const onsubmit = vi.fn(async () => true);
    new BlockModal(makeApp().app, { mode: "add", block: newBlock({ name: "API", kind: "Tier", responsibility: "" }, "b1"), kinds: ["Tier"], others: [], onsubmit }).open();
    expect([...settingNamed("Domain").dropdowns[0].options.keys()]).toEqual(["", "application", "data", "technology"]);
    expect([...settingNamed("State").dropdowns[0].options.keys()]).toEqual(["retained", "changed", "retired", "new"]);
    expect(settingNamed("State").dropdowns[0].getValue()).toBe("retained");
    expect(settingNamed("What changes").settingEl.classList.contains("ac-hidden")).toBe(true);
    settingNamed("State").dropdowns[0].change("new");
    expect(settingNamed("What changes").settingEl.classList.contains("ac-hidden")).toBe(false);
    settingNamed("Domain").dropdowns[0].change("data");
    settingNamed("What changes").textAreas[0].change("Build the ledger store");
    await settingNamed("Add").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith(expect.objectContaining({ state: "new", domain: "data", change: "Build the ledger store" }));
    settingNamed("State").dropdowns[0].change("retained");
    expect(settingNamed("What changes").settingEl.classList.contains("ac-hidden")).toBe(true);
  });

  it("stays open when the save fails", async () => {
    const modal = new BlockModal(makeApp().app, { mode: "add", block: newBlock({ name: "", kind: "Component", responsibility: "" }, "b1"), kinds: ["Component"], others: [], onsubmit: async () => false });
    modal.open();
    await settingNamed("Add").buttons[0].click();
    expect(modal.isOpen).toBe(true);
  });

  it("edits every field, including dependencies, and keeps an off-list kind", async () => {
    const onsubmit = vi.fn(async () => true);
    const block = { id: "b1", name: "API", kind: "Gateway", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" };
    const other = { id: "b2", name: "Worker", kind: "Service", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" };
    new BlockModal(makeApp().app, { mode: "edit", block, kinds: ["Service"], others: [other], onsubmit }).open();
    expect(modals[0].titleEl.textContent).toBe("Edit building block");
    expect([...settingNamed("Kind").dropdowns[0].options.keys()]).toEqual(["Service", "Gateway", "__divider__", ...COMMON_BLOCK_KINDS]);
    expect(settingNamed("Name").texts[0].getValue()).toBe("API");
    settingNamed("Technology").texts[0].change("Node");
    settingNamed("Worker").toggles[0].change(true);
    await settingNamed("Save").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith({ ...block, technology: "Node", dependsOn: ["b2"] });
  });

  it("submits the first kind when the block has no kind", async () => {
    const onsubmit = vi.fn(async () => true);
    const block = { id: "b1", name: "API", kind: "", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" };
    new BlockModal(makeApp().app, { mode: "edit", block, kinds: ["Service", "Gateway"], others: [], onsubmit }).open();
    expect([...settingNamed("Kind").dropdowns[0].options.keys()]).toEqual(["Service", "Gateway", "__divider__", ...COMMON_BLOCK_KINDS]);
    expect(settingNamed("Kind").dropdowns[0].getValue()).toBe("Service");
    await settingNamed("Save").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith({ ...block, kind: "Service" });
  });

  it("offers common kinds after a disabled divider, and a larger stacked Responsibility box", () => {
    new BlockModal(makeApp().app, { mode: "add", block: newBlock({ name: "", kind: "Tier", responsibility: "" }, "b1"), kinds: ["Tier"], others: [], onsubmit: vi.fn() }).open();
    const select = settingNamed("Kind").dropdowns[0].selectEl;
    const divider = select.querySelector<HTMLOptionElement>('option[value="__divider__"]')!;
    expect(divider.disabled).toBe(true);
    expect(divider.textContent).toMatch(/^─+$/);
    const responsibility = settingNamed("Responsibility");
    expect(responsibility.settingEl.classList.contains("ac-setting-stacked")).toBe(true);
    expect(responsibility.textAreas[0].inputEl.rows).toBe(6);
  });
});

describe("blockKindGroups", () => {
  it("lists the style's kinds, then common kinds it does not already have", () => {
    expect(blockKindGroups(["Service", "Database"], "Service")).toEqual({ style: ["Service", "Database"], common: COMMON_BLOCK_KINDS.filter((k) => k !== "Database") });
  });

  it("keeps a current kind that is on neither list, but not one that is a common kind", () => {
    expect(blockKindGroups(["Layer"], "Gateway").style).toEqual(["Layer", "Gateway"]);
    expect(blockKindGroups(["Layer"], "Cache").style).toEqual(["Layer"]);
    expect(blockKindGroups(["Layer"], "").style).toEqual(["Layer"]);
  });
});
