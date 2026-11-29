// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { BLANK_STARTER_ID, DIAGRAM_SYNTAXES, startersFor } from "../../../src/domain/catalog";
import { NewDiagramModal } from "../../../src/ui/diagrams/NewDiagramModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("NewDiagramModal", () => {
  it("opens on PlantUML's first starter and submits name, syntax and starter", async () => {
    const onsubmit = vi.fn(async () => true);
    new NewDiagramModal(makeApp().app, onsubmit).open();
    expect(modals[0].titleEl.textContent).toBe("New diagram");
    expect(settingNamed("Name").texts[0].placeholder).toBe("Checkout flow");
    const syntax = settingNamed("Syntax").dropdowns[0];
    expect([...syntax.options.keys()]).toEqual(DIAGRAM_SYNTAXES.map((t) => t.id));
    expect(syntax.getValue()).toBe("plantuml");
    expect([...settingNamed("Starter").dropdowns[0].options.keys()]).toEqual(startersFor("plantuml").map((s) => s.id));
    expect(settingNamed("Starter").dropdowns[0].getValue()).toBe("logical");
    settingNamed("Name").texts[0].change("Checkout flow");
    settingNamed("Starter").dropdowns[0].change("deployment");
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Checkout flow", "plantuml", "deployment");
    expect(modals[0].isOpen).toBe(false);
  });

  it("rebuilds the starters when the syntax changes, resetting to its first one", async () => {
    const onsubmit = vi.fn(async () => true);
    new NewDiagramModal(makeApp().app, onsubmit).open();
    const starter = () => settingNamed("Starter").dropdowns[0];
    starter().change(BLANK_STARTER_ID);
    settingNamed("Syntax").dropdowns[0].change("mermaid");
    expect([...starter().options.keys()]).toEqual(startersFor("mermaid").map((s) => s.id));
    expect(starter().getValue()).toBe("sequence");
    expect(starter().selectEl.value).toBe("sequence");
    settingNamed("Syntax").dropdowns[0].change("d2");
    expect([...starter().options.keys()]).toEqual(["d2", BLANK_STARTER_ID]);
    starter().change(BLANK_STARTER_ID);
    settingNamed("Name").texts[0].change("Context");
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Context", "d2", BLANK_STARTER_ID);
  });

  it("stays open when the submit fails", async () => {
    new NewDiagramModal(makeApp().app, vi.fn(async () => false)).open();
    await settingNamed("Create").buttons[0].click();
    expect(modals[0].isOpen).toBe(true);
  });
});
