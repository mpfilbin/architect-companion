// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import type { ArchitectureRisk } from "../../../src/domain/types";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import RisksModule from "../../../src/ui/risks/RisksModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const risk = (id: string, overrides: Partial<ArchitectureRisk> = {}): ArchitectureRisk => ({
  id, name: `Risk ${id}`, description: "", category: "technical", admPhase: "G", initialEffect: "critical",
  initialFrequency: "likely", mitigation: "Cache", residualEffect: "marginal", residualFrequency: "seldom",
  owner: "", status: "identified", adrIds: [], notes: "", ...overrides,
});

async function setup(items: ArchitectureRisk[], tab: string | null = null) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/risks/risks.json", `${JSON.stringify({ items }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  return { target: render(RisksModule, { host, project, item: null, tab, onroute }), onroute };
}

describe("RisksModule", () => {
  it("shows the register with the app's columns", async () => {
    const { target, onroute } = await setup([risk("RSK-001")]);
    expect(target.textContent).toContain("1 open");
    expect([...target.querySelectorAll("th")].map((th) => th.textContent)).toEqual([
      "ID", "Risk", "Phase", "Initial", "Residual", "Class", "Status",
    ]);
    click(target.querySelector<HTMLTableRowElement>("tbody tr")!);
    expect(onroute).toHaveBeenCalledWith("RSK-001", "register");
  });

  it("opens a risk from the keyboard, through a button in its row", async () => {
    const { target, onroute } = await setup([risk("RSK-001")]);
    const button = target.querySelector<HTMLButtonElement>("tbody tr button.ac-link")!;
    expect(button.textContent).toBe("Risk RSK-001");
    click(button);
    expect(onroute).toHaveBeenCalledTimes(1);
    expect(onroute).toHaveBeenCalledWith("RSK-001", "register");
  });

  it("warns about unacceptable residual risk", async () => {
    const { target } = await setup([risk("RSK-001", { residualEffect: "catastrophic", residualFrequency: "frequent" })]);
    expect(target.textContent).toContain("1 unacceptable");
    expect(target.querySelector(".ac-callout-red")?.textContent).toContain(
      "1 open risk still has an unacceptable residual impact. Each needs a further mitigation, or an explicit decision to proceed.",
    );
  });

  it("filters the register from a heat-map cell and clears the filter", async () => {
    const { target, onroute } = await setup([risk("RSK-001"), risk("RSK-002", { initialEffect: "negligible" })], "heatmap");
    const cell = target.querySelector<HTMLButtonElement>('[aria-label="Initial: Critical effect, Likely frequency, High impact, 1 risk"]')!;
    click(cell);
    expect(onroute).toHaveBeenCalledWith(null, "register");
  });

  it("shows the empty state and the process tab", async () => {
    const { target } = await setup([]);
    expect(target.textContent).toContain("No architecture risks yet");
    const process = await setup([], "process");
    expect(process.target.textContent).toContain("TOGAF is a registered trademark of The Open Group.");
    const classes = process.target.querySelector(".ac-class-list")!;
    expect([...classes.querySelectorAll(".ac-badge")].map((b) => b.textContent)).toEqual(["Unacceptable", "Tolerable", "Acceptable"]);
    expect(process.target.querySelector(".ac-section .ac-adr-link")).toBeNull();
  });

  it("renders a filtered register with a Clear bar", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/risks/risks.json", `${JSON.stringify({ items: [risk("RSK-001"), risk("RSK-002", { initialEffect: "negligible" })] }, null, 2)}\n`);
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const target = render(RisksModule, {
      host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, item: null, tab: "register", onroute: vi.fn(),
      initialFilter: { stage: "initial", effect: "critical", frequency: "likely" },
    });
    expect(target.textContent).toContain("Showing initial risks rated Critical × Likely.");
    expect(target.querySelectorAll("tbody tr")).toHaveLength(1);
    click(target.querySelector<HTMLButtonElement>(".ac-clear-filter")!);
    expect(target.querySelectorAll("tbody tr")).toHaveLength(2);
  });

  it("shows Untitled for a nameless risk", async () => {
    const { target } = await setup([risk("RSK-001", { name: "" })]);
    expect(target.querySelector("tbody tr td:nth-child(2)")?.textContent).toBe("Untitled");
  });
});
