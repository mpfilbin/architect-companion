// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { EFFECTS, FREQUENCIES, IMPACTS, impactMeta, impactOf } from "../../../src/domain/risks";
import type { ArchitectureRisk, RiskEffect, RiskFrequency } from "../../../src/domain/types";
import HeatMap from "../../../src/ui/risks/HeatMap.svelte";
import { click, render } from "../../support/svelte";

const risk = (id: string, initialEffect: RiskEffect, initialFrequency: RiskFrequency): ArchitectureRisk => ({
  id, name: `Risk ${id}`, description: "", category: "technical", admPhase: "G", initialEffect, initialFrequency,
  mitigation: "", residualEffect: "negligible", residualFrequency: "unlikely", owner: "", status: "identified",
  adrIds: [], notes: "",
});

function setup() {
  const onpick = vi.fn();
  const items = [risk("RSK-001", "critical", "likely"), risk("RSK-002", "critical", "likely"), risk("RSK-003", "negligible", "unlikely")];
  const target = render(HeatMap, { title: "Initial", stage: "initial", items, onpick });
  const cell = (effect: string, frequency: string) =>
    target.querySelector<HTMLButtonElement>(`.ac-heat-cell[data-effect="${effect}"][data-frequency="${frequency}"]`)!;
  return { target, onpick, cell };
}

describe("The risk heat map", () => {
  describe("when it is drawn", () => {
    it("has a cell for every effect and frequency", () => {
      expect(setup().target.querySelectorAll(".ac-heat-cell")).toHaveLength(EFFECTS.length * FREQUENCIES.length);
    });

    it("tints every cell by its impact zone", () => {
      const { cell } = setup();
      const untinted = EFFECTS.flatMap((e) => FREQUENCIES.map((f) => [e.id, f.id] as const))
        .filter(([e, f]) => !cell(e, f).classList.contains(`ac-heat-${impactMeta(impactOf(e, f)).color}`));
      expect(untinted).toEqual([]);
    });

    it("titles the frequency axis", () => {
      expect(setup().target.querySelector(".ac-heatmap-axis-x")?.textContent).toBe("Frequency");
    });

    it("titles the effect axis", () => {
      expect(setup().target.querySelector(".ac-heatmap-axis-y")?.textContent).toBe("Effect");
    });

    it("adds a legend of impact levels", () => {
      expect([...setup().target.querySelectorAll(".ac-heatmap-legend li")].map((li) => li.textContent?.trim())).toEqual(IMPACTS.map((impact) => impact.label));
    });

    it("colours each legend swatch by its level", () => {
      const swatches = [...setup().target.querySelectorAll(".ac-heatmap-legend li .ac-heat-swatch")];
      expect(swatches.map((s, i) => s.classList.contains(`ac-heat-${IMPACTS[i].color}`))).toEqual(IMPACTS.map(() => true));
    });

    it("marks only the cells with risks", () => {
      expect(setup().target.querySelectorAll(".ac-heat-cell.has-risks")).toHaveLength(2);
    });
  });

  describe("a cell with risks", () => {
    it("shows the count", () => {
      expect(setup().cell("critical", "likely").textContent?.trim()).toBe("2");
    });

    it("is enabled", () => {
      expect(setup().cell("critical", "likely").disabled).toBe(false);
    });

    it("describes itself with effect, frequency, impact and count", () => {
      const impact = impactMeta(impactOf("critical", "likely")).label;
      expect(setup().cell("critical", "likely").getAttribute("aria-label")).toBe(`Initial: Critical effect, Likely frequency, ${impact} impact, 2 risks`);
    });

    it("repeats that description as its title", () => {
      const busy = setup().cell("critical", "likely");
      expect(busy.title).toBe(busy.getAttribute("aria-label"));
    });

    it("uses the singular for one risk", () => {
      expect(setup().cell("negligible", "unlikely").getAttribute("aria-label")).toMatch(/, 1 risk$/);
    });

    it("can be picked", () => {
      const { cell, onpick } = setup();
      click(cell("critical", "likely"));
      expect(onpick).toHaveBeenCalledWith("critical", "likely");
    });
  });

  describe("a cell without risks", () => {
    it("shows no count", () => {
      expect(setup().cell("catastrophic", "frequent").textContent?.trim()).toBe("");
    });

    it("is disabled", () => {
      expect(setup().cell("catastrophic", "frequent").disabled).toBe(true);
    });

    it("counts zero risks", () => {
      expect(setup().cell("catastrophic", "frequent").getAttribute("aria-label")).toMatch(/, 0 risks$/);
    });

    it("cannot be picked", () => {
      const { cell, onpick } = setup();
      click(cell("catastrophic", "frequent"));
      expect(onpick).not.toHaveBeenCalled();
    });
  });
});
