import { describe, expect, it } from "vitest";
import { confirmDiscard } from "../../src/ui/confirm-discard";
import { StubDialogs } from "../support/doubles/StubDialogs";

describe("Confirming a discard", () => {
  it("asks whether to discard the unsaved changes", async () => {
    const dialogs = new StubDialogs();
    await confirmDiscard(dialogs);
    expect(dialogs.confirmations).toEqual([
      { title: "Discard unsaved changes?", message: "Your edits to this item have not been saved.", confirmText: "Discard" },
    ]);
  });

  it("resolves true when the user discards", async () => {
    expect(await confirmDiscard(new StubDialogs())).toBe(true);
  });

  it("resolves false when the user cancels", async () => {
    const dialogs = new StubDialogs();
    dialogs.confirmAnswer = false;
    expect(await confirmDiscard(dialogs)).toBe(false);
  });
});
