import { describe, expect, it } from "vitest";
import { VaultFileSystem } from "../../../src/infrastructure/obsidian/VaultFileSystem";
import { fileSystemContract } from "../../contract/file-system";
import { makeApp } from "../../support/vault";

function vaultFiles() {
  const env = makeApp();
  return { env, files: new VaultFileSystem(env.app) };
}

describe("The vault file system", () => {
  fileSystemContract(async () => {
    const { env, files } = vaultFiles();
    return {
      files,
      seed: async (path, text) => void (await env.vault.seed(path, text)),
      refuseTrash: () => (env.app.fileManager.trashFile = async () => false),
    };
  });

  describe("Reading a file changed outside Obsidian", () => {
    const changedOutside = async () => {
      const { env, files } = vaultFiles();
      await env.vault.seed("note.md", "old");
      env.vault.holdStale("note.md");
      env.vault.poke("note.md", "new");
      return files;
    };

    it("may return the cached text", async () => {
      expect(await (await changedOutside()).readText("note.md")).toBe("old");
    });

    it("returns the text on disk when asked to", async () => {
      expect(await (await changedOutside()).readTextFresh("note.md")).toBe("new");
    });
  });

  describe("Renaming a file", () => {
    it("goes through the file manager, so links are updated", async () => {
      const { env, files } = vaultFiles();
      await env.vault.seed("note.md", "x");
      const calls: string[] = [];
      const rename = env.app.fileManager.renameFile.bind(env.app.fileManager);
      env.app.fileManager.renameFile = async (file, to) => {
        calls.push(to);
        return rename(file, to);
      };
      await files.rename("note.md", "moved.md");
      expect(calls).toEqual(["moved.md"]);
    });
  });
});
