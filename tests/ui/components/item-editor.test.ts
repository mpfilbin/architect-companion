import { get } from "svelte/store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ItemEditor, syncFromDisk } from "../../../src/ui/components/item-editor";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { ProjectState } from "../../../src/ui/state";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import type { ArchitectureRisk } from "../../../src/domain/types";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/risks/risks.json";
const risk = (overrides: Partial<ArchitectureRisk> = {}): ArchitectureRisk => ({
  id: "RSK-001", name: "Lock-in", description: "", category: "technical", admPhase: "G", initialEffect: "marginal",
  initialFrequency: "occasional", mitigation: "", residualEffect: "marginal", residualFrequency: "occasional",
  owner: "", status: "identified", adrIds: [], notes: "", ...overrides,
});
const file = (...items: ArchitectureRisk[]) => `${JSON.stringify({ items }, null, 2)}\n`;

async function setup(initialId: string | null, options: { guard?: boolean } = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, file(risk()));
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const onclose = vi.fn();
  const guard = new NavigationGuard();
  const initial = initialId ? get(project.current)!.snapshot.risks.items.find((r) => r.id === initialId) ?? null : null;
  const editor = new ItemEditor<ArchitectureRisk>({
    project,
    initial,
    blank: () => risk({ id: "RSK-002", name: "" }),
    find: (view, loaded) => view.snapshot.risks.items.find((r) => r.id === loaded.id),
    goneMessage: "That risk no longer exists",
    onclose,
    ...(options.guard ? { guard } : {}),
  });
  editor.start();
  return { env, project, editor, onclose, guard };
}
const saveRisk = (editor: ItemEditor<ArchitectureRisk>) => editor.save((store, draft) => store.upsertRisk(draft), "Risk saved");

describe("Syncing an item with the disk", () => {
  const a = () => risk();

  describe("when the draft is new", () => {
    it("is unchanged", () => {
      expect(syncFromDisk({ loaded: null, draft: a() }, undefined)).toEqual({ kind: "unchanged" });
    });
  });

  describe("when the item is gone from the disk", () => {
    it("reports it gone", () => {
      expect(syncFromDisk({ loaded: a(), draft: a() }, undefined)).toEqual({ kind: "gone" });
    });
  });

  describe("when the disk changed", () => {
    it("replaces a clean draft", () => {
      expect(syncFromDisk({ loaded: a(), draft: a() }, risk({ notes: "x" }))).toEqual({ kind: "replace", value: risk({ notes: "x" }) });
    });

    it("flags a conflict with a dirty draft", () => {
      expect(syncFromDisk({ loaded: a(), draft: risk({ name: "mine" }) }, risk({ notes: "x" }))).toEqual({ kind: "conflict", value: risk({ notes: "x" }) });
    });
  });
});

describe("The item editor", () => {
  describe("when more is typed while a save is running", () => {
    const saved = async () => {
      const { editor } = await setup("RSK-001");
      editor.draft.update((d) => ({ ...d, name: "Sent" }));
      let finish: () => void = () => {};
      const saving = editor.save(async (store, draft) => {
        await new Promise<void>((resolve) => (finish = resolve));
        return store.upsertRisk(draft);
      }, "Risk saved");
      await vi.waitFor(() => expect(get(editor.saving)).toBe(true));
      editor.draft.update((d) => ({ ...d, description: "Typed during the save" }));
      finish();
      await saving;
      return editor;
    };

    it("keeps what was typed", async () => {
      expect(get((await saved()).draft)).toMatchObject({ name: "Sent", description: "Typed during the save" });
    });

    it("records only what was sent as loaded", async () => {
      expect(get((await saved()).loaded)).toMatchObject({ name: "Sent", description: "" });
    });

    it("counts as unsaved", async () => {
      expect(get((await saved()).dirty)).toBe(true);
    });
  });

  describe("when a new item's draft is edited while it saves", () => {
    const saved = async () => {
      const { editor } = await setup(null);
      editor.draft.update((d) => ({ ...d, name: "First" }));
      let finish: () => void = () => {};
      const saving = editor.save(async (store, draft) => {
        await new Promise<void>((resolve) => (finish = resolve));
        return store.upsertRisk(draft, { isNew: true });
      }, "Risk saved");
      await vi.waitFor(() => expect(get(editor.saving)).toBe(true));
      editor.draft.update((d) => ({ ...d, description: "More" }));
      finish();
      return { editor, result: await saving };
    };

    it("gives the draft the id it was saved under", async () => {
      const { editor, result } = await saved();
      expect(get(editor.draft).id).toBe(result!.id);
    });

    it("keeps the later edit", async () => {
      expect(get((await saved()).editor.draft).description).toBe("More");
    });
  });

  describe("when a new draft is saved", () => {
    const saved = async () => {
      const { editor } = await setup(null);
      const isNewBefore = get(editor.isNew);
      editor.draft.update((d) => ({ ...d, name: "Key person" }));
      return { editor, isNewBefore, result: await saveRisk(editor) };
    };

    it("starts as new", async () => {
      expect((await saved()).isNewBefore).toBe(true);
    });

    it("returns the saved item", async () => {
      expect((await saved()).result?.name).toBe("Key person");
    });

    it("is no longer new", async () => {
      expect(get((await saved()).editor.isNew)).toBe(false);
    });

    it("is clean", async () => {
      expect(get((await saved()).editor.dirty)).toBe(false);
    });

    it("says it was saved", async () => {
      await saved();
      expect(notices).toContain("Risk saved");
    });
  });

  describe("when saving fails", () => {
    const failed = async () => {
      const { editor } = await setup(null);
      return { editor, result: await saveRisk(editor) };
    };

    it("returns nothing", async () => {
      expect((await failed()).result).toBeUndefined();
    });

    it("reports the error", async () => {
      await failed();
      expect(notices).toContain("Risk name is required");
    });

    it("stops saving", async () => {
      expect(get((await failed()).editor.saving)).toBe(false);
    });
  });

  describe("when the file changes on disk", () => {
    it("reloads silently when clean", async () => {
      const { env, project, editor } = await setup("RSK-001");
      await env.vault.seed(FILE, file(risk({ notes: "external 1" })));
      await project.reload();
      expect(get(editor.draft).notes).toBe("external 1");
    });

    describe("and the draft is dirty", () => {
      const conflicted = async () => {
        const world = await setup("RSK-001");
        world.editor.draft.update((d) => ({ ...d, owner: "me" }));
        await world.env.vault.seed(FILE, file(risk({ notes: "external 2" })));
        await world.project.reload();
        return world;
      };

      it("flags a conflict", async () => {
        expect(get((await conflicted()).editor.conflict)?.notes).toBe("external 2");
      });

      it("clears it on keep editing", async () => {
        const { editor } = await conflicted();
        editor.keepEditing();
        expect(get(editor.conflict)).toBeNull();
      });

      it("keeps the user's edits on keep editing", async () => {
        const { editor } = await conflicted();
        editor.keepEditing();
        expect(get(editor.draft).owner).toBe("me");
      });
    });
  });

  describe("when the item disappears", () => {
    const gone = async () => {
      const world = await setup("RSK-001");
      await world.env.vault.seed(FILE, file());
      await world.project.reload();
      return world;
    };

    it("says so", async () => {
      await gone();
      expect(notices).toContain("That risk no longer exists");
    });

    it("closes once", async () => {
      expect((await gone()).onclose).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the data file becomes unreadable", () => {
    const broken = async () => {
      const world = await setup("RSK-001");
      world.editor.draft.update((d) => ({ ...d, mitigation: "Typed, not yet saved" }));
      await world.env.vault.poke(FILE, "{ <<<<<<< conflict");
      await world.project.reload();
      await world.project.reload();
      return world;
    };

    it("keeps the form open", async () => {
      expect((await broken()).onclose).not.toHaveBeenCalled();
    });

    it("does not say the item is gone", async () => {
      await broken();
      expect(notices).not.toContain("That risk no longer exists");
    });

    it("tells the user once", async () => {
      await broken();
      expect(notices.filter((n) => n.startsWith("A data file could not be read"))).toHaveLength(1);
    });

    it("keeps the typed edits", async () => {
      expect(get((await broken()).editor.draft).mitigation).toBe("Typed, not yet saved");
    });

    it("still counts them as unsaved", async () => {
      expect((await broken()).editor.hasUnsavedChanges()).toBe(true);
    });

    it("refuses to save", async () => {
      expect(await saveRisk((await broken()).editor)).toBeUndefined();
    });

    it("leaves the file alone", async () => {
      const { env, editor } = await broken();
      await saveRisk(editor);
      expect(env.vault.text(FILE)).toBe("{ <<<<<<< conflict");
    });

    describe("and is fixed", () => {
      const fixed = async () => {
        const world = await setup("RSK-001");
        world.editor.draft.update((d) => ({ ...d, mitigation: "Mine" }));
        await world.env.vault.poke(FILE, "{ broken");
        await world.project.reload();
        await world.env.vault.poke(FILE, file(risk({ owner: "Theirs" })));
        await world.project.reload();
        return world;
      };

      it("does not close", async () => {
        expect((await fixed()).onclose).not.toHaveBeenCalled();
      });

      it("brings the item back as a conflict", async () => {
        expect(get((await fixed()).editor.conflict)?.owner).toBe("Theirs");
      });

      it("keeps the user's edits", async () => {
        expect(get((await fixed()).editor.draft).mitigation).toBe("Mine");
      });
    });
  });

  describe("when a delete fails", () => {
    const failed = async () => {
      const world = await setup("RSK-001");
      return { ...world, result: await world.editor.remove(async () => { throw new Error("nope"); }) };
    };

    it("returns false", async () => {
      expect((await failed()).result).toBe(false);
    });

    it("does not close", async () => {
      expect((await failed()).onclose).not.toHaveBeenCalled();
    });
  });

  describe("when a delete succeeds", () => {
    const deleted = async () => {
      const world = await setup("RSK-001");
      return { ...world, result: await world.editor.remove((store, loaded) => store.deleteRisk(loaded.id)) };
    };

    it("returns true", async () => {
      expect((await deleted()).result).toBe(true);
    });

    it("closes once", async () => {
      expect((await deleted()).onclose).toHaveBeenCalledTimes(1);
    });

    it("does not say the item is gone", async () => {
      await deleted();
      expect(notices).not.toContain("That risk no longer exists");
    });
  });

  describe("when a second save starts while one is in flight", () => {
    it("ignores it", async () => {
      const { editor } = await setup(null);
      editor.draft.update((d) => ({ ...d, name: "Once" }));
      const work = vi.fn((store: ProjectStore, draft: ArchitectureRisk) => store.upsertRisk(draft));
      await Promise.all([editor.save(work, "Risk saved"), editor.save(work, "Risk saved")]);
      expect(work).toHaveBeenCalledTimes(1);
    });
  });
});

describe("The item editor's unsaved-changes guard", () => {
  describe("for an existing item", () => {
    it("reports no unsaved changes before an edit", async () => {
      expect((await setup("RSK-001", { guard: true })).guard.hasUnsavedChanges()).toBe(false);
    });

    it("reports unsaved changes after an edit", async () => {
      const { editor, guard } = await setup("RSK-001", { guard: true });
      editor.draft.update((d) => ({ ...d, name: "Changed" }));
      expect(guard.hasUnsavedChanges()).toBe(true);
    });
  });

  describe("for a new item", () => {
    it("reports no unsaved changes before an edit", async () => {
      expect((await setup(null, { guard: true })).guard.hasUnsavedChanges()).toBe(false);
    });

    it("reports unsaved changes after an edit", async () => {
      const { editor, guard } = await setup(null, { guard: true });
      editor.draft.update((d) => ({ ...d, name: "Typed" }));
      expect(guard.hasUnsavedChanges()).toBe(true);
    });
  });

  describe("after a save", () => {
    it("is clean again", async () => {
      const { editor, guard } = await setup("RSK-001", { guard: true });
      editor.draft.update((d) => ({ ...d, name: "Changed" }));
      await saveRisk(editor);
      expect(guard.hasUnsavedChanges()).toBe(false);
    });
  });

  describe("after the editor stops", () => {
    it("unregisters", async () => {
      const { editor, guard } = await setup("RSK-001", { guard: true });
      editor.draft.update((d) => ({ ...d, name: "Again" }));
      editor.stop();
      expect(guard.hasUnsavedChanges()).toBe(false);
    });
  });

  describe("when leave() is called with unsaved changes", () => {
    const left = async () => {
      const world = await setup("RSK-001", { guard: true });
      world.editor.draft.update((d) => ({ ...d, name: "Changed" }));
      world.editor.leave();
      return world;
    };

    it("calls onclose", async () => {
      expect((await left()).onclose).toHaveBeenCalledTimes(1);
    });

    it("still reports the unsaved changes", async () => {
      expect((await left()).guard.hasUnsavedChanges()).toBe(true);
    });
  });

  describe("when close() is called with unsaved changes", () => {
    it("never asks", async () => {
      const { editor, guard } = await setup("RSK-001", { guard: true });
      editor.draft.update((d) => ({ ...d, name: "Changed" }));
      editor.close();
      expect(guard.hasUnsavedChanges()).toBe(false);
    });
  });
});
