// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import ChoiceField from "../../../src/ui/components/ChoiceField.svelte";
import Tabs from "../../../src/ui/components/Tabs.svelte";
import { click, render } from "../../support/svelte";

describe("Tabs", () => {
  it("marks the active tab and reports selection", () => {
    const onselect = vi.fn();
    const target = render(Tabs, { tabs: [{ id: "a", label: "A" }, { id: "b", label: "B" }], active: "a", onselect });
    const buttons = target.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(buttons[0].getAttribute("aria-selected")).toBe("true");
    click(buttons[1]);
    expect(onselect).toHaveBeenCalledWith("b");
  });

  it("renders a ChoiceField with the selected option's detail", () => {
    const target = render(ChoiceField, { label: "Category", name: "category", value: "b", options: [{ id: "a", label: "A" }, { id: "b", label: "B", detail: "Bee" }] });
    expect(target.querySelector("select")!.value).toBe("b");
    expect(target.textContent).toContain("Bee");
  });
});
