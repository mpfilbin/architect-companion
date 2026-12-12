// @vitest-environment jsdom
import { get } from "svelte/store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { ProjectState } from "../../src/ui/state";
import { RecordingNotifier } from "../support/doubles/RecordingNotifier";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function open(name = "Project") {
  const env = makeApp();
  await seedProject(env.vault, "P", name);
  const store = await ProjectStore.open(env.ports, "P");
  const notifier = new RecordingNotifier();
  return { env, store, notifier, state: new ProjectState(store, notifier) };
}

describe("The project state", () => {
  describe("when it reloads a project with a broken file", () => {
    const loaded = async () => {
      const { env, state } = await open("Payments");
      await env.vault.seed("P/risks/risks.json", "{ bad");
      await state.reload();
      return state;
    };

    it("summarises the project", async () => {
      expect(get((await loaded()).current)!.summary.name).toBe("Payments");
    });

    it("lists the problem file", async () => {
      expect(get((await loaded()).current)!.problems.map((problem) => problem.file)).toEqual(["risks/risks.json"]);
    });

    it("has no error", async () => {
      expect(get((await loaded()).error)).toBeNull();
    });
  });

  describe("when an older, slower reload finishes after a newer one", () => {
    it("keeps the newest reload's result", async () => {
      const { store, state } = await open();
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
  });

  describe("when an action runs and succeeds", () => {
    const ran = async () => {
      const { state } = await open();
      await state.reload();
      return { state, result: await state.run((store) => store.updateMeta("Renamed", "")) };
    };

    it("returns its value", async () => {
      const { result } = await ran();
      expect(result.ok && result.value.name).toBe("Renamed");
    });

    it("reloads afterwards", async () => {
      expect(get((await ran()).state.current)!.summary.name).toBe("Renamed");
    });
  });

  describe("when an action runs and returns nothing", () => {
    it("succeeds with no value", async () => {
      const { state } = await open();
      expect(await state.run(async () => undefined)).toEqual({ ok: true, value: undefined });
    });
  });

  describe("when an action fails", () => {
    const failed = async () => {
      const { state, notifier } = await open();
      await state.reload();
      return { result: await state.run((store) => store.updateMeta("", "")), notifier };
    };

    it("reports failure", async () => {
      expect((await failed()).result).toEqual({ ok: false });
    });

    it("tells the user why", async () => {
      expect((await failed()).notifier.messages).toEqual(["Project name is required"]);
    });
  });

  describe("when a file cannot be read", () => {
    it("records the load error", async () => {
      const { env, state } = await open();
      await env.vault.seed("P/architect.json", "{ bad");
      await state.reload();
      expect(get(state.error)).toMatch(/^architect\.json could not be read: /);
    });
  });
});
