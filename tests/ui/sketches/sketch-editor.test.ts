import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { SKETCH_LOAD_ERROR, SketchEditorModel } from "../../../src/ui/sketches/sketch-editor";
import { ProjectState } from "../../../src/ui/state";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/sketches/s.tldr";
const BROKEN = "{broken";
const snap = (n: number) => ({ document: { n }, session: {} });
const text = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

async function setup(initial = "{}\n", confirm: boolean | "throws" = true) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, initial);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const doc = await project.store.readSketch("s.tldr");
  const onreload = vi.fn();
  const onclose = vi.fn();
  const confirmReplace = vi.fn(async () => {
    if (confirm === "throws") throw new Error("dialog failed");
    return confirm;
  });
  const guard = new NavigationGuard();
  const model = new SketchEditorModel({ project, doc, onclose, onreload, confirmReplace, guard, notify: (message) => env.notifier.notify(message) });
  model.start();
  return { env, project, model, onreload, onclose, confirmReplace, guard };
}

describe("The sketch editor model", () => {
  describe("when the canvas changes", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    describe("twice, 600 ms apart", () => {
      const edited = async () => {
        const world = await setup();
        world.model.changed(snap(1));
        await vi.advanceTimersByTimeAsync(600);
        world.model.changed(snap(2));
        await vi.advanceTimersByTimeAsync(600);
        return world;
      };

      it("waits for 700 ms after the last change", async () => {
        expect((await edited()).env.vault.text(FILE)).toBe("{}\n");
      });

      it("then saves the last one, in the app's JSON format", async () => {
        const { env } = await edited();
        await vi.advanceTimersByTimeAsync(100);
        await vi.waitFor(() => expect(env.vault.text(FILE)).toBe(text(snap(2))));
      });
    });

    describe("a hundred times", () => {
      const edited = async () => {
        const world = await setup();
        let serialised = 0;
        const counted = (n: number) => ({ ...snap(n), toJSON() { serialised += 1; return snap(n); } });
        for (let n = 1; n <= 100; n += 1) world.model.changed(counted(n));
        return { ...world, serialised: () => serialised };
      };

      it("does not write the sketch out as text for every change", async () => {
        expect((await edited()).serialised()).toBe(0);
      });

      it("writes the last one when it saves", async () => {
        const { env } = await edited();
        await vi.advanceTimersByTimeAsync(800);
        await vi.waitFor(() => expect(env.vault.text(FILE)).toBe(text(snap(100))));
      });

      it("writes it out as text at most twice", async () => {
        const { env, serialised } = await edited();
        await vi.advanceTimersByTimeAsync(800);
        await vi.waitFor(() => expect(env.vault.text(FILE)).toBe(text(snap(100))));
        expect(serialised()).toBeLessThanOrEqual(2);
      });
    });
  });

  describe("when the file changes on disk and the canvas is clean", () => {
    it("reloads the canvas", async () => {
      const { env, project, onreload } = await setup();
      await env.vault.seed(FILE, text(snap(9)));
      await project.reload();
      await vi.waitFor(() => expect(onreload).toHaveBeenCalledWith(snap(9)));
    });
  });

  describe("when the file changes on disk while edits are unsaved", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const conflicted = async () => {
      const world = await setup();
      world.model.changed(snap(1));
      await world.env.vault.seed(FILE, text(snap(9)));
      await world.project.reload();
      await vi.waitFor(() => expect(get(world.model.conflict)).toBe(text(snap(9))));
      return world;
    };

    it("raises a conflict", async () => {
      expect(get((await conflicted()).model.conflict)).toBe(text(snap(9)));
    });

    it("holds navigation", async () => {
      expect((await conflicted()).guard.hasUnsavedChanges()).toBe(true);
    });

    it("does not overwrite the disk change", async () => {
      const { env } = await conflicted();
      await vi.advanceTimersByTimeAsync(2000);
      expect(env.vault.text(FILE)).toBe(text(snap(9)));
    });
  });

  describe("when the file is unreadable", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("reports the problem", async () => {
      expect(get((await setup(BROKEN)).model.problem)).toBe(SKETCH_LOAD_ERROR);
    });

    it("does not hold navigation before anything is drawn", async () => {
      expect((await setup(BROKEN)).guard.hasUnsavedChanges()).toBe(false);
    });

    it("holds navigation once something is drawn", async () => {
      const { model, guard } = await setup(BROKEN);
      model.changed(snap(1));
      expect(guard.hasUnsavedChanges()).toBe(true);
    });

    describe("and the user confirms replacing it", () => {
      const replaced = async () => {
        const world = await setup(BROKEN, true);
        world.model.changed(snap(1));
        await vi.advanceTimersByTimeAsync(700);
        await vi.waitFor(() => expect(get(world.model.problem)).toBeNull());
        return world;
      };

      it("asks once", async () => {
        expect((await replaced()).confirmReplace).toHaveBeenCalledTimes(1);
      });

      it("replaces the file", async () => {
        expect((await replaced()).env.vault.text(FILE)).toBe(text(snap(1)));
      });

      it("clears the problem", async () => {
        expect(get((await replaced()).model.problem)).toBeNull();
      });

      it("stops holding navigation", async () => {
        expect((await replaced()).guard.hasUnsavedChanges()).toBe(false);
      });
    });

    describe("and the user declines", () => {
      const declined = async () => {
        const world = await setup(BROKEN, false);
        world.model.changed(snap(1));
        await vi.advanceTimersByTimeAsync(700);
        await vi.waitFor(() => expect(get(world.model.blocked)).toBe(true));
        return world;
      };

      it("blocks saving", async () => {
        expect(get((await declined()).model.blocked)).toBe(true);
      });

      it("leaves the file alone", async () => {
        expect((await declined()).env.vault.text(FILE)).toBe(BROKEN);
      });

      it("holds navigation", async () => {
        expect((await declined()).guard.hasUnsavedChanges()).toBe(true);
      });

      it("stays blocked for later changes", async () => {
        const { env, model } = await declined();
        model.changed(snap(2));
        await vi.advanceTimersByTimeAsync(2000);
        expect(env.vault.text(FILE)).toBe(BROKEN);
      });

      describe("and then chooses Save anyway", () => {
        const forced = async () => {
          const world = await declined();
          world.model.changed(snap(2));
          world.model.saveAnyway();
          await vi.waitFor(() => expect(world.env.vault.text(FILE)).toBe(text(snap(2))));
          return world;
        };

        it("saves the latest", async () => {
          expect((await forced()).env.vault.text(FILE)).toBe(text(snap(2)));
        });

        it("unblocks saving", async () => {
          expect(get((await forced()).model.blocked)).toBe(false);
        });
      });
    });

    describe("and the confirmation fails", () => {
      const failed = async () => {
        const world = await setup(BROKEN, "throws");
        world.model.changed(snap(1));
        await vi.advanceTimersByTimeAsync(700);
        await vi.waitFor(() => expect(get(world.model.blocked)).toBe(true));
        return world;
      };

      it("treats it as declined", async () => {
        expect(get((await failed()).model.blocked)).toBe(true);
      });

      it("leaves the file alone", async () => {
        expect((await failed()).env.vault.text(FILE)).toBe(BROKEN);
      });

      it("holds navigation", async () => {
        expect((await failed()).guard.hasUnsavedChanges()).toBe(true);
      });
    });

    describe("and the user leaves before confirming", () => {
      const left = async () => {
        const world = await setup(BROKEN, true);
        world.model.changed(snap(1));
        world.model.stop();
        await vi.advanceTimersByTimeAsync(2000);
        return world;
      };

      it("does not ask to replace it", async () => {
        expect((await left()).confirmReplace).not.toHaveBeenCalled();
      });

      it("leaves the file alone", async () => {
        expect((await left()).env.vault.text(FILE)).toBe(BROKEN);
      });

      it("says the edits were not saved", async () => {
        await left();
        expect(notices).toEqual(["Your edits to S weren't saved because the sketch file couldn't be read."]);
      });
    });

    describe("and the user leaves having drawn nothing", () => {
      it("gives no notice", async () => {
        const { model } = await setup(BROKEN, true);
        model.stop();
        expect(notices).toEqual([]);
      });
    });
  });

  describe("when the canvas fails to load", () => {
    it("starts with no problem", async () => {
      expect(get((await setup(text(snap(1)))).model.problem)).toBeNull();
    });

    it("treats it as unreadable", async () => {
      const { model } = await setup(text(snap(1)));
      model.loadFailed();
      expect(get(model.problem)).toBe(SKETCH_LOAD_ERROR);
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

    it("says the sketch no longer exists", async () => {
      await deleted();
      expect(notices).toContain("That sketch no longer exists");
    });
  });
});
