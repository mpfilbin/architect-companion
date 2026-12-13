// @vitest-environment jsdom
import { get } from "svelte/store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import BlocksTab from "../../../src/ui/architecture/BlocksTab.svelte";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/architecture/system.json";
const block = (id: string, name: string, extra: object = {}) => ({ id, name, kind: "Tier", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "", ...extra });

/** The blocks tab beside a stub for its dialogs, so what it asks of them can be read and answered. */
async function setup(blocks: unknown[] = [], kinds = ["Tier", "Layer"]) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks }, null, 2)}\n`);
  const dialogs = new StubDialogs();
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), new RecordingNotifier());
  await project.reload();
  const props = { project, blocks: get(project.current)!.snapshot.architecture.blocks, kinds };
  const target = render(BlocksTab, props, uiPortsContext({ notifier: new RecordingNotifier(), dialogs }));
  return { dialogs, target, read: () => JSON.parse(env.vault.text(FILE)!).blocks as { id: string; name: string }[] };
}

describe("The blocks tab and its dialogs", () => {
  describe("when a block is added", () => {
    const opened = async (kinds?: string[]) => {
      const world = await setup([], kinds);
      click(world.target.querySelector<HTMLButtonElement>(".ac-add-block")!);
      return { ...world, form: world.dialogs.blockForms[0] };
    };

    it("opens the form in add mode", async () => {
      expect((await opened()).form.mode).toBe("add");
    });

    it("offers the style's kinds", async () => {
      expect((await opened(["Tier", "Layer"])).form.kinds).toEqual(["Tier", "Layer"]);
    });

    it("offers a plain component when the style has no kinds", async () => {
      expect((await opened([])).form.kinds).toEqual(["Component"]);
    });

    it("starts from an empty block of the first kind", async () => {
      expect((await opened()).form.block).toMatchObject({ name: "", kind: "Tier" });
    });

    it("saves what the form submits", async () => {
      const { form, read } = await opened();
      expect(await form.onsubmit({ ...form.block, name: "API" })).toBe(true);
      expect(read().map((b) => b.name)).toEqual(["API"]);
    });

    it("tells the form when it did not save", async () => {
      const { form, read } = await opened();
      expect(await form.onsubmit({ ...form.block, name: "" })).toBe(false);
      expect(read()).toEqual([]);
    });
  });

  describe("when a block is edited", () => {
    const opened = async () => {
      const world = await setup([block("b1", "API"), block("b2", "Store")]);
      click(world.target.querySelector<HTMLButtonElement>(".ac-edit-block")!);
      return { ...world, form: world.dialogs.blockForms[0] };
    };

    it("opens the form in edit mode on that block", async () => {
      const { form } = await opened();
      expect([form.mode, form.block.id]).toEqual(["edit", "b1"]);
    });

    it("offers the other blocks as dependencies", async () => {
      expect((await opened()).form.others.map((b) => b.id)).toEqual(["b2"]);
    });

    it("saves what the form submits", async () => {
      const { form, read } = await opened();
      await form.onsubmit({ ...form.block, name: "Gateway" });
      expect(read().map((b) => b.name)).toEqual(["Gateway", "Store"]);
    });
  });

  describe("when a block is removed", () => {
    const asked = async (answer: boolean) => {
      const world = await setup([block("b1", "API"), block("b2", "Store", { dependsOn: ["b1"] })]);
      world.dialogs.confirmAnswer = answer;
      click(world.target.querySelectorAll<HTMLButtonElement>(".ac-remove-block")[0]);
      await vi.waitFor(() => expect(world.dialogs.confirmations).toHaveLength(1));
      return world;
    };

    it("asks first, by name", async () => {
      expect((await asked(true)).dialogs.confirmations[0]).toMatchObject({ title: "Remove API?", confirmText: "Remove" });
    });

    it("says how many blocks depend on it", async () => {
      expect((await asked(true)).dialogs.confirmations[0].message).toContain("1 other block depends on it");
    });

    it("removes it once confirmed", async () => {
      const { read } = await asked(true);
      await vi.waitFor(() => expect(read().map((b) => b.id)).toEqual(["b2"]));
    });

    it("keeps it when declined", async () => {
      const { read } = await asked(false);
      await Promise.resolve();
      expect(read().map((b) => b.id)).toEqual(["b1", "b2"]);
    });
  });
});
