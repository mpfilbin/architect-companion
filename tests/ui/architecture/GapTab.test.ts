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

async function setup(doc: object) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "microservices", integrationPattern: "", blocks: [], ...doc }, null, 2)}\n`);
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
      ],
    });
    expect([...target.querySelectorAll(".ac-gap-group")].map((row) => row.textContent)).toEqual(["Application", "Technology", "No domain"]);
    const rows = [...target.querySelectorAll("tbody tr:not(.ac-gap-group)")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent?.replace(/\s+/g, " ").trim()));
    expect(rows).toEqual([
      ["LedgerService", "✓", "✓", "Changed", "Split by tenant"],
      ["Old queueService", "✓", "–", "Retired", "Replaced by Kafka"],
      ["KafkaService", "–", "✓", "New", "Event backbone"],
      ["ReportsService", "–", "✓", "New", ""],
    ]);
    expect([...target.querySelectorAll(".ac-gap-counts li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim())).toEqual(["Retained 1", "Changed 1", "Retired 1", "New 2"]);
    const second = target.querySelectorAll("tbody tr:not(.ac-gap-group)")[1];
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
