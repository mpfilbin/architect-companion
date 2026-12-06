import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { SKETCH_LOAD_ERROR, SketchEditorModel } from "../../../src/ui/sketches/sketch-editor";
import { ProjectState } from "../../../src/ui/state";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const FILE = "P/sketches/s.tldr";
const snap = (n: number) => ({ document: { n }, session: {} });
const text = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

async function setup(initial = "{}\n", confirm: boolean | "throws" = true) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, initial);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const doc = await project.store.readSketch("s.tldr");
  const onreload = vi.fn();
  const onclose = vi.fn();
  const confirmReplace = vi.fn(async () => {
    if (confirm === "throws") throw new Error("dialog failed");
    return confirm;
  });
  const guard = new NavigationGuard();
  const model = new SketchEditorModel({ project, doc, onclose, onreload, confirmReplace, guard });
  model.start();
  return { env, project, model, onreload, onclose, confirmReplace, guard };
}

describe("SketchEditorModel", () => {
  it("autosaves 700 ms after the last change, in the app's JSON format", async () => {
    vi.useFakeTimers();
    const { env, model } = await setup();
    model.changed(snap(1));
    await vi.advanceTimersByTimeAsync(600);
    model.changed(snap(2));
    await vi.advanceTimersByTimeAsync(600);
    expect(env.vault.text(FILE)).toBe("{}\n");
    await vi.advanceTimersByTimeAsync(100);
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe(text(snap(2))));
  });

  it("does not write the sketch out as text for every change, only when it saves", async () => {
    vi.useFakeTimers();
    const { env, model } = await setup();
    let serialised = 0;
    const counted = (n: number) => ({
      ...snap(n),
      toJSON() {
        serialised += 1;
        return snap(n);
      },
    });
    for (let n = 1; n <= 100; n += 1) model.changed(counted(n));
    expect(serialised).toBe(0);
    await vi.advanceTimersByTimeAsync(800);
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe(text(snap(100))));
    expect(serialised).toBeLessThanOrEqual(2);
  });

  it("reloads a clean canvas when the file changes on disk", async () => {
    const { env, project, onreload } = await setup();
    await env.vault.seed(FILE, text(snap(9)));
    await project.reload();
    await vi.waitFor(() => expect(onreload).toHaveBeenCalledWith(snap(9)));
  });

  it("raises a conflict when the file changes while edits are unsaved", async () => {
    vi.useFakeTimers();
    const { env, project, model, guard } = await setup();
    model.changed(snap(1));
    await env.vault.seed(FILE, text(snap(9)));
    await project.reload();
    await vi.waitFor(() => expect(get(model.conflict)).toBe(text(snap(9))));
    expect(guard.hasUnsavedChanges()).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(env.vault.text(FILE)).toBe(text(snap(9)));
  });

  it("protects an unreadable file: confirms before replacing it", async () => {
    vi.useFakeTimers();
    const { env, model, confirmReplace } = await setup("{broken", true);
    expect(get(model.problem)).toBe(SKETCH_LOAD_ERROR);
    model.changed(snap(1));
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe(text(snap(1))));
    expect(confirmReplace).toHaveBeenCalledTimes(1);
    expect(get(model.problem)).toBeNull();
  });

  it("stops saving when the user declines, until Save anyway", async () => {
    vi.useFakeTimers();
    const { env, model, guard } = await setup("{broken", false);
    model.changed(snap(1));
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(get(model.blocked)).toBe(true));
    expect(env.vault.text(FILE)).toBe("{broken");
    expect(guard.hasUnsavedChanges()).toBe(true);
    model.changed(snap(2));
    await vi.advanceTimersByTimeAsync(2000);
    expect(env.vault.text(FILE)).toBe("{broken");
    model.saveAnyway();
    await vi.waitFor(() => expect(env.vault.text(FILE)).toBe(text(snap(2))));
    expect(get(model.blocked)).toBe(false);
  });

  it("holds navigation while an unreadable file has edits not yet confirmed", async () => {
    vi.useFakeTimers();
    const { model, guard } = await setup("{broken", true);
    expect(guard.hasUnsavedChanges()).toBe(false);
    model.changed(snap(1));
    expect(guard.hasUnsavedChanges()).toBe(true);
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(get(model.problem)).toBeNull());
    expect(guard.hasUnsavedChanges()).toBe(false);
  });

  it("does not ask to replace an unreadable file after the user has left it", async () => {
    vi.useFakeTimers();
    const { env, model, confirmReplace } = await setup("{broken", true);
    model.changed(snap(1));
    model.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(confirmReplace).not.toHaveBeenCalled();
    expect(env.vault.text(FILE)).toBe("{broken");
    expect(notices).toEqual(["Your edits to S weren't saved because the sketch file couldn't be read."]);
  });

  it("leaves an unreadable file without a notice when nothing was drawn", async () => {
    const { model } = await setup("{broken", true);
    model.stop();
    expect(notices).toEqual([]);
  });

  it("treats a canvas load failure as unreadable", async () => {
    const { model } = await setup(text(snap(1)));
    expect(get(model.problem)).toBeNull();
    model.loadFailed();
    expect(get(model.problem)).toBe(SKETCH_LOAD_ERROR);
  });

  it("closes with a notice when the file is deleted elsewhere", async () => {
    const { env, project, onclose } = await setup();
    await env.vault.delete(env.vault.getFileByPath(FILE)!);
    await project.reload();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(notices).toContain("That sketch no longer exists");
  });

  it("treats a failing confirmation as declined, without an unhandled rejection", async () => {
    vi.useFakeTimers();
    const { env, model, guard } = await setup("{broken", "throws");
    model.changed(snap(1));
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(get(model.blocked)).toBe(true));
    expect(env.vault.text(FILE)).toBe("{broken");
    expect(guard.hasUnsavedChanges()).toBe(true);
  });
});
