// @vitest-environment jsdom
import { get } from "svelte/store";
import { beforeEach, describe, expect, it } from "vitest";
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
