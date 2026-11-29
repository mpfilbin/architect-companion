// @vitest-environment jsdom
import { get } from "svelte/store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import BlocksTab from "../../../src/ui/architecture/BlocksTab.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/architecture/system.json";

async function setup(blocks: unknown[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "", rationale: "", integrationPattern: "", blocks }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const props = { host, project, blocks: get(project.current)!.snapshot.architecture.blocks, kinds: ["Tier", "Layer"] };
  return { env, project, target: render(BlocksTab, props), read: () => JSON.parse(env.vault.text(FILE)!).blocks };
}

describe("BlocksTab", () => {
  it("shows the app's empty state", async () => {
    const { target } = await setup();
    expect(target.textContent).toContain("No building blocks yet");
    expect(target.textContent).toContain("Add the layers, modules, services, or processing units that make up the system.");
  });

  it("adds a block with the first style kind preselected", async () => {
    const { target, read } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-add-block")!);
    expect(settingNamed("Kind").dropdowns[0].getValue()).toBe("Tier");
    settingNamed("Name").texts[0].change("API");
    await settingNamed("Add").buttons[0].click();
    await vi.waitFor(() => expect(read()).toMatchObject([{ name: "API", kind: "Tier", technology: "", dependsOn: [] }]));
    expect(modals[0].isOpen).toBe(false);
  });

  it("keeps the modal open and shows the error for a blank name", async () => {
    const { target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-add-block")!);
    await settingNamed("Add").buttons[0].click();
    expect(notices).toContain("Block name is required");
    expect(modals[0].isOpen).toBe(true);
  });

  it("lists, edits and removes blocks", async () => {
    const { target, read } = await setup([
      { id: "b1", name: "API", kind: "Layer", responsibility: "Requests", technology: "", dependsOn: [] },
      { id: "b2", name: "DB", kind: "Tier", responsibility: "", technology: "", dependsOn: ["b1"] },
    ]);
    const rows = [...target.querySelectorAll(".ac-block-row")];
    expect(rows.map((r) => r.querySelector(".ac-block-kind")?.textContent)).toEqual(["Layer", "Tier"]);
    expect(rows.map((r) => r.querySelector(".ac-muted")?.textContent ?? null)).toEqual(["Requests", null]);
    click(rows[0].querySelector<HTMLButtonElement>(".ac-edit-block")!);
    settingNamed("Technology").texts[0].change("Node");
    await settingNamed("Save").buttons[0].click();
    await vi.waitFor(() => expect(read()[0].technology).toBe("Node"));
    click(target.querySelectorAll<HTMLButtonElement>(".ac-remove-block")[0]);
    await vi.waitFor(() => expect(read()).toEqual([{ id: "b2", name: "DB", kind: "Tier", responsibility: "", technology: "", dependsOn: [] }]));
  });

  it("shows no kind pill for a block without a kind", async () => {
    const { target } = await setup([{ id: "b1", name: "API", kind: "", responsibility: "Requests", technology: "", dependsOn: [] }]);
    expect(target.querySelector(".ac-block-kind")).toBeNull();
    expect(target.querySelector(".ac-block-row .ac-muted")?.textContent).toBe("Requests");
  });
});
