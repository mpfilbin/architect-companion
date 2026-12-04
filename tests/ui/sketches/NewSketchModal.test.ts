// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { NewSketchModal } from "../../../src/ui/sketches/NewSketchModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("NewSketchModal", () => {
  it("submits the name", async () => {
    const onsubmit = vi.fn(async () => true);
    new NewSketchModal(makeApp().app, onsubmit).open();
    expect(modals[0].titleEl.textContent).toBe("New sketch");
    expect(settingNamed("Name").texts[0].placeholder).toBe("Context sketch");
    settingNamed("Name").texts[0].change("Context sketch");
    expect(() => settingNamed("Editor")).toThrow();
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Context sketch", "tldraw", "");
    expect(modals[0].isOpen).toBe(false);
  });

  it("offers the Excalidraw editor when it is available", async () => {
    const onsubmit = vi.fn(async () => true);
    new NewSketchModal(makeApp().app, onsubmit, { excalidraw: true }).open();
    const editor = settingNamed("Editor").dropdowns[0];
    expect([...editor.options.entries()]).toEqual([["tldraw", "tldraw"], ["excalidraw", "Excalidraw"]]);
    expect(editor.getValue()).toBe("tldraw");
    settingNamed("Name").texts[0].change("Context map");
    editor.change("excalidraw");
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Context map", "excalidraw", "");
  });
});
