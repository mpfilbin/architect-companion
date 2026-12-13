// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { blankTransition, blankWorkPackage } from "../../../src/domain/roadmap";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { navigationContext } from "../../../src/ui/navigation";
import RoadmapModule from "../../../src/ui/roadmap/RoadmapModule.svelte";
import WorkPackageEditor from "../../../src/ui/roadmap/WorkPackageEditor.svelte";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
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
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const state = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const context = (extra?: Map<unknown, unknown>) => uiPortsContext({ notifier, dialogs }, extra);
  return { env, state, host, notifier, dialogs, context, read: () => JSON.parse(env.vault.text(ROADMAP)!) };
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

describe("The roadmap module", () => {
  const mountModule = async (files: Files = {}, tab: string | null = null, item: string | null = null) => {
    const env = await project(files);
    const onroute = vi.fn();
    const target = render(RoadmapModule, { host: env.host, project: env.state, item, tab, onroute }, env.context());
    return { ...env, onroute, target };
  };

  describe("its tabs", () => {
    it("are Roadmap and Work packages", async () => {
      const { target } = await mountModule();
      expect([...target.querySelectorAll(".ac-tab")].map((t) => t.textContent?.trim())).toEqual(["Roadmap", "Work packages"]);
    });

    it("start on the roadmap", async () => {
      expect((await mountModule()).target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Roadmap");
    });

    it("switch to the work packages", async () => {
      const { target, onroute } = await mountModule();
      click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
      expect(onroute).toHaveBeenCalledWith(null, "packages");
    });
  });

  describe("when the roadmap is empty", () => {
    it("says nothing is planned", async () => {
      expect((await mountModule()).target.querySelector(".ac-module-header")?.textContent).toContain("Nothing planned yet");
    });

    it("explains what a work package is", async () => {
      expect((await mountModule()).target.textContent).toContain("A work package is a piece of work that closes a gap");
    });

    it("adds a work package", async () => {
      const { target, onroute } = await mountModule();
      click(target.querySelector<HTMLButtonElement>(".ac-add")!);
      expect(onroute).toHaveBeenCalledWith("", "roadmap");
    });
  });

  describe("when there are transitions and work packages", () => {
    const planned = () => mountModule({
      blocks: [block("b1", "Order store", "new")],
      transitions: [stage({ id: "TR-001", name: "Orders split out", timing: "Q2 2027", description: "Own store" }), stage({ id: "TR-002", name: "Data moved" })],
      workPackages: [pack({ id: "WP-001", name: "Split orders", transitionId: "TR-001", blockIds: ["b1", "gone"], status: "planned" }), pack({ id: "WP-002", name: "Spare idea" })],
    });
    const stages = (target: HTMLElement) => [...target.querySelectorAll("ol.ac-roadmap > li")];

    it("shows the baseline, the transitions in order, then the target", async () => {
      expect(stages((await planned()).target).map((li) => li.querySelector(".ac-roadmap-kicker")?.textContent)).toEqual(["Baseline", "Transition 1", "Transition 2", "Target"]);
    });

    it("names each stage", async () => {
      expect(stages((await planned()).target).map((li) => li.querySelector("h3")?.textContent)).toEqual(["Layered / N-tier", "Orders split out", "Data moved", "Microservices"]);
    });

    it("counts the blocks in the baseline", async () => {
      expect((await planned()).target.querySelector(".ac-roadmap-baseline")?.textContent).toContain("0 building blocks today");
    });

    it("says nothing changes in the baseline", async () => {
      expect((await planned()).target.querySelector(".ac-roadmap-baseline")?.textContent).toContain("Nothing changes");
    });

    it("counts the blocks in the target", async () => {
      expect((await planned()).target.querySelector(".ac-roadmap-target")?.textContent).toContain("1 building block");
    });

    it("counts what the target adds", async () => {
      expect((await planned()).target.querySelector(".ac-roadmap-target")?.textContent).toContain("1 new");
    });

    describe("in a transition's column", () => {
      const first = async () => (await planned()).target.querySelector(".ac-roadmap-column")!;

      it("shows its timing", async () => {
        expect((await first()).textContent).toContain("Q2 2027");
      });

      it("shows its description", async () => {
        expect((await first()).textContent).toContain("Own store");
      });

      it("shows its work package", async () => {
        expect((await first()).querySelector(".ac-wp-card")?.textContent).toContain("Split orders");
      });

      it("shows the package's status", async () => {
        expect((await first()).querySelector(".ac-wp-status")?.textContent).toBe("Planned");
      });

      it("names its blocks, marking a missing one", async () => {
        expect((await first()).querySelector(".ac-wp-blocks")?.textContent).toBe("Order store, (missing block)");
      });

      it("says when a transition has no work packages", async () => {
        expect((await planned()).target.querySelectorAll(".ac-roadmap-column")[1].textContent).toContain("No work packages.");
      });
    });

    it("lists the unscheduled work", async () => {
      expect((await planned()).target.querySelector(".ac-roadmap-unscheduled")?.textContent).toContain("Spare idea");
    });
  });

  describe("how far the work has got", () => {
    const progressed = () => mountModule({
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
    const columns = async () => {
      const [pilot, rollout, later, begun] = (await progressed()).target.querySelectorAll(".ac-roadmap-column");
      return { pilot, rollout, later, begun };
    };
    const flags = (el: Element) => [el.classList.contains("is-done"), el.classList.contains("is-started")];

    it("shows overall progress as a bar, not counting dropped work", async () => {
      const overall = (await progressed()).target.querySelector<HTMLProgressElement>(".ac-roadmap-progress progress")!;
      expect([overall.value, overall.max]).toEqual([3, 5]);
    });

    it("says it in words", async () => {
      expect((await progressed()).target.querySelector(".ac-roadmap-progress")?.textContent).toContain("3 of 5 work packages done");
    });

    it("counts a finished transition's packages", async () => {
      expect((await columns()).pilot.textContent).toContain("2 of 2 done");
    });

    it("marks a finished transition done", async () => {
      expect(flags((await columns()).pilot)).toEqual([true, false]);
    });

    it("counts a partly done transition's packages", async () => {
      expect((await columns()).rollout.textContent).toContain("1 of 2 done");
    });

    it("marks a partly done transition started", async () => {
      expect(flags((await columns()).rollout)).toEqual([false, true]);
    });

    it("marks a transition with work under way started", async () => {
      expect(flags((await columns()).begun)).toEqual([false, true]);
    });

    it("shows no bar for a transition without packages", async () => {
      expect((await columns()).later.querySelector("progress")).toBeNull();
    });

    it("marks it neither done nor started", async () => {
      expect(flags((await columns()).later)).toEqual([false, false]);
    });
  });

  describe("the baseline and target counts", () => {
    const counted = () => mountModule({
      blocks: [block("a", "Kept", "retained"), block("b", "Reworked", "changed"), block("c", "Old ERP", "retired"), block("d", "Payments", "new")],
      transitions: [stage()],
    });

    it("counts what the baseline has today", async () => {
      expect((await counted()).target.querySelector(".ac-roadmap-baseline")?.textContent).toContain("3 building blocks today");
    });

    it("counts what changes and retires", async () => {
      expect((await counted()).target.querySelector(".ac-roadmap-baseline")?.textContent).toContain("1 changing · 1 retiring");
    });

    it("counts what the target holds", async () => {
      expect((await counted()).target.querySelector(".ac-roadmap-target")?.textContent).toContain("3 building blocks");
    });

    it("counts what it adds", async () => {
      expect((await counted()).target.querySelector(".ac-roadmap-target")?.textContent).toContain("1 new");
    });
  });

  describe("the transformation matrix", () => {
    const domained = (id: string, name: string, state: string, domain: string) => ({ ...block(id, name, state), domain });
    const matrix = async () => {
      const world = await mountModule({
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
      const table = world.target.querySelector(".ac-transformation-table")!;
      const row = (name: string) => [...table.querySelectorAll("tbody tr")].find((tr) => tr.querySelector("th")?.textContent === name)!;
      const kinds = (name: string) => [...row(name).querySelectorAll("td")].map((td) => td.className.match(/ac-stage-(\w+)/)![1]);
      return { ...world, table, row, kinds };
    };

    it("has a column for each stage", async () => {
      const { table } = await matrix();
      expect([...table.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Building block", "Baseline", "PilotQ2 2027", "Rollout", "Target"]);
    });

    it("groups the blocks by domain", async () => {
      const { table } = await matrix();
      expect([...table.querySelectorAll(".ac-transformation-domain th")].map((th) => th.textContent)).toEqual(["Application", "Data", "No domain"]);
    });

    it("shows a retired block present until it retires", async () => {
      expect((await matrix()).kinds("Old ERP")).toEqual(["present", "present", "retiring", "absent"]);
    });

    it("shows a new block arriving", async () => {
      expect((await matrix()).kinds("Payments")).toEqual(["absent", "arriving", "present", "present"]);
    });

    it("shows a changed block changing", async () => {
      expect((await matrix()).kinds("Orders DB")).toEqual(["present", "present", "changing", "present"]);
    });

    it("shows an unplanned block as unscheduled", async () => {
      expect((await matrix()).kinds("Loose end")).toEqual(["absent", "absent", "absent", "unscheduled"]);
    });

    it("marks a finished step done", async () => {
      expect((await matrix()).row("Payments").querySelectorAll("td")[1].classList.contains("is-done")).toBe(true);
    });

    it("does not mark an unfinished step done", async () => {
      expect((await matrix()).row("Old ERP").querySelectorAll("td")[2].classList.contains("is-done")).toBe(false);
    });

    it("describes a step in its tooltip", async () => {
      expect((await matrix()).row("Old ERP").querySelectorAll("td")[2].getAttribute("title")).toBe("Retired in Rollout, planned: Switch off ERP (in progress)");
    });

    it("says an unplanned block is not scheduled", async () => {
      expect((await matrix()).row("Loose end").querySelector("td:last-child")?.textContent?.trim()).toBe("Not scheduled");
    });

    describe("retained blocks", () => {
      it("are left out", async () => {
        expect((await matrix()).row("Customer DB")).toBeUndefined();
      });

      it("are counted in the toggle", async () => {
        expect((await matrix()).target.querySelector(".ac-transformation-retained")?.textContent).toContain("Show retained blocks (1)");
      });

      describe("when shown", () => {
        const shown = async () => {
          const world = await matrix();
          click(world.target.querySelector<HTMLInputElement>(".ac-transformation-retained input")!);
          return world;
        };

        it("are present at every stage", async () => {
          expect((await shown()).kinds("Customer DB")).toEqual(["present", "present", "present", "present"]);
        });

        it("are marked retained", async () => {
          expect((await shown()).row("Customer DB").classList.contains("is-retained")).toBe(true);
        });
      });
    });
  });

  describe("when no block changes", () => {
    const unchanged = () => mountModule({ blocks: [block("a", "Kept", "retained")], transitions: [stage()] });

    it("shows no matrix", async () => {
      expect((await unchanged()).target.querySelector(".ac-transformation-table")).toBeNull();
    });

    it("explains it", async () => {
      expect((await unchanged()).target.querySelector(".ac-transformation")?.textContent).toContain("No building block changes.");
    });
  });

  describe("when a work package's card is clicked", () => {
    it("opens it", async () => {
      const { target, onroute } = await mountModule({ workPackages: [pack()] });
      click(target.querySelector<HTMLButtonElement>(".ac-wp-card")!);
      expect(onroute).toHaveBeenCalledWith("WP-001", "roadmap");
    });

    it("lists it as unscheduled when it has no transition", async () => {
      const { target } = await mountModule({ workPackages: [pack()] });
      expect(target.querySelector(".ac-roadmap-unscheduled")?.textContent).toContain("Split orders");
    });
  });

  describe("when every work package belongs to a transition", () => {
    it("says so", async () => {
      const { target } = await mountModule({ transitions: [stage()], workPackages: [pack({ transitionId: "TR-001" })] });
      expect(target.querySelector(".ac-roadmap-unscheduled")?.textContent).toContain("Every work package belongs to a transition.");
    });
  });

  describe("when a transition is added", () => {
    const opened = async () => {
      const world = await mountModule({ transitions: [stage()] });
      click(world.target.querySelector<HTMLButtonElement>(".ac-add-transition")!);
      return { ...world, form: world.dialogs.transitionForms[0] };
    };

    it("opens the form in add mode", async () => {
      expect((await opened()).form.mode).toBe("add");
    });

    it("starts from a blank transition numbered after the existing ones", async () => {
      expect((await opened()).form.transition).toMatchObject({ id: "TR-002", name: "" });
    });

    it("adds what the form submits, at the end", async () => {
      const { form, read } = await opened();
      await form.onsubmit({ ...form.transition, name: "Data moved", timing: "Q3 2027" });
      expect(read().transitions.map((t: { name: string }) => t.name)).toEqual(["Orders split out", "Data moved"]);
    });

    it("tells the form it worked", async () => {
      const { form } = await opened();
      expect(await form.onsubmit({ ...form.transition, name: "Data moved" })).toBe(true);
    });

    it("tells the form when it did not work", async () => {
      const { form, read } = await opened();
      expect(await form.onsubmit({ ...form.transition, name: "" })).toBe(false);
      expect(read().transitions).toHaveLength(1);
    });
  });

  describe("when a transition is edited", () => {
    const opened = async () => {
      const world = await mountModule({ transitions: [stage()] });
      click(world.target.querySelector<HTMLButtonElement>(".ac-edit-transition")!);
      return { ...world, form: world.dialogs.transitionForms[0] };
    };

    it("opens the form in edit mode", async () => {
      expect((await opened()).form.mode).toBe("edit");
    });

    it("starts from the transition", async () => {
      expect((await opened()).form.transition).toMatchObject({ id: "TR-001", name: "Orders split out" });
    });

    it("saves what the form submits", async () => {
      const { form, read } = await opened();
      await form.onsubmit({ ...form.transition, name: "Orders apart" });
      expect(read().transitions[0].name).toBe("Orders apart");
    });
  });

  describe("when a transition is moved", () => {
    const two = () => mountModule({ transitions: [stage({ id: "TR-001", name: "One" }), stage({ id: "TR-002", name: "Two" })] });
    const columns = (target: HTMLElement) => [...target.querySelectorAll(".ac-roadmap-column")];

    it("cannot be moved earlier from the start", async () => {
      expect(columns((await two()).target)[0].querySelector<HTMLButtonElement>(".ac-move-earlier")!.disabled).toBe(true);
    });

    it("cannot be moved later from the end", async () => {
      expect(columns((await two()).target)[1].querySelector<HTMLButtonElement>(".ac-move-later")!.disabled).toBe(true);
    });

    describe("later", () => {
      const moved = async () => {
        const world = await two();
        click(columns(world.target)[0].querySelector<HTMLButtonElement>(".ac-move-later")!);
        await vi.waitFor(() => expect(world.read().transitions.map((t: { name: string }) => t.name)).toEqual(["Two", "One"]));
        return world;
      };

      it("reorders them on disk", async () => {
        expect((await moved()).read().transitions.map((t: { name: string }) => t.name)).toEqual(["Two", "One"]);
      });

      it("reorders the columns", async () => {
        const { target } = await moved();
        await vi.waitFor(() => expect(columns(target)[0].querySelector("h3")?.textContent).toBe("Two"));
      });
    });
  });

  describe("when a transition is removed", () => {
    const asked = async () => {
      const world = await mountModule({ transitions: [stage()], workPackages: [pack({ transitionId: "TR-001" })] });
      click(world.target.querySelector<HTMLButtonElement>(".ac-remove-transition")!);
      return world;
    };

    it("asks first", async () => {
      expect((await asked()).dialogs.confirmations[0]).toMatchObject({ title: "Remove this transition?", confirmText: "Remove" });
    });

    it("says how many work packages become unscheduled", async () => {
      expect((await asked()).dialogs.confirmations[0].message).toBe("Orders split out will be removed, and its 1 work package will become unscheduled.");
    });

    describe("and declined", () => {
      const declined = async () => {
        const world = await mountModule({ transitions: [stage()] });
        world.dialogs.confirmAnswer = false;
        click(world.target.querySelector<HTMLButtonElement>(".ac-remove-transition")!);
        await vi.waitFor(() => expect(world.dialogs.confirmations).toHaveLength(1));
        return world;
      };

      it("keeps it", async () => {
        expect((await declined()).read().transitions).toHaveLength(1);
      });
    });

    describe("and confirmed", () => {
      const removed = async () => {
        const world = await asked();
        await vi.waitFor(() => expect(world.read().transitions).toEqual([]));
        return world;
      };

      it("removes it", async () => {
        expect((await removed()).read().transitions).toEqual([]);
      });

      it("leaves its work packages unscheduled", async () => {
        expect((await removed()).read().workPackages[0].transitionId).toBe("");
      });

      it("lists them as unscheduled", async () => {
        const { target } = await removed();
        await vi.waitFor(() => expect(target.querySelector(".ac-roadmap-unscheduled")?.textContent).toContain("Split orders"));
      });
    });
  });
});

describe("The work packages tab", () => {
  const mountTab = async (files: Files = {}) => {
    const env = await project(files);
    const onroute = vi.fn();
    const target = render(RoadmapModule, { host: env.host, project: env.state, item: null, tab: "packages", onroute }, env.context());
    return { ...env, onroute, target };
  };
  const rows = (target: HTMLElement) => [...target.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent?.replace(/\s+/g, " ").trim()));
  const gaps = [block("b1", "Order store", "new"), block("b2", "Old DB", "retired"), block("b3", "API")];

  describe("when the register is empty", () => {
    it("explains it", async () => {
      expect((await mountTab({ blocks: gaps })).target.textContent).toContain("No work packages yet");
    });

    it("counts the gaps with no work package", async () => {
      expect((await mountTab({ blocks: gaps })).target.querySelector(".ac-coverage")?.textContent).toBe("2 of 2 gaps have no work package.");
    });
  });

  describe("when work packages are listed", () => {
    const listed = () => mountTab({
      blocks: gaps,
      transitions: [stage()],
      workPackages: [
        pack({ id: "WP-001", name: "Split orders", owner: "Ops", transitionId: "TR-001", blockIds: ["b1"], status: "in-progress", value: "high", effort: "low" }),
        pack({ id: "WP-002", name: "Retire the old database", transitionId: "TR-009", blockIds: ["b2", "x"] }),
      ],
    });

    it("shows each with its stage, blocks and ratings", async () => {
      expect(rows((await listed()).target)).toEqual([
        ["WP-001", "Split ordersOps", "In progress", "Orders split out", "Order store", "High", "Low", "Not set"],
        ["WP-002", "Retire the old database", "Proposed", "(missing transition)", "Old DB, (missing block)", "Not set", "Not set", "Not set"],
      ]);
    });

    it("says every gap has a work package", async () => {
      expect((await listed()).target.querySelector(".ac-coverage")?.textContent).toBe("Every gap has a work package.");
    });

    it("opens one from its row", async () => {
      const { target, onroute } = await listed();
      click(target.querySelectorAll<HTMLElement>("tbody tr")[1]);
      expect(onroute).toHaveBeenCalledWith("WP-002", "packages");
    });
  });

  describe("when a work package is dropped", () => {
    it("does not count its gaps as covered", async () => {
      const { target } = await mountTab({ blocks: gaps, workPackages: [pack({ blockIds: ["b1"] }), pack({ id: "WP-002", name: "Never", blockIds: ["b2"], status: "dropped" })] });
      expect(target.querySelector(".ac-coverage")?.textContent).toBe("1 of 2 gaps have no work package.");
    });
  });

  describe("when there are no gaps", () => {
    it("says nothing about them", async () => {
      const { target } = await mountTab({ blocks: [block("b3", "API")], workPackages: [pack()] });
      expect(target.querySelector(".ac-coverage")).toBeNull();
    });
  });

  describe("when filtering by status", () => {
    const filterable = () => mountTab({ workPackages: [pack({ id: "WP-001", name: "A", status: "done" }), pack({ id: "WP-002", name: "B" })] });

    it("shows only the matching packages", async () => {
      const { target } = await filterable();
      choose(target, "select[name=statusFilter]", "done");
      expect(rows(target).map((r) => r[0])).toEqual(["WP-001"]);
    });

    it("says when none match", async () => {
      const { target } = await filterable();
      choose(target, "select[name=statusFilter]", "dropped");
      expect(target.textContent).toContain("No work packages here");
    });

    it("shows everything again for all", async () => {
      const { target } = await filterable();
      choose(target, "select[name=statusFilter]", "done");
      choose(target, "select[name=statusFilter]", "all");
      expect(rows(target)).toHaveLength(2);
    });
  });
});

describe("The work package editor", () => {
  const blocks = [block("b1", "Order store", "new"), block("b2", "Old DB", "retired"), block("b3", "API")];

  async function editor(id: string, files: Files = {}, navigate = vi.fn()) {
    const env = await project({ blocks, transitions: [stage({ id: "TR-001", name: "One" }), stage({ id: "TR-002", name: "Two" })], workPackages: [pack()], ...files });
    const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(WorkPackageEditor, props, env.context(navigationContext(navigate)));
    return { ...env, props, target, navigate, save: () => target.querySelector<HTMLButtonElement>(".ac-save")! };
  }
  const toggleList = (target: HTMLElement, index: number) => [...target.querySelectorAll(".ac-toggle-list")][index];
  const labelsIn = (list: Element) => [...list.querySelectorAll("li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim());

  describe("when creating a work package", () => {
    it("is titled New work package", async () => {
      expect((await editor("")).target.querySelector("h2")?.textContent).toBe("New work package");
    });

    it("cannot be saved without a name", async () => {
      expect((await editor("")).save().disabled).toBe(true);
    });

    describe("once it has a name", () => {
      const saved = async () => {
        const world = await editor("");
        typeInto(world.target, "input[name=name]", "Migrate data");
        choose(world.target, "select[name=status]", "planned");
        choose(world.target, "select[name=transitionId]", "TR-002");
        choose(world.target, "select[name=value]", "high");
        click(world.save());
        await vi.waitFor(() => expect(world.props.onsaved).toHaveBeenCalled());
        return world;
      };

      it("reports the new id", async () => {
        expect((await saved()).props.onsaved).toHaveBeenCalledWith("WP-002");
      });

      it("writes what was entered", async () => {
        expect((await saved()).read().workPackages[1]).toMatchObject({ id: "WP-002", name: "Migrate data", status: "planned", transitionId: "TR-002", value: "high", effort: "", risk: "" });
      });

      it("says it was saved", async () => {
        expect((await saved()).notifier.messages).toContain("Work package saved");
      });
    });
  });

  describe("when editing one", () => {
    it("gives every field help", async () => {
      const { target } = await editor("WP-001", { workPackages: [pack(), pack({ id: "WP-002", name: "Other" })] });
      expectFieldsHelped(target, 12);
    });

    it("shows a transition that has gone, instead of a blank choice", async () => {
      const { target } = await editor("WP-001", { workPackages: [pack({ transitionId: "TR-009" })] });
      expect(target.querySelector<HTMLSelectElement>("select[name=transitionId]")!.selectedOptions[0].textContent).toBe("TR-009 (missing transition)");
    });
  });

  describe("the blocks it covers", () => {
    it("offers the gaps, not retained blocks", async () => {
      const { target } = await editor("WP-001");
      expect(labelsIn(toggleList(target, 0))).toEqual(["Order store New", "Old DB Retired"]);
    });

    it("saves the choice", async () => {
      const { target, save, read } = await editor("WP-001");
      const first = toggleList(target, 0).querySelectorAll("li")[0].querySelector<HTMLInputElement>("input")!;
      first.checked = true;
      first.dispatchEvent(new Event("change", { bubbles: true }));
      flushSync();
      click(save());
      await vi.waitFor(() => expect(read().workPackages[0].blockIds).toEqual(["b1"]));
    });

    describe("when a covered block is no longer a gap, or has gone", () => {
      const covered = async () => toggleList((await editor("WP-001", { workPackages: [pack({ blockIds: ["b3", "b9"] })] })).target, 0).textContent!;

      it("keeps the block that is no longer a gap", async () => {
        expect(await covered()).toContain("API");
      });

      it("shows the one that has gone", async () => {
        expect(await covered()).toContain("b9 (missing block)");
      });
    });

    it("says when there are no gaps", async () => {
      expect((await editor("WP-001", { blocks: [block("b3", "API")] })).target.textContent).toContain("No gaps yet.");
    });
  });

  describe("the packages it depends on", () => {
    it("offers the other work packages, and shows a missing one", async () => {
      const { target } = await editor("WP-001", { workPackages: [pack({ dependsOn: ["WP-009"] }), pack({ id: "WP-002", name: "Other" })] });
      expect(labelsIn(toggleList(target, 1))).toEqual(["WP-002 Other", "WP-009 (missing work package)"]);
    });

    it("says when there are no others", async () => {
      expect((await editor("WP-001", { blocks: [block("b3", "API")] })).target.textContent).toContain("There are no other work packages.");
    });
  });

  describe("when it is planned before a package it depends on", () => {
    const early = () => editor("WP-001", {
      workPackages: [pack({ transitionId: "TR-001", dependsOn: ["WP-002"] }), pack({ id: "WP-002", name: "Foundations", transitionId: "TR-002" })],
    });

    it("warns", async () => {
      expect((await early()).target.querySelector(".ac-callout-orange")?.textContent).toContain("planned before Foundations");
    });

    it("stops warning once it moves to the same transition", async () => {
      const { target } = await early();
      choose(target, "select[name=transitionId]", "TR-002");
      expect(target.querySelector(".ac-callout-orange")).toBeNull();
    });
  });

  describe("when a requirement is linked", () => {
    it("saves the link", async () => {
      const { target, save, read } = await editor("WP-001");
      choose(target, 'select[aria-label="Link an item"]', "requirement:REQ-001");
      click(save());
      await vi.waitFor(() => expect(read().workPackages[0].links).toEqual([{ kind: "requirement", id: "REQ-001" }]));
    });
  });

  describe("when it is deleted", () => {
    const asked = async () => {
      const world = await editor("WP-001");
      click(world.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      return world;
    };

    it("asks first", async () => {
      expect((await asked()).dialogs.confirmations[0]).toMatchObject({ title: "Delete this work package?", confirmText: "Delete" });
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked();
        await vi.waitFor(() => expect(world.props.onclose).toHaveBeenCalled());
        return world;
      };

      it("closes", async () => {
        expect((await deleted()).props.onclose).toHaveBeenCalled();
      });

      it("removes it", async () => {
        expect((await deleted()).read().workPackages).toEqual([]);
      });
    });

    describe("and declined", () => {
      const declined = async () => {
        const world = await editor("WP-001");
        world.dialogs.confirmAnswer = false;
        click(world.target.querySelector<HTMLButtonElement>(".ac-delete")!);
        await vi.waitFor(() => expect(world.dialogs.confirmations).toHaveLength(1));
        return world;
      };

      it("keeps it", async () => {
        expect((await declined()).read().workPackages).toHaveLength(1);
      });

      it("keeps the editor open", async () => {
        expect((await declined()).props.onclose).not.toHaveBeenCalled();
      });
    });
  });
});
