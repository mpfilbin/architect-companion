// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { blankTransition, blankWorkPackage } from "../../../src/domain/roadmap";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { navigationContext } from "../../../src/ui/navigation";
import RoadmapModule from "../../../src/ui/roadmap/RoadmapModule.svelte";
import WorkPackageEditor from "../../../src/ui/roadmap/WorkPackageEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { expectFieldsHelped } from "../../support/field-help";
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
  const state = new ProjectState(await ProjectStore.open(env.app, "P"));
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

describe("RoadmapModule", () => {
  const mountModule = async (files: Files = {}, tab: string | null = null, item: string | null = null) => {
    const env = await project(files);
    const onroute = vi.fn();
    const target = render(RoadmapModule, { host: env.host, project: env.state, item, tab, onroute });
    return { ...env, onroute, target };
  };

  it("has Roadmap and Work packages tabs, and starts on the roadmap", async () => {
    const { target, onroute } = await mountModule();
    expect([...target.querySelectorAll(".ac-tab")].map((t) => t.textContent?.trim())).toEqual(["Roadmap", "Work packages"]);
    expect(target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Roadmap");
    click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
    expect(onroute).toHaveBeenCalledWith(null, "packages");
  });

  it("explains an empty roadmap, and adds a work package", async () => {
    const { target, onroute } = await mountModule();
    expect(target.querySelector(".ac-module-header")?.textContent).toContain("Nothing planned yet");
    expect(target.textContent).toContain("A work package is a piece of work that closes a gap");
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(onroute).toHaveBeenCalledWith("", "roadmap");
  });

  it("shows baseline, the transitions in order, target and the unscheduled work", async () => {
    const { target } = await mountModule({
      blocks: [block("b1", "Order store", "new")],
      transitions: [stage({ id: "TR-001", name: "Orders split out", timing: "Q2 2027", description: "Own store" }), stage({ id: "TR-002", name: "Data moved" })],
      workPackages: [pack({ id: "WP-001", name: "Split orders", transitionId: "TR-001", blockIds: ["b1", "gone"], status: "planned" }), pack({ id: "WP-002", name: "Spare idea" })],
    });
    const stages = [...target.querySelectorAll("ol.ac-roadmap > li")];
    expect(stages.map((li) => li.querySelector(".ac-roadmap-kicker")?.textContent)).toEqual(["Baseline", "Transition 1", "Transition 2", "Target"]);
    expect(stages.map((li) => li.querySelector("h3")?.textContent)).toEqual(["Layered / N-tier", "Orders split out", "Data moved", "Microservices"]);
    expect(target.querySelector(".ac-roadmap-baseline")?.textContent).toContain("0 building blocks today");
    expect(target.querySelector(".ac-roadmap-baseline")?.textContent).toContain("Nothing changes");
    expect(target.querySelector(".ac-roadmap-target")?.textContent).toContain("1 building block");
    expect(target.querySelector(".ac-roadmap-target")?.textContent).toContain("1 new");
    const first = target.querySelector(".ac-roadmap-column")!;
    expect(first.textContent).toContain("Q2 2027");
    expect(first.textContent).toContain("Own store");
    expect(first.querySelector(".ac-wp-card")?.textContent).toContain("Split orders");
    expect(first.querySelector(".ac-wp-status")?.textContent).toBe("Planned");
    expect(first.querySelector(".ac-wp-blocks")?.textContent).toBe("Order store, (missing block)");
    expect(target.querySelectorAll(".ac-roadmap-column")[1].textContent).toContain("No work packages.");
    expect(target.querySelector(".ac-roadmap-unscheduled")?.textContent).toContain("Spare idea");
  });

  it("shows how far the work has got, overall and in each transition", async () => {
    const { target } = await mountModule({
      transitions: [stage({ id: "TR-001", name: "Pilot" }), stage({ id: "TR-002", name: "Rollout" }), stage({ id: "TR-003", name: "Later" }), stage({ id: "TR-004", name: "Begun" })],
      workPackages: [
        pack({ id: "WP-001", transitionId: "TR-001", status: "done" }),
        pack({ id: "WP-002", transitionId: "TR-001", status: "done" }),
        pack({ id: "WP-003", transitionId: "TR-002", status: "done" }),
        pack({ id: "WP-004", transitionId: "TR-002", status: "planned" }),
        pack({ id: "WP-005", transitionId: "TR-002", status: "dropped" }),
        pack({ id: "WP-006", transitionId: "TR-004", status: "in-progress" }),
      ],
    });
    const overall = target.querySelector<HTMLProgressElement>(".ac-roadmap-progress progress")!;
    expect([overall.value, overall.max]).toEqual([3, 5]);
    expect(target.querySelector(".ac-roadmap-progress")?.textContent).toContain("3 of 5 work packages done");
    const [pilot, rollout, later, begun] = target.querySelectorAll(".ac-roadmap-column");
    expect([begun.classList.contains("is-done"), begun.classList.contains("is-started")]).toEqual([false, true]);
    expect(pilot.textContent).toContain("2 of 2 done");
    expect([pilot.classList.contains("is-done"), pilot.classList.contains("is-started")]).toEqual([true, false]);
    expect(rollout.textContent).toContain("1 of 2 done");
    expect([rollout.classList.contains("is-done"), rollout.classList.contains("is-started")]).toEqual([false, true]);
    expect(later.querySelector("progress")).toBeNull();
    expect([later.classList.contains("is-done"), later.classList.contains("is-started")]).toEqual([false, false]);
  });

  it("counts what the baseline has today, what changes and retires, and what the target adds", async () => {
    const { target } = await mountModule({
      blocks: [block("a", "Kept", "retained"), block("b", "Reworked", "changed"), block("c", "Old ERP", "retired"), block("d", "Payments", "new")],
      transitions: [stage()],
    });
    expect(target.querySelector(".ac-roadmap-baseline")?.textContent).toContain("3 building blocks today");
    expect(target.querySelector(".ac-roadmap-baseline")?.textContent).toContain("1 changing · 1 retiring");
    expect(target.querySelector(".ac-roadmap-target")?.textContent).toContain("3 building blocks");
    expect(target.querySelector(".ac-roadmap-target")?.textContent).toContain("1 new");
  });

  it("shows each changing block's state at every stage, grouped by domain, and the retained ones on request", async () => {
    const domained = (id: string, name: string, state: string, domain: string) => ({ ...block(id, name, state), domain });
    const { target } = await mountModule({
      blocks: [
        domained("erp", "Old ERP", "retired", "application"),
        domained("pay", "Payments", "new", "application"),
        domained("db", "Orders DB", "changed", "data"),
        domained("keep", "Customer DB", "retained", "data"),
        block("loose", "Loose end", "new"),
      ],
      transitions: [stage({ id: "TR-001", name: "Pilot", timing: "Q2 2027" }), stage({ id: "TR-002", name: "Rollout" })],
      workPackages: [
        pack({ id: "WP-001", name: "Build payments", transitionId: "TR-001", blockIds: ["pay"], status: "done" }),
        pack({ id: "WP-002", name: "Switch off ERP", transitionId: "TR-002", blockIds: ["erp", "db"], status: "in-progress" }),
      ],
    });
    const table = target.querySelector(".ac-transformation-table")!;
    expect([...table.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Building block", "Baseline", "PilotQ2 2027", "Rollout", "Target"]);
    expect([...table.querySelectorAll(".ac-transformation-domain th")].map((th) => th.textContent)).toEqual(["Application", "Data", "No domain"]);
    const row = (name: string) => [...table.querySelectorAll("tbody tr")].find((tr) => tr.querySelector("th")?.textContent === name)!;
    const kinds = (name: string) => [...row(name).querySelectorAll("td")].map((td) => td.className.match(/ac-stage-(\w+)/)![1]);
    expect(kinds("Old ERP")).toEqual(["present", "present", "retiring", "absent"]);
    expect(kinds("Payments")).toEqual(["absent", "arriving", "present", "present"]);
    expect(kinds("Orders DB")).toEqual(["present", "present", "changing", "present"]);
    expect(kinds("Loose end")).toEqual(["absent", "absent", "absent", "unscheduled"]);
    expect(row("Payments").querySelectorAll("td")[1].classList.contains("is-done")).toBe(true);
    expect(row("Old ERP").querySelectorAll("td")[2].classList.contains("is-done")).toBe(false);
    expect(row("Old ERP").querySelectorAll("td")[2].getAttribute("title")).toBe("Retired in Rollout, planned: Switch off ERP (in progress)");
    expect(row("Loose end").querySelector("td:last-child")?.textContent?.trim()).toBe("Not scheduled");
    expect(row("Customer DB")).toBeUndefined();
    const retained = target.querySelector<HTMLInputElement>(".ac-transformation-retained input")!;
    expect(target.querySelector(".ac-transformation-retained")?.textContent).toContain("Show retained blocks (1)");
    click(retained);
    expect(kinds("Customer DB")).toEqual(["present", "present", "present", "present"]);
    expect(row("Customer DB").classList.contains("is-retained")).toBe(true);
  });

  it("explains the matrix when no block changes", async () => {
    const { target } = await mountModule({ blocks: [block("a", "Kept", "retained")], transitions: [stage()] });
    expect(target.querySelector(".ac-transformation-table")).toBeNull();
    expect(target.querySelector(".ac-transformation")?.textContent).toContain("No building block changes.");
  });

  it("opens a work package from its card", async () => {
    const { target, onroute } = await mountModule({ workPackages: [pack()] });
    click(target.querySelector<HTMLButtonElement>(".ac-wp-card")!);
    expect(onroute).toHaveBeenCalledWith("WP-001", "roadmap");
    expect(target.querySelector(".ac-roadmap-unscheduled")?.textContent).toContain("Split orders");
  });

  it("says when every work package belongs to a transition", async () => {
    const { target } = await mountModule({ transitions: [stage()], workPackages: [pack({ transitionId: "TR-001" })] });
    expect(target.querySelector(".ac-roadmap-unscheduled")?.textContent).toContain("Every work package belongs to a transition.");
  });

  it("adds a transition from a dialog, at the end", async () => {
    const { target, read } = await mountModule({ transitions: [stage()] });
    click(target.querySelector<HTMLButtonElement>(".ac-add-transition")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Add transition");
    settingNamed("Name").texts[0].change("Data moved");
    settingNamed("Timing").texts[0].change("Q3 2027");
    settingNamed("Description").textAreas[0].change("The data is in the new store");
    await settingNamed("Add").buttons[0].click();
    await vi.waitFor(() => expect(read().transitions.map((t: { name: string }) => t.name)).toEqual(["Orders split out", "Data moved"]));
    expect(read().transitions[1]).toMatchObject({ id: "TR-002", timing: "Q3 2027", description: "The data is in the new store" });
    expect(modals.at(-1)!.isOpen).toBe(false);
    await vi.waitFor(() => expect(target.querySelectorAll(".ac-roadmap-column")).toHaveLength(2));
  });

  it("keeps the dialog open and says why when a transition has no name", async () => {
    const { target } = await mountModule();
    click(target.querySelector<HTMLButtonElement>(".ac-add-transition")!);
    await settingNamed("Add").buttons[0].click();
    expect(notices).toContain("Transition name is required");
    expect(modals.at(-1)!.isOpen).toBe(true);
  });

  it("edits a transition", async () => {
    const { target, read } = await mountModule({ transitions: [stage()] });
    click(target.querySelector<HTMLButtonElement>(".ac-edit-transition")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Edit transition");
    expect(settingNamed("Name").texts[0].getValue()).toBe("Orders split out");
    settingNamed("Name").texts[0].change("Orders apart");
    await settingNamed("Save").buttons[0].click();
    await vi.waitFor(() => expect(read().transitions[0].name).toBe("Orders apart"));
  });

  it("moves a transition earlier or later, with the ends disabled", async () => {
    const { target, read } = await mountModule({ transitions: [stage({ id: "TR-001", name: "One" }), stage({ id: "TR-002", name: "Two" })] });
    const columns = () => [...target.querySelectorAll(".ac-roadmap-column")];
    expect(columns()[0].querySelector<HTMLButtonElement>(".ac-move-earlier")!.disabled).toBe(true);
    expect(columns()[1].querySelector<HTMLButtonElement>(".ac-move-later")!.disabled).toBe(true);
    click(columns()[0].querySelector<HTMLButtonElement>(".ac-move-later")!);
    await vi.waitFor(() => expect(read().transitions.map((t: { name: string }) => t.name)).toEqual(["Two", "One"]));
    await vi.waitFor(() => expect(columns()[0].querySelector("h3")?.textContent).toBe("Two"));
  });

  it("removes a transition after confirmation, leaving its work packages unscheduled", async () => {
    const { target, read } = await mountModule({ transitions: [stage()], workPackages: [pack({ transitionId: "TR-001" })] });
    click(target.querySelector<HTMLButtonElement>(".ac-remove-transition")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Remove this transition?");
    await settingNamed("Remove").buttons[1].click();
    await vi.waitFor(() => expect(read().transitions).toEqual([]));
    expect(read().workPackages[0].transitionId).toBe("");
    await vi.waitFor(() => expect(target.querySelector(".ac-roadmap-unscheduled")?.textContent).toContain("Split orders"));
  });
});

describe("the work packages tab", () => {
  const mountTab = async (files: Files = {}) => {
    const env = await project(files);
    const onroute = vi.fn();
    const target = render(RoadmapModule, { host: env.host, project: env.state, item: null, tab: "packages", onroute });
    return { ...env, onroute, target };
  };
  const rows = (target: HTMLElement) => [...target.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent?.replace(/\s+/g, " ").trim()));
  const gaps = [block("b1", "Order store", "new"), block("b2", "Old DB", "retired"), block("b3", "API")];

  it("explains an empty register, and the gaps that have no work package", async () => {
    const { target } = await mountTab({ blocks: gaps });
    expect(target.textContent).toContain("No work packages yet");
    expect(target.querySelector(".ac-coverage")?.textContent).toBe("2 of 2 gaps have no work package.");
  });

  it("lists each work package with its stage, blocks and ratings, and opens one", async () => {
    const { target, onroute } = await mountTab({
      blocks: gaps,
      transitions: [stage()],
      workPackages: [
        pack({ id: "WP-001", name: "Split orders", owner: "Ops", transitionId: "TR-001", blockIds: ["b1"], status: "in-progress", value: "high", effort: "low" }),
        pack({ id: "WP-002", name: "Retire the old database", transitionId: "TR-009", blockIds: ["b2", "x"] }),
      ],
    });
    expect(rows(target)).toEqual([
      ["WP-001", "Split ordersOps", "In progress", "Orders split out", "Order store", "High", "Low", "Not set"],
      ["WP-002", "Retire the old database", "Proposed", "(missing transition)", "Old DB, (missing block)", "Not set", "Not set", "Not set"],
    ]);
    expect(target.querySelector(".ac-coverage")?.textContent).toBe("Every gap has a work package.");
    click(target.querySelectorAll<HTMLElement>("tbody tr")[1]);
    expect(onroute).toHaveBeenCalledWith("WP-002", "packages");
  });

  it("counts the gaps that still have no work package, and does not count dropped work", async () => {
    const { target } = await mountTab({ blocks: gaps, workPackages: [pack({ blockIds: ["b1"] }), pack({ id: "WP-002", name: "Never", blockIds: ["b2"], status: "dropped" })] });
    expect(target.querySelector(".ac-coverage")?.textContent).toBe("1 of 2 gaps have no work package.");
  });

  it("says nothing about gaps when there are none", async () => {
    const { target } = await mountTab({ blocks: [block("b3", "API")], workPackages: [pack()] });
    expect(target.querySelector(".ac-coverage")).toBeNull();
  });

  it("filters by status", async () => {
    const { target } = await mountTab({ workPackages: [pack({ id: "WP-001", name: "A", status: "done" }), pack({ id: "WP-002", name: "B" })] });
    choose(target, "select[name=statusFilter]", "done");
    expect(rows(target).map((r) => r[0])).toEqual(["WP-001"]);
    choose(target, "select[name=statusFilter]", "dropped");
    expect(target.textContent).toContain("No work packages here");
    choose(target, "select[name=statusFilter]", "all");
    expect(rows(target)).toHaveLength(2);
  });
});

describe("WorkPackageEditor", () => {
  const blocks = [block("b1", "Order store", "new"), block("b2", "Old DB", "retired"), block("b3", "API")];

  async function editor(id: string, files: Files = {}, navigate = vi.fn()) {
    const env = await project({ blocks, transitions: [stage({ id: "TR-001", name: "One" }), stage({ id: "TR-002", name: "Two" })], workPackages: [pack()], ...files });
    const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(WorkPackageEditor, props, navigationContext(navigate));
    return { ...env, props, target, navigate, save: () => target.querySelector<HTMLButtonElement>(".ac-save")! };
  }

  it("creates a work package once it has a name", async () => {
    const { target, save, props, read } = await editor("");
    expect(target.querySelector("h2")?.textContent).toBe("New work package");
    expect(save().disabled).toBe(true);
    typeInto(target, "input[name=name]", "Migrate data");
    choose(target, "select[name=status]", "planned");
    choose(target, "select[name=transitionId]", "TR-002");
    choose(target, "select[name=value]", "high");
    click(save());
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("WP-002"));
    expect(read().workPackages[1]).toMatchObject({ id: "WP-002", name: "Migrate data", status: "planned", transitionId: "TR-002", value: "high", effort: "", risk: "" });
    expect(notices).toContain("Work package saved");
  });

  it("gives every field help", async () => {
    const { target } = await editor("WP-001", { workPackages: [pack(), pack({ id: "WP-002", name: "Other" })] });
    expectFieldsHelped(target, 12);
  });

  it("offers the gaps to cover, not retained blocks, and saves the choice", async () => {
    const { target, save, read } = await editor("WP-001");
    const options = () => [...target.querySelectorAll(".ac-toggle-list")][0].querySelectorAll("li");
    expect([...options()].map((li) => li.textContent?.replace(/\s+/g, " ").trim())).toEqual(["Order store New", "Old DB Retired"]);
    const first = options()[0].querySelector<HTMLInputElement>("input")!;
    first.checked = true;
    first.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    click(save());
    await vi.waitFor(() => expect(read().workPackages[0].blockIds).toEqual(["b1"]));
  });

  it("keeps a covered block that is no longer a gap, and shows one that has gone", async () => {
    const { target } = await editor("WP-001", { workPackages: [pack({ blockIds: ["b3", "b9"] })] });
    const labels = [...target.querySelectorAll(".ac-toggle-list")][0].textContent!;
    expect(labels).toContain("API");
    expect(labels).toContain("b9 (missing block)");
  });

  it("offers the other work packages to depend on, and shows a missing one", async () => {
    const { target } = await editor("WP-001", { workPackages: [pack({ dependsOn: ["WP-009"] }), pack({ id: "WP-002", name: "Other" })] });
    const lists = [...target.querySelectorAll(".ac-toggle-list")];
    const labels = [...lists[1].querySelectorAll("li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim());
    expect(labels).toEqual(["WP-002 Other", "WP-009 (missing work package)"]);
  });

  it("says when there are no gaps or no other work packages to choose from", async () => {
    const { target } = await editor("WP-001", { blocks: [block("b3", "API")] });
    expect(target.textContent).toContain("No gaps yet.");
    expect(target.textContent).toContain("There are no other work packages.");
  });

  it("warns when it is planned before a package it depends on", async () => {
    const { target } = await editor("WP-001", {
      workPackages: [pack({ transitionId: "TR-001", dependsOn: ["WP-002"] }), pack({ id: "WP-002", name: "Foundations", transitionId: "TR-002" })],
    });
    expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("planned before Foundations");
    choose(target, "select[name=transitionId]", "TR-002");
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
  });

  it("shows a transition that has gone, instead of a blank choice", async () => {
    const { target } = await editor("WP-001", { workPackages: [pack({ transitionId: "TR-009" })] });
    expect(target.querySelector<HTMLSelectElement>("select[name=transitionId]")!.selectedOptions[0].textContent).toBe("TR-009 (missing transition)");
  });

  it("links decisions and requirements", async () => {
    const { target, save, read } = await editor("WP-001");
    choose(target, 'select[aria-label="Link an item"]', "requirement:REQ-001");
    click(save());
    await vi.waitFor(() => expect(read().workPackages[0].links).toEqual([{ kind: "requirement", id: "REQ-001" }]));
  });

  it("deletes after confirmation", async () => {
    const { target, props, read } = await editor("WP-001");
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this work package?");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(read().workPackages).toEqual([]);
  });
});
