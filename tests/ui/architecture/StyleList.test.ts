// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { ORDERED_STYLES } from "../../../src/domain/architecture";
import StyleList from "../../../src/ui/architecture/StyleList.svelte";
import { click, render } from "../../support/svelte";

describe("StyleList", () => {
  it("groups styles by topology, badges the primary, and selects on click", () => {
    const onselect = vi.fn();
    const target = render(StyleList, { selectedId: "layered", primaryStyleId: "microservices", onselect });
    expect([...target.querySelectorAll("h4")].map((h) => h.textContent)).toEqual(["Monolithic", "Distributed"]);
    const rows = [...target.querySelectorAll<HTMLButtonElement>(".ac-style-row")];
    expect(rows).toHaveLength(ORDERED_STYLES.length);
    expect(rows[0].classList.contains("is-active")).toBe(true);
    const micro = rows.find((r) => r.textContent?.includes("Microservices"))!;
    expect(micro.querySelector(".ac-badge")?.textContent).toBe("Primary");
    expect(target.querySelectorAll(".ac-badge")).toHaveLength(1);
    click(micro);
    expect(onselect).toHaveBeenCalledWith("microservices");
  });
});
