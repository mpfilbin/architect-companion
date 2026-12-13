// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { markdownRenders, resetObsidianStandIn } from "obsidian";
import { ObsidianMarkdownPreview } from "../../../src/infrastructure/obsidian/ObsidianMarkdownPreview";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await env.vault.seed("P/notes/A.md", "# A");
  await env.vault.seed("P/notes/B.md", "# B");
  env.workspace.openLinkText = vi.fn();
  return { ...env, preview: new ObsidianMarkdownPreview(env.app) };
}

describe("The Obsidian markdown preview", () => {
  describe("when it renders", () => {
    it("renders the markdown as the note at the source path", async () => {
      const { preview } = await setup();
      await preview.render("# A", document.createElement("div"), "P/notes/A.md");
      expect(markdownRenders.at(-1)).toEqual({ markdown: "# A", sourcePath: "P/notes/A.md" });
    });

    it("renders into the element", async () => {
      const { preview } = await setup();
      const el = document.createElement("div");
      await preview.render("# A", el, "P/notes/A.md");
      expect(el.textContent).toContain("# A");
    });

    it("hands back a function that releases it", async () => {
      const { preview } = await setup();
      expect(typeof (await preview.render("# A", document.createElement("div"), "P/notes/A.md"))).toBe("function");
    });
  });

  describe("when a link is followed", () => {
    it.each([[false], [true]])("opens it from the note, in a new tab: %s", async (inNewTab) => {
      const { preview, workspace } = await setup();
      preview.openLink("B", "P/notes/A.md", inNewTab);
      expect(workspace.openLinkText).toHaveBeenCalledWith("B", "P/notes/A.md", inNewTab);
    });
  });

  describe("when a file is watched", () => {
    it("calls back when that file is modified", async () => {
      const { preview, vault } = await setup();
      const listener = vi.fn();
      preview.watchFile("P/notes/A.md", listener);
      await vault.modify(vault.getFileByPath("P/notes/A.md")!, "# A2");
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("ignores another file", async () => {
      const { preview, vault } = await setup();
      const listener = vi.fn();
      preview.watchFile("P/notes/A.md", listener);
      await vault.modify(vault.getFileByPath("P/notes/B.md")!, "# B2");
      expect(listener).not.toHaveBeenCalled();
    });

    it("stops when told to", async () => {
      const { preview, vault } = await setup();
      const listener = vi.fn();
      preview.watchFile("P/notes/A.md", listener)();
      await vault.modify(vault.getFileByPath("P/notes/A.md")!, "# A2");
      expect(listener).not.toHaveBeenCalled();
    });
  });
});
