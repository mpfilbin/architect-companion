import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { AutosaveFile } from "../../../src/ui/components/autosave-file";
import { ProjectState } from "../../../src/ui/state";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const FILE = "P/diagrams/a.d2";

async function setup(beforeWrite?: () => Promise<boolean>) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, "a\n");
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  let draft = "a\n";
  const apply = vi.fn((disk: string) => (draft = disk));
  const onclose = vi.fn();
  const file = new AutosaveFile({
    project, title: "A", initial: "a\n", draft: () => draft,
    read: async (store) => (await store.readDiagram("a.d2")).source,
    write: async (store, text) => (await store.saveDiagramSource("a.d2", text)).source,
    remove: (store) => store.deleteDiagram("a.d2"),
    apply, goneMessage: "Gone", onclose, beforeWrite, delay: 100,
  });
  file.start();
  return { env, project, file, apply, onclose, setDraft: (t: string) => (draft = t) };
}

describe("AutosaveFile", () => {
  it("saves after the delay", async () => {
    vi.useFakeTimers();
    const { env, file, setDraft } = await setup();
    setDraft("b\n");
    file.changed();
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("b\n"));
    expect(get(file.loaded)).toBe("b\n");
  });

  it("skips the write when beforeWrite declines", async () => {
    vi.useFakeTimers();
    const { env, file, setDraft } = await setup(async () => false);
    setDraft("b\n");
    file.changed();
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(get(file.loaded)).toBe("a\n"));
    expect(env.vault.text(FILE)).toBe("a\n");
  });

  it("raises a conflict instead of overwriting a disk change", async () => {
    vi.useFakeTimers();
    const { env, file, setDraft } = await setup();
    env.vault.poke(FILE, "theirs\n");
    setDraft("mine\n");
    file.changed();
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(get(file.conflict)).toBe("theirs\n"));
    expect(env.vault.text(FILE)).toBe("theirs\n");
  });

  it("applies a disk change to a clean editor, and closes with a notice when the file is gone", async () => {
    const { env, project, file, apply, onclose } = await setup();
    await env.vault.seed(FILE, "z\n");
    await project.reload();
    await vi.waitFor(() => expect(apply).toHaveBeenCalledWith("z\n"));
    await env.vault.delete(env.vault.getFileByPath(FILE)!);
    await project.reload();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(notices).toContain("Gone");
    void file;
  });

  it("says unsaved edits were lost when the file is gone, as it may only have been renamed or moved", async () => {
    const { env, project, file, onclose, setDraft } = await setup();
    setDraft("typed\n");
    file.changed();
    await env.vault.delete(env.vault.getFileByPath(FILE)!);
    await project.reload();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(notices).toContain("Gone. If it was renamed or moved, your latest edits were not saved.");
  });
});
