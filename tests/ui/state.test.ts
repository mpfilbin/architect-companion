// @vitest-environment jsdom
import { get } from "svelte/store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { ProjectState } from "../../src/ui/state";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("ProjectState", () => {
  it("loads a snapshot with summary and problems", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    await env.vault.seed("P/risks/risks.json", "{ bad");
    const state = new ProjectState(await ProjectStore.open(env.app, "P"));
    await state.reload();
    const view = get(state.current)!;
    expect(view.summary.name).toBe("Payments");
    expect(view.problems.map((problem) => problem.file)).toEqual(["risks/risks.json"]);
    expect(get(state.error)).toBeNull();
  });

  it("keeps the newest reload's result when an older, slower one finishes last", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const store = await ProjectStore.open(env.app, "P");
    const state = new ProjectState(store);
    const real = store.loadAll.bind(store);
    const releases: (() => void)[] = [];
    let calls = 0;
    store.loadAll = (async () => {
      const call = ++calls;
      const snapshot = await real();
      await new Promise<void>((resolve) => releases.push(resolve));
      return { ...snapshot, meta: { ...snapshot.meta, name: `load ${call}` } };
    }) as never;
    const first = state.reload();
    const second = state.reload();
    await vi.waitFor(() => expect(releases).toHaveLength(2));
    releases[1]();
    await second;
    releases[0]();
    await first;
    expect(get(state.current)!.snapshot.meta.name).toBe("load 2");
  });

  it("run() reloads after success and reports failure", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const state = new ProjectState(await ProjectStore.open(env.app, "P"));
    await state.reload();
    const result = await state.run((store) => store.updateMeta("Renamed", ""));
    expect(result.ok && result.value.name).toBe("Renamed");
    expect(get(state.current)!.summary.name).toBe("Renamed");
    const failed = await state.run((store) => store.updateMeta("", ""));
    expect(failed).toEqual({ ok: false });
    expect(notices).toContain("Project name is required");
    const voidOk = await state.run(async () => undefined);
    expect(voidOk).toEqual({ ok: true, value: undefined });
  });

  it("records load errors", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const state = new ProjectState(await ProjectStore.open(env.app, "P"));
    await env.vault.seed("P/architect.json", "{ bad");
    await state.reload();
    expect(get(state.error)).toMatch(/^architect\.json could not be read: /);
  });
});
