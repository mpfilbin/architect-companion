import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ObsidianFileOpener } from "../../../src/infrastructure/obsidian/ObsidianFileOpener";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await env.vault.seed("P/decisions/0001-a.md", "# A");
  return { env, opener: new ObsidianFileOpener(env.app) };
}

describe("The Obsidian file opener", () => {
  describe("when asked to open a file", () => {
    it("opens it in a new tab", async () => {
      const { env, opener } = await setup();
      await opener.openInNewTab({ path: "P/decisions/0001-a.md" });
      expect(env.workspace.leaves.at(-1).viewState).toEqual({ file: "P/decisions/0001-a.md" });
    });

    it("does nothing when the file is gone", async () => {
      const { env, opener } = await setup();
      const before = env.workspace.leaves.length;
      await opener.openInNewTab({ path: "P/decisions/missing.md" });
      expect(env.workspace.leaves).toHaveLength(before);
    });
  });

  describe("when asked to open a file to the right", () => {
    it("opens it in a split", async () => {
      const { env, opener } = await setup();
      await opener.openToTheRight({ path: "P/decisions/0001-a.md" });
      expect(env.workspace.leaves.at(-1).viewState).toEqual({ file: "P/decisions/0001-a.md" });
    });

    it("does nothing when the file is gone", async () => {
      const { env, opener } = await setup();
      await opener.openToTheRight({ path: "P/decisions/missing.md" });
      expect(env.workspace.leaves).toHaveLength(0);
    });
  });

  describe("when asked to reveal a file", () => {
    it("says the explorer is not available when Obsidian has none", async () => {
      const { opener } = await setup();
      expect(opener.revealInExplorer({ path: "P/decisions/0001-a.md" })).toBe(false);
    });
  });
});
