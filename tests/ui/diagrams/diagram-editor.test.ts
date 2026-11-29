import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { DiagramEditorModel } from "../../../src/ui/diagrams/diagram-editor";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const FILE = "P/diagrams/flow.mmd";

async function setup(initial = "graph TD\n") {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, initial);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const doc = await project.store.readDiagram("flow.mmd");
  const onclose = vi.fn();
  const guard = new NavigationGuard();
  const model = new DiagramEditorModel({ project, doc, onclose, guard });
  model.start();
  return { env, project, model, onclose, guard };
}

describe("DiagramEditorModel", () => {
  it("autosaves 600 ms after the last edit", async () => {
    vi.useFakeTimers();
    const { env, model } = await setup();
    model.edit("graph LR");
    await vi.advanceTimersByTimeAsync(500);
    model.edit("graph LR\nA-->B");
    await vi.advanceTimersByTimeAsync(500);
    expect(env.vault.text(FILE)).toBe("graph TD\n");
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("graph LR\nA-->B\n"));
    expect(get(model.dirty)).toBe(false);
  });

  it("replaces a clean editor's text when the file changes on disk", async () => {
    const { env, project, model } = await setup();
    await env.vault.seed(FILE, "graph BT\n");
    await project.reload();
    await vi.waitFor(() => expect(get(model.source)).toBe("graph BT\n"));
    expect(get(model.conflict)).toBeNull();
  });

  it("raises a conflict when the file changes while edits are unsaved, without overwriting it", async () => {
    vi.useFakeTimers();
    const { env, project, model, guard } = await setup();
    model.edit("mine");
    await env.vault.seed(FILE, "theirs\n");
    await project.reload();
    await vi.waitFor(() => expect(get(model.conflict)).toBe("theirs\n"));
    expect(guard.hasUnsavedChanges()).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(env.vault.text(FILE)).toBe("theirs\n");
    model.reloadFromDisk();
    expect(get(model.source)).toBe("theirs\n");
    expect(get(model.conflict)).toBeNull();
  });

  it("keep editing saves the user's text over the disk version", async () => {
    vi.useFakeTimers();
    const { env, project, model } = await setup();
    model.edit("mine");
    await env.vault.seed(FILE, "theirs\n");
    await project.reload();
    await vi.waitFor(() => expect(get(model.conflict)).not.toBeNull());
    model.keepEditing();
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("mine\n"));
  });

  it("closes with a notice when the file is deleted elsewhere", async () => {
    const { env, project, model, onclose } = await setup();
    await env.vault.delete(env.vault.getFileByPath(FILE)!);
    await project.reload();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(notices).toContain("That diagram no longer exists");
    expect(get(model.conflict)).toBeNull();
  });

  it("stop() flushes a pending save; remove() cancels it and deletes", async () => {
    vi.useFakeTimers();
    const first = await setup();
    first.model.edit("graph LR");
    first.model.stop();
    await vi.waitFor(() => expect(first.env.vault.text(FILE)).toBe("graph LR\n"));

    const second = await setup();
    second.model.edit("doomed");
    await second.model.remove();
    expect(second.env.vault.text(FILE)).toBeUndefined();
    expect(second.onclose).toHaveBeenCalled();
    expect(notices).not.toContain("That diagram no longer exists");
  });

  it("does not overwrite a disk change that arrives before the watcher reports it", async () => {
    vi.useFakeTimers();
    const { env, model } = await setup();
    model.edit("mine");
    await env.vault.seed(FILE, "theirs\n");
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(get(model.conflict)).toBe("theirs\n"));
    expect(env.vault.text(FILE)).toBe("theirs\n");
  });

  it("does not raise a conflict from its own save when the project reloads afterwards", async () => {
    vi.useFakeTimers();
    const { env, project, model } = await setup();
    model.edit("graph LR");
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("graph LR\n"));
    await project.reload();
    await vi.advanceTimersByTimeAsync(0);
    expect(get(model.conflict)).toBeNull();
    expect(get(model.source)).toBe("graph LR");
  });

  it("runs one save at a time when an edit lands while a save is still writing", async () => {
    vi.useFakeTimers();
    const { env, project, model } = await setup();
    const original = project.store.saveDiagramSource.bind(project.store);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let inFlight = 0;
    let maxInFlight = 0;
    vi.spyOn(project.store, "saveDiagramSource").mockImplementation(async (fileName, source) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        if (source === "first") await gate;
        return await original(fileName, source);
      } finally {
        inFlight--;
      }
    });
    model.edit("first");
    await vi.advanceTimersByTimeAsync(600);
    model.edit("second");
    await vi.advanceTimersByTimeAsync(600);
    release();
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("second\n"));
    await project.reload();
    await vi.advanceTimersByTimeAsync(0);
    expect(maxInFlight).toBe(1);
    expect(get(model.conflict)).toBeNull();
    expect(get(model.dirty)).toBe(false);
  });

  it("saves a file that lacks a trailing newline without a false conflict, and still sees external changes", async () => {
    vi.useFakeTimers();
    const { env, model } = await setup("graph TD");
    model.edit("graph LR");
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("graph LR\n"));
    expect(get(model.conflict)).toBeNull();

    const other = await setup("graph TD");
    other.model.edit("mine");
    await other.env.vault.seed(FILE, "theirs");
    await other.project.reload();
    await vi.waitFor(() => expect(get(other.model.conflict)).toBe("theirs\n"));
    expect(other.env.vault.text(FILE)).toBe("theirs");
  });

  it("after stop(), does not close or report the file gone when the flushed save finds it deleted", async () => {
    vi.useFakeTimers();
    const { env, model, onclose } = await setup();
    model.edit("graph LR");
    await env.vault.delete(env.vault.getFileByPath(FILE)!);
    model.stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onclose).not.toHaveBeenCalled();
    expect(notices).not.toContain("That diagram no longer exists");
  });

  it("after stop(), tells the user when the flushed save hits a disk conflict", async () => {
    vi.useFakeTimers();
    const { env, model } = await setup();
    model.edit("mine");
    await env.vault.seed(FILE, "theirs\n");
    model.stop();
    await vi.waitFor(() => expect(notices).toContain("Your last edits to Flow weren't saved because the file changed on disk."));
    expect(env.vault.text(FILE)).toBe("theirs\n");
  });
});
