import { describe, expect, it } from "vitest";
import { obsidianVault } from "../../../src/infrastructure/obsidian/vault";
import { makeApp } from "../../support/vault";

async function seeded() {
  const env = makeApp();
  await env.vault.seed("Team/Weekly.md", "---\nowner: Ann\n---\nBody\n");
  return { env, vault: obsidianVault(env.app) };
}

describe("The Obsidian vault ports", () => {
  describe("Resolving a link", () => {
    it("finds the file it opens", async () => {
      expect((await seeded()).vault.links.resolve("Weekly", "P/notes.md")).toBe("Team/Weekly.md");
    });

    it("finds nothing for a link that resolves to no file", async () => {
      expect((await seeded()).vault.links.resolve("Missing", "P/notes.md")).toBeNull();
    });
  });

  describe("Writing link text", () => {
    it("gives the shortest text, without .md", async () => {
      expect((await seeded()).vault.links.linktext("Team/Weekly.md", "P/notes.md")).toBe("Weekly");
    });

    it("rejects a path with no file", async () => {
      const { vault } = await seeded();
      expect(() => vault.links.linktext("Team/Missing.md", "P/notes.md")).toThrow();
    });
  });

  describe("Updating front matter", () => {
    it("writes the change and keeps the body", async () => {
      const { env, vault } = await seeded();
      await vault.frontMatter.update("Team/Weekly.md", (frontMatter) => {
        frontMatter.owner = "Bo";
      });
      expect(env.vault.text("Team/Weekly.md")).toBe("---\nowner: Bo\n---\nBody\n");
    });

    it("rejects a path with no note", async () => {
      const { vault } = await seeded();
      await expect(vault.frontMatter.update("Team/Missing.md", () => undefined)).rejects.toThrow();
    });
  });

  describe("Reading and writing YAML", () => {
    it("reads back what it wrote", async () => {
      const { vault } = await seeded();
      expect(vault.yaml.parse(vault.yaml.stringify({ a: [1, "b"] }))).toEqual({ a: [1, "b"] });
    });
  });
});
