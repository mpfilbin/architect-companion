// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { NewSketchModal } from "../../../src/infrastructure/obsidian/NewSketchModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

function opened() {
  const onsubmit = vi.fn(async () => true);
  new NewSketchModal(makeApp().app, onsubmit).open();
  return onsubmit;
}

describe("The New sketch dialog", () => {
  describe("when it opens", () => {
    it("is titled New sketch", () => {
      opened();
      expect(modals[0].titleEl.textContent).toBe("New sketch");
    });

    it("suggests a name", () => {
      opened();
      expect(settingNamed("Name").texts[0].placeholder).toBe("Context sketch");
    });

    it("has no editor choice", () => {
      opened();
      expect(() => settingNamed("Editor")).toThrow();
    });
  });

  describe("when the user creates a sketch", () => {
    const created = async () => {
      const onsubmit = opened();
      settingNamed("Name").texts[0].change("Context sketch");
      await settingNamed("Create").buttons[0].click();
      return onsubmit;
    };

    it("submits the name, in the top-level folder", async () => {
      expect(await created()).toHaveBeenCalledWith("Context sketch", "");
    });

    it("closes", async () => {
      await created();
      expect(modals[0].isOpen).toBe(false);
    });
  });
});
