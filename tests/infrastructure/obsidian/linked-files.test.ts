import { describe, expect, it } from "vitest";
import { obsidianLinkedFiles } from "../../../src/infrastructure/obsidian/linked-files";
import { makeApp } from "../../support/vault";

const seeded = async () => {
  const env = makeApp();
  await env.vault.seed("P/notes/N.md", "# N");
  await env.vault.seed("P/sketches/draw.excalidraw.md", "drawing");
  return obsidianLinkedFiles(env.app);
};

describe("Resolving a link in a note", () => {
  describe("when it opens a file", () => {
    it("returns the file, with everything after the first dot as its extension", async () => {
      expect((await seeded()).resolve("draw.excalidraw.md", "P/notes/N.md")).toMatchObject({
        path: "P/sketches/draw.excalidraw.md",
        name: "draw.excalidraw.md",
        extension: "excalidraw.md",
      });
    });
  });

  describe("when it opens nothing", () => {
    it("returns null", async () => {
      expect((await seeded()).resolve("missing", "P/notes/N.md")).toBeNull();
    });
  });
});

describe("Reading a linked file", () => {
  describe("when the file is there", () => {
    it("returns its text", async () => {
      const files = await seeded();
      expect(await files.readText(files.resolve("draw.excalidraw.md", "P/notes/N.md")!)).toBe("drawing");
    });
  });

  describe("when the file has gone", () => {
    const gone = { path: "P/gone.md", name: "gone.md", extension: "md", size: 1 };

    it("rejects a text read", async () => {
      await expect((await seeded()).readText(gone)).rejects.toThrow();
    });

    it("rejects a binary read", async () => {
      await expect((await seeded()).readBinary(gone)).rejects.toThrow();
    });
  });
});
