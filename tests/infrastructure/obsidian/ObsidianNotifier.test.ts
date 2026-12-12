import { beforeEach, describe, expect, it } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ObsidianNotifier } from "../../../src/infrastructure/obsidian/ObsidianNotifier";

beforeEach(() => resetObsidianStandIn());

describe("The Obsidian notifier", () => {
  it("shows the message as a notice", () => {
    new ObsidianNotifier().notify("Saved");
    expect(notices).toEqual(["Saved"]);
  });
});
