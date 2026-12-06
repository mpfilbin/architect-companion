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

const risk = (overrides: Partial<ArchitectureRisk> = {}): ArchitectureRisk => ({
  id: "RSK-001", name: "Lock-in", description: "", category: "technical", admPhase: "G", initialEffect: "marginal",
  initialFrequency: "occasional", mitigation: "", residualEffect: "marginal", residualFrequency: "occasional",
  owner: "", status: "identified", adrIds: [], notes: "", ...overrides,
});

async function setup(initialId: string | null) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/risks/risks.json", `${JSON.stringify({ items: [risk()] }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onclose = vi.fn();
  const initial = initialId ? get(project.current)!.snapshot.risks.items.find((r) => r.id === initialId) ?? null : null;
  const editor = new ItemEditor<ArchitectureRisk>({
    project,
    initial,
    blank: () => risk({ id: "RSK-002", name: "" }),
    find: (view, loaded) => view.snapshot.risks.items.find((r) => r.id === loaded.id),
    goneMessage: "That risk no longer exists",
    onclose,
  });
  editor.start();
  return { env, project, editor, onclose };
}

describe("syncFromDisk", () => {
  it("behaves like the Decisions editor", () => {
    const a = risk();
    expect(syncFromDisk({ loaded: null, draft: a }, undefined)).toEqual({ kind: "unchanged" });
    expect(syncFromDisk({ loaded: a, draft: a }, undefined)).toEqual({ kind: "gone" });
    expect(syncFromDisk({ loaded: a, draft: a }, risk({ notes: "x" }))).toEqual({ kind: "replace", value: risk({ notes: "x" }) });
    expect(syncFromDisk({ loaded: a, draft: risk({ name: "mine" }) }, risk({ notes: "x" }))).toEqual({ kind: "conflict", value: risk({ notes: "x" }) });
  });
});

describe("ItemEditor", () => {
  it("keeps what was typed while the save was running, and then counts as unsaved", async () => {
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
    expect(get(editor.draft)).toMatchObject({ name: "Sent", description: "Typed during the save" });
    expect(get(editor.loaded)).toMatchObject({ name: "Sent", description: "" });
    expect(get(editor.dirty)).toBe(true);
  });

  it("gives a new item's edited draft the id it was saved under", async () => {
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
    const saved = await saving;
    expect(get(editor.draft).id).toBe(saved!.id);
    expect(get(editor.draft).description).toBe("More");
  });

  it("starts a new draft and saves it", async () => {
    const { editor } = await setup(null);
    expect(get(editor.isNew)).toBe(true);
    editor.draft.update((d) => ({ ...d, name: "Key person" }));
    const saved = await editor.save((store, draft) => store.upsertRisk(draft), "Risk saved");
    expect(saved?.name).toBe("Key person");
    expect(get(editor.isNew)).toBe(false);
    expect(get(editor.dirty)).toBe(false);
    expect(notices).toContain("Risk saved");
  });

  it("keeps the draft and reports the error when saving fails", async () => {
    const { editor } = await setup(null);
    const saved = await editor.save((store, draft) => store.upsertRisk(draft), "Risk saved");
    expect(saved).toBeUndefined();
    expect(notices).toContain("Risk name is required");
    expect(get(editor.saving)).toBe(false);
  });

  it("reloads silently when clean and flags a conflict when dirty", async () => {
    const { env, project, editor } = await setup("RSK-001");
    await env.vault.seed("P/risks/risks.json", `${JSON.stringify({ items: [risk({ notes: "external 1" })] }, null, 2)}\n`);
    await project.reload();
    expect(get(editor.draft).notes).toBe("external 1");
    editor.draft.update((d) => ({ ...d, owner: "me" }));
    await env.vault.seed("P/risks/risks.json", `${JSON.stringify({ items: [risk({ notes: "external 2" })] }, null, 2)}\n`);
    await project.reload();
    expect(get(editor.conflict)?.notes).toBe("external 2");
    editor.keepEditing();
    expect(get(editor.conflict)).toBeNull();
    expect(get(editor.draft).owner).toBe("me");
  });

  it("closes with a notice when the item disappears", async () => {
    const { env, project, onclose } = await setup("RSK-001");
    await env.vault.seed("P/risks/risks.json", `${JSON.stringify({ items: [] }, null, 2)}\n`);
    await project.reload();
    expect(notices).toContain("That risk no longer exists");
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it("keeps the form and the typed edits when the data file becomes unreadable, and tells the user once", async () => {
    const { env, project, editor, onclose } = await setup("RSK-001");
    editor.draft.update((d) => ({ ...d, mitigation: "Typed, not yet saved" }));
    await env.vault.poke("P/risks/risks.json", "{ <<<<<<< conflict");
    await project.reload();
    await project.reload();
    expect(onclose).not.toHaveBeenCalled();
    expect(notices).not.toContain("That risk no longer exists");
    expect(notices.filter((n) => n.startsWith("A data file could not be read"))).toHaveLength(1);
    expect(get(editor.draft).mitigation).toBe("Typed, not yet saved");
    expect(editor.hasUnsavedChanges()).toBe(true);
    // Saving is refused by the store, which leaves the file alone.
    const result = await editor.save((store, draft) => store.upsertRisk(draft), "Risk saved");
    expect(result).toBeUndefined();
    expect(env.vault.text("P/risks/risks.json")).toBe("{ <<<<<<< conflict");
  });

  it("brings the item back as a conflict once the file is fixed, instead of losing the edits", async () => {
    const { env, project, editor, onclose } = await setup("RSK-001");
    editor.draft.update((d) => ({ ...d, mitigation: "Mine" }));
    await env.vault.poke("P/risks/risks.json", "{ broken");
    await project.reload();
    await env.vault.poke("P/risks/risks.json", `${JSON.stringify({ items: [risk({ owner: "Theirs" })] }, null, 2)}\n`);
    await project.reload();
    expect(onclose).not.toHaveBeenCalled();
    expect(get(editor.conflict)?.owner).toBe("Theirs");
    expect(get(editor.draft).mitigation).toBe("Mine");
  });

  it("closes only when a delete succeeds", async () => {
    const { editor, onclose } = await setup("RSK-001");
    expect(await editor.remove(async () => { throw new Error("nope"); })).toBe(false);
    expect(onclose).not.toHaveBeenCalled();
    expect(await editor.remove((store, loaded) => store.deleteRisk(loaded.id))).toBe(true);
    expect(onclose).toHaveBeenCalledTimes(1);
    expect(notices).not.toContain("That risk no longer exists");
  });

  it("ignores a second save while one is in flight", async () => {
    const { editor } = await setup(null);
    editor.draft.update((d) => ({ ...d, name: "Once" }));
    const work = vi.fn((store: ProjectStore, draft: ArchitectureRisk) => store.upsertRisk(draft));
    await Promise.all([editor.save(work, "Risk saved"), editor.save(work, "Risk saved")]);
    expect(work).toHaveBeenCalledTimes(1);
  });
});

describe("ItemEditor unsaved-changes guard", () => {
  async function guarded(initialId: string | null) {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/risks/risks.json", `${JSON.stringify({ items: [risk()] }, null, 2)}\n`);
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const guard = new NavigationGuard();
    const onclose = vi.fn();
    const initial = initialId ? get(project.current)!.snapshot.risks.items.find((r) => r.id === initialId) ?? null : null;
    const editor = new ItemEditor<ArchitectureRisk>({
      project, initial, guard, onclose,
      blank: () => risk({ id: "RSK-002", name: "" }),
      find: (view, loaded) => view.snapshot.risks.items.find((r) => r.id === loaded.id),
      goneMessage: "That risk no longer exists",
    });
    editor.start();
    return { project, guard, editor, onclose };
  }

  it("reports unsaved changes only after an edit, for existing and new items", async () => {
    const existing = await guarded("RSK-001");
    expect(existing.guard.hasUnsavedChanges()).toBe(false);
    existing.editor.draft.update((d) => ({ ...d, name: "Changed" }));
    expect(existing.guard.hasUnsavedChanges()).toBe(true);

    const fresh = await guarded(null);
    expect(fresh.guard.hasUnsavedChanges()).toBe(false);
    fresh.editor.draft.update((d) => ({ ...d, name: "Typed" }));
    expect(fresh.guard.hasUnsavedChanges()).toBe(true);
  });

  it("is clean again after a save, and unregisters on stop", async () => {
    const { guard, editor } = await guarded("RSK-001");
    editor.draft.update((d) => ({ ...d, name: "Changed" }));
    await editor.save((store, value) => store.upsertRisk(value), "Risk saved");
    expect(guard.hasUnsavedChanges()).toBe(false);
    editor.draft.update((d) => ({ ...d, name: "Again" }));
    editor.stop();
    expect(guard.hasUnsavedChanges()).toBe(false);
  });

  it("close() never asks; leave() calls onclose and still reports unsaved changes", async () => {
    const { guard, editor, onclose } = await guarded("RSK-001");
    editor.draft.update((d) => ({ ...d, name: "Changed" }));
    editor.leave();
    expect(onclose).toHaveBeenCalledTimes(1);
    expect(guard.hasUnsavedChanges()).toBe(true);
    editor.close();
    expect(guard.hasUnsavedChanges()).toBe(false);
  });
});
