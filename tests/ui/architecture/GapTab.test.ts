// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import ArchitectureModule from "../../../src/ui/architecture/ArchitectureModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { expectFieldsHelped } from "../../support/field-help";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/architecture/system.json";
const block = (id: string, name: string, extra: object = {}) => ({ id, name, kind: "Service", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "", ...extra });

async function setup(doc: object, roadmap?: object) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "microservices", integrationPattern: "", blocks: [], ...doc }, null, 2)}\n`);
  if (roadmap) await env.vault.seed("P/roadmap/roadmap.json", JSON.stringify(roadmap));
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const onroute = vi.fn();
  const target = render(ArchitectureModule, { host, project, tab: "gaps", onroute, onopenadr: vi.fn() });
  return { env, target, onroute, read: () => JSON.parse(env.vault.text(FILE)!) };
}

const squash = (text: string | null | undefined) => text?.replace(/\s+/g, " ").trim();
const counts = (target: HTMLElement) => [...target.querySelectorAll(".ac-gap-counts li")].map((li) => squash(li.textContent));
const gapRows = (target: HTMLElement) => [...target.querySelectorAll("tbody tr:not(.ac-gap-group)")];

const MIXED = {
  blocks: [
    block("a", "API"),
    block("b", "Old queue", { state: "retired", domain: "technology", change: "Replaced by Kafka" }),
    block("c", "Kafka", { state: "new", domain: "technology", change: "Event backbone" }),
    block("d", "Ledger", { state: "changed", domain: "application", change: "Split by tenant" }),
    block("e", "Reports", { state: "new" }),
    block("f", "Claims handling", { kind: "Business process", state: "changed", domain: "business", change: "Automate triage" }),
  ],
};

describe("The Gap analysis tab", () => {
  describe("in the Architecture module", () => {
    it("is one of the tabs", async () => {
      const { target } = await setup({});
      expect([...target.querySelectorAll(".ac-tab")].map((t) => t.textContent?.trim())).toEqual(["Styles", "Building blocks", "Gap analysis", "Compare"]);
    });

    it("is the active tab", async () => {
      expect((await setup({})).target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Gap analysis");
    });

    it("switches tabs through onroute", async () => {
      const { target, onroute } = await setup({});
      click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
      expect(onroute).toHaveBeenCalledWith(null, "blocks");
    });
  });

  describe("when there are no building blocks", () => {
    it("asks for building blocks first", async () => {
      expect((await setup({})).target.textContent).toContain("Add building blocks first");
    });
  });

  describe("when every block is retained", () => {
    const shown = () => setup({ blocks: [block("a", "API")] });

    it("explains there are no gaps", async () => {
      expect((await shown()).target.textContent).toContain("No gaps");
    });

    it("shows no table", async () => {
      expect((await shown()).target.querySelector("table")).toBeNull();
    });

    it("counts the blocks by state", async () => {
      expect(counts((await shown()).target)).toEqual(["Retained 1", "Changed 0", "Retired 0", "New 0"]);
    });
  });

  describe("when there are gaps", () => {
    it("groups them by domain", async () => {
      const { target } = await setup(MIXED);
      expect([...target.querySelectorAll(".ac-gap-group")].map((row) => row.textContent)).toEqual(["Business", "Application", "Technology", "No domain"]);
    });

    it("shows each block's baseline, target, state and change, and its work packages", async () => {
      const { target } = await setup(MIXED);
      expect(gapRows(target).map((row) => [...row.querySelectorAll("td")].map((cell) => squash(cell.textContent)))).toEqual([
        ["Claims handlingBusiness process", "✓", "✓", "Changed", "Automate triage", "None"],
        ["LedgerService", "✓", "✓", "Changed", "Split by tenant", "None"],
        ["Old queueService", "✓", "–", "Retired", "Replaced by Kafka", "None"],
        ["KafkaService", "–", "✓", "New", "Event backbone", "None"],
        ["ReportsService", "–", "✓", "New", "", "None"],
      ]);
    });

    it("counts the blocks by state", async () => {
      expect(counts((await setup(MIXED)).target)).toEqual(["Retained 1", "Changed 2", "Retired 1", "New 2"]);
    });

    it("says in words that a retired block is in the baseline", async () => {
      expect(gapRows((await setup(MIXED)).target)[2].querySelector("td:nth-child(2)")?.getAttribute("aria-label")).toBe("In the baseline");
    });

    it("says in words that a retired block is not in the target", async () => {
      expect(gapRows((await setup(MIXED)).target)[2].querySelector("td:nth-child(3)")?.getAttribute("aria-label")).toBe("Not in the target");
    });
  });

  describe("when a gap's row is clicked", () => {
    const opened = async () => {
      const loaded = await setup({ blocks: [block("d", "Ledger", { state: "changed", domain: "application", change: "Split by tenant" })] });
      click(gapRows(loaded.target)[0]);
      return loaded;
    };

    it("opens the block's dialog", async () => {
      await opened();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Edit building block");
    });

    it("shows the block's state", async () => {
      await opened();
      expect(settingNamed("State").dropdowns[0].getValue()).toBe("changed");
    });

    describe("and the state is saved as retained", () => {
      const saved = async () => {
        const loaded = await opened();
        settingNamed("State").dropdowns[0].change("retained");
        await settingNamed("Save").buttons[0].click();
        return loaded;
      };

      it("writes the change", async () => {
        const { read } = await saved();
        await vi.waitFor(() => expect(read().blocks[0].state).toBe("retained"));
      });

      it("leaves no gaps", async () => {
        const { target } = await saved();
        await vi.waitFor(() => expect(target.textContent).toContain("No gaps"));
      });
    });
  });

  describe("when work packages cover the gaps", () => {
    const covered = async () => {
      const { target } = await setup(
        { blocks: [block("c", "Kafka", { state: "new", domain: "technology" }), block("d", "Ledger", { state: "changed", domain: "application" }), block("e", "Bus", { state: "new", domain: "technology" })] },
        { transitions: [], workPackages: [{ id: "WP-001", name: "Stand up Kafka", blockIds: ["c", "e"], status: "planned" }, { id: "WP-002", name: "Second", blockIds: ["c"] }, { id: "WP-003", name: "Dropped plan", blockIds: ["d"], status: "dropped" }] },
      );
      return new Map(gapRows(target).map((row) => [squash(row.querySelector("td")?.textContent)!.slice(0, 6), row.querySelector("td:last-child")?.textContent?.trim()]));
    };

    it("names the work packages that cover one", async () => {
      expect((await covered()).get("KafkaS")).toBe("Stand up Kafka, Second");
    });

    it("names a single one", async () => {
      expect((await covered()).get("BusSer")).toBe("Stand up Kafka");
    });

    it("says None for a gap only a dropped package covers", async () => {
      expect((await covered()).get("Ledger")).toBe("None");
    });
  });

  describe("the target and baseline styles", () => {
    const shown = () => setup({ blocks: [block("a", "API")] });

    it("labels the field with a help icon", async () => {
      expectFieldsHelped((await shown()).target.querySelector<HTMLElement>(".ac-gap-styles")!, 1);
    });

    it("shows the target style", async () => {
      expect((await shown()).target.querySelector(".ac-gap-target")?.textContent).toContain("Microservices");
    });

    it("starts with no style today", async () => {
      expect((await shown()).target.querySelector<HTMLSelectElement>("select[name=styleToday]")!.value).toBe("");
    });

    describe("when the style today is chosen", () => {
      const chosen = async () => {
        const loaded = await shown();
        const select = loaded.target.querySelector<HTMLSelectElement>("select[name=styleToday]")!;
        select.value = "layered";
        select.dispatchEvent(new Event("change", { bubbles: true }));
        return loaded;
      };

      it("records it", async () => {
        const { read } = await chosen();
        await vi.waitFor(() => expect(read().baselineStyleId).toBe("layered"));
      });

      it("shows it", async () => {
        const { target } = await chosen();
        await vi.waitFor(() => expect(target.querySelector<HTMLSelectElement>("select[name=styleToday]")!.value).toBe("layered"));
      });
    });

    describe("when no target style is chosen", () => {
      it("says Not chosen", async () => {
        const { target } = await setup({ primaryStyleId: "", blocks: [block("a", "API")] });
        expect(target.querySelector(".ac-gap-target")?.textContent).toContain("Not chosen");
      });
    });
  });
});
