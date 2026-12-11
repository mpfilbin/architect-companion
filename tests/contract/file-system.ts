import { describe, expect, it } from "vitest";
import { NOT_TRASHED } from "../../src/kernel/files";
import type { FileChange, FileSystem } from "../../src/kernel/ports/FileSystem";

/** What the contract needs from each implementation under test, built fresh for every test. */
export interface FileSystemHarness {
  files: FileSystem;
  /** Writes a text file, creating its folders, before the test acts. */
  seed(path: string, text: string): Promise<void>;
  /** Makes the next trash fail, as Obsidian's can. */
  refuseTrash(): void;
}

/**
 * The behavior every `FileSystem` must have. Run it against each implementation, so the in-memory double that unit
 * tests use is known to behave like the vault adapter.
 */
export function fileSystemContract(make: () => Promise<FileSystemHarness>): void {
  const seeded = async () => {
    const harness = await make();
    await harness.seed("Projects/P/architect.json", "{}");
    await harness.seed("Projects/P/notes/idea.md", "# Idea");
    return harness;
  };

  const watching = async () => {
    const harness = await seeded();
    const changes: FileChange[] = [];
    const stop = harness.files.watch((change) => changes.push(change));
    return { ...harness, changes, stop };
  };

  describe("Looking up a path", () => {
    it("describes a file", async () => {
      const { files } = await seeded();
      expect(files.file("Projects/P/notes/idea.md")).toMatchObject({ path: "Projects/P/notes/idea.md", name: "idea.md", basename: "idea", extension: "md" });
    });

    it("finds no file where there is none", async () => {
      const { files } = await seeded();
      expect(files.file("Projects/P/missing.md")).toBeNull();
    });

    it("finds no file where there is a folder", async () => {
      const { files } = await seeded();
      expect(files.file("Projects/P/notes")).toBeNull();
    });

    it("knows a folder", async () => {
      const { files } = await seeded();
      expect(files.isFolder("Projects/P/notes")).toBe(true);
    });

    it("does not take a file for a folder", async () => {
      const { files } = await seeded();
      expect(files.isFolder("Projects/P/architect.json")).toBe(false);
    });
  });

  describe("Listing the vault", () => {
    it("lists every file", async () => {
      const { files } = await seeded();
      expect(files.files().map((file) => file.path).sort()).toEqual(["Projects/P/architect.json", "Projects/P/notes/idea.md"]);
    });

    it("lists every folder but the root", async () => {
      const { files } = await seeded();
      expect(files.folders().sort()).toEqual(["Projects", "Projects/P", "Projects/P/notes"]);
    });
  });

  describe("Reading a file", () => {
    it("returns its text", async () => {
      const { files } = await seeded();
      expect(await files.readText("Projects/P/notes/idea.md")).toBe("# Idea");
    });

    it("returns its text from disk when asked to", async () => {
      const { files } = await seeded();
      expect(await files.readTextFresh("Projects/P/notes/idea.md")).toBe("# Idea");
    });

    describe("when there is none", () => {
      it("rejects", async () => {
        const { files } = await seeded();
        await expect(files.readText("Projects/P/missing.md")).rejects.toThrow();
      });
    });
  });

  describe("Creating a file", () => {
    it("stores its text", async () => {
      const { files } = await seeded();
      await files.create("Projects/P/notes/new.md", "new");
      expect(await files.readText("Projects/P/notes/new.md")).toBe("new");
    });

    it("resolves to its entry", async () => {
      const { files } = await seeded();
      expect(await files.create("Projects/P/notes/new.md", "new")).toMatchObject({ path: "Projects/P/notes/new.md", basename: "new" });
    });

    it("tells watchers", async () => {
      const { files, changes } = await watching();
      await files.create("Projects/P/notes/new.md", "new");
      expect(changes).toEqual([{ type: "create", path: "Projects/P/notes/new.md" }]);
    });

    describe("when the path is taken", () => {
      it("rejects", async () => {
        const { files } = await seeded();
        await expect(files.create("Projects/P/notes/idea.md", "again")).rejects.toThrow();
      });
    });

    describe("when its folder does not exist", () => {
      it("rejects", async () => {
        const { files } = await seeded();
        await expect(files.create("Projects/P/nowhere/new.md", "new")).rejects.toThrow();
      });
    });
  });

  describe("Overwriting a file", () => {
    it("replaces its text", async () => {
      const { files } = await seeded();
      await files.overwrite("Projects/P/notes/idea.md", "changed");
      expect(await files.readText("Projects/P/notes/idea.md")).toBe("changed");
    });

    it("tells watchers", async () => {
      const { files, changes } = await watching();
      await files.overwrite("Projects/P/notes/idea.md", "changed");
      expect(changes).toEqual([{ type: "modify", path: "Projects/P/notes/idea.md" }]);
    });

    describe("when there is none", () => {
      it("rejects", async () => {
        const { files } = await seeded();
        await expect(files.overwrite("Projects/P/missing.md", "x")).rejects.toThrow();
      });
    });
  });

  describe("Updating a file", () => {
    it("passes the change its current text", async () => {
      const { files } = await seeded();
      const seen: string[] = [];
      await files.update("Projects/P/notes/idea.md", (text) => {
        seen.push(text);
        return text;
      });
      expect(seen).toEqual(["# Idea"]);
    });

    it("stores what the change returns", async () => {
      const { files } = await seeded();
      await files.update("Projects/P/notes/idea.md", (text) => `${text}!`);
      expect(await files.readText("Projects/P/notes/idea.md")).toBe("# Idea!");
    });

    it("resolves to the new text", async () => {
      const { files } = await seeded();
      expect(await files.update("Projects/P/notes/idea.md", (text) => `${text}!`)).toBe("# Idea!");
    });

    describe("when the change throws", () => {
      it("keeps the text", async () => {
        const { files } = await seeded();
        await files
          .update("Projects/P/notes/idea.md", () => {
            throw new Error("no");
          })
          .catch(() => undefined);
        expect(await files.readText("Projects/P/notes/idea.md")).toBe("# Idea");
      });
    });

    describe("when there is none", () => {
      it("rejects", async () => {
        const { files } = await seeded();
        await expect(files.update("Projects/P/missing.md", (text) => text)).rejects.toThrow();
      });
    });
  });

  describe("Creating a folder", () => {
    it("creates the folders above it", async () => {
      const { files } = await seeded();
      await files.createFolder("Projects/Q/sketches");
      expect(files.isFolder("Projects/Q")).toBe(true);
    });

    describe("when the path is taken", () => {
      it("rejects", async () => {
        const { files } = await seeded();
        await expect(files.createFolder("Projects/P/notes")).rejects.toThrow();
      });
    });
  });

  describe("Renaming a file", () => {
    const renamed = async () => {
      const harness = await watching();
      await harness.files.rename("Projects/P/notes/idea.md", "Projects/P/notes/plan.md");
      return harness;
    };

    it("moves its text to the new path", async () => {
      const { files } = await renamed();
      expect(await files.readText("Projects/P/notes/plan.md")).toBe("# Idea");
    });

    it("leaves nothing at the old path", async () => {
      const { files } = await renamed();
      expect(files.file("Projects/P/notes/idea.md")).toBeNull();
    });

    it("tells watchers where it came from", async () => {
      const { changes } = await renamed();
      expect(changes).toEqual([{ type: "rename", path: "Projects/P/notes/plan.md", oldPath: "Projects/P/notes/idea.md" }]);
    });

    describe("when the new path is taken", () => {
      it("rejects", async () => {
        const { files } = await seeded();
        await expect(files.rename("Projects/P/notes/idea.md", "Projects/P/architect.json")).rejects.toThrow();
      });
    });

    describe("when only the case changes", () => {
      it("renames it", async () => {
        const { files } = await seeded();
        await files.rename("Projects/P/notes/idea.md", "Projects/P/notes/Idea.md");
        expect(files.file("Projects/P/notes/Idea.md")?.name).toBe("Idea.md");
      });
    });
  });

  describe("Renaming a folder", () => {
    it("takes its files along", async () => {
      const { files } = await seeded();
      await files.rename("Projects/P/notes", "Projects/P/ideas");
      expect(await files.readText("Projects/P/ideas/idea.md")).toBe("# Idea");
    });
  });

  describe("Trashing", () => {
    describe("a file", () => {
      it("removes it", async () => {
        const { files } = await seeded();
        await files.trash("Projects/P/notes/idea.md");
        expect(files.file("Projects/P/notes/idea.md")).toBeNull();
      });

      it("tells watchers", async () => {
        const { files, changes } = await watching();
        await files.trash("Projects/P/notes/idea.md");
        expect(changes).toEqual([{ type: "delete", path: "Projects/P/notes/idea.md" }]);
      });
    });

    describe("a folder", () => {
      it("removes its files", async () => {
        const { files } = await seeded();
        await files.trash("Projects/P/notes");
        expect(files.file("Projects/P/notes/idea.md")).toBeNull();
      });
    });

    describe("when the trash refuses", () => {
      const refused = async () => {
        const harness = await seeded();
        harness.refuseTrash();
        const result = harness.files.trash("Projects/P/notes/idea.md");
        await result.catch(() => undefined);
        return { ...harness, result };
      };

      it("rejects, saying it was not trashed", async () => {
        await expect((await refused()).result).rejects.toThrow(NOT_TRASHED);
      });

      it("keeps the file", async () => {
        const { files } = await refused();
        expect(files.file("Projects/P/notes/idea.md")).not.toBeNull();
      });
    });
  });

  describe("Watching", () => {
    describe("after the watcher stops", () => {
      it("tells it nothing more", async () => {
        const { files, changes, stop } = await watching();
        stop();
        await files.create("Projects/P/notes/new.md", "new");
        expect(changes).toEqual([]);
      });
    });
  });
}
