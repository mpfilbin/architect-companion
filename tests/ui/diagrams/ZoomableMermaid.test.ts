// @vitest-environment jsdom
import { flushSync } from "svelte";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import ZoomableMermaid from "../../../src/ui/diagrams/ZoomableMermaid.svelte";
import { render } from "../../support/svelte";

const define = (el: Element, values: Record<string, unknown>) => {
  for (const [key, value] of Object.entries(values)) Object.defineProperty(el, key, { value, writable: true, configurable: true });
};

/** A 1000 by 500 diagram, drawn the way Obsidian does, in a 500 by 400 view (so it fits at 500 by 250). */
function setup(options: { obsidianZoom?: boolean } = {}) {
  let resized: () => void = () => {};
  vi.stubGlobal("ResizeObserver", class { constructor(callback: () => void) { resized = callback; } observe() {} disconnect() {} });
  onTestFinished(() => void vi.unstubAllGlobals());
  const target = render(ZoomableMermaid, {});
  const view = target.querySelector<HTMLElement>(".ac-mermaid")!;
  define(view, { clientWidth: 500, clientHeight: 400, offsetWidth: 500, offsetHeight: 400 });
  const drawn = document.createElement("div");
  drawn.className = "mermaid";
  drawn.innerHTML = `<svg viewBox="0 0 1000 500"></svg>${options.obsidianZoom ? '<div class="pele pele-zoom"></div>' : ""}`;
  const svg = drawn.querySelector("svg")!;
  define(svg, { viewBox: { baseVal: { width: 1000, height: 500 } } });
  view.append(drawn);
  const button = (name: string) => target.querySelector<HTMLButtonElement>(`.ac-zoom-${name}`)!;
  const send = (event: Event) => { view.dispatchEvent(event); flushSync(); return event; };
  const key = (name: string) => send(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));
  const mouse = (type: string, clientX = 0, clientY = 0) => send(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true, cancelable: true }));
  const wheel = (init: WheelEventInit) => send(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }));
  const resize = () => { resized(); flushSync(); };
  const transform = () => svg.style.getPropertyValue("transform");
  return { target, view, svg, button, key, mouse, wheel, resize, transform };
}

describe("Zooming a Mermaid diagram", () => {
  describe("when it is drawn", () => {
    it("fills the view, uncropped, from its own shape", async () => {
      const { svg } = setup();
      await vi.waitFor(() => expect([svg.style.width, svg.style.height]).toEqual(["500px", "250px"]));
    });

    it("is not zoomed", () => {
      const { view, transform } = setup();
      expect([view.classList.contains("is-zoomed"), transform()]).toEqual([false, ""]);
    });

    it("cannot zoom out or reset", () => {
      const { button } = setup();
      expect([button("out").disabled, button("reset").disabled]).toEqual([true, true]);
    });

    it("is a tab stop and a labelled group", () => {
      const { view } = setup();
      expect([view.getAttribute("tabindex"), view.getAttribute("role")]).toEqual(["0", "group"]);
    });
  });

  describe("when zoomed in with the button", () => {
    it("scales the drawing about the middle of the view, without moving its size", async () => {
      const { button, svg, transform } = setup();
      await vi.waitFor(() => expect(svg.style.width).toBe("500px"));
      button("in").click();
      flushSync();
      expect(transform()).toBe("translate(-125px, 12.5px) scale(1.5)");
      expect(svg.style.width).toBe("500px");
    });

    it("lets it zoom out and reset", () => {
      const { button } = setup();
      button("in").click();
      flushSync();
      expect([button("out").disabled, button("reset").disabled]).toEqual([false, false]);
    });

    it("stops at three times the fitted size", () => {
      const { button, transform } = setup();
      for (let i = 0; i < 8; i++) { button("in").click(); flushSync(); }
      expect(transform()).toContain("scale(3)");
      expect(button("in").disabled).toBe(true);
    });

    it("positions the drawing from its corner, so the transform places it", () => {
      const { button, svg } = setup();
      button("in").click();
      flushSync();
      expect(svg.style.position).toBe("absolute");
    });
  });

  describe("when going back", () => {
    it("zooms back out to fitted", () => {
      const { button, transform } = setup();
      button("in").click();
      flushSync();
      button("out").click();
      flushSync();
      expect(transform()).toBe("");
    });

    it("resets with the button", () => {
      const { button, svg, transform } = setup();
      button("in").click();
      flushSync();
      button("reset").click();
      flushSync();
      expect([transform(), svg.style.position]).toEqual(["", ""]);
    });

    it("resets with 0", () => {
      const { key, transform, button } = setup();
      button("in").click();
      flushSync();
      key("0");
      expect(transform()).toBe("");
    });

    it("resets when the pane is resized, since the sizes it was made for are gone", () => {
      const { button, view, resize, transform } = setup();
      button("in").click();
      flushSync();
      define(view, { offsetWidth: 600 });
      resize();
      expect(transform()).toBe("");
    });
  });

  describe("by keyboard", () => {
    it("zooms in with + and out with -", () => {
      const { key, transform } = setup();
      key("+");
      expect(transform()).toContain("scale(1.5)");
      key("-");
      expect(transform()).toBe("");
    });

    it("pans with the arrow keys once zoomed, and does nothing before", () => {
      const { key, button, transform } = setup();
      key("ArrowLeft");
      expect(transform()).toBe("");
      button("in").click();
      flushSync();
      key("ArrowLeft");
      expect(transform()).toBe("translate(-85px, 12.5px) scale(1.5)");
    });
  });

  describe("by mouse", () => {
    it("zooms in on a double click, and out on the next", () => {
      const { mouse, transform } = setup();
      mouse("dblclick", 100, 100);
      expect(transform()).toContain("scale(");
      mouse("dblclick", 100, 100);
      expect(transform()).toBe("");
    });

    it("pans with a plain wheel or a swipe once zoomed", () => {
      const { wheel, button, transform } = setup();
      button("in").click();
      flushSync();
      expect(wheel({ deltaX: 30, deltaY: -10 }).defaultPrevented).toBe(true);
      expect(transform()).toBe("translate(-155px, 22.5px) scale(1.5)");
    });

    it("zooms with a control-wheel, and leaves a plain wheel to scroll", () => {
      const { wheel, transform } = setup();
      expect(wheel({ deltaY: -10 }).defaultPrevented).toBe(false);
      expect(transform()).toBe("");
      expect(wheel({ deltaY: -10, ctrlKey: true }).defaultPrevented).toBe(true);
      expect(transform()).toContain("scale(");
    });
  });

  describe("when Obsidian draws its own controls", () => {
    it("leaves them in the drawing, for the styles to hide", () => {
      const { view } = setup({ obsidianZoom: true });
      expect(view.querySelector(".pele-zoom")).not.toBeNull();
    });
  });

  describe("when drawn again while zoomed", () => {
    it("keeps the zoom the diagram was drawn at", async () => {
      const { button, view } = setup();
      button("in").click();
      flushSync();
      const next = document.createElement("div");
      next.className = "mermaid";
      next.innerHTML = '<svg viewBox="0 0 1000 500"></svg>';
      const svg = next.querySelector("svg")!;
      define(svg, { viewBox: { baseVal: { width: 1000, height: 500 } } });
      view.replaceChildren(next);
      await vi.waitFor(() => expect(svg.style.transform).toBe("translate(-125px, 12.5px) scale(1.5)"));
    });
  });
});
