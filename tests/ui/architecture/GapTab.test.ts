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
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const onroute = vi.fn();
  const target = render(ArchitectureModule, { host, project, tab: "gaps", onroute, onopenadr: vi.fn() });
  return { env, target, onroute, read: () => JSON.parse(env.vault.text(FILE)!) };
}

describe("the Gap analysis tab", () => {
  it("is a tab of the Architecture module", async () => {
    const { target, onroute } = await setup({});
    expect([...target.querySelectorAll(".ac-tab")].map((t) => t.textContent?.trim())).toEqual(["Styles", "Building blocks", "Gap analysis", "Compare"]);
    expect(target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Gap analysis");
    click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
    expect(onroute).toHaveBeenCalledWith(null, "blocks");
  });

  it("asks for building blocks first when there are none", async () => {
    const { target } = await setup({});
    expect(target.textContent).toContain("Add building blocks first");
  });

  it("explains that nothing is a gap while every block is retained", async () => {
    const { target } = await setup({ blocks: [block("a", "API")] });
    expect(target.textContent).toContain("No gaps");
    expect(target.querySelector("table")).toBeNull();
    expect([...target.querySelectorAll(".ac-gap-counts li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim())).toEqual(["Retained 1", "Changed 0", "Retired 0", "New 0"]);
  });

  it("shows the gaps grouped by domain, with baseline, target and what changes", async () => {
    const { target } = await setup({
      blocks: [
        block("a", "API"),
        block("b", "Old queue", { state: "retired", domain: "technology", change: "Replaced by Kafka" }),
        block("c", "Kafka", { state: "new", domain: "technology", change: "Event backbone" }),
        block("d", "Ledger", { state: "changed", domain: "application", change: "Split by tenant" }),
        block("e", "Reports", { state: "new" }),
        block("f", "Claims handling", { kind: "Business process", state: "changed", domain: "business", change: "Automate triage" }),
      ],
    });
    expect([...target.querySelectorAll(".ac-gap-group")].map((row) => row.textContent)).toEqual(["Business", "Application", "Technology", "No domain"]);
    const rows = [...target.querySelectorAll("tbody tr:not(.ac-gap-group)")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent?.replace(/\s+/g, " ").trim()));
    expect(rows).toEqual([
      ["Claims handlingBusiness process", "✓", "✓", "Changed", "Automate triage", "None"],
      ["LedgerService", "✓", "✓", "Changed", "Split by tenant", "None"],
      ["Old queueService", "✓", "–", "Retired", "Replaced by Kafka", "None"],
      ["KafkaService", "–", "✓", "New", "Event backbone", "None"],
      ["ReportsService", "–", "✓", "New", "", "None"],
    ]);
    expect([...target.querySelectorAll(".ac-gap-counts li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim())).toEqual(["Retained 1", "Changed 2", "Retired 1", "New 2"]);
    const second = target.querySelectorAll("tbody tr:not(.ac-gap-group)")[2];
    expect(second.querySelector("td:nth-child(2)")?.getAttribute("aria-label")).toBe("In the baseline");
    expect(second.querySelector("td:nth-child(3)")?.getAttribute("aria-label")).toBe("Not in the target");
  });

  it("opens a block's dialog from its row, and saves a change from there", async () => {
    const { target, read } = await setup({ blocks: [block("d", "Ledger", { state: "changed", domain: "application", change: "Split by tenant" })] });
    click(target.querySelector("tbody tr:not(.ac-gap-group)")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Edit building block");
    expect(settingNamed("State").dropdowns[0].getValue()).toBe("changed");
    settingNamed("State").dropdowns[0].change("retained");
    await settingNamed("Save").buttons[0].click();
    await vi.waitFor(() => expect(read().blocks[0].state).toBe("retained"));
    await vi.waitFor(() => expect(target.textContent).toContain("No gaps"));
  });

  it("names the work packages that cover a gap, and says None for one without or only a dropped one", async () => {
    const { target } = await setup(
      { blocks: [block("c", "Kafka", { state: "new", domain: "technology" }), block("d", "Ledger", { state: "changed", domain: "application" }), block("e", "Bus", { state: "new", domain: "technology" })] },
      { transitions: [], workPackages: [{ id: "WP-001", name: "Stand up Kafka", blockIds: ["c", "e"], status: "planned" }, { id: "WP-002", name: "Second", blockIds: ["c"] }, { id: "WP-003", name: "Dropped plan", blockIds: ["d"], status: "dropped" }] },
    );
    const cells = [...target.querySelectorAll("tbody tr:not(.ac-gap-group)")].map((row) => [row.querySelector("td")?.textContent?.replace(/\s+/g, " ").trim().slice(0, 6), row.querySelector("td:last-child")?.textContent?.trim()]);
    expect(cells).toEqual([["Ledger", "None"], ["KafkaS", "Stand up Kafka, Second"], ["BusSer", "Stand up Kafka"]]);
  });

  it("shows the target style, and records the style today", async () => {
    const { target, read } = await setup({ blocks: [block("a", "API")] });
    expectFieldsHelped(target.querySelector<HTMLElement>(".ac-gap-styles")!, 1);
    expect(target.querySelector(".ac-gap-target")?.textContent).toContain("Microservices");
    const select = target.querySelector<HTMLSelectElement>("select[name=styleToday]")!;
    expect(select.value).toBe("");
    select.value = "layered";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(read().baselineStyleId).toBe("layered"));
    await vi.waitFor(() => expect(target.querySelector<HTMLSelectElement>("select[name=styleToday]")!.value).toBe("layered"));
  });

  it("says when no target style is chosen", async () => {
    const { target } = await setup({ primaryStyleId: "", blocks: [block("a", "API")] });
    expect(target.querySelector(".ac-gap-target")?.textContent).toContain("Not chosen");
  });
});
