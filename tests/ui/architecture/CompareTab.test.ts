// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { STYLES } from "../../../src/domain/catalog";
import { newQualityItem } from "../../../src/domain/quality";
import { scoreStyle } from "../../../src/domain/scoring";
import CompareTab from "../../../src/ui/architecture/CompareTab.svelte";
import { render } from "../../support/svelte";

const doc = { primaryStyleId: "layered", integrationPattern: "", blocks: [] };

describe("CompareTab", () => {
  it("asks for drivers when there are none and shows — for every fit", () => {
    const target = render(CompareTab, { doc, items: [newQualityItem("performance", "q1")] });
    expect(target.querySelector(".ac-callout-orange")?.textContent).toBe(
      "Mark driving or high-priority characteristics to score styles against this project.",
    );
    const fits = [...target.querySelectorAll("tbody tr")].map((r) => r.children[3].textContent);
    expect(fits.every((f) => f === "—")).toBe(true);
    expect([...target.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Style", "Topology", "Cost", "Fit"]);
  });

  it("scores, sorts descending, marks the primary and shows up to four driver columns", () => {
    const items = ["performance", "security", "scalability", "cost", "simplicity"].map((id) => ({
      ...newQualityItem(id, id), driving: true,
    }));
    const target = render(CompareTab, { doc, items });
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
    expect(target.querySelector(".ac-compare-note")?.textContent).toBe("Fit uses all 5 drivers; the first 4 are shown.");
    const heads = [...target.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual(["Style", "Topology", "Cost", "Fit", "Performance", "Security", "Scalability", "Cost"]);
    const centred = (cells: Element[]) => cells.map((cell) => cell.classList.contains("ac-driver-col"));
    expect(centred([...target.querySelectorAll("thead th")])).toEqual([false, false, false, false, true, true, true, true]);
    const rows = [...target.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(STYLES.length);
    const scores = STYLES.map((s) => scoreStyle(s, items, "") ?? 0).sort((a, b) => b - a);
    expect(rows.map((r) => r.children[3].textContent)).toEqual(scores.map((s) => (s === 0 ? "—" : s.toFixed(1))));
    for (const row of rows) {
      const fit = row.children[3];
      const tone = fit.textContent === "—" ? null : ["red", "orange", "yellow", "green"][Math.min(3, Math.floor(Number(fit.textContent)) - 1)];
      expect(fit.className.includes("ac-fit"), fit.textContent!).toBe(tone !== null);
      if (tone) expect(fit.classList.contains(`ac-fit-${tone}`), `${fit.textContent} → ${tone}`).toBe(true);
      expect(row.children[2].classList.contains("ac-cost")).toBe(true);
      expect(centred([...row.children])).toEqual([false, false, false, false, true, true, true, true]);
    }
    expect(target.textContent).toContain("Layered / N-tier · primary");
    expect(target.textContent).toContain(
      "Fit is a weighted average of the style profile against your driving and high-priority characteristics. 5 is a strong fit.",
    );
  });

  it("tolerates two driver items that share an id", () => {
    const items = [
      { ...newQualityItem("performance", "dup"), driving: true },
      { ...newQualityItem("security", "dup"), driving: true },
    ];
    const target = render(CompareTab, { doc, items });
    const heads = [...target.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual(["Style", "Topology", "Cost", "Fit", "Performance", "Security"]);
    const rows = [...target.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(STYLES.length);
    expect(rows.every((r) => r.children.length === 6)).toBe(true);
  });
});
