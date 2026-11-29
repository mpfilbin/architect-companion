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

describe("HeatMap", () => {
  it("tints every cell by its impact zone", () => {
    const { target, cell } = setup();
    expect(target.querySelectorAll(".ac-heat-cell")).toHaveLength(EFFECTS.length * FREQUENCIES.length);
    for (const effect of EFFECTS) {
      for (const frequency of FREQUENCIES) {
        const color = impactMeta(impactOf(effect.id, frequency.id)).color;
        expect(cell(effect.id, frequency.id).classList.contains(`ac-heat-${color}`), `${effect.id}/${frequency.id}`).toBe(true);
      }
    }
  });

  it("shows counts only where there are risks, and only those cells can be picked", () => {
    const { target, onpick, cell } = setup();
    const busy = cell("critical", "likely");
    expect(busy.textContent?.trim()).toBe("2");
    expect(busy.classList.contains("has-risks")).toBe(true);
    expect(busy.disabled).toBe(false);
    const impact = impactMeta(impactOf("critical", "likely")).label;
    expect(busy.getAttribute("aria-label")).toBe(`Initial: Critical effect, Likely frequency, ${impact} impact, 2 risks`);
    expect(busy.title).toBe(busy.getAttribute("aria-label"));
    click(busy);
    expect(onpick).toHaveBeenCalledWith("critical", "likely");

    expect(cell("negligible", "unlikely").getAttribute("aria-label")).toMatch(/, 1 risk$/);

    const empty = cell("catastrophic", "frequent");
    expect(empty.textContent?.trim()).toBe("");
    expect(empty.classList.contains("has-risks")).toBe(false);
    expect(empty.disabled).toBe(true);
    expect(empty.getAttribute("aria-label")).toMatch(/, 0 risks$/);
    onpick.mockClear();
    click(empty);
    expect(onpick).not.toHaveBeenCalled();
    expect([...target.querySelectorAll(".ac-heat-cell.has-risks")]).toHaveLength(2);
  });

  it("titles both axes and adds a legend of impact levels", () => {
    const { target } = setup();
    expect(target.querySelector(".ac-heatmap-axis-x")?.textContent).toBe("Frequency");
    expect(target.querySelector(".ac-heatmap-axis-y")?.textContent).toBe("Effect");
    const legend = [...target.querySelectorAll(".ac-heatmap-legend li")];
    expect(legend.map((li) => li.textContent?.trim())).toEqual(IMPACTS.map((impact) => impact.label));
    expect(legend.map((li) => li.querySelector(".ac-heat-swatch")?.classList.contains(`ac-heat-${IMPACTS[legend.indexOf(li)].color}`))).toEqual(
      IMPACTS.map(() => true),
    );
  });
});
