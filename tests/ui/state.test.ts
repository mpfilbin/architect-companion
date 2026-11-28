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

  it("run() reloads after success and shows a notice on failure", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const state = new ProjectState(await ProjectStore.open(env.app, "P"));
    await state.reload();
    const meta = await state.run((store) => store.updateMeta("Renamed", ""));
    expect(meta?.name).toBe("Renamed");
    expect(get(state.current)!.summary.name).toBe("Renamed");
    const result = await state.run((store) => store.updateMeta("", ""));
    expect(result).toBeUndefined();
    expect(notices).toContain("Project name is required");
  });

  it("records load errors", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const state = new ProjectState(await ProjectStore.open(env.app, "P"));
    await env.vault.seed("P/architect.json", "{ bad");
    await state.reload();
    expect(get(state.error)).toBe("architect.json could not be read");
  });
});
