// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const options = { title: "Delete this?", message: "It will be removed.", confirmText: "Delete" };

describe("The Obsidian dialogs", () => {
  describe("when asked to confirm", () => {
    it("shows the title", () => {
      void new ObsidianDialogs(makeApp().app).confirm(options);
      expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this?");
    });

    it("resolves true when the user confirms", async () => {
      const answer = new ObsidianDialogs(makeApp().app).confirm(options);
      await settingNamed("Delete").buttons[1].click();
      expect(await answer).toBe(true);
    });

    it("resolves false when the user cancels", async () => {
      const answer = new ObsidianDialogs(makeApp().app).confirm(options);
      await settingNamed("Delete").buttons[0].click();
      expect(await answer).toBe(false);
    });
  });
});
