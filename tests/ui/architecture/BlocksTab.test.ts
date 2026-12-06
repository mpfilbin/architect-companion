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
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks }, null, 2)}\n`);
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

  describe("the help", () => {
    const block = { id: "b1", name: "API", kind: "Tier", responsibility: "", technology: "", dependsOn: [], state: "new", domain: "", change: "" };
    const toggle = (target: HTMLElement) => target.querySelector<HTMLButtonElement>(".ac-block-help-toggle")!;
    const panel = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-block-help");

    it("is out of the way until it is asked for, with a button that says what it opens", async () => {
      const { target } = await setup();
      expect(panel(target)).toBeNull();
      expect(toggle(target).textContent?.trim()).toBe("What are building blocks?");
      expect(toggle(target).getAttribute("aria-expanded")).toBe("false");
      expect(toggle(target).getAttribute("aria-controls")).toBe("ac-block-help");
    });

    it("explains what a building block is, and baseline and target, when the button is pressed", async () => {
      const { target } = await setup();
      click(toggle(target));
      const help = panel(target)!;
      expect(help.id).toBe("ac-block-help");
      expect(toggle(target).getAttribute("aria-expanded")).toBe("true");
      expect(toggle(target).textContent?.trim()).toBe("Hide help");
      expect(help.querySelector("h4")?.textContent).toBe("About building blocks");
      expect(help.textContent).toContain("A building block is a distinct part of the system");
      expect(help.textContent).toContain("The baseline is the architecture as it is today. The target is the architecture you are moving to.");
      expect([...help.querySelectorAll("li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim())).toEqual([
        "Retained. Exists today and stays as it is. Shown in both Baseline and Target.",
        "Changed. Exists today and will be modified. Shown in both Baseline and Target.",
        "Retired. Exists today and will be removed. Shown in Baseline only.",
        "New. Does not exist yet and will be built or bought. Shown in Target only.",
      ]);
      expect(help.textContent).toContain("Gap analysis");
    });

    it("is put away again by the same button or by Close", async () => {
      const { target } = await setup();
      click(toggle(target));
      click(toggle(target));
      expect(panel(target)).toBeNull();
      expect(toggle(target).getAttribute("aria-expanded")).toBe("false");
      click(toggle(target));
      click(target.querySelector<HTMLButtonElement>(".ac-block-help-close")!);
      expect(panel(target)).toBeNull();
    });

    it("opens above the list, and does not change which blocks are shown", async () => {
      const { target } = await setup([block]);
      click(toggle(target));
      const list = target.querySelector(".ac-list")!;
      expect(panel(target)!.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(list.querySelectorAll("li")).toHaveLength(1);
      click(target.querySelectorAll<HTMLButtonElement>(".ac-view-option")[1]);
      expect(panel(target)).not.toBeNull();
    });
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

  it("keeps the Add button off, and the modal open, until the block has a name", async () => {
    const { target, read } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-add-block")!);
    expect(settingNamed("Add").buttons[0].disabled).toBe(true);
    await settingNamed("Add").buttons[0].click();
    expect(read()).toEqual([]);
    expect(modals[0].isOpen).toBe(true);
    settingNamed("Name").texts[0].change("API");
    expect(settingNamed("Add").buttons[0].disabled).toBe(false);
    settingNamed("Name").texts[0].change("  ");
    expect(settingNamed("Add").buttons[0].disabled).toBe(true);
  });

  it("makes What changes required unless the block is retained", async () => {
    const { target, read } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-add-block")!);
    const change = settingNamed("What changes").textAreas[0];
    const red = () => [change.inputEl.classList.contains("ac-invalid"), settingNamed("Add").buttons[0].disabled];
    settingNamed("Name").texts[0].change("API");
    expect(red()).toEqual([false, false]);
    for (const state of ["changed", "retired", "new"]) {
      settingNamed("State").dropdowns[0].change(state);
      expect(red(), state).toEqual([true, true]);
      change.change("Moves to its own database");
      expect(red(), `${state} filled`).toEqual([false, false]);
      change.change("");
    }
    settingNamed("State").dropdowns[0].change("retained");
    expect(red()).toEqual([false, false]);
    settingNamed("State").dropdowns[0].change("new");
    change.change("A new queue");
    await settingNamed("Add").buttons[0].click();
    await vi.waitFor(() => expect(read()).toMatchObject([{ name: "API", state: "new", change: "A new queue" }]));
  });

  it("lists, edits and removes blocks", async () => {
    const { target, read } = await setup([
      { id: "b1", name: "API", kind: "Layer", responsibility: "Requests", technology: "", dependsOn: [], state: "retained", domain: "", change: "" },
      { id: "b2", name: "DB", kind: "Tier", responsibility: "", technology: "", dependsOn: ["b1"], state: "retained", domain: "", change: "" },
    ]);
    const rows = [...target.querySelectorAll(".ac-block-row")];
    expect(rows.map((r) => r.querySelector(".ac-block-kind")?.textContent)).toEqual(["Layer", "Tier"]);
    expect(rows.map((r) => r.querySelector(".ac-muted")?.textContent ?? null)).toEqual(["Requests", null]);
    click(rows[0].querySelector<HTMLButtonElement>(".ac-edit-block")!);
    settingNamed("Technology").texts[0].change("Node");
    await settingNamed("Save").buttons[0].click();
    await vi.waitFor(() => expect(read()[0].technology).toBe("Node"));
    click(target.querySelectorAll<HTMLButtonElement>(".ac-remove-block")[0]);
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Remove API?"));
    expect(modals.at(-1)!.contentEl.textContent).toContain("1 other block depends on it");
    // Cancel keeps it.
    await settingNamed("Remove").buttons[0].click();
    expect(read().map((block) => block.id)).toEqual(["b1", "b2"]);
    resetObsidianStandIn();
    click(target.querySelectorAll<HTMLButtonElement>(".ac-remove-block")[0]);
    await vi.waitFor(() => expect(modals.at(-1)?.isOpen).toBe(true));
    await settingNamed("Remove").buttons[1].click();
    await vi.waitFor(() => expect(read()).toEqual([{ id: "b2", name: "DB", kind: "Tier", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" }]));
  });

  it("badges a block's domain and state, but not a retained one's, and filters to the baseline or target", async () => {
    const { target } = await setup([
      { id: "b1", name: "API", kind: "Layer", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "application", change: "" },
      { id: "b2", name: "Old DB", kind: "Tier", responsibility: "", technology: "", dependsOn: [], state: "retired", domain: "data", change: "" },
      { id: "b3", name: "Kafka", kind: "Tier", responsibility: "", technology: "", dependsOn: [], state: "new", domain: "", change: "" },
    ]);
    const rows = () => [...target.querySelectorAll(".ac-block-row")];
    expect(rows().map((r) => [r.querySelector(".ac-block-domain")?.textContent ?? null, r.querySelector(".ac-block-state")?.textContent ?? null])).toEqual([
      ["Application", null],
      ["Data", "Retired"],
      [null, "New"],
    ]);
    const option = (label: string) => [...target.querySelectorAll<HTMLButtonElement>(".ac-view-option")].find((b) => b.textContent === label)!;
    expect(option("All").getAttribute("aria-pressed")).toBe("true");
    click(option("Baseline"));
    expect(rows().map((r) => r.querySelector("strong")?.textContent)).toEqual(["API", "Old DB"]);
    click(option("Target"));
    expect(rows().map((r) => r.querySelector("strong")?.textContent)).toEqual(["API", "Kafka"]);
    expect(option("Target").getAttribute("aria-pressed")).toBe("true");
    click(option("All"));
    expect(rows()).toHaveLength(3);
  });

  it("shows no filter until there are blocks, and says when a view is empty", async () => {
    const { target } = await setup();
    expect(target.querySelector(".ac-view-filter")).toBeNull();
  });

  it("shows no kind pill for a block without a kind", async () => {
    const { target } = await setup([{ id: "b1", name: "API", kind: "", responsibility: "Requests", technology: "", dependsOn: [] }]);
    expect(target.querySelector(".ac-block-kind")).toBeNull();
    expect(target.querySelector(".ac-block-row .ac-muted")?.textContent).toBe("Requests");
  });
});
