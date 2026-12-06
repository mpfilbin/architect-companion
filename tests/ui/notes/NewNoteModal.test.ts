// tests/ui/notes/NewNoteModal.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { NOTE_TEMPLATES } from "../../../src/domain/notes";
import { NewNoteModal } from "../../../src/ui/notes/NewNoteModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("NewNoteModal", () => {
  it("offers the templates and submits name and template", async () => {
    const onsubmit = vi.fn(async () => true);
    new NewNoteModal(makeApp().app, onsubmit).open();
    expect(modals[0].titleEl.textContent).toBe("New note");
    expect([...settingNamed("Template").dropdowns[0].options.keys()]).toEqual(NOTE_TEMPLATES.map((t) => t.id));
    settingNamed("Name").texts[0].change("Platform sync");
    settingNamed("Template").dropdowns[0].change("meeting");
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Platform sync", "meeting", "");
    expect(modals[0].isOpen).toBe(false);
  });

  it("ignores Create while a submit is running", async () => {
    let finish!: (ok: boolean) => void;
    const onsubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    new NewNoteModal(makeApp().app, onsubmit).open();
    const first = settingNamed("Create").buttons[0].click();
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledTimes(1);
    finish(true);
    await first;
  });
});
