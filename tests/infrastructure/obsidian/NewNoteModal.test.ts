// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { NOTE_TEMPLATES } from "../../../src/domain/notes";
import { NewNoteModal } from "../../../src/infrastructure/obsidian/NewNoteModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("The New note dialog", () => {
  describe("when it opens", () => {
    const opened = () => new NewNoteModal(makeApp().app, vi.fn(async () => true)).open();

    it("is titled New note", () => {
      opened();
      expect(modals[0].titleEl.textContent).toBe("New note");
    });

    it("offers every template", () => {
      opened();
      expect([...settingNamed("Template").dropdowns[0].options.keys()]).toEqual(NOTE_TEMPLATES.map((t) => t.id));
    });
  });

  describe("when the user creates a note", () => {
    const created = async () => {
      const onsubmit = vi.fn(async () => true);
      new NewNoteModal(makeApp().app, onsubmit).open();
      settingNamed("Name").texts[0].change("Platform sync");
      settingNamed("Template").dropdowns[0].change("meeting");
      await settingNamed("Create").buttons[0].click();
      return onsubmit;
    };

    it("submits the name and template, in the top-level folder", async () => {
      expect(await created()).toHaveBeenCalledWith("Platform sync", "meeting", "");
    });

    it("closes", async () => {
      await created();
      expect(modals[0].isOpen).toBe(false);
    });
  });

  describe("when Create is clicked while a submit is running", () => {
    it("ignores it", async () => {
      let finish!: (ok: boolean) => void;
      const onsubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
      new NewNoteModal(makeApp().app, onsubmit).open();
      const first = settingNamed("Create").buttons[0].click();
      await settingNamed("Create").buttons[0].click();
      finish(true);
      await first;
      expect(onsubmit).toHaveBeenCalledTimes(1);
    });
  });
});
