// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { blankTransition, blankWorkPackage } from "../../../src/domain/roadmap";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import RoadmapModule from "../../../src/ui/roadmap/RoadmapModule.svelte";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const ROADMAP = "P/roadmap/roadmap.json";
const pack = (overrides: object = {}) => ({ ...blankWorkPackage([]), id: "WP-001", name: "Split orders", ...overrides });
const stage = (overrides: object = {}) => ({ ...blankTransition([]), id: "TR-001", name: "Orders split out", ...overrides });
const block = (id: string, name: string, state = "retained") => ({ id, name, kind: "Service", responsibility: "", technology: "", dependsOn: [], state, domain: "", change: "" });

interface Files {
  transitions?: object[];
  workPackages?: object[];
  blocks?: object[];
}

async function project(files: Files = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (files.transitions || files.workPackages) {
    await env.vault.seed(ROADMAP, JSON.stringify({ transitions: files.transitions ?? [], workPackages: files.workPackages ?? [] }));
  }
  await env.vault.seed("P/architecture/system.json", JSON.stringify({ primaryStyleId: "microservices", baselineStyleId: "layered", integrationPattern: "", blocks: files.blocks ?? [] }));
  await env.vault.seed("P/requirements/requirements.json", JSON.stringify({ items: [{ id: "REQ-001", statement: "Export CSV", type: "functional", priority: "must", source: "", status: "captured", acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "" }] }));
  const state = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  return { env, state, host, read: () => JSON.parse(env.vault.text(ROADMAP)!) };
}

function typeInto(target: HTMLElement, selector: string, value: string): void {
  const el = target.querySelector<HTMLInputElement>(selector)!;
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

function choose(target: HTMLElement, selector: string, value: string): void {
  const el = target.querySelector<HTMLSelectElement>(selector)!;
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
}

describe("The transition dialog, through the Obsidian dialogs", () => {
  const mountModule = async (files: Files = {}) => {
    const env = await project(files);
    const target = render(RoadmapModule, { host: env.host, project: env.state, item: null, tab: null, onroute: vi.fn() }, uiPortsContext({ notifier: env.env.notifier, dialogs: new ObsidianDialogs(env.env.app) }));
    return { ...env, target };
  };

  describe("when a transition is added from the dialog", () => {
    const added = async () => {
      const world = await mountModule({ transitions: [stage()] });
      click(world.target.querySelector<HTMLButtonElement>(".ac-add-transition")!);
      const title = modals.at(-1)!.titleEl.textContent;
      settingNamed("Name").texts[0].change("Data moved");
      settingNamed("Timing").texts[0].change("Q3 2027");
      settingNamed("Description").textAreas[0].change("The data is in the new store");
      await settingNamed("Add").buttons[0].click();
      await vi.waitFor(() => expect(world.read().transitions).toHaveLength(2));
      return { ...world, title };
    };

    it("is titled Add transition", async () => {
      expect((await added()).title).toBe("Add transition");
    });

    it("is added at the end", async () => {
      expect((await added()).read().transitions.map((t: { name: string }) => t.name)).toEqual(["Orders split out", "Data moved"]);
    });

    it("keeps what was entered", async () => {
      expect((await added()).read().transitions[1]).toMatchObject({ id: "TR-002", timing: "Q3 2027", description: "The data is in the new store" });
    });

    it("closes the dialog", async () => {
      await added();
      expect(modals.at(-1)!.isOpen).toBe(false);
    });

    it("shows its column", async () => {
      const { target } = await added();
      await vi.waitFor(() => expect(target.querySelectorAll(".ac-roadmap-column")).toHaveLength(2));
    });
  });

  describe("when a transition is added without a name", () => {
    const unnamed = async () => {
      const { target } = await mountModule();
      click(target.querySelector<HTMLButtonElement>(".ac-add-transition")!);
      await settingNamed("Add").buttons[0].click();
    };

    it("says why", async () => {
      await unnamed();
      expect(notices).toContain("Transition name is required");
    });

    it("keeps the dialog open", async () => {
      await unnamed();
      expect(modals.at(-1)!.isOpen).toBe(true);
    });
  });

  describe("when a transition is edited", () => {
    const opened = async () => {
      const world = await mountModule({ transitions: [stage()] });
      click(world.target.querySelector<HTMLButtonElement>(".ac-edit-transition")!);
      return world;
    };

    it("is titled Edit transition", async () => {
      await opened();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Edit transition");
    });

    it("starts from its name", async () => {
      await opened();
      expect(settingNamed("Name").texts[0].getValue()).toBe("Orders split out");
    });

    it("saves the new name", async () => {
      const { read } = await opened();
      settingNamed("Name").texts[0].change("Orders apart");
      await settingNamed("Save").buttons[0].click();
      await vi.waitFor(() => expect(read().transitions[0].name).toBe("Orders apart"));
    });
  });
});
