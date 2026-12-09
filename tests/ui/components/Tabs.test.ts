// @vitest-environment jsdom
import { createRawSnippet } from "svelte";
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

  it("makes only the selected tab a tab stop, and moves between tabs with the arrow keys, Home and End", () => {
    const onselect = vi.fn();
    const tabs = [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }];
    const target = render(Tabs, { tabs, active: "b", onselect });
    const buttons = [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(buttons.map((button) => button.tabIndex)).toEqual([-1, 0, -1]);
    const press = (key: string) => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      buttons[1].dispatchEvent(event);
      return event;
    };
    expect(press("ArrowRight").defaultPrevented).toBe(true);
    expect(onselect).toHaveBeenLastCalledWith("c");
    press("ArrowLeft");
    expect(onselect).toHaveBeenLastCalledWith("a");
    press("Home");
    expect(onselect).toHaveBeenLastCalledWith("a");
    press("End");
    expect(onselect).toHaveBeenLastCalledWith("c");
    onselect.mockClear();
    expect(press("x").defaultPrevented).toBe(false);
    expect(onselect).not.toHaveBeenCalled();
  });

  it("ties each tab to a panel holding the content, which is named by the selected tab", () => {
    const children = createRawSnippet(() => ({ render: () => "<p>Panel text</p>" }));
    const tabs = [{ id: "a", label: "A" }, { id: "b", label: "B" }];
    const target = render(Tabs, { tabs, active: "b", onselect: vi.fn(), children });
    const buttons = [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const panel = target.querySelector<HTMLElement>('[role="tabpanel"]')!;
    expect(panel.textContent).toContain("Panel text");
    expect(buttons.map((button) => button.getAttribute("aria-controls"))).toEqual([panel.id, panel.id]);
    expect(panel.getAttribute("aria-labelledby")).toBe(buttons[1].id);
    expect(buttons[1].textContent?.trim()).toBe("B");
    expect(new Set([buttons[0].id, buttons[1].id, panel.id]).size).toBe(3);
  });

  it("gives two tab groups on the page ids of their own", () => {
    const children = createRawSnippet(() => ({ render: () => "<p>x</p>" }));
    const tabs = [{ id: "a", label: "A" }];
    const first = render(Tabs, { tabs, active: "a", onselect: vi.fn(), children });
    const second = render(Tabs, { tabs, active: "a", onselect: vi.fn(), children });
    expect(first.querySelector("[role=tabpanel]")!.id).not.toBe(second.querySelector("[role=tabpanel]")!.id);
  });

  it("wraps from the last tab to the first, and back", () => {
    const onselect = vi.fn();
    const tabs = [{ id: "a", label: "A" }, { id: "b", label: "B" }];
    const last = render(Tabs, { tabs, active: "b", onselect });
    last.querySelectorAll<HTMLElement>('[role="tab"]')[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(onselect).toHaveBeenLastCalledWith("a");
    const first = render(Tabs, { tabs, active: "a", onselect });
    first.querySelectorAll<HTMLElement>('[role="tab"]')[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(onselect).toHaveBeenLastCalledWith("b");
  });

  it("renders a ChoiceField with the selected option's detail", () => {
    const target = render(ChoiceField, { label: "Category", name: "category", value: "b", options: [{ id: "a", label: "A" }, { id: "b", label: "B", detail: "Bee" }] });
    expect(target.querySelector("select")!.value).toBe("b");
    expect(target.textContent).toContain("Bee");
  });
});
