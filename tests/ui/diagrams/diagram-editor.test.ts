import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { DiagramEditorModel } from "../../../src/ui/diagrams/diagram-editor";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { makeApp, seedProject } from "../../support/vault";

const FILE = "P/diagrams/flow.mmd";

async function setup(initial = "graph TD\n") {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, initial);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const doc = await project.store.readDiagram("flow.mmd");
  const onclose = vi.fn();
  const guard = new NavigationGuard();
  const model = new DiagramEditorModel({ project, doc, onclose, guard, notify: (message) => notices.push(message) });
  model.start();
  return { env, project, model, onclose, guard };
}

describe("The diagram editor model", () => {
  beforeEach(() => {
    resetObsidianStandIn();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  describe("when the source is edited twice, 500 ms apart", () => {
    const edited = async () => {
      const world = await setup();
      world.model.edit("graph LR");
      await vi.advanceTimersByTimeAsync(500);
      world.model.edit("graph LR\nA-->B");
      await vi.advanceTimersByTimeAsync(500);
      return world;
    };

    it("waits 600 ms after the last edit", async () => {
      expect((await edited()).env.vault.text(FILE)).toBe("graph TD\n");
    });

    describe("and the delay passes", () => {
      const saved = async () => {
        const world = await edited();
        await vi.advanceTimersByTimeAsync(100);
        await vi.waitFor(() => expect(world.env.vault.text(FILE)).toBe("graph LR\nA-->B\n"));
        return world;
      };

      it("saves the last edit", async () => {
        expect((await saved()).env.vault.text(FILE)).toBe("graph LR\nA-->B\n");
      });

      it("is no longer dirty", async () => {
        expect(get((await saved()).model.dirty)).toBe(false);
      });
    });
  });

  describe("when the file changes on disk and the editor is clean", () => {
    const changed = async () => {
      const world = await setup();
      await world.env.vault.seed(FILE, "graph BT\n");
      await world.project.reload();
      await vi.waitFor(() => expect(get(world.model.source)).toBe("graph BT\n"));
      return world;
    };

    it("replaces the editor's text", async () => {
      expect(get((await changed()).model.source)).toBe("graph BT\n");
    });

    it("raises no conflict", async () => {
      expect(get((await changed()).model.conflict)).toBeNull();
    });
  });

  describe("when the file changes on disk while edits are unsaved", () => {
    const conflicted = async () => {
      const world = await setup();
      world.model.edit("mine");
      await world.env.vault.seed(FILE, "theirs\n");
      await world.project.reload();
      await vi.waitFor(() => expect(get(world.model.conflict)).toBe("theirs\n"));
      return world;
    };

    it("raises a conflict with the disk text", async () => {
      expect(get((await conflicted()).model.conflict)).toBe("theirs\n");
    });

    it("holds navigation", async () => {
      expect((await conflicted()).guard.hasUnsavedChanges()).toBe(true);
    });

    it("does not overwrite the file", async () => {
      const { env } = await conflicted();
      await vi.advanceTimersByTimeAsync(1000);
      expect(env.vault.text(FILE)).toBe("theirs\n");
    });

    describe("and the user reloads from disk", () => {
      it("shows the disk text", async () => {
        const { model } = await conflicted();
        model.reloadFromDisk();
        expect(get(model.source)).toBe("theirs\n");
      });

      it("clears the conflict", async () => {
        const { model } = await conflicted();
        model.reloadFromDisk();
        expect(get(model.conflict)).toBeNull();
      });
    });

    describe("and the user keeps editing", () => {
      it("saves their text over the disk version", async () => {
        const { env, model } = await conflicted();
        model.keepEditing();
        await vi.advanceTimersByTimeAsync(600);
        await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("mine\n"));
      });
    });
  });

  describe("when a disk change arrives before the watcher reports it", () => {
    const raced = async () => {
      const world = await setup();
      world.model.edit("mine");
      await world.env.vault.seed(FILE, "theirs\n");
      await vi.advanceTimersByTimeAsync(600);
      await vi.waitFor(() => expect(get(world.model.conflict)).toBe("theirs\n"));
      return world;
    };

    it("raises a conflict", async () => {
      expect(get((await raced()).model.conflict)).toBe("theirs\n");
    });

    it("does not overwrite it", async () => {
      expect((await raced()).env.vault.text(FILE)).toBe("theirs\n");
    });
  });

  describe("when the file is deleted elsewhere", () => {
    const deleted = async () => {
      const world = await setup();
      await world.env.vault.delete(world.env.vault.getFileByPath(FILE)!);
      await world.project.reload();
      await vi.waitFor(() => expect(world.onclose).toHaveBeenCalled());
      return world;
    };

    it("closes", async () => {
      expect((await deleted()).onclose).toHaveBeenCalled();
    });

    it("says the diagram no longer exists", async () => {
      await deleted();
      expect(notices).toContain("That diagram no longer exists");
    });

    it("raises no conflict", async () => {
      expect(get((await deleted()).model.conflict)).toBeNull();
    });
  });

  describe("when the editor stops with a pending save", () => {
    it("flushes it", async () => {
      const { env, model } = await setup();
      model.edit("graph LR");
      model.stop();
      await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("graph LR\n"));
    });

    describe("and the file was deleted", () => {
      const stopped = async () => {
        const world = await setup();
        world.model.edit("graph LR");
        await world.env.vault.delete(world.env.vault.getFileByPath(FILE)!);
        world.model.stop();
        await vi.advanceTimersByTimeAsync(1000);
        return world;
      };

      it("does not close", async () => {
        expect((await stopped()).onclose).not.toHaveBeenCalled();
      });

      it("does not report the file gone", async () => {
        await stopped();
        expect(notices).not.toContain("That diagram no longer exists");
      });
    });

    describe("and the file changed on disk", () => {
      const stopped = async () => {
        const world = await setup();
        world.model.edit("mine");
        await world.env.vault.seed(FILE, "theirs\n");
        world.model.stop();
        await vi.waitFor(() => expect(notices).toContain("Your last edits to Flow weren't saved because the file changed on disk."));
        return world;
      };

      it("tells the user the edits were not saved", async () => {
        await stopped();
        expect(notices).toContain("Your last edits to Flow weren't saved because the file changed on disk.");
      });

      it("does not overwrite the disk change", async () => {
        expect((await stopped()).env.vault.text(FILE)).toBe("theirs\n");
      });
    });
  });

  describe("when the diagram is removed", () => {
    const removed = async () => {
      const world = await setup();
      world.model.edit("doomed");
      await world.model.remove();
      return world;
    };

    it("cancels the pending save and deletes the file", async () => {
      expect((await removed()).env.vault.text(FILE)).toBeUndefined();
    });

    it("closes", async () => {
      expect((await removed()).onclose).toHaveBeenCalled();
    });

    it("does not say the diagram no longer exists", async () => {
      await removed();
      expect(notices).not.toContain("That diagram no longer exists");
    });
  });

  describe("when the project reloads after the editor's own save", () => {
    const reloaded = async () => {
      const world = await setup();
      world.model.edit("graph LR");
      await vi.advanceTimersByTimeAsync(600);
      await vi.waitFor(() => expect(world.env.vault.text(FILE)).toBe("graph LR\n"));
      await world.project.reload();
      await vi.advanceTimersByTimeAsync(0);
      return world;
    };

    it("raises no conflict", async () => {
      expect(get((await reloaded()).model.conflict)).toBeNull();
    });

    it("keeps the source", async () => {
      expect(get((await reloaded()).model.source)).toBe("graph LR");
    });
  });

  describe("when an edit lands while a save is still writing", () => {
    const racing = async () => {
      const world = await setup();
      const original = world.project.store.saveDiagramSource.bind(world.project.store);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let inFlight = 0;
      let maxInFlight = 0;
      vi.spyOn(world.project.store, "saveDiagramSource").mockImplementation(async (fileName, source) => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        try {
          if (source === "first") await gate;
          return await original(fileName, source);
        } finally {
          inFlight--;
        }
      });
      world.model.edit("first");
      await vi.advanceTimersByTimeAsync(600);
      world.model.edit("second");
      await vi.advanceTimersByTimeAsync(600);
      release();
      await vi.waitFor(() => expect(world.env.vault.text(FILE)).toBe("second\n"));
      await world.project.reload();
      await vi.advanceTimersByTimeAsync(0);
      return { ...world, maxInFlight: () => maxInFlight };
    };

    it("runs one save at a time", async () => {
      expect((await racing()).maxInFlight()).toBe(1);
    });

    it("saves the later edit", async () => {
      expect((await racing()).env.vault.text(FILE)).toBe("second\n");
    });

    it("raises no conflict", async () => {
      expect(get((await racing()).model.conflict)).toBeNull();
    });

    it("is no longer dirty", async () => {
      expect(get((await racing()).model.dirty)).toBe(false);
    });
  });

  describe("when the file lacks a trailing newline", () => {
    describe("and the editor saves", () => {
      const saved = async () => {
        const world = await setup("graph TD");
        world.model.edit("graph LR");
        await vi.advanceTimersByTimeAsync(600);
        await vi.waitFor(() => expect(world.env.vault.text(FILE)).toBe("graph LR\n"));
        return world;
      };

      it("saves with one", async () => {
        expect((await saved()).env.vault.text(FILE)).toBe("graph LR\n");
      });

      it("raises no false conflict", async () => {
        expect(get((await saved()).model.conflict)).toBeNull();
      });
    });

    describe("and the disk changes under unsaved edits", () => {
      const conflicted = async () => {
        const world = await setup("graph TD");
        world.model.edit("mine");
        await world.env.vault.seed(FILE, "theirs");
        await world.project.reload();
        await vi.waitFor(() => expect(get(world.model.conflict)).toBe("theirs\n"));
        return world;
      };

      it("still sees the external change", async () => {
        expect(get((await conflicted()).model.conflict)).toBe("theirs\n");
      });

      it("leaves the file as it was", async () => {
        expect((await conflicted()).env.vault.text(FILE)).toBe("theirs");
      });
    });
  });
});
