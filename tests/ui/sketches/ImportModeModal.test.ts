// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { App, modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { chooseImportMode } from "../../../src/ui/sketches/ImportModeModal";

beforeEach(() => resetObsidianStandIn());

const suggestion = { mode: "shapes" as const, reason: "Mostly diagram shapes, so editable shapes are suggested." };

describe("chooseImportMode", () => {
  it("offers both modes, preselects the suggestion and shows the reason", async () => {
    const choosing = chooseImportMode(new App() as never, { suggestion, shapesAvailable: true });
    expect(modals.at(-1)!.titleEl.textContent).toBe("Import library");
    expect([...settingNamed("Import as").dropdowns[0].options]).toEqual([["pictures", "Pictures (exact look)"], ["shapes", "Editable shapes"], ["both", "Both (switch between them)"]]);
    expect(settingNamed("Import as").dropdowns[0].getValue()).toBe("shapes");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Mostly diagram shapes");
    await settingNamed("Import").buttons[0].click();
    expect(await choosing).toBe("shapes");
  });

  it("resolves the changed choice, and null when closed without importing", async () => {
    const changed = chooseImportMode(new App() as never, { suggestion, shapesAvailable: true });
    settingNamed("Import as").dropdowns[0].change("pictures");
    await settingNamed("Import").buttons[0].click();
    expect(await changed).toBe("pictures");

    resetObsidianStandIn();
    const closed = chooseImportMode(new App() as never, { suggestion, shapesAvailable: true });
    modals.at(-1)!.close();
    expect(await closed).toBeNull();
  });

  it("offers only pictures, with a note, when the editor is not ready", async () => {
    const choosing = chooseImportMode(new App() as never, { suggestion, shapesAvailable: false });
    expect([...settingNamed("Import as").dropdowns[0].options].map(([value]) => value)).toEqual(["pictures"]);
    expect(modals.at(-1)!.contentEl.textContent).toContain("Editable shapes need the sketch editor to be ready.");
    await settingNamed("Import").buttons[0].click();
    expect(await choosing).toBe("pictures");
  });

  it("resolves Both when chosen", async () => {
    const choosing = chooseImportMode(new App() as never, { suggestion, shapesAvailable: true });
    settingNamed("Import as").dropdowns[0].change("both");
    await settingNamed("Import").buttons[0].click();
    expect(await choosing).toBe("both");
  });
});
