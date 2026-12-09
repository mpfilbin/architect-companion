// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { ORDERED_STYLES } from "../../../src/domain/architecture";
import StyleList from "../../../src/ui/architecture/StyleList.svelte";
import { click, render } from "../../support/svelte";

function shown() {
  const onselect = vi.fn();
  const target = render(StyleList, { selectedId: "layered", primaryStyleId: "microservices", onselect });
  const rows = [...target.querySelectorAll<HTMLButtonElement>(".ac-style-row")];
  return { target, onselect, rows, micro: rows.find((r) => r.textContent?.includes("Microservices"))! };
}

describe("The style list", () => {
  it("groups styles by topology", () => {
    expect([...shown().target.querySelectorAll("h4")].map((h) => h.textContent)).toEqual(["Monolithic", "Distributed"]);
  });

  it("has a row for every style", () => {
    expect(shown().rows).toHaveLength(ORDERED_STYLES.length);
  });

  it("marks the selected style active", () => {
    expect(shown().rows[0].classList.contains("is-active")).toBe(true);
  });

  it("badges the primary style", () => {
    expect(shown().micro.querySelector(".ac-badge")?.textContent).toBe("Primary");
  });

  it("badges only the primary style", () => {
    expect(shown().target.querySelectorAll(".ac-badge")).toHaveLength(1);
  });

  describe("when a style is clicked", () => {
    it("selects it", () => {
      const { micro, onselect } = shown();
      click(micro);
      expect(onselect).toHaveBeenCalledWith("microservices");
    });
  });
});
