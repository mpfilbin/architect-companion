// @vitest-environment jsdom
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { ADM_PHASES } from "../../../src/domain/adm";
import AdmCycle from "../../../src/ui/components/AdmCycle.svelte";
import { click, render } from "../../support/svelte";

const phases = (target: HTMLElement) => [...target.querySelectorAll<SVGElement>("[role=button]")];
const key = (el: Element, name: string) => {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  el.dispatchEvent(event);
  flushSync();
  return event;
};
const labelOf = (el: Element) => el.getAttribute("aria-label")!;

describe("The ADM cycle diagram", () => {
  describe("when it has no handler", () => {
    const shown = () => render(AdmCycle, {});

    it("is one image", () => {
      expect(shown().querySelector("svg")!.getAttribute("role")).toBe("img");
    });

    it("has nothing to press", () => {
      expect(phases(shown())).toHaveLength(0);
    });

    it("has nothing to focus", () => {
      expect(shown().querySelector("[tabindex]")).toBeNull();
    });

    it("has nothing clickable", () => {
      expect(shown().querySelector(".is-clickable")).toBeNull();
    });

    it("draws eight phase nodes", () => {
      expect(shown().querySelectorAll(".ac-adm-node")).toHaveLength(8);
    });
  });

  describe("when it has a handler", () => {
    const shown = () => render(AdmCycle, { onselect: vi.fn() });

    it("is a group rather than an image", () => {
      expect(shown().querySelector("svg")!.getAttribute("role")).toBe("group");
    });

    it("makes all ten phases buttons", () => {
      expect(phases(shown())).toHaveLength(10);
    });

    it("names each phase", () => {
      expect(new Set(phases(shown()).map(labelOf))).toEqual(new Set(ADM_PHASES.map((phase) => `${phase.label}: show details`)));
    });

    it("makes each phase focusable", () => {
      expect(phases(shown()).filter((el) => el.getAttribute("tabindex") !== "0").map(labelOf)).toEqual([]);
    });

    it("keeps the classes the diagram's styling relies on", () => {
      expect(shown().querySelectorAll("g.ac-adm-node.is-clickable")).toHaveLength(8);
    });

    it("keeps the preliminary phase's classes", () => {
      expect(shown().querySelector("g.ac-adm-preliminary.ac-topology-box.is-clickable")).not.toBeNull();
    });

    it("keeps the centre's classes, which the Risks tab's checks rely on", () => {
      expect(shown().querySelector("g.ac-adm-centre.is-accent.is-clickable")).not.toBeNull();
    });
  });

  describe("when a phase is clicked", () => {
    const clicked = () => {
      const onselect = vi.fn();
      const target = render(AdmCycle, { onselect });
      for (const el of phases(target)) click(el);
      return onselect;
    };

    it("reports each phase's id: Preliminary, each letter and the centre", () => {
      expect(new Set(clicked().mock.calls.map((call) => call[0]))).toEqual(new Set(ADM_PHASES.map((phase) => phase.id)));
    });

    it("reports once per phase", () => {
      expect(clicked()).toHaveBeenCalledTimes(10);
    });
  });

  describe("when a key is pressed on a phase", () => {
    const pressed = () => {
      const onselect = vi.fn();
      const target = render(AdmCycle, { onselect });
      const a = phases(target).find((el) => labelOf(el).startsWith("A"))!;
      return { onselect, a };
    };

    it("selects it for Enter", () => {
      const { onselect, a } = pressed();
      key(a, "Enter");
      expect(onselect.mock.calls).toEqual([["A"]]);
    });

    it("selects it for Space", () => {
      const { onselect, a } = pressed();
      key(a, " ");
      expect(onselect.mock.calls).toEqual([["A"]]);
    });

    it("does not scroll the page for Enter", () => {
      expect(key(pressed().a, "Enter").defaultPrevented).toBe(true);
    });

    it("does not scroll the page for Space", () => {
      expect(key(pressed().a, " ").defaultPrevented).toBe(true);
    });

    it("ignores other keys", () => {
      const { onselect, a } = pressed();
      key(a, "a");
      key(a, "Tab");
      expect(onselect).not.toHaveBeenCalled();
    });

    it("leaves other keys' defaults alone", () => {
      expect(key(pressed().a, "a").defaultPrevented).toBe(false);
    });
  });

  describe("when a phase is chosen", () => {
    const shown = () => render(AdmCycle, { onselect: vi.fn(), selected: "C" });
    const pressed = () => phases(shown()).filter((el) => el.getAttribute("aria-pressed") === "true");

    it("marks it as pressed, and only it", () => {
      expect(pressed().map(labelOf)).toEqual(["C · Information: show details"]);
    });

    it("marks it as selected, and only it", () => {
      expect(shown().querySelectorAll(".is-selected")).toHaveLength(1);
    });

    it("gives the pressed phase the selected class", () => {
      expect(pressed()[0].classList.contains("is-selected")).toBe(true);
    });
  });
});
