// @vitest-environment jsdom
import { get } from "svelte/store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import BlocksTab from "../../../src/ui/architecture/BlocksTab.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/architecture/system.json";
const block = (id: string, name: string, extra: object = {}) => ({ id, name, kind: "Tier", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "", ...extra });

async function setup(blocks: unknown[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const props = { host, project, blocks: get(project.current)!.snapshot.architecture.blocks, kinds: ["Tier", "Layer"] };
  return { env, project, target: render(BlocksTab, props), read: () => JSON.parse(env.vault.text(FILE)!).blocks };
}

const addBlock = (target: HTMLElement) => click(target.querySelector<HTMLButtonElement>(".ac-add-block")!);
const addButton = () => settingNamed("Add").buttons[0];
const rows = (target: HTMLElement) => [...target.querySelectorAll(".ac-block-row")];
const viewOption = (target: HTMLElement, label: string) => [...target.querySelectorAll<HTMLButtonElement>(".ac-view-option")].find((b) => b.textContent === label)!;
const names = (target: HTMLElement) => rows(target).map((r) => r.querySelector("strong")?.textContent);

describe("The building blocks tab", () => {
  describe("when there are no blocks", () => {
    it("shows the empty state", async () => {
      expect((await setup()).target.textContent).toContain("No building blocks yet");
    });

    it("says what to add", async () => {
      expect((await setup()).target.textContent).toContain("Add the layers, modules, services, or processing units that make up the system.");
    });

    it("shows no view filter", async () => {
      expect((await setup()).target.querySelector(".ac-view-filter")).toBeNull();
    });
  });

  describe("the help", () => {
    const toggle = (target: HTMLElement) => target.querySelector<HTMLButtonElement>(".ac-block-help-toggle")!;
    const panel = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-block-help");
    const opened = async (blocks: unknown[] = []) => {
      const loaded = await setup(blocks);
      click(toggle(loaded.target));
      return loaded;
    };

    describe("before it is asked for", () => {
      it("is out of the way", async () => {
        expect(panel((await setup()).target)).toBeNull();
      });

      it("has a button that says what it opens", async () => {
        expect(toggle((await setup()).target).textContent?.trim()).toBe("What are building blocks?");
      });

      it("has a button that says it is collapsed", async () => {
        expect(toggle((await setup()).target).getAttribute("aria-expanded")).toBe("false");
      });

      it("has a button that names the panel it controls", async () => {
        expect(toggle((await setup()).target).getAttribute("aria-controls")).toBe("ac-block-help");
      });
    });

    describe("when the button is pressed", () => {
      it("shows the panel, with the id the button controls", async () => {
        expect(panel((await opened()).target)!.id).toBe("ac-block-help");
      });

      it("says the button is expanded", async () => {
        expect(toggle((await opened()).target).getAttribute("aria-expanded")).toBe("true");
      });

      it("relabels the button Hide help", async () => {
        expect(toggle((await opened()).target).textContent?.trim()).toBe("Hide help");
      });

      it("is headed About building blocks", async () => {
        expect(panel((await opened()).target)!.querySelector("h4")?.textContent).toBe("About building blocks");
      });

      it("explains what a building block is", async () => {
        expect(panel((await opened()).target)!.textContent).toContain("A building block is a distinct part of the system");
      });

      it("explains baseline and target", async () => {
        expect(panel((await opened()).target)!.textContent).toContain("The baseline is the architecture as it is today. The target is the architecture you are moving to.");
      });

      it("explains each state", async () => {
        const items = [...panel((await opened()).target)!.querySelectorAll("li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim());
        expect(items).toEqual([
          "Retained. Exists today and stays as it is. Shown in both Baseline and Target.",
          "Changed. Exists today and will be modified. Shown in both Baseline and Target.",
          "Retired. Exists today and will be removed. Shown in Baseline only.",
          "New. Does not exist yet and will be built or bought. Shown in Target only.",
        ]);
      });

      it("points to the Gap analysis", async () => {
        expect(panel((await opened()).target)!.textContent).toContain("Gap analysis");
      });

      it("opens above the list", async () => {
        const { target } = await opened([block("b1", "API", { state: "new" })]);
        expect(panel(target)!.compareDocumentPosition(target.querySelector(".ac-list")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });

      it("does not change which blocks are shown", async () => {
        const { target } = await opened([block("b1", "API", { state: "new" })]);
        expect(target.querySelector(".ac-list")!.querySelectorAll("li")).toHaveLength(1);
      });

      it("stays open when the view changes", async () => {
        const { target } = await opened([block("b1", "API", { state: "new" })]);
        click(target.querySelectorAll<HTMLButtonElement>(".ac-view-option")[1]);
        expect(panel(target)).not.toBeNull();
      });
    });

    describe("when the button is pressed again", () => {
      it("puts the panel away", async () => {
        const { target } = await opened();
        click(toggle(target));
        expect(panel(target)).toBeNull();
      });

      it("says the button is collapsed", async () => {
        const { target } = await opened();
        click(toggle(target));
        expect(toggle(target).getAttribute("aria-expanded")).toBe("false");
      });
    });

    describe("when Close is pressed", () => {
      it("puts the panel away", async () => {
        const { target } = await opened();
        click(target.querySelector<HTMLButtonElement>(".ac-block-help-close")!);
        expect(panel(target)).toBeNull();
      });
    });
  });

  describe("when a block is added", () => {
    it("preselects the first style kind", async () => {
      const { target } = await setup();
      addBlock(target);
      expect(settingNamed("Kind").dropdowns[0].getValue()).toBe("Tier");
    });

    describe("with a name", () => {
      const added = async () => {
        const loaded = await setup();
        addBlock(loaded.target);
        settingNamed("Name").texts[0].change("API");
        await addButton().click();
        await vi.waitFor(() => expect(loaded.read()).toHaveLength(1));
        return loaded;
      };

      it("saves it", async () => {
        expect((await added()).read()).toMatchObject([{ name: "API", kind: "Tier", technology: "", dependsOn: [] }]);
      });

      it("closes the dialog", async () => {
        await added();
        expect(modals[0].isOpen).toBe(false);
      });
    });

    describe("without a name", () => {
      it("keeps Add off", async () => {
        const { target } = await setup();
        addBlock(target);
        expect(addButton().disabled).toBe(true);
      });

      it("saves nothing when Add is clicked", async () => {
        const { target, read } = await setup();
        addBlock(target);
        await addButton().click();
        expect(read()).toEqual([]);
      });

      it("keeps the dialog open when Add is clicked", async () => {
        const { target } = await setup();
        addBlock(target);
        await addButton().click();
        expect(modals[0].isOpen).toBe(true);
      });

      it("turns Add on once there is a name", async () => {
        const { target } = await setup();
        addBlock(target);
        settingNamed("Name").texts[0].change("API");
        expect(addButton().disabled).toBe(false);
      });

      it("turns Add off again for a blank name", async () => {
        const { target } = await setup();
        addBlock(target);
        settingNamed("Name").texts[0].change("API");
        settingNamed("Name").texts[0].change("  ");
        expect(addButton().disabled).toBe(true);
      });
    });

    describe("What changes", () => {
      const open = async () => {
        const loaded = await setup();
        addBlock(loaded.target);
        settingNamed("Name").texts[0].change("API");
        const change = settingNamed("What changes").textAreas[0];
        return { ...loaded, change, invalid: () => change.inputEl.classList.contains("ac-invalid") };
      };

      it("is not required while the block is retained", async () => {
        const { invalid } = await open();
        expect([invalid(), addButton().disabled]).toEqual([false, false]);
      });

      describe.each(["changed", "retired", "new"])("when the block is %s", (state) => {
        it("is required, so it is marked and Add is off", async () => {
          const { invalid } = await open();
          settingNamed("State").dropdowns[0].change(state);
          expect([invalid(), addButton().disabled]).toEqual([true, true]);
        });

        it("is satisfied once filled", async () => {
          const { change, invalid } = await open();
          settingNamed("State").dropdowns[0].change(state);
          change.change("Moves to its own database");
          expect([invalid(), addButton().disabled]).toEqual([false, false]);
        });
      });

      it("is no longer required when the block is retained again", async () => {
        const { invalid } = await open();
        settingNamed("State").dropdowns[0].change("new");
        settingNamed("State").dropdowns[0].change("retained");
        expect([invalid(), addButton().disabled]).toEqual([false, false]);
      });

      it("is saved with a new block", async () => {
        const { change, read } = await open();
        settingNamed("State").dropdowns[0].change("new");
        change.change("A new queue");
        await addButton().click();
        await vi.waitFor(() => expect(read()).toMatchObject([{ name: "API", state: "new", change: "A new queue" }]));
      });
    });
  });

  describe("when there are blocks", () => {
    const two = () => setup([
      block("b1", "API", { kind: "Layer", responsibility: "Requests" }),
      block("b2", "DB", { dependsOn: ["b1"] }),
    ]);

    it("shows each block's kind", async () => {
      expect(rows((await two()).target).map((r) => r.querySelector(".ac-block-kind")?.textContent)).toEqual(["Layer", "Tier"]);
    });

    it("shows a block's responsibility, when it has one", async () => {
      expect(rows((await two()).target).map((r) => r.querySelector(".ac-muted")?.textContent ?? null)).toEqual(["Requests", null]);
    });

    describe("and one is edited", () => {
      it("saves the change", async () => {
        const { target, read } = await two();
        click(rows(target)[0].querySelector<HTMLButtonElement>(".ac-edit-block")!);
        settingNamed("Technology").texts[0].change("Node");
        await settingNamed("Save").buttons[0].click();
        await vi.waitFor(() => expect(read()[0].technology).toBe("Node"));
      });
    });

    describe("and one that others depend on is removed", () => {
      const asked = async () => {
        const loaded = await two();
        click(loaded.target.querySelectorAll<HTMLButtonElement>(".ac-remove-block")[0]);
        await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Remove API?"));
        return loaded;
      };

      it("asks first", async () => {
        await asked();
        expect(modals.at(-1)!.titleEl.textContent).toBe("Remove API?");
      });

      it("says how many blocks depend on it", async () => {
        await asked();
        expect(modals.at(-1)!.contentEl.textContent).toContain("1 other block depends on it");
      });

      it("keeps it when cancelled", async () => {
        const { read } = await asked();
        await settingNamed("Remove").buttons[0].click();
        expect(read().map((b: { id: string }) => b.id)).toEqual(["b1", "b2"]);
      });

      it("removes it when confirmed", async () => {
        const { read } = await asked();
        await settingNamed("Remove").buttons[1].click();
        await vi.waitFor(() => expect(read().map((b: { id: string }) => b.id)).toEqual(["b2"]));
      });
    });
  });

  describe("when blocks differ in domain and state", () => {
    const mixed = () => setup([
      block("b1", "API", { kind: "Layer", domain: "application" }),
      block("b2", "Old DB", { state: "retired", domain: "data" }),
      block("b3", "Kafka", { state: "new" }),
    ]);

    it("badges each block's domain, and its state unless retained", async () => {
      const { target } = await mixed();
      expect(rows(target).map((r) => [r.querySelector(".ac-block-domain")?.textContent ?? null, r.querySelector(".ac-block-state")?.textContent ?? null])).toEqual([
        ["Application", null], ["Data", "Retired"], [null, "New"],
      ]);
    });

    it("starts on All", async () => {
      expect(viewOption((await mixed()).target, "All").getAttribute("aria-pressed")).toBe("true");
    });

    it("shows the baseline: blocks that exist today", async () => {
      const { target } = await mixed();
      click(viewOption(target, "Baseline"));
      expect(names(target)).toEqual(["API", "Old DB"]);
    });

    it("shows the target: blocks that will exist", async () => {
      const { target } = await mixed();
      click(viewOption(target, "Target"));
      expect(names(target)).toEqual(["API", "Kafka"]);
    });

    it("marks the chosen view pressed", async () => {
      const { target } = await mixed();
      click(viewOption(target, "Target"));
      expect(viewOption(target, "Target").getAttribute("aria-pressed")).toBe("true");
    });

    it("shows everything again on All", async () => {
      const { target } = await mixed();
      click(viewOption(target, "Target"));
      click(viewOption(target, "All"));
      expect(rows(target)).toHaveLength(3);
    });
  });

  describe("when a block has no kind", () => {
    const shown = () => setup([{ id: "b1", name: "API", kind: "", responsibility: "Requests", technology: "", dependsOn: [] }]);

    it("shows no kind pill", async () => {
      expect((await shown()).target.querySelector(".ac-block-kind")).toBeNull();
    });

    it("still shows its responsibility", async () => {
      expect((await shown()).target.querySelector(".ac-block-row .ac-muted")?.textContent).toBe("Requests");
    });
  });
});
