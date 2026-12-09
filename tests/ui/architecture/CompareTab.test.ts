// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { STYLES } from "../../../src/domain/catalog";
import { newQualityItem } from "../../../src/domain/quality";
import { scoreStyle } from "../../../src/domain/scoring";
import CompareTab from "../../../src/ui/architecture/CompareTab.svelte";
import { render } from "../../support/svelte";

const doc = { primaryStyleId: "layered", integrationPattern: "", blocks: [] };
const drivers = (ids: string[]) => ids.map((id) => ({ ...newQualityItem(id, id), driving: true }));
const FIVE = ["performance", "security", "scalability", "cost", "simplicity"];
const heads = (target: HTMLElement) => [...target.querySelectorAll("thead th")].map((th) => th.textContent);
const rowsOf = (target: HTMLElement) => [...target.querySelectorAll("tbody tr")];
const isDriverCol = (cells: Element[]) => cells.map((cell) => cell.classList.contains("ac-driver-col"));

describe("The style comparison", () => {
  describe("when no characteristic is a driver", () => {
    const shown = () => render(CompareTab, { doc, items: [newQualityItem("performance", "q1")] });

    it("asks for drivers", () => {
      expect(shown().querySelector(".ac-callout-orange")?.textContent).toBe("Mark driving or high-priority characteristics to score styles against this project.");
    });

    it("shows a dash for every fit", () => {
      expect(rowsOf(shown()).map((r) => r.children[3].textContent).every((f) => f === "—")).toBe(true);
    });

    it("has the style, topology, cost and fit columns", () => {
      expect(heads(shown())).toEqual(["Style", "Topology", "Cost", "Fit"]);
    });
  });

  describe("when five characteristics are drivers", () => {
    const shown = () => render(CompareTab, { doc, items: drivers(FIVE) });
    const scores = () => STYLES.map((s) => scoreStyle(s, drivers(FIVE), "") ?? 0).sort((a, b) => b - a);

    it("has no callout asking for drivers", () => {
      expect(shown().querySelector(".ac-callout-orange")).toBeNull();
    });

    it("says how many drivers the fit uses and how many are shown", () => {
      expect(shown().querySelector(".ac-compare-note")?.textContent).toBe("Fit uses all 5 drivers; the first 4 are shown.");
    });

    it("shows up to four driver columns", () => {
      expect(heads(shown())).toEqual(["Style", "Topology", "Cost", "Fit", "Performance", "Security", "Scalability", "Cost"]);
    });

    it("marks the driver columns in the header", () => {
      expect(isDriverCol([...shown().querySelectorAll("thead th")])).toEqual([false, false, false, false, true, true, true, true]);
    });

    it("has a row for every style", () => {
      expect(rowsOf(shown())).toHaveLength(STYLES.length);
    });

    it("scores the styles and sorts them descending", () => {
      expect(rowsOf(shown()).map((r) => r.children[3].textContent)).toEqual(scores().map((s) => (s === 0 ? "—" : s.toFixed(1))));
    });

    it("tones each fit by its score", () => {
      const wrong = rowsOf(shown()).filter((row) => {
        const fit = row.children[3];
        if (fit.textContent === "—") return fit.className.includes("ac-fit");
        const tone = ["red", "orange", "yellow", "green"][Math.min(3, Math.floor(Number(fit.textContent)) - 1)];
        return !fit.classList.contains(`ac-fit-${tone}`);
      });
      expect(wrong).toEqual([]);
    });

    it("marks the cost column in every row", () => {
      expect(rowsOf(shown()).filter((row) => !row.children[2].classList.contains("ac-cost"))).toEqual([]);
    });

    it("marks the driver columns in every row", () => {
      expect(rowsOf(shown()).filter((row) => isDriverCol([...row.children]).join() !== "false,false,false,false,true,true,true,true")).toEqual([]);
    });

    it("marks the primary style", () => {
      expect(shown().textContent).toContain("Layered / N-tier · primary");
    });

    it("explains the fit", () => {
      expect(shown().textContent).toContain("Fit is a weighted average of the style profile against your driving and high-priority characteristics. 5 is a strong fit.");
    });
  });

  describe("when two drivers share an id", () => {
    const shown = () => render(CompareTab, { doc, items: [{ ...newQualityItem("performance", "dup"), driving: true }, { ...newQualityItem("security", "dup"), driving: true }] });

    it("shows both as columns", () => {
      expect(heads(shown())).toEqual(["Style", "Topology", "Cost", "Fit", "Performance", "Security"]);
    });

    it("has a row for every style", () => {
      expect(rowsOf(shown())).toHaveLength(STYLES.length);
    });

    it("gives every row a cell for each column", () => {
      expect(rowsOf(shown()).every((r) => r.children.length === 6)).toBe(true);
    });
  });
});
