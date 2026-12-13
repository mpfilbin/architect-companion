import { describe, expect, it, vi } from "vitest";
import { saveOutsideVault } from "../../src/ui/save-outside-vault";
import { RecordingNotifier } from "../support/doubles/RecordingNotifier";

const file = { name: "Context.svg", data: "<svg/>" };

describe("Saving an export outside the vault", () => {
  it("offers the system dialog the file's name and a filter for its type", async () => {
    const save = vi.fn(async () => ({ status: "saved" as const, path: "/tmp/Context.svg" }));
    await saveOutsideVault(save, file, new RecordingNotifier());
    expect(save).toHaveBeenCalledWith({ defaultName: "Context.svg", filters: [{ name: "SVG image", extensions: ["svg"] }], data: "<svg/>" });
  });

  it("says where it was saved, and reports true", async () => {
    const notifier = new RecordingNotifier();
    const saved = await saveOutsideVault(async () => ({ status: "saved", path: "/tmp/Context.svg" }), file, notifier);
    expect([saved, notifier.messages]).toEqual([true, ["Saved to /tmp/Context.svg"]]);
  });

  it("reports false and says nothing when the user cancels", async () => {
    const notifier = new RecordingNotifier();
    const saved = await saveOutsideVault(async () => ({ status: "cancelled" }), file, notifier);
    expect([saved, notifier.messages]).toEqual([false, []]);
  });

  it("reports false and shows the error when saving fails", async () => {
    const notifier = new RecordingNotifier();
    const saved = await saveOutsideVault(async () => { throw new Error("disk full"); }, file, notifier);
    expect([saved, notifier.messages]).toEqual([false, ["disk full"]]);
  });
});
