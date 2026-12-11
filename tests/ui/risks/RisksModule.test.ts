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
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  return { target: render(RisksModule, { host, project, item: null, tab, onroute }), onroute };
}

describe("The Risks module", () => {
  describe("when the register has a risk", () => {
    it("counts the open risks", async () => {
      expect((await setup([risk("RSK-001")])).target.textContent).toContain("1 open");
    });

    it("shows the app's columns", async () => {
      const { target } = await setup([risk("RSK-001")]);
      expect([...target.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["ID", "Risk", "Phase", "Initial", "Residual", "Class", "Status"]);
    });

    it("opens the risk when its row is clicked", async () => {
      const { target, onroute } = await setup([risk("RSK-001")]);
      click(target.querySelector<HTMLTableRowElement>("tbody tr")!);
      expect(onroute).toHaveBeenCalledWith("RSK-001", "register");
    });

    it("has a button in the row to open it from the keyboard", async () => {
      expect((await setup([risk("RSK-001")])).target.querySelector("tbody tr button.ac-link")?.textContent).toBe("Risk RSK-001");
    });

    it("opens it once when that button is clicked", async () => {
      const { target, onroute } = await setup([risk("RSK-001")]);
      click(target.querySelector<HTMLButtonElement>("tbody tr button.ac-link")!);
      expect(onroute.mock.calls).toEqual([["RSK-001", "register"]]);
    });
  });

  describe("when a risk has no name", () => {
    it("shows Untitled", async () => {
      const { target } = await setup([risk("RSK-001", { name: "" })]);
      expect(target.querySelector("tbody tr td:nth-child(2)")?.textContent).toBe("Untitled");
    });
  });

  describe("when residual risk is unacceptable", () => {
    const shown = async () => (await setup([risk("RSK-001", { residualEffect: "catastrophic", residualFrequency: "frequent" })])).target;

    it("counts it", async () => {
      expect((await shown()).textContent).toContain("1 unacceptable");
    });

    it("warns that it needs further mitigation or an explicit decision", async () => {
      expect((await shown()).querySelector(".ac-callout-red")?.textContent).toContain(
        "1 open risk still has an unacceptable residual impact. Each needs a further mitigation, or an explicit decision to proceed.",
      );
    });
  });

  describe("when a heat-map cell is clicked", () => {
    it("filters the register", async () => {
      const { target, onroute } = await setup([risk("RSK-001"), risk("RSK-002", { initialEffect: "negligible" })], "heatmap");
      click(target.querySelector<HTMLButtonElement>('[aria-label="Initial: Critical effect, Likely frequency, High impact, 1 risk"]')!);
      expect(onroute).toHaveBeenCalledWith(null, "register");
    });
  });

  describe("when there are no risks", () => {
    it("says so", async () => {
      expect((await setup([])).target.textContent).toContain("No architecture risks yet");
    });
  });

  describe("on the process tab", () => {
    const shown = async () => (await setup([], "process")).target;

    it("carries the TOGAF trademark notice", async () => {
      expect((await shown()).textContent).toContain("TOGAF is a registered trademark of The Open Group.");
    });

    it("lists the three risk classes", async () => {
      expect([...(await shown()).querySelectorAll(".ac-class-list .ac-badge")].map((b) => b.textContent)).toEqual(["Unacceptable", "Tolerable", "Acceptable"]);
    });

    it("links no decisions", async () => {
      expect((await shown()).querySelector(".ac-section .ac-adr-link")).toBeNull();
    });
  });
});
