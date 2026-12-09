// @vitest-environment jsdom
import { flushSync } from "svelte";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import ZoomableImage from "../../../src/ui/diagrams/ZoomableImage.svelte";
import { click, render } from "../../support/svelte";

const define = (el: Element, values: Record<string, number>) => {
  for (const [key, value] of Object.entries(values)) Object.defineProperty(el, key, { value, writable: true, configurable: true });
};

/** An image in a 500 by 400 view, with `natural` as its own size. */
function setup(natural = { width: 1000, height: 500 }) {
  let resized: () => void = () => {};
  vi.stubGlobal("ResizeObserver", class { constructor(callback: () => void) { resized = callback; } observe() {} disconnect() {} });
  onTestFinished(() => void vi.unstubAllGlobals());
  const target = render(ZoomableImage, { src: "data:image/svg+xml;base64,AA==", alt: "Rendered diagram" });
  const view = target.querySelector<HTMLElement>(".ac-zoom-view")!;
  const img = target.querySelector<HTMLImageElement>("img.ac-diagram-image")!;
  define(view, { clientWidth: 500, clientHeight: 400, offsetWidth: 500, offsetHeight: 400, scrollTop: 0, scrollLeft: 0 });
  define(img, { naturalWidth: natural.width, naturalHeight: natural.height });
  const button = (name: string) => target.querySelector<HTMLButtonElement>(`.ac-zoom-${name}`)!;
  const send = (event: Event) => { view.dispatchEvent(event); flushSync(); return event; };
  const mouse = (type: string, clientX = 0, clientY = 0) => send(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true, cancelable: true }));
  const wheel = (init: WheelEventInit) => send(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }));
  const key = (name: string, init: KeyboardEventInit = {}) => send(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
  const resize = () => { resized(); flushSync(); };
  // jsdom's CSS serializer drops a zero second argument: translate(-125px, 0px) reads back as translate(-125px).
  const style = () => [img.style.width, img.style.transform.replace(/^translate\(([^,)]+)\)$/, "translate($1, 0px)")];
  return { view, img, button, mouse, wheel, key, style, resize };
}

const FITTED = ["", ""];
const ONE_STEP_IN = ["750px", "translate(-125px, 12.5px)"];

describe("Zooming a diagram image", () => {
  describe("when it opens", () => {
    it("is fitted", () => {
      expect(setup().style()).toEqual(FITTED);
    });

    it("cannot zoom out", () => {
      expect(setup().button("out").disabled).toBe(true);
    });

    it("cannot reset", () => {
      expect(setup().button("reset").disabled).toBe(true);
    });

    it("fills the view by a class the styles act on", () => {
      expect(setup().view.classList.contains("is-zoomed")).toBe(false);
    });

    it("is a tab stop", () => {
      expect(setup().view.getAttribute("tabindex")).toBe("0");
    });

    it("is a labelled group, so screen readers keep their own navigation", () => {
      expect(setup().view.getAttribute("role")).toBe("group");
    });

    it("says which keys work", () => {
      expect(setup().view.getAttribute("aria-label")).toBe("Diagram preview: plus and minus zoom, 0 resets, arrow keys move");
    });
  });

  describe("when the zoom-in button is clicked", () => {
    it("zooms one step, about the middle", () => {
      const { button, style } = setup();
      click(button("in"));
      expect(style()).toEqual(ONE_STEP_IN);
    });

    it("marks the view as zoomed", () => {
      const { button, view } = setup();
      click(button("in"));
      expect(view.classList.contains("is-zoomed")).toBe(true);
    });

    describe("again and again", () => {
      const zoomedOut = () => {
        const world = setup();
        for (let i = 0; i < 10 && !world.button("in").disabled; i++) click(world.button("in"));
        return world;
      };

      it("stops at 1500px", () => {
        expect(zoomedOut().style()[0]).toBe("1500px");
      });

      it("disables zooming in", () => {
        expect(zoomedOut().button("in").disabled).toBe(true);
      });
    });
  });

  describe("when reset is clicked while zoomed", () => {
    it("returns to fitted", () => {
      const { button, style } = setup();
      click(button("in"));
      click(button("reset"));
      expect(style()).toEqual(FITTED);
    });
  });

  describe("when double-clicked", () => {
    it("zooms to the natural size", () => {
      const { mouse, style } = setup();
      mouse("dblclick");
      expect(style()).toEqual(["1000px", "translate(0px, 0px)"]);
    });

    it("returns to fitted when double-clicked again", () => {
      const { mouse, style } = setup();
      mouse("dblclick");
      mouse("dblclick");
      expect(style()).toEqual(FITTED);
    });
  });

  describe("when scrolling", () => {
    it("leaves a plain scroll to the page", () => {
      expect(setup().wheel({ deltaY: -100 }).defaultPrevented).toBe(false);
    });

    it("does not zoom on a plain scroll", () => {
      const { wheel, style } = setup();
      wheel({ deltaY: -100 });
      expect(style()).toEqual(FITTED);
    });

    it("keeps the page from scrolling on Ctrl scroll", () => {
      expect(setup().wheel({ deltaY: -100, ctrlKey: true }).defaultPrevented).toBe(true);
    });

    it("zooms in on Ctrl scroll up", () => {
      const { wheel, style } = setup();
      wheel({ deltaY: -100, ctrlKey: true });
      expect(parseFloat(style()[0])).toBeGreaterThan(500);
    });

    it("zooms out on Command scroll down", () => {
      const { wheel, style } = setup();
      wheel({ deltaY: -100, ctrlKey: true });
      wheel({ deltaY: 100, metaKey: true });
      expect(style()).toEqual(FITTED);
    });
  });

  describe("when dragging", () => {
    describe("while fitted", () => {
      it("does not move the image", () => {
        const { mouse, style } = setup();
        mouse("pointerdown", 100, 100);
        mouse("pointermove", 60, 80);
        expect(style()).toEqual(FITTED);
      });
    });

    describe("while zoomed", () => {
      const grabbed = () => {
        const world = setup();
        world.mouse("dblclick");
        world.mouse("pointerdown", 100, 100);
        return world;
      };

      it("moves the image with the pointer", () => {
        const { mouse, style } = grabbed();
        mouse("pointermove", 60, 80);
        expect(style()[1]).toBe("translate(-40px, -20px)");
      });

      it("keeps it from being dragged out of view", () => {
        const { mouse, style } = grabbed();
        mouse("pointermove", -9999, -9999);
        expect(style()[1]).toBe("translate(-500px, -100px)");
      });

      it("stops following the pointer once released", () => {
        const { mouse, style } = grabbed();
        mouse("pointermove", -9999, -9999);
        mouse("pointerup");
        mouse("pointermove", 500, 500);
        expect(style()[1]).toBe("translate(-500px, -100px)");
      });
    });
  });

  describe("when keys are pressed", () => {
    it("leaves arrow keys to scrolling while fitted", () => {
      expect(setup().key("ArrowDown").defaultPrevented).toBe(false);
    });

    it("leaves Command shortcuts alone", () => {
      expect(setup().key("+", { metaKey: true }).defaultPrevented).toBe(false);
    });

    it("does not zoom for a Command shortcut", () => {
      const { key, style } = setup();
      key("+", { metaKey: true });
      expect(style()).toEqual(FITTED);
    });

    it("zooms in on +", () => {
      const { key, style } = setup();
      key("+");
      expect(style()).toEqual(ONE_STEP_IN);
    });

    it("moves the image with the arrow keys while zoomed", () => {
      const { key, style } = setup();
      key("+");
      key("ArrowRight");
      expect(style()[1]).toBe("translate(-165px, 12.5px)");
    });

    it("resets on 0", () => {
      const { key, style } = setup();
      key("+");
      key("0");
      expect(style()).toEqual(FITTED);
    });

    it("zooms in on = and out on -", () => {
      const { key, style } = setup();
      key("=");
      key("-");
      expect(style()).toEqual(FITTED);
    });
  });

  describe("when zooming from where the fitted image is drawn", () => {
    // 500 by 2000 in a 500 by 400 view is shown 100 wide and 400 tall, centred (left edge at 200).
    describe("a tall image", () => {
      it("keeps the middle in the middle", () => {
        const { mouse, style } = setup({ width: 500, height: 2000 });
        mouse("dblclick", 250, 200);
        expect(style()).toEqual(["200px", "translate(150px, -200px)"]);
      });

      it("returns to fitted on a second double-click", () => {
        const { mouse, style } = setup({ width: 500, height: 2000 });
        mouse("dblclick", 250, 200);
        mouse("dblclick", 250, 200);
        expect(style()).toEqual(FITTED);
      });
    });

    // A wide one, 2000 by 100, is shown 500 by 25, centred (top edge at 187.5).
    describe("a wide image", () => {
      it("keeps the middle in the middle", () => {
        const { mouse, style } = setup({ width: 2000, height: 100 });
        mouse("dblclick", 250, 200);
        expect(style()).toEqual(["1000px", "translate(-250px, 175px)"]);
      });
    });
  });

  describe("when the image has no natural size", () => {
    it("ignores zoom", () => {
      const { button, style } = setup({ width: 0, height: 0 });
      click(button("in"));
      expect(style()).toEqual(FITTED);
    });
  });

  describe("when the image is smaller than the view", () => {
    it("zooms from the size it is shown at", () => {
      const { button, style } = setup({ width: 100, height: 50 });
      click(button("in"));
      expect(style()[0]).toBe("750px");
    });
  });

  // A short, wide view: 1000 by 500 is shown 200 wide, so one step in is 300.
  describe("when the view is short and wide", () => {
    const shortView = () => {
      const world = setup();
      define(world.view, { clientWidth: 500, clientHeight: 100 });
      return world;
    };

    it("zooms from the size it is shown at", () => {
      const { button, style } = shortView();
      click(button("in"));
      expect(style()[0]).toBe("300px");
    });

    it("zooms back out to fitted", () => {
      const { button, style } = shortView();
      click(button("in"));
      click(button("out"));
      expect(style()).toEqual(FITTED);
    });
  });

  describe("when the pane is resized", () => {
    const zoomed = () => {
      const world = setup();
      world.mouse("dblclick");
      return world;
    };

    it("stays zoomed when only a scrollbar goes", () => {
      const { view, resize, style } = zoomed();
      define(view, { clientWidth: 515 });
      resize();
      expect(style()[0]).toBe("1000px");
    });

    it("returns to fitted when the pane's width changes", () => {
      const { view, resize, style } = zoomed();
      define(view, { clientWidth: 515 });
      resize();
      define(view, { offsetWidth: 600 });
      resize();
      expect(style()).toEqual(FITTED);
    });
  });
});
