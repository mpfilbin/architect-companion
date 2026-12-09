// @vitest-environment jsdom
import { createRawSnippet } from "svelte";
import { describe, expect, it, vi } from "vitest";
import ChoiceField from "../../../src/ui/components/ChoiceField.svelte";
import Tabs from "../../../src/ui/components/Tabs.svelte";
import { click, render } from "../../support/svelte";

const ABC = [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }];
const tabButtons = (target: HTMLElement) => [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const keydown = (el: Element, key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
  return event;
};
const panelText = createRawSnippet(() => ({ render: () => "<p>Panel text</p>" }));

describe("Tabs", () => {
  describe("when a tab is active", () => {
    const shown = () => {
      const onselect = vi.fn();
      return { onselect, buttons: tabButtons(render(Tabs, { tabs: ABC.slice(0, 2), active: "a", onselect })) };
    };

    it("marks it selected", () => {
      expect(shown().buttons[0].getAttribute("aria-selected")).toBe("true");
    });

    it("leaves the others unselected", () => {
      expect(shown().buttons[1].getAttribute("aria-selected")).toBe("false");
    });

    it("reports a tab when it is clicked", () => {
      const { onselect, buttons } = shown();
      click(buttons[1]);
      expect(onselect).toHaveBeenCalledWith("b");
    });
  });

  describe("when the middle tab is active", () => {
    const shown = () => {
      const onselect = vi.fn();
      const buttons = tabButtons(render(Tabs, { tabs: ABC, active: "b", onselect }));
      return { onselect, buttons, press: (key: string) => keydown(buttons[1], key) };
    };

    it("makes only it a tab stop", () => {
      expect(shown().buttons.map((button) => button.tabIndex)).toEqual([-1, 0, -1]);
    });

    it.each([["ArrowRight", "c"], ["ArrowLeft", "a"], ["Home", "a"], ["End", "c"]])("selects %s's target, %s", (key, id) => {
      const { onselect, press } = shown();
      press(key);
      expect(onselect).toHaveBeenLastCalledWith(id);
    });

    it("keeps the page from scrolling on an arrow key", () => {
      expect(shown().press("ArrowRight").defaultPrevented).toBe(true);
    });

    it("leaves other keys alone", () => {
      expect(shown().press("x").defaultPrevented).toBe(false);
    });

    it("selects nothing for other keys", () => {
      const { onselect, press } = shown();
      press("x");
      expect(onselect).not.toHaveBeenCalled();
    });
  });

  describe("when moving past the ends", () => {
    const two = ABC.slice(0, 2);

    it("wraps from the last tab to the first", () => {
      const onselect = vi.fn();
      keydown(tabButtons(render(Tabs, { tabs: two, active: "b", onselect }))[1], "ArrowRight");
      expect(onselect).toHaveBeenLastCalledWith("a");
    });

    it("wraps from the first tab to the last", () => {
      const onselect = vi.fn();
      keydown(tabButtons(render(Tabs, { tabs: two, active: "a", onselect }))[0], "ArrowLeft");
      expect(onselect).toHaveBeenLastCalledWith("b");
    });
  });

  describe("when it holds content", () => {
    const shown = () => {
      const target = render(Tabs, { tabs: ABC.slice(0, 2), active: "b", onselect: vi.fn(), children: panelText });
      return { buttons: tabButtons(target), panel: target.querySelector<HTMLElement>('[role="tabpanel"]')! };
    };

    it("shows the content in a panel", () => {
      expect(shown().panel.textContent).toContain("Panel text");
    });

    it("ties each tab to the panel", () => {
      const { buttons, panel } = shown();
      expect(buttons.map((button) => button.getAttribute("aria-controls"))).toEqual([panel.id, panel.id]);
    });

    it("names the panel by the selected tab", () => {
      const { buttons, panel } = shown();
      expect(panel.getAttribute("aria-labelledby")).toBe(buttons[1].id);
    });

    it("labels the selected tab", () => {
      expect(shown().buttons[1].textContent?.trim()).toBe("B");
    });

    it("gives the tabs and the panel distinct ids", () => {
      const { buttons, panel } = shown();
      expect(new Set([buttons[0].id, buttons[1].id, panel.id]).size).toBe(3);
    });
  });

  describe("when there are two tab groups on the page", () => {
    it("gives their panels ids of their own", () => {
      const props = { tabs: ABC.slice(0, 1), active: "a", onselect: vi.fn(), children: panelText };
      const first = render(Tabs, props);
      const second = render(Tabs, props);
      expect(first.querySelector("[role=tabpanel]")!.id).not.toBe(second.querySelector("[role=tabpanel]")!.id);
    });
  });
});

describe("A choice field", () => {
  const shown = () => render(ChoiceField, { label: "Category", name: "category", value: "b", options: [{ id: "a", label: "A" }, { id: "b", label: "B", detail: "Bee" }] });

  it("selects the current option", () => {
    expect(shown().querySelector("select")!.value).toBe("b");
  });

  it("shows the selected option's detail", () => {
    expect(shown().textContent).toContain("Bee");
  });
});
