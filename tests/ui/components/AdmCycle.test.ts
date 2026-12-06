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

describe("AdmCycle", () => {
  it("is only a picture without a handler: one image, nothing to press or focus", () => {
    const target = render(AdmCycle, {});
    expect(target.querySelector("svg")!.getAttribute("role")).toBe("img");
    expect(phases(target)).toHaveLength(0);
    expect(target.querySelector("[tabindex]")).toBeNull();
    expect(target.querySelector(".is-clickable")).toBeNull();
    expect(target.querySelectorAll(".ac-adm-node")).toHaveLength(8);
  });

  it("makes all ten phases buttons when given a handler, each named and focusable, inside a group rather than an image", () => {
    const target = render(AdmCycle, { onselect: vi.fn() });
    expect(target.querySelector("svg")!.getAttribute("role")).toBe("group");
    expect(phases(target).map((el) => el.getAttribute("aria-label"))).toHaveLength(10);
    expect(new Set(phases(target).map((el) => el.getAttribute("aria-label")))).toEqual(new Set(ADM_PHASES.map((phase) => `${phase.label}: show details`)));
    for (const el of phases(target)) expect(el.getAttribute("tabindex"), el.getAttribute("aria-label")!).toBe("0");
  });

  it("keeps the classes the diagram's styling and the Risks tab's checks rely on", () => {
    const target = render(AdmCycle, { onselect: vi.fn() });
    expect(target.querySelectorAll("g.ac-adm-node.is-clickable")).toHaveLength(8);
    expect(target.querySelector("g.ac-adm-preliminary.ac-topology-box.is-clickable")).not.toBeNull();
    expect(target.querySelector("g.ac-adm-centre.is-accent.is-clickable")).not.toBeNull();
  });

  it("reports the phase's id on a click, for Preliminary, each letter and the centre", () => {
    const onselect = vi.fn();
    const target = render(AdmCycle, { onselect });
    for (const el of phases(target)) click(el);
    expect(new Set(onselect.mock.calls.map((call) => call[0]))).toEqual(new Set(ADM_PHASES.map((phase) => phase.id)));
    expect(onselect).toHaveBeenCalledTimes(10);
  });

  it("responds to Enter and Space, without scrolling the page for Space, and ignores other keys", () => {
    const onselect = vi.fn();
    const target = render(AdmCycle, { onselect });
    const a = phases(target).find((el) => el.getAttribute("aria-label")!.startsWith("A"))!;
    expect(key(a, "Enter").defaultPrevented).toBe(true);
    expect(key(a, " ").defaultPrevented).toBe(true);
    expect(key(a, "a").defaultPrevented).toBe(false);
    key(a, "Tab");
    expect(onselect.mock.calls).toEqual([["A"], ["A"]]);
  });

  it("marks the chosen phase, and only it", () => {
    const target = render(AdmCycle, { onselect: vi.fn(), selected: "C" });
    const pressed = phases(target).filter((el) => el.getAttribute("aria-pressed") === "true");
    expect(pressed.map((el) => el.getAttribute("aria-label"))).toEqual(["C · Information: show details"]);
    expect(target.querySelectorAll(".is-selected")).toHaveLength(1);
    expect(pressed[0].classList.contains("is-selected")).toBe(true);
  });
});
