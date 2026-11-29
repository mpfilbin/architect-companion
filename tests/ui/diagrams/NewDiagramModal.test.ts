// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { DIAGRAM_STARTERS } from "../../../src/domain/catalog";
import { NewDiagramModal } from "../../../src/ui/diagrams/NewDiagramModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("NewDiagramModal", () => {
  it("offers the starters and submits name + starter", async () => {
    const onsubmit = vi.fn(async () => true);
    new NewDiagramModal(makeApp().app, onsubmit).open();
    expect(modals[0].titleEl.textContent).toBe("New diagram");
    expect(settingNamed("Name").texts[0].placeholder).toBe("Checkout flow");
    expect([...settingNamed("Starter").dropdowns[0].options.keys()]).toEqual(DIAGRAM_STARTERS.map((s) => s.id));
    settingNamed("Name").texts[0].change("Checkout flow");
    settingNamed("Starter").dropdowns[0].change(DIAGRAM_STARTERS[1].id);
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Checkout flow", DIAGRAM_STARTERS[1].id);
    expect(modals[0].isOpen).toBe(false);
  });
});
